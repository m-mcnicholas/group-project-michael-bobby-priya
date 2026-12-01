import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFakeD1, createFakeEnv } from './support/fake-cloudflare.mjs';
import { handleAlarms, dispatchAlarms, validPushEndpoint, pushAuthorization } from '../cloudflare/src/alarms.js';

async function setup(overrides) {
  const {env}=createFakeEnv(overrides);
  env.DB.raw.exec(`INSERT INTO users(id,email) VALUES('a','a@test.dev'),('b','b@test.dev');
    INSERT INTO items(id,user_id,title) VALUES('task-a','a','Study calculus'),('task-b','b','Read notes');`);
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  env.VAPID_PRIVATE_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey));
  env.VAPID_PUBLIC_KEY=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url');
  env.VAPID_SUBJECT='mailto:admin@duckplan.test';
  const call=async(user,path,method='GET',body)=>handleAlarms(new Request('https://duckplan.test'+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env,path.split('?')[0],{id:user});
  return {env,call};
}
test('alarms enforce ownership, future time, valid zone and replacement receipts',async()=>{
  const {env,call}=await setup();
  const fireAt=Date.now()+120000;
  await assert.rejects(call('b','/api/alarms/task-a','PUT',{fireAt,timeZone:'UTC'}),/unavailable/);
  await assert.rejects(call('a','/api/alarms/task-a','PUT',{fireAt:Date.now()-1000,timeZone:'UTC'}),/Choose an alarm/);
  await assert.rejects(call('a','/api/alarms/task-a','PUT',{fireAt}),/time zone/);
  const first=await (await call('a','/api/alarms/task-a','PUT',{fireAt,timeZone:'UTC'})).json();
  const other=await (await call('b','/api/alarms')).json();
  assert.equal(other.alarms.length,0);
  const second=await (await call('a','/api/alarms/task-a','PUT',{fireAt:fireAt+60000,timeZone:'UTC'})).json();
  assert.notEqual(first.alarm.id,second.alarm.id);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM task_alarms').get().n,1);
  await call('b','/api/alarms/task-a','DELETE');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM task_alarms').get().n,1);
});
test('dispatcher sends once per device, suppresses completed tasks, and prunes dead devices',async()=>{
  const {env,call}=await setup();
  const endpoint='https://fcm.googleapis.com/fcm/send/test';
  await call('a','/api/push/devices','POST',{endpoint});
  await assert.rejects(call('b','/api/push/devices','POST',{endpoint}),/previous account/);
  await call('a','/api/alarms/task-a','PUT',{fireAt:Date.now()+60000,timeZone:'UTC'});
  const now=Date.now()+61000;
  let sent=0;
  const fetchImpl=async(url,init)=>{sent++;assert.equal(url,endpoint);assert.match(init.headers.Authorization,/^vapid t=/);assert.equal(init.body,undefined);return new Response(null,{status:201});};
  await dispatchAlarms(env,{now,fetchImpl});
  await dispatchAlarms(env,{now,fetchImpl});
  assert.equal(sent,1);
  await call('a','/api/alarms/task-a','PUT',{fireAt:Date.now()+60000,timeZone:'UTC'});
  env.DB.raw.exec("UPDATE items SET completed=1 WHERE id='task-a'");
  await dispatchAlarms(env,{now,fetchImpl});assert.equal(sent,1);
  env.DB.raw.exec("UPDATE items SET completed=0 WHERE id='task-a'");
  await dispatchAlarms(env,{now,fetchImpl:async()=>new Response(null,{status:410})});
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM push_devices').get().n,0);
});
test('VAPID signature verifies and endpoint validation blocks redirects and private targets',async()=>{
  const {env}=await setup();
  for(const endpoint of ['http://localhost/test','https://evil.test/','https://fcm.googleapis.com.evil.test/x','https://fcm.googleapis.com:8443/test']) assert.equal(validPushEndpoint(endpoint),false);
  const auth=await pushAuthorization(env,'https://fcm.googleapis.com/test',Date.now());
  const token=auth.slice(8).split(',')[0];const [header,payload,signature]=token.split('.');
  const jwk=JSON.parse(env.VAPID_PRIVATE_JWK); delete jwk.d; jwk.key_ops=['verify'];
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Buffer.from(signature,'base64url'),new TextEncoder().encode(`${header}.${payload}`)),true);
  assert.equal(JSON.parse(Buffer.from(payload,'base64url')).aud,'https://fcm.googleapis.com');
});

test('inbox is account-scoped, acknowledged alarms disappear, transient pushes retry',async()=>{
  const {env,call}=await setup();
  const endpoint='https://web.push.apple.com/test';
  await call('a','/api/push/devices','POST',{endpoint});
  const {alarm}=await (await call('a','/api/alarms/task-a','PUT',{fireAt:Date.now()+60000,timeZone:'UTC'})).json();
  env.DB.raw.prepare('UPDATE task_alarms SET fire_at=? WHERE id=?').run(Date.now()-1000,alarm.id);
  let sent=0;
  await dispatchAlarms(env,{fetchImpl:async()=>{sent++;return new Response(null,{status:503});}});
  await dispatchAlarms(env,{fetchImpl:async()=>{sent++;return new Response(null,{status:201});}});
  assert.equal(sent,1,'active claim prevents an immediate duplicate');
  env.DB.raw.exec('UPDATE alarm_deliveries SET claimed_at=0');
  await dispatchAlarms(env,{fetchImpl:async()=>{sent++;return new Response(null,{status:201});}});
  assert.equal(sent,2);
  assert.equal((await (await call('b','/api/push/inbox','POST',{endpoint})).json()).alarms.length,0);
  const inbox=await (await call('a','/api/push/inbox','POST',{endpoint})).json();
  assert.equal(inbox.alarms[0].title,'Study calculus');
  await call('a','/api/push/ack','POST',{endpoint,id:alarm.id});
  assert.equal((await (await call('a','/api/push/inbox','POST',{endpoint})).json()).alarms.length,0);
});

test('additional notification jobs remain independent and unchanged occurrences keep their receipts', async () => {
  const { env, call } = await setup();
  const later = minutes => new Date(Date.now() + minutes * 60000).toISOString().slice(0,16);
  const prefs = { version: 1, timeZone: "UTC",
    alarm: { enabled: false, mode: "work", at: null, sound: "system", snoozeMinutes: 5 },
    notification: { enabled: false, mode: "alarm", at: null } };
  const secondTime = later(20);
  const update = env.DB.raw.prepare("UPDATE items SET work_alerts=?, additional_work_alerts=? WHERE id='task-a'");
  const write = (notifications) => update.run(JSON.stringify(prefs), JSON.stringify({ notification: notifications, alarm: [] }));
  const revision = () => env.DB.raw.prepare("SELECT sync_revision FROM items WHERE id='task-a'").get().sync_revision;
  write([{ id: "first-extra", at: later(10) }, { id: "second-extra", at: secondTime }]);
  const path = "/api/alarms/task-a/additional";
  await assert.rejects(call("b", path, "PUT", { expectedRevision: revision() }), /unavailable/);
  const sync = async () => (await (await call("a", path, "PUT", { expectedRevision: revision() })).json()).alarms;
  const scheduled = await sync();
  assert.equal(scheduled.length, 2);
  assert.deepEqual((await sync()).map(record => record.id).sort(), scheduled.map(record => record.id).sort());

  const endpoint = "https://fcm.googleapis.com/fcm/send/extra-fixture";
  await call("a", "/api/push/devices", "POST", { endpoint });
  const primary = (await (await call("a", "/api/alarms/task-a", "PUT", { fireAt: Date.now() + 120000, timeZone: "UTC" })).json()).alarm;
  const list = await (await call("a", "/api/alarms")).json();
  assert.deepEqual(list.alarms.map(record => record.id), [primary.id]);
  assert.equal(list.additional_alarms.length, 2);
  await call("a", "/api/alarms/task-a", "DELETE");
  assert.equal((await sync()).length, 2, "legacy deletion leaves additional jobs intact");

  const first = scheduled.find(record => record.slot === "first-extra");
  const second = scheduled.find(record => record.slot === "second-extra");
  let pushes = 0;
  const send = async () => { pushes += 1; return new Response(null, { status: 201 }); };
  await dispatchAlarms(env, { now: first.fire_at, fetchImpl: send });
  await dispatchAlarms(env, { now: first.fire_at, fetchImpl: send });
  await dispatchAlarms(env, { now: second.fire_at, fetchImpl: send });
  assert.equal(pushes, 2);

  const oldRevision = revision();
  write([{ id: "second-extra", at: secondTime }]);
  await assert.rejects(call("a", path, "PUT", { expectedRevision: oldRevision }), /task changed/);
  await dispatchAlarms(env, { now: first.fire_at, fetchImpl: send });
  assert.equal(pushes, 2);
  const retained = await sync();
  assert.deepEqual(retained.map(record => record.id), [second.id]);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM alarm_deliveries WHERE alarm_id=?").get(second.id).n, 1);
});

test("a Worker on the old schema preserves primary notifications and reports that extra jobs need migration", async () => {
  const { env, call } = await setup({ DB: createFakeD1({ through: 12 }) });
  const endpoint = "https://fcm.googleapis.com/fcm/send/legacy-fixture";
  await call("a", "/api/push/devices", "POST", { endpoint });
  const { alarm } = await (await call("a", "/api/alarms/task-a", "PUT", { fireAt: Date.now() + 120000, timeZone: "UTC" })).json();
  const list = await (await call("a", "/api/alarms")).json();
  assert.deepEqual(list.alarms.map(record => record.id), [alarm.id]);
  assert.deepEqual(list.additional_alarms, []);
  await assert.rejects(call("a", "/api/alarms/task-a/additional", "PUT", { expectedRevision: 0 }), /updated DuckPlan database/);
  env.DB.raw.prepare("UPDATE task_alarms SET fire_at=? WHERE id=?").run(Date.now() - 1000, alarm.id);
  assert.equal((await dispatchAlarms(env, { fetchImpl: async () => new Response(null, { status: 201 }) })).accepted, 1);
  const inbox = await (await call("a", "/api/push/inbox", "POST", { endpoint })).json();
  assert.deepEqual(inbox.alarms.map(record => record.id), [alarm.id]);
  await call("a", "/api/push/ack", "POST", { endpoint, id: alarm.id });
  env.DB.raw.exec(readFileSync(new URL("../cloudflare/migrations/0013_multiple_work_alerts.sql", import.meta.url), "utf8"));
  const migrated = env.DB.raw.prepare("SELECT a.slot, d.shown_at FROM task_alarms a JOIN alarm_deliveries d ON d.alarm_id=a.id WHERE a.id=?").get(alarm.id);
  assert.equal(migrated.slot, "primary");
  assert.ok(migrated.shown_at);
  await call("a", "/api/alarms/task-a", "DELETE");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM task_alarms").get().n, 0);
});

test("all-day work suppresses a stale linked primary notification while keeping manual times deliverable", async () => {
  const { env, call } = await setup();
  const endpoint = "https://fcm.googleapis.com/fcm/send/all-day-fixture";
  await call("a", "/api/push/devices", "POST", { endpoint });
  const { alarm } = await (await call("a", "/api/alarms/task-a", "PUT", { fireAt: Date.now() + 120000, timeZone: "UTC" })).json();
  const prefs = { version: 1, timeZone: "UTC",
    alarm: { enabled: true, mode: "work", at: null, sound: "system", snoozeMinutes: 5 },
    notification: { enabled: true, mode: "alarm", at: null } };
  const now = Date.now(), scheduledMinute = Math.floor(now / 60000) * 60000;
  env.DB.raw.prepare("UPDATE task_alarms SET fire_at=? WHERE id=?").run(scheduledMinute, alarm.id);
  env.DB.raw.prepare("UPDATE items SET work_all_day=1, scheduled_start=?, work_alerts=? WHERE id='task-a'")
    .run("2026-11-30T00:00", JSON.stringify(prefs));
  const send = async () => new Response(null, { status: 201 });
  assert.equal((await dispatchAlarms(env, { now, fetchImpl: send })).accepted, 0);
  prefs.alarm = { ...prefs.alarm, mode: "manual", at: new Date(scheduledMinute + 60000).toISOString().slice(0,16) };
  env.DB.raw.prepare("UPDATE items SET work_alerts=? WHERE id='task-a'").run(JSON.stringify(prefs));
  assert.equal((await dispatchAlarms(env, { now, fetchImpl: send })).accepted, 0, "the stale queued fire time no longer matches");
  prefs.alarm.at = new Date(scheduledMinute).toISOString().slice(0,16);
  env.DB.raw.prepare("UPDATE items SET work_alerts=? WHERE id='task-a'").run(JSON.stringify(prefs));
  assert.equal((await dispatchAlarms(env, { now, fetchImpl: send })).accepted, 1);
});

test("offset jobs follow canonical timed work and stale jobs cannot dispatch or appear in the inbox", async () => {
  const { env, call } = await setup();
  const current = Math.floor(Date.now() / 60000) * 60000;
  const asWall = timestamp => new Date(timestamp).toISOString().slice(0, 16);
  const primary = "/api/alarms/task-a", additional = `${primary}/additional`, capability = "?before_work_alerts=1";
  const workTime = current + 60 * 60000;
  const primaryTime = workTime - 15 * 60000, additionalTime = workTime - 30 * 60000;
  const prefs = { version: 1, timeZone: "UTC",
    alarm: { enabled: false, mode: "work", at: null, sound: "system", snoozeMinutes: 5 },
    notification: { enabled: true, mode: "before-work", at: null, minutesBefore: 15 } };
  env.DB.raw.prepare("UPDATE items SET scheduled_start=?, work_alerts=?, additional_work_alerts=? WHERE id='task-a'").run(
    asWall(workTime), JSON.stringify(prefs), JSON.stringify({ alarm: [], notification: [{ id: "offset", at: null, minutesBefore: 30 }] }),
  );
  const revision = () => env.DB.raw.prepare("SELECT sync_revision FROM items WHERE id='task-a'").get().sync_revision;
  const put = fireAt => call("a", primary + capability, "PUT", { fireAt, timeZone: "UTC" });
  const sync = () => call("a", additional + capability, "PUT", { expectedRevision: revision() });
  const readJobs = async () => (await (await call("a", "/api/alarms" + capability)).json());
  const initialPrimary = (await (await put(primaryTime)).json()).alarm;
  const initialExtra = (await (await sync()).json()).alarms[0];
  assert.equal(initialExtra.fire_at, additionalTime);
  assert.equal(initialPrimary.fire_at, primaryTime);
  assert.deepEqual(await (await call("a", "/api/alarms")).json(), { alarms: [], additional_alarms: [] });
  await call("a", primary, "DELETE");
  await call("a", additional, "PUT", { expectedRevision: revision() });
  assert.equal((await readJobs()).alarms[0].id, initialPrimary.id);
  assert.equal((await readJobs()).additional_alarms[0].id, initialExtra.id);
  await assert.rejects(call("a", primary, "PUT", { fireAt: primaryTime, timeZone: "UTC" }), /Update DuckPlan/);

  const endpoint = "https://fcm.googleapis.com/fcm/send/before-work-fixture";
  await call("a", "/api/push/devices", "POST", { endpoint });
  env.DB.raw.prepare("UPDATE items SET scheduled_start=? WHERE id='task-a'").run(asWall(workTime + 60 * 60000));
  const send = async () => new Response(null, { status: 201 });
  assert.equal((await dispatchAlarms(env, { now: additionalTime, fetchImpl: send })).accepted, 0);
  assert.equal((await dispatchAlarms(env, { now: primaryTime, fetchImpl: send })).accepted, 0);
  await assert.rejects(put(primaryTime), /task changed/);
  const movedPrimary = (await (await put(primaryTime + 60 * 60000)).json()).alarm;
  const movedExtra = (await (await sync()).json()).alarms[0];
  assert.notEqual(movedPrimary.id, initialPrimary.id);
  assert.equal(movedExtra.fire_at, additionalTime + 60 * 60000);
  assert.equal((await dispatchAlarms(env, { now: movedExtra.fire_at, fetchImpl: send })).accepted, 1);

  // Move the stored job into the real-clock inbox's window while its task
  // still expects a different time, independently from cron's injected clock.
  env.DB.raw.prepare("UPDATE task_alarms SET fire_at=? WHERE id=?").run(current, movedExtra.id);
  assert.deepEqual((await (await call("a", "/api/push/inbox", "POST", { endpoint })).json()).alarms, []);
  prefs.notification = { enabled: true, mode: "manual", at: asWall(movedPrimary.fire_at) };
  env.DB.raw.prepare("UPDATE items SET work_alerts=? WHERE id='task-a'").run(JSON.stringify(prefs));
  assert.equal((await dispatchAlarms(env, { now: movedPrimary.fire_at, fetchImpl: send })).accepted, 0);
});
