(function relationshipFactory(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DuckCalendarRelationships = api;
})(typeof window !== "undefined" ? window : globalThis, function buildRelationships() {
  "use strict";
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
  function candidates(model, workDate, dueDate, { phone = false, selectedDate = workDate } = {}) {
    if (!validDate(workDate) || !validDate(dueDate)) return [];
    const result = [];
    if (workDate === dueDate) result.push({ view: "day", date: workDate });
    if (!phone && model.datesForView("week", workDate).includes(dueDate)) result.push({ view: "week", date: workDate });
    // A six-week month can include dates from its neighbouring months.
    const anchors = [...new Set([selectedDate, workDate, dueDate, model.shiftView("month", workDate, 1), model.shiftView("month", dueDate, -1)])];
    const month = anchors.find(date => validDate(date) && [workDate, dueDate].every(day => model.datesForView("month", date).includes(day)));
    if (month) result.push({ view: "month", date: month });
    result.push({ view: "overview", date: workDate });
    return result;
  }
  function create(host) {
    const doc = host.calendar.ownerDocument, win = doc.defaultView, calendar = host.calendar;
    let tasks = new Map(), snapshot, selected = null, source = null, occurrenceDate = null, frame = 0, popout = null, dismissed = null, keyboard = false;
    const overlay = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    const membership = new WeakMap();
    overlay.classList.add("calendar-relationship-line"); overlay.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS(overlay.namespaceURI, "path"), dot = doc.createElementNS(overlay.namespaceURI, "circle");
    dot.setAttribute("r", "4"); overlay.append(path, dot); doc.body.append(overlay); overlay.hidden = true; overlay.setAttribute("hidden", "");
    const task = () => { const value = tasks.get(selected); return value && !value.completed && !value.deleted && !value.deleted_at ? value : null; };
    const workDate = () => occurrenceDate || host.model.scheduledParts(task())?.date;
    function endpoints() {
      const work = [], due = [];
      for (const control of calendar.querySelectorAll("[data-select-task]")) {
        if (control.dataset.selectTask !== selected) continue;
        if (control.dataset.calendarKind === "deadline") due.push(control);
        else if (control.dataset.calendarKind === "work") work.push(control);
      }
      // A selected assignment can be one member of a grouped all-day or timed pin.
      for (const control of calendar.querySelectorAll("[data-relationship-members]")) {
        let members = membership.get(control);
        if (!members) { members = new Set(JSON.parse(control.dataset.relationshipMembers || "[]")); membership.set(control, members); }
        const active = members.has(selected);
        control.classList.toggle("relationship-selected", active);
        if (active) (control.dataset.relationshipKind === "work" ? work : due).push(control);
      }
      const dateOf = element => element.dataset.workOccurrenceDate || element.closest("[data-column-date],[data-date]")?.dataset.columnDate || element.closest("[data-date]")?.dataset.date;
      work.sort((a, b) => Number(dateOf(b) === workDate()) - Number(dateOf(a) === workDate()));
      return { work, due };
    }
    function rect(element) {
      if (!element?.isConnected || !element.getClientRects().length) return null;
      const bounds = element.getBoundingClientRect();
      let clip = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
      for (let parent = element.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
        const style = win.getComputedStyle(parent), box = parent.getBoundingClientRect();
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { clip.left = Math.max(clip.left, box.left); clip.right = Math.min(clip.right, box.right); }
        if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { clip.top = Math.max(clip.top, box.top); clip.bottom = Math.min(clip.bottom, box.bottom); }
      }
      if (bounds.width <= 0 || bounds.height <= 0 || bounds.right <= clip.left || bounds.left >= clip.right || bounds.bottom <= clip.top || bounds.top >= clip.bottom) return null;
      return { left: Math.max(bounds.left, clip.left), right: Math.min(bounds.right, clip.right), top: Math.max(bounds.top, clip.top), bottom: Math.min(bounds.bottom, clip.bottom) };
    }
    function duePoint(element, box) {
      const anchor = element.closest(".timed-deadline-anchor");
      if (!anchor || !task()?.dueTime) return { x: box.left + (box.right - box.left) / 2, y: (box.top + box.bottom) / 2 };
      const [hours, minutes] = task().dueTime.split(":").map(Number);
      const pin = [...anchor.querySelectorAll("[data-deadline-minute]")].find(item => Number(item.dataset.deadlineMinute) === hours * 60 + minutes);
      const point = pin?.getBoundingClientRect();
      return point ? { x: point.left + point.width / 2, y: point.top + point.height / 2 } : null;
    }
    function hidePopout({ immediate = false } = {}) {
      const current = popout;
      if (!current || current.closing && !immediate) return;
      current.closing = true; current.element.inert = true;
      current.source?.setAttribute("aria-expanded", "false");
      current.source?.removeAttribute("aria-controls");
      if (current.element.contains(doc.activeElement)) current.source?.focus({ preventScroll: true });
      const finish = () => { current.element.remove(); if (popout === current) popout = null; };
      if (!immediate && host.motion?.close) host.motion.close(current.element, current.anchor, finish); else { host.motion?.cancel?.(current.element); finish(); }
    }
    function showPopout(launcher, box, missing) {
      if (!source || source !== launcher || dismissed === selected || doc.querySelector("dialog[open]")) { hidePopout(); return; }
      if (popout?.closing || popout && popout.source !== launcher) hidePopout({ immediate: true });
      if (!popout || popout.closing) {
        const element = doc.createElement("div"); element.id = "calendar-relationship-popout"; element.className = "calendar-relationship-popout"; element.setAttribute("role", "group"); element.setAttribute("aria-label", "Selected work session");
        const due = doc.createElement("button"), details = doc.createElement("button");
        due.type = details.type = "button"; due.textContent = "Show due date"; details.textContent = "Details";
        due.className = details.className = "secondary-button"; due.dataset.showDueDate = "";
        due.addEventListener("click", () => host.navigate(selected, workDate()));
        details.addEventListener("click", () => { const id = selected, origin = source; hidePopout(); host.openDetails(id, origin); });
        due.hidden = !missing;
        element.append(due, details); doc.body.append(element);
        popout = { element, source: launcher, due, closing: false, anchor: host.motion?.capture?.(launcher) };
        launcher.setAttribute("aria-expanded", "true"); launcher.setAttribute("aria-controls", element.id); host.setupButtons?.(element);
        positionPopout(box);
        const focus = () => { if (keyboard && popout?.element === element && !popout.closing) (missing ? due : details).focus({ preventScroll: true }); };
        due.hidden = !missing;
        if (host.motion?.open) host.motion.open(element, popout.anchor, focus); else focus();
      }
      popout.due.hidden = !missing;
      positionPopout(box);
    }
    function positionPopout(box) {
      if (!popout) return;
      const element = popout.element, width = element.offsetWidth, height = element.offsetHeight, margin = 10;
      const panel = host.panel.getBoundingClientRect();
      const left = Math.min(win.innerWidth - width - margin, box.right + 8);
      const top = Math.min(Math.max(margin, panel.top), Math.max(margin, win.innerHeight - height - margin));
      Object.assign(element.style, { left: `${Math.max(margin, left)}px`, top: `${Math.max(top, Math.min(box.top, panel.bottom - height - 8, win.innerHeight - height - margin))}px` });
    }
    function draw() {
      frame = 0;
      const current = task(), activeView = host.getView() === "calendar";
      const points = endpoints();
      if (!current || !activeView || calendar.closest("[inert]") || doc.querySelector("dialog[open]") || host.isDragging()) { overlay.hidden = true; overlay.setAttribute("hidden", ""); hidePopout(); return; }
      const work = points.work.find(element => rect(element)), due = points.due.find(element => rect(element));
      const a = rect(work), b = rect(due);
      overlay.hidden = !a || !b || !current.dueDate;
      if (!overlay.hidden) {
        const forward = (b.left + b.right) >= (a.left + a.right);
        const end = duePoint(due, b), start = { x: forward ? a.right + 2 : a.left - 2, y: (a.top + a.bottom) / 2 };
        if (end && !due.closest(".timed-deadline-anchor")) end.x = forward ? b.left - 2 : b.right + 2;
        if (!end || end.y < 0 || end.y > win.innerHeight) overlay.hidden = true;
        else {
          overlay.setAttribute("viewBox", `0 0 ${win.innerWidth} ${win.innerHeight}`);
          const bend = (start.x + end.x) / 2;
          path.setAttribute("d", `M${start.x},${start.y} C${bend},${start.y} ${bend},${end.y} ${end.x},${end.y}`);
          dot.setAttribute("cx", end.x); dot.setAttribute("cy", end.y);
        }
      }
      overlay.toggleAttribute("hidden", overlay.hidden);
      const box = rect(source);
      if (box && current.dueDate) showPopout(source, box, !b); else hidePopout();
    }
    function refresh() { if (!frame) frame = win.requestAnimationFrame(draw); }
    function update(items, id) {
      if (snapshot !== items) { snapshot = items; tasks = new Map(items.map(item => [String(item.id), item])); }
      if (selected !== id) { hidePopout({ immediate: true }); source = null; occurrenceDate = null; dismissed = null; }
      selected = id;
      for (const control of doc.querySelectorAll("[data-select-task]")) control.classList.toggle("selected", control.dataset.selectTask === id);
      if (!source?.isConnected) source = null;
      refresh();
    }
    function select(element, options = {}) {
      keyboard = Boolean(options.keyboard);
      source = element; dismissed = null;
      occurrenceDate = element?.dataset.workOccurrenceDate || element?.closest("[data-column-date]")?.dataset.columnDate || element?.closest("[data-date]")?.dataset.date || null;
      refresh();
    }
    function reveal() {
      const points = endpoints(), work = points.work[0], due = points.due[0];
      if (!work || !due) return false;
      // Scroll each native overflow container once; never run a geometry loop.
      for (const scroller of new Set([calendar, calendar.querySelector(".calendar-timeline-scroller"), ...[work, due].flatMap(item => [item.closest(".deadline-chip-list")])].filter(Boolean))) {
        const children = [work, due].filter(item => scroller.contains(item));
        if (!children.length) continue;
        const box = scroller.getBoundingClientRect(), bounds = children.map(item => item.getBoundingClientRect());
        const top = Math.min(...bounds.map(item => item.top)), bottom = Math.max(...bounds.map(item => item.bottom));
        if (bottom - top > scroller.clientHeight - 12) return false;
        if (top < box.top + 6 || bottom > box.top + scroller.clientHeight - 6) scroller.scrollTop += top - box.top - 6;
        if (scroller.scrollWidth > scroller.clientWidth + 1) {
          const horizontal = [work, due].map(item => item.getBoundingClientRect());
          const left = Math.min(...horizontal.map(item => item.left)), right = Math.max(...horizontal.map(item => item.right));
          if (right - left > scroller.clientWidth - 12) return false;
          if (left < box.left + 6 || right > box.left + scroller.clientWidth - 6) scroller.scrollLeft += left - box.left - 6;
          host.syncViewport?.();
        }
      }
      refresh();
      return Boolean(rect(work) && rect(due));
    }
    doc.addEventListener("click", event => {
      if (!source || source.contains(event.target) || popout?.element.contains(event.target)) return;
      dismissed = selected; hidePopout();
    });
    doc.addEventListener("keydown", event => { if (event.key === "Escape" && popout) { dismissed = selected; hidePopout(); } });
    doc.addEventListener("scroll", refresh, true); win.addEventListener("resize", refresh);
    new win.MutationObserver(refresh).observe(doc.body, { attributes: true, attributeFilter: ["data-view", "open", "inert"], subtree: true });
    return { update, select, refresh, reveal, endpoints, hidePopout,
      setOccurrenceDate(date) { occurrenceDate = date; },
      focus(kind = "deadline") { const target = endpoints()[kind === "work" ? "work" : "due"][0]; target?.focus({ preventScroll: true }); },
    };
  }
  return { candidates, validDate, create };
});
