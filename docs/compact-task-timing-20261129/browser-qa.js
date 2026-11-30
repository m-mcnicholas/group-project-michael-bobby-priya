async (page) => {
  const browser = page.context().browser();
  const output = "/Users/bobbyzhang/Documents/ChatGPT/Duck Plan/DuckPlan-original-duck-preview/docs/compact-task-timing-20261129/";
  const reference = "https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png";
  const cases = [
    ["small", 320, 568], ["phone", 390, 844], ["landscape", 844, 390],
    ["tablet", 835, 1112], ["desktop", 1280, 900], ["dark", 390, 844], ["signed-in", 390, 844],
  ];
  const results = [];
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const referenceContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const referencePage = await referenceContext.newPage();
    const response = await referencePage.goto(reference, { timeout: 15000 });
    assert(response.ok(), "Reference image unavailable");
    await referencePage.screenshot({ path: output + "reference-after.png" });
  } finally { await referenceContext.close(); }
  for (const [name, width, height] of cases) {
    const cloud = name === "signed-in";
    const touch = name !== "desktop";
    const origin = cloud ? "http://127.0.0.1:18819" : "http://127.0.0.1:8798";
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch,
      locale: "en-US", timezoneId: "America/Los_Angeles", serviceWorkers: "block",
      reducedMotion: name === "dark" ? "reduce" : "no-preference",
      colorScheme: name === "dark" ? "dark" : "light",
    });
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    const result = { name, viewport: [width, height], mode: cloud ? "isolated signed-in D1 through 0015" : "guest",
      input: touch ? "emulated touch and keyboard" : "mouse and keyboard" };
    const errors = [];
    p.on("pageerror", error => errors.push(error.message));
    const act = locator => touch ? locator.tap() : locator.click();
    const form = p.locator("#task-form");
    const field = name => form.locator(`[name="${name}"]`);
    const work = form.locator("#task-schedule-options");
    const due = form.locator("#task-deadline-options");
    const end = form.locator(".work-end-row");
    const allDay = p.getByRole("switch", { name: "All day" });
    const startWheel = p.locator("#start-time-wheel");
    const startButton = p.getByRole("button", { name: "Start time", exact: true });
    const snap = suffix => p.screenshot({ path: output + name + "-" + suffix + ".png" });
    const ready = () => p.waitForFunction(() => {
      try { return typeof store !== "undefined" && workAlertContextReady; }
      catch { return false; }
    });
    const toggle = async (section, open) => {
      if (await section.evaluate(el => window.DuckExpansionMotion.isExpanded(el)) !== open) {
        await act(section.locator(":scope > summary"));
      }
      await p.waitForFunction(({ id, open }) => {
        const section = document.getElementById(id);
        return section.open === open && !section.dataset.uiExpansion;
      }, { id: await section.getAttribute("id"), open });
    };
    try {
      if (cloud) {
        const signUp = await context.request.post(origin + "/api/auth/sign-up", { headers: { Origin: origin },
          data: { email: `compact-timing-${crypto.randomUUID()}@fixture.test`, password: crypto.randomUUID() + "-Fixture" } });
        assert(signUp.status() === 201, "Local test sign-in failed");
      }
      await p.goto(origin + "/?v=compact-task-timing-20261129#calendar", { waitUntil: "domcontentloaded" });
      await ready();
      assert(await p.evaluate(cloud => Boolean(store.user) === cloud, cloud), "Unexpected account mode");
      if (name === "dark") await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
      const phoneAdd = p.locator("#phone-add-task");
      await act(await phoneAdd.isVisible() ? phoneAdd : p.locator("#plan-selected-date"));
      await p.waitForFunction(() => document.querySelector("#task-modal").open && !document.querySelector("#task-modal").dataset.popupMotion);
      const title = "Review the new science project instructions before submitting the final draft";
      const dates = await p.evaluate(() => [Model.addDays(nowKey(), 2), Model.addDays(nowKey(), 3)]);
      await field("title").fill(title);
      await toggle(work, false);
      await toggle(due, false);
      if (name === "phone") await snap("closed");
      await toggle(due, true);
      assert(await work.evaluate(el => !el.open), "Due opened the Work disclosure");
      await field("dueDate").fill(dates[1]);
      await field("dueTime").fill("16:17");
      await toggle(work, true);
      await field("scheduledDate").fill(dates[0]);
      await field("title").focus();
      await p.mouse.move(0, 0);
      const geometry = () => p.evaluate(() => {
        const timing = document.querySelector(".task-editor-timing");
        const work = timing.querySelector(".editor-work");
        const due = timing.querySelector(".task-editor-deadline");
        const container = timing.querySelector(".work-date-time");
        const endRows = [...work.querySelectorAll(".work-endpoint-fields")];
        const rect = el => el.getBoundingClientRect();
        const color = el => getComputedStyle(el).backgroundColor;
        const form = timing.closest("form");
        const dueDate = timing.querySelector("[name=dueDate]");
        const dueTime = timing.querySelector("[name=dueTime]");
        return {
          adjacent: Math.abs(rect(due).top - rect(work).bottom) < 1,
          sectionWidths: [rect(work).width, rect(due).width], distinctTints: color(work) !== color(due),
          boxWidth: rect(container).width,
          endDivider: getComputedStyle(endRows[1]).borderBlockStartWidth,
          workGaps: endRows.map(row => {
            const date = row.querySelector(".work-field-value");
            const time = row.querySelector(".work-time-trigger .work-field-value");
            return Math.round(rect(time).left - rect(date).right);
          }),
          aligned: endRows.every(row => {
            const date = row.querySelector("input[type=date]");
            const time = row.querySelector("button");
            return Math.abs(rect(date).top - rect(time).top) < 1 && rect(date).height >= 44 && rect(time).height >= 44;
          }),
          dueAligned: Math.abs(rect(dueDate).top - rect(dueTime).top) < 1 && rect(dueDate).right < rect(dueTime).left,
          dueFields: [rect(dueDate).width, rect(dueTime).width],
          noOverflow: form.scrollWidth <= form.clientWidth + 1,
        };
      });
      const blank = await geometry();
      assert(blank.workGaps.every(gap => gap >= 10 && gap <= 86), "Empty values are too far apart or overlap");
      await act(startButton);
      await startWheel.waitFor({ state: "visible" });
      await p.waitForFunction(() => !document.querySelector("#start-time-wheel").dataset.uiExpansion);
      if (name === "phone" || name === "landscape") await snap("wheel");
      for (const [column, steps] of [["Hour", 9], ["Minute", 3], ["AM or PM", 0]]) {
        await startWheel.getByRole("spinbutton", { name: column, exact: true }).focus();
        await p.keyboard.press("Home");
        for (let n = 0; n < steps; n++) await p.keyboard.press("ArrowDown");
      }
      await act(startWheel.getByRole("button", { name: "Done", exact: true }));
      await startWheel.waitFor({ state: "hidden" });
      assert(await startButton.evaluate(el => document.activeElement === el), "Wheel did not return focus");
      assert(await field("scheduledTime").inputValue() === "10:03", "Wheel changed minute");
      await field("title").focus();
      await p.mouse.move(0, 0);
      if (name === "landscape") await p.locator(".work-date-time").evaluate(el => el.scrollIntoView({ block: "center" }));
      result.geometry = await geometry();
      const settled = result.geometry;
      assert(settled.adjacent && settled.distinctTints && settled.aligned && settled.dueAligned &&
        settled.sectionWidths[0] === settled.sectionWidths[1] && settled.endDivider === "1px" &&
        settled.boxWidth <= 240 && settled.noOverflow, "Shared panel, rows or inset did not render as intended");
      assert(settled.workGaps.every(gap => gap >= 10 && gap <= 86), "Selected date/time gap is outside the compact range");
      await snap("work");
      if (name === "small" || name === "landscape") {
        await due.locator(".editor-deadline-fields").evaluate(el => el.scrollIntoView({ block: "center" }));
        await snap("due");
      }
      await act(allDay);
      await end.waitFor({ state: "hidden" });
      assert(await field("dueTime").inputValue() === "16:17" && await due.evaluate(el => el.open), "All day affected the deadline");
      if (name === "phone" || name === "dark") await snap("all-day");
      await act(allDay);
      await end.waitFor({ state: "visible" });
      await p.waitForFunction(() => !document.querySelector(".work-end-row").dataset.uiExpansion);
      assert(await field("scheduledEndTime").inputValue() === "11:03", "All day lost the timed range");
      await toggle(due, false);
      assert(await work.evaluate(el => el.open), "Closing Due closed Work");
      await toggle(due, true);
      if (name === "phone" || cloud) {
        await field("scheduledEndDate").fill(await p.evaluate(d => Model.addDays(d, -1), dates[0]));
        await act(p.locator("#save-task"));
        await p.waitForFunction(() => !document.querySelector("#task-form-error").hidden &&
          document.querySelector("#task-form-error").textContent.length > 0);
        await snap("invalid");
        await field("scheduledEndDate").fill(dates[0]);
      }
      await act(p.locator("#save-task"));
      await p.locator("#task-modal").waitFor({ state: "hidden" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await ready();
      await p.waitForFunction(title => store.listItems().some(task => task.title === title), title);
      const item = await p.evaluate(title => store.listItems().find(task => task.title === title), title);
      assert(item?.scheduledStart === dates[0] + "T10:03" && item.durationMinutes === 60 &&
        item.dueDate === dates[1] && item.dueTime === "16:17", "Work and Due did not persist independently");
      assert(!errors.length, errors.join("; "));
      result.status = "PASS";
    } catch (error) {
      result.status = "FAIL";
      result.error = error.message;
      await snap("failure").catch(() => {});
    } finally { await context.close(); }
    results.push(result);
  }
  return { runtime: browser.version(), reference, results };
}
