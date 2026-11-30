# Repeat drawer

Repeat, Frequency, and Ends open in the task editor with rows that apply on activation. The current choice has a checkmark. Arrow keys and Home/End move focus, and Escape closes the list without changing the choice. The task editor itself scrolls on shorter viewports. Work time retains its wheel.

All six local guest layouts passed in Chromium 158.0.8127.38 through Playwright MCP, at cache v187. [Rendered layouts](layouts.jpg), [browser checks and motion measurements](browser-results.json).

| Layout | Input | Result |
| --- | --- | --- |
| 320 × 568 portrait phone | Emulated touch and keyboard | PASS |
| 390 × 844 portrait phone | Emulated touch and keyboard | PASS |
| 844 × 390 landscape phone | Emulated touch and keyboard | PASS |
| 835 × 1112 portrait tablet | Emulated touch and keyboard | PASS |
| 1280 × 900 desktop | Mouse and keyboard | PASS |
| 390 × 844 dark, reduced motion | Emulated touch and keyboard | PASS |

Verified intermediate frames in both directions, rapid reversal, selection by touch and keyboard, and focus return. Real browser touch events exposed lower rows without selecting them at 320px and in landscape. Custom repeat frequency, interval and session count survived save and reload. Choosing On a date revealed the Last date picker. All 719 automated tests passed.

Signed-in mode, physical browsers, the installed PWA, and the native app were NOT RUN for this local UI change.
