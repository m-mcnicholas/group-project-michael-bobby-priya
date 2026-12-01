---
name: duckplan-scroll-wheel
description: Reuses DuckPlan's Work time layout and inline wheel when implementing date and time settings in task and schedule editors.
---

# DuckPlan date and time pickers

## Pair date and time in one row

- Use Work time as the reference for paired date and time settings. Put Date on the left and Time on the far right of one continuous tinted row. Align one set of column headings with the values. For ranges, stack the start row above the end row with a subtle horizontal divider. For a single deadline, use one row.
- Reuse `.timing-date-time`, `.timing-column-headings`, and `.timing-field-row` in [task-editor.css](../../../landing/task-editor.css). Use the section's field tint all the way through the middle and give each value a compact button with a 44 CSS pixel minimum hit area. Keep the dotted resting affordance, local rounded hover and press tints, and visible focus. Keep Work blue and Due rose.
- Use [task-date-picker.js](../../../landing/task-date-picker.js) for the date calendar and the shared wheel for time. Give each field a separate accessible name and place both pickers below their shared row. Keep the full visible value and any icon in one hit area. Check that the row stays intact when a picker expands and as the editor scrolls.

## Choose the right control

- Use the shared Work time wheel for work, due, alarm, and notification times, including additional alerts. Alert panels pair it with an inline date calendar and apply the date and time together. An unset Due time reads **End of day**, and clearing the time preserves the deadline date. Repeat uses a separate pop-out and Custom repeat view with inline choice lists for Frequency and Ends. Use number entry for intervals and counts and individual toggles for weekday selection. [Repeat editor](../../../landing/work-repeat-editor.js)
- Keep the calendar icon on exact alert date and time fields. Before-work timing uses a separate preset and custom offset list. Save the offset so the alert follows changes to the work start.
- Reuse the shared rail and column logic in [scroll-wheel.js](../../../landing/scroll-wheel.js), the launcher and disclosure pattern in [work-time-wheel.js](../../../landing/work-time-wheel.js), and the `.work-wheel-*` styles in [task-editor.css](../../../landing/task-editor.css). Keep picker-specific value mapping in the owning editor.

## Interaction and state

1. Give the launcher a visible resting tint, stronger hover and press feedback, a keyboard focus cue, an accessible name, and the current value. Use `aria-controls` and `aria-expanded` for the panel, and preserve the existing semantic tints and validation feedback.
2. Expand the wheel beneath its launcher inside the same editor. Use `DuckExpansionMotion` for opening, closing, and interruption. Keep the selected row centered with neighboring choices visible and ensure the panel and its actions can scroll into view above the sticky footer. Honor reduced motion and keep touch targets at least 44 CSS pixels for the main actions.
3. Initialize from the current editor value. Use the shared scroll snap and keyboard behavior, with spinbutton names and updated values exposed to assistive technology. Keep bounded choices at their first and last items. Preserve the established wrap for cyclic hour and minute columns and the exact minute chosen.
4. Treat scrolling and keyboard movement as a picker draft. Done applies the choice through the editor's existing input or change handling. Cancel and Escape discard the picker draft and return focus. In the task editor, Save applies the visible draft before existing form validation. Clear stale picker state on reset, close, or opening another picker.
5. Preserve stored keys, defaults, local and signed-in behavior, and capability gating. If a choice reveals more fields, use the existing disclosure flow and preserve any valid values kept by that editor. A disabled chooser should look unavailable and stay out of the tab order.

## Verify the picker

- Check touch and wheel scrolling, keyboard arrows/Home/End, Done, Cancel, Escape, focus return, opening and closing, and switching between pickers. Exercise empty, long, disabled and validation states as they apply. Check that a changed choice survives save and reload and a discarded draft leaves the value intact.
- Check rendered phone layouts at 320×568, 390×844 and 844×390, plus the affected tablet and desktop layouts. Verify focus and actions remain reachable while scrolling, in reduced motion, and with long choice labels. Record runtime, input, account mode and screenshot/frame evidence under the [mobile verification rule](../../rules/mobile-ui-verification.mdc) and [platform test procedure](../../../docs/platform-testing/README.md).
- When an external picker is named as a reference, use the [reference comparison handbook](../../../docs/reference-comparison-handbook.md) and revisit the same source after revisions. Keep the existing [mobile release gate](../../rules/mobile-app-release-gate.mdc) for native synchronization and publication.
