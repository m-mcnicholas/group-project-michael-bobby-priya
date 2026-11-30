# Work date/time alignment

## Reference and revision

Rechecked the same [Google Calendar iPhone editor capture](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) from the [previous layout pass](../flat-schedule-layout-20261129/README.md). This public, static image shows All day followed by wide date-left/time-right rows on one surface, with an inline wheel and faint horizontal section lines. The app version and exact device are unknown. No private data was used.

| Revision | Reference and DuckPlan evidence |
| --- | --- |
| Local v177 | [Reference before](reference-before.png) and [local phone before](phone-before.png). At 390×844 the 240 px cap left the time value 84 px inside the Work card's right edge. |
| Local v178 | [Same source reopened after editing](reference-after.png), [local phone](phone-work.png), and [wheel](phone-wheel.png). Both date and time reach opposite edges of the expanded Work rows. The row area is 310 px at 390×844, with a 4 px control inset on either side. |

## Component comparison

| Aspect | Observed result |
| --- | --- |
| Structure, labels and values | Google shows All day then paired dates/times and the inline picker. DuckPlan uses the same order within Work and retains the Date/Time headings, accessible start/end names and compact locale-formatted values. The Google image shows 24-hour time. The DuckPlan evidence uses en-US 12-hour time. |
| Alignment, dimensions and visual treatment | Both put the date on the left, time on the right and pickers within the timing area. DuckPlan's rows reach the existing Work content insets and retain 44 px hit heights, one blue surface, tinted values and top/bottom rules. The start/end divider, switch styling, separate red Due panel and wheel confirmation buttons remain DuckPlan-specific differences. |
| States and motion | The reference establishes the open picker view. Its live gesture, hover, focus, keyboard resize, empty and invalid behavior are unobservable in the static image. DuckPlan passed open/close, keyboard entry, invalid-range feedback, All day, rapid reversal and reduced motion. |

## Browser verification

Chromium 158.0.8127.38 **PASS** at [320×568](small-work.png), [390×844](phone-work.png), [844×390](landscape-work.png), [835×1112](tablet-work.png), [1280×900](desktop-work.png), and [dark/reduced-motion 390×844](dark-work.png). Handheld touch was emulated. The [landscape wheel](landscape-wheel.png) stayed usable above the sticky footer. The [signed-in phone](signed-in-work.png) passed against an isolated local Worker/D1 through migration 0015. Guest and signed-in saves retained the Work range and Due timestamp after reload. A first harness run used an exact 4 px measurement and a fixed text gap; the final checks measured the heading and values directly with subpixel tolerance. No layout change was required between these runs.

**PASS** for v178 offline reload, rapid All day reversal and 26 focused tests. [Browser results and source hashes](browser-results.json). **NOT RUN** on physical Safari, installed PWA, and native devices or simulators. The local web preview received this change.
