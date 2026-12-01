# DuckPlan design handbook

## Panel and picker transitions

- Every DuckPlan panel, date or time picker, menu, drawer, and dialog needs a visible opening and closing transition in standard motion mode. A tap starts the response immediately.
- For inline panels, expand and collapse in the layout so the heading, divider, and nearby controls move with the content. For overlays, open from the launcher and return toward it using the shared popup motion.
- When expanded content fits, keep the frame and scroll position steady. When it would be clipped, scroll smoothly with the expansion until the new controls have room above sticky actions. Check shortcuts, the first rendered frame and the final resting position for abrupt movement.
- In the task editor, Repeat opens beside its launcher and marks the current preset. Choosing a preset updates the draft and closes the pop-out immediately with a short transition. Custom repeat has Back and Done, with inline choice lists for Frequency and Ends. Work time uses the time wheel.
- Keep the closing panel mounted until its animation finishes. Make it inactive as soon as closing starts, restore keyboard focus appropriately, and let a quick second tap reverse the motion from the current position.
- Respect reduced motion and keep saving independent of animation. The browser or device controls the motion of system-owned dialogs. Use an app-owned panel when DuckPlan must control the transition.
- Before approving a UI change, watch the first open, close, and rapid reversal from the actual launcher in rendered phone, tablet, and desktop layouts. Inspect intermediate frames to catch abrupt changes that a final screenshot would miss.

See the [UI transition rule](../.cursor/rules/ui-transition-requirement.mdc) and [button design rules](../.cursor/rules/button-interactions.mdc).
