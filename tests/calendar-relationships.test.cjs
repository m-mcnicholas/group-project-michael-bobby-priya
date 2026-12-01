const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const Model = require("../landing/planner-model.js");
const Relationships = require("../landing/calendar-relationships.js");
const Presentation = require("../landing/calendar-date-presentation.js");

const rectangle = (left, top, right, bottom) => ({ left, top, right, bottom });
const sides = route => [route.start.side, route.end.side];

test("connectors select the facing sides in all four directions", () => {
  const work = rectangle(120, 120, 200, 170);
  for (const [due, expected] of [
    [rectangle(285, 120, 365, 170), ["right", "left"]],
    [rectangle(5, 120, 85, 170), ["left", "right"]],
    [rectangle(120, 230, 200, 280), ["bottom", "top"]],
    [rectangle(120, 15, 200, 65), ["top", "bottom"]],
  ]) assert.deepEqual(sides(Relationships.connectorRoute(work, due)), expected);
});

test("a tall work block can connect from its bottom to a nearby deadline's left side", () => {
  const work = rectangle(68, 77, 331, 510), due = rectangle(381, 498, 606, 586);
  const route = Relationships.connectorRoute(work, due, { width: 714, height: 734 });
  assert.deepEqual(sides(route), ["bottom", "left"]);
  assert.equal(route.start.y, work.bottom);
  assert.equal(route.end.x, due.left);
  assert.ok(route.controlA.y > route.start.y && route.controlB.x < route.end.x);
});

test("a partially scrolled card attaches only to an edge that is still visible", () => {
  const work = rectangle(120, 120, 200, 170);
  const due = { ...rectangle(120, 230, 200, 260), visibleSides: { top: false, right: true, bottom: false, left: false } };
  const route = Relationships.connectorRoute(work, due);
  assert.equal(route.end.side, "right");
  assert.equal(route.end.x, due.right);
});

test("relationship navigation offers the smallest calendar first, preserving phone Week", () => {
  assert.deepEqual(Relationships.candidates(Model, "2030-05-01", "2030-05-01").map(item => item.view), ["day", "week", "month", "overview"]);
  assert.equal(Relationships.candidates(Model, "2030-05-01", "2030-05-03")[0].view, "week");
  assert.equal(Relationships.candidates(Model, "2030-05-01", "2030-05-03", { phone: true })[0].view, "month");
  assert.deepEqual(Relationships.candidates(Model, "2030-05-01", "2031-10-09"), [{ view: "overview", date: "2030-05-01" }]);
  for (const date of ["2030-02-30", "2030-13-01", "", null, "<img>"]) assert.deepEqual(Relationships.candidates(Model, date, "2030-05-01"), []);
});
test("a boundary-spanning pair fits in the first month that actually contains both", () => {
  for (const [work, due] of [["2030-05-01", "2030-06-02"], ["2030-02-01", "2030-03-09"], ["2030-12-30", "2031-01-05"]]) {
    const month = Relationships.candidates(Model, work, due).find(item => item.view === "month");
    assert.ok(month);
    assert.ok(Model.datesForView("month", month.date).includes(work));
    assert.ok(Model.datesForView("month", month.date).includes(due));
  }
});
test("crowded month cells reveal both selected occurrences without duplicating the saved task", () => {
  const tasks = Array.from({ length: 8 }, (_, i) => ({ id: `task-${i}`, title: `Task ${i}`, scheduledStart: "2030-05-01T09:00", dueDate: "2030-05-01", dueTime: "10:00", completed: false }));
  const before = JSON.stringify(tasks);
  const html = Presentation.create({ selectedTaskId: () => "task-7" }).month(tasks, ["2030-05-01"], "2030-05-01");
  const cells = html.slice(0, html.indexOf("month-selected-agenda"));
  assert.equal((cells.match(/data-select-task="task-7"/g) || []).length, 2);
  assert.equal(JSON.stringify(tasks), before);
});
test("group metadata identifies only its actual members; date-only due stays in the header", () => {
  const tasks = [{ id: "date-only", dueDate: "2030-05-01" }, { id: "a", dueDate: "2030-05-01", dueTime: "10:00" }, { id: "b", dueDate: "2030-05-01", dueTime: "10:00" }];
  const dates = Presentation.create();
  assert.match(dates.daySummary(tasks, "2030-05-01").markup, /data-relationship-members="\[&quot;date-only&quot;\]"/);
  const group = dates.timedDeadlineGroups(tasks, "2030-05-01")[0];
  assert.match(dates.timedDeadlineMarker(group), /data-relationship-members="\[&quot;a&quot;,&quot;b&quot;\]"/);
});

const navigation = fs.readFileSync("landing/app.js", "utf8").match(/^function showTaskRelationship\(.*\) \{[\s\S]*?^\}/m)[0];
function fixture({ deferredClose = false, fits = true } = {}) {
  const frames = [], closings = [], renders = [], focuses = [];
  const task = { id: "alpha", title: "Prototype", scheduledStart: "2030-05-01T09:00", dueDate: "2030-05-03", dueTime: "10:00", durationMinutes: 60, completed: false };
  const context = vm.createContext({ Model, tasks: [task], selectedDate: "2030-05-01", selectedTaskId: null, plannerOwnerVersion: 1, relationshipNavigation: 0, relationshipOverview: null,
    document: { body: { dataset: { view: "calendar" } } },
    window: { DuckCalendarRelationships: Relationships, matchMedia: () => ({ matches: true }) },
    phonePlannerQuery: { matches: false }, calendarTaskPreview: { isOpen: deferredClose, close: options => closings.push(options.afterClose) },
    calendarRelationships: { hidePopout() {}, setOccurrenceDate() {}, reveal: () => fits, focus: kind => focuses.push(kind) },
    renderDailyPlan() {}, renderCalendar: () => renders.push(context.calendarView), setupButtonMaterial() {}, requestAnimationFrame: callback => frames.push(callback),
    calendarScrollElement: () => ({}), formatLongDate: value => value,
    els: { calendarStatus: {} },
  });
  vm.runInContext(navigation, context);
  return { context, task, frames, closings, renders, focuses, run: () => context.showTaskRelationship("alpha") };
}
test("navigation is read-only and keeps task identity while selecting the first fitting view", () => {
  const f = fixture(), before = JSON.stringify(f.task); f.run();
  assert.deepEqual(f.renders, ["week"]); f.frames.shift()();
  assert.equal(f.context.selectedTaskId, "alpha"); assert.deepEqual(f.focuses, ["deadline"]); assert.equal(JSON.stringify(f.task), before);
  const narrow = fixture({ fits: false }); narrow.run(); while (narrow.frames.length) narrow.frames.shift()();
  assert.deepEqual(narrow.renders, ["week", "month", "overview"]);
});
test("delayed navigation cannot cross owner, deletion, completion, date edits or another navigation", () => {
  for (const mutate of [f => f.context.plannerOwnerVersion++, f => f.context.tasks = [], f => f.task.completed = true, f => f.task.dueDate = "2030-05-04", f => f.context.relationshipNavigation++]) {
    const f = fixture({ deferredClose: true }); f.run(); mutate(f); f.closings.shift()();
    assert.deepEqual(f.renders, []);
  }
  const f = fixture({ fits: false }); f.run(); f.task.dueTime = "23:59"; f.frames.shift()();
  assert.deepEqual(f.renders, ["week"]); assert.deepEqual(f.focuses, []);
});
