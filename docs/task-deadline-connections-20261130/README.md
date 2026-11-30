# Work / due-date connections — local website

Implemented November 30, 2026 from the saved `docs/reviews/task-deadline-connections-20261126/` review and the user's addition: a right-hand **Show due date** popout, with a wider overview when one month cannot show both dates.

## Behavior

- Selecting scheduled work highlights every visible representation of that same task. A single dotted connector joins visible work and due endpoints. A counted group highlights its container and identifies the selected assignment in its list; unrelated members retain their own state.
- Work blocks with room include a compact Due hint. Short blocks retain their dimensions. Work without a due date still opens the existing details directly.
- Selecting work with a deadline opens a small adjacent action group. **Show due date** appears when the due endpoint is absent or outside the visible scroll area. **Details** opens the existing task preview.
- Show due date chooses the first fitting Day → Week → Month view, then a bounded overview with both full dates and their endpoint months. It checks actual clipping and native scrolling, not only the nominal date range. Phone Week retains its seven selectors and single day's schedule, so different-day pairs skip Week.
- Details include **Show work** and **Show due date** actions when both timings exist. Missing timings retain Add work / Add due actions. Repeating work retains the clicked occurrence while targeting the original assignment.
- Relationship navigation changes no task fields, IDs, completion state, reminder settings or server state. Delayed callbacks validate owner, route, request and the entire current record. Date changes, owner changes, missing/completed tasks, open dialogs and drags cannot leave an active stale overlay.
- The overlay uses one SVG and event-driven animation frames for layout/scroll/resize. Task lookup is indexed per snapshot; group membership is cached per rendered element. There is no relationship polling, new API call, or per-task SVG.
- Popout opening/closing uses the shared launcher motion, with inert closing, Escape/outside dismissal, keyboard focus, rapid reversal cleanup and reduced-motion support. The selected target receives focus and the calendar announces the relationship after navigation.

## Verification

Runtime: local static website, Chromium via Playwright MCP, isolated browser contexts and synthetic fixtures. Source was staged from the active original-duck preview without discarding its existing working-tree changes. Local source/cache version: **v188**.

| Check | Result |
| --- | --- |
| Full Node suite after restoring the two excluded native-domain test inputs and Blender reference in the isolated staging copy | PASS — 725 tests |
| Final affected calendar/preview/native-scroll/PWA regression set | PASS — 75 tests |
| JavaScript syntax and `git diff --check` | PASS |
| Desktop 1280×900, mouse/keyboard | PASS — different-day pair selects Week; distant pair selects overview |
| iPad layout 835×1112, emulated touch, dark, reduced motion | PASS — Week preserves task column; date-only Due uses its header group |
| Phone 320×568 and 390×844, emulated touch | PASS — different-day pair selects Month, distant pair selects overview |
| Phone landscape 844×390, emulated touch | PASS — overview used when Month cannot expose both endpoints within the short calendar |
| All five viewports | PASS — popout within viewport, connector visible after navigation, no horizontal page overflow or page errors, task JSON unchanged |
| Keyboard Enter → popout → Show due date; Escape/focus; grouped deadline → details → Show work | PASS |
| Same-day timed and date-only deadlines, exact grouped timestamps, midnight overview, live deletion, missing timing actions | PASS in targeted Node/browser checks |
| Owner/deletion/completion/timing-change/new-request race guards | PASS in regression tests |
| 10,000 active local tasks | PASS — 294 rendered calendar nodes, one relationship SVG, correct link and task count; combined select/navigation run 1.08s including 780ms of explicit test waits |
| SVG visibility on initial state, open dialog and live deletion | PASS — actual computed display checked |
| Reload/persistence | PASS — fixtures reload with original saved timings; relationship selection remains ephemeral |
| Signed-in remote account, physical Safari/PWA/native app | NOT RUN — local static website scope; no backend, account, native bundle or public deployment changed |

Viewport emulation does not establish physical-device or native-app parity. Screenshot evidence: [phone month](phone-month.png), [small phone overview](phone-overview.png), [landscape overview](landscape-overview.png), [iPad dark](ipad-dark.png), [desktop week](desktop-week.png). The full-suite staging run and final focused run were captured in temporary local logs; no production data was used.
