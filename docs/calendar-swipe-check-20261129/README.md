# Mobile calendar swipe and scheduling check

November 29, 2026. Read-only product verification with disposable browser storage. Calendar navigation code is present on the public v173 site, local v175 preview, and November 27 iOS source. The browser checks did not use hosted account data. This check made no application changes.

## Reference

Searched public iPhone and Android Google Calendar navigation sources before attempting any device access. The [official iPhone navigation guide](https://support.google.com/calendar/answer/6110849?co=GENIE.Platform%3DiOS&hl=en) was opened in Playwright and confirms left/right swiping in the month picker. An [iPhone app walkthrough](https://www.youtube.com/watch?v=eORBpYFuuWA) shows the weekly calendar at different dates around 0:34–0:56. The app build is unspecified, and the available recording does not establish timing, resistance, rebound, the first gesture or matching behavior in all modes. The [second mobile walkthrough](https://www.youtube.com/watch?v=Aeu63nMpgzM) could not be reliably sought through the relevant segment. Google Calendar's exact one-finger live gesture and compositor motion comparison remain unverified. There was no implementation revision requiring a return visit.

DuckPlan keeps its day header or seven-day selector, elapsed-hour grid, calendar controls, task sheet and bottom navigation in its own styles. A left swipe on the calendar surface advances one period and a right swipe goes back one period. Day, Week and Month advance by their respective units. The change commits on release. On a wide iPad timetable, a swipe can first pan toward its edge. The phone work/time and calendar buttons remain operable by tap.

## Results

- **PASS** on both public and local websites, Chromium 158.0.8127.38 with emulated native touch input. Day, Week and Month passed in both directions at 320×568, 390×844, 844×390 and 835×1112. Phone Week strip, vertical Day scrolling, tap Add/Cancel, task record preservation, reduced motion at 320×568 and iPad in-grid panning passed. Rendered phone layouts showed legible view controls, the selected period, task sheet and bottom navigation. [Day](public-390-day.png) · [Week](public-320-week.png) · [Landscape Month](public-844-month.png) · [iPad Week](public-835-week.png).
- **PASS** on the public phone editor in isolated guest storage. Saved one custom work series and two additional notification times on the same task. Both times persisted after reload. The work appeared on the repeat dates while the deadline stayed on its original date. Completing and reopening affected the series. [Editor](phone-repeat-alerts.png).
- **PASS** for 37 existing swipe, viewport, repeat and notification tests. The [November 27 release evidence](../public-release-20261127/README.md) also records isolated signed-in notification delivery records and recurrence persistence.
- **NOT RUN** for physical Safari, native screen swipes and real notification delivery in this check. Physical app installation is separate from the Xcode source bundle.

[Browser results](browser-results.json)
