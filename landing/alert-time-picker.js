/* Bind alert fields to the shared time wheel and an inline calendar. */
(() => {
  "use strict";

  const motion = window.DuckExpansionMotion;
  const calendar = window.DuckTaskDateCalendar;
  if (!motion || !calendar) return;

  const controls = new WeakMap();
  let leadPicker = null;
  const dateFormat = new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", calendar: "gregory", timeZone: "UTC",
  });
  const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", calendar: "gregory", timeZone: "UTC",
  });
  const validWallTime = value => window.DuckWorkAlerts.validWallTime(value);
  const validDate = value => validWallTime(`${value}T00:00`);

  function node(tag, className, text = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function dateFromInput(input) {
    return validWallTime(input.value) ? input.value.slice(0, 10) : "";
  }

  function draftDate(input) {
    const existing = dateFromInput(input);
    if (existing) return existing;
    const model = window.DuckPlannerModel;
    const today = model.todayKey();
    const scheduled = input.form?.elements?.scheduledDate?.value;
    return validDate(scheduled) && scheduled >= today ? scheduled : model.addDays(today, 1);
  }

  function timeValue(input) {
    if (dateFromInput(input)) return input.value.slice(11);
    const workTime = input.form?.elements?.scheduledTime?.value;
    return !input.form?.elements?.workAllDay?.checked && /^([01]\d|2[0-3]):[0-5]\d$/.test(workTime || "") ? workTime : "09:00";
  }

  function leadLabel(minutes) {
    if (minutes === 0) return "At work start";
    for (const [size, unit] of [[10080, "week"], [1440, "day"], [60, "hour"], [1, "minute"]]) {
      if (minutes % size === 0) {
        const amount = minutes / size;
        return `${amount} ${unit}${amount === 1 ? "" : "s"} before work`;
      }
    }
  }

  function icon(path) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "alert-timing-icon");
    const drawing = document.createElementNS(svg.namespaceURI, "path");
    drawing.setAttribute("d", path);
    svg.append(drawing);
    return svg;
  }

  function closeLead(restoreFocus = false) {
    if (!leadPicker) return;
    const { lead, leadPanel } = leadPicker;
    leadPicker = null;
    if (restoreFocus && !lead.disabled) lead.focus({ preventScroll: true });
    motion.setExpanded(leadPanel, false, { trigger: lead });
  }

  function openLead(input, control) {
    if (leadPicker === control) { closeLead(true); return; }
    if (control.lead.disabled) return;
    closeLead();
    input.form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: control.lead }));
    const picker = window.DuckAlertOffsetPicker.create({
      value: control.minutesBefore,
      onApply(minutes) {
        closeLead(true);
        input.dispatchEvent(new CustomEvent("duck-alert-offset-change", { bubbles: true, detail: minutes }));
      },
      onClose() { closeLead(true); },
    });
    control.leadPanel.replaceChildren(picker.element);
    leadPicker = control;
    motion.setExpanded(control.leadPanel, true, { trigger: control.lead, reveal: picker.revealTarget });
    picker.focus();
  }

  function sync(input, label, timing) {
    const control = controls.get(input);
    if (!control) return;
    const { trigger, value, lead, leadValue } = control;
    if (timing) {
      control.minutesBefore = timing.minutesBefore;
      control.lead.hidden = !timing.available;
      input.toggleAttribute("data-relative-alert", Number.isInteger(control.minutesBefore));
    }
    if (label) trigger.setAttribute("aria-label", label);
    trigger.disabled = input.disabled;
    lead.disabled = input.disabled;
    lead.setAttribute("aria-label", `Before work: ${trigger.getAttribute("aria-label")}`);
    leadValue.textContent = Number.isInteger(control.minutesBefore) ? leadLabel(control.minutesBefore) : "Set time before work";
    if (leadPicker === control && (lead.hidden || lead.disabled)) closeLead();
    if (input.getAttribute("aria-invalid") === "true") trigger.setAttribute("aria-invalid", "true");
    else trigger.removeAttribute("aria-invalid");
    const description = [value.id, input.getAttribute("aria-describedby")].filter(Boolean).join(" ");
    trigger.setAttribute("aria-describedby", description);
    value.textContent = dateFromInput(input) ? dateTimeFormat.format(new Date(`${input.value}:00Z`))
      : Number.isInteger(control.minutesBefore) ? "Set a work start time" : "Choose date and time";
  }

  function attach(input, label) {
    if (!input?.parentElement || input.type !== "datetime-local") return null;
    if (controls.has(input)) {
      sync(input, label);
      return triggerFor(input);
    }
    input.id ||= input.name;
    if (!input.id) return null;
    const trigger = node("button", "alert-time-trigger");
    trigger.type = "button";
    trigger.dataset.timeField = input.id;
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", label || "Alert date and time");
    const panel = node("div", "work-time-wheel alert-time-wheel");
    panel.id = `alert-time-panel-${input.id}`;
    panel.hidden = true;
    trigger.setAttribute("aria-controls", panel.id);
    const value = node("span", "alert-time-value");
    value.id = `alert-time-value-${input.id}`;
    const calendarIcon = icon("M7 3v4m10-4v4M4 9h16M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z");
    trigger.append(value, calendarIcon);
    const lead = node("button", "alert-lead-trigger");
    lead.type = "button";
    lead.hidden = true;
    const leadValue = node("span", "alert-lead-value");
    leadValue.id = `alert-lead-value-${input.id}`;
    const caret = icon("m6 9 6 6 6-6");
    caret.classList.add("alert-lead-caret");
    lead.append(icon("M6 9a6 6 0 0 1 12 0c0 7 3 7 3 8H3c0-1 3-1 3-8Zm4 11h4"), leadValue, caret);
    const leadPanel = node("div", "alert-lead-panel");
    leadPanel.hidden = true;
    leadPanel.id = `alert-lead-panel-${input.id}`;
    leadPanel.setAttribute("role", "group");
    leadPanel.setAttribute("aria-labelledby", leadValue.id);
    lead.setAttribute("aria-controls", leadPanel.id);
    lead.setAttribute("aria-expanded", "false");
    lead.setAttribute("aria-describedby", leadValue.id);
    // Keep the native field in its original form/label while placing the
    // buttons outside labels, which avoids conflicting label activation.
    const source = input.closest("label") || input;
    source.after(trigger, panel, lead, leadPanel);
    input.hidden = true;
    const control = { trigger, value, lead, leadValue, leadPanel };
    controls.set(input, control);
    lead.addEventListener("click", () => openLead(input, control));
    sync(input);
    return trigger;
  }

  function triggerFor(input) {
    return controls.get(input)?.trigger;
  }

  function renderDate({ input, date = draftDate(input), panel, onDate, registerCollapse }) {
    const section = node("div", "alert-time-date");
    const trigger = node("button", "task-date-trigger alert-time-date-trigger");
    trigger.type = "button";
    trigger.setAttribute("aria-label", "Date");
    trigger.setAttribute("aria-expanded", "false");
    const value = node("span", "task-date-value");
    value.id = `${panel.id}-date-value`;
    trigger.setAttribute("aria-describedby", value.id);
    trigger.append(value);
    const datePanel = node("div", "task-date-panel alert-time-date-panel");
    datePanel.id = `${panel.id}-date`;
    datePanel.hidden = true;
    datePanel.setAttribute("role", "group");
    datePanel.setAttribute("aria-label", "Choose alert date");
    trigger.setAttribute("aria-controls", datePanel.id);
    section.append(trigger, datePanel);

    function present() {
      value.textContent = dateFormat.format(new Date(`${date}T12:00:00Z`));
    }

    function collapse({ restoreFocus = false } = {}) {
      if (!motion.isExpanded(datePanel)) return false;
      if (restoreFocus) trigger.focus({ preventScroll: true });
      motion.setExpanded(datePanel, false, { trigger });
      return true;
    }

    trigger.addEventListener("click", () => {
      if (collapse({ restoreFocus: true })) return;
      const picker = calendar.create({
        value: date, today: window.DuckPlannerModel.todayKey(),
        onSelect(next) {
          date = next;
          onDate(next);
          present();
          collapse({ restoreFocus: true });
        },
      });
      datePanel.replaceChildren(picker.element);
      const day = picker.element.querySelector(".task-date-day[tabindex='0']");
      motion.setExpanded(datePanel, true, { trigger, reveal: day || true });
      picker.focus();
    });
    registerCollapse(collapse);
    present();
    return section;
  }

  const form = document.getElementById("task-form");
  const section = document.getElementById("task-alarm-options");
  const modal = form.closest("dialog");
  function closeWithin(root) { if (leadPicker && root.contains(leadPicker.lead)) closeLead(); }
  form.addEventListener("duck-wheel-open", event => { if (leadPicker?.lead !== event.detail) closeLead(); });
  form.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !leadPicker || event.defaultPrevented) return;
    event.preventDefault();
    closeLead(true);
  });
  modal.addEventListener("cancel", event => {
    if (!leadPicker || event.defaultPrevented) return;
    event.preventDefault();
    closeLead(true);
  }, true);
  for (const event of ["reset", "submit"]) form.addEventListener(event, () => closeLead(), true);
  section.addEventListener("toggle", () => { if (!section.open) closeLead(); });
  modal.addEventListener("close", () => closeLead());
  window.DuckAlertTimePicker = Object.freeze({ attach, sync, triggerFor, timeValue, draftDate, renderDate, closeWithin });
  attach(form?.elements.alarmAt, "Alarm date and time");
  attach(form?.elements.notificationAt, "Notification date and time");
})();
