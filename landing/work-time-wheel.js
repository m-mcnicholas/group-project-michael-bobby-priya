/* Inline work-time picker. The form's existing time fields own the saved values. */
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
  let current = null;

  function close({ apply = false, restoreFocus = false } = {}) {
    if (!current) return;
    const { input, panel, trigger, columns } = current;
    current = null;
    if (apply) {
      const hourIndex = selectedIndex(columns.hour);
      const hour = hour12 ? (hourIndex + 1) % 12 + selectedIndex(columns.dayPeriod) * 12 : hourIndex;
      const minute = selectedIndex(columns.minute);
      const time = [hour, minute].map(part => String(part).padStart(2, "0")).join(":");
      if (input.value !== time) {
        input.value = time;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    if (restoreFocus) trigger.focus({ preventScroll: true });
    motion.setExpanded(panel, false, { trigger });
  }

  function open(trigger) {
    if (current?.trigger === trigger) {
      close({ restoreFocus: true });
      return;
    }
    close();
    form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: trigger }));
    const panel = document.getElementById(trigger.getAttribute("aria-controls"));
    const input = form.elements[trigger.dataset.timeField];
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
    panel.replaceChildren(rail, actions);
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", `Choose ${trigger.getAttribute("aria-label").toLowerCase()}`);
    current = { panel, input, trigger, columns };
    const fallback = input.name === "scheduledEndTime" && form.elements.scheduledTime.value
      ? form.elements.scheduledTime.value : "09:00";
    const [hour, minute] = (input.value || fallback).split(":").map(Number);
    motion.setExpanded(panel, true, { trigger });
    selectIndex(columns.hour, columns.hour.center + (hour12 ? (hour % 12 || 12) - 1 : hour));
    selectIndex(columns.minute, columns.minute.center + minute);
    if (hour12) selectIndex(columns.dayPeriod, Math.floor(hour / 12));
    columns.hour.element.focus({ preventScroll: true });
    // Measure after the disclosure reaches full height so the sticky actions
    // don't cover the wheel in short viewports.
    const reveal = () => {
      if (current?.panel === panel && modal.open) panel.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    Promise.allSettled(panel.getAnimations().map(animation => animation.finished)).then(reveal);
  }

  form.addEventListener("click", event => {
    const trigger = event.target.closest("[data-time-field]");
    if (trigger) open(trigger);
    else if (event.target.closest("[data-clear-work-time]")) close();
  });
  form.addEventListener("input", event => {
    if (event.target.name === "workAllDay" && event.target.checked) close();
  });
  form.addEventListener("duck-wheel-open", event => { if (current && current.trigger !== event.detail) close(); });
  form.addEventListener("submit", () => close({ apply: true }), true);
  form.addEventListener("reset", () => close());
  form.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !current) return;
    event.preventDefault();
    close({ restoreFocus: true });
  });
  modal.addEventListener("cancel", event => {
    if (!current) return;
    event.preventDefault();
    close({ restoreFocus: true });
  }, true);
  details.addEventListener("toggle", () => { if (!details.open) close(); });
  modal.addEventListener("close", () => close());
})();
