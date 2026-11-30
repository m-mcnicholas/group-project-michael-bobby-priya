# Continuous Work time rows

## Contract and comparison

Put each start and end time at the left edge, with its date at the right edge. Use one continuous blue highlight across each row, preserve the faint horizontal dividers, and keep both fields independently editable with visible resting cues. Make the keyboard order follow the new display order. All day keeps the date and hides the time controls.

Revisited the same published [Google Calendar iPhone editor image](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) from the [prior layout review](../work-timing-alignment-20261129/README.md). App version and device model are unknown. The static capture shows one flat timing surface, the All day switch, and an inline time wheel between paired rows. The user requested the opposite column order from the capture. DuckPlan also keeps its narrower date labels, 12-hour display in en-US, shared column headings, blue tints, subtle value underlines, wheel actions and independently tinted Due date.

| Source | Reference revisit and rendered evidence |
| --- | --- |
| Local v178, before | [Public capture](reference-before.png) and [phone before](phone-before.png). The date led the row, and date and time each had their own tinted chip on a transparent row. |
| Local v179, final | [Same capture reloaded](reference-after.png), [phone](phone-work.png), [empty](phone-empty.png), and [wheel open](phone-wheel.png). Time leads and Date trails at the opposite edges. The full row has one background with transparent controls at rest and individual dotted underlines. Horizontal dividers still bracket the area, with a subtle separator between the two rows. |

The browser checks cover order, labels and empty copy, alignment, row width and 44 px controls, field color and highlight continuity, separators, all-day switch, wheel placement, and focus/press/invalid states. The reference image supports the grouping and inline picker placement. Google Calendar's live motion, invalid/disabled/loading states, press feedback and keyboard behavior are unobservable in that static image.

## Verification

Chromium 158.0.8127.38 **PASS** at [320×568](small-work.png), [390×844](phone-work.png), [844×390 landscape](landscape-work.png), [835×1112 tablet](tablet-work.png), [1280×900 desktop](desktop-work.png) and [390×844 dark with reduced motion](dark-work.png). Handheld cases used emulated touch and keyboard. Desktop used mouse and keyboard. Checked the tall and short editor scrollports, sticky footer, [focused native date input](phone-date-focus.png), [All day](phone-all-day.png) and [invalid range](phone-invalid.png). The phone case chose the time first, then the date, and verified the one-hour default. In the [signed-in phone check](signed-in-work.png), a synthetic account used an isolated Worker/D1 through migration 0015. Guest and signed-in edits saved and retained both the work interval and independent deadline after reload.

The time value retains a distinct hover and held tint, Escape dismisses the wheel, Tab moves to the date input, and the All day control reverses its collapse cleanly. Cache v179 restored the new order and highlight during an offline browser reload. All 26 focused Node tests passed. [Browser measurements and source checksums](browser-results.json).

Physical browsers, installed PWA, and the native app were **NOT RUN** for this local website change.
