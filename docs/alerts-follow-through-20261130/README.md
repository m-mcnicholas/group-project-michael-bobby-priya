# Alerts expansion follow-through

Local website, cache v203. At 844×390, v202 reached its final scroll position about 185 ms into the 380 ms Alerts expansion. At 390×844, switching from the alarm's exact time to **Before work** left the focused first preset partly behind the sticky heading.

The new scroll timing follows the full expansion for a tall drawer. It uses the available space between sticky controls and accounts for an outgoing picker before calculating the landing position. Pickers that exchange space in one interaction use the same timing. When all revealed controls already fit, the editor preserves its scroll position.

- At 844×390, the 171 px Alerts scroll continued into the final animation frames. The calendar behind the editor kept its scroll position. [Captured opening frames](landscape-frames.jpg)
- At 320×568, switching directly from the notification date calendar to **Before work** moved the editor from 839 px to 664 px without reversing. Both picker animations ran at 336 ms. The scroll range also decreased steadily, which prevented the earlier clamp and jump.
- At 835×1112, opening Alerts used 0 px of editor scroll. At 390×844, fitting picker switches preserved the scroll position.

| Chromium 158.0.8127.38 | Viewport and input | Result |
| --- | --- | --- |
| Local guest | 320×568, 390×844, 512×746, 844×390 landscape, and 835×1112. Emulated touch and keyboard. 1280×900 mouse and keyboard. | PASS. Opened Alerts, exact time, the nested date calendar, Before work presets, Custom and Back, and an extra row for both alarms and notifications. Verified focused controls and sticky actions. [Responsive captures](layouts.jpg) |
| Local guest | Phone, tablet and desktop viewports above, including 390×844 dark and reduced motion. | PASS. Due date and its time wheel still open, close, and return focus. Checked two-way motion and date-only saving. |
| Local guest and disposable signed-in account on isolated Worker/D1 | 390×844 emulated touch and keyboard. | PASS. Saved an alarm time and a notification time through the task editor, reloaded and verified both values. |
| Physical Safari, installed PWA and native app | Outside the local browser check. | NOT RUN. |

All 746 Node tests, JavaScript syntax checks, and `git diff --check` passed.
