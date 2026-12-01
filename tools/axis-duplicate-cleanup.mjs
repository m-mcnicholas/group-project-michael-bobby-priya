// Generates SQL for the existing DuckPlan D1 database. It does not contact D1.
import { pathToFileURL } from "node:url";

function candidates(checkLedger) {
  const usedAsKeeper = checkLedger
    ? "EXISTS (SELECT 1 FROM axis_duplicate_archive AS a WHERE a.canonical_id = i.id AND a.restored_at IS NULL)" : "0";
  return `
WITH keyed_rows AS MATERIALIZED (
  SELECT user_id, item_id, max(CASE WHEN (identity_key GLOB 'snapshot:*' OR identity_key GLOB 'revision:*')
    AND substr(identity_key, -2) <> ':0' THEN 1 ELSE 0 END) AS multiple
  FROM axis_assignment_keys GROUP BY user_id, item_id
),
source_rows AS MATERIALIZED (
  SELECT i.id, i.user_id, i.created_at, i.completed, i.completed_at, i.axis_missing = 0 AS current,
    json_array(i.class_id, i.type, i.title, i.due_date, i.due_time, i.notes) AS fingerprint,
    k.item_id IS NOT NULL AS tracked, coalesce(k.multiple, 0) AS multiple,
    ${usedAsKeeper} AS keeper_locked,
    CASE WHEN i.scheduled_start IS NOT NULL OR i.duration_minutes <> 45
      OR i.work_all_day <> 0 OR i.work_repeat IS NOT NULL
      OR (i.completed = 0 AND i.completed_at IS NOT NULL)
      OR i.priority <> 'medium' OR i.importance IS NOT NULL OR i.urgency <> 'auto'
      OR i.work_alerts IS NOT NULL OR i.additional_work_alerts IS NOT NULL OR i.task_details IS NOT NULL
      OR EXISTS (SELECT 1 FROM task_alarms AS a WHERE a.user_id = i.user_id AND a.item_id = i.id)
      THEN 1 ELSE 0 END AS personalized
  FROM items AS i
  JOIN classes AS c ON c.id = i.class_id AND c.user_id = i.user_id AND c.axis_key IS NOT NULL
  LEFT JOIN keyed_rows AS k ON k.item_id = i.id AND k.user_id = i.user_id
  WHERE i.source = 'axis' AND i.axis_uid IS NOT NULL AND i.due_date IS NOT NULL AND i.deleted_at IS NULL
),
ranked AS (
  SELECT *,
    count(*) OVER exact AS group_size,
    sum(current) OVER exact AS current_count,
    sum(tracked) OVER exact AS tracked_count,
    max(multiple) OVER exact AS has_multiple,
    sum(keeper_locked) OVER exact AS locked_count,
    sum(personalized) OVER exact AS personalized_count,
    min(completed) OVER exact AS min_completed,
    max(completed) OVER exact AS max_completed,
    count(*) OVER (PARTITION BY user_id, fingerprint, created_at) AS same_import_count,
    first_value(id) OVER (exact ORDER BY current DESC, keeper_locked DESC, tracked DESC, personalized DESC,
      completed_at NULLS LAST, created_at, id) AS keeper_id
  FROM source_rows
  WINDOW exact AS (PARTITION BY user_id, fingerprint)
),
classified AS (
  SELECT *, max(same_import_count) OVER (PARTITION BY user_id, fingerprint) AS largest_import
  FROM ranked WHERE group_size > 1
),
archive_plan AS (
  SELECT id, user_id, keeper_id FROM classified
  -- Two indistinguishable rows inserted in the same import can be separate
  -- assignments. Keep that group intact. With a single current or tracked row,
  -- retain separately personalized copies while archiving untouched stale rows.
  -- One slot-zero tracked stale copy can join a sole current completed item.
  -- The key view follows its keeper while the original key remains restorable.
  WHERE id <> keeper_id AND current = 0 AND keeper_locked = 0 AND personalized = 0
    AND (tracked = 0 OR (min_completed = 1 AND current_count = 1))
    AND current_count <= 1 AND tracked_count <= 1 AND locked_count <= 1 AND has_multiple = 0
    AND (current_count = 1 OR tracked_count = 1 OR locked_count = 1 OR personalized_count <= 1)
    AND largest_import = 1 AND min_completed = max_completed
)`;
}

const aggregate = `
SELECT
  (SELECT count(*) FROM archive_plan) AS safe_copies,
  (SELECT count(DISTINCT keeper_id) FROM archive_plan) AS safe_groups,
  (SELECT count(DISTINCT user_id) FROM archive_plan) AS affected_accounts,
  count(DISTINCT keeper_id) AS exact_groups,
  count(*) AS exact_excess_rows,
  count(*) - (SELECT count(*) FROM archive_plan) AS excess_rows_for_review
FROM classified WHERE id <> keeper_id;`;
const stamp = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export function axisCleanupSql([mode, runId, expected, batchSize = "2000"]) {
  if (mode === "preflight" || mode === "plan") return candidates(mode === "plan") + aggregate;
  if (!["archive", "restore", "verify"].includes(mode) || !/^[a-zA-Z0-9_-]{1,64}$/.test(runId || "")) {
    throw new Error("Use preflight, plan, archive RUN_ID EXPECTED_REMAINING [BATCH_SIZE], verify RUN_ID, or restore RUN_ID [BATCH_SIZE].");
  }
  if (mode === "verify") return `
SELECT count(*) AS archived_total,
  count(DISTINCT a.user_id) AS affected_accounts,
  count(*) FILTER (WHERE a.restored_at IS NULL AND i.deleted_at = a.archived_at
    AND i.axis_duplicate_of = a.canonical_id) AS currently_archived,
  count(*) FILTER (WHERE a.restored_at IS NOT NULL) AS restored
FROM axis_duplicate_archive AS a JOIN items AS i ON i.id = a.duplicate_id AND i.user_id = a.user_id
WHERE a.run_id = '${runId}';`;
  const chosenSize = mode === "restore" ? (expected ?? batchSize) : batchSize;
  const limit = Number(chosenSize);
  if (!/^[1-9][0-9]*$/.test(chosenSize) || !Number.isInteger(limit) || limit > 2000) {
    throw new Error("Batch size must be between 1 and 2000.");
  }
  if (mode === "restore") return `
UPDATE axis_duplicate_archive SET restored_at = ${stamp}
WHERE rowid IN (
  SELECT rowid FROM axis_duplicate_archive WHERE run_id = '${runId}' AND restored_at IS NULL
  ORDER BY duplicate_id LIMIT ${limit}
);`;
  const remaining = Number(expected);
  if (!/^[1-9][0-9]*$/.test(expected || "") || !Number.isSafeInteger(remaining)) {
    throw new Error("archive requires a current positive EXPECTED_REMAINING.");
  }
  return candidates(true) + `
INSERT INTO axis_duplicate_archive (run_id, user_id, duplicate_id, canonical_id, archived_at)
SELECT '${runId}', user_id, id, keeper_id, ${stamp} FROM archive_plan
WHERE (SELECT count(*) FROM archive_plan) = ${remaining}
ORDER BY user_id, keeper_id, id LIMIT ${limit};`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(axisCleanupSql(process.argv.slice(2)) + "\n"); }
  catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}
