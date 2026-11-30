# Rounded day controls

Verified with Playwright MCP in Chromium 158.0.8127.38 against the local original-duck website, cache v182, in a guest session with demo data. [Rendered layouts](layouts.jpg).

| Viewport | Input | Result |
| --- | --- | --- |
| 320 × 568, portrait phone | Emulated touch and keyboard | PASS |
| 390 × 844, portrait phone | Emulated touch and keyboard | PASS |
| 844 × 390, landscape phone | Emulated touch and keyboard | PASS |
| 835 × 1112, portrait tablet | Emulated touch and keyboard | PASS |
| 1280 × 900, desktop | Mouse and keyboard | PASS |
| 390 × 844, dark and reduced motion | Emulated touch and keyboard | PASS |

Checked the Day/Week/Month switcher, selected Month and phone Week date tints, unchanged calendar grid and date labels, separation of the phone weekday target from Work/Due counts, and the deadline count dialog opening and closing independently. Checked all seven custom Repeat weekday labels, 44px control height, selection by pointer and keyboard, focus visibility, and editor dismissal. Visually inspected the task editor and calendar, including sticky controls and bottom navigation at phone sizes. The 92 focused calendar, recurrence and cache tests passed.

Apple's design guidance informed the choice of capsules for compact day buttons and coordinated corner radii for nested controls. The baseline had a rectangular Month cell highlight, a full-column Week selection in the phone strip and near-square Repeat weekday buttons. The first revision rounded the selection surfaces. Desktop testing found that the existing hover styling suppressed brightness on press, so the final revision added a distinct pressed tint. Reopened the same Apple guidance in Playwright after both revisions and compared the rendered shapes, spacing and nesting. DuckPlan retains its own labels, typography, blue Repeat and yellow Calendar tints, Today indicator, grid, and motion. Apple's talk illustrates geometry and does not demonstrate live DuckPlan-equivalent selection, focus, or motion. [Apple HIG — Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Apple control shape guidance](https://developer.apple.com/videos/play/wwdc2025/356/?time=376).

NOT RUN for signed-in backend, physical devices, Safari, installed PWA and native app.
