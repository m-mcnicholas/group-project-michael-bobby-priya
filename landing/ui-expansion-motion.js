/* Shared reversible disclosure motion. Data saves remain independent of presentation. */
(() => {
  "use strict";
  const active = new Map(), scrollFollowers = new WeakMap(), reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const taskEditor = document.getElementById("task-modal");
  const taskForm = document.getElementById("task-form");
  const duration = () => window.DuckMotion?.duration.control || 240;
  const easing = () => window.DuckMotion?.easing || "cubic-bezier(.2,.8,.2,1)";
  const allowed = element => !reduced.matches && typeof element.animate === "function";
  function settleWithin(root = document) {
    for (const [element, record] of [...active]) if (root === element || root.contains(element)) record.finish();
  }
  function isExpanded(element) {
    return active.get(element)?.open ?? (element?.tagName === "DETAILS" ? element.open : !element?.hidden);
  }
  function closedDetailsHeight(element, summary) {
    if (!element.open) return element.getBoundingClientRect().height;
    // Closing briefly to measure can clamp the scroll position of the task
    // editor before the first animation frame. Its summaries are block rows.
    const box = getComputedStyle(element), row = getComputedStyle(summary);
    return summary.getBoundingClientRect().height
      + [box.paddingTop, box.paddingBottom, box.borderTopWidth, box.borderBottomWidth,
        row.marginTop, row.marginBottom].reduce((height, value) => height + (parseFloat(value) || 0), 0);
  }
  function revealViewport(scroller) {
    const bounds = scroller.getBoundingClientRect();
    const clientTop = bounds.top + scroller.clientTop;
    const heading = scroller.firstElementChild;
    const actions = scroller.querySelector(":scope > :is(.modal-actions,.task-timing-panel-actions)");
    const errors = scroller === taskForm ? scroller.querySelector(":scope > .task-editor-error-stack") : null;
    return {
      top: clientTop + (heading?.offsetHeight || 0),
      bottom: clientTop + scroller.clientHeight - (actions?.offsetHeight || 0) - (errors?.offsetHeight || 0),
    };
  }
  function precedingLayoutShift(scroller, anchor) {
    const preceding = [...active].filter(([panel, record]) => record.targetHeight != null
      && scroller.contains(panel) && !panel.contains(anchor)
      && (panel.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING));
    // An animating parent's height already accounts for its children.
    return preceding.filter(([panel]) => !preceding.some(([other]) => other !== panel && other.contains(panel)))
      .reduce((shift, [panel, record]) => shift + record.targetHeight - panel.getBoundingClientRect().height, 0);
  }
  function revealPosition(scroller, element, target, origin, summaryHeight, height, gap = 0, layoutShift = 0) {
    const { top, bottom } = revealViewport(scroller);
    const start = scroller.scrollTop;
    const available = bottom - top;
    if (available <= 0) return start;
    const elementTop = element.getBoundingClientRect().top;
    const destinationTop = (origin ? origin.getBoundingClientRect().top : elementTop) + layoutShift;
    const shift = destinationTop - elementTop;
    // Short drawers fit as a unit. In long drawers leave the first controls in view.
    const fits = height <= available;
    const visible = fits ? height : Math.min(height, summaryHeight + Math.min(220, available * .8));
    const focus = target === true ? null : target.getBoundingClientRect();
    const firstVisible = !fits && focus ? Math.min(focus.top + shift, destinationTop + height) : destinationTop;
    if (firstVisible < top) return Math.max(0, start + firstVisible - top);
    const needed = Math.max(destinationTop + visible, focus ? Math.min(focus.bottom + shift, destinationTop + height) : 0);
    if (needed <= bottom) return start;
    return Math.min(scroller.scrollHeight - scroller.clientHeight, start + Math.max(0, Math.min(needed - bottom + gap, firstVisible - top)));
  }
  function followOpeningScroll(scroller, start, end, geometry, trackEdge) {
    let frame;
    const cancel = () => {
      cancelAnimationFrame(frame);
      for (const input of ["wheel", "touchmove", "pointerdown"]) scroller.removeEventListener(input, cancel);
      if (scrollFollowers.get(scroller) === cancel) scrollFollowers.delete(scroller);
    };
    scrollFollowers.get(scroller)?.();
    scrollFollowers.set(scroller, cancel);
    for (const input of ["wheel", "touchmove", "pointerdown"]) scroller.addEventListener(input, cancel, { passive: true });
    const tick = () => {
      const progress = geometry.effect.getComputedTiming().progress ?? 0;
      const position = start + (end - start) * progress;
      // Track the live lower edge when it started in view. A shortcut may
      // start offscreen, so let it travel from the current reading position.
      scroller.scrollTop = trackEdge ? Math.min(end, Math.max(position, trackEdge())) : position;
      if (progress < 1) frame = requestAnimationFrame(tick);
      else cancel();
    };
    frame = requestAnimationFrame(tick);
    return cancel;
  }
  function setExpanded(element, open, { trigger = null, details = element?.tagName === "DETAILS", reveal = false, revealFrom = null } = {}) {
    if (!element) return;
    const previous = active.get(element), wasOpen = isExpanded(element);
    if (wasOpen === open && !previous) return;
    const fromHeight = element.hidden ? 0 : element.getBoundingClientRect().height;
    const initialStyle = getComputedStyle(element);
    const fromOpacity = previous ? Number(initialStyle.opacity) : wasOpen ? 1 : 0;
    const fromPaddingTop = initialStyle.paddingTop, fromPaddingBottom = initialStyle.paddingBottom;
    const contents = details ? [...element.children].filter(child => child.tagName !== "SUMMARY") : [];
    const contentOpacities = new Map(contents.map(child => [child, Number(getComputedStyle(child).opacity)]));
    previous?.interrupt();
    const originalStyle = element.style.cssText;
    const inertStates = contents.map(child => [child, child.inert]);
    const originalInert = element.inert;
    const summary = details ? element.querySelector(":scope > summary") : null;
    const editorDisclosure = summary && taskForm?.contains(element);
    const scroller = open && reveal && element.closest(".task-timing-panel-surface, #task-form");
    if (scroller && scroller === taskForm && taskEditor?.open && !taskEditor.dataset.popupMotion && !taskEditor.hasAttribute("data-inline-anchor")) {
      taskEditor.style.setProperty("--task-editor-anchor-top", `${taskEditor.getBoundingClientRect().top}px`);
      taskEditor.dataset.inlineAnchor = "";
    }
    const initialScroll = scroller ? scroller.scrollTop : 0;
    const startingScroll = !open && editorDisclosure ? taskForm.scrollTop : 0;
    const scrollRange = startingScroll ? taskForm.scrollHeight - taskForm.clientHeight : 0;
    trigger ||= summary;
    trigger?.setAttribute("aria-expanded", String(open));
    if (!open && element.contains(document.activeElement) && document.activeElement !== trigger) trigger?.focus({ preventScroll: true });
    let closedHeight = 0;
    if (details) {
      if (editorDisclosure) closedHeight = closedDetailsHeight(element, summary);
      else {
        element.open = false;
        closedHeight = element.getBoundingClientRect().height;
      }
      element.open = true;
      contents.forEach(child => { child.inert = !open; });
    } else { element.hidden = false; element.inert = !open; }
    const naturalHeight = element.getBoundingClientRect().height;
    const style = getComputedStyle(element), paddingTop = style.paddingTop, paddingBottom = style.paddingBottom;
    const targetHeight = open ? naturalHeight : closedHeight;
    const revealAt = (height, gap, shift) => revealPosition(scroller, element, reveal, revealFrom, closedHeight, height, gap, shift);
    // Another picker may still occupy space above this one while it closes.
    const layoutShift = scroller ? precedingLayoutShift(scroller, revealFrom || element) : 0;
    const viewport = scroller && revealViewport(scroller);
    const revealScroll = scroller ? revealAt(naturalHeight, 8, layoutShift) : initialScroll;
    // For tall drawers the whole bottom keeps moving after the intended
    // controls are visible. Pacing to that endpoint avoids stopping halfway.
    const trackEdge = revealScroll > initialScroll && !layoutShift && naturalHeight <= viewport.bottom - viewport.top
      && revealAt(Math.max(fromHeight, closedHeight)) <= initialScroll + 1
      ? () => revealAt(element.getBoundingClientRect().height) : null;
    let animations = [], timer, scrollFrame, openingScroll, finished = false;
    const restore = () => {
      element.style.cssText = originalStyle;
      delete element.dataset.uiExpansion;
    };
    const record = {
      open,
      targetHeight,
      interrupt() {
        if (finished) return;
        finished = true; clearTimeout(timer); cancelAnimationFrame(scrollFrame); animations.forEach(a => a.cancel());
        openingScroll?.();
        active.delete(element); restore();
        element.inert = originalInert; inertStates.forEach(([child, inert]) => { child.inert = inert; });
      },
      finish() {
        if (finished) return;
        record.interrupt();
        if (details) element.open = open; else element.hidden = !open;
        element.inert = originalInert;
        trigger?.setAttribute("aria-expanded", String(open));
      }
    };
    active.set(element, record);
    if (!allowed(element) || Math.abs((wasOpen ? fromHeight : details ? closedHeight : 0) - targetHeight) < 1) {
      record.finish();
      if (revealScroll !== initialScroll) scroller.scrollTop = revealScroll;
      return;
    }
    element.dataset.uiExpansion = open ? "opening" : "closing";
    Object.assign(element.style, { overflow: "clip", boxSizing: "border-box", minHeight: "0", maxHeight: "none" });
    const frames = [
      { height: `${previous || wasOpen ? fromHeight : closedHeight}px`, paddingTop: previous ? fromPaddingTop : details || wasOpen ? paddingTop : "0px", paddingBottom: previous ? fromPaddingBottom : details || wasOpen ? paddingBottom : "0px" },
      { height: `${targetHeight}px`, paddingTop: details || open ? paddingTop : "0px", paddingBottom: details || open ? paddingBottom : "0px" }
    ];
    if (!details) { frames[0].opacity = fromOpacity; frames[1].opacity = open ? 1 : 0; }
    const scrollDistance = Math.abs(revealScroll - initialScroll);
    const timing = { duration: duration(), easing: easing(), fill: "both" };
    if (element.id === "task-alarm-options") {
      timing.duration = 380;
      timing.easing = "cubic-bezier(.3,.6,.3,1)";
    }
    if (scrollDistance > 0) {
      timing.duration = Math.max(timing.duration, Math.min(440, 240 + scrollDistance * .55));
      timing.easing = "cubic-bezier(.25,0,.25,1)";
    }
    if (scroller) {
      // A picker switch replaces height in the same frame. If the old
      // panel closes faster, the scroll range can clamp before the new
      // panel grows into the space.
      for (const [panel, closing] of active) {
        if (!closing.open && scroller.contains(panel)) closing.matchTiming?.(timing);
      }
    }
    const geometry = element.animate(frames, timing);
    animations.push(geometry);
    if (revealScroll !== initialScroll) openingScroll = followOpeningScroll(scroller, initialScroll, revealScroll, geometry, trackEdge);
    // Sticky form controls can preserve overflow until the drawer closes.
    // Move any offset beyond the final scroll range with the drawer.
    const endScroll = Math.max(0, scrollRange - (fromHeight - targetHeight));
    if (startingScroll > endScroll) {
      const followScroll = () => {
        const progress = geometry.effect.getComputedTiming().progress ?? 0;
        const limit = startingScroll + (endScroll - startingScroll) * progress;
        if (taskForm.scrollTop > limit) taskForm.scrollTop = limit;
        scrollFrame = requestAnimationFrame(followScroll);
      };
      scrollFrame = requestAnimationFrame(followScroll);
    }
    if (details) contents.forEach(child => animations.push(child.animate([{ opacity: previous ? contentOpacities.get(child) : wasOpen ? 1 : 0 }, { opacity: open ? 1 : 0 }], timing)));
    animations.forEach(a => a.finished.catch(() => {}));
    // When revealing content, let the final animation frame deliver the
    // scroll position before unmounting the animation, without a final jump.
    const finish = () => { if (openingScroll) requestAnimationFrame(record.finish); else record.finish(); };
    if (!open) record.matchTiming = nextTiming => {
      // Leave closures that are already in motion at their current speed.
      if (geometry.currentTime > 0) return;
      animations.forEach(animation => animation.effect.updateTiming(nextTiming));
      clearTimeout(timer);
      timer = setTimeout(finish, nextTiming.duration + 150);
    };
    geometry.finished.then(finish, () => {});
    timer = setTimeout(finish, timing.duration + 150);
  }
  function overlay(element, open, finish = () => {}) {
    const style = getComputedStyle(element), from = { opacity: style.opacity, transform: style.transform };
    active.get(element)?.interrupt();
    let animation, timer, ended = false;
    const record = {
      open,
      interrupt() { if (ended) return; ended = true; clearTimeout(timer); animation?.cancel(); active.delete(element); delete element.dataset.uiExpansion; },
      finish() { if (ended) return; record.interrupt(); finish(); }
    };
    active.set(element, record);
    if (!allowed(element)) { record.finish(); return; }
    element.dataset.uiExpansion = open ? "opening" : "closing";
    animation = element.animate(open ? [{ opacity: 0, transform: "translateY(5px) scale(.97)" }, { opacity: 1, transform: "none" }] : [from, { opacity: 0, transform: "translateY(3px) scale(.97)" }], { duration: duration(), easing: easing(), fill: "both" });
    animation.finished.then(record.finish, () => {});
    timer = setTimeout(record.finish, duration() + 150);
  }
  function swapPanels(from, to, apply) {
    settleWithin(from.parentElement);
    const rect = from.getBoundingClientRect(), parent = from.parentElement.getBoundingClientRect(), oldStyle = from.style.cssText;
    apply();
    if (!allowed(to) || !rect.width) return;
    Object.assign(from.style, { position: "absolute", left: `${rect.left - parent.left}px`, top: `${rect.top - parent.top}px`, width: `${rect.width}px`, margin: "0", pointerEvents: "none" });
    from.hidden = false; from.inert = true;
    overlay(from, false, () => { from.hidden = true; from.style.cssText = oldStyle; });
    overlay(to, true);
  }
  document.addEventListener("click", event => {
    const summary = event.target.closest("summary"), details = summary?.parentElement;
    if (!details || details.tagName !== "DETAILS" || summary !== details.querySelector(":scope > summary") || event.defaultPrevented) return;
    if (event.target.closest("a,button,input,select,textarea")) return;
    event.preventDefault();
    setExpanded(details, !isExpanded(details), { trigger: summary, details: true, reveal: true });
  }, true);
  reduced.addEventListener("change", () => { if (reduced.matches) settleWithin(); });
  window.addEventListener("resize", () => settleWithin());
  window.addEventListener("pagehide", () => settleWithin());
  document.addEventListener("visibilitychange", () => { if (document.hidden) settleWithin(); });
  taskEditor?.addEventListener("close", () => {
    delete taskEditor.dataset.inlineAnchor;
    taskEditor.style.removeProperty("--task-editor-anchor-top");
  });
  new MutationObserver(() => settleWithin()).observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
  window.DuckExpansionMotion = Object.freeze({ setExpanded, isExpanded, overlay, swapPanels, settleWithin });
})();
