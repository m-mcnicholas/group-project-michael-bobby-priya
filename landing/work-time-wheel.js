/* Inline time picker for work, deadlines, and alerts. The form inputs own the saved values. */
(() => {
  "use strict";

  const form = document.querySelector("#task-form");
  const details = document.querySelector("#task-schedule-options");
  const modal = document.querySelector("#task-modal");
  const motion = window.DuckExpansionMotion;
  const wheel = window.DuckScrollWheel;
  if (!form || !details || !modal || !motion || !wheel) return;
  const { make, createColumn, selectIndex, selectedIndex } = wheel;

  const format = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const hour12 = format.resolvedOptions().hour12;
  const numbers = digits => new Intl.NumberFormat(undefined, { minimumIntegerDigits: digits, useGrouping: false });
  const hours = numbers(hour12 ? 1 : 2);
  const minutes = numbers(2);
  const periods = [0, 12].map(hour =>
    format.formatToParts(new Date(Date.UTC(2000, 0, 1, hour))).find(part => part.type === "dayPeriod")?.value);
  const columnSpecs = {
    hour: { label: "Hour", values: Array.from({ length: hour12 ? 12 : 24 }, (_, i) => hours.format(hour12 ? i + 1 : i)) },
    minute: { label: "Minute", values: Array.from({ length: 60 }, (_, i) => minutes.format(i)) },
    dayPeriod: { label: "AM or PM", values: periods },
  };
  const order = format.formatToParts(new Date(Date.UTC(2000, 0, 1, 12)))
    .map(part => part.type).filter(type => Object.hasOwn(columnSpecs, type));
  const deadline = form.querySelector("#task-deadline-options");
  const dueTime = form.elements.dueTime;
  const dueTrigger = deadline?.querySelector('[data-time-field="dueTime"]');
  const dueValue = dueTrigger?.querySelector("#due-time-value");
  let current = null;

  function syncDueTime() {
    if (!dueValue) return;
    dueTrigger.disabled = dueTime.disabled;
    dueValue.textContent = dueTime.value ? format.format(new Date(`2000-01-01T${dueTime.value}Z`)) : "End of day";
  }

  function close({ apply = false, restoreFocus = false } = {}) {
    if (!current) return;
    const { input, panel, trigger, columns, alertDate, collapseDate } = current;
    current = null;
    collapseDate?.();
    if (apply && input.isConnected && !input.disabled) {
      const hourIndex = selectedIndex(columns.hour);
      const hour = hour12 ? (hourIndex + 1) % 12 + selectedIndex(columns.dayPeriod) * 12 : hourIndex;
      const minute = selectedIndex(columns.minute);
      const time = [hour, minute].map(part => String(part).padStart(2, "0")).join(":");
      commit(input, alertDate ? `${alertDate}T${time}` : time);
    }
    if (restoreFocus && !trigger.disabled) trigger.focus({ preventScroll: true });
    motion.setExpanded(panel, false, { trigger });
  }

  function commit(input, value) {
    if (input.value === value && !input.hasAttribute("data-relative-alert")) return;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function open(trigger) {
    if (current?.trigger === trigger) {
      close({ restoreFocus: true });
      return;
    }
    const panel = document.getElementById(trigger.getAttribute("aria-controls"));
    const field = trigger.dataset.timeField;
    const input = form.elements[field] || document.getElementById(field);
    if (!input || input.disabled || !panel) return;
    const alerts = input.type === "datetime-local" ? window.DuckAlertTimePicker : null;
    close();
    form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: trigger }));
    const columns = Object.fromEntries(order.map(type => [type, createColumn({
      ...columnSpecs[type], part: type, cyclic: type !== "dayPeriod", minimum: type === "hour" && hour12 ? 1 : 0,
    })]));
    const rail = make("div", "work-wheel-rail");
    const actions = make("div", "work-wheel-actions");
    const cancel = make("button", "text-link", "Cancel");
    const done = make("button", "text-link", "Done");
    cancel.type = done.type = "button";
    cancel.addEventListener("click", () => close({ restoreFocus: true }));
    done.addEventListener("click", () => close({ apply: true, restoreFocus: true }));
    rail.append(...order.map(type => columns[type].element));
    actions.append(cancel, done);
    const draft = { panel, input, trigger, columns };
    const content = [];
    if (alerts) {
      draft.alertDate = alerts.draftDate(input);
      const date = alerts.renderDate({
        input, panel, date: draft.alertDate,
        onDate: value => { draft.alertDate = value; },
        registerCollapse: handler => { draft.collapseDate = handler; },
      });
      content.push(date);
    }
    if (alerts || input === dueTime) {
      const clear = make("button", "text-link", "Clear");
      clear.type = "button";
      clear.disabled = !input.value;
      clear.addEventListener("click", () => {
        close({ restoreFocus: true });
        commit(input, "");
      });
      actions.prepend(clear);
    }
    panel.replaceChildren(...content, rail, actions);
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", `Choose ${trigger.getAttribute("aria-label").toLowerCase()}`);
    current = draft;
    const fallback = input.name === "scheduledEndTime" && form.elements.scheduledTime.value
      ? form.elements.scheduledTime.value : input === dueTime ? "23:59" : "09:00";
    const [hour, minute] = (alerts ? alerts.timeValue(input) : input.value || fallback).split(":").map(Number);
    motion.setExpanded(panel, true, { trigger, reveal: columns.hour.element });
    selectIndex(columns.hour, columns.hour.center + (hour12 ? (hour % 12 || 12) - 1 : hour));
    selectIndex(columns.minute, columns.minute.center + minute);
    if (hour12) selectIndex(columns.dayPeriod, Math.floor(hour / 12));
    columns.hour.element.focus({ preventScroll: true });
  }

  form.addEventListener("click", event => {
    const trigger = event.target.closest("[data-time-field]");
    if (trigger) open(trigger);
    else if (event.target.closest("[data-clear-work-time]") && details.contains(current?.input)) close();
    else if (event.target.closest("[data-clear-due-date]") && deadline?.contains(current?.input)) close();
    else if (current && !motion.isExpanded(current.input.closest("details"))) close();
  });
  form.addEventListener("input", event => {
    if (event.target.name === "workAllDay" && event.target.checked && details.contains(current?.input)) close();
    if (event.target === dueTime || event.target.name === "dueDate") syncDueTime();
  });
  form.addEventListener("duck-wheel-open", event => { if (current && current.trigger !== event.detail) close(); });
  form.addEventListener("submit", () => close({ apply: true }), true);
  form.addEventListener("reset", () => { close(); queueMicrotask(syncDueTime); });
  form.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !current || event.defaultPrevented) return;
    event.preventDefault();
    if (!current.collapseDate?.({ restoreFocus: true })) close({ restoreFocus: true });
  });
  modal.addEventListener("cancel", event => {
    if (!current || event.defaultPrevented) return;
    event.preventDefault();
    if (!current.collapseDate?.({ restoreFocus: true })) close({ restoreFocus: true });
  }, true);
  for (const section of [details, deadline, document.querySelector("#task-alarm-options")]) {
    section?.addEventListener("toggle", () => {
      if (!section.open && section.contains(current?.input)) close();
    });
  }
  modal.addEventListener("close", () => close());
  window.DuckTimeWheel = Object.freeze({
    closeWithin(root, options) { if (current && root.contains(current.input)) close(options); },
    sync() {
      syncDueTime();
      if (current && (!current.input.isConnected || current.input.disabled)) close();
    },
  });
  syncDueTime();
})();
