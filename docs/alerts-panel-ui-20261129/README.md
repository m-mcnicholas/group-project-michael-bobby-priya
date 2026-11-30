# Alerts panel divider and color

The direct fieldset border passed through the notification legend at 512×746. The grouped controls retain screen-reader legends, with one visible label per toggle. The divider is a separate sibling above the notification group, within the animated Alerts disclosure. The full panel uses DuckPlan's light-yellow accent in light mode and the corresponding warm material in dark mode. Primary and additional date/time controls, the Remove action and the guest sign-up link use a distinct yellow fill. Validation keeps its existing error treatment.

[Reported layout before](reported-before.png) · [Updated Alerts header](reported-header.png) · [Updated notification section](reported-notification.png) · [Validation](reported-validation.png)

## Verification

Chromium 158.0.8127.38, local website cache v181. **PASS** at [320×568](small-notification.png), [390×844](phone-notification.png), [512×746](reported-notification.png), [844×390 landscape](landscape-notification.png), [835×1112](tablet-notification.png), [1280×900](desktop-notification.png), and [dark phone with reduced motion](dark-notification.png). Handheld cases used emulated touch and keyboard. Desktop used mouse and keyboard. Reviewed the rendered separator, copy wrapping, field values, focus, and sticky action bar.

The [isolated signed-in phone case](signed-in-notification.png) used Worker/D1 through migration 0015. Guest and signed-in modes passed alert toggle, add/remove with focus return, validation recovery, save and reload. **PASS** for hover/press/focus, reversible disclosure, cached browser reload, and 74 focused Node tests. [Measured results and asset hashes](browser-results.json).

Physical Safari, a real phone keyboard, installed PWA, native builds and actual alert delivery were **NOT RUN** for this local style change.
