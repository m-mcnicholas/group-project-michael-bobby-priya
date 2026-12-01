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
  function attachmentPorts(box) {
    const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
    const ports = [
      { side: "top", x, y: box.top, dx: 0, dy: -1 },
      { side: "right", x: box.right, y, dx: 1, dy: 0 },
      { side: "bottom", x, y: box.bottom, dx: 0, dy: 1 },
      { side: "left", x: box.left, y, dx: -1, dy: 0 },
    ];
    return ports.filter(({ side }) => !box.visibleSides || box.visibleSides[side]);
  }
  function connectorRoute(work, due, viewport) {
    const inside = (x, y, box) => x > box.left && x < box.right && y > box.top && y < box.bottom;
    const targetPorts = attachmentPorts(due);
    let best = null;
    for (const start of attachmentPorts(work)) {
      for (const end of targetPorts) {
        const dx = end.x - start.x, dy = end.y - start.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 1) continue;
        const handle = Math.min(112, distance * .42);
        const controlA = { x: start.x + start.dx * handle, y: start.y + start.dy * handle };
        const controlB = { x: end.x + end.dx * handle, y: end.y + end.dy * handle };
        // Prefer a short route that leaves and enters facing the other card.
        // Sample the actual curve so a close port cannot win by cutting through a card.
        const alignment = (dx * (start.dx - end.dx) + dy * (start.dy - end.dy)) / distance;
        let score = distance * .2 * (2 - alignment), last = start;
        for (let i = 1; i <= 16; i++) {
          const t = i / 16, u = 1 - t;
          const x = u ** 3 * start.x + 3 * u ** 2 * t * controlA.x + 3 * u * t ** 2 * controlB.x + t ** 3 * end.x;
          const y = u ** 3 * start.y + 3 * u ** 2 * t * controlA.y + 3 * u * t ** 2 * controlB.y + t ** 3 * end.y;
          const step = Math.hypot(x - last.x, y - last.y);
          score += step;
          if (i < 16 && (inside(x, y, work) || inside(x, y, due))) score += (distance + step) * 2;
          if (viewport && (x < 0 || x > viewport.width || y < 0 || y > viewport.height)) score += distance * 2;
          last = { x, y };
        }
        if (!best || score < best.score) best = { start, end, controlA, controlB, score };
      }
    }
    return best;
  }
  function create(host) {
    const doc = host.calendar.ownerDocument, win = doc.defaultView, calendar = host.calendar;
    let tasks = new Map(), snapshot, selected = null, source = null, occurrenceDate = null, frame = 0, popout = null, dismissed = null;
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
    function rect(element, { painted = false } = {}) {
      if (!element?.isConnected || !element.getClientRects().length) return null;
      const hit = element.getBoundingClientRect();
      let bounds = hit;
      if (painted && element.matches(".timed-deadline-marker,.timed-deadline-group-trigger")) {
        // The time pin and the label share a hit area. The label is the inset pseudo-element.
        const surface = win.getComputedStyle(element, "::before");
        const scaleX = hit.width / element.offsetWidth, scaleY = hit.height / element.offsetHeight;
        const left = hit.left + parseFloat(surface.left) * scaleX;
        const right = hit.right - parseFloat(surface.right) * scaleX;
        const top = hit.top + parseFloat(surface.top) * scaleY;
        const height = parseFloat(surface.height) * scaleY;
        bounds = { left, right, top, bottom: top + height, width: right - left, height };
      }
      let clip = { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
      for (let parent = element.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
        const style = win.getComputedStyle(parent), box = parent.getBoundingClientRect();
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { clip.left = Math.max(clip.left, box.left); clip.right = Math.min(clip.right, box.right); }
        if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { clip.top = Math.max(clip.top, box.top); clip.bottom = Math.min(clip.bottom, box.bottom); }
      }
      if (!(bounds.width > 0 && bounds.height > 0) || bounds.right <= clip.left || bounds.left >= clip.right || bounds.bottom <= clip.top || bounds.top >= clip.bottom) return null;
      const visibleSides = { left: bounds.left >= clip.left, right: bounds.right <= clip.right, top: bounds.top >= clip.top, bottom: bounds.bottom <= clip.bottom };
      return { left: Math.max(bounds.left, clip.left), right: Math.min(bounds.right, clip.right), top: Math.max(bounds.top, clip.top), bottom: Math.min(bounds.bottom, clip.bottom), visibleSides };
    }
    function firstVisibleBox(controls, options) {
      for (const control of controls) {
        const box = rect(control, options);
        if (box) return box;
      }
      return null;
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
    function showPopout(launcher, box) {
      if (dismissed === selected) { hidePopout(); return; }
      if (popout?.closing || popout && popout.source !== launcher) hidePopout({ immediate: true });
      if (!popout || popout.closing) {
        const element = doc.createElement("div"); element.id = "calendar-relationship-popout"; element.className = "calendar-relationship-popout"; element.setAttribute("role", "group"); element.setAttribute("aria-label", "Selected work session");
        const due = doc.createElement("button");
        due.type = "button"; due.textContent = "Check due date";
        due.className = "secondary-button"; due.dataset.showDueDate = "";
        due.addEventListener("click", () => host.navigate(selected, workDate()));
        element.append(due); doc.body.append(element);
        popout = { element, source: launcher, button: due, closing: false, anchor: host.motion?.capture?.(launcher) };
        launcher.setAttribute("aria-expanded", "true"); launcher.setAttribute("aria-controls", element.id); host.setupButtons?.(element);
        positionPopout(box);
        host.motion?.open?.(element, popout.anchor);
      } else positionPopout(box);
    }
    function positionPopout(box) {
      if (!popout) return;
      const element = popout.element, width = element.offsetWidth, height = element.offsetHeight, margin = 10;
      const panel = host.panel.getBoundingClientRect();
      const maxLeft = Math.max(margin, win.innerWidth - width - margin);
      const maxTop = Math.max(margin, Math.min(panel.bottom, win.innerHeight) - height - margin);
      const minTop = Math.min(maxTop, Math.max(margin, panel.top));
      const candidates = [[box.right + 8, box.top], [box.left - width - 8, box.top],
        [box.right - width, box.bottom + 8], [box.right - width, box.top - height - 8]];
      const [left, top] = candidates.find(([x, y]) => x >= margin && x <= maxLeft && y >= minTop && y <= maxTop)
        || [box.right - width, box.bottom + 8];
      Object.assign(element.style, { left: `${Math.max(margin, Math.min(maxLeft, left))}px`,
        top: `${Math.max(minTop, Math.min(maxTop, top))}px` });
    }
    function draw() {
      frame = 0;
      const current = task(), activeView = host.getView() === "calendar";
      const points = endpoints();
      if (!current || !activeView || calendar.closest("[inert]") || doc.querySelector("dialog[open]") || host.isDragging()) { overlay.hidden = true; overlay.setAttribute("hidden", ""); hidePopout(); return; }
      const a = firstVisibleBox(points.work), b = firstVisibleBox(points.due, { painted: true });
      const viewport = { width: win.innerWidth, height: win.innerHeight };
      const route = a && b && current.dueDate ? connectorRoute(a, b, viewport) : null;
      overlay.hidden = !route;
      if (route) {
        const { start, end, controlA, controlB } = route;
        overlay.setAttribute("viewBox", `0 0 ${viewport.width} ${viewport.height}`);
        path.setAttribute("d", `M${start.x},${start.y} C${controlA.x},${controlA.y} ${controlB.x},${controlB.y} ${end.x},${end.y}`);
        dot.setAttribute("cx", end.x); dot.setAttribute("cy", end.y);
      }
      overlay.toggleAttribute("hidden", overlay.hidden);
      const box = rect(source);
      if (box && current.dueDate && !b) showPopout(source, box); else hidePopout();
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
    function select(element) {
      if (source === element && dismissed !== selected) {
        source = null;
        hidePopout();
        host.openDetails(selected, element);
        return;
      }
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
      return Boolean(rect(work) && rect(due, { painted: true }));
    }
    doc.addEventListener("click", event => {
      if (!source || source.contains(event.target) || popout?.element.contains(event.target)) return;
      dismissed = selected; hidePopout();
    });
    doc.addEventListener("keydown", event => {
      if (event.key === "Escape" && source) { dismissed = selected; hidePopout(); return; }
      if (event.key !== "Tab" || !popout || popout.closing) return;
      if (!event.shiftKey && event.target === popout.source) {
        event.preventDefault();
        popout.button.focus({ preventScroll: true });
      } else if (event.target === popout.button) {
        if (event.shiftKey) {
          event.preventDefault();
          popout.source.focus({ preventScroll: true });
        } else {
          dismissed = selected;
          hidePopout();
        }
      }
    });
    doc.addEventListener("scroll", refresh, true); win.addEventListener("resize", refresh);
    new win.MutationObserver(refresh).observe(doc.body, { attributes: true, attributeFilter: ["data-view", "open", "inert"], subtree: true });
    return { update, select, refresh, reveal, endpoints, hidePopout,
      setOccurrenceDate(date) { occurrenceDate = date; },
      focus(kind = "deadline") { const target = endpoints()[kind === "work" ? "work" : "due"][0]; target?.focus({ preventScroll: true }); },
    };
  }
  return { candidates, connectorRoute, validDate, create };
});
