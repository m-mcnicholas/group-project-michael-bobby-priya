async (page) => {
  const browser = page.context().browser();
  const out = "/Users/bobbyzhang/Documents/ChatGPT/Duck Plan/DuckPlan-original-duck-preview/docs/repeat-wheel-20261129/";
  const cases = [
    { name: "small", width: 320, height: 568, touch: true },
    { name: "phone", width: 390, height: 844, touch: true },
    { name: "landscape", width: 844, height: 390, touch: true },
    { name: "tablet", width: 835, height: 1112, touch: true },
    { name: "desktop", width: 1280, height: 900, touch: false },
    { name: "dark", width: 390, height: 844, touch: true },
    { name: "account", width: 390, height: 844, touch: true },
  ];
  const results = [];
  const assert = (state, message) => { if (!state) throw new Error(message); };
  const names = {
    preset: "workRepeatPreset",
    frequency: "workRepeatFrequency",
    end: "workRepeatEnd",
  };

  for (const { name, width, height, touch } of cases) {
    const account = name === "account";
    const dark = name === "dark";
    const origin = account ? "http://127.0.0.1:18819" : "http://127.0.0.1:8798";
    const context = await browser.newContext({
      viewport: { width, height }, hasTouch: touch, isMobile: touch && width < 700,
      locale: "en-US", timezoneId: "America/Los_Angeles", serviceWorkers: "block",
      colorScheme: dark ? "dark" : "light", reducedMotion: dark ? "reduce" : "no-preference",
    });
    const p = await context.newPage();
    p.setDefaultTimeout(10000);
    const result = { name, viewport: [width, height], mode: account ? "isolated signed-in Worker and D1" : "guest",
      input: touch ? "emulated touch and keyboard" : "mouse and keyboard", checks: [] };
    const errors = [];
    p.on("pageerror", error => errors.push(error.message));
    const act = locator => touch ? locator.tap() : locator.click();
    const snap = state => p.screenshot({ path: out + name + "-" + state + ".png" });
    const form = p.locator("#task-form");
    const field = key => form.locator(`[name="${key}"]`);
    const dialog = p.locator("#task-modal");
    const work = form.locator("#task-schedule-options");
    const due = form.locator("#task-deadline-options");
    const startTime = p.getByRole("button", { name: "Start time", exact: true });
    const clock = p.locator("#start-time-wheel");
    const trigger = key => form.locator(`[data-repeat-field="${names[key]}"]`);
    const panel = key => form.locator(`#${names[key]}-wheel`);
    const column = key => panel(key).getByRole("spinbutton");
    const ready = () => p.waitForFunction(() => {
      try { return typeof store !== "undefined" && workAlertContextReady; }
      catch { return false; }
    });
    const editorReady = () => p.waitForFunction(() => {
      const modal = document.querySelector("#task-modal");
      return modal.open && !modal.dataset.popupMotion;
    });
    const settled = async locator => p.waitForFunction(id => !document.getElementById(id).dataset.uiExpansion, await locator.getAttribute("id"));
    async function toggle(section, open) {
      if (await section.evaluate(el => window.DuckExpansionMotion.isExpanded(el)) !== open) {
        await act(section.locator(":scope > summary"));
      }
      await p.waitForFunction(({ id, open }) => {
        const details = document.getElementById(id);
        return details.open === open && !details.dataset.uiExpansion;
      }, { id: await section.getAttribute("id"), open });
    }
    async function open(key) {
      await act(trigger(key));
      await panel(key).waitFor();
      await settled(panel(key));
      assert(await trigger(key).getAttribute("aria-expanded") === "true", `Missing expanded state for ${key}`);
      assert(await column(key).evaluate(el => el === document.activeElement), `No wheel focus for ${key}`);
      assert(await column(key).getAttribute("aria-valuetext"), `No accessible selected value for ${key}`);
    }
    async function moveDraft(key, value) {
      const options = await field(names[key]).locator("option").evaluateAll(nodes => nodes.map(node => ({ value: node.value, label: node.textContent.trim() })));
      const index = options.findIndex(item => item.value === value);
      assert(index >= 0, `Missing ${value} option in ${key}`);
      await column(key).focus();
      await p.keyboard.press("Home");
      for (let step = 0; step < index; step++) await p.keyboard.press("ArrowDown");
      assert(await column(key).getAttribute("aria-valuetext") === options[index].label, `Keyboard did not center ${options[index].label}`);
    }
    async function close(key, action = "Done") {
      if (action === "Escape") await p.keyboard.press("Escape");
      else await act(panel(key).getByRole("button", { name: action, exact: true }));
      await panel(key).waitFor({ state: "hidden" });
      assert(await trigger(key).getAttribute("aria-expanded") === "false", `Wrong collapsed state for ${key}`);
      assert(await trigger(key).evaluate(el => el === document.activeElement), `${action} did not return focus to ${key}`);
    }
    async function pick(key, value) {
      await open(key);
      await moveDraft(key, value);
      await close(key);
      assert(await field(names[key]).inputValue() === value, `Done did not commit ${key}`);
    }
    async function exerciseTouchWheel() {
      const scrollport = column("preset");
      await scrollport.evaluate(el => el.scrollIntoView({ block: "center" }));
      const bounds = await scrollport.boundingBox();
      const footer = await p.locator("#task-form .modal-actions").boundingBox();
      const heading = await p.locator("#task-form .modal-heading").boundingBox();
      const top = Math.max(bounds.y, heading.y + heading.height + 4);
      const bottom = Math.min(bounds.y + bounds.height, footer.y - 4);
      assert(bottom - top > 65, "Repeat wheel lacks room for a real touch gesture");
      const before = await scrollport.evaluate(el => el.scrollTop);
      const x = Math.round(bounds.x + bounds.width / 2);
      const startY = Math.round(bottom - 10);
      const endY = Math.round(top + 10);
      const session = await context.newCDPSession(p);
      try {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: startY }] });
        for (let i = 1; i <= 7; i++) {
          const y = Math.round(startY + (endY - startY) * i / 7);
          await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
          await p.waitForTimeout(20);
        }
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await p.waitForFunction(previous => {
          const el = document.querySelector("#workRepeatPreset-wheel [role=spinbutton]");
          return el.scrollTop > previous && el.getAttribute("aria-valuenow") !== el.getAttribute("aria-valuemin");
        }, before);
      } finally { await session.detach(); }
      assert(await field(names.preset).inputValue() === "", "Swiping committed the draft");
      result.checks.push("Touch swipe changes the centered draft without saving");
    }

    const title = "Review the new science project instructions and prepare the final draft";
    try {
      if (account) {
        const response = await context.request.post(origin + "/api/auth/sign-up", { headers: { Origin: origin },
          data: { email: `repeat-wheel-${crypto.randomUUID()}@fixture.test`, password: crypto.randomUUID() + "-Fixture" } });
        assert(response.status() === 201, "Local test sign-up failed");
      } else {
        await context.addInitScript(() => {
          if (localStorage.getItem("duckplan-demo-tasks-v1") === null) localStorage.setItem("duckplan-demo-tasks-v1", "[]");
        });
      }
      await p.goto(origin + "/?qa=repeat-wheel#calendar", { waitUntil: "domcontentloaded" });
      await ready();
      assert(await p.evaluate(expected => Boolean(store.user) === expected, account), "Unexpected account mode");
      if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
      const dates = await p.evaluate(() => Array.from({ length: 6 }, (_, offset) => Model.addDays(nowKey(), offset)));
      const phoneAdd = p.locator("#phone-add-task");
      await act(await phoneAdd.isVisible() ? phoneAdd : p.locator("#plan-selected-date"));
      await editorReady();
      await field("title").fill(title);
      await toggle(work, true);
      await field("scheduledDate").fill(dates[0]);
      await field("scheduledDate").focus();
      for (let n = 0; n < 4 && await field("scheduledDate").evaluate(el => document.activeElement === el); n++) {
        await p.keyboard.press("Tab");
      }
      assert(await startTime.evaluate(el => document.activeElement === el), "Tab does not follow the Date then Time layout");
      await act(startTime);
      await clock.waitFor();
      await settled(clock);
      for (const [label, steps] of [["Hour", 9], ["Minute", 3], ["AM or PM", 0]]) {
        await clock.getByRole("spinbutton", { name: label, exact: true }).focus();
        await p.keyboard.press("Home");
        for (let step = 0; step < steps; step++) await p.keyboard.press("ArrowDown");
      }
      await act(clock.getByRole("button", { name: "Done", exact: true }));
      await clock.waitFor({ state: "hidden" });
      assert(await startTime.evaluate(el => document.activeElement === el), "Work time Done lost focus");
      assert(await field("scheduledTime").inputValue() === "10:03" && await field("scheduledEndTime").inputValue() === "11:03", "Time precision or default duration regressed");
      await p.mouse.move(0, 0);
      await form.locator(".modal-heading h2").evaluate(el => document.activeElement.blur());
      await p.waitForFunction(() => [...document.querySelectorAll("#task-schedule-options .interaction-pressed, #task-schedule-options .interaction-released")].length === 0);
      const rows = await work.locator(".work-endpoint-fields").evaluateAll(rows => rows.map(row => {
        const date = row.querySelector("input[type=date]");
        const time = row.querySelector("[data-time-field]");
        const dateLabel = date.nextElementSibling;
        const timeLabel = time.querySelector(".work-field-value");
        const r = row.getBoundingClientRect();
        return {
          dateInset: dateLabel.getBoundingClientRect().left - r.left,
          timeInset: r.right - timeLabel.getBoundingClientRect().right,
          dateHeight: date.getBoundingClientRect().height, timeHeight: time.getBoundingClientRect().height,
          visualOrder: date.getBoundingClientRect().right <= time.getBoundingClientRect().left + 1,
          tabOrder: row.firstElementChild.contains(date), background: getComputedStyle(row).backgroundColor,
          contentBackgrounds: [date, time, dateLabel, timeLabel].map(item => getComputedStyle(item).backgroundColor),
        };
      }));
      const clear = "rgba(0, 0, 0, 0)";
      assert(rows.length === 2 && rows.every(row => row.visualOrder && row.tabOrder && row.dateHeight >= 44 && row.timeHeight >= 44 &&
        Math.abs(row.dateInset) < 1 && Math.abs(row.timeInset) < 1 && row.background !== clear && row.contentBackgrounds.every(color => color === clear)),
        "Timing rows lost edge alignment, continuous highlight or touch heights: " + JSON.stringify(rows));
      result.rows = rows;
      await work.locator(".work-date-time").evaluate(el => el.scrollIntoView({ block: "center" }));
      await snap("time-rows");
      const allDay = p.getByRole("switch", { name: "All day" });
      await act(allDay);
      await p.locator(".work-end-row").waitFor({ state: "hidden" });
      assert(await p.getByLabel("All-day date", { exact: true }).isVisible(), "All day hid the date");
      await p.waitForFunction(() => document.querySelector('[data-time-field="scheduledTime"]').closest(".work-time-control").inert);
      await act(allDay);
      await p.locator(".work-end-row").waitFor();
      await settled(p.locator("#task-work-fields"));
      assert(await field("scheduledEndTime").inputValue() === "11:03", "All day lost the timed draft");
      result.checks.push("Work time, Tab, single tint, and All day");

      await open("preset");
      if (name === "phone") await exerciseTouchWheel();
      if (name === "desktop") {
        const before = await column("preset").getAttribute("aria-valuenow");
        await column("preset").hover();
        await p.mouse.wheel(0, 74);
        await p.waitForFunction(value => document.querySelector("#workRepeatPreset-wheel [role=spinbutton]").getAttribute("aria-valuenow") !== value, before);
        assert(await field(names.preset).inputValue() === "", "Mouse wheel committed the draft");
        result.checks.push("Mouse wheel selection stays a draft");
      }
      await moveDraft("preset", "daily");
      assert(await field(names.preset).inputValue() === "" && await p.locator("#work-repeat-custom").isHidden(), "Scrolling immediately changed Repeat");
      await snap("preset-wheel");
      await close("preset", "Cancel");
      assert(await field(names.preset).inputValue() === "", "Cancel committed the Repeat preset");
      await open("preset");
      await moveDraft("preset", "monthly");
      await close("preset", "Escape");
      assert(await field(names.preset).inputValue() === "", "Escape committed the Repeat preset");

      await open("preset");
      await moveDraft("preset", "daily");
      await act(startTime);
      await clock.waitFor();
      await panel("preset").waitFor({ state: "hidden" });
      assert(await field(names.preset).inputValue() === "", "Opening time committed the Repeat draft");
      await open("preset");
      await clock.waitFor({ state: "hidden" });
      await moveDraft("preset", "custom");
      await close("preset");
      await p.locator("#work-repeat-custom").waitFor();
      await settled(p.locator("#work-repeat-custom"));
      await pick("frequency", "daily");
      await p.locator("#work-repeat-weekdays").waitFor({ state: "hidden" });
      assert(await field("workRepeatInterval").evaluate(el => el.type === "number" && !el.disabled), "Custom interval is no longer directly editable");
      await field("workRepeatInterval").fill("2");
      await pick("end", "until");
      await p.locator("#work-repeat-until").waitFor();
      assert(await field("workRepeatUntil").evaluate(el => el.type === "date" && !el.disabled), "Ends on date lost its date control");
      await act(p.locator("#save-task"));
      await p.waitForFunction(() => !document.querySelector("#task-form-error").hidden &&
        document.querySelector("#task-form-error").textContent.includes("repeat end date"));
      if (name === "phone" || name === "landscape") await snap("error");
      await pick("end", "count");
      await p.locator("#work-repeat-count").waitFor();
      await field("workRepeatCount").fill("3");
      if (name === "phone" || name === "landscape" || dark) {
        await open("end");
        await snap("end-wheel");
        await close("end", "Cancel");
      }
      await toggle(due, true);
      await field("dueDate").fill(dates[0]);
      await field("dueTime").fill("16:17");
      assert(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "Repeat overflows the editor");
      await act(p.locator("#save-task"));
      await dialog.waitFor({ state: "hidden" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await ready();
      await p.waitForFunction(title => store.listItems().some(task => task.title === title), title);
      const saved = await p.evaluate(title => store.listItems().filter(task => task.title === title), title);
      const task = saved[0];
      assert(saved.length === 1 && task.scheduledStart === dates[0] + "T10:03" && task.durationMinutes === 60 &&
        task.workRepeat?.frequency === "daily" && task.workRepeat.interval === 2 && task.workRepeat.count === 3 &&
        task.dueDate === dates[0] && task.dueTime === "16:17", "Persisted series or deadline differs after reload");
      result.checks.push("Repeat draft, Cancel, Escape, mutual picker closing, frequency/end controls, validation and persistence");

      const workOn = date => p.locator(`.timeline-calendar [data-work-occurrence-date="${date}"][data-edit-task="${task.id}"]`);
      const deadline = p.locator(`.timeline-calendar [data-calendar-kind=deadline][data-edit-task="${task.id}"]`);
      await act(p.locator('[data-calendar-view="day"]'));
      await act(p.locator("#calendar-today"));
      await p.waitForFunction(date => selectedDate === date, dates[0]);
      assert(await workOn(dates[0]).count() === 1 && await deadline.count() === 1, "Anchor day is missing the occurrence or single deadline");
      await act(p.locator("#calendar-next"));
      await p.waitForFunction(date => selectedDate === date, dates[1]);
      assert(await workOn(dates[1]).count() === 0 && await deadline.count() === 0, "Intervening day repeated work or the deadline");
      await act(p.locator("#calendar-next"));
      await p.waitForFunction(date => selectedDate === date, dates[2]);
      assert(await workOn(dates[2]).count() === 1 && await deadline.count() === 0, "Repeat day missing work or repeats the deadline");
      result.checks.push("Two calendar dates show work, and only the anchor day shows the deadline");
      if (name === "phone" || account) {
        await act(workOn(dates[2]));
        await p.waitForFunction(() => document.querySelector("#calendar-task-preview")?.open && !document.querySelector("#calendar-task-preview").dataset.popupMotion);
        await act(p.getByRole("button", { name: "Edit series", exact: true }));
        await editorReady();
        assert(await field("scheduledDate").inputValue() === dates[0] && await field("workRepeatCount").inputValue() === "3", "Series editor did not restore the original task");
        await open("preset");
        await moveDraft("preset", "");
        await act(p.locator("#save-task"));
        await dialog.waitFor({ state: "hidden" });
        const revised = await p.evaluate(id => store.listItems().find(item => item.id === id), task.id);
        assert(revised && revised.workRepeat == null && revised.dueDate === dates[0] && revised.dueTime === "16:17",
          "Saving an open wheel did not commit its draft or changed the deadline");
        result.checks.push("Save commits an open Repeat wheel once and preserves task identity and deadline");
      }
      assert(!errors.length, errors.join("; "));
      result.status = "PASS";
    } catch (error) {
      result.status = "FAIL";
      result.error = error.message;
      result.formError = await p.locator("#task-form-error").textContent().catch(() => null);
      result.pageErrors = errors;
      await snap("failure").catch(() => {});
    } finally { await context.close(); }
    results.push(result);
  }
  return { runtime: browser.version(), results };
}
