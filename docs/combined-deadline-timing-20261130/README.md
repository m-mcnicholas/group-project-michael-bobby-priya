# Due date and time row

## Reference contract

The reference is DuckPlan's own expanded **Work time** section in the task editor. The change applies its date and time layout to one deadline row. The deadline retains its rose tint, clock icon and **End of day** value. Work-specific controls such as All day, the second row and Repeat belong to the work schedule.

## Comparison

Before editing v200, opened **Sketch the app wireframe** in the local Tasks view and expanded both timing sections in a 390×844 Chromium touch context. Work time had 302px-wide tinted rows with a 0px column gap. Due date used two individual fields in a 248px-wide grid with a 6px gap.

| Revision | Reference revisit | Result |
| --- | --- | --- |
| v201, base `e62eb0f` plus local edits | Reopened the same task and both timing sections at 390×844 in Chromium 158.0.8127.38. Repeated the date and time interactions in the local guest context. | PASS for the paired-field layout. The [before and after captures](layouts.jpg) show the resulting alignment and responsive layouts. |

- **Order and dimensions.** Both sections show Date and Time column headings in the same size, style and position. Date is on the left and Time on the far right. At 390×844, both use the same 302px row width, 4px section inset, 18px headings and 44px field height. The tinted surface spans the middle. Work's two rows have a subtle separator.
- **Materials and affordances.** Work is blue and Due is rose. Both use subtle horizontal dividers, dotted value underlines, and rounded tint changes on the value at hover and press. Keyboard focus outlines the focused value. The deadline clock sits within the Due time button.
- **Values and pickers.** The date uses the same localized formatting, with **Choose date** when empty. An omitted due time reads **End of day**. Date calendars and time wheels open under their row. The drawer and wheel animate in both directions in standard motion and settle immediately with reduced motion. Date validation feedback remains visible under the row. Read-only and loading variants are outside the tested paired editor state.

## Browser and regression checks

| Mode | Viewport and input | Result |
| --- | --- | --- |
| Local guest, Chromium 158.0.8127.38 | 320×568, 390×844, 512×746, 844×390 landscape and 835×1112 with emulated touch and keyboard. 1280×900 with mouse and keyboard. | PASS. Inspected row alignment, sticky actions and picker placement. Tapped the date, time value and clock, scrolled the wheel, entered an exact time and saved. Checked narrow rows with German, Arabic, Russian and French date formats. |
| Local guest, Chromium 158.0.8127.38 | 390×844 dark and reduced motion. 320×568 emulated touch and 1280×900 mouse and keyboard for related controls. | PASS. Checked focus, hover, held press, invalid typed dates, the Work time calendar and wheel, All day, and the standalone Repeat end date picker. |
| Local guest and isolated Worker/D1 fixture account | 390×844 Chromium touch emulation and keyboard. Desktop guest also checked. | PASS. A timed deadline at 16:37 survived reload. Clearing the time preserved the date after another reload. Offline guest reload opened the inline drawer and wheel with cache v201. |
| Physical Safari, installed PWA, native app, hosted site | Outside the local website check. | NOT RUN. |

All 746 Node tests, JavaScript syntax checks and `git diff --check` passed.
