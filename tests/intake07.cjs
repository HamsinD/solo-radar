// No personal data or external calls. The fixture uses an ephemeral store.
module.exports = async ({ browser, start, stop, click, state, verify }) => {
  const srv = await start("fixture");
  const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  const errors = [];
  p.setDefaultTimeout(6500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(srv.url)) errors.push("unexpected origin");
  });
  const go = (k, v) => click(p, k, v),
    L = (s) => p.locator(s);
  const closed = () => L("dialog").waitFor({ state: "hidden" });
  const analyze = async () => {
    await L("#create button[type=submit]").click();
    await L("#intake-title").waitFor();
  };
  try {
    await p.goto(srv.url);
    await L(".start-here").waitFor();
    await go("lib-home");
    await go("lib-example", "video");
    await go("lib-apply");
    await closed();
    await L(".pack-undo").waitFor();
    const imported = await state(p);
    verify(Object.keys(imported.radar.services).length === 1, "local import");
    p.once("dialog", (d) => d.dismiss());
    await go("lib-quick-undo");
    verify(
      (await state(p)).radar.v === imported.radar.v,
      "cancel undo has no effect",
    );
    p.once("dialog", (d) => d.accept());
    await go("lib-quick-undo");
    await L(".pack-undo").waitFor({ state: "detached" });
    verify(!Object.keys((await state(p)).radar.services).length, "direct undo");
    await L("[data-sid=sheets] [name=enabled]").check();
    await go("welcome-preview");
    const raw =
      "联系人：夏小风，家住花语路8号，找人开发微信小程序，预算5000元。";
    const input = L("#create [name=text]"),
      title = L("#create [name=title]");
    await input.fill(raw);
    await L("#create [name=url]").fill("https://order.example.test/my?id=44");
    await analyze();
    const reviewed = await L(".intake-review").innerText();
    verify(
      reviewed.includes("已隐藏 2 处") &&
        reviewed.includes("找人开发微信小程序") &&
        !/夏小风|花语路|id=44/.test(reviewed),
      "masked preview and count",
    );
    verify(
      (await input.inputValue()) === raw && !(await state(p)).items.length,
      "editable source, no writes",
    );
    await go("sample");
    await go("from-example");
    verify(
      (await input.inputValue()) === raw && (await title.inputValue()) === "",
      "sample does not replace paste",
    );
    await go("custom-title");
    verify(
      (await title.evaluate((el) => el === document.activeElement)) &&
        !(await L("[data-act=save-new]").count()),
      "invalidate preview and edit",
    );
    await title.fill("测试门店预约");
    await analyze();
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 850 });
      verify(
        await L("dialog").evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
        "paste fits " + width,
      );
    }
    await go("save-new");
    await closed();
    const after = await state(p);
    verify(
      after.items.length === 1 &&
        after.items[0].title === "测试门店预约" &&
        !/夏小风|花语路|id=44/.test(JSON.stringify(after.items[0])),
      "only reviewed values stored",
    );
    await go("page", "plug");
    await go("privacy-inspect");
    await L("#privacy-review [role=status]")
      .filter({ hasText: "检查完成" })
      .waitFor();
    verify(
      (await L("#privacy-review").innerText()).includes("0 个版本疑似有残留"),
      "clean history",
    );
    await go("close");
    await p.route("**/api/privacy", (r) =>
      r.fulfill({
        json: {
          hits: [
            {
              id: after.items[0].id,
              v: 1,
              fields: ["委托"],
              kinds: { 地址: 1 },
              count: 1,
            },
          ],
          checked: 1,
          end: 1,
          after: 1,
          more: false,
        },
      }),
    );
    await go("privacy-inspect");
    await L("[data-act=privacy-find]").waitFor();
    verify(
      !(await L("#privacy-review").innerText()).includes("测试门店预约"),
      "mocked legacy result uses only project ID",
    );
    await go("privacy-find");
    await closed();
    await L('#detail[data-id="' + after.items[0].id + '"]').waitFor();
    verify((await state(p)).items[0].v === 1, "location only");
    const target = after.items[0].id;
    const saved = await p.evaluate(async (id) => {
      const r = await fetch("/api/change", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Solo": document.querySelector("meta[name=solo]").content,
        },
        body: JSON.stringify({
          id,
          v: 1,
          op: "facts",
          facts: {
            service: "mini",
            role: "买方",
            buyer: "有明确委托记录",
            budget: { kind: "单价", proof: "按期计费" },
          },
        }),
      });
      return r.ok;
    }, target);
    verify(saved, "synthetic evidence for all rule hints");
    await p.reload();
    await go("lib-learn");
    const option = L("#lib [name=learn-field]");
    for (const [val, hint] of [
      ["service", "方向规则"],
      ["budget", "预算规则"],
      ["role", "身份规则"],
    ]) {
      await option.selectOption(val);
      verify(
        (await L("#learn-hint").textContent()).includes(hint),
        "guidance for " + val,
      );
    }
    verify(!errors.length, JSON.stringify(errors));
  } finally {
    await p.close();
    await stop(srv);
  }
};
