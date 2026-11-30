(() => {
  "use strict";

  function create(form) {
    const fields = form.elements;
    const mode = fields.workRepeatPreset;
    const frequency = fields.workRepeatFrequency;
    const end = fields.workRepeatEnd;
    const date = fields.scheduledDate;
    const optionDays = [...form.querySelectorAll('[name="workRepeatDay"]')];
    const custom = form.querySelector("#work-repeat-custom");
    const days = form.querySelector("#work-repeat-weekdays");
    const until = form.querySelector("#work-repeat-until");
    const count = form.querySelector("#work-repeat-count");
    const help = form.querySelector("#work-repeat-help");
    const work = form.querySelector("#task-schedule-options");
    const modal = form.closest("dialog");
    const motion = window.DuckExpansionMotion;
    const weekdays = [1, 2, 3, 4, 5];
    const drawers = new Map();
    for (const select of [mode, frequency, end]) {
      const trigger = form.querySelector(`[data-repeat-field="${select.name}"]`);
      if (!trigger) continue;
      const panel = document.getElementById(trigger.getAttribute("aria-controls"));
      const value = trigger.querySelector("[data-repeat-value]");
      if (!panel || !value) {
        select.hidden = false;
        trigger.hidden = true;
        continue;
      }
      const options = [...select.options].map(option => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "work-repeat-option";
        button.textContent = option.label;
        button.addEventListener("click", () => {
          closeDrawer({ restoreFocus: true });
          if (select.disabled || select.value === option.value) return;
          select.value = option.value;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        return button;
      });
      panel.replaceChildren(...options);
      panel.addEventListener("keydown", event => {
        const index = options.indexOf(event.target);
        if (index < 0) return;
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key];
        if (!Number.isInteger(next)) return;
        event.preventDefault();
        options[Math.max(0, Math.min(options.length - 1, next))].focus();
      });
      drawers.set(trigger, { trigger, select, panel, value, options });
    }
    let current = null;

    function closeDrawer({ restoreFocus = false } = {}) {
      if (!current) return;
      const { trigger, panel } = current;
      current = null;
      if (restoreFocus && !trigger.disabled) trigger.focus({ preventScroll: true });
      motion.setExpanded(panel, false, { trigger });
    }

    function openDrawer(trigger) {
      if (current?.trigger === trigger) {
        closeDrawer({ restoreFocus: true });
        return;
      }
      const drawer = drawers.get(trigger);
      if (!drawer || drawer.select.disabled) return;
      closeDrawer();
      form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: trigger }));
      const { panel, select, options } = drawer;
      current = drawer;
      motion.setExpanded(panel, true, { trigger });
      (options[select.selectedIndex] || options[0]).focus({ preventScroll: true });
      Promise.allSettled(panel.getAnimations().map(animation => animation.finished)).then(() => {
        const focused = document.activeElement;
        const index = options.indexOf(focused);
        if (current !== drawer || panel.dataset.uiExpansion || index < 0) return;
        const following = options[Math.min(index + 2, options.length - 1)];
        const style = getComputedStyle(form);
        const available = form.clientHeight - parseFloat(style.scrollPaddingTop) - parseFloat(style.scrollPaddingBottom);
        const fits = following.getBoundingClientRect().bottom - focused.getBoundingClientRect().top <= available;
        (fits ? following : focused).scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    }

    function display(section, visible, animate) {
      if (animate) motion.setExpanded(section, visible);
      else section.hidden = !visible;
      for (const input of section.querySelectorAll("input,select")) input.disabled = !visible || mode.disabled;
    }

    function render(animate = false) {
      if (!animate) motion.settleWithin(custom);
      const isCustom = mode.value === "custom";
      const wasCustom = motion.isExpanded(custom);
      const sections = [
        [days, frequency.value === "weekly"], [until, end.value === "until"], [count, end.value === "count"],
      ];
      if (isCustom && !wasCustom) {
        // The outer disclosure measures its destination on opening.
        for (const [section, visible] of sections) section.hidden = !visible;
      }
      display(custom, isCustom, animate);
      for (const [section, visible] of sections) {
        // Leave the children in place during the outer closing animation.
        if (!isCustom && wasCustom && animate) continue;
        display(section, isCustom && visible, animate && isCustom && wasCustom);
      }
      for (const { trigger, select, value, options } of drawers.values()) {
        trigger.disabled = select.disabled;
        value.textContent = select.selectedOptions[0]?.label || "";
        options.forEach((button, index) => button.setAttribute("aria-pressed", String(index === select.selectedIndex)));
      }
      if (current?.select.disabled) closeDrawer();
      fields.workRepeatUntil.min = date.value;
      help.hidden = !mode.value && !mode.disabled;
      help.textContent = mode.disabled ? "Repeat requires an updated server."
        : "Completing the task ends the series. Alerts follow the first session or the dates you set.";
    }

    function startWeekday() {
      return date.value ? new Date(`${date.value}T12:00:00Z`).getUTCDay() : 1;
    }

    function read() {
      if (!mode.value || mode.disabled) return null;
      const rule = { frequency: mode.value, interval: 1 };
      if (mode.value === "weekdays") {
        rule.frequency = "weekly";
        rule.weekdays = weekdays;
      } else if (mode.value === "custom") {
        rule.frequency = frequency.value;
        rule.interval = Number(fields.workRepeatInterval.value);
        if (rule.frequency === "weekly") {
          rule.weekdays = optionDays.filter(input => input.checked).map(input => Number(input.value));
          if (!rule.weekdays.length) throw fieldError("Choose at least one day for weekly repeats.", optionDays[0]);
        }
        if (end.value === "until") {
          rule.until = fields.workRepeatUntil.value;
          if (!rule.until || rule.until < date.value) {
            throw fieldError("Choose a repeat end date on or after the first work date.", fields.workRepeatUntil);
          }
        }
        if (end.value === "count") rule.count = Number(fields.workRepeatCount.value);
      }
      if (!date.value) throw fieldError("Choose a valid first date for repeating work.", date);
      try {
        return window.DuckWorkRepeat.normalize(rule, date.value);
      } catch (error) {
        if (mode.value === "custom") {
          const numberFields = [fields.workRepeatInterval, ...(end.value === "count" ? [fields.workRepeatCount] : [])];
          error.control = numberFields.find(input => !input.value || !input.validity.valid);
        }
        throw error;
      }
    }

    function fieldError(message, control) {
      const error = new Error(message);
      error.control = control;
      return error;
    }

    function reset(rule, available) {
      closeDrawer();
      for (const { panel } of drawers.values()) motion.settleWithin(panel);
      mode.disabled = !available;
      const preset = rule?.interval === 1 && !rule.until && !rule.count;
      const hasWeekdays = rule?.weekdays?.length > 0;
      mode.value = !rule ? "" : preset && !hasWeekdays ? rule.frequency
        : preset && rule.frequency === "weekly" && String(rule.weekdays) === String(weekdays) ? "weekdays"
        : "custom";
      frequency.value = rule?.frequency || "weekly";
      fields.workRepeatInterval.value = rule?.interval || 1;
      end.value = rule?.until ? "until" : rule?.count ? "count" : "";
      fields.workRepeatUntil.value = rule?.until || "";
      fields.workRepeatCount.value = rule?.count || 10;
      const selected = rule?.weekdays || [startWeekday()];
      for (const input of optionDays) input.checked = selected.includes(Number(input.value));
      render();
    }

    mode.addEventListener("change", () => {
      if (mode.value === "custom") {
        for (const input of optionDays) input.checked ||= Number(input.value) === startWeekday();
      }
      render(true);
    });
    frequency.addEventListener("change", () => render(true));
    end.addEventListener("change", () => render(true));
    date.addEventListener("input", () => {
      fields.workRepeatUntil.min = date.value;
      if (mode.value !== "custom") {
        for (const input of optionDays) input.checked = Number(input.value) === startWeekday();
      }
    });
    form.addEventListener("click", event => {
      const trigger = event.target.closest("[data-repeat-field]");
      if (trigger) openDrawer(trigger);
      else if (event.target.closest("[data-clear-work-time]")) reset(null, !mode.disabled);
      else if (event.target.closest("#task-schedule-options > summary") && !motion.isExpanded(work)) closeDrawer();
    });
    form.addEventListener("duck-wheel-open", event => {
      if (current?.trigger !== event.detail) closeDrawer();
    });
    form.addEventListener("submit", () => closeDrawer(), true);
    form.addEventListener("reset", () => closeDrawer());
    form.addEventListener("keydown", event => {
      if (!current || event.key !== "Escape") return;
      event.preventDefault();
      closeDrawer({ restoreFocus: true });
    });
    work.addEventListener("toggle", () => { if (!work.open) closeDrawer(); });
    modal.addEventListener("cancel", event => {
      if (!current) return;
      event.preventDefault();
      closeDrawer({ restoreFocus: true });
    }, true);
    modal.addEventListener("close", () => { if (!modal.open) closeDrawer(); });
    return { reset, read };
  }

  window.DuckWorkRepeatEditor = Object.freeze({ create });
})();
