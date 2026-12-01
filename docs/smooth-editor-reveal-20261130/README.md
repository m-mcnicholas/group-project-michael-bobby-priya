# Smooth task-editor reveal

Verified on the local website, base `e62eb0f` plus working-tree changes, cache v202. In v201, the **Add due date** shortcut on a task's Details card first moved the editor scroll position by 75 px at 320×568 and 236 px at 844×390 in a single step. A direct tap also let the growing drawer pass behind the sticky footer before the scroll caught up.

In v202, the drawer follows one coordinated transition. Its available space accounts for the sticky heading, actions, and visible errors. When the drawer fits, the scroll position stays fixed and the editor grows from its current top edge as space allows. When the drawer needs scrolling, it settles above the sticky actions. At 844×390 the Details shortcut moved over 25 measured frames. The direct-tap and shortcut runs at 320×568 and 844×390 settled with 8 px between the drawer and the footer. Inspect the [landscape start, intermediate and settled captures](landscape-frames.jpg) and the [responsive layouts](layouts.jpg).

| Chromium 158.0.8127.38 | Viewport and input | Result |
| --- | --- | --- |
| Guest, local website | 320×568, 390×844, 512×746, 844×390 landscape and 835×1112, emulated touch and keyboard. 1280×900 mouse and keyboard. | PASS. Tested direct clicks and Details shortcuts, fitting and overflowing drawers, and the sticky footer. Checked two-way drawer and time wheel motion, keyboard focus, rapid reversal, exact time entry and switching between date and time. |
| Guest, local website | 390×844 dark and reduced motion. 844×390 nested Alerts controls. | PASS. Reduced motion revealed the fields immediately. Alerts, the alarm wheel and the nested calendar kept the active controls visible. Escape closed the nested controls in order and restored focus. |
| Guest and disposable signed-in account on isolated Worker and D1 | 390×844 emulated touch and keyboard. Desktop guest also checked. | PASS. After saving 16:37, the time was present on reload. Clearing the time from the wheel preserved the date after reload. |
| Guest, offline reload | 844×390 emulated touch. | PASS. Cache v202 opened the drawer and settled above the footer. |
| Physical Safari, installed PWA and native app | Outside the local browser check. | NOT RUN. |

All 746 Node tests, JavaScript syntax checks and `git diff --check` passed.
