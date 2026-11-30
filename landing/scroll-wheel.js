/* Shared scroll-snap columns for inline pickers. */
(() => {
  "use strict";

  function make(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  }

  function currentIndex(column) {
    const height = column.options[0].offsetHeight;
    return height ? Math.max(0, Math.min(column.options.length - 1, Math.round(column.element.scrollTop / height))) : column.index;
  }

  function selectedIndex(column) {
    return currentIndex(column) % column.count;
  }

  function paint(column) {
    const index = currentIndex(column);
    column.options[column.index]?.classList.remove("selected");
    column.options[index].classList.add("selected");
    column.index = index;
    column.element.setAttribute("aria-valuenow", String(index % column.count + column.minimum));
    column.element.setAttribute("aria-valuetext", column.options[index].textContent);
  }

  function selectIndex(column, index) {
    const next = Math.max(0, Math.min(column.options.length - 1, index));
    column.element.scrollTo({ top: next * column.options[0].offsetHeight, behavior: "instant" });
    paint(column);
  }

  function createColumn({ label, values, part, cyclic = false, minimum = 0 }) {
    const element = make("div", "work-wheel-column");
    const options = (cyclic ? [...values, ...values, ...values] : values)
      .map(value => make("div", "work-wheel-option", value));
    const count = values.length;
    const center = cyclic ? count : 0;
    const column = { element, options, minimum, count, center, index: 0 };
    element.tabIndex = 0;
    element.dataset.wheelPart = part;
    element.setAttribute("role", "spinbutton");
    element.setAttribute("aria-label", label);
    element.setAttribute("aria-valuemin", String(minimum));
    element.setAttribute("aria-valuemax", String(values.length - 1 + minimum));
    for (const option of options) option.setAttribute("aria-hidden", "true");
    element.append(...options);
    element.addEventListener("scroll", () => paint(column), { passive: true });
    if (cyclic) element.addEventListener("scrollend", () => {
      if (column.index < center || column.index >= center + count) {
        selectIndex(column, center + column.index % count);
      }
    });
    element.addEventListener("click", event => {
      const index = options.indexOf(event.target);
      if (index !== -1) selectIndex(column, index);
    });
    element.addEventListener("keydown", event => {
      const index = currentIndex(column);
      const steps = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
      if (Object.hasOwn(steps, event.key)) {
        const next = index + steps[event.key];
        selectIndex(column, cyclic ? center + (next + count) % count : next);
      } else if (event.key === "Home") selectIndex(column, center);
      else if (event.key === "End") selectIndex(column, center + count - 1);
      else return;
      event.preventDefault();
    });
    return column;
  }

  window.DuckScrollWheel = Object.freeze({ make, createColumn, selectIndex, selectedIndex });
})();
