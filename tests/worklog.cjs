// Local demo only. All stage transitions and settlement writes use the real UI.
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  submit,
  competingEdit,
}) => {
  const srv = await start("demo"),
    p = await browser.newPage({
      viewport: { width: 1300, height: 910 },
      hasTouch: true,
    });
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const at = (s) => p.locator(s).first(),
    btn = (k) => at("[data-work=" + k + "]");
  const stage = (n) => at("#stage [name=" + n + "]");
  const row = async () =>
    (await state(p)).items.find((x) => x.title === "三家门店的月报");
  const answer = (ok = true) =>
    p.once("dialog", (d) => (ok ? d.accept() : d.dismiss()));
  const change = async (b, tap = false) => {
    const version = await at(".work-panel").getAttribute("data-version");
    if (tap) await b.tap();
    else await b.click();
    await p.waitForFunction((v) => {
      const e = document.querySelector(".work-panel");
      return e?.dataset.version && e.dataset.version !== v;
    }, version);
  };
  const fit = async (w, selector = ".work-panel,.work-helper") => {
    await p.setViewportSize({ width: w, height: 810 });
    const issue = await p.evaluate(
      (s) =>
        [...document.querySelectorAll(s)]
          .flatMap((n) => [
            n,
            ...n.querySelectorAll("button,input,summary,select"),
          ])
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.height > 0 &&
              (r.width < 43.9 ||
                r.height < 43.9 ||
                r.right > innerWidth + 1 ||
                r.left < -1 ||
                el.scrollWidth > el.clientWidth + 2)
            );
          })
          .map((e) => [
            e.tagName,
            e.className,
            e.dataset.work,
            e.offsetWidth,
            e.offsetHeight,
            e.scrollWidth,
          ]),
      selector,
    );
    verify(!issue.length, w + " px work controls " + JSON.stringify(issue));
  };
  try {
    await p.goto(srv.url);
    await p.locator(".entry").filter({ hasText: "三家门店的月报" }).click();
    await click(p, "next");
    await submit(p, "stage");
    await stage("op").selectOption("won");
    await stage("reason").fill("合成成交记录");
    await submit(p, "stage");
    await at(".work-panel").waitFor();
    verify(
      (await row()).stage === "won" &&
        (await p.locator("[data-work=add]").count()) === 12,
      "won enables 4 × 3 shortcuts",
    );
    verify(
      !(await stage("production").inputValue()) &&
        !(await stage("cost").inputValue()) &&
        !(await stage("amount").inputValue()),
      "no estimate fills actual settlement",
    );
    verify((await btn("actual").count()) === 0, "no phantom hours button");
    await click(p, "tab", 0);
    const won = await row();
    verify(
      (await btn("start").isVisible()) &&
        (await at(".work-gauge").isVisible()) &&
        (await at("[data-act=client-amend]").isVisible()) &&
        !(await stage("amount").count()),
      "delivery overview brings elapsed time, plan and changes together",
    );
    await fit(320);
    await at("[data-act=work-settle]").tap();
    verify(
      (await row()).v === won.v &&
        (await stage("amount").evaluate(
          (el) => el === document.activeElement && el.value === "",
        )),
      "delivery shortcut focuses a blank settlement and records no receipt",
    );
    await fit(320);
    const quick = at('[data-kind=production][data-minutes="60"]');
    await change(quick, true);
    verify(
      (await row()).workSummary.actual.production === 3600,
      "touch adds actual hour",
    );
    await change(at('[data-kind=acquisition][data-minutes="15"]'));
    const first = await row();
    verify(
      first.workSummary.seconds === 4500 &&
        first.workSummary.plusOne.hourly < first.workSummary.current.hourly,
      "one extra hour sensitivity",
    );
    await btn("custom").click();
    const minutes = at("#work-edit [name=workMinutes]");
    await minutes.fill("32");
    await at("#work-edit select").selectOption("meeting");
    answer(false);
    await p.keyboard.press("Escape");
    verify(
      (await minutes.inputValue()) === "32",
      "declined close keeps supplement",
    );
    await fit(320, "#work-edit");
    await minutes.press("Control+Enter");
    verify(await minutes.isVisible(), "no implicit time write on Ctrl Enter");
    await competingEdit(p, await row());
    await btn("save").click();
    await at(".editor-conflict").waitFor();
    verify(
      (await minutes.inputValue()) === "32" &&
        (await at(".editor-conflict").innerText()).includes("另一个窗口已核实"),
      "time draft survives version conflict",
    );
    await at(".editor-conflict button").click();
    verify(
      (await minutes.inputValue()) === "32" &&
        (await row()).worklog.length === 2,
      "explicit version reload does not resubmit",
    );
    await at("#work-edit [name=workDate]").fill("2023-01-02");
    await p.route(
      "**/api/state",
      (r) => r.fulfill({ status: 503, json: { error: "模拟读取中断" } }),
      { times: 1 },
    );
    await btn("save").click();
    await at("#notice [data-act=retry-read]").waitFor();
    verify(
      (await minutes.inputValue()) === "32" &&
        (await at("#work-edit").evaluate((el) => el.inert)),
      "uncertain submit keeps pending time visible without a second edit",
    );
    await click(p, "retry-read");
    await at("#work-edit").waitFor({ state: "detached" });
    verify(
      (await row()).worklog.at(-1).workDate === "2023-01-02",
      "backfilled work date",
    );
    await at(".work-records summary").click();
    await btn("edit").click();
    await minutes.fill("30");
    await change(btn("save"));
    verify(
      (await row()).workSummary.actual.meeting === 1800,
      "edit replaces entry",
    );
    answer(false);
    await btn("undo").click();
    verify((await row()).worklog.length === 3, "undo cancelled");
    answer();
    await change(btn("undo"));
    verify((await row()).worklog.length === 2, "undo preserves other entries");
    await at("[name=clockKind]").selectOption("rework");
    await change(btn("start"));
    verify(
      !(await stage("amount").count()) && (await btn("pause").isVisible()),
      "no settlement edits during timer",
    );
    await p.waitForFunction(
      () => document.querySelector("#work-clock")?.textContent > "00:00:00",
    );
    await change(btn("pause"));
    const paused = (await row()).workTimer.seconds;
    await p.reload();
    await btn("resume").waitFor();
    verify(
      paused > 0 && (await row()).workTimer.seconds === paused,
      "paused duration persisted",
    );
    await fit(320);
    await fit(390);
    await fit(768);
    await fit(1300);
    await change(btn("resume"));
    await p.reload();
    await btn("pause").waitFor();
    await change(btn("stop"));
    const logged = await row();
    verify(
      !logged.workTimer && logged.workSummary.actual.rework >= paused,
      "end commits only timer seconds",
    );
    verify(
      (await at("#toast").textContent()).includes("不足 1 分钟"),
      "short timer feedback",
    );
    await btn("custom").click();
    await minutes.fill("900");
    await change(btn("save"));
    verify(
      (await at(".work-hint").innerText()).includes("低于目标"),
      "overrun warning",
    );
    await fit(320);
    await fit(390);
    await fit(768);
    await fit(1300);
    const before = await row();
    await stage("amount").fill("2499");
    await click(p, "work-settle");
    verify(
      (await stage("amount").inputValue()) === "2499" &&
        (await stage("amount").evaluate((el) => el === document.activeElement)),
      "shortcut on the same tab preserves the draft and restores focus",
    );
    answer(false);
    await btn("amount").click();
    verify(
      (await stage("amount").inputValue()) === "2499",
      "decline protects draft",
    );
    await quick.click();
    verify(
      (await row()).v === before.v &&
        (await stage("amount").inputValue()) === "2499",
      "dirty settlement blocks work write",
    );
    for (const k of ["amount", "cost", "actual"]) {
      answer();
      await btn(k).click();
    }
    verify(
      (await stage("amount").inputValue()) === "2600" &&
        (await stage("production").inputValue()) === "16" &&
        (await stage("acquisition").inputValue()) === "0.25",
      "confirmed actuals only",
    );
    verify(
      (await stage("cost").inputValue()) === String(before.workSummary.cost) &&
        (await stage("fee").inputValue()) === String(before.workSummary.fee),
      "linked quote costs",
    );
    verify(
      (await row()).stage === "won" && (await row()).v === before.v,
      "helpers only change draft",
    );
    await stage("reason").fill("核对模拟收款");
    await submit(p, "stage");
    await p
      .locator('[data-act=view-saved], .work-panel h3:has-text("已结算")')
      .first()
      .waitFor();
    if (await at("[data-act=view-saved]").isVisible())
      await click(p, "view-saved");
    await at(".work-panel h3").filter({ hasText: "已结算" }).waitFor();
    const paid = await row();
    verify(
      paid.stage === "settled" &&
        paid.paid.production === 16 &&
        paid.worklog.length === before.worklog.length,
      "payment with actual time preserves evidence",
    );
    verify(!(await p.locator("[data-work]").count()), "settled log immutable");
    verify(
      (await at("#settled-amount").isVisible()) &&
        !(await stage("amount").isVisible()) &&
        !(await at("#memo [name=note]").isVisible()),
      "read-only receipt until explicit revision",
    );
    await at("#payment-edit > summary").click();
    verify(
      (await stage("amount").isVisible()) &&
        (await stage("amount").inputValue()) === "2600" &&
        (await row()).v === paid.v,
      "opening payment revision does not duplicate income",
    );
    await p.locator(".entry").filter({ hasText: "双语访谈校对" }).click();
    await click(p, "tab", 3);
    verify(
      (await at("#lost-reason").innerText()).includes("价格不合") &&
        !(await at("#memo [name=note]").isVisible()) &&
        !(await at("#stage").count()),
      "lost project leads with the saved reason and no stage editor",
    );
    await at("#memo-edit summary").click();
    await at("#memo [name=note]").fill("合成补充");
    await submit(p, "memo");
    const lost = (await state(p)).items.find((x) => x.title === "双语访谈校对");
    verify(
      lost.loss === "价格不合" &&
        lost.stage === "lost" &&
        lost.note === "合成补充",
      "memo supplements the original loss without changing it",
    );
    await p.locator(".entry").filter({ hasText: "连锁门店订单对账" }).click();
    await click(p, "tab", 3);
    await stage("op").selectOption("won");
    await stage("amount").fill("1650");
    await stage("direct").fill("线下协商");
    await stage("reason").fill("模拟已成交");
    await submit(p, "stage");
    await btn("amount").waitFor();
    verify(
      !(await btn("cost").count()) &&
        !(await btn("actual").count()) &&
        (await at(".work-readout").innerText()).includes("未关联"),
      "no fee, cost or hourly estimate invented without quote",
    );
    answer();
    await btn("amount").click();
    verify(
      (await stage("amount").inputValue()) === "1650" &&
        !(await stage("cost").inputValue()) &&
        !(await stage("fee").inputValue()),
      "direct deal only copies the confirmed amount",
    );
    verify(!errors.length, errors.join(" "));
    console.log(
      "PASS worklog clock, actuals, drafts, settlement and mobile controls",
    );
  } catch (e) {
    console.error(
      await at("#toast")
        .textContent()
        .catch(() => ""),
      errors,
    );
    throw e;
  } finally {
    await p.close();
    await stop(srv);
  }
};
