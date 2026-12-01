/* Inline choices for alert times relative to the start of scheduled work. */
(() => {
  "use strict";

  const MAX_MINUTES = window.DuckWorkAlerts.MAX_MINUTES_BEFORE;
  const presets = [
    [0, "At work start"], [5, "5 minutes before"], [10, "10 minutes before"],
    [15, "15 minutes before"], [30, "30 minutes before"], [60, "1 hour before"],
    [120, "2 hours before"], [1440, "1 day before"],
  ];
  const units = [
    [1, "Minutes"], [60, "Hours"], [1440, "Days"], [10080, "Weeks"],
  ];
  let nextId = 0;

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value) element.textContent = value;
    return element;
  }

  function button(className, label) {
    const element = node("button", className, label);
    element.type = "button";
    return element;
  }

  function validOffset(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= MAX_MINUTES;
  }

  function create({ value, onApply, onClose }) {
    const motion = window.DuckExpansionMotion;
    const initial = validOffset(value) ? value : null;
    const customSelected = initial !== null && !presets.some(([offset]) => offset === initial);
    const id = `alert-offset-picker-${++nextId}`;
    const element = node("div", "alert-offset-picker");
    element.setAttribute("role", "group");
    element.setAttribute("aria-label", "Alert timing");
    const list = node("div", "alert-offset-presets");
    const custom = node("div", "alert-offset-custom");
    const customTrigger = button("alert-offset-option", "Custom…");
    custom.id = `${id}-custom`;
    customTrigger.setAttribute("aria-controls", custom.id);
    customTrigger.setAttribute("aria-pressed", String(customSelected));
    customTrigger.setAttribute("aria-expanded", String(customSelected));
    list.hidden = customSelected;
    custom.hidden = !customSelected;
    let selectedButton = null;

    for (const [offset, name] of presets) {
      const choice = button("alert-offset-option", name);
      choice.setAttribute("aria-pressed", String(offset === initial));
      if (offset === initial) selectedButton = choice;
      choice.addEventListener("click", () => onApply(offset));
      list.append(choice);
    }

    const cancel = button("text-link alert-offset-action", "Cancel");
    cancel.addEventListener("click", () => onClose());
    const listActions = node("div", "alert-offset-actions");
    listActions.append(cancel);
    list.append(customTrigger, listActions);

    const title = node("p", "alert-offset-title", "Custom timing");
    const amountLabel = node("label", "alert-offset-amount", "Amount");
    const amount = node("input");
    amount.type = "number";
    amount.min = "0";
    amount.step = "1";
    amount.inputMode = "numeric";
    const unitGroup = node("fieldset", "alert-offset-units");
    unitGroup.append(node("legend", "", "Before work starts"));
    const chosenUnit = [...units].reverse().find(([multiplier]) => initial > 0 && initial % multiplier === 0)?.[0] ?? 1;
    const error = node("p", "alert-offset-error");
    error.id = `${id}-error`;
    error.setAttribute("role", "alert");
    error.hidden = true;
    amount.setAttribute("aria-describedby", error.id);
    amountLabel.append(amount);

    for (const [multiplier, label] of units) {
      const option = node("label", "alert-offset-unit", label);
      const radio = node("input");
      radio.type = "radio";
      radio.name = `${id}-unit`;
      radio.value = String(multiplier);
      radio.checked = multiplier === chosenUnit;
      option.prepend(radio);
      unitGroup.append(option);
    }
    amount.value = initial === null ? "" : String(initial / chosenUnit);
    amount.max = String(MAX_MINUTES / chosenUnit);

    const actions = node("div", "alert-offset-actions");
    const back = button("text-link alert-offset-action", "Back");
    const done = button("text-link alert-offset-action alert-offset-done", "Done");
    actions.append(back, done);
    custom.append(title, amountLabel, unitGroup, error, actions);
    element.append(list, custom);

    function clearError() {
      amount.removeAttribute("aria-invalid");
      error.hidden = true;
      error.textContent = "";
    }

    function applyCustom() {
      const unit = unitGroup.querySelector("input:checked");
      const total = amount.valueAsNumber * Number(unit.value);
      if (!Number.isSafeInteger(amount.valueAsNumber) || !validOffset(total)) {
        amount.setAttribute("aria-invalid", "true");
        error.textContent = `Enter a whole number from 0 to ${amount.max} ${unit.labels[0].textContent.toLowerCase()}.`;
        error.hidden = false;
        amount.focus({ preventScroll: true });
        error.scrollIntoView({ block: "nearest", inline: "nearest" });
        return;
      }
      onApply(total);
    }

    function showCustom(open) {
      if (open) {
        motion.setExpanded(list, false);
        // The preset list collapses above the custom form during this swap.
        motion.setExpanded(custom, true, { trigger: customTrigger, reveal: amountLabel, revealFrom: element });
        amount.focus({ preventScroll: true });
      } else {
        motion.setExpanded(custom, false, { trigger: customTrigger });
        motion.setExpanded(list, true, { reveal: customTrigger });
        customTrigger.focus({ preventScroll: true });
      }
    }

    customTrigger.addEventListener("click", () => showCustom(true));
    back.addEventListener("click", () => showCustom(false));
    done.addEventListener("click", applyCustom);
    unitGroup.addEventListener("change", event => {
      amount.max = String(MAX_MINUTES / Number(event.target.value));
      clearError();
    });
    amount.addEventListener("input", clearError);
    amount.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      applyCustom();
    });
    element.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    });

    const focusTarget = customSelected ? amount : selectedButton || list.firstElementChild;
    return { element, revealTarget: customSelected ? amountLabel : focusTarget, focus() { focusTarget.focus({ preventScroll: true }); } };
  }

  window.DuckAlertOffsetPicker = Object.freeze({ create });
})();
