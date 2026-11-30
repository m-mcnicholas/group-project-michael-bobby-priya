# Softer task timing surfaces

## Scope and reference

Replace the timing panel's solid perimeter and the hard interaction rings with shallow shadows. Retain the joined Work/Due layout, compact date/time pairs, subtle start/end divider, and distinct section and control tints. Keep 44 px targets, visible keyboard focus and error feedback.

Searched public iPhone app sources for Google Calendar's event editor and inline wheel. [Google's iPhone event instructions](https://support.google.com/calendar/answer/72143?co=GENIE.Platform%3DiOS&hl=en) establish the All-day order. The visual source is the same first-hand [Google Calendar iPhone screenshot](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) used in the [preceding comparison](../compact-task-timing-20261129/README.md). The exact device model and client version are unknown. Playwright loaded the image at 390×844, without private calendar data.

## Revision record

| Tested source | Reference revisit | DuckPlan evidence |
| --- | --- | --- |
| Before, local v175 | [Original capture](google-before.png) | [Phone before](phone-before.png) and measured materials. The timing panel had a 1 px border, its inner surface had an inset stroke, and reduced-motion press feedback left 3 px solid rings around the timing headers. |
| After, local v176 | [Same source reopened](google-after.png) immediately after the stylesheet revision | [Phone settled](phone-work.png) and [wheel open](phone-wheel.png). There is no solid perimeter border. The low-offset shallow shadows provide the edges, the wheel uses a flatter rail, and hover/press use local tints. |

## Final comparison

| Check | Google iPhone capture and DuckPlan result |
| --- | --- |
| Inventory and order | Google shows the clock, All day, start date/time, inline wheel, end date/time and More options. DuckPlan preserves the same timing order in Work, with Date/Time headings, Repeat, a clear action and a separately editable Due region below. |
| Displayed values, typography and line height | Google shows longer dates and 24-hour time in a light native type treatment. DuckPlan keeps localized compact dates, en-US 12-hour time and its existing type scale, with compact values and the separate AM/PM column. |
| Spacing, alignment and dimensions | Both use dates at the left and times at the right, with an inline wheel directly below the chosen row. DuckPlan keeps the narrower 240 px timing group and 44 px controls, as requested. The one-pixel end-row divider and the Work/Due seam are subtler. |
| Icons, tint, corners and shadows | Google uses a simple clock, switch, white timing surface, soft gray selected wheel row and faint section divider. DuckPlan keeps its clock and switch, calendar icon for Due, color-coded materials, shallow rounded surfaces and a restrained wheel selection band. The one-pixel outer border and strong press rings are removed. |
| Rest, press, focus, empty, error and disabled states | The capture shows the open picker only. DuckPlan retained persistent field tints and a localized one-pixel keyboard focus indicator. The timed range and alert inputs retained validation. All day hides the end controls. Unshown Google hover, press, invalid, empty, loading, dark and disabled states are unobservable. |
| Picker and motion | The Google capture establishes placement and visual treatment. It cannot establish motion, reversal, touch hit areas or keyboard resizing. DuckPlan passed wheel opening, Escape/Done closing, focus return, independent disclosure reversal and reduced motion. |

## Verification

Chromium 158.0.8127.38. Guest **PASS** at [320×568](small-work.png), [390×844](phone-work.png), [844×390](landscape-work.png), [835×1112](tablet-work.png), [1280×900](desktop-work.png) and [dark/reduced-motion phone](dark-work.png). Handheld touch was emulated. At 320px the [Due controls](small-due.png) show complete date and time values and icons. [Signed-in phone](signed-in-work.png) **PASS** on isolated local Worker/D1 through migration 0015. Scheduling, exact-minute selection, invalid ranges, All day, unchanged deadline and saving/reload passed.

Browser interaction checks **PASS** in standard and reduced motion for pointer hover/held tint, keyboard focus, Escape, disclosure reversal, the [alert field shadow](phone-alert-shadow.png), and offline reload under v176. The first interaction harness assumed Chromium serializes inset shadows with the word inset first. The final check accepts the actual serialization and verifies offsets and blur. All 32 focused Node tests passed. [Measurements and source hashes](browser-results.json).

Physical Safari, an installed PWA, native bundle verification and the original Google editor's live motion were **NOT RUN**. The visual comparison applies to the public screenshot and the local web preview.
