/* App-owned date disclosures. The existing form inputs still own the stored dates. */
(() => {
  "use strict";
  const form = document.querySelector("#task-form");
  const modal = form?.closest("dialog");
  const motion = window.DuckExpansionMotion;
  const calendar = window.DuckTaskDateCalendar;
  if (!modal || !motion || !calendar) return;

  const fields = new Map();
  const todayKey = () => window.DuckPlannerModel.todayKey();
  const format = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", calendar: "gregory", timeZone: "UTC" });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const dateEntry = document.createElement("input");
  dateEntry.type = "date";
  let current = null;

  function node(tag, className, text = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function action(text, className = "text-link") {
    const button = node("button", className, text);
    button.type = "button";
    return button;
  }

  function reveal(element) {
    element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced.matches ? "instant" : "smooth" });
  }

  function sync() {
    for (const { input, trigger, value, label } of fields.values()) {
      const name = input.getAttribute("aria-label") || label;
      const date = new Date(`${input.value}T12:00:00Z`);
      value.textContent = Number.isNaN(date.getTime()) ? "Choose date" : format.format(date);
      trigger.setAttribute("aria-label", name);
      trigger.disabled = input.disabled;
    }
    if (current && (current.input.disabled || current.trigger.closest("[hidden], [inert]"))) close();
  }

  function close({ restoreFocus = false } = {}) {
    if (!current) return;
    const { panel, trigger } = current;
    current = null;
    if (restoreFocus && !trigger.disabled) trigger.focus({ preventScroll: true });
    motion.setExpanded(panel, false, { trigger });
  }

  function pick(date) {
    if (!current || current.input.disabled) return;
    const { input } = current;
    close({ restoreFocus: true });
    if (input.value === date) return;
    input.value = date;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    sync();
  }

  function open(field) {
    if (current === field) {
      close({ restoreFocus: true });
      return;
    }
    close();
    const { input, panel, trigger } = field;
    if (input.disabled) return;
    form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: trigger }));
    const today = todayKey();
    const picker = calendar.create({ value: input.value, today, min: input.min, max: input.max, onSelect: pick });
    const entry = node("div", "task-date-entry");
    const text = node("input", "task-date-entry-input");
    text.type = "text";
    text.placeholder = "YYYY-MM-DD";
    text.setAttribute("aria-label", "Type a date in year-month-day format");
    text.autocomplete = "off";
    text.spellcheck = false;
    const use = action("Use date");
    const error = node("p", "task-date-error");
    error.hidden = true;
    error.setAttribute("role", "alert");
    const applyEntry = () => {
      dateEntry.min = input.min;
      dateEntry.max = input.max;
      dateEntry.value = text.value.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEntry.value) || !dateEntry.validity.valid) {
        error.textContent = input.min ? `Enter a valid date on or after ${input.min} in YYYY-MM-DD format.` : "Enter a valid date in YYYY-MM-DD format.";
        error.hidden = false;
        text.setAttribute("aria-invalid", "true");
        text.focus({ preventScroll: true });
        reveal(error);
        return;
      }
      pick(dateEntry.value);
    };
    use.addEventListener("click", applyEntry);
    text.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      applyEntry();
    });
    text.addEventListener("input", () => {
      error.hidden = true;
      text.removeAttribute("aria-invalid");
    });
    entry.append(text, use);
    const actions = node("div", "task-date-actions");
    const clear = action("Clear");
    const jumpToday = action("Today");
    const cancel = action("Cancel");
    clear.disabled = !input.value;
    jumpToday.disabled = Boolean(input.min && today < input.min || input.max && today > input.max);
    clear.addEventListener("click", () => pick(""));
    jumpToday.addEventListener("click", () => pick(today));
    cancel.addEventListener("click", () => close({ restoreFocus: true }));
    actions.append(clear, jumpToday, cancel);
    panel.replaceChildren(picker.element, entry, error, actions);
    panel.setAttribute("aria-label", `Choose ${trigger.getAttribute("aria-label").toLowerCase()}`);
    current = field;
    motion.setExpanded(panel, true, { trigger });
    picker.focus();
    Promise.allSettled(panel.getAnimations().map(animation => animation.finished)).then(() => {
      if (current === field && panel.contains(document.activeElement)) {
        reveal(document.activeElement);
      }
    });
  }

  for (const [name, label, placement] of [
    ["scheduledDate", "Start date", ".work-endpoint-fields"],
    ["scheduledEndDate", "End date", ".work-endpoint-fields"],
    ["dueDate", "Due date", ".editor-deadline-fields"],
    ["workRepeatUntil", "Last date", null],
  ]) {
    const input = form.elements[name];
    const fallback = input.closest("label");
    const control = node("div", "task-date-control");
    const isWork = name === "scheduledDate" || name === "scheduledEndDate";
    control.classList.toggle("is-work-date", isWork);
    const trigger = action("", "task-date-trigger");
    const value = node("span", isWork ? "work-field-value" : "task-date-value");
    value.id = `task-date-value-${name}`;
    trigger.append(value);
    trigger.dataset.dateField = name;
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-describedby", value.id);
    const panel = node("div", "task-date-panel");
    panel.id = `task-date-panel-${name}`;
    panel.hidden = true;
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", `Choose ${label.toLowerCase()}`);
    trigger.setAttribute("aria-controls", panel.id);
    fallback.after(control);
    fallback.hidden = true;
    if (!isWork) control.append(node("span", "task-date-caption", label));
    control.append(trigger);
    if (placement) control.closest(placement).after(panel);
    else control.after(panel);
    const field = { input, trigger, value, panel, label };
    fields.set(name, field);
    trigger.addEventListener("click", () => open(field));
    const details = input.closest("details");
    details.addEventListener("toggle", () => {
      if (!details.open && current === field) close();
    });
  }

  form.addEventListener("duck-wheel-open", event => {
    if (current && current.trigger !== event.detail) close();
  });
  form.addEventListener("input", () => queueMicrotask(sync));
  form.addEventListener("change", () => queueMicrotask(sync));
  form.addEventListener("reset", () => { close(); queueMicrotask(sync); });
  form.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !current || event.defaultPrevented) return;
    event.preventDefault();
    close({ restoreFocus: true });
  });
  form.addEventListener("submit", () => close(), true);
  modal.addEventListener("cancel", event => {
    if (!current || event.defaultPrevented) return;
    event.preventDefault();
    close({ restoreFocus: true });
  }, true);
  modal.addEventListener("close", () => close());
  window.DuckTaskDatePicker = Object.freeze({ sync, triggerFor: name => fields.get(name)?.trigger });
  sync();
})();
