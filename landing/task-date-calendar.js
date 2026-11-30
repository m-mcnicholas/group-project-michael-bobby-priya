/* Calendar grid for the task editor's inline date picker. */
(() => {
  "use strict";

  let nextId = 0;

  function utcDate(year, month, day) {
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    return date;
  }

  function dateKey(date) {
    const year = date.getUTCFullYear();
    if (year < 1 || year > 9999) return "";
    const parts = [year, date.getUTCMonth() + 1, date.getUTCDate()];
    return parts.map((part, index) => String(part).padStart(index ? 2 : 4, "0")).join("-");
  }

  function readDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    const date = utcDate(year, month - 1, day);
    return dateKey(date) === value ? date : null;
  }

  function addDays(date, days) {
    return utcDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days);
  }

  function addMonths(date, months, day = date.getUTCDate()) {
    const start = utcDate(date.getUTCFullYear(), date.getUTCMonth() + months, 1);
    const year = start.getUTCFullYear(), month = start.getUTCMonth();
    return utcDate(year, month, Math.min(day, utcDate(year, month + 1, 0).getUTCDate()));
  }

  function firstDayOfWeek(locale) {
    if (typeof Intl.Locale === "function") {
      const regional = new Intl.Locale(locale);
      const firstDay = (regional.getWeekInfo?.() || regional.weekInfo)?.firstDay;
      if (Number.isInteger(firstDay) && firstDay >= 1 && firstDay <= 7) return firstDay % 7;
    }
    return 0;
  }

  function make(tag, className, content) {
    const element = document.createElement(tag);
    element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function create({ value, today, min, max, onSelect } = {}) {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale;
    const format = options => new Intl.DateTimeFormat(locale, { calendar: "gregory", timeZone: "UTC", ...options });
    const monthName = format({ month: "long", year: "numeric" });
    const fullDate = format({ dateStyle: "full" });
    const weekdayName = format({ weekday: "short" });
    const fullWeekday = format({ weekday: "long" });
    const dayNumber = new Intl.NumberFormat(locale);
    const weekStart = firstDayOfWeek(locale);
    const now = new Date();
    const todayDate = readDate(today) || utcDate(now.getFullYear(), now.getMonth(), now.getDate());
    const selected = readDate(value);
    const minimum = readDate(min) || utcDate(1, 0, 1);
    const maximum = readDate(max) || utcDate(9999, 11, 31);
    const contains = date => date >= minimum && date <= maximum;
    const intersects = month =>
      utcDate(month.getUTCFullYear(), month.getUTCMonth() + 1, 0) >= minimum && month <= maximum;
    const startOfMonth = date => utcDate(date.getUTCFullYear(), date.getUTCMonth(), 1);
    const clamp = date => minimum <= maximum ? (date < minimum ? minimum : date > maximum ? maximum : date) : date;
    const offsetFromWeekStart = date => (date.getUTCDay() - weekStart + 7) % 7;
    const todayKey = dateKey(todayDate);
    const selectedKey = selected && dateKey(selected);
    let active = clamp(selected || todayDate);
    let month = startOfMonth(active);

    const element = make("div", "task-date-calendar");
    const bar = make("div", "task-date-month-bar");
    const title = make("div", "task-date-month");
    const grid = make("div", "task-date-grid");
    const weekdayRow = make("div", "task-date-week");
    const rows = Array.from({ length: 6 }, () => make("div", "task-date-week"));
    title.id = `task-date-month-${++nextId}`;
    title.setAttribute("aria-live", "polite");
    title.setAttribute("aria-atomic", "true");
    grid.setAttribute("role", "grid");
    grid.setAttribute("aria-labelledby", title.id);
    weekdayRow.setAttribute("role", "row");
    for (const row of rows) row.setAttribute("role", "row");
    for (let column = 0; column < 7; column += 1) {
      const date = utcDate(2024, 0, 7 + weekStart + column);
      const header = make("span", "task-date-weekday", weekdayName.format(date));
      header.setAttribute("role", "columnheader");
      header.setAttribute("aria-label", fullWeekday.format(date));
      weekdayRow.append(header);
    }
    grid.append(weekdayRow, ...rows);

    function step(direction, label, symbol) {
      const button = make("button", "task-date-step", symbol);
      button.type = "button";
      button.dataset.direction = direction < 0 ? "previous" : "next";
      button.setAttribute("aria-label", label);
      button.addEventListener("click", () => {
        const nextDate = addMonths(month, direction, active.getUTCDate());
        if (!intersects(startOfMonth(nextDate))) return;
        active = clamp(nextDate);
        month = startOfMonth(active);
        paint();
        if (button.disabled) focus();
      });
      return button;
    }

    const previous = step(-1, "Previous month", "‹");
    const next = step(1, "Next month", "›");
    bar.append(previous, title, next);
    element.append(bar, grid);

    function dayCell(date) {
      const key = dateKey(date);
      const cell = make("div", "task-date-cell");
      cell.setAttribute("role", "gridcell");
      if (!key) return cell;
      const button = make("button", "task-date-day", dayNumber.format(date.getUTCDate()));
      button.type = "button";
      button.dataset.taskDate = key;
      button.setAttribute("aria-label", fullDate.format(date));
      cell.setAttribute("aria-selected", String(key === selectedKey));
      button.classList.toggle("is-outside", date.getUTCMonth() !== month.getUTCMonth());
      button.classList.toggle("is-selected", key === selectedKey);
      button.classList.toggle("is-today", key === todayKey);
      if (key === todayKey) button.setAttribute("aria-current", "date");
      button.disabled = !contains(date);
      button.tabIndex = !button.disabled && key === dateKey(active) ? 0 : -1;
      cell.append(button);
      return cell;
    }

    function paint() {
      const label = monthName.format(month);
      if (title.textContent !== label) title.textContent = label;
      previous.disabled = !intersects(addMonths(month, -1));
      next.disabled = !intersects(addMonths(month, 1));
      grid.tabIndex = contains(active) ? -1 : 0;
      const start = addDays(month, -offsetFromWeekStart(month));
      for (const [index, row] of rows.entries()) {
        row.replaceChildren(...Array.from({ length: 7 }, (_, column) => dayCell(addDays(start, index * 7 + column))));
      }
    }

    function focus() {
      const activeDay = grid.querySelector(".task-date-day[tabindex='0']");
      (activeDay || grid).focus({ preventScroll: true });
    }

    grid.addEventListener("focusin", event => {
      const target = event.target.closest(".task-date-day");
      if (!target || target.disabled) return;
      const wasActive = grid.querySelector(".task-date-day[tabindex='0']");
      if (wasActive) wasActive.tabIndex = -1;
      active = readDate(target.dataset.taskDate);
      target.tabIndex = 0;
    });

    grid.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target.closest(".task-date-day");
      if (!target || target.disabled) return;
      const date = readDate(target.dataset.taskDate);
      const daySteps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      const weekOffset = offsetFromWeekStart(date);
      const pageStep = event.shiftKey ? 12 : 1;
      let destination;
      if (Object.hasOwn(daySteps, event.key)) destination = addDays(date, daySteps[event.key]);
      else if (event.key === "Home") destination = addDays(date, -weekOffset);
      else if (event.key === "End") destination = addDays(date, 6 - weekOffset);
      else if (event.key === "PageUp") destination = addMonths(date, -pageStep);
      else if (event.key === "PageDown") destination = addMonths(date, pageStep);
      else return;
      event.preventDefault();
      active = clamp(destination);
      if (+startOfMonth(active) !== +month) {
        month = startOfMonth(active);
        paint();
        focus();
      } else {
        grid.querySelector(`[data-task-date="${dateKey(active)}"]`)?.focus({ preventScroll: true });
      }
    });

    grid.addEventListener("click", event => {
      const target = event.target.closest(".task-date-day");
      if (target && !target.disabled) onSelect?.(target.dataset.taskDate);
    });

    paint();
    return { element, focus };
  }

  window.DuckTaskDateCalendar = Object.freeze({ create });
})();
