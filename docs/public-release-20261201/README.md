# December 1, 2026 public release

[DuckPlan Latest](https://duckplan-latest.ocs-learning.workers.dev/#calendar) serves cache v203 and Worker version `d4de77b0-1323-4cb2-b8da-f80620824b4c` from release source `427f507`. The release updates the task editor and alert pickers and fixes repeated Axis imports. Cloudflare retained the existing database, cron schedules and sign-in configuration. Password, Google and GitHub readiness returned true. The preceding Worker is `9e6d6348-85f0-4e92-86d3-1fb3470f0c02`.

## Axis cleanup

Added migration `0016_axis_duplicate_archive.sql` before deploying. After deployment, the owner-scoped archive removed **13,494 duplicate copies** from the visible planner across **348 assignment groups** in **one affected account**. All eligible copies were archived. One exact-match copy had personal edits and stayed visible. A separate overlap with differing source fields was outside the exact-match cleanup. The original archived rows, completion history and ownership were retained. The canonical lookup routes their aliases to the kept assignments.

Post-cleanup production queries verified 13,494 archive links and 348 available retained assignments, with zero completion-status conflicts. Two successful Axis syncs ran after deploy and added one assignment with no earlier match on class, title, type and deadline. The [batch record](archive.json) contains aggregate counts only. Seven bounded batches used 1,312,355 row reads and 80,964 row writes. See the [archive and restoration runbook](../axis-deduplication-20261125/historical-cleanup.md).

## Verification

- **PASS** · All 750 Node tests, including archive/restore, owner isolation, and incoming UID replay. An isolated D1 test archived 13,495 synthetic copies across seven batches.
- **PASS** · Chromium guest and signed-in baselines on desktop, phone and iPad through an isolated Worker/D1 database. Narrow and landscape supplemental checks covered the deadline wheel and alert calendar. [Guest](browser-local.json) · [Signed-in fixture](browser-cloud.json) · [Supplemental](browser-affected.json)
- **PASS** · Public Chromium guest smoke checks in five viewports covered the Due date drawer, time wheel and Alerts. The live service worker and four other assets matched the deployed source. [Screenshots](public-layouts.jpg) · [Asset hashes](public-hashes.json)
- **PASS** · The existing native Xcode project now bundles v203. Generic-device and simulator builds matched all 147 bundled web files with native signing settings and overlays preserved. The isolated native suite passed 751 tests.
- **BLOCKED** · CoreSimulator timed out before the iPhone and iPad runtime checks. Physical installation and new hosted-account interactions were outside the performed checks.
