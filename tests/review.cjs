// Regression probes for state transitions found in the independent review.
module.exports = async ({ browser, start, stop, click, verify, state }) => {
  const srv = await start("fixture"),
    p = await browser.newPage(),
    L = (s) => p.locator(s),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5500);
  try {
    await p.goto(srv.url);
    await click(p, "sr-service", "");
    for (const [key, value] of Object.entries({
      name: "新表清洗",
      words: "清洗月表",
      production: "3",
      cost: "30",
    }))
      await L("#service-edit [name=" + key + "]").fill(value);
    await p.route(
      "**/api/settings",
      async (r) => {
        const res = await r.fetch();
        verify(res.ok(), "service was committed");
        await r.abort("failed");
      },
      { times: 1 },
    );
    await L("#service-edit [type=submit]").click();
    await L("#notice [data-act=retry-read]").waitFor();
    verify(
      await L("#service-edit").evaluate((e) => e.inert),
      "no second edit while checking a missing receipt",
    );
    await click(p, "retry-read");
    await L("#modal").waitFor({ state: "hidden" });
    verify(
      Object.values((await state(p)).services).filter(
        (s) => s.name === "新表清洗",
      ).length === 1,
      "reconcile once",
    );
    await click(p, "lib-home");
    await click(p, "lib-example", "sheets");
    await L(".lib-diff").waitFor();
    await p.route(
      "**/api/library-save",
      (r) => r.fulfill({ status: 409, json: { error: "预览已过期" } }),
      { times: 1 },
    );
    await click(p, "lib-apply");
    await L("#lib .setting-conflict").waitFor();
    verify(
      (await L("[data-act=lib-apply]").isDisabled()) &&
        (await L(".lib-diff").isVisible()),
      "keep stale preview and prevent blind confirmation",
    );
    await click(p, "close");
    await click(p, "add");
    await L("#create textarea").fill(
      "求开发订单Excel对账表，预算低于2000元，不要求无限修改。",
    );
    await L("#create [type=submit]").click();
    await click(p, "save-new");
    await L("#detail .subject-line h2").waitFor();
    await click(p, "tab", "1");
    await L("#facts [name=kind]").selectOption("上限");
    verify(await L("#facts [name=strict]").isChecked(), "strict cap in editor");
    await L("#facts [name=proof]").fill("预算低于2000元");
    await L("#facts [type=submit]").click();
    await p.waitForFunction(() =>
      document
        .querySelector("#detail [data-act=history]")
        ?.textContent.includes("v2"),
    );
    const x = (await state(p)).items[0];
    verify(
      x.facts.budget.strict && x.analysis.calc.ceilingPrice === 1999.99,
      "strict cap after review",
    );
    verify(errors.length === 0, JSON.stringify(errors));
  } finally {
    await p.close();
    await stop(srv);
  }
};
