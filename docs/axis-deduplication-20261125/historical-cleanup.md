# Historical Axis duplicate cleanup

The cleanup identifies rows by owner, Axis class, type, title, deadline date and time, and source notes. It archives untouched stale copies and keeps the current assignment. An entirely historical group retains a tracked, edited, or earliest representative. Completing a group leaves the retained assignment's existing completion date in place. The ledger preserves the archived copies and their original completion dates.

Same-import occurrences, known multiple identity slots, mixed completion states, and competing current or tracked rows require separate review. The cleanup preserves personal work, priorities, alerts, schedules, authenticated ownership, and manual deletions. The canonical key view resolves archived UIDs and existing aliases to the retained assignment. Existing alias rows stay linked to their original IDs in storage, which allows restoring their original resolution.

## Prepare and verify

Run from a release checkout with the existing Wrangler installation and `cloudflare/wrangler.latest.jsonc`. Use a unique run identifier and the existing public D1 binding DuckPlan Latest uses. Query output contains counts only.

1. Generate a read-only estimate with `node tools/axis-duplicate-cleanup.mjs preflight > /private/tmp/duckplan-axis-cleanup.sql`. Run it with `wrangler d1 execute DB --config cloudflare/wrangler.latest.jsonc --remote --file /private/tmp/duckplan-axis-cleanup.sql --json`.
2. Apply migration `0016_axis_duplicate_archive.sql` and activate the Worker release. The migration creates the lookup index, the canonical key view and the archive ledger.
3. Generate and execute `node tools/axis-duplicate-cleanup.mjs plan` through the same D1 command. It accounts for any copies already archived under this schema. Use its `safe_copies` count and check available daily D1 capacity.
4. Generate each batch with `node tools/axis-duplicate-cleanup.mjs archive RUN_ID EXPECTED_REMAINING`. Execute its SQL in the same way. Each batch takes up to 2,000 copies and writes the ledger and item visibility together. The expected count guard stops a changed plan from archiving under a stale decision.
5. Run `node tools/axis-duplicate-cleanup.mjs verify RUN_ID` after each batch. The increase in `currently_archived` is the batch count. Subtract it from `EXPECTED_REMAINING` for the next batch. Wrangler's total change count includes trigger writes. If a batch does not match or reaches the daily usage budget, stop and check the live plan before resuming with the same run identifier.
6. Run `plan` and `verify RUN_ID` again at completion. Check the read-only counts and the signed-in planner after refresh. The older Worker should only be restored after the corresponding archive rows are restored because the older sync code cannot follow archived aliases.

## Restore

Generate and execute `node tools/axis-duplicate-cleanup.mjs restore RUN_ID` and verify after each batch until `currently_archived` is zero. Restoration reverses the visibility changes for rows still matching that run. An inconsistent mapping aborts the batch. Completion history and original ownership stay in place. Aliases added by a later legitimate sync remain linked where the new Worker created them. Check D1 write capacity before starting a large restoration.

## Local D1 evidence

A 13,843-row generated fixture produced 13,495 archive candidates. All seven 2,000-row-or-smaller batches completed and the ledger reported 13,495 retained archive records. The plan read 319,439 rows. The seven archives read 1,299,386 and wrote 80,970 billable rows together, at six writes per archive including the ledger, index, and owner refresh triggers. Peak local SQL duration was 248 ms. The query plan used the new canonical index to select an owner's live Axis rows. These are local Miniflare D1 measurements, so production usage and available capacity must be checked separately.
