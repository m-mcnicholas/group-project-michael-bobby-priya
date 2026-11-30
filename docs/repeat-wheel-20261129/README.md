# Repeat scroll wheel and Work timing order

## Contract and reference

Restore Date at the leading edge and Time at the trailing edge of each Work row. Keep a continuous blue highlight behind both values, a faint divider between the rows, and separate hit targets. Reuse the Work time wheel for Repeat preset, frequency and ending. Date, weekday, interval and count controls retain their existing inputs. The [project skill](../../.cursor/skills/duckplan-scroll-wheel/SKILL.md) records when to reuse the pattern.

The approved [DuckPlan Work time wheel](../continuous-work-time-20261129/phone-wheel.png) is the interaction and visual reference for this change. The prior rendered preview establishes the timing baseline. The [published Google Calendar iPhone editor image](https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png) was revisited after the implementation to compare the date-left/time-right organization, inline picker location and selected band. App version and device model are unknown. The image provides no evidence for the original app's live motion or Repeat interactions.

| Aspect | Final rendered DuckPlan result |
| --- | --- |
| Order and labels | Date leads and Time trails in both rows, with corresponding keyboard order. Repeat shows its existing labels and values, with a scroll wheel beneath the selected field. |
| Spacing, text and responsive behavior | Each timing row fills its usual width. Repeat uses the same 36 px wheel row, centered value, faded neighbors, and 44 px confirmation controls. Its single column widens for long labels. |
| Materials and separators | Blue timing highlight is continuous across both value fields, with dotted editable cues. The independent Due region stays red. Repeat uses the existing selected band and keyboard focus underline. |
| Input and state | Open, close, Cancel, Escape, Done, hover/press, reduced motion, time-to-repeat switching, validation and persistence were exercised in DuckPlan. With a wheel open, Save applies the working selection before task validation. Formats and dates continue to follow the existing editor rules. |
| Revision follow-up | Removed the nested Repeat panel's unanimated margin to avoid a closing jump. Replaced its full-column focus stroke with the visible selection underline. Reopened and visually reviewed the same reference and final phone layout. |

## Browser and test evidence

Chromium 158.0.8127.38 **PASS** on [320×568](small-time-rows.png), [390×844](phone-preset-wheel.png), [844×390](landscape-end-wheel.png), [835×1112](tablet-preset-wheel.png), [1280×900](desktop-preset-wheel.png), [phone dark/reduced motion](dark-end-wheel.png), and [signed-in phone](account-preset-wheel.png) using isolated local Worker/D1 through migration 0015. Touch was emulated, including a Chromium touch swipe, with mouse wheel on desktop. Work time exact-minute entry and All day behavior passed. The recurrence check confirmed that one task with one deadline shows repeated work on the expected dates and retains its choices after reload. [Browser results](browser-results.json).

**PASS** for the [long ending choice at 320 px](small-end-wheel.png), nested closing motion, cached offline opening from both loopback origins, dialog cancel event handling, and the native Repeat select fallback when the shared script is unavailable. All 719 Node tests passed. The browser harness corrected for native Date's segmented Tab focus and used empty guest fixtures to avoid grouped demo deadlines. [Additional results and source hashes](additional-results.json).

Physical device browsers, installed PWA, and native Xcode builds were **NOT RUN**. The preview is local to the website checkout.
