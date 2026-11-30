# Animated task date picker

The desktop Chromium baseline showed the browser's rectangular date popup above the Start date field. The updated task editor opens a rounded calendar inside the Work or Due section. Start, End, All-day, Due and Repeat Last date continue to write to the same form fields.

Playwright MCP verified the local original-duck website at cache v183 in Chromium 158.0.8127.38 with guest demo data. [Rendered layouts](layouts.jpg), [browser checks and animation frames](browser-results.json).

| Layout | Input | Result |
| --- | --- | --- |
| 320 × 568 portrait phone | Emulated touch and keyboard | PASS |
| 390 × 844 portrait phone | Emulated touch and keyboard | PASS |
| 844 × 390 landscape phone | Emulated touch and keyboard | PASS |
| 835 × 1112 portrait tablet | Emulated touch and keyboard | PASS |
| 1280 × 900 desktop | Mouse and keyboard | PASS |
| 390 × 844 dark, reduced motion | Emulated touch and keyboard | PASS |

Observed intermediate heights and opacity on opening, and intermediate heights with inert content still mounted on closing. Checked the adjacent End row's movement, rapid reversal, month and date keyboard navigation, Escape and dialog cancel, manual leap-date validation above the sticky footer, all-day labels, the Repeat minimum date, and local save and reload. Verified the smaller layouts' calendar and typing controls in the scrolling editor.

Signed-in backend, physical Safari and Chrome, installed PWA and native app were NOT RUN.

## Date hover correction

Cache v185 applies the same stationary feedback as the Time launcher. The baseline hover translated the Date launcher up 2px and added a shadow. After the correction, the launcher keeps its bounds and changes tint on hover and press. Activation still opens the picker. Playwright MCP in Chromium 158.0.8127.38 passed Start, End and Due date checks across the guest layouts above, including desktop mouse hover and press, touch activation, Escape and keyboard focus. All 40 focused tests passed. [Before and after and rendered phone layouts](hover-layouts.jpg).

## Matching Work Date and Time shading

Cache v186 shares the Start and End Date and Time hover, press, expanded and focus styles. On v185, Date used a darker tint and drew a full-button outline when focus returned after Escape. Playwright MCP reproduced both differences and confirmed matching tint and text-level focus after the fix. Mouse hover keeps the picker closed and the trigger's size and position fixed. Activation and Escape passed on the same six Chromium guest layouts above, with alternate tints verified in dark mode and focus retained under reduced motion. All 21 focused tests passed. [Focus comparison and rendered layouts](work-date-time-shading.jpg).
