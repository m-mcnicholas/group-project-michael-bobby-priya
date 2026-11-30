# Flat Work time layout

## Contract and source

Show All day and the compact date/time pairs on the Work surface using straight, faint lines above and below. Remove the nested surface, rounded outline and extra horizontal seam beneath All day. Preserve the existing start/end divider, tinted editable values, focus and validation cues, and independent Due section. The bottom divider must move with the end row as it expands or collapses.

A public search for the Google Calendar iPhone editor and its inline date/time picker found the [Google Calendar Community recording thread](https://support.google.com/calendar/thread/357322336/on-ios-i-can-only-create-events-on-five-minute-intervals-but-not-for-example-at-11-39?hl=en) and the previously selected [iPhone screenshot](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png). The latter is the visual source. It shows All day and the date rows on the same flat canvas between the surrounding editor rules. Device, app version and capture date are unspecified. Chromium at 390×844 loaded the public screenshot, with no private account access.

## Revision ledger

| Source | Subsequent reference inspection | DuckPlan evidence |
| --- | --- | --- |
| Local v176, before | [Matched source capture](reference-before.png) | [Baseline phone](phone-before.png). The Work timing area had a rounded, tinted inset and a line below the All day row. |
| Local v177, final checksums in the results | [Same source reopened after editing](reference-after.png) | [Phone](phone-work.png), [All day](phone-all-day.png), [inline wheel](phone-wheel.png). The timing group shares the Work background, has 1 px top and bottom rules at 8% ink and zero-width side borders. The extra rule before Repeat was removed for cleaner spacing. |

## Component comparison

| Visible aspect | Reference and DuckPlan |
| --- | --- |
| Inventory and order | The Google capture shows a clock, All day switch, two date/time pairs and an inline wheel between them. DuckPlan keeps that timing order, with the independent Work heading, shared Date and Time labels, and Due below. |
| Typography, values and dimensions | Google shows 24-hour values and full weekday names in an extended row. DuckPlan keeps its localized shorter dates, en-US 12-hour times, compact 240 px group, 44 px date/time targets and existing typography. The leading dates and trailing times align consistently. |
| Materials, lines and icons | The Google timing area has no enclosing side lines and uses thin horizontal section rules. DuckPlan follows that organization within the blue Work area, keeps tinted editable values, its clock and switch and the previously requested start/end line. The separate Due region remains red. The active wheel row stays softly tinted. |
| Available states and interaction | The reference is a static open-picker state. DuckPlan's inline wheel, exact-minute entry, opening and closing, focus return, invalid feedback, All day and restoration of the timed draft passed. The reference's hover, press, error, loading/disabled, dark appearance, picker focus and animation are unobservable in the capture. |
| Responsive and motion | The final browser layouts stayed within their scrollports. The bottom line followed the end row during collapse and rapid reversal. The reference image establishes visual grouping and placement only. Physical touch behavior, keyboard resize and native motion were not observed. |

## Runtime evidence

Chromium 158.0.8127.38 **PASS** at [320×568](small-work.png), [390×844](phone-work.png), [844×390](landscape-work.png), [835×1112](tablet-work.png), [1280×900](desktop-work.png) and [390×844 with dark theme/reduced motion](dark-work.png). These are browser layouts using emulated touch and keyboard on phone/tablet, and mouse/keyboard on desktop. Verified readable date values, sticky controls, wheel placement and validation at the tested sizes.

**PASS** for [signed-in phone](signed-in-work.png) using an isolated D1 Worker through migration 0015. Guest and signed-in tasks saved and kept the Work range and separate Due timestamp after reload. The rapid All day reversal, v177 offline reload and all 32 focused Node tests passed. [Measured results](browser-results.json).

The visual comparison applies to the agreed timing treatment. Physical Safari, installed PWA and Xcode builds were **NOT RUN**. The change is available on the local website preview.
