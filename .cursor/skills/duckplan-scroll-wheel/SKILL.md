---
name: duckplan-scroll-wheel
description: Reuses DuckPlan's inline Work time wheel when creating or changing task-editor time wheels.
---

# DuckPlan inline scroll wheel

## Choose the right control

- Start from the approved Work time implementation for scrolling time selection. Repeat, Frequency, and Ends use the inline choice drawers in [work-repeat-editor.js](../../../landing/work-repeat-editor.js). Use number entry for intervals and counts, the animated calendar picker for task dates, and individual toggles for weekday selection.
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
