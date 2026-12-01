(function completionDemoFactory(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DuckCompletionDemo = api;
})(typeof window !== "undefined" ? window : globalThis, function buildCompletionDemo() {
  "use strict";
  function configure({ location, storage, cloud = {} }) {
    const tag = new URLSearchParams(location.search).get("demo") || "";
    const mode = /^(completion|features)-\d{8}(?:-\d+)?$/.exec(tag)?.[1];
    const enabled = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)
      && Boolean(mode) && !cloud.apiUrl && !cloud.native;
    if (!enabled) return { enabled: false, storage };
    const prefix = `duckplan-preview:${tag}:`;
    return { enabled: true, mode, tag, storage: {
      getItem: key => storage.getItem(prefix + key),
      setItem: (key, value) => storage.setItem(prefix + key, value),
      removeItem: key => storage.removeItem(prefix + key)
    } };
  }
  async function seedFeatures({ demo, store, model, alerts }, date, classes) {
    const seedKey = "feature-samples-initialized";
    if (demo.storage.getItem(seedKey)) return 0;
    const tomorrow = model.addDays(date, 1);
    const yesterday = model.addDays(date, -1);
    const work = (day, time) => ({ scheduledStart: `${day}T${time}`, durationMinutes: 60 });
    const workAlerts = alerts.defaults();
    workAlerts.alarm.enabled = false;
    workAlerts.notification.enabled = false;
    const alertExamples = {
      ...workAlerts,
      extras: {
        alarm: ["09:00", "10:00"].map((time, i) => ({ id: `sample-alarm-${i}`, at: `${yesterday}T${time}`, sound: "system", snoozeMinutes: 5 })),
        notification: ["08:45", "09:45"].map((time, i) => ({ id: `sample-notification-${i}`, at: `${yesterday}T${time}` })),
      },
    };
    const examples = [
      { id: "linked", title: "Calculus practice set", classId: "calculus", ...work(date, "14:00"),
        dueDate: date, dueTime: "16:00", priority: "High",
        notes: "Select the work block, then use Show due date or Details to follow the same assignment." },
      { id: "deadline-only", title: "Reading response", classId: "english", dueDate: date,
        notes: "This has a date-only deadline. Open its details and choose Add work time to schedule the same task." },
      { id: "work-only", title: "Sketch the app wireframe", classId: "computer-science", ...work(date, "15:00"),
        notes: "This work session has no deadline. Open its details and choose Add due date." },
      { id: "repeating", title: "Vocabulary review", classId: "english", ...work(date, "00:00"), workAllDay: true,
        dueDate: tomorrow, workRepeat: { frequency: "weekly", interval: 2, weekdays: [model.fromDateKey(date).getDay()], count: 3 },
        notes: "Edit Work time to check All day and the Repeat, Frequency, and Ends lists." },
      { id: "multi-alert", title: "Physics lab setup", classId: "physics", ...work(tomorrow, "10:00"), dueDate: tomorrow, dueTime: "13:30",
        workAlerts: alertExamples, notes: "Open Alerts in the editor to see two example alarms and two notifications. The examples use past times." },
      { id: "overdue", title: "Motion quiz corrections", classId: "physics", dueDate: yesterday, priority: "High",
        notes: "This overdue example is safe to complete or undo in the review planner." },
    ];
    let added = 0;
    const classIds = new Set(classes.map(item => item.id));
    const existing = new Set(store.listItems().map(task => task.id));
    for (const example of examples) {
      const id = `${demo.tag}-${example.id}`;
      if (existing.has(id)) continue;
      await store.upsertItem({
        dueDate: "", dueTime: "", scheduledStart: null, durationMinutes: 60, priority: "Medium", completed: false,
        reminderChoice: "off", workAlerts, schemaVersion: 2, ...example, id,
        classId: classIds.has(example.classId) ? example.classId : null,
      });
      added += 1;
    }
    demo.storage.setItem(seedKey, "1");
    return added;
  }

  async function seed({ demo, store, model, alerts }) {
    if (!demo?.enabled || store.mode !== "local" || store.user) return 0;
    const date = model.todayKey(), classes = store.listClasses();
    if (demo.mode === "features") return seedFeatures({ demo, store, model, alerts }, date, classes);
    const specs = [
      ["Finish a short warm-up", "Physics", model.addDays(date, -1), null],
      ["Calculus practice", "Calculus", date, "09:00"],
      ["Review physics notes", "Physics", date, "10:00"],
      ["Sketch an app wireframe", "Computer Science", date, "11:00"],
      ["Practice vocabulary", "English", date, "14:00"],
      ["Send the reading response", "English", date, null],
      ["Plan tomorrow's reading", "Personal", "", null],
      ["Choose a project topic", "Personal", "", null]
    ];
    let added = 0;
    for (const [index, [title, className, dueDate, time]] of specs.entries()) {
      if (store.mode !== "local" || store.user) break;
      const id = `${demo.tag}-${index}`;
      if (store.listItems().some(task => task.id === id)) continue;
      const workAlerts = alerts.defaults();
      workAlerts.alarm.enabled = false; workAlerts.notification.enabled = false;
      await store.upsertItem({ id, title: `Sample: ${title}`, classId: classes.find(item => item.name === className)?.id || null,
        dueDate, dueTime: dueDate ? "23:59" : "", scheduledStart: time ? `${date}T${time}` : null,
        durationMinutes: index % 2 ? 45 : 30, priority: index === 0 ? "High" : "Medium", completed: false,
        reminderChoice: "off", workAlerts, schemaVersion: 2 });
      added += 1;
    }
    return added;
  }
  return Object.freeze({ configure, seed });
});
