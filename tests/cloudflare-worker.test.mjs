// The Cloudflare Worker backend (cloudflare/src) against a real SQLite copy of the D1 schema.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { handleRequest } from "../cloudflare/src/index.js";
import { syncDueConnections } from "../cloudflare/src/axis.js";
import { ORIGIN, createCtx, createFakeD1, createFakeEnv, repoRoot } from "./support/fake-cloudflare.mjs";

const require = createRequire(import.meta.url);
const Store = require("../landing/planner-store.js");
const Model = require("../landing/planner-model.js");
const fixture = fs.readFileSync(path.join(repoRoot, "tests/fixtures/axis-feed.ics"), "utf8");
const FEED_LINK = "webcal://example.myschoolapp.com/podium/feed/iCal.aspx?z=made-up-test-token";
const PASSWORD = "quack quack 123";
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function setup(overrides) {
  const fake = createFakeEnv(overrides);
  const ctx = createCtx();
  let feedText = fixture;
  const feedRequests = [];
  const fetchImpl = async (url, init) => { feedRequests.push({ url, init }); return new Response(feedText, { status: 200, headers: { "Content-Type": "text/calendar" } }); };
  async function call(pathname, { method = "GET", body, cookie, origin = ORIGIN, headers = {} } = {}) {
    const init = { method, headers: { ...headers } };
    if (cookie) init.headers.Cookie = cookie;
    if (origin && method !== "GET") init.headers.Origin = origin;
    if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    const response = await handleRequest(new Request(`${ORIGIN}${pathname}`, init), fake.env, ctx, {
      // Keep this fixture future-dated; initial-overdue behavior has dedicated boundary tests.
      fetchImpl, now: () => Date.parse("2026-11-01T12:00:00Z"),
    });
    await ctx.settle();
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, headers: response.headers };
  }
  // Creates the account the first time, then signs in with the same password.
  async function signIn(email, password = PASSWORD) {
    let response = await call("/api/auth/sign-up", { method: "POST", body: { email, password } });
    if (response.status === 409) response = await call("/api/auth/sign-in", { method: "POST", body: { email, password } });
    assert.ok(response.status === 200 || response.status === 201, JSON.stringify(response.data));
    return { cookie: response.headers.get("set-cookie").split(";")[0], user: response.data.user, recoveryCode: response.data.recoveryCode };
  }
  return { ...fake, ctx, call, signIn, feedRequests, fetchImpl, setFeed: (text) => { feedText = text; } };
}

test("signed-in all-day work survives reload and legacy edits without inventing a timed schedule", async () => {
  const app = setup(), { cookie } = await app.signIn("all-day-work@example.test");
  const id = uuid(7960), path = `/api/items/${id}`;
  const draft = { id, title: "All-day study", scheduled_start: "2028-02-29T00:00", duration_minutes: 77, due_date: "2028-03-01" };
  const put = body => app.call(path, { method: "PUT", body, cookie });
  const created = await put({ ...draft, work_all_day: true });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal((await put({ ...draft, scheduled_start: null, work_all_day: true })).status, 400);
  const snapshot = (await app.call("/api/planner", { cookie })).data;
  assert.equal(snapshot.all_day_work_supported, true);
  const saved = Store.rowToTask(snapshot.items.find(item => item.id === id));
  assert.equal(Model.isAllDayWork(saved), true);
  assert.equal(saved.dueDate, draft.due_date);
  assert.equal(saved.durationMinutes, draft.duration_minutes);
  assert.equal((await put(created.data.item)).data.item.work_all_day, 1, "A returned D1 row can be round-tripped");
  assert.equal((await put({ ...draft, title: "Legacy title edit" })).data.item.work_all_day, 1);
  assert.equal((await put({ ...draft, scheduled_start: "2028-02-29T10:00" })).data.item.work_all_day, 0);
});

test("a legacy work move preserves before-work settings and refreshes existing jobs", async () => {
  const app = setup(), { cookie } = await app.signIn("before-work-alerts@example.test");
  const id = uuid(7967), path = `/api/items/${id}`, query = "?all_day_alerts=1&before_work_alerts=1";
  const prefs = { version: 1, timeZone: "UTC",
    alarm: { enabled: true, mode: "before-work", at: null, minutesBefore: 15, sound: "gentle", snoozeMinutes: 5 },
    notification: { enabled: true, mode: "alarm", at: null } };
  const extra = { alarm: [], notification: [{ id: "lead", at: null, minutesBefore: 30 }] };
  const put = (url, body) => app.call(url, { method: "PUT", cookie, body });
  const start = Math.floor(Date.now() / 60000) * 60000 + 180 * 60000;
  const startLabel = instant => new Date(instant).toISOString().slice(0, 16);
  const saved = await put(path + query, {
    title: "Before-work task", scheduled_start: startLabel(start),
    work_alerts: prefs, additional_work_alerts: extra,
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(JSON.parse(saved.data.item.work_alerts), prefs);
  assert.deepEqual(JSON.parse(saved.data.item.additional_work_alerts), extra);
  const live = app.broadcasts.at(-1).message;
  assert.deepEqual(JSON.parse(live.before_work_alerts), prefs);
  assert.deepEqual(JSON.parse(live.before_work_additional_alerts), extra);
  const legacy = (await app.call("/api/planner?all_day_alerts=1", { cookie })).data;
  assert.equal(legacy.before_work_alerts_supported, true);
  const visible = JSON.parse(legacy.items[0].work_alerts);
  assert.deepEqual(visible.alarm, { enabled: false, mode: "work", at: null, sound: "gentle", snoozeMinutes: 5 });
  assert.deepEqual(visible.notification, { enabled: false, mode: "alarm", at: null });
  assert.deepEqual(live.row, legacy.items[0]);
  assert.equal(legacy.items[0].additional_work_alerts, null);

  const alarms = `/api/alarms/${id}`;
  const getJobs = async () => (await app.call("/api/alarms" + query, { cookie })).data;
  assert.deepEqual(await getJobs(), { alarms: [], additional_alarms: [] }, "Saving preferences alone must not create jobs");
  const first = await put(alarms + query, { fireAt: start - 15 * 60000, timeZone: "UTC" });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const added = await put(alarms + "/additional" + query, { expectedRevision: saved.data.item.sync_revision });
  assert.equal(added.status, 200, JSON.stringify(added.data));
  const moved = start + 60 * 60000;
  const renamed = await put(path, { ...legacy.items[0], title: "Renamed on an earlier client", scheduled_start: startLabel(moved) });
  assert.equal(renamed.status, 200, JSON.stringify(renamed.data));
  const { items: [roundtrip] } = (await app.call("/api/planner" + query, { cookie })).data;
  assert.equal(roundtrip.title, renamed.data.item.title);
  assert.equal(roundtrip.scheduled_start, startLabel(moved));
  assert.deepEqual(JSON.parse(roundtrip.work_alerts), prefs);
  assert.deepEqual(JSON.parse(roundtrip.additional_work_alerts), extra);
  const jobs = await getJobs();
  assert.equal(jobs.alarms[0].fire_at, moved - 15 * 60000);
  assert.equal(jobs.additional_alarms[0].fire_at, moved - 30 * 60000);
  assert.notEqual(jobs.alarms[0].id, first.data.alarm.id);
  const sameOccurrence = await put(alarms + query, { fireAt: moved - 15 * 60000, timeZone: "UTC" });
  assert.equal(sameOccurrence.data.alarm.id, jobs.alarms[0].id);
  assert.equal((await put(path + query, {
    ...roundtrip, work_alerts: { ...prefs, alarm: { ...prefs.alarm, minutesBefore: 40321 } },
  })).status, 400);
});

test("legacy clients cannot mistake all-day anchors for alert times", async () => {
  const app = setup(), { cookie } = await app.signIn("all-day-alerts@example.test");
  const id = uuid(7962), path = `/api/items/${id}`, current = "all_day_alerts=1";
  const draft = { title: "All-day study", scheduled_start: "2028-02-29T00:00", work_all_day: true };
  const linked = { version: 1, timeZone: "UTC",
    alarm: { enabled: true, mode: "work", at: null, sound: "gentle", snoozeMinutes: 5 },
    notification: { enabled: true, mode: "alarm", at: null },
  };
  const masked = structuredClone(linked);
  masked.alarm.enabled = false;
  masked.notification.enabled = false;
  const put = (url, body) => app.call(url, { method: "PUT", cookie, body });
  const snapshot = suffix => app.call(`/api/planner${suffix}`, { cookie }).then(result => result.data);
  const prefs = row => JSON.parse(row.work_alerts);
  const { store } = browserStore(app, { cookieJar: { value: cookie } });
  await store.init();

  const saved = await put(`${path}?${current}`, { ...draft, work_alerts: linked });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(prefs(saved.data.item), linked);
  const live = app.broadcasts.at(-1).message;
  assert.equal(live.table, "items");
  assert.deepEqual(prefs(live.row), masked);
  assert.deepEqual(JSON.parse(live.all_day_work_alerts), linked);
  FakeSocket.sockets.at(-1).receive(live);
  assert.deepEqual(store.listItems()[0].workAlerts, linked);
  await store.refresh();
  assert.deepEqual(store.listItems()[0].workAlerts, linked);
  const legacy = await snapshot("");
  assert.deepEqual(prefs(legacy.items[0]), masked);
  assert.equal(legacy.items[0].scheduled_start, draft.scheduled_start);
  const upgraded = await snapshot(`?${current}&since=${legacy.planner_version}`);
  assert.notEqual(upgraded.planner_version, legacy.planner_version);
  assert.deepEqual(prefs(upgraded.items[0]), linked);
  assert.deepEqual(await snapshot(`?${current}&since=${upgraded.planner_version}`), {
    unchanged: true, planner_version: upgraded.planner_version,
  });
  const { work_all_day, ...legacyRow } = legacy.items[0];
  const oldEdit = await put(path, { ...legacyRow, title: "Renamed on a legacy device" });
  assert.equal(oldEdit.status, 200, JSON.stringify(oldEdit.data));
  assert.equal(oldEdit.data.item.work_all_day, 1);
  assert.deepEqual(prefs(oldEdit.data.item), masked);
  assert.deepEqual(prefs((await snapshot(`?${current}`)).items[0]), linked);
  const legacyCompletion = await app.call(path, { method: "PATCH", cookie, body: { completed: true } });
  assert.deepEqual(prefs(legacyCompletion.data.item), masked);
  const currentReopen = await app.call(`${path}?${current}`, { method: "PATCH", cookie, body: { completed: false } });
  assert.deepEqual(prefs(currentReopen.data.item), linked);

  const timedNotification = { ...linked, notification: { enabled: true, mode: "manual", at: "2028-02-29T09:00" } };
  const timedAlarm = { ...linked, alarm: { ...linked.alarm, mode: "manual", at: "2028-02-29T12:00" } };
  await put(`${path}?${current}`, { ...draft, work_alerts: timedNotification });
  assert.deepEqual(prefs((await snapshot("")).items[0]), { ...timedNotification, alarm: masked.alarm });
  await put(`${path}?${current}`, { ...draft, work_alerts: timedAlarm });
  assert.equal(app.broadcasts.at(-1).message.table, "items");
  assert.equal(app.broadcasts.at(-1).message.all_day_work_alerts, undefined);
  assert.deepEqual(prefs((await snapshot("")).items[0]), timedAlarm);
  const timedWork = await put(`${path}?${current}`, { ...draft, work_all_day: false, work_alerts: linked });
  assert.deepEqual(prefs(timedWork.data.item), linked, "An intentional midnight start still supports its alerts");
  assert.deepEqual(prefs((await snapshot("")).items[0]), linked);
});

test("repeating work upgrades in place, persists a single deadline and remains owner scoped", async () => {
  const app = setup({ DB: createFakeD1({ through: 14 }) });
  const owner = await app.signIn("repeat-owner@example.test"), other = await app.signIn("repeat-other@example.test");
  const id = uuid(7961), itemPath = `/api/items/${id}`;
  const draft = { title: "Study", scheduled_start: "2028-02-29T10:38", duration_minutes: 77, due_date: "2028-03-01", due_time: "16:15" };
  const rule = { frequency: "weekly", interval: 2, weekdays: [2, 4], until: "2028-03-30" };
  const put = (body, cookie = owner.cookie) => app.call(itemPath, { method: "PUT", body, cookie });
  assert.equal((await put(draft)).status, 200);
  const before = (await app.call("/api/planner", { cookie: owner.cookie })).data;
  assert.equal(before.work_repeat_supported, false);
  assert.equal((await put({ ...draft, work_repeat: rule })).status, 409);

  const migration = fs.readFileSync(path.join(repoRoot, "cloudflare/migrations/0015_work_repeat.sql"), "utf8");
  app.env.DB.raw.exec(migration);
  const upgraded = (await app.call(`/api/planner?since=${encodeURIComponent(before.planner_version)}`, { cookie: owner.cookie })).data;
  assert.equal(upgraded.work_repeat_supported, true);
  assert.equal(upgraded.items.length, 1);
  assert.equal(upgraded.items[0].work_repeat, null);
  for (const body of [
    { ...draft, scheduled_start: null, work_repeat: rule },
    { ...draft, work_repeat: { ...rule, until: "2028-02-28" } },
    { ...draft, work_repeat: "not json" },
  ]) assert.equal((await put(body)).status, 400);

  const saved = await put({ ...draft, work_repeat: rule });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(Store.rowToTask(saved.data.item).workRepeat, rule);
  assert.deepEqual(Store.rowToTask((await put(saved.data.item)).data.item).workRepeat, rule);
  const olderSave = await put({ ...draft, title: "Study edited", scheduled_start: "2028-02-29T10:39" });
  assert.deepEqual(Store.rowToTask(olderSave.data.item).workRepeat, rule);
  assert.equal((await put({ ...draft, work_repeat: null }, other.cookie)).status, 404);
  const complete = await app.call(itemPath, { method: "PATCH", cookie: owner.cookie, body: { completed: true } });
  assert.deepEqual(Store.rowToTask(complete.data.item).workRepeat, rule);
  const snapshot = (await app.call("/api/planner", { cookie: owner.cookie })).data;
  assert.equal(snapshot.items.length, 1);
  assert.equal(snapshot.items[0].due_date, draft.due_date);
  assert.equal(snapshot.items[0].due_time, draft.due_time);
  assert.equal((await put({ ...draft, work_repeat: null })).data.item.work_repeat, null);
  assert.equal((await put({ ...draft, work_repeat: rule })).status, 200);
  assert.equal((await put({ ...draft, scheduled_start: null })).data.item.work_repeat, null);
});

test("bulk overdue completion is owner-scoped, conditional, compact and preserves all other fields", async () => {
  const app = setup(), a = await app.signIn("bulk-a@example.test"), b = await app.signIn("bulk-b@example.test");
  const source = Array.from({ length: 7 }, (_, i) => ({ id: uuid(8000 + i), title: `Bulk ${i}`, notes: "Preserve full notes", due_date: "2026-11-19", due_time: "12:00", scheduled_start: "2026-11-21T09:00", duration_minutes: 90 }));
  await app.call("/api/import", { method: "POST", cookie: a.cookie, body: { itemRows: source } });
  const snapshot = (await app.call("/api/planner", { cookie: a.cookie })).data;
  assert.equal(snapshot.bulk_completion_supported, true);
  const selection = snapshot.items.map(item => ({ id: item.id, expected_revision: item.sync_revision, due_date: item.due_date, due_time: item.due_time }));
  await app.call(`/api/items/${source[0].id}`, { method: "PUT", cookie: a.cookie, body: { ...source[0], due_date: "2026-12-01" } });
  await app.call(`/api/items/${source[1].id}`, { method: "PATCH", cookie: a.cookie, body: { completed: true } });
  await app.call(`/api/items/${source[2].id}`, { method: "DELETE", cookie: a.cookie });
  await app.call(`/api/items/${source[3].id}`, { method: "PUT", cookie: a.cookie, body: { ...source[3], title: "Concurrent edit" } });
  const foreign = await app.call(`/api/items/${uuid(8999)}`, { method: "PUT", cookie: b.cookie, body: { title: "Other owner", due_date: "2026-11-19" } });
  selection.push({ id: foreign.data.item.id, expected_revision: foreign.data.item.sync_revision, due_date: "2026-11-19", due_time: null });
  app.broadcasts.length = 0;
  const response = await app.call("/api/items/complete-overdue", { method: "POST", cookie: a.cookie, body: { items: selection, before: "2026-11-20T13:00:00.000" } });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.deepEqual(response.data.completed.map(item => item.id).sort(), source.slice(4).map(item => item.id).sort());
  assert.ok(response.data.completed.every(item => Object.keys(item).sort().join() === "id,sync_revision,updated_at"));
  assert.deepEqual(app.broadcasts, [{ userId: a.user.id, message: { reload: true, item_completions: response.data.completed } }]);
  const saved = (await app.call("/api/planner", { cookie: a.cookie })).data.items;
  for (const item of saved.filter(item => source.slice(4).some(value => value.id === item.id))) {
    assert.equal(item.completed, 1); assert.equal(item.notes, "Preserve full notes"); assert.equal(item.duration_minutes, 90); assert.equal(item.scheduled_start, "2026-11-21T09:00");
    assert.equal(response.data.completed.find(value => value.id === item.id).sync_revision, item.sync_revision);
    assert.ok(item.completed_at);
  }
  assert.equal(saved.find(item => item.id === source[0].id).completed, 0);
  assert.equal(saved.find(item => item.id === source[3].id).title, "Concurrent edit");
  assert.equal((await app.call("/api/planner", { cookie: b.cookie })).data.items[0].completed, 0);
});

test("bulk cutoff respects floating deadlines, exact-now and date-only today", async () => {
  const app = setup(), { cookie } = await app.signIn("bulk-boundary@example.test");
  const deadlines = [["2026-11-19", null], ["2026-11-20", "12:59"], ["2026-11-20", "13:00"], ["2026-11-20", null], ["2026-11-21", "09:00"], [null, null]];
  await app.call("/api/import", { method: "POST", cookie, body: { itemRows: deadlines.map(([due_date, due_time], i) => ({ id: uuid(8100 + i), title: `Boundary ${i}`, due_date, due_time })) } });
  const rows = (await app.call("/api/planner", { cookie })).data.items;
  const items = rows.filter(item => item.due_date).map(item => ({ id: item.id, expected_revision: item.sync_revision, due_date: item.due_date, due_time: item.due_time }));
  const body = { items, before: "2026-11-20T13:00:00.000" };
  const result = await app.call("/api/items/complete-overdue", { method: "POST", cookie, body });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.deepEqual(result.data.completed.map(item => item.id).sort(), [uuid(8100), uuid(8101)]);
  assert.equal((await app.call("/api/items/complete-overdue", { method: "POST", cookie, body })).data.completed.length, 0, "safe replay cannot complete extra rows");
});

test("bulk requests fit D1 binding limits and reject oversized, invalid and cross-site writes", async () => {
  const app = setup(), { cookie } = await app.signIn("bulk-limit@example.test");
  await app.call("/api/import", { method: "POST", cookie, body: { itemRows: Array.from({ length: 200 }, (_, i) => ({ id: uuid(8200 + i), title: `Task ${i}`, due_date: "2026-11-19" })) } });
  const items = (await app.call("/api/planner", { cookie })).data.items.map(item => ({ id: item.id, expected_revision: item.sync_revision, due_date: item.due_date, due_time: item.due_time }));
  const body = { items, before: "2026-11-20T13:00:00.000" };
  assert.equal((await app.call("/api/items/complete-overdue", { method: "POST", body })).status, 401);
  assert.equal((await app.call("/api/items/complete-overdue", { method: "POST", cookie, origin: "https://evil.test", body })).status, 403);
  for (const invalid of [{ ...body, items: [...items, items[0]] }, { ...body, items: [items[0], items[0]] }, { ...body, items: [{ ...items[0], expected_revision: -1 }] }, { ...body, before: "not a date" }]) {
    assert.equal((await app.call("/api/items/complete-overdue", { method: "POST", cookie, body: invalid })).status, 400);
  }
  app.broadcasts.length = 0;
  const result = await app.call("/api/items/complete-overdue", { method: "POST", cookie, body });
  assert.equal(result.status, 200, JSON.stringify(result.data)); assert.equal(result.data.completed.length, 200); assert.equal(app.broadcasts.length, 1);
});

test("password accounts: sign-up, sign-in, HttpOnly hashed sessions, and no email is ever sent", async () => {
  const app = setup();
  const created = await app.call("/api/auth/sign-up", { method: "POST", body: { email: "Duck@School.test", password: PASSWORD } });
  assert.equal(created.status, 201);
  assert.equal(created.data.user.email, "duck@school.test");
  assert.equal(created.data.user.hasPassword, true);
  assert.match(created.data.recoveryCode, /^[2-9A-HJKMNP-Z]{5}(-[2-9A-HJKMNP-Z]{5}){3}$/);
  const cookie = created.headers.get("set-cookie");
  assert.match(cookie, /^duckplan_session=.*HttpOnly.*Secure/);
  const session = await app.call("/api/session", { cookie: cookie.split(";")[0] });
  assert.equal(session.data.user.id, created.data.user.id);
  assert.deepEqual(session.data.providers, { password: true, google: false, github: false });
  assert.ok(!("password_hash" in session.data.user), "the hash never leaves the server");

  const row = app.env.DB.raw.prepare("SELECT password_hash, recovery_hash FROM users").get();
  assert.match(row.password_hash, /^pbkdf2-sha256\$50000\$/);
  assert.ok(!row.password_hash.includes(PASSWORD) && row.recovery_hash !== created.data.recoveryCode, "only hashes are stored");
  const stored = app.env.DB.raw.prepare("SELECT token_hash FROM sessions").all();
  assert.ok(stored.every((entry) => !cookie.includes(entry.token_hash)), "only a hash of the session token is stored");

  const duplicate = await app.call("/api/auth/sign-up", { method: "POST", body: { email: "duck@school.test", password: "something else" } });
  assert.equal(duplicate.status, 409);
  assert.equal((await app.call("/api/auth/sign-up", { method: "POST", body: { email: "short@school.test", password: "1234567" } })).status, 400);
  assert.equal((await app.call("/api/auth/sign-up", { method: "POST", body: { email: "not-an-email", password: PASSWORD } })).status, 400);

  const wrong = await app.call("/api/auth/sign-in", { method: "POST", body: { email: "duck@school.test", password: "wrong password" } });
  assert.equal(wrong.status, 401);
  assert.equal((await app.call("/api/auth/sign-in", { method: "POST", body: { email: "nobody@school.test", password: PASSWORD } })).data.error, wrong.data.error, "unknown emails get the same answer");
  const again = await app.call("/api/auth/sign-in", { method: "POST", body: { email: " DUCK@school.test ", password: PASSWORD } });
  assert.equal(again.status, 200);
  assert.equal(again.data.user.id, created.data.user.id);

  assert.equal(app.emails.length, 0, "nothing is ever emailed");

  const signedOut = await app.call("/api/auth/sign-out", { method: "POST", cookie: cookie.split(";")[0] });
  assert.match(signedOut.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await app.call("/api/session", { cookie: cookie.split(";")[0] })).data.user, null);
});

test("wrong passwords are limited per account, and a right one clears the count", async () => {
  const app = setup();
  await app.signIn("a@a.test");
  const attempt = (password) => app.call("/api/auth/sign-in", { method: "POST", body: { email: "a@a.test", password } });
  for (let tries = 0; tries < 9; tries += 1) assert.equal((await attempt("nope nope")).status, 401);
  assert.equal((await attempt(PASSWORD)).status, 200, "a right password before the limit still works");
  for (let tries = 0; tries < 10; tries += 1) assert.equal((await attempt("nope nope")).status, 401);
  const locked = await attempt(PASSWORD);
  assert.equal(locked.status, 429);
  assert.match(locked.data.error, /Too many wrong tries.*15 minutes/);
  await app.signIn("b@b.test");
  assert.equal((await app.call("/api/auth/sign-in", { method: "POST", body: { email: "b@b.test", password: PASSWORD } })).status, 200, "the limit is per account");
});

test("a recovery code resets a forgotten password once, signs out other devices, and is replaced", async () => {
  const app = setup();
  const first = await app.signIn("a@a.test");
  const reset = (recoveryCode, newPassword = "brand new pass") => app.call("/api/auth/recover", { method: "POST", body: { email: "a@a.test", recoveryCode, newPassword } });
  assert.equal((await reset("AAAAA-AAAAA-AAAAA-AAAAA")).status, 400);

  // Codes are forgiving about case and dashes.
  const done = await reset(first.recoveryCode.toLowerCase().replace(/-/g, " "));
  assert.equal(done.status, 200);
  assert.notEqual(done.data.recoveryCode, first.recoveryCode);
  assert.equal((await app.call("/api/session", { cookie: first.cookie })).data.user, null, "old sessions are signed out");
  assert.equal((await app.call("/api/auth/sign-in", { method: "POST", body: { email: "a@a.test", password: PASSWORD } })).status, 401);
  assert.equal((await app.call("/api/auth/sign-in", { method: "POST", body: { email: "a@a.test", password: "brand new pass" } })).status, 200);
  assert.equal((await reset(first.recoveryCode)).status, 400, "a used code stops working");
  assert.equal((await reset(done.data.recoveryCode, "third password")).status, 200);
});

test("signed in, changing the password needs the current one and signs out other devices", async () => {
  const app = setup();
  const laptop = await app.signIn("a@a.test");
  const phone = await app.signIn("a@a.test");
  const change = (currentPassword, newPassword) => app.call("/api/auth/password", { method: "POST", cookie: laptop.cookie, body: { currentPassword, newPassword } });
  assert.equal((await app.call("/api/auth/password", { method: "POST", body: { currentPassword: PASSWORD, newPassword: "x".repeat(9) } })).status, 401);
  assert.equal((await change("not it at all", "a new password")).status, 401);
  const changed = await change(PASSWORD, "a new password");
  assert.equal(changed.status, 200);
  assert.equal(changed.data.recoveryCode, null, "an account that already has a code keeps it");
  assert.ok((await app.call("/api/session", { cookie: laptop.cookie })).data.user, "this device stays signed in");
  assert.equal((await app.call("/api/session", { cookie: phone.cookie })).data.user, null, "other devices are signed out");

  const fresh = await app.call("/api/auth/recovery-code", { method: "POST", cookie: laptop.cookie, body: { password: "a new password" } });
  assert.equal(fresh.status, 200);
  assert.equal((await app.call("/api/auth/recover", { method: "POST", body: { email: "a@a.test", recoveryCode: laptop.recoveryCode, newPassword: "x".repeat(9) } })).status, 400, "the old code is replaced");
  assert.equal((await app.call("/api/auth/recover", { method: "POST", body: { email: "a@a.test", recoveryCode: fresh.data.recoveryCode, newPassword: "x".repeat(9) } })).status, 200);
});

test("the API needs a session and refuses cross-site writes", async () => {
  const app = setup();
  assert.equal((await app.call("/api/planner")).status, 401);
  assert.equal((await app.call(`/api/items/${uuid(1)}`, { method: "PUT", body: { title: "x" } })).status, 401);
  const { cookie } = await app.signIn("a@a.test");
  const crossSite = await app.call(`/api/items/${uuid(1)}`, { method: "PUT", cookie, origin: "https://evil.test", body: { title: "x" } });
  assert.equal(crossSite.status, 403);
  const notJson = await handleRequest(new Request(`${ORIGIN}/api/items/${uuid(1)}`, { method: "PUT", headers: { Cookie: cookie, "Content-Type": "text/plain" }, body: "{}" }), app.env, app.ctx);
  assert.equal(notJson.status, 415, "form posts can't reach the JSON API");
});

test("user A can't read or change user B's rows (replaces the Postgres RLS test)", async () => {
  const app = setup();
  const a = await app.signIn("a@a.test");
  const b = await app.signIn("b@b.test");
  assert.equal((await app.call(`/api/classes/${uuid(10)}`, { method: "PUT", cookie: a.cookie, body: { name: "Calc", color: "#538fc5" } })).status, 200);
  assert.equal((await app.call(`/api/items/${uuid(20)}`, { method: "PUT", cookie: a.cookie, body: { title: "A's task", class_id: uuid(10) } })).status, 200);

  const bView = await app.call("/api/planner", { cookie: b.cookie });
  assert.match(bView.data.planner_version, /^8:[a-f0-9]{32}:\d+$/);
  const { planner_version, ...bPlanner } = bView.data;
  assert.deepEqual(bPlanner, { classes: [], items: [], templates: [], resources: [], organization: { urgency_days: 2 }, goals: [], habits: [], habit_checkins: [], notes: [], work_alerts_supported: true, task_details_supported: true, settings_adoption_supported: true, bulk_completion_supported: true, all_day_work_supported: true, additional_work_alerts_supported: true, before_work_alerts_supported: true, work_repeat_supported: true });
  assert.equal((await app.call(`/api/items/${uuid(20)}`, { method: "PUT", cookie: b.cookie, body: { title: "hijack" } })).status, 404);
  assert.equal((await app.call(`/api/items/${uuid(20)}`, { method: "PATCH", cookie: b.cookie, body: { completed: true } })).status, 404);
  assert.equal((await app.call(`/api/items/${uuid(20)}`, { method: "DELETE", cookie: b.cookie })).status, 200);
  assert.equal((await app.call(`/api/classes/${uuid(10)}`, { method: "PUT", cookie: b.cookie, body: { name: "Mine now", color: "#000000" } })).status, 404);
  const linked = await app.call(`/api/items/${uuid(21)}`, { method: "PUT", cookie: b.cookie, body: { title: "Uses A's class", class_id: uuid(10) } });
  assert.equal(linked.status, 400, "an item can only point at its owner's class");

  const aView = await app.call("/api/planner", { cookie: a.cookie });
  assert.deepEqual(aView.data.items.map((row) => [row.title, row.completed, row.deleted_at]), [["A's task", 0, null]]);
  assert.equal(aView.data.classes[0].name, "Calc");

  // The schema refuses the same thing even if Worker code forgot the check.
  assert.throws(() => app.env.DB.raw.prepare("INSERT INTO items (id, user_id, class_id, title) VALUES (?, ?, ?, 'x')").run(uuid(22), b.user.id, uuid(10)), /another user/);
});

test("items keep the deadline/schedule split, track completed_at, soft-delete, and broadcast", async () => {
  const app = setup();
  const { cookie, user } = await app.signIn("a@a.test");
  const id = uuid(30);
  const saved = await app.call(`/api/items/${id}`, { method: "PUT", cookie, body: { title: "Quiz", type: "test", priority: "high", due_date: "2026-11-03", due_time: "08:30", scheduled_start: "2026-11-02T19:00", duration_minutes: 60, completed: false, source: "axis", axis_uid: "spoof" } });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.data.item.due_date, saved.data.item.due_time, saved.data.item.scheduled_start], ["2026-11-03", "08:30", "2026-11-02T19:00"]);
  assert.deepEqual([saved.data.item.source, saved.data.item.axis_uid], ["manual", null], "the browser can't write Axis bookkeeping");
  assert.deepEqual(app.broadcasts.at(-1), { userId: user.id, message: { table: "items", row: saved.data.item } });

  const done = await app.call(`/api/items/${id}`, { method: "PATCH", cookie, body: { completed: true } });
  assert.ok(done.data.item.completed_at);
  const resaved = await app.call(`/api/items/${id}`, { method: "PUT", cookie, body: { ...saved.data.item, completed: true, title: "Quiz (edited)" } });
  assert.equal(resaved.data.item.completed_at, done.data.item.completed_at, "editing a completed task keeps when it was completed");
  assert.equal((await app.call(`/api/items/${id}`, { method: "PATCH", cookie, body: { completed: false } })).data.item.completed_at, null);

  assert.equal((await app.call(`/api/items/${id}`, { method: "PUT", cookie, body: { title: "x", due_date: "2026-02-30" } })).status, 400);
  assert.equal((await app.call(`/api/items/${id}`, { method: "PUT", cookie, body: { title: "" } })).status, 400);
  assert.equal((await app.call("/api/items/not-a-uuid", { method: "PUT", cookie, body: { title: "x" } })).status, 400);

  await app.call(`/api/items/${id}`, { method: "DELETE", cookie });
  assert.equal((await app.call("/api/planner", { cookie })).data.items.length, 0);
  assert.ok(app.env.DB.raw.prepare("SELECT deleted_at FROM items WHERE id = ?").get(id).deleted_at, "deletes set deleted_at instead of removing the row");
  assert.ok(app.broadcasts.at(-1).message.row.deleted_at, "other devices hear about the deletion");
});

test("schema checks reject bad colors, dates, and times even without the Worker's validation", () => {
  const { env } = createFakeEnv();
  const db = env.DB.raw;
  db.prepare("INSERT INTO users (id, email) VALUES ('u', 'u@a.test')").run();
  const addClass = (id, color) => db.prepare("INSERT INTO classes (id, user_id, name, color) VALUES (?, 'u', 'C', ?)").run(id, color);
  addClass("c-ok", "#A1b2C3");
  for (const color of ["#12345g", "123456", "#12345", "#1234567"]) assert.throws(() => addClass(`c-${color}`, color), /CHECK/, color);
  const addItem = (id, column, value) => db.prepare(`INSERT INTO items (id, user_id, title, ${column}) VALUES (?, 'u', 'x', ?)`).run(id, value);
  addItem("i-ok", "scheduled_start", "2026-11-04T15:30");
  for (const value of ["2026-11-04 15:30", "2026-13-04T15:30", "2026-11-04T99:30", "soon"]) assert.throws(() => addItem(`i-${value}`, "scheduled_start", value), /CHECK/, value);
  assert.throws(() => addItem("i-date", "due_date", "2026-02-30"), /CHECK/);
});

test("the live endpoint requires a session and same-origin, then hands off to the user's Durable Object", async () => {
  const app = setup();
  const { cookie, user } = await app.signIn("a@a.test");
  const upgrade = { Upgrade: "websocket" };
  assert.equal((await app.call("/api/live", { headers: upgrade })).status, 401);
  assert.equal((await app.call("/api/live", { cookie, headers: { ...upgrade, Origin: "https://evil.test" } })).status, 403);
  const ok = await app.call("/api/live", { cookie, headers: upgrade });
  assert.equal(ok.data, `live socket for ${user.id}`);
});

test("Axis connect imports classes and items, re-syncs without duplicates, and never returns the link", async () => {
  const app = setup();
  const { cookie } = await app.signIn("a@a.test");
  const bad = await app.call("/api/axis", { method: "POST", cookie, body: { mode: "connect", icalUrl: "https://evil.test/podium/feed/iCal.aspx" } });
  assert.equal(bad.status, 400);
  assert.equal(app.feedRequests.length, 0, "links outside myschoolapp.com are never fetched");

  const connected = await app.call("/api/axis", { method: "POST", cookie, body: { mode: "connect", icalUrl: FEED_LINK } });
  assert.equal(connected.status, 200, JSON.stringify(connected.data));
  assert.deepEqual([connected.data.added, connected.data.classesAdded], [5, 4]);
  assert.equal(app.feedRequests[0].url, FEED_LINK.replace("webcal://", "https://"));
  assert.equal(app.feedRequests[0].init.redirect, "manual");
  assert.deepEqual(app.broadcasts.at(-1).message, { reload: true });

  const status = await app.call("/api/axis", { cookie });
  assert.equal(status.data.connected, true);
  assert.ok(!JSON.stringify(status.data).includes("made-up-test-token"), "the feed link never leaves the server");

  const planner = (await app.call("/api/planner", { cookie })).data;
  assert.equal(planner.items.length, 5);
  assert.ok(planner.items.every((row) => row.source === "axis" && row.class_id && row.due_time === null));
  const quiz = planner.items.find((row) => row.title === "Unit 1 Quiz");
  assert.equal(quiz.type, "test");

  // The student completes one item and edits another's priority; then the feed drops an item and renames one.
  await app.call(`/api/items/${quiz.id}`, { method: "PATCH", cookie, body: { completed: true } });
  const proposal = planner.items.find((row) => row.title === "Project Proposal");
  await app.call(`/api/items/${proposal.id}`, { method: "PUT", cookie, body: { ...proposal, priority: "high", scheduled_start: "2026-11-05T15:00" } });
  app.setFeed(fixture.replace("Unit 1 Quiz", "Unit 1 Quiz (moved)").replace("Project Proposal", "Project Proposal v2").replace(/BEGIN:VEVENT(?:(?!END:VEVENT)[\s\S])*Lab Report(?:(?!END:VEVENT)[\s\S])*END:VEVENT\r?\n/, ""));
  app.env.DB.raw.prepare("UPDATE axis_connections SET last_attempted_at = '2000-01-01T00:00:00.000Z'").run();
  const resync = await app.call("/api/axis", { method: "POST", cookie, body: { mode: "sync" } });
  assert.deepEqual([resync.data.added, resync.data.updated, resync.data.removed, resync.data.classesAdded], [0, 1, 1, 0]);

  const after = (await app.call("/api/planner", { cookie })).data.items;
  assert.equal(after.length, 5, "re-syncs never create duplicates and never delete");
  assert.equal(after.find((row) => row.id === quiz.id).title, "Unit 1 Quiz", "completed items are never touched");
  const renamed = after.find((row) => row.id === proposal.id);
  assert.deepEqual([renamed.title, renamed.priority, renamed.scheduled_start], ["Project Proposal v2", "high", "2026-11-05T15:00"], "Axis only rewrites the fields it owns");
  assert.equal(after.find((row) => row.title.startsWith("Lab Report")).axis_missing, 1);

  assert.equal((await app.call("/api/axis", { method: "POST", cookie, body: { mode: "sync" } })).status, 429, "Sync now is rate limited");
  const runs = app.env.DB.raw.prepare("SELECT status FROM sync_runs").all();
  assert.deepEqual(runs.map((row) => row.status), ["ok", "ok"]);

  await app.call("/api/axis", { method: "DELETE", cookie });
  assert.equal((await app.call("/api/axis", { cookie })).data.connected, false);
  assert.equal((await app.call("/api/planner", { cookie })).data.items.length, 5, "disconnecting keeps imported items");
});

test("a failing feed records the error without leaking details", async () => {
  const app = setup();
  const { cookie } = await app.signIn("a@a.test");
  await app.call("/api/axis", { method: "POST", cookie, body: { mode: "connect", icalUrl: FEED_LINK } });
  app.setFeed("<html>not a calendar</html>");
  app.env.DB.raw.prepare("UPDATE axis_connections SET last_attempted_at = NULL").run();
  const failed = await app.call("/api/axis", { method: "POST", cookie, body: { mode: "sync" } });
  assert.equal(failed.status, 502);
  assert.match((await app.call("/api/axis", { cookie })).data.lastError, /didn't return an Axis calendar/);
});

test("the cron trigger re-syncs only connections that are due, oldest first", async () => {
  const app = setup({ AXIS_SYNC_INTERVAL_HOURS: "4", AXIS_SYNC_PER_RUN: "1" });
  const a = await app.signIn("a@a.test");
  const b = await app.signIn("b@b.test");
  await app.call("/api/axis", { method: "POST", cookie: a.cookie, body: { mode: "connect", icalUrl: FEED_LINK } });
  await app.call("/api/axis", { method: "POST", cookie: b.cookie, body: { mode: "connect", icalUrl: FEED_LINK } });
  assert.deepEqual(await syncDueConnections(app.env, { fetchImpl: app.fetchImpl }), { ok: 0, failed: 0 }, "nothing is due yet");
  app.env.DB.raw.prepare("UPDATE axis_connections SET last_attempted_at = ? WHERE user_id = ?").run("2000-01-01T00:00:00.000Z", b.user.id);
  app.env.DB.raw.prepare("UPDATE axis_connections SET last_attempted_at = ? WHERE user_id = ?").run("2001-01-01T00:00:00.000Z", a.user.id);
  assert.deepEqual(await syncDueConnections(app.env, { fetchImpl: app.fetchImpl }), { ok: 1, failed: 0 });
  const attempted = app.env.DB.raw.prepare("SELECT user_id, last_attempted_at FROM axis_connections ORDER BY last_attempted_at").all();
  assert.equal(attempted[0].user_id, a.user.id, "B (the oldest) went first; A waits for the next run");
});

test("Google sign-in uses state, nonce, and PKCE, and never takes over a password account", async () => {
  const app = setup({ GOOGLE_CLIENT_ID: "client-123", GOOGLE_CLIENT_SECRET: "secret" });
  // Password accounts' emails are unverified, so someone may have registered this address first.
  await app.signIn("taken@school.test");
  const start = await app.call("/api/auth/google?next=/");
  assert.equal(start.status, 302);
  const google = new URL(start.headers.get("location"));
  assert.equal(google.host, "accounts.google.com");
  assert.equal(google.searchParams.get("code_challenge_method"), "S256");
  assert.equal(google.searchParams.get("redirect_uri"), `${ORIGIN}/api/auth/google/callback`);
  const oauthCookie = start.headers.get("set-cookie").split(";")[0];

  const wrongState = await app.call("/api/auth/google/callback?code=c&state=nope", { cookie: oauthCookie });
  assert.match(new URL(wrongState.headers.get("location")).searchParams.get("sign_in_error"), /timed out/);

  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = { iss: "https://accounts.google.com", aud: "client-123", exp: Math.floor(Date.now() / 1000) + 600, nonce: google.searchParams.get("nonce"), sub: "g-1", email: "student@school.test", email_verified: true, name: "Student" };
  const realFetch = globalThis.fetch;
  let tokenRequest = null;
  globalThis.fetch = async (url, init) => { tokenRequest = { url, body: new URLSearchParams(init.body) }; return Response.json({ id_token: `x.${encode(claims)}.sig` }); };
  const finish = () => app.call(`/api/auth/google/callback?code=abc&state=${google.searchParams.get("state")}`, { cookie: oauthCookie });
  const sessionFrom = async (response) => (await app.call("/api/session", { cookie: response.headers.getSetCookie().find((value) => value.startsWith("duckplan_session=")).split(";")[0] })).data.user;
  try {
    const done = await finish();
    assert.equal(done.status, 302);
    assert.equal(done.headers.get("location"), `${ORIGIN}/`);
    assert.ok(tokenRequest.body.get("code_verifier"));
    const user = await sessionFrom(done);
    assert.equal(user.email, "student@school.test");
    assert.equal(user.hasPassword, false);
    assert.equal((await sessionFrom(await finish())).id, user.id, "the same Google account signs back into the same planner");

    // A Google account can add a password, and then gets its first recovery code.
    const googleCookie = (await finish()).headers.getSetCookie().find((value) => value.startsWith("duckplan_session=")).split(";")[0];
    const added = await app.call("/api/auth/password", { method: "POST", cookie: googleCookie, body: { newPassword: "now with a password" } });
    assert.equal(added.status, 200);
    assert.ok(added.data.recoveryCode);
    assert.equal((await app.call("/api/auth/sign-in", { method: "POST", body: { email: "student@school.test", password: "now with a password" } })).data.user.id, user.id);
    assert.equal((await sessionFrom(await finish())).id, user.id, "Google still works after adding a password");

    Object.assign(claims, { sub: "g-2", email: "taken@school.test" });
    const takeover = await finish();
    assert.match(new URL(takeover.headers.get("location")).searchParams.get("sign_in_error"), /already has a DuckPlan password account/);
    assert.ok(!takeover.headers.getSetCookie().some((value) => value.startsWith("duckplan_session=")), "no session for the password account");

    claims.email_verified = false;
    const unverified = await finish();
    assert.match(new URL(unverified.headers.get("location")).searchParams.get("sign_in_error"), /didn't confirm/);
  } finally { globalThis.fetch = realFetch; }
});

test("the Worker serves a cloud-config.js that turns cloud sync on, and passes other paths to static assets", async () => {
  const app = setup({ ASSETS: { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) } });
  const config = await app.call("/cloud-config.js");
  assert.match(config.data, /apiUrl: "\/api"/);
  assert.equal((await app.call("/index.html")).data, "asset /index.html");
  assert.match(fs.readFileSync(path.join(repoRoot, "landing/cloud-config.js"), "utf8"), /apiUrl: ""/, "the static copy stays local-only");
});

// The real browser store, driven against the real Worker ----------------------------------------

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) };
}
class FakeSocket {
  static sockets = [];
  constructor(url) { this.url = url; FakeSocket.sockets.push(this); }
  send() {}
  close() { this.closed = true; }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
}
function browserStore(app, { cookieJar, storage = memoryStorage(), href = `${ORIGIN}/` } = {}) {
  const location = { href, assign(url) { this.assigned = url; } };
  const history = { state: null, replaceState(state, title, url) { location.href = new URL(url, ORIGIN).href; } };
  const fetchImpl = async (url, init = {}) => {
    const headers = { ...(init.headers || {}), Origin: ORIGIN };
    if (cookieJar.value) headers.Cookie = cookieJar.value;
    const response = await handleRequest(new Request(new URL(url, ORIGIN), { ...init, headers }), app.env, app.ctx, { fetchImpl: app.fetchImpl });
    await app.ctx.settle();
    const setCookie = response.headers.get("set-cookie");
    if (setCookie?.startsWith("duckplan_session=")) cookieJar.value = setCookie.includes("Max-Age=0") ? null : setCookie.split(";")[0];
    return response;
  };
  const store = Store.createPlannerStore({
    storage, model: Model, defaultClasses: () => [{ id: "personal", name: "Personal", color: "#c48b34", code: "★" }],
    defaultTasks: () => [{ id: "demo-1", title: "Local demo", className: "Personal", dueDate: "2026-11-04" }],
    config: { apiUrl: "/api" }, redirectPath: "/", fetchImpl, WebSocketImpl: FakeSocket, locationRef: location, historyRef: history, documentRef: null,
  });
  return { store, location };
}

test("browser store: creating an account signs in, imports local tasks once, and syncs writes to D1", async () => {
  const app = setup();
  const jar = { value: null };
  const { store } = browserStore(app, { cookieJar: jar });
  await store.init();
  assert.equal(store.mode, "local");
  const reasons = [];
  store.subscribe(({ reason }) => reasons.push(reason));
  const recoveryCode = await store.signUp("a@a.test", PASSWORD);
  assert.match(recoveryCode, /^[2-9A-Z]{5}-/);
  assert.equal(store.mode, "cloud");
  assert.equal(store.user.email, "a@a.test");
  assert.ok(reasons.includes("auth"));
  assert.equal(FakeSocket.sockets.at(-1).url, "wss://duckplan.test/api/live");

  assert.equal(await store.localImportOffer(), 1);
  assert.equal(await store.importLocalTasks(), 1);
  assert.equal(await store.localImportOffer(), 0, "the offer only appears once per account");
  const [imported] = store.listItems();
  assert.equal(store.classById(imported.classId).name, "Personal");

  const added = await store.upsertItem({ title: "Essay", dueDate: "2026-11-06", dueTime: "23:59", priority: "High", classId: imported.classId });
  await store.toggleComplete(added.id, true);
  await store.deleteItem(imported.id);
  const rows = (await app.call("/api/planner", { cookie: jar.value })).data.items;
  assert.deepEqual(rows.map((row) => [row.title, row.priority, row.due_time, row.completed]), [["Essay", "high", "23:59", 1]]);
});

test("browser store imports a local repeat rule and reloads it as one signed-in task", async () => {
  const app = setup(), storage = memoryStorage(), cookieJar = { value: null };
  const client = () => browserStore(app, { cookieJar, storage }).store;
  const local = client();
  await local.init();
  assert.equal(local.supportsWorkRepeat, true);
  const rule = { frequency: "daily", interval: 3, count: 12 };
  const draft = { title: "Study and review", scheduledStart: "2028-02-29T10:38", durationMinutes: 77, dueDate: "2028-03-01", dueTime: "16:15" };
  await assert.rejects(local.upsertItem({ ...draft, scheduledStart: null, workRepeat: rule }), /choose a work date/i);
  await local.upsertItem({ ...draft, workRepeat: rule });
  const store = client();
  await store.init();
  const replay = store.listItems().find(item => item.title === draft.title);
  assert.deepEqual(replay.workRepeat, rule);
  await store.signUp("repeat-import@example.test", PASSWORD);
  assert.equal(store.supportsWorkRepeat, true);
  assert.equal(await store.importLocalTasks(), 2);

  const account = client();
  await account.init();
  const matches = account.listItems().filter(item => item.title === draft.title);
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].workRepeat, rule);
  assert.equal(matches[0].dueDate, draft.dueDate);
  assert.equal(matches[0].dueTime, draft.dueTime);
  assert.equal(matches[0].durationMinutes, 77);
  const cleared = await account.upsertItem({ ...matches[0], workRepeat: null });
  assert.equal(cleared.workRepeat, null);
  assert.equal(cleared.dueDate, draft.dueDate);
});

test("browser store: live messages from another device update the cache, and failed writes roll back", async () => {
  const app = setup();
  const a = await app.signIn("a@a.test");
  const jar = { value: a.cookie };
  const { store } = browserStore(app, { cookieJar: jar });
  await store.init();
  const socket = FakeSocket.sockets.at(-1);
  socket.receive({ table: "items", row: { id: uuid(40), title: "From phone", priority: "medium", completed: 0, deleted_at: null } });
  assert.deepEqual(store.listItems().map((task) => task.title), ["From phone"]);
  socket.receive({ table: "items", row: { id: uuid(40), title: "From phone", priority: "medium", completed: 0, deleted_at: "2026-11-04T00:00:00Z" } });
  assert.equal(store.listItems().length, 0, "a soft delete elsewhere removes the task here");

  const reasons = [];
  store.subscribe(({ reason }) => reasons.push(reason));
  await assert.rejects(store.upsertItem({ title: "" }), /Title is required/);
  assert.equal(store.listItems().length, 0);
  assert.deepEqual(reasons, ["local", "error"], "failed writes roll back; unchanged revalidation avoids another redraw");

  await store.signOut();
  assert.equal(store.mode, "local");
  assert.equal(jar.value, null);
});

test("browser store: wrong passwords stay local, recovery and password changes work, and Google errors show once", async () => {
  const app = setup();
  const created = await app.signIn("a@a.test");
  const jar = { value: null };
  const { store, location } = browserStore(app, { cookieJar: jar, href: `${ORIGIN}/?sign_in_error=Google%20sign-in%20was%20cancelled.#settings` });
  await store.init();
  assert.equal(store.mode, "local");
  assert.equal(store.takeAuthError(), "Google sign-in was cancelled.");
  assert.equal(store.takeAuthError(), null);
  assert.equal(location.href, `${ORIGIN}/#settings`, "the error is removed from the address bar");

  await assert.rejects(store.signIn("a@a.test", "wrong password"), /don't match/);
  assert.equal(store.mode, "local");
  const nextCode = await store.recoverAccount("a@a.test", created.recoveryCode, "fresh password");
  assert.ok(nextCode && nextCode !== created.recoveryCode);
  assert.equal(store.mode, "cloud");
  assert.equal(await store.changePassword("fresh password", "fresher password"), null);
  assert.ok(await store.newRecoveryCode("fresher password"));
  await store.signOut();
  await store.signIn("a@a.test", "fresher password");
  assert.equal(store.user.id, created.user.id);
});

test("browser store: GitHub readiness, sign-in routing and explicit linking preserve the active account", async () => {
  const app = setup({ GITHUB_CLIENT_ID: "fixture-client", GITHUB_CLIENT_SECRET: "fixture-secret" });
  const jar = { value: null }, { store, location } = browserStore(app, { cookieJar: jar });
  await store.init(); assert.equal(store.providers.github, true);
  await store.signInWithGitHub(); assert.equal(location.assigned, "/api/auth/github?next=%2F");
  await assert.rejects(store.connectGitHub(), /Sign in to DuckPlan/);
  await store.signUp("github-link@fixture.test", PASSWORD); const userId = store.user.id;
  await store.connectGitHub(); const url = new URL(location.assigned);
  assert.equal(url.origin, "https://github.com"); assert.equal(store.user.id, userId);
  const transaction = app.env.DB.raw.prepare("SELECT intent, user_id FROM github_oauth_transactions").get();
  assert.equal(transaction.intent, "link"); assert.equal(transaction.user_id, userId);
  const disabled = browserStore(setup(), { cookieJar: { value: null } }).store;
  await disabled.init(); await assert.rejects(disabled.signInWithGitHub(), /isn't connected/);
});

test("10,000 tasks: 50 unchanged refreshes read only owner version, never planner collections", async () => {
  const app = setup(), a = await app.signIn("budget-a@fixture.test"), b = await app.signIn("budget-b@fixture.test");
  app.env.DB.raw.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10000)
    INSERT INTO items(id,user_id,title) SELECT 'budget-'||i, ?, 'Task '||i FROM n`).run(a.user.id);
  const initial = (await app.call("/api/planner", { cookie: a.cookie })).data;
  assert.equal(initial.items.length, 10000); assert.match(initial.planner_version, /^8:[a-f0-9]{32}:\d+$/);
  const queries = [], prepare = app.env.DB.prepare;
  app.env.DB.prepare = sql => { queries.push(sql); return prepare(sql); };
  for (let i=0; i<50; i++) {
    const result = await app.call(`/api/planner?since=${encodeURIComponent(initial.planner_version)}`, { cookie: a.cookie });
    assert.equal(result.status, 200); assert.deepEqual(result.data, { unchanged: true, planner_version: initial.planner_version });
    assert.match(result.headers.get("cache-control"), /no-store/);
  }
  assert.equal(queries.filter(sql => /FROM planner_versions/.test(sql)).length, 50);
  assert.equal(queries.filter(sql => /FROM (items|classes|task_templates|class_resources|planner_preferences|goals|habits|habit_checkins|notes)\b/.test(sql)).length, 0);
  const foreign = (await app.call(`/api/planner?since=${initial.planner_version}`, { cookie: b.cookie })).data;
  assert.deepEqual(foreign.items, []); assert.notEqual(foreign.planner_version, initial.planner_version); assert.equal(foreign.unchanged, undefined);
  app.env.DB.raw.prepare("UPDATE items SET title='Changed by old writer' WHERE id='budget-1'").run();
  const changed = (await app.call(`/api/planner?since=${initial.planner_version}`, { cookie: a.cookie })).data;
  assert.equal(changed.items.length, 10000); assert.notEqual(changed.planner_version, initial.planner_version);
  assert.equal(changed.items.find(row=>row.id==='budget-1').title, 'Changed by old writer');
  assert.equal((await app.call('/api/planner', { cookie: a.cookie })).data.items.length, 10000, 'old clients retain full response');
});

test("snapshot versions cover every planner collection, rollbacks and owner cascades", async () => {
  const app = setup(), a = await app.signIn('versions@fixture.test'), b = await app.signIn('versions-other@fixture.test'), db=app.env.DB.raw;
  const revision = id => db.prepare('SELECT revision FROM planner_versions WHERE user_id=?').get(id)?.revision;
  db.prepare("INSERT INTO classes(id,user_id,name) VALUES ('support-class',?,'Support')").run(a.user.id);
  db.prepare("INSERT INTO habits(id,user_id,title) VALUES ('support-habit',?,'Support')").run(a.user.id);
  const otherBefore=revision(b.user.id);
  const cases=[
    ['items', "INSERT INTO items(id,user_id,title) VALUES ('v-item',?,'Item')", "id='v-item'", "title='Updated'"],
    ['classes', "INSERT INTO classes(id,user_id,name) VALUES ('v-class',?,'Class')", "id='v-class'", "name='Updated'"],
    ['task_templates', "INSERT INTO task_templates(id,user_id,title) VALUES ('v-template',?,'Template')", "id='v-template'", "title='Updated'"],
    ['class_resources', "INSERT INTO class_resources(id,user_id,class_id,title,url) VALUES ('v-resource',?,'support-class','Resource','https://example.com')", "id='v-resource'", "title='Updated'"],
    ['planner_preferences', "INSERT INTO planner_preferences(user_id) VALUES (?)", 'user_id=?', 'urgency_days=3'],
    ['goals', "INSERT INTO goals(id,user_id,title) VALUES ('v-goal',?,'Goal')", "id='v-goal'", "title='Updated'"],
    ['habits', "INSERT INTO habits(id,user_id,title) VALUES ('v-habit',?,'Habit')", "id='v-habit'", "title='Updated'"],
    ['habit_checkins', "INSERT INTO habit_checkins(user_id,habit_id,date) VALUES (?,'support-habit','2026-11-26')", "habit_id='support-habit'", 'completed=0'],
    ['notes', "INSERT INTO notes(id,user_id,title) VALUES ('v-note',?,'Note')", "id='v-note'", "title='Updated'"],
  ];
  for(const [table,insert,where,update] of cases){
    let before=revision(a.user.id); db.prepare(insert).run(a.user.id); assert.equal(revision(a.user.id),before+1,`${table} insert`);
    const params=where.includes('?')?[a.user.id]:[];
    before=revision(a.user.id); db.prepare(`UPDATE ${table} SET ${update} WHERE ${where}`).run(...params); assert.equal(revision(a.user.id),before+1,`${table} update exactly once`);
    before=revision(a.user.id); db.prepare(`DELETE FROM ${table} WHERE ${where}`).run(...params); assert.equal(revision(a.user.id),before+1,`${table} delete`);
  }
  assert.equal(revision(b.user.id),otherBefore,'other owner is unchanged');
  const before=revision(a.user.id); db.exec('BEGIN'); db.prepare("INSERT INTO notes(id,user_id,title) VALUES ('rollback',?,'Rollback')").run(a.user.id); db.exec('ROLLBACK'); assert.equal(revision(a.user.id),before);
  db.prepare('DELETE FROM users WHERE id=?').run(a.user.id); assert.equal(revision(a.user.id),undefined); assert.equal(revision(b.user.id),otherBefore);
});

test("a snapshot interleaved with a database write never acknowledges a stable version", async()=>{
  const app=setup(), a=await app.signIn('interleave@fixture.test'), prepare=app.env.DB.prepare;
  let injected=false;
  app.env.DB.prepare=sql=>{
    if(!injected && /SELECT \* FROM classes/.test(sql)) { injected=true; app.env.DB.raw.prepare("INSERT INTO notes(id,user_id,title) VALUES ('interleaved',?,'New note')").run(a.user.id); }
    return prepare(sql);
  };
  const snapshot=(await app.call('/api/planner',{cookie:a.cookie})).data;
  assert.ok(injected); assert.equal(snapshot.planner_version,null);
  assert.match((await app.call('/api/planner',{cookie:a.cookie})).data.planner_version,/^8:/);
});

test("browser unchanged refreshes skip collection scans and compact peer completion preserves fields",async()=>{
  const app=setup(), a=await app.signIn('peer-budget@fixture.test');
  await app.call(`/api/items/${uuid(9801)}`,{method:'PUT',cookie:a.cookie,body:{title:'Peer task',notes:'Keep notes',due_date:'2026-11-19',scheduled_start:'2026-11-20T09:00',duration_minutes:90}});
  const {store}=browserStore(app,{cookieJar:{value:a.cookie}}); await store.init();
  const socket=FakeSocket.sockets.at(-1), events=[],queries=[],prepare=app.env.DB.prepare;
  store.subscribe(e=>events.push(e.reason)); app.env.DB.prepare=sql=>{queries.push(sql);return prepare(sql);};
  for(let i=0;i<20;i++) await store.refresh();
  assert.deepEqual(events,[]); assert.equal(queries.filter(sql=>/SELECT \* FROM items/.test(sql)).length,0);
  const task=store.listItems()[0];
  const result=await app.call('/api/items/complete-overdue',{method:'POST',cookie:a.cookie,body:{items:[{id:task.id,expected_revision:task.syncRevision,due_date:'2026-11-19',due_time:null}],before:'2026-11-20T13:00:00.000'}});
  queries.length=0; socket.receive(app.broadcasts.at(-1).message);
  const saved=store.listItems()[0]; assert.equal(saved.completed,true); assert.equal(saved.notes,'Keep notes'); assert.equal(saved.durationMinutes,90); assert.equal(saved.syncRevision,result.data.completed[0].sync_revision);
  assert.equal(queries.length,0,'peer applies compact completion without any database reload');
  socket.receive(app.broadcasts.at(-1).message); assert.equal(events.filter(e=>e==='remote').length,1,'duplicate event is ignored');
  await store.signOut();
});

test("discarded cloud snapshot does not advance version or lose an intervening unseen edit", { timeout: 10000 },async()=>{
  const app=setup(), a=await app.signIn('ack-race@fixture.test');
  for(let i=0;i<2;i++) await app.call(`/api/items/${uuid(9900+i)}`,{method:'PUT',cookie:a.cookie,body:{title:`Original ${i}`}});
  const {store}=browserStore(app,{cookieJar:{value:a.cookie}}); await store.init(); const socket=FakeSocket.sockets.at(-1);
  for(let i=0;i<2;i++) await app.call(`/api/items/${uuid(9900+i)}`,{method:'PUT',cookie:a.cookie,body:{title:`Updated ${i}`}});
  const batch=app.env.DB.batch.bind(app.env.DB); let release,seen; const held=new Promise(r=>release=r),started=new Promise(r=>seen=r); let once=true;
  app.env.DB.batch=async statements=>{
    const data=await batch(statements);
    if(once&&statements.some(s=>/SELECT \* FROM items/.test(s.sql))){once=false;seen();await held;} return data;
  };
  const refresh=store.refresh(); await started;
  socket.receive(app.broadcasts.findLast(e=>e.message.row?.id===uuid(9900)).message); release(); await refresh;
  assert.deepEqual(store.listItems().map(t=>t.title).sort(),['Updated 0','Updated 1']);
  await store.signOut();
});

test("version migration backfills existing owners without rewriting their task data", async()=>{
  const {DatabaseSync}=await import('node:sqlite'), db=new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON');
  for(const name of fs.readdirSync(path.join(repoRoot,'cloudflare/migrations')).filter(n=>n.endsWith('.sql')&&n<'0012'&&n!=='0009_oauth_transactions.sql').sort()) db.exec(fs.readFileSync(path.join(repoRoot,'cloudflare/migrations',name),'utf8'));
  db.exec("INSERT INTO users(id,email) VALUES ('legacy-a','legacy-a@fixture.test'),('legacy-b','legacy-b@fixture.test'); INSERT INTO items(id,user_id,title) VALUES ('legacy-item','legacy-a','Keep legacy item')");
  db.exec(fs.readFileSync(path.join(repoRoot,'cloudflare/migrations/0012_planner_versions.sql'),'utf8'));
  const versions=db.prepare('SELECT * FROM planner_versions ORDER BY user_id').all(); assert.equal(versions.length,2); assert.equal(versions[0].revision,1); assert.notEqual(versions[0].scope,versions[1].scope);
  assert.equal(db.prepare('SELECT title FROM items').get().title,'Keep legacy item');db.exec("UPDATE items SET title='Old SQL writer still invalidates' WHERE id='legacy-item'");assert.equal(db.prepare("SELECT revision FROM planner_versions WHERE user_id='legacy-a'").get().revision,2);db.close();
});

test("compact completion cannot clobber newer edits, and revision gaps reload authoritative state",async()=>{
  const app=setup(),a=await app.signIn('compact-gap@fixture.test'),id=uuid(9990);
  await app.call(`/api/items/${id}`,{method:'PUT',cookie:a.cookie,body:{title:'Original',due_date:'2026-11-19'}});
  const {store}=browserStore(app,{cookieJar:{value:a.cookie}});await store.init();const socket=FakeSocket.sockets.at(-1),task=store.listItems()[0];
  const result=await app.call('/api/items/complete-overdue',{method:'POST',cookie:a.cookie,body:{items:[{id,expected_revision:task.syncRevision,due_date:'2026-11-19',due_time:null}],before:'2026-11-20T13:00:00.000'}});
  const event=app.broadcasts.at(-1).message;
  const edited=await app.call(`/api/items/${id}`,{method:'PUT',cookie:a.cookie,body:{title:'Newer reopened edit',completed:false,due_date:'2026-11-19'}});socket.receive({table:'items',row:edited.data.item});socket.receive(event);
  assert.equal(store.listItems()[0].title,'Newer reopened edit');assert.equal(store.listItems()[0].completed,false);
  const skipped=await app.call(`/api/items/${id}`,{method:'PUT',cookie:a.cookie,body:{title:'Unseen edit',completed:false,due_date:'2026-11-19'}});
  const later=await app.call('/api/items/complete-overdue',{method:'POST',cookie:a.cookie,body:{items:[{id,expected_revision:skipped.data.item.sync_revision,due_date:'2026-11-19',due_time:null}],before:'2026-11-20T13:00:00.000'}});assert.equal(later.data.completed.length,1);
  socket.receive(app.broadcasts.at(-1).message);await store.refresh();assert.equal(store.listItems()[0].title,'Unseen edit');assert.equal(store.listItems()[0].completed,true);assert.ok(later.data.completed[0].sync_revision>result.data.completed[0].sync_revision);await store.signOut();
});
