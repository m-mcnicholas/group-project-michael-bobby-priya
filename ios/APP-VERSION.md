# Current native app version

## November 30 public release

The existing local `DuckPlan-iOS/ios/DuckPlan.xcodeproj` is synchronized to website `03ef151`, cache188. Public Worker: `9e6d6348-85f0-4e92-86d3-1fb3470f0c02`. Generic iOS and Simulator builds pass with all143 native landing files verified; all730 native checkout tests pass. Native code, signing, approved icon and production API are preserved.

Actual simulator runtime verification is BLOCKED by a stalled CoreSimulator launch, including a bounded retry. No physical installation or delivery test ran. The older portable GitHub app branch below is unchanged. See [the current public release record](../docs/public-release-20261130/README.md).

## November 25 local app release

The existing local project `DuckPlan-iOS/ios/DuckPlan.xcodeproj` now bundles approved website `edd60c4`, cache153. The public website runs Worker version `3633265e-9405-470a-925c-a84f66f8c0d0`. Both simulator and generic iOS Debug builds passed unsigned, and all133 bundled web files match the synchronized source with documented native overlays. Native signing, alarms, notifications, icon and production API are preserved.

See `docs/public-release-20261125/README.md` and the matching native checkout documentation for actual runtime checks and limits. This release did not push/update the portable GitHub app branch below and did not install a physical phone update.

## Earlier portable GitHub checkpoint

The website is on this repository’s `main` branch. The matching portable iPhone/iPad app is on [`codex/ios-main-release-20261120`](https://github.com/m-mcnicholas/group-project-michael-bobby-priya/tree/codex/ios-main-release-20261120).

The app release bundles website `fb93ff7` (application `c5b5aed`, cache v95), retaining six app-only web overlays and `native-cloud.js`. Its API is **https://duckplan-latest.ocs-learning.workers.dev/api**, using the new site’s separate accounts/data as explicitly selected. Existing original-server records and guest data were not deleted or migrated.

For a GitHub checkout, use the app branch, open `ios/DuckPlan.xcodeproj`, select your development team and connected device, then Run. Portable signing selections are blank. On this Mac, the existing `DuckPlan-iOS/ios/DuckPlan.xcodeproj` retains its original signing settings and verified native files; keep using that project.

Verification: both original unsigned builds, all119 web-file bundle checks,580 Node tests and32 actual iPhone/iPad WKWebView mode runs passed. The portable project is also compiled after clearing personal signing fields. Details: `docs/main-release-20261120/README.md` and `docs/native-latest-20261119/README.md`.

A GitHub push/build does not install the physical phone. Free Personal Team closed-app APNs sync remains unavailable; native alarm/notification physical delivery is a separate check.
