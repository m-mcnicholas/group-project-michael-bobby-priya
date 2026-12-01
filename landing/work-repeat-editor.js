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
    const dialog = form.querySelector("#work-repeat-dialog");
    const timingPanel = form.querySelector("#task-timing-panel");
    const surface = dialog.querySelector("[data-popup-surface]");
    const heading = dialog.querySelector("h2");
    const launcher = form.querySelector('[data-repeat-field="workRepeatPreset"]');
    const presets = dialog.querySelector("#workRepeatPreset-drawer");
    const dismiss = dialog.querySelector("[data-repeat-dismiss]");
    const back = dialog.querySelector("[data-repeat-back]");
    const done = dialog.querySelector("[data-repeat-done]");
    const errorMessage = dialog.querySelector("#work-repeat-error");
    const motion = window.DuckExpansionMotion;
    const popup = window.DuckPopupMotion;
    const weekdays = [1, 2, 3, 4, 5];
    const drawers = new Map();
    let current = null, session = null, invalidControl = null, viewResize = null;

    function choose(select, option) {
      if (select.disabled || select.value === option.value) return;
      select.value = option.value;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function optionButton(option, apply) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "work-repeat-option";
      button.textContent = option.label;
      button.addEventListener("click", apply);
      return button;
    }
    const choices = [...mode.options].map(option => optionButton(option, () => {
      if (option.value === "custom") showCustom(true);
      else {
        choose(mode, option);
        closePopup({ apply: true });
      }
    }));
    presets.append(...choices);

    for (const select of [frequency, end]) {
      const trigger = form.querySelector(`[data-repeat-field="${select.name}"]`);
      if (!trigger) continue;
      const panel = document.getElementById(trigger.getAttribute("aria-controls"));
      const value = trigger.querySelector("[data-repeat-value]");
      if (!panel || !value) {
        select.hidden = false;
        trigger.hidden = true;
        continue;
      }
      const options = [...select.options].map(option => optionButton(option, () => {
        closeDrawer({ restoreFocus: true });
        choose(select, option);
      }));
      panel.replaceChildren(...options);
      drawers.set(trigger, { trigger, select, panel, value, options });
    }
    for (const { panel, options } of [{ panel: presets, options: choices }, ...drawers.values()]) {
      panel.addEventListener("keydown", event => {
        const index = options.indexOf(event.target);
        if (index < 0) return;
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key];
        if (!Number.isInteger(next)) return;
        event.preventDefault();
        options[Math.max(0, Math.min(options.length - 1, next))].focus();
      });
    }

    function setView(customView) {
      session.custom = customView;
      presets.hidden = customView;
      custom.hidden = !customView;
      presets.inert = custom.inert = false;
      back.hidden = done.hidden = !customView;
      dismiss.hidden = customView;
      heading.textContent = customView ? "Custom repeat" : "Repeat";
      surface.scrollTop = 0;
      render();
    }
    const customFields = [frequency, end, fields.workRepeatInterval, fields.workRepeatUntil, fields.workRepeatCount];
    function snapshotDraft() {
      const values = customFields.map(field => field.value);
      const checked = optionDays.map(day => day.checked);
      return () => {
        customFields.forEach((field, index) => { field.value = values[index]; });
        optionDays.forEach((day, index) => { day.checked = checked[index]; });
      };
    }
    function positionPopup() {
      if (!session || session.closing) return;
      const anchor = launcher.getBoundingClientRect();
      const viewport = window.visualViewport;
      const margin = 10, gap = 8;
      const left = (viewport?.offsetLeft ?? 0) + margin;
      const top = (viewport?.offsetTop ?? 0) + margin;
      const right = left + (viewport?.width ?? window.innerWidth) - margin * 2;
      const bottom = top + (viewport?.height ?? window.innerHeight) - margin * 2;
      const below = Math.max(top, anchor.bottom + gap);
      const above = Math.min(bottom, anchor.top - gap);
      const spaceBelow = bottom - below, spaceAbove = above - top;
      const placeBelow = spaceBelow >= 188 || spaceBelow >= spaceAbove;
      const width = Math.min(340, right - left);
      dialog.dataset.repeatPlacement = placeBelow ? "below" : "above";
      dialog.style.setProperty("--repeat-popup-left", `${Math.max(left, Math.min(right, anchor.right) - width)}px`);
      dialog.style.setProperty("--repeat-popup-width", `${width}px`);
      dialog.style.setProperty("--repeat-popup-top", placeBelow ? `${below}px` : "auto");
      dialog.style.setProperty("--repeat-popup-bottom", placeBelow ? "auto" : `${window.innerHeight - above}px`);
      dialog.style.setProperty("--repeat-popup-height", `${Math.max(0, placeBelow ? spaceBelow : spaceAbove)}px`);
    }
    function openPopup({ customView = false, error = null } = {}) {
      if (session || mode.disabled || !launcher.getClientRects().length) return false;
      form.dispatchEvent(new CustomEvent("duck-wheel-open", { detail: launcher }));
      const parent = launcher.closest("dialog");
      const state = { anchor: popup.capture(launcher), restore: snapshotDraft(), parent, custom: false, closing: false, positioning: new AbortController() };
      session = state;
      if (parent === timingPanel) parent.append(dialog);
      setView(customView);
      launcher.setAttribute("aria-expanded", "true");
      positionPopup();
      dialog.showModal();
      positionPopup();
      const options = { signal: state.positioning.signal };
      window.addEventListener("resize", positionPopup, options);
      window.visualViewport?.addEventListener("resize", positionPopup, options);
      window.visualViewport?.addEventListener("scroll", positionPopup, options);
      popup.open(dialog, state.anchor, () => {
        if (session !== state || state.closing) return;
        if (error) showError(error);
        else focus(customView ? heading : choices[mode.selectedIndex]);
      });
      return true;
    }
    function focus(element) {
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function clearError() {
      invalidControl?.removeAttribute("aria-invalid");
      invalidControl?.removeAttribute("aria-errormessage");
      invalidControl = null;
      errorMessage.textContent = "";
      errorMessage.hidden = true;
    }
    function showError(error) {
      clearError();
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
      invalidControl = window.DuckTaskDatePicker?.triggerFor(error.control?.name) || error.control;
      invalidControl?.setAttribute("aria-invalid", "true");
      invalidControl?.setAttribute("aria-errormessage", errorMessage.id);
      focus(invalidControl || heading);
    }
    function showCustom(open) {
      if (!session || session.closing) return;
      form.dispatchEvent(new CustomEvent("duck-wheel-open"));
      clearError();
      if (!open) session.restore();
      const height = surface.getBoundingClientRect().height;
      viewResize?.cancel();
      motion.swapPanels(open ? presets : custom, open ? custom : presets, () => setView(open));
      const nextHeight = surface.getBoundingClientRect().height;
      if (Math.abs(nextHeight - height) > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        viewResize = surface.animate([{ height: `${height}px` }, { height: `${nextHeight}px` }], {
          duration: window.DuckMotion.duration.control, easing: window.DuckMotion.easing,
        });
      }
      focus(open ? heading : choices.at(-1));
    }
    function finishPopup(state, apply, restoreFocus) {
      if (session !== state) return;
      session = null;
      state.positioning.abort();
      if (!apply) state.restore();
      if (dialog.open) dialog.close();
      if (dialog.parentElement !== form) form.append(dialog);
      surface.inert = false;
      motion.settleWithin(dialog);
      clearError();
      render();
      launcher.setAttribute("aria-expanded", "false");
      if (restoreFocus && modal.open && launcher.getClientRects().length) focus(launcher);
    }
    function closePopup({ apply = false, immediate = false } = {}) {
      const state = session;
      if (!state || (state.closing && !immediate)) return;
      state.closing = true;
      form.dispatchEvent(new CustomEvent("duck-wheel-open"));
      viewResize?.cancel();
      viewResize = null;
      if (immediate) {
        popup.cancel(dialog);
        finishPopup(state, apply, false);
        return;
      }
      popup.close(dialog, state.anchor, () => finishPopup(state, apply, true));
      if (dialog.open) surface.inert = true;
    }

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
      const focused = options[select.selectedIndex] || options[0];
      motion.setExpanded(panel, true, { trigger, reveal: focused });
      focused.focus({ preventScroll: true });
    }

    function display(section, visible, animate) {
      if (animate) motion.setExpanded(section, visible, { reveal: true });
      else section.hidden = !visible;
      for (const input of section.querySelectorAll("input,select")) input.disabled = !visible || mode.disabled;
    }

    function render(animate = false) {
      const isCustom = Boolean(session?.custom);
      const sections = [
        [days, frequency.value === "weekly"], [until, end.value === "until"], [count, end.value === "count"],
      ];
      for (const [section, visible] of sections) {
        display(section, isCustom && visible, animate && isCustom);
      }
      for (const field of [frequency, end, fields.workRepeatInterval]) field.disabled = !isCustom || mode.disabled;
      launcher.disabled = mode.disabled;
      launcher.querySelector("[data-repeat-value]").textContent = mode.selectedOptions[0]?.label || "";
      choices.forEach((button, index) => button.setAttribute("aria-pressed", String(index === mode.selectedIndex)));
      for (const { trigger, select, value, options } of drawers.values()) {
        trigger.disabled = select.disabled;
        value.textContent = select.selectedOptions[0]?.label || "";
        options.forEach((button, index) => button.setAttribute("aria-pressed", String(index === select.selectedIndex)));
      }
      if (current?.select.disabled) closeDrawer();
      fields.workRepeatUntil.min = date.value;
      window.DuckTaskDatePicker?.sync();
      help.hidden = !mode.value && !mode.disabled;
      help.textContent = mode.disabled ? "Repeat requires an updated server."
        : "Completing the task ends the series. Alerts follow the first session or the dates you set.";
    }

    function startWeekday() {
      return date.value ? new Date(`${date.value}T12:00:00Z`).getUTCDay() : 1;
    }

    function read(preset = mode.value, requireStart = true) {
      if (!preset || mode.disabled) return null;
      const rule = { frequency: preset, interval: 1 };
      if (preset === "weekdays") {
        rule.frequency = "weekly";
        rule.weekdays = weekdays;
      } else if (preset === "custom") {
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
      if (!date.value && requireStart) throw fieldError("Choose a valid first date for repeating work.", date);
      try {
        return window.DuckWorkRepeat.normalize(rule, date.value || undefined);
      } catch (error) {
        if (preset === "custom") {
          const interval = fields.workRepeatInterval, countField = fields.workRepeatCount;
          if (rule.interval < Number(interval.min) || rule.interval > Number(interval.max) || !Number.isInteger(rule.interval)) error.control = interval;
          else if (end.value === "count") error.control = countField;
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
      closePopup({ immediate: true });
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

    launcher.addEventListener("click", () => openPopup());
    dismiss.addEventListener("click", () => closePopup());
    back.addEventListener("click", () => showCustom(false));
    done.addEventListener("click", () => {
      try { read("custom", false); }
      catch (error) { showError(error); return; }
      choose(mode, [...mode.options].find(option => option.value === "custom"));
      closePopup({ apply: true });
    });
    dialog.addEventListener("click", event => { if (event.target === dialog) closePopup(); });
    dialog.addEventListener("cancel", event => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      closePopup();
    });
    dialog.addEventListener("close", () => { if (!dialog.open) closePopup({ immediate: true }); });
    mode.addEventListener("change", () => render());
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
    form.addEventListener("input", event => { if (custom.contains(event.target)) clearError(); });
    form.addEventListener("submit", event => {
      if (!dialog.open) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    form.addEventListener("reset", () => closePopup({ immediate: true }));
    form.addEventListener("keydown", event => {
      if (!current || event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeDrawer({ restoreFocus: true });
    });
    work.addEventListener("toggle", () => { if (!work.open) closeDrawer(); });
    modal.addEventListener("cancel", event => {
      if (!current || event.defaultPrevented) return;
      event.preventDefault();
      closeDrawer({ restoreFocus: true });
    }, true);
    modal.addEventListener("close", () => { if (!modal.open) closePopup({ immediate: true }); });
    timingPanel?.addEventListener("close", () => {
      if (session?.parent === timingPanel && !timingPanel.open) closePopup({ immediate: true });
    });
    return { reset, read, revealError: error => custom.contains(error.control) && openPopup({ customView: true, error }) };
  }

  window.DuckWorkRepeatEditor = Object.freeze({ create });
})();
