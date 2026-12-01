import { HttpError, json, readJson } from './http.js';
import { acceptsBeforeWorkAlerts, BEFORE_WORK_MODE, cleanAdditionalWorkAlerts, cleanWorkAlerts, primaryNotificationUsesWorkOffset } from './work-alerts.js';
import { scheduleCapabilities } from './schema-capabilities.js';
import Reminders from '../../landing/reminder-domain.js';
import WorkAlerts from '../../landing/work-alerts.js';

// Send payload-free RFC 8030 pushes. The service worker fetches task text over
// the authenticated same-origin API; task titles never go to push providers.
export function validPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash
      && (url.hostname === 'fcm.googleapis.com' || url.hostname === 'updates.push.services.mozilla.com'
        || url.hostname === 'web.push.apple.com' || url.hostname.endsWith('.push.apple.com')
        || url.hostname === 'wns.windows.com' || url.hostname.endsWith('.notify.windows.com'));
  } catch { return false; }
}
const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const segment = (value) => encode(new TextEncoder().encode(JSON.stringify(value)));
export async function pushAuthorization(env, endpoint, now) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const input = `${segment({ typ: 'JWT', alg: 'ES256' })}.${segment({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 3600, sub: env.VAPID_SUBJECT })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input));
  return `vapid t=${input}.${encode(new Uint8Array(signature))}, k=${env.VAPID_PUBLIC_KEY}`;
}
export function pushConfigured(env) {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK && /^mailto:|^https:\/\//.test(env.VAPID_SUBJECT || ''));
}

// Suppress obsolete jobs immediately after a task edit, even if a browser has
// not reconciled the job table yet.
const additionalOccurrence = `(
  a.time_zone=json_extract(i.work_alerts,'$.timeZone')
  AND EXISTS (SELECT 1 FROM json_each(i.additional_work_alerts,'$.notification')
    WHERE json_extract(value,'$.id')=a.slot AND (json_extract(value,'$.at')=a.wall_time
      OR (a.wall_time='before-work' AND json_type(value,'$.minutesBefore')='integer'))))`;

// Legacy primary records without work-alert settings are manual. On an
// all-day task with explicit preferences, only manually timed alerts apply.
const allDayPrimary = `(i.work_all_day=0 OR i.work_alerts IS NULL OR (
  json_extract(i.work_alerts,'$.notification.enabled')=1 AND (
    json_extract(i.work_alerts,'$.notification.mode')='manual'
    OR (json_extract(i.work_alerts,'$.alarm.mode')='manual' AND json_extract(i.work_alerts,'$.alarm.at') IS NOT NULL))))`;

function deliveryFilter({ allDayWork, additionalWorkAlerts }) {
  const primary = allDayWork ? allDayPrimary : '1';
  return additionalWorkAlerts ? `((a.slot='primary' AND ${primary}) OR (a.slot<>'primary' AND ${additionalOccurrence}))` : primary;
}

function deliveryProjection({ allDayWork, additionalWorkAlerts }) {
  const primary = additionalWorkAlerts ? "AND a.slot='primary'" : '';
  const manual = allDayWork ? `, CASE WHEN i.work_all_day=1 ${primary} THEN
    CASE WHEN json_extract(i.work_alerts,'$.notification.mode')='manual'
      THEN json_extract(i.work_alerts,'$.notification.at')
      ELSE json_extract(i.work_alerts,'$.alarm.at') END END AS manual_at,
    json_extract(i.work_alerts,'$.timeZone') AS manual_zone` : '';
  if (!additionalWorkAlerts) return allDayWork ? `, a.fire_at${manual}` : '';
  return `, a.fire_at, a.slot, a.wall_time, a.time_zone, i.work_alerts,
    CASE WHEN a.wall_time='before-work' AND a.slot<>'primary' THEN i.additional_work_alerts END AS additional_work_alerts,
    i.scheduled_start, ${allDayWork ? 'i.work_all_day' : '0 AS work_all_day'}${manual}`;
}

function notificationTask(row, prefs, extras = null) {
  return {
    scheduledStart: row.scheduled_start,
    workAllDay: Boolean(row.work_all_day),
    completed: Boolean(row.completed),
    deleted: Boolean(row.deleted_at),
    workAlerts: extras ? { ...prefs, extras } : prefs,
  };
}

// Older clients can move a task without reconciling offset jobs. Refresh slots
// that are already registered for delivery, and leave untouched receipt IDs
// intact. The item's revision and existing slot are checked in the same write.
export async function refreshBeforeWorkNotifications(db, item, userId, now = Date.now()) {
  if (item.completed || item.deleted_at || !item.work_alerts) return;
  const relativePrimary = item.work_alerts.includes(BEFORE_WORK_MODE);
  const relativeExtras = item.additional_work_alerts?.includes('"minutesBefore"');
  if (!relativePrimary && !relativeExtras) return;
  const prefs = cleanWorkAlerts(item.work_alerts);
  const existingExtras = relativeExtras ? cleanAdditionalWorkAlerts(item.additional_work_alerts) : null;
  const task = notificationTask(item, prefs, existingExtras);
  const desired = [];
  if (relativePrimary && primaryNotificationUsesWorkOffset(prefs)) {
    const delivery = WorkAlerts.deliveries(task, { now }).notification;
    if (delivery.eligible) desired.push({ ...delivery, slot: "primary" });
  }
  if (relativeExtras) {
    for (const delivery of WorkAlerts.extraDeliveries(task, { now }).notification) {
      if (delivery.eligible && delivery.minutesBefore !== undefined) desired.push({ ...delivery, slot: delivery.id });
    }
  }
  if (!desired.length) return;
  await db.batch(desired.map(delivery => db.prepare(`INSERT OR REPLACE INTO task_alarms
    (id,user_id,item_id,fire_at,time_zone,slot,wall_time)
    SELECT ?1,?2,?3,?4,?5,?6,?7 WHERE EXISTS (
      SELECT 1 FROM items WHERE id=?3 AND user_id=?2 AND sync_revision=?8
    ) AND EXISTS (
      SELECT 1 FROM task_alarms WHERE item_id=?3 AND user_id=?2 AND slot=?6 AND wall_time=?7
        AND (fire_at<>?4 OR time_zone<>?5)
    )`).bind(crypto.randomUUID(),userId,item.id,delivery.fireAt,delivery.timeZone,delivery.slot,BEFORE_WORK_MODE,item.sync_revision)));
}

function matchesCurrentOccurrence(row, now) {
  const offsetJob = row.wall_time === BEFORE_WORK_MODE;
  if (offsetJob || (row.slot === 'primary' && row.work_alerts?.includes(BEFORE_WORK_MODE))) {
    const prefs = cleanWorkAlerts(row.work_alerts);
    if (offsetJob && (!prefs || prefs.timeZone !== row.time_zone)) return false;
    if (row.slot === 'primary') {
      const offsetPref = primaryNotificationUsesWorkOffset(prefs);
      if (offsetPref !== offsetJob) return false;
      if (offsetJob) return WorkAlerts.deliveries(notificationTask(row, prefs), { now }).notification.fireAt === row.fire_at;
    } else {
      const extras = cleanAdditionalWorkAlerts(row.additional_work_alerts);
      const delivery = WorkAlerts.extraDeliveries(notificationTask(row, prefs, extras), { now }).notification.find(entry => entry.id === row.slot);
      return delivery?.minutesBefore !== undefined && delivery.fireAt === row.fire_at;
    }
  }
  if (!row.manual_at) return true;
  const time = Reminders.wallTimeToEpoch(row.manual_at.slice(0,10), row.manual_at.slice(11,16), row.manual_zone);
  return time.ok && time.epoch === row.fire_at;
}

async function syncAdditionalNotifications(db, itemId, userId, expectedRevision, capabilities, acceptsOffsets) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new HttpError(400, 'Refresh this task before updating its notifications.');
  const allDay = capabilities.allDayWork ? ', work_all_day' : '';
  const item = await db.prepare(`SELECT sync_revision, work_alerts, additional_work_alerts, completed, deleted_at, scheduled_start${allDay} FROM items WHERE id=? AND user_id=?`).bind(itemId,userId).first();
  if (!item) throw new HttpError(404,'Task is unavailable.');
  if (item.sync_revision !== expectedRevision) throw new HttpError(409,'This task changed. Refresh before updating its notifications.');

  const prefs = cleanWorkAlerts(item.work_alerts);
  const extras = cleanAdditionalWorkAlerts(item.additional_work_alerts);
  const due = Date.now();
  const notifications = item.completed || item.deleted_at || !prefs || !extras ? [] :
    WorkAlerts.extraDeliveries(notificationTask(item, prefs, extras), { now: due }).notification;
  const desired = notifications.flatMap(({ id, wallTime, fireAt, minutesBefore }) => {
    if (!Number.isFinite(fireAt) || fireAt > due + 366*86400000 || (!acceptsOffsets && minutesBefore !== undefined)) return [];
    // Keep existing in-flight jobs so a refresh cannot cancel delivery at the
    // scheduled minute. Past occurrences never get new rows or receipts.
    return [{ slot: id, fire_at: fireAt, time_zone: prefs.timeZone, wall_time: minutesBefore === undefined ? wallTime : BEFORE_WORK_MODE }];
  });
  const guarded = 'EXISTS (SELECT 1 FROM items WHERE id=?1 AND user_id=?2 AND sync_revision=?3)';
  const write = desired.filter(alert => alert.fire_at >= due + 5000);
  const legacySlots = acceptsOffsets ? '' : " AND wall_time IS NOT 'before-work'";
  await db.batch([
    db.prepare(`DELETE FROM task_alarms WHERE item_id=?1 AND user_id=?2 AND slot<>'primary'${legacySlots} AND ${guarded}
      AND NOT EXISTS (SELECT 1 FROM json_each(?4) WHERE json_extract(value,'$.slot')=task_alarms.slot
        AND json_extract(value,'$.fire_at')=task_alarms.fire_at AND json_extract(value,'$.time_zone')=task_alarms.time_zone
        AND json_extract(value,'$.wall_time')=task_alarms.wall_time)`)
      .bind(itemId,userId,expectedRevision,JSON.stringify(desired)),
    ...write.map(alert => db.prepare(`INSERT OR IGNORE INTO task_alarms(id,user_id,item_id,fire_at,time_zone,slot,wall_time)
      SELECT ?4,?2,?1,?5,?6,?7,?8 WHERE ${guarded}`)
      .bind(itemId,userId,expectedRevision,crypto.randomUUID(),alert.fire_at,alert.time_zone,alert.slot,alert.wall_time)),
  ]);
  const { results } = await db.prepare(`SELECT * FROM task_alarms WHERE item_id=? AND user_id=? AND slot<>'primary'${legacySlots}`).bind(itemId,userId).all();
  return json({ alarms: results });
}

export async function handleAlarms(request, env, path, user) {
  if (!path.startsWith('/api/alarms') && !path.startsWith('/api/push/')) return null;
  const acceptsOffsets = acceptsBeforeWorkAlerts(new URL(request.url).searchParams);
  if (path === '/api/push/config' && request.method === 'GET') return json({ available: pushConfigured(env), publicKey: env.VAPID_PUBLIC_KEY || null });
  if (path === '/api/push/devices') {
    const body = await readJson(request, 4096);
    const endpoint = body.endpoint;
    if (!validPushEndpoint(endpoint) || endpoint.length > 2048) throw new HttpError(400, 'Unsupported push service.');
    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM push_devices WHERE endpoint = ? AND user_id = ?').bind(endpoint, user.id).run();
      return json({ ok: true });
    }
    if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
    if (!pushConfigured(env)) throw new HttpError(503, 'Device alarms are awaiting server activation.');
    const owner = await env.DB.prepare('SELECT user_id FROM push_devices WHERE endpoint = ?').bind(endpoint).first();
    if (owner && owner.user_id !== user.id) throw new HttpError(409, 'Disable alarms on the previous account on this device first.');
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_devices WHERE user_id = ?').bind(user.id).first();
    if (!owner && count.n >= 10) throw new HttpError(400, 'Limit of ten alarm devices reached.');
    await env.DB.prepare('INSERT OR IGNORE INTO push_devices(endpoint,user_id,created_at) VALUES(?,?,?)').bind(endpoint,user.id,Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/api/push/inbox' && request.method === 'POST') {
    const { endpoint } = await readJson(request, 4096);
    const now = Date.now();
    const capabilities = await scheduleCapabilities(env.DB);
    const { results } = await env.DB.prepare(`SELECT a.id, a.item_id, i.title${deliveryProjection(capabilities)} FROM task_alarms a
      JOIN items i ON i.id=a.item_id JOIN push_devices p ON p.user_id=a.user_id
      JOIN alarm_deliveries d ON d.alarm_id=a.id AND d.endpoint=p.endpoint
      WHERE a.user_id=? AND p.endpoint=? AND a.fire_at<=? AND a.fire_at>=?
      AND i.completed=0 AND i.deleted_at IS NULL AND d.shown_at IS NULL AND ${deliveryFilter(capabilities)} LIMIT 100`).bind(user.id,endpoint,now,now-900000).all();
    return json({ alarms: results.filter(row => matchesCurrentOccurrence(row, now)).map(({ id, item_id, title }) => ({ id, item_id, title })) });
  }
  if (path === '/api/push/ack' && request.method === 'POST') {
    const { endpoint, id } = await readJson(request,4096);
    await env.DB.prepare(`UPDATE alarm_deliveries SET shown_at=? WHERE alarm_id=? AND endpoint=?
      AND EXISTS(SELECT 1 FROM task_alarms WHERE id=? AND user_id=?)`).bind(Date.now(),id,endpoint,id,user.id).run();
    return json({ ok:true });
  }
  if (path === '/api/alarms' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT a.* FROM task_alarms a JOIN items i ON i.id=a.item_id
      WHERE a.user_id=? AND i.deleted_at IS NULL AND i.completed=0`).bind(user.id).all();
    return json({
      alarms: results.filter(record => (!record.slot || record.slot === 'primary') && (acceptsOffsets || record.wall_time !== BEFORE_WORK_MODE)),
      additional_alarms: results.filter(record => record.slot && record.slot !== 'primary' && (acceptsOffsets || record.wall_time !== BEFORE_WORK_MODE)),
    });
  }
  const extraMatch = /^\/api\/alarms\/([^/]+)\/additional$/.exec(path);
  if (extraMatch) {
    if (request.method !== 'PUT') throw new HttpError(405,'Method not allowed.');
    const capabilities = await scheduleCapabilities(env.DB);
    if (!capabilities.additionalWorkAlerts) throw new HttpError(409, 'Additional alerts need the updated DuckPlan database.');
    const body = await readJson(request,4096);
    return syncAdditionalNotifications(env.DB, decodeURIComponent(extraMatch[1]), user.id, body?.expectedRevision, capabilities, acceptsOffsets);
  }
  const match = /^\/api\/alarms\/([^/]+)$/.exec(path);
  if (!match) throw new HttpError(404,'Not found.');
  const itemId = decodeURIComponent(match[1]);
  if (!['PUT', 'DELETE'].includes(request.method)) throw new HttpError(405,'Method not allowed.');
  const capabilities = await scheduleCapabilities(env.DB);
  const allDay = capabilities.allDayWork ? ', work_all_day' : '';
  const item = await env.DB.prepare(`SELECT id, sync_revision, work_alerts, completed, deleted_at, scheduled_start${allDay}
    FROM items WHERE id=? AND user_id=?`).bind(itemId, user.id).first();
  const prefs = item?.work_alerts?.includes(BEFORE_WORK_MODE) ? cleanWorkAlerts(item.work_alerts) : null;
  const relative = primaryNotificationUsesWorkOffset(prefs);
  const revisionGuard = 'EXISTS (SELECT 1 FROM items WHERE id=?1 AND user_id=?2 AND sync_revision=?3)';
  const primarySlot = capabilities.additionalWorkAlerts ? " AND slot='primary'" : '';
  const deletePrimary = () => env.DB.prepare(`DELETE FROM task_alarms WHERE item_id=?1 AND user_id=?2${primarySlot} AND ${revisionGuard}`)
    .bind(itemId,user.id,item?.sync_revision ?? -1);
  if (request.method === 'DELETE') {
    if (relative && !item.completed && !item.deleted_at) {
      if (!acceptsOffsets) return json({ ok: true });
      if (WorkAlerts.deliveries(notificationTask(item, prefs)).notification.eligible) {
        throw new HttpError(409, 'This task changed. Refresh before updating its notifications.');
      }
    }
    await deletePrimary().run();
    return json({ok:true});
  }
  if (!item || item.deleted_at || item.completed) throw new HttpError(404,'Task is unavailable.');
  const body = await readJson(request,4096);
  const fireAt = Number(body.fireAt);
  if (!Number.isSafeInteger(fireAt) || fireAt < Date.now()+5000 || fireAt > Date.now()+366*86400000) throw new HttpError(400,'Choose an alarm between now and one year ahead.');
  if (typeof body.timeZone !== 'string' || body.timeZone.length>100) throw new HttpError(400,'Choose a valid time zone.');
  try { new Intl.DateTimeFormat('en',{ timeZone:body.timeZone }).format(); } catch { throw new HttpError(400,'Choose a valid time zone.'); }
  if (relative) {
    if (!acceptsOffsets) throw new HttpError(409, 'Update DuckPlan to change this before-work notification.');
    const delivery = WorkAlerts.deliveries(notificationTask(item, prefs)).notification;
    if (!delivery.eligible || delivery.fireAt !== fireAt || delivery.timeZone !== body.timeZone) {
      throw new HttpError(409, 'This task changed. Refresh before updating its notifications.');
    }
    const existing = await env.DB.prepare(`SELECT a.id, a.item_id, a.fire_at, a.time_zone, a.wall_time
      FROM task_alarms a JOIN items i ON i.id=a.item_id
      WHERE a.item_id=? AND a.user_id=? AND a.slot='primary' AND a.wall_time=? AND a.fire_at=?
        AND a.time_zone=? AND i.sync_revision=?`).bind(itemId,user.id,BEFORE_WORK_MODE,fireAt,body.timeZone,item.sync_revision).first();
    if (existing) return json({ alarm: existing });
  }
  const id = crypto.randomUUID();
  // A new occurrence gets a new id, so rescheduling cannot inherit old receipts.
  const storeMarker = capabilities.additionalWorkAlerts ? ',wall_time' : '';
  const markerValue = capabilities.additionalWorkAlerts ? ',?7' : '';
  const args = [itemId, user.id, item.sync_revision, id, fireAt, body.timeZone];
  if (capabilities.additionalWorkAlerts) args.push(relative ? BEFORE_WORK_MODE : null);
  const [, inserted] = await env.DB.batch([
    deletePrimary(),
    env.DB.prepare(`INSERT INTO task_alarms(id,user_id,item_id,fire_at,time_zone${storeMarker})
      SELECT ?4,?2,?1,?5,?6${markerValue} WHERE ${revisionGuard}`).bind(...args),
  ]);
  if (!inserted.meta.changes) throw new HttpError(409, 'This task changed. Refresh before updating its notifications.');
  return json({ alarm:{id,item_id:itemId,fire_at:fireAt,time_zone:body.timeZone, ...(relative ? { wall_time: BEFORE_WORK_MODE } : {})} });
}

export async function dispatchAlarms(env, { now=Date.now(), fetchImpl=fetch }={}) {
  if (!pushConfigured(env)) return { accepted:0 };
  const capabilities = await scheduleCapabilities(env.DB);
  const { results } = await env.DB.prepare(`SELECT a.id, p.endpoint${deliveryProjection(capabilities)} FROM task_alarms a
    JOIN items i ON i.id=a.item_id JOIN push_devices p ON p.user_id=a.user_id
    LEFT JOIN alarm_deliveries d ON d.alarm_id=a.id AND d.endpoint=p.endpoint
    WHERE a.fire_at<=? AND a.fire_at>=? AND i.completed=0 AND i.deleted_at IS NULL AND ${deliveryFilter(capabilities)}
    AND d.accepted_at IS NULL AND (d.claimed_at IS NULL OR d.claimed_at<?) LIMIT 100`).bind(now,now-900000,now-120000).all();
  let accepted=0;
  const grouped=new Map();
  for (const alarm of results) {
    if (!matchesCurrentOccurrence(alarm, now)) continue;
    const claim = await env.DB.prepare(`INSERT INTO alarm_deliveries(alarm_id,endpoint,claimed_at) VALUES(?,?,?)
      ON CONFLICT(alarm_id,endpoint) DO UPDATE SET claimed_at=excluded.claimed_at
      WHERE accepted_at IS NULL AND claimed_at<?`).bind(alarm.id,alarm.endpoint,now,now-120000).run();
    if (!claim.meta.changes) continue;
    if(!grouped.has(alarm.endpoint)) grouped.set(alarm.endpoint,[]);
    grouped.get(alarm.endpoint).push(alarm.id);
  }
  for (const [endpoint,ids] of grouped) {
    try {
      if (!validPushEndpoint(endpoint)) continue;
      const response = await fetchImpl(endpoint,{method:'POST',redirect:'error',headers:{
        Authorization:await pushAuthorization(env,endpoint,now),TTL:'900',Urgency:'high',
      }, signal:AbortSignal.timeout(10000)});
      if (response.status===404 || response.status===410) await env.DB.prepare('DELETE FROM push_devices WHERE endpoint=?').bind(endpoint).run();
      else if (response.ok) {
        await env.DB.batch(ids.map(id=>env.DB.prepare('UPDATE alarm_deliveries SET accepted_at=? WHERE alarm_id=? AND endpoint=?').bind(now,id,endpoint)));
        accepted+=ids.length;
      }
    } catch { /* bounded retry on a later cron; never log private endpoints */ }
  }
  await env.DB.prepare('DELETE FROM task_alarms WHERE fire_at<?').bind(now-7*86400000).run();
  return {accepted};
}
