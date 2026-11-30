# Compact task timing

## Contract

The user confirmed that Work time and Due date should be grouped in one outer panel and that each start and end pair should bring its date and time closer together. Keep a subtle line between the two Work rows, separate blue and red materials, independent disclosures and independently editable fields. At the required phone sizes, both pairs must stay on their own horizontal row, with 44 px targets and readable controls. The deadline date and time must fit together at 320 px, including the AM/PM and picker indicators. Opening and closing must move the separator with the sections.

The mobile reference was the same first-hand [Google Calendar iPhone editor image](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) used in the [previous layout pass](../work-date-time-rows-20261128/README.md). A public search for the iPhone editor and inline start/end wheel returned [Google's iPhone event help](https://support.google.com/calendar/answer/72143?co=GENIE.Platform%3DiOS&hl=en), which confirms the control order. The comparison uses the actual published image as its visual source. The original device, app version and capture date are unknown. No private account or live device was used.

## Baseline and revisions

| Revision | Reference visit and rendered findings |
| --- | --- |
| Before, `e62eb0f` plus local cache v174 presentation edits | [Reference before](reference-before.png) and [DuckPlan before](phone-before.png), Chromium 158.0.8127.38 at 390×844. The Work/Due gap was 12 px. The first date and Choose time highlights were about 128 px apart. |
| Shared panel and compact Work area | Reopened the same public image in the same Chromium viewport. Work/Due touched along one line, and Work date/time pairs shared their own surface. The initial 103 px Due time field clipped AM/PM in rendered Chromium. |
| Wider Due input, final cache v175 | Reopened the [same reference](reference-after.png) after the change and rechecked [phone](phone-work.png), [wheel](phone-wheel.png), and [small Due](small-due.png). The Work/Due gap is zero, the Work pair is 240 px wide, and selected date/time values are 72–74 px apart. Both Due inputs are 121 px wide and display their full values and picker icons at 320 px. Source checksums are in [browser results](browser-results.json). |

## Final comparison

| Check | Google Calendar iPhone capture | Final DuckPlan |
| --- | --- | --- |
| Inventory, order and relationships | Clock, All day row, start date/time, inline wheel, end date/time, then More options. | Work disclosure with clock, compact All day and paired rows, inline wheel below the active pair, then existing help, Repeat and clear action. Due date follows inside the same outer panel. The reference event has no separately adjustable Due date. |
| Labels, values and type | Full weekday and 24-hour values with no separate column labels in this capture. | Shared Date/Time headings, accessible Start/End labels, abbreviated en-US dates and 12-hour values; 16 px inputs with existing editor type. The Due labels describe its two independent controls. |
| Space, size and layout | All day, date and time share a flat full-width timing area; dates lead and time values trail. | Work dates lead and times trail within the narrower shared area the user requested. Even 44 px rows and aligned headings surround a one-pixel separator. Outer panel stays full-width and its Work/Due sections have matching horizontal edges. |
| Icons and materials | Clock, pill switch, white background, gray active wheel row and a divider above the timing area. | Clock, calendar icon for Due, pill switch, one rounded outline, blue and red materials, individual tinted values and a shaded active wheel row. The inner timing outline and row separator reflect DuckPlan's requested treatment. Focus and error outlines remain visible. |
| Input, states and motion | Open inline wheel shown. Tap sizes, focus, hover, press, validation, empty/disabled/loading, live motion, keyboard resize and dark theme are unobservable in a single capture. | Wheel stays in its parent box. The 44 px date/time targets were exercised with emulated touch and keyboard. Wheel dismissal, focus return, held press, invalid ranges, empty timing, All day, dark theme, reduced motion and disclosure reversal passed. Neither disclosure resets the other. |

The shown structural comparison passed for grouping and alignment with the documented DuckPlan differences. The Google original's live input and motion were not observed.

## Verification

Chromium 158.0.8127.38. Guest **PASS** in [320×568](small-work.png), [390×844](phone-work.png), [844×390 landscape](landscape-work.png), [835×1112](tablet-work.png), [1280×900](desktop-work.png), and [390×844 dark/reduced-motion](dark-work.png). Laptop tests used mouse and keyboard. Handheld layouts used emulated touch and keyboard. Visually checked the scrollable area, long title input, sticky controls and landscape [Due view](landscape-due.png). The [signed-in phone case](signed-in-work.png) passed against an isolated local Worker and D1 with migrations through 0015. Work at 10:03 with a 60-minute range and an independent next-day 16:17 deadline persisted on reload in all cases. The first test fixture exceeded the title input's 80-character limit. A title within the supported length was used for the final persistence pass.

**PASS** for [invalid-input feedback](phone-invalid.png), [All day](phone-all-day.png), focused/hover/held tints, rapid due disclosure reversal, and cache v175 offline reload. **PASS** for 26 existing editor, time range and service-worker tests. **NOT RUN** on physical Safari, an installed PWA, a physical keyboard overlay or native Xcode builds. This revision is in the local website preview.
