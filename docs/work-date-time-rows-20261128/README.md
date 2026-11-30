# Work date and time rows

The local editor keeps one Work time section with the start date and time in the top row and the end date and time in the bottom row. A one-pixel divider uses the same low-contrast color as the existing section dividers. It stays with the end row while the start wheel is open and disappears with the end row in All day mode.

## Reference and revision

The existing public [Google Calendar iPhone editor capture](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) was opened in Playwright before and after editing. Its exact app version and device are unknown. It shows an open start wheel separating two horizontally aligned date and time pairs. The earlier [schedule comparison](../schedule-and-alerts-20261127/comparison.md) records how this source was selected. The November 27 user screenshot also shows the pair alignment with the wheel closed. The divider is a DuckPlan-specific request. No live Google Calendar or private account data was needed.

| Revision | Rendered comparison |
| --- | --- |
| Before, website `e62eb0f` | [Google capture](reference-before.png) and [DuckPlan phone](phone-before.png). DuckPlan shows both pairs, with a gap and no line between them. |
| Updated stylesheet and cache v174 | [Same Google capture reopened](reference-after.png), [DuckPlan phone](phone-rows.png) and [DuckPlan open wheel](phone-wheel.png). Both align the date left and the time right on shared horizontal baselines. The DuckPlan update replaces the old gap with a continuous one-pixel horizontal divider inside Work. |

| Visible timing detail | Comparison |
| --- | --- |
| Controls, order, grouping and labels | Google shows a clock, All day, and two date/time pairs with the wheel below the active pair. DuckPlan uses the same order within its Work disclosure and retains shared Date/Time labels, accessible Start/End labels, help, and Repeat. |
| Displayed text and typography | The Google capture uses 24-hour values and a full weekday with day/month order. The en-US DuckPlan case uses abbreviated date labels and a 12-hour time, with a distinct AM/PM wheel column and 16 px row text. DuckPlan follows the existing locale format. |
| Gaps, alignment and dimensions | Both use left/right alignment and separate stacked rows. DuckPlan's shared grid gives each column a consistent edge, uses 44 px date and time targets and fills the 310 px timing width at the 390 px viewport. Insets and dimensions follow its own modal. |
| Icons, colors, edges and shadows | The reference uses a clock icon, pill switch, white background and light gray wheel selection. DuckPlan retains the clock, its own switch, a Work-blue section, small rounded blue value highlights and a shaded wheel selection. The requested horizontal divider spans the two columns. The separate Due section retains its red tint. |
| Picker and responsive placement | The static source shows the wheel below the start pair. DuckPlan expands its wheel there in portrait and landscape with the end row and divider below it. DuckPlan's date and time controls stay reachable above the sticky footer; a short landscape viewport can scroll the editor. |
| Resting, focus, empty and error states | DuckPlan keeps its tinted targets and keyboard focus, shows Choose time until a selection and marks a reversed range with a red outline and actionable feedback. The reference capture does not show its empty, invalid, hovered, pressed, disabled, loading or dark states. |
| Motion and reduced motion | DuckPlan retains the existing wheel and All day expansion/collapse and honors reduced motion. The reference is static, so the original app's motion, press response, touch hit areas, picker on-screen keyboard and reversal are unobservable. |

## Verification

Chromium 158.0.8127.38. **PASS** in guest mode at [320×568](small-rows.png), [390×844](phone-rows.png), [844×390](landscape-rows.png), [835×1112](tablet-rows.png), [1280×900](desktop-rows.png) and [390×844 dark with reduced motion](dark-rows.png). Touch was emulated on handheld layouts. Desktop used mouse and keyboard. The first iPad and desktop preview runs encountered startup asset timing failures. Both passed after the local server connection queue and test readiness wait were corrected.

**PASS** using a separate signed-in fixture on local Worker/D1 through migration 0015 at [390×844](signed-in-rows.png). The browser exercised wheel opening and closing, minute selection, focus return, All day switching, range validation, save and reload. [Results](browser-results.json) also record a successful cached offline reload from both preview servers. **PASS** for 26 existing editor focus/summary, time-range and service-worker tests.

**PASS** for resting, hover and held-press time tints, Escape closing the wheel, and a rapid All day reversal from an intermediate row height. The end row and its divider settled back at their original 45 px height. [Motion results](motion-results.json) and [settled phone frame](phone-reversal-settled.png).

**NOT RUN** on physical Safari, physical on-screen keyboards, installed PWA and native Xcode builds. The recorded visual comparison covers the alignment and editor organization shown in the reference and documents the visible styling differences. The local web preview received this change.
