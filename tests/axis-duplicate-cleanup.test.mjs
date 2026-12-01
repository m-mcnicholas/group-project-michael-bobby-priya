import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { syncUser } from "../cloudflare/src/axis.js";
import { axisCleanupSql } from "../tools/axis-duplicate-cleanup.mjs";
import { createFakeD1, createFakeEnv } from "./support/fake-cloudflare.mjs";

const MIGRATION = new URL("../cloudflare/migrations/0016_axis_duplicate_archive.sql", import.meta.url);
const OLD_TIME = "2026-11-21T00:00:00.000Z";
const NEW_TIME = "2026-11-25T00:00:00.000Z";

function fixture(db = createFakeD1()) {
  const raw = db.raw;
  for (const owner of ["anna", "ben"]) {
    raw.prepare("INSERT INTO users(id,email) VALUES (?,?)").run(owner, owner + "@fixture.test");
    raw.prepare("INSERT INTO classes(id,user_id,name,axis_key) VALUES (?,?,?,?)").run(owner + "-math", owner, "Math", "Math - 1");
  }
  const insert = raw.prepare(`INSERT INTO items
    (id,user_id,class_id,title,notes,source,axis_uid,axis_missing,created_at,updated_at,due_date,type,scheduled_start,completed,completed_at,deleted_at,work_alerts)
    VALUES (?,?,?,?,?,?,?,?,?,?,'2026-11-26','assignment',?,?,?,?,?)`);
  const assignment = (id, changes = {}) => {
    const data = { owner: "anna", title: "Questions", notes: "Read the examples", source: "axis", uid: id, missing: 1, created: OLD_TIME,
      scheduled: null, completed: 0, completedAt: null, deleted: null, alerts: null, ...changes };
    insert.run(id, data.owner, data.owner + "-math", data.title, data.notes, data.source, data.uid, data.missing,
      data.created, data.created, data.scheduled, data.completed, data.completedAt, data.deleted, data.alerts);
  };
  const sql = (...args) => raw.prepare(axisCleanupSql(args));
  const archive = (run, remaining, size) => sql("archive", run, String(remaining), size && String(size)).run().changes;
  const plan = (status = "plan") => ({ ...sql(status).get() });
  const row = id => ({ ...raw.prepare("SELECT * FROM items WHERE id=?").get(id) });
  return { db, raw, assignment, plan, archive, row, sql };
}

test("dry run and transactional archival cover every owner while preserving distinct and saved work", () => {
  const f = fixture(createFakeD1({ through: 15 }));
  f.assignment("anna-copy");
  f.assignment("anna-current", { missing: 0, created: NEW_TIME, scheduled: "2026-11-26T09:00" });
  f.assignment("ben-copy", { owner: "ben" });
  f.assignment("ben-current", { owner: "ben", missing: 0, created: NEW_TIME });
  f.assignment("manual", { source: "manual", uid: null });
  f.assignment("tombstone", { deleted: "2026-11-30T00:00:00.000Z" });
  f.assignment("past-one", { title: "Past worksheet" });
  f.assignment("past-copy", { title: "Past worksheet", created: NEW_TIME });
  f.assignment("different-notes", { notes: "Different instructions", created: NEW_TIME });
  f.assignment("simultaneous-a", { title: "Concurrent coursework" });
  f.assignment("simultaneous-b", { title: "Concurrent coursework" });
  f.assignment("later-a", { title: "Concurrent coursework", created: NEW_TIME });
  f.assignment("active-a", { title: "Recently imported", missing: 0 });
  f.assignment("active-b", { title: "Recently imported", missing: 0, created: NEW_TIME });
  f.assignment("saved-completion", { title: "Preserve edits", completed: 1, scheduled: "2026-11-22T09:00" });
  f.assignment("saved-alert", { title: "Preserve edits", created: NEW_TIME, alerts: '{"enabled":true}' });
  f.assignment("untouched", { title: "Preserve edits", created: "2026-11-27T00:00:00.000Z" });

  const report = { safe_copies: 3, safe_groups: 3, affected_accounts: 2, exact_groups: 6, exact_excess_rows: 8, excess_rows_for_review: 5 };
  assert.deepEqual(f.plan("preflight"), report);
  f.raw.exec(readFileSync(MIGRATION, "utf8"));
  assert.deepEqual(f.plan(), report);
  assert.equal(f.archive("test-run", 4), 0, "a changed plan must be reviewed again");
  assert.equal(f.archive("test-run", 3, 2), 2);
  assert.equal(f.archive("test-run", 1, 2), 1);
  assert.equal(f.plan().safe_copies, 0);
  assert.deepEqual({ ...f.sql("verify", "test-run").get() },
    { archived_total: 3, affected_accounts: 2, currently_archived: 3, restored: 0 });
  assert.deepEqual(f.raw.prepare("SELECT id, axis_duplicate_of FROM items WHERE axis_duplicate_of IS NOT NULL ORDER BY id").all().map(r => [r.id, r.axis_duplicate_of]),
    [["anna-copy", "anna-current"], ["ben-copy", "ben-current"], ["past-copy", "past-one"]]);
  assert.equal(f.row("anna-current").scheduled_start, "2026-11-26T09:00");
  assert.equal(f.row("saved-completion").completed, 1);
  assert.equal(f.row("saved-alert").work_alerts, '{"enabled":true}');
  assert.equal(f.row("tombstone").deleted_at, "2026-11-30T00:00:00.000Z");
  assert.equal(f.row("anna-copy").updated_at, OLD_TIME);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM items").get().n, 17);

  assert.equal(f.sql("restore", "test-run").run().changes, 3);
  assert.equal(f.sql("restore", "test-run").run().changes, 0);
  assert.equal(f.row("anna-copy").deleted_at, null);
  assert.equal(f.row("anna-copy").axis_duplicate_of, null);
  assert.equal(f.row("anna-copy").updated_at, OLD_TIME);
  assert.deepEqual({ ...f.sql("verify", "test-run").get() },
    { archived_total: 3, affected_accounts: 2, currently_archived: 0, restored: 3 });
  assert.deepEqual(f.plan(), report);
});

test("archive rejects links to another owner and retains linked alerts or prior identities", () => {
  const f = fixture();
  f.assignment("anna-copy");
  f.assignment("anna-current", { missing: 0, created: NEW_TIME });
  f.assignment("ben-current", { owner: "ben", missing: 0, created: NEW_TIME });
  const manualLedger = f.raw.prepare("INSERT INTO axis_duplicate_archive VALUES (?,?,?,?,?,NULL)");
  assert.throws(() => manualLedger.run("wrong-owner", "anna", "anna-copy", "ben-current", NEW_TIME), /Invalid Axis archive mapping/);
  assert.equal(f.row("anna-copy").deleted_at, null);
  f.raw.prepare("INSERT INTO task_alarms (id,user_id,item_id,fire_at,time_zone) VALUES ('alarm','anna','anna-copy',0,'UTC')").run();
  assert.equal(f.plan().safe_copies, 0);
  f.raw.prepare("DELETE FROM task_alarms WHERE id='alarm'").run();
  f.raw.prepare("INSERT INTO axis_assignment_keys VALUES ('anna','legacy-snapshot','anna-copy')").run();
  assert.equal(f.plan().safe_copies, 0);
});

test("bulk-completed rotations with different completion times retain the live keeper and the original alias history", () => {
  const f = fixture();
  for (const [id, missing, created, completedAt] of [
    ["old-copy", 1, OLD_TIME, OLD_TIME],
    ["prior-keyed", 1, "2026-11-22T00:00:00.000Z", "2026-11-23T00:00:00.000Z"],
    ["new-copy", 1, "2026-11-24T00:00:00.000Z", "2026-11-25T00:00:00.000Z"],
    ["live-keeper", 0, NEW_TIME, "2026-11-28T00:00:00.000Z"],
  ]) f.assignment(id, { missing, created, completed: 1, completedAt });
  const key = f.raw.prepare("INSERT INTO axis_assignment_keys VALUES ('anna',?,?)");
  key.run("uid:previous", "prior-keyed");
  key.run("snapshot:first:0", "prior-keyed");
  f.assignment("incomplete", { title: "Mixed state", missing: 0, created: NEW_TIME });
  f.assignment("complete", { title: "Mixed state", completed: 1, completedAt: OLD_TIME });
  f.assignment("separate-a", { title: "Distinct slots", completed: 1, completedAt: OLD_TIME });
  f.assignment("separate-b", { title: "Distinct slots", missing: 0, created: NEW_TIME, completed: 1, completedAt: NEW_TIME });
  key.run("snapshot:separate:1", "separate-a");
  assert.equal(f.plan().safe_copies, 3);
  assert.equal(f.archive("completed", 3, 1), 1);
  assert.equal(f.archive("completed", 2), 2);
  assert.equal(f.plan().safe_copies, 0);
  assert.equal(f.row("live-keeper").completed_at, "2026-11-28T00:00:00.000Z");
  assert.equal(f.row("prior-keyed").completed_at, "2026-11-23T00:00:00.000Z");
  assert.equal(f.row("prior-keyed").axis_duplicate_of, "live-keeper");
  const original = () => f.raw.prepare("SELECT item_id FROM axis_assignment_keys WHERE identity_key='uid:previous'").get().item_id;
  const canonical = () => f.raw.prepare("SELECT item_id FROM axis_canonical_assignment_keys WHERE identity_key='uid:previous'").get().item_id;
  assert.equal(original(), "prior-keyed");
  assert.equal(canonical(), "live-keeper");
  assert.equal(f.row("separate-a").deleted_at, null);
  assert.equal(f.row("complete").deleted_at, null);
  assert.equal(f.sql("restore", "completed").run().changes, 3);
  assert.equal(canonical(), original());
  assert.equal(f.row("prior-keyed").deleted_at, null);
  assert.equal(f.row("prior-keyed").completed_at, "2026-11-23T00:00:00.000Z");
  assert.equal(f.row("prior-keyed").sync_revision, 2);
});

test("archived UIDs return to the retained task without resurrecting duplicates or tombstones", async () => {
  const f = fixture();
  f.assignment("old-uid");
  f.assignment("live-uid", { missing: 0, created: NEW_TIME, scheduled: "2026-11-26T09:00" });
  f.assignment("other-old", { owner: "ben", uid: "old-uid", missing: 0 });
  assert.equal(f.archive("replayed-uids", 1), 1);
  const { env } = createFakeEnv({ DB: f.db });
  const sync = (uid, notes = "Read the examples") => syncUser(env, "anna", "https://fixture.myschoolapp.com/podium/feed/iCal.aspx?z=fixture", {
    now: () => Date.parse(NEW_TIME),
    fetchImpl: async () => new Response(`BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:${uid}\nDTSTART:20261126\nSUMMARY:Math - 1: Questions\nDESCRIPTION:${notes}\nEND:VEVENT\nEND:VCALENDAR`),
  });
  assert.equal((await sync("old-uid")).added, 0);
  assert.equal((await sync("rotated", "Revised instructions")).added, 0);
  assert.equal(f.row("live-uid").notes, "Revised instructions");
  assert.equal(f.row("live-uid").scheduled_start, "2026-11-26T09:00");
  assert.equal(f.row("live-uid").axis_missing, 0);
  assert.ok(f.row("old-uid").deleted_at);
  assert.equal(f.row("other-old").deleted_at, null);
  const targets = f.raw.prepare("SELECT DISTINCT item_id FROM axis_assignment_keys WHERE user_id='anna'").all();
  assert.deepEqual(targets.map(row => row.item_id), ["live-uid"]);
  f.raw.prepare("UPDATE items SET deleted_at=? WHERE id='live-uid'").run(NEW_TIME);
  assert.equal((await sync("old-uid", "Another revision")).added, 0);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM items WHERE user_id='anna' AND deleted_at IS NULL").get().n, 0);
});
