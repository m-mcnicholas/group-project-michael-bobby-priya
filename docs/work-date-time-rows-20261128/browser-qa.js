async (page) => {
  const browser = page.context().browser();
  const evidence = "/Users/bobbyzhang/Documents/ChatGPT/Duck Plan/DuckPlan-original-duck-preview/docs/work-date-time-rows-20261128/";
  const sourceUrl = "https://storage.googleapis.com/support-forums-api/attachment/thread-357322336-12552682244619294599.png";
  const cases = [
    ["small", 320, 568], ["phone", 390, 844], ["landscape", 844, 390],
    ["tablet", 835, 1112], ["desktop", 1280, 900], ["dark", 390, 844], ["signed-in", 390, 844],
  ];
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const results = [];
  const reference = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const capture = await reference.newPage();
  const published = await capture.goto(sourceUrl, { timeout: 15000 });
  check(published.ok(), "Published image could not be revisited");
  await capture.screenshot({ path: evidence + "reference-after.png" });
  await reference.close();

  for (const [name, width, height] of cases) {
    const touch = name !== "desktop";
    const cloud = name === "signed-in";
    const origin = cloud ? "http://127.0.0.1:18819" : "http://127.0.0.1:8798";
    const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch,
      isMobile: touch && name !== "tablet", locale: "en-US", timezoneId: "America/Los_Angeles",
      colorScheme: name === "dark" ? "dark" : "light",
      reducedMotion: name === "dark" ? "reduce" : "no-preference", serviceWorkers: "block" });
    const p = await c.newPage();
    p.setDefaultTimeout(10000);
    const result = { name, viewport: [width, height], mode: cloud ? "isolated signed-in Worker and D1" : "guest",
      input: touch ? "emulated touch with keyboard" : "mouse and keyboard" };
    const errors = [];
    p.on("pageerror", error => errors.push(error.message));
    const act = locator => touch ? locator.tap() : locator.click();
    const field = name => p.locator(`#task-form [name="${name}"]`);
    const snap = state => p.screenshot({ path: evidence + name + "-" + state + ".png" });
    const waitReady = () => p.waitForFunction(() => {
      try { return typeof store !== "undefined" && workAlertContextReady; }
      catch { return false; }
    });
    const dialog = p.locator("#task-modal");
    const schedule = p.locator("#task-schedule-options");
    const allDay = p.getByRole("switch", { name: "All day" });
    const start = p.getByRole("button", { name: "Start time", exact: true });
    const end = p.getByRole("button", { name: "End time", exact: true });
    const endRow = p.locator(".work-end-row");
    try {
      if (cloud) {
        const signup = await c.request.post(origin + "/api/auth/sign-up", { headers: { Origin: origin },
          data: { email: `work-rows-${crypto.randomUUID()}@fixture.test`, password: crypto.randomUUID() + "-Fixture" } });
        check(signup.status() === 201, "Local test-account creation failed");
      }
      await p.goto(origin + "/#calendar", { waitUntil: "domcontentloaded" });
      await waitReady();
      check(await p.evaluate(cloud => Boolean(store.user) === cloud, cloud), "Wrong planner mode");
      if (name === "dark") await p.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
      const phoneAdd = p.locator("#phone-add-task");
      await act(await phoneAdd.isVisible() ? phoneAdd : p.locator("#plan-selected-date"));
      await p.waitForFunction(() => document.querySelector("#task-modal").open && !document.querySelector("#task-modal").dataset.popupMotion);
      if (!(await schedule.evaluate(el => window.DuckExpansionMotion.isExpanded(el)))) await act(schedule.locator(":scope > summary"));
      await p.waitForFunction(() => document.querySelector("#task-schedule-options").open && !document.querySelector("#task-schedule-options").dataset.uiExpansion);
      const date = await p.evaluate(() => Model.addDays(nowKey(), 3));
      const title = "Review the science project materials and record notes for the next meeting";
      await field("title").fill(title);
      await field("scheduledDate").fill(date);
      await field("title").focus();
      if (name === "phone") await snap("empty-time");

      await act(start);
      const startWheel = p.locator("#start-time-wheel");
      await startWheel.waitFor({ state: "visible" });
      await p.waitForFunction(() => !document.querySelector("#start-time-wheel").dataset.uiExpansion);
      await p.mouse.move(0, 0);
      if (name === "phone" || name === "landscape") await snap("wheel");
      for (const [column, steps] of [["Hour", 9], ["Minute", 0], ["AM or PM", 0]]) {
        await startWheel.getByRole("spinbutton", { name: column, exact: true }).focus();
        await p.keyboard.press("Home");
        for (let step = 0; step < steps; step++) await p.keyboard.press("ArrowDown");
      }
      await act(startWheel.getByRole("button", { name: "Done", exact: true }));
      await startWheel.waitFor({ state: "hidden" });
      check(await field("scheduledTime").inputValue() === "10:00" &&
        await field("scheduledEndTime").inputValue() === "11:00", "Timed range changed");
      check(await start.evaluate(el => el === document.activeElement), "Wheel did not restore focus");

      const asGeometry = () => p.evaluate(() => {
        const form = document.querySelector("#task-form");
        const header = form.querySelector(".modal-heading");
        const footer = form.querySelector(".modal-actions");
        const pairs = [...form.querySelectorAll(".work-endpoint-fields")];
        form.scrollTop += pairs[0].getBoundingClientRect().top - header.getBoundingClientRect().bottom - 20;
        const box = el => { const { x, y, right, bottom, width, height } = el.getBoundingClientRect(); return { x, y, right, bottom, width, height }; };
        return { rows: pairs.map(row => ({
          date: box(row.querySelector('input[type="date"]')), time: box(row.querySelector("button")),
          border: getComputedStyle(row).borderBlockStartWidth, borderColor: getComputedStyle(row).borderBlockStartColor,
          fieldTint: getComputedStyle(row.querySelector(".work-field-value")).backgroundColor,
          sectionTint: getComputedStyle(form.querySelector("#task-schedule-options")).backgroundColor,
          box: box(row),
        })), header: box(header), footer: box(footer), formWidth: form.clientWidth, formScrollWidth: form.scrollWidth };
      });
      await start.evaluate(el => el.blur());
      await p.mouse.move(0, 0);
      const g = await asGeometry();
      const [first, second] = g.rows;
      for (const row of g.rows) {
        check(Math.abs(row.date.y - row.time.y) < 1 && row.date.right <= row.time.x + 1, "Date and time did not share a row");
        check(row.date.height >= 44 && row.time.height >= 44 && row.fieldTint !== row.sectionTint, "Field targets or tint regressed");
      }
      check(first.border === "0px" && second.border === "1px" && first.box.bottom <= second.box.y + 1 &&
        Math.abs(first.box.x - second.box.x) < 1 && Math.abs(first.box.width - second.box.width) < 1, "Divider is outside the shared timing rows");
      check(g.header.bottom <= first.box.y + 1 && second.box.bottom <= g.footer.y + 1 &&
        g.formScrollWidth <= g.formWidth + 1, "Timing rows clip behind sticky controls or overflow");
      result.dividerColor = second.borderColor;
      await snap("rows");

      await act(allDay);
      await endRow.waitFor({ state: "hidden" });
      check(await start.isHidden() && await p.getByLabel("All-day date", { exact: true }).isVisible(), "All-day visibility regressed");
      if (name === "phone" || name === "dark") await snap("all-day");
      await act(allDay);
      await endRow.waitFor({ state: "visible" });
      await p.waitForFunction(() => !document.querySelector(".work-end-row").dataset.uiExpansion);
      check(await field("scheduledEndTime").inputValue() === "11:00", "All-day reversal lost the timed draft");

      if (name === "phone" || name === "signed-in") {
        await field("scheduledEndDate").fill(await p.evaluate(date => Model.addDays(date, -1), date));
        await act(p.locator("#save-task"));
        await p.waitForFunction(() => !document.querySelector("#task-form-error").hidden &&
          document.querySelector("#task-form-error").textContent.length > 0);
        check(await end.isVisible(), "Invalid time feedback hid the end control");
        await snap("invalid");
        await field("scheduledEndDate").fill(date);
      }
      await act(p.locator("#save-task"));
      await dialog.waitFor({ state: "hidden" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await waitReady();
      const item = await p.evaluate(title => store.listItems().find(task => task.title === title), title);
      check(item?.scheduledStart === date + "T10:00" && item.durationMinutes === 60 && !item.workAllDay, "Timed task did not persist");
      check(!errors.length, errors.join("; "));
      result.status = "PASS";
    } catch (error) {
      result.status = "FAIL";
      result.error = error.message;
      await snap("failure").catch(() => {});
    } finally { await c.close(); }
    results.push(result);
  }
  return { runtime: browser.version(), reference: published.status(), results };
}
