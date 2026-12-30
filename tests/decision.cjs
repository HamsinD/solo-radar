// Exercise the actual demo and loopback calculator. Never touch the OS clipboard.
module.exports = async ({ browser, start, stop, verify, click, state }) => {
  const srv = await start("demo"),
    p = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
  const at = (s) => p.locator(s),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(4800);
  const choose = (name) =>
    at(".entry").filter({ hasText: name }).first().click();
  const valid = async (hours) => {
    await at("#quick-hours").fill(hours);
    await at('#quick-trial[data-result="valid"]').waitFor();
  };
  const facts = () => at("#quick-values").innerText();
  const primary = () => at("#detail button.primary:visible").allInnerTexts();
  const signature = async () =>
    (await state(p)).items
      .map((x) => [x.id, x.v, x.stage, x.quotes.length])
      .join();
  try {
    await p.goto(srv.url);
    await at(".letter").waitFor();
    const startState = await signature();
    const initial = await facts();
    verify(
      /263.70/.test(initial) &&
        initial.includes("1,523") &&
        initial.includes("余2时9分"),
      "4h with reserve",
    );
    verify(
      !/native code/.test(await at("#detail").innerText()),
      "no native functions in timestamps",
    );
    const pos = await at("[data-act=copy]").boundingBox(),
      controls = await at("#quick-hours").boundingBox();
    verify(
      pos.y + pos.height < 480 &&
        controls.y + controls.height < 720 &&
        (await p.evaluate(() => scrollY === 0)),
      "question, action and adjustment all above fold",
    );
    verify(
      (await primary()).length === 1 &&
        (await primary())[0].includes("复制问询"),
      "single inquiry action",
    );
    await p.evaluate(() => {
      navigator.clipboard.writeText = async (v) => {
        window.sample = v;
      };
    });
    await click(p, "decision-edit");
    await at("#local-inquiry").fill("只留在本页的短问询");
    await click(p, "decision-edit");
    await click(p, "copy");
    verify(
      (await p.evaluate(() => window.sample)) === "只留在本页的短问询",
      "copy edit verbatim",
    );
    await choose("合同字段");
    verify(
      !(await at(".letter").innerText()).includes("只留在本页") &&
        (await facts()).includes("上界仍能覆盖"),
      "independent inquiry and flexible budget",
    );
    await choose("连锁门店");
    verify(
      (await at(".draft").innerText()) === "只留在本页的短问询",
      "tab-local edits survive switching",
    );
    await click(p, "decision-edit");
    await click(p, "decision-reset");
    await click(p, "decision-edit");
    // Slow responses must not overwrite a later value, even after switching away.
    let release;
    const late = new Promise((res) => {
      release = res;
    });
    await p.route(
      "**/api/preview",
      async (route) => {
        const response = await route.fetch();
        await late;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    const pending = p.waitForRequest("**/api/preview");
    await at("#quick-hours").fill("9");
    await pending;
    await valid("7");
    release();
    await p.waitForLoadState("networkidle");
    const after = await facts();
    verify(
      after.includes("182.56") &&
        after.includes("2,189") &&
        after.includes("缺51分") &&
        after.includes("上界仍能覆盖"),
      "7h contrast",
    );
    verify((await at(".ruler .excess").count()) === 1, "hatch excess");
    await at(".price-notes summary").click();
    await click(p, "decision-basis", "cap");
    await at('#quick-trial[data-result="valid"]').waitFor();
    verify((await facts()).includes("237.95"), "switch to cap");
    await click(p, "decision-basis", "budget");
    await at('#quick-trial[data-result="valid"]').waitFor();
    await at("#quick-hours").fill("");
    verify(
      (await at("#quick-state").innerText()).includes("上次有效") &&
        (await facts()).includes("182.56"),
      "invalid input retains flagged reading",
    );
    await click(p, "tab", 2);
    verify(
      (await at("#full-production").inputValue()) === "4",
      "invalid projection cannot carry stale value",
    );
    await click(p, "tab", 0);
    await valid("7");
    await click(p, "decision-plan");
    await at('#plan[data-result="valid"]').waitFor();
    verify(
      (await at("#full-production").inputValue()) === "7" &&
        (await at("#estimate-summary").innerText()).includes("182.56"),
      "transfer safe inputs as a draft",
    );
    p.once("dialog", (d) => d.accept());
    await click(p, "tab", 0);
    await click(p, "decision-restore");
    verify((await facts()) === initial, "restore saved benchmark");
    await choose("访谈字幕");
    verify(
      !(await at(".ruler").count()) &&
        (await facts()).includes("待核") &&
        (await facts()).includes("280"),
      "unit price is never a whole-project rate",
    );
    await choose("门店周报图表");
    verify(
      (await primary()).length === 1 &&
        (await primary())[0].includes("调整交付范围"),
      "capped budget suggests rescoping",
    );
    await choose("三家门店");
    verify(
      (await primary())[0].includes("预览客户报价单"),
      "ready recommends preview",
    );
    await valid("19");
    verify(
      (await primary())[0].includes("核对试算") &&
        !(await at(".task-banner [data-act=next]").isVisible()) &&
        !(await at(".project-context .good").isVisible()),
      "changed assumptions never impersonate the saved offer",
    );
    await click(p, "decision-restore");
    verify(
      (await primary())[0].includes("预览客户报价单"),
      "restore customer preview",
    );
    await click(p, "tab", 2);
    await click(p, "keep-trial");
    await choose("连锁门店");
    verify(
      (await at("#full-production").inputValue()) === "4",
      "opt-in continuous trial uses each project's hours",
    );
    await click(p, "keep-trial");
    await choose("合同字段");
    verify(
      await at("#quick-hours").isVisible(),
      "regular selection restores decision",
    );
    verify(
      startState === (await signature()),
      "copy, editing, calculation and project switching never advance the funnel",
    );
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [801, 740],
      [390, 844],
      [320, 680],
    ]) {
      await p.setViewportSize({ width, height });
      if (await at(".entry").first().isVisible()) await choose("连锁门店");
      await at("#quick-hours").waitFor();
      verify(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth === innerWidth &&
            document
              .querySelector(".lead-metrics strong")
              .getBoundingClientRect().bottom <= innerHeight,
        ),
        "decision fits " + width,
      );
    }
    verify(!errors.length, errors.join(","));
    console.log(
      "PASS decision -- 4h/7h, five stages, working copies, six viewports, CTA y=" +
        Math.round(pos.y),
    );
  } finally {
    await p.close();
    await stop(srv);
  }
};
