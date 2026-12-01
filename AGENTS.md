# Repository Guidelines

## Approved DuckPlan Icon

The user approved v11 on November 12, 2026 as DuckPlan's profile picture and app icon. Keep this approved design unless the user requests a change; see `.cursor/rules/approved-duck-icon.mdc`.

On November13,2026 the user requested transparent exterior backgrounds for the sidebar duck and website icon. Use the v11 transparent derivatives for ordinary web branding/favicon/notification and manifest `any` icons, preserving the exact duck artwork and opaque white body. Keep the original opaque master/native icon and explicit maskable/Apple-touch exports; see `docs/transparent-web-icon/README.md`.

## Clarifying Requests

For all DuckPlan work, ask a concise clarification question when the intended version, page, behavior or scope has materially different plausible interpretations. Reuse confirmed answers and continue safe independent investigation while waiting. See `.cursor/rules/clarify-ambiguous-requests.mdc`. Calendar is the confirmed default opening page; retain Dashboard and the other sections.

The default Calendar uses the original public site's unified task-column/calendar layout and compact toolbar on iPad and desktop. Confirmed November 12, 2026: phones use a full-width calendar with tasks initially collapsed in an expandable sheet, a visible task summary, an Add Task action and bottom navigation. Phone Week view uses a seven-day selector and the selected day's schedule; preserve iPad's existing layout. See `plans.md` for implementation and verification records.

Use the original white Sigma duck identity for mascot artwork, preserving the current UI's mascot placements, pose states and reactions. The current profile/app-icon master is `landing/assets/duckplan-sigma-head-v11.png`. The user approved v6's copied original outline on November 12; preserve that exact rotated outer contour and do not generate or redraw it. The latest screenshot restores the earlier expression found in `landing/assets/duckplan-sigma-head-v3.png`: both curved eyebrows, half-lidded eyes and rounded orange bill. Copy that entire facial group together with one uniform affine scale; do not stretch or reposition individual features or generate a new expression. This latest selection supersedes the human-photo interpretation and larger oval-eye directions from v7–v10. The restored bill is intentionally different from the original reference bill. Keep all facial edits inside the permitted mask and leave the outer contour unchanged. The source, reproducible Swift compositor and pixel-preservation proofs are documented in `docs/sigma-mascot/README.md`. Full-body mascot drawings retain their approved proportions unless separately requested.
Animated poses use a complete duck body and visible orange webbed feet on land. Front views have a plain body outline with no visible tail or feather/wing lines on the chest; a lifted wing appears only to wave. Keep the head-only original for the brand icon.
The Daily progress pond uses a right-facing side-profile swimming duck; other mascot placements retain their front-facing poses.

## UI Copy

Keep only copy that identifies a control, supports an action, or communicates a necessary status. Remove repeated labels, generic help text, and descriptions the surrounding controls already convey. Keep concise errors and relevant permission and delivery limits.

## UI Opening and Closing Transitions

The [DuckPlan design handbook](docs/design-handbook.md) covers two-way motion for app-owned panels, including date and time pickers.

All UI editing must include transitions for both expansion/opening and collapse/closing of affected sections, menus, drawers and dialogs. Keep content mounted until closing finishes; preserve explicit instant-action preferences, reduced motion, focus and rapid reversal. Follow `.cursor/rules/ui-transition-requirement.mdc`. This design rule does not authorize public deployment or native bundle synchronization.

Keep the frame and scroll position steady when expanded content already fits. When a sticky control or viewport edge would cover newly revealed content, scroll only as far as needed with the expansion. Check that direct activations and shortcuts begin and settle smoothly.

Use the [DuckPlan date and time picker skill](.cursor/skills/duckplan-scroll-wheel/SKILL.md) for paired date and time fields and time wheels. Repeat opens in a separate pop-out with a Custom repeat view. Inside Custom repeat, Frequency and Ends use animated choice lists.

## Mandatory Mobile UI Verification

Editable fields and picker launchers must have a persistent tint/boundary distinct from their surrounding section before hover or tapping. Preserve Work-blue/Due-red section identities, add stronger hover/press and visible keyboard focus, and retain this affordance when adapting a reference. Follow `.cursor/rules/interactive-field-affordance.mdc`.

After every UI change, check the affected phone UI at 320×568 and 390×844 portrait and 844×390 landscape, including rendered alignment, clipping/overlap, sticky/bottom navigation, touch/focus and applicable form/motion states. Fix observed mobile positioning defects and repeat the checks before calling the change complete. Record real runtime/input and screenshot evidence; viewport emulation is not physical-device verification. Follow `.cursor/rules/mobile-ui-verification.mdc` and the platform testing procedure. Preserve tablet/desktop layouts and the native/public release gates.

## Reference-Site Comparison

For mobile layout references, search public online screenshots and videos first, before requesting phone mirroring, device/account access or user uploads. Prefer official sources, verify the exact mobile app/platform/state and provenance, and compare the same published source after every revision. Static layout work must continue when adequate online captures exist; request device access only for a specific necessary state those sources do not show. Follow the mobile-discovery section of `.cursor/rules/reference-site-comparison.mdc`.

"Use as a reference" means implement the requested element, check it with Playwright MCP, correct mismatches and repeat the comparison until the requested appearance/behavior requirements pass, unless the user asks for review only. Define observable acceptance checks before tuning, preserve unrelated approved choices and do not stop at a report that it is merely close. Follow the reference rule's evidence and honest-blocker requirements. Read `docs/reference-comparison-handbook.md` before reference-based UI work and complete the revision ledger in `docs/templates/reference-comparison-record.md` before claiming a match. Identify phone app versus mobile web explicitly.

For every user-named reference site, inspect the exact page and interaction before implementation, then return to that same site after each implementation or revision and compare the result. Record actual observations, runtime/input and differences. If access or reproduction is unavailable, request the missing recording/access and keep dependent work pending. Use an alternate reference only when the user authorizes it, identify that source and repeat the before/after comparison there without claiming equivalence to the unavailable original. Follow `.cursor/rules/reference-site-comparison.mdc` throughout DuckPlan work, including the native app.

## Project Structure & Module Organization

DuckPlan is a student planner built with plain HTML, CSS, and JavaScript. The deployable site lives in `landing/`:

- `index.html`, `styles.css`, and `app.js` define the planner interface and interactions.
- `planner-model.js` contains calendar helpers, task migration, and grouping logic; it supports both browser globals and CommonJS tests.
- `fur-material.js` and `button-interactions.js` implement the interactive button material. Use `fur-lab.html` and `fur-lab.js` for its tuning interface, with details in `FUR_MATERIAL.md`.
- `assets/` holds mascot and texture images.

Automated tests live in `tests/`. `netlify.toml` publishes `landing/` and configures response headers. `plans.md` contains project planning notes.

## Build, Test, and Development Commands

- `python3 -m http.server 8000 --directory landing`: serve the site locally at `http://localhost:8000`; open `/fur-lab.html` to inspect the material lab.
- `node --test tests/`: run all automated tests using Node’s built-in test runner.
- `node --test tests/planner-model.test.cjs`: run planner model tests independently.

There is no package manifest, dependency installation step, or build pipeline; Netlify serves the static files directly.

## Coding Style & Naming Conventions

Follow the existing two-space indentation, double-quoted JavaScript strings, and semicolons. Use `camelCase` for functions and variables, `UPPER_SNAKE_CASE` for constants, and lowercase hyphenated filenames. Keep calendar and task rules in `planner-model.js` and DOM behavior in `app.js`. No formatter or linter is configured; match nearby code and avoid unrelated formatting changes.

## Testing Guidelines

Tests use `node:test` with `node:assert/strict`. Name files `*.test.cjs` or `*.test.mjs` and give tests descriptive behavior-based names. Add regression tests for changes to date handling, task migration, grouping, or material calculations. No coverage threshold is configured. For interface changes, also check desktop and narrow-screen layouts, task editing, calendar navigation, and affected button interactions in a browser.

Follow `.cursor/rules/platform-functional-testing.mdc` and `docs/platform-testing/README.md` for feature fixes, app synchronization and releases. Verify affected user actions and persistence in the actual intended browser/PWA/WKWebView runtime and account mode, including its real backend/schema dependencies. A build, screenshot or mocked transport alone is not an app feature pass. Record platform/mode/version evidence and PASS, FAIL, BLOCKED or NOT RUN results; do not claim all-platform parity from partial coverage. Keep small presentation checks proportionate, and use the full feature baseline for releases or shared storage/API/native-bridge changes.

## Commit & Pull Request Guidelines

Recent commits favor short, imperative subjects such as “Hide navigation sidebar by default.” Use that style and keep commits focused. Pull requests should explain the change, describe validation, link relevant issues when available, and include screenshots for visible interface changes. Call out changes to locally stored task data or migration behavior.

## Website and App Design Alignment

Mobile app release gate (November 20, 2026): update the bundled iPhone/iPad Xcode app only when the user says **"Publish to public"**. Local website edits/reviews, GitHub uploads and app-version questions do not trigger native source synchronization, builds or installation. Continue responsive phone/iPad website development normally. Keep the existing app checkpoint until that instruction; do not revert already-synced changes without a request. Website/app parity and native runtime verification are release requirements, not a reason to bypass this gate. See `.cursor/rules/mobile-app-release-gate.mdc`.

Keep the website and existing iPhone/iPad app aligned with the same approved task/calendar design, preserving the confirmed responsive layouts. Timed deadlines belong at their exact times in the schedule on every platform; date-only deadlines remain date-only. Default Personal/no-class work blocks use light yellow; custom class colors remain. Shared default/class materials must match between templates, drag previews and saved work blocks. Verify canonical, bundled, installed and backend versions separately, including actual native and signed-in feature checks. Never hide a server-capability warning or claim parity from a GitHub push/build alone. Follow `.cursor/rules/website-app-design-parity.mdc` in the website and native checkouts and the platform testing procedure.

## Shared GitHub release pointer

The November20,2026 upload keeps the website on `main` and the portable app on `codex/ios-main-release-20261120`, with separate web/native bundle configuration. Check `ios/APP-VERSION.md` and `docs/main-release-20261120/README.md` before a GitHub app checkout. Preserve the existing local Xcode team selections; portable copies intentionally clear them.

## First Axis import

The November20,2026 first-import behavior completes only new overdue rows in the account’s first successful Axis import. Preserve successful sync history (or migrate its durable checkpoint) before adding run-log retention; later syncs/reconnects and reopened/legacy tasks retain user choices. Date-only work due today stays open for that whole account-local day. Current implementation/cache96 and real-runtime evidence are in `docs/axis-first-import-20261120/README.md`; hosted activation is pending approval.
