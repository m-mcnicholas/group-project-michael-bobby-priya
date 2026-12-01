# Inline deadline drawer

Verified the local website checkout at `e62eb0f` plus working-tree edits, cache v200, in Chromium 158.0.8127.38. The baseline at 390×844 opened a second dialog. In v200, **Add due date** expands the Due date section within the task editor. The full **Due time** field opens the shared wheel within that section.

| Mode | Viewport and input | Result |
| --- | --- | --- |
| Local guest | 320×568, 390×844, 512×746, 844×390 landscape, and 835×1112. Emulated touch and keyboard. | PASS. Drawer opens and closes through intermediate frames, focuses the date field, and returns focus to Add when empty. The field text and clock both open the wheel. Checked date picker switching, Escape, exact 16:37 selection and task saving. Checked touch scrolling at 390×844. |
| Local guest | 1280×900 with mouse and keyboard, plus 390×844 with dark mode and reduced motion. | PASS. Checked mouse wheel, keyboard, date-only defaults, cancellation, focus return and reduced motion. |
| Local guest, task details shortcut | 320×568 and 844×390 with emulated touch, and 1280×900 with mouse and keyboard. | PASS. Opened the missing deadline drawer from task details. Reversed a closing transition and removed a deadline with an uncommitted time draft. The linked work schedule remained intact. Also opened the missing Work time panel from a deadline-only task. |
| Local guest and disposable signed-in account on isolated local Worker/D1 | 390×844 emulated touch and keyboard, plus 1280×900 guest mouse and keyboard. | PASS. Saved a deadline at 16:37, reloaded, reopened the editor and cleared only the time. The date-only deadline survived reload. |
| Local guest, offline browser reload | 390×844 emulated touch with service worker v200. | PASS. Add opened the inline drawer and the time wheel from cached assets. |
| Physical Safari, installed PWA, native app and hosted site | Outside this local website check. | NOT RUN. |

Visually checked the sticky heading and actions, date/time fields, wheel controls and lower sections in the [rendered browser captures](layouts.jpg). The [Playwright script](browser-qa.js) reproduces the local guest matrix. All 746 Node tests, JavaScript syntax checks and `git diff --check` passed.
