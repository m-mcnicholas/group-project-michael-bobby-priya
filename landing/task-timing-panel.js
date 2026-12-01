/* Work time opens in a panel. Deadlines expand inside the task editor. */
(() => {
  "use strict";
  const form = document.getElementById("task-form");
  const modal = document.getElementById("task-modal");
  const panel = document.getElementById("task-timing-panel");
  const motion = window.DuckPopupMotion;
  const expansion = window.DuckExpansionMotion;
  const body = panel.querySelector(".task-timing-panel-body");
  const surface = panel.querySelector(".task-timing-panel-surface");
  const heading = panel.querySelector("h2");
  const done = panel.querySelector("[data-timing-panel-done]");
  const sections = [
    {
      kind: "work", title: "Work time", field: "scheduledDate", sectionId: "task-schedule-options",
      fields: ["scheduledDate", "scheduledTime", "scheduledEndDate", "scheduledEndTime"],
    },
    {
      kind: "due", field: "dueDate", sectionId: "task-deadline-options",
      fields: ["dueDate", "dueTime"],
    },
  ].map(config => ({
    ...config,
    section: document.getElementById(config.sectionId),
    launcher: form.querySelector(`[data-add-task-timing="${config.kind}"]`),
  }));
  let active = null;

  function hasDraft(config) {
    return config.fields.some(name => Boolean(form.elements[name].value))
      || (config.kind === "work" && form.elements.workAllDay.checked);
  }
  function sync() {
    for (const config of sections) {
      if (active?.config === config) {
        config.section.querySelector(".work-clear-button").hidden = !hasDraft(config);
        continue;
      }
      const present = config.section.open || hasDraft(config);
      const restoreFocus = config.kind === "due" && !present && modal.open && !modal.inert
        && config.section.contains(document.activeElement);
      config.launcher.hidden = present;
      config.section.hidden = !present;
      if (restoreFocus) config.launcher.focus({ preventScroll: true });
    }
  }
  function open(config) {
    if (!config || active || !modal.open || config.launcher.hidden) return false;
    const { section, launcher } = config;
    if (config.kind === "due") {
      const date = window.DuckTaskDatePicker?.triggerFor(config.field) || form.elements[config.field];
      launcher.hidden = true;
      section.hidden = false;
      expansion.setExpanded(section, true, { reveal: date });
      date.focus({ preventScroll: true });
      return true;
    }
    const state = { config, anchor: motion.capture(launcher), closing: false };
    active = state;
    expansion.settleWithin(section);
    panel.dataset.timingKind = config.kind;
    heading.textContent = config.title;
    section.open = true;
    section.hidden = false;
    body.append(section);
    sync();
    panel.showModal();
    surface.scrollTop = 0;
    motion.open(panel, state.anchor, () => {
      if (active !== state || state.closing || !panel.open) return;
      const field = window.DuckTaskDatePicker?.triggerFor(config.field) || form.elements[config.field];
      field.focus({ preventScroll: true });
    });
    return true;
  }
  function restore(state, focus) {
    if (active !== state) return;
    const { section, launcher } = state.config;
    active = null;
    if (panel.open) panel.close();
    expansion.settleWithin(section);
    section.open = false;
    section.querySelector(".work-clear-button").hidden = false;
    launcher.after(section);
    sync();
    if (focus && modal.open) {
      const target = launcher.hidden ? section.querySelector("summary") : launcher;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  function close({ applyWheel = false } = {}) {
    const state = active;
    if (!state || state.closing) return;
    state.closing = true;
    window.DuckTimeWheel?.closeWithin(state.config.section, { apply: applyWheel });
    form.dispatchEvent(new CustomEvent("duck-wheel-open"));
    motion.close(panel, state.anchor, () => restore(state, true));
    if (panel.open) surface.inert = true;
  }
  function reset() {
    if (!active) return;
    motion.cancel(panel);
    form.dispatchEvent(new CustomEvent("duck-wheel-open"));
    restore(active, false);
    surface.inert = false;
  }
  for (const config of sections) {
    config.launcher.addEventListener("click", () => open(config));
    config.section.addEventListener("toggle", sync);
  }
  done.addEventListener("click", () => close({ applyWheel: true }));
  panel.addEventListener("cancel", event => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    close();
  });
  panel.addEventListener("close", () => { if (!panel.open && active) reset(); });
  modal.addEventListener("close", () => { if (!modal.open) reset(); });
  form.addEventListener("submit", event => {
    if (!panel.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  form.addEventListener("reset", () => { reset(); queueMicrotask(sync); });
  for (const type of ["input", "change"]) form.addEventListener(type, sync);
  window.DuckTaskTimingPanel = Object.freeze({
    reset, sync,
    openForMissingField(name) {
      const config = sections.find(item => item.field === name);
      if (!config || config.launcher.hidden) return false;
      if (config.kind === "work") config.launcher.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      return open(config);
    },
    closeSection(section) {
      if (active?.config.section !== section) return false;
      close();
      return true;
    },
  });
  sync();
})();
