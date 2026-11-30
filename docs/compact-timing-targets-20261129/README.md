# Compact Work date and time targets

The Work editor now gives each Start and End date/time value 4px of padding on either side, with a 44px minimum button width and height. The continuous Work tint remains on the row. At 390px, the row measured 302px wide and the empty Date and Time buttons measured about 100px and 99px. In the baseline the same buttons measured 165px and 137px.

Playwright MCP checked the local original-duck website, cache v184, in Chromium 158.0.8127.38 with guest demo data. [Rendered empty and populated states](layouts.jpg).

| Layout | Input | Result |
| --- | --- | --- |
| 320 × 568 portrait phone | Emulated touch and keyboard | PASS |
| 390 × 844 portrait phone | Emulated touch and keyboard | PASS |
| 844 × 390 landscape phone | Emulated touch and keyboard | PASS |
| 835 × 1112 portrait tablet | Emulated touch and keyboard | PASS |
| 1280 × 900 desktop | Mouse and keyboard | PASS |
| 390 × 844 dark, reduced motion | Emulated touch and keyboard | PASS |

Confirmed that the blank space between controls opens neither picker and the text opens the correct picker. Checked both endpoints, empty and populated values, desktop hover and press, keyboard dismissal and focus, and the All-day date target. Inspected alignment, wrapping, scrolling and the sticky actions in the rendered layouts. All 26 focused tests passed.

Signed-in mode, physical browsers, installed PWA and native app were NOT RUN.
