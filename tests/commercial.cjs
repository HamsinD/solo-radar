const fs = require("node:fs");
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
  const server = await start("demo");
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5100);
  const input = (name, value) =>
    p.fill("#client-editor [name=" + name + "]", value);
  const press = (name) => click(p, "client-" + name);
  const project = async () =>
    (await state(p)).items.find((x) => x.title === "三家门店的月报");
  const terms = async () => {
    await input("term", "五个工作日");
    await input("payment", "验收后付款");
    await input("revisions", "一轮调整");
    await input("acceptance", "按样表核对");
    await p.click("#client-editor button[type=submit]");
    await p.waitForSelector("#quote-sheet");
  };
  const capture = async (s) => {
    const event = p.waitForEvent("download");
    await press(s);
    const download = await event;
    const data = fs.readFileSync(await download.path(), "utf8");
    await download.delete();
    return data;
  };
  try {
    await p.goto(server.url);
    await p.locator(".entry").filter({ hasText: "三家门店的月报" }).click();
    const original = await project();
    await click(p, "tab", 2);
    await press("create");
    verify(
      (await p.innerText("#client-check")).includes("交付周期") &&
        (await p.innerText("#client-check")).includes("付款约定"),
      "offer explains the missing public terms",
    );
    await press("append");
    await p.locator("[name=delivery]").nth(1).fill("含年度归档");
    await p.locator("#offer-options [name=price]").nth(1).fill("3100");
    await terms();
    const termWarning = "交付范围与交付周期";
    verify(
      (await p.innerText("#outgoing")).includes(termWarning),
      "three days versus five working days",
    );
    await input("term", "3天内");
    await p.click("#client-editor button[type=submit]");
    await p.waitForSelector("#quote-sheet");
    verify(
      !(await p.innerText("#outgoing")).includes(termWarning),
      "equivalent Chinese and numeric periods",
    );
    await terms();
    const check = await p.innerText("#quote-sheet");
    verify(!check.includes(termWarning), "timing warning is private");
    verify(
      check.includes("¥2,600") &&
        check.includes("¥3,100") &&
        check.includes("任选其一"),
      "alternative prices",
    );
    verify(
      !/预留|扣费|成本|时薪|备忘|转介绍/.test(check),
      "no internal values",
    );
    verify(
      !(await p.locator("[data-act=client-sent]").count()),
      "alternate prices do not masquerade as one registered quote",
    );
    const md = await capture("md");
    verify(
      md.includes("含年度归档") &&
        !md.includes("时薪") &&
        !md.includes(termWarning),
      "safe markdown",
    );
    for (const width of [320, 390, 1440]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p
          .locator("#modal")
          .evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        "quote dialog " + width,
      );
    }
    await p.emulateMedia({ media: "print" });
    verify(
      !(await p.locator("#main").isVisible()) &&
        !(await p.locator("#client-editor").isVisible()) &&
        (await p.locator("#quote-sheet").isVisible()),
      "print isolates allowed fields",
    );
    const pdf = await p.pdf({ preferCSSPageSize: true });
    verify(
      pdf.length > 5000 &&
        (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length === 1,
      "single-page pdf",
    );
    await p.emulateMedia({ media: "screen" });
    await input("payment", "直接成本 2600 元");
    verify(!(await p.locator("#outgoing").isVisible()), "invalidate on edit");
    await p.emulateMedia({ media: "print" });
    verify(
      !(await p.locator("#main").isVisible()) &&
        !(await p.locator("#quote-sheet").count()) &&
        !(await p.locator("#client-editor").isVisible()),
      "invalidated preview cannot print a private draft",
    );
    await p.emulateMedia({ media: "screen" });
    await p.click("#client-editor [type=submit]");
    await p
      .getByText(/对外内容含/)
      .first()
      .waitFor();
    p.once("dialog", (d) => d.accept());
    await click(p, "close");
    verify((await project()).v === original.v, "no implicit quote or write");
    await click(p, "tab", 0);
    await press("create");
    await p.waitForSelector("#offer-outline");
    const outline = await p.innerText("#offer-outline");
    verify(
      outline.includes("待约定") &&
        outline.includes("¥2,600") &&
        !/时薪|成本|预留|备忘/.test(outline) &&
        !(await p.locator("#quote-sheet,[data-act=client-sent]").count()),
      "partial offer exposes only public fields and no export",
    );
    await press("fill");
    verify(
      await p
        .locator("#client-editor [name=term]")
        .evaluate((el) => document.activeElement === el),
      "focus first missing agreement",
    );
    const initialScope = await p.inputValue("#client-editor [name=delivery]");
    await input("price", "2350");
    verify(
      !(await p.locator("#offer-outline").count()),
      "any change invalidates the working outline",
    );
    await terms();
    verify(
      !(await p.locator("[data-act=client-sent]").count()),
      "changed price cannot register the old version",
    );
    await input("price", "2600");
    await input("delivery", "不同的交付范围");
    await terms();
    verify(
      !(await p.locator("[data-act=client-sent]").count()),
      "changed scope cannot register the old version",
    );
    await input("delivery", initialScope);
    await terms();
    await press("sent");
    await p.waitForSelector(".sent-review");
    verify(
      (await project()).v === original.v &&
        (await p.inputValue("#stage [name=op]")) === "quoted" &&
        (await p.innerText(".sent-review")).includes("第 1 版 · ¥2,600"),
      "handoff is a draft showing the exact saved offer",
    );
    await p.click(".sent-review summary");
    verify(
      (await p.innerText(".sent-review")).includes("验收后付款"),
      "confirming user can re-read the actual public draft",
    );
    await submit(p, "stage");
    verify(
      (await project()).quotes.length === 1 &&
        (await p.innerText(".track-log")).includes("已发第 1 版 · ¥2,600"),
      "only confirmation registers a quote and adds a timeline entry",
    );
    await p.selectOption("#stage [name=op]", "won");
    await p.fill("#stage [name=reason]", "确认");
    await submit(p, "stage");
    await press("amend");
    await input("scope", "两份数据归档");
    await input("hours", "2");
    await p.waitForSelector("#delta-estimate .metrics");
    await press("floor");
    verify(
      Number(await p.inputValue("#client-editor [name=amount]")) >= 445,
      "floor includes fee",
    );
    await input("amount", "600");
    await terms();
    verify(
      (await p.innerText("#quote-sheet")).includes("¥3,200"),
      "revised total",
    );
    await p.fill("[name=agreement]", "合成确认变更");
    await press("record");
    verify(!(await project()).extras, "no approval, no amendment");
    await p.check("[name=agreed]");
    await competingEdit(p, await project());
    await press("record");
    await p.click(".editor-conflict button");
    verify(
      (await p.inputValue("#client-editor [name=scope]")) === "两份数据归档" &&
        !(await p.locator("#quote-sheet").count()),
      "rebase hides stale output, preserves scope",
    );
    await input("reserve", "0.25");
    await terms();
    verify(
      (await p.inputValue("[name=agreement]")) === "合成确认变更" &&
        !(await p.isChecked("[name=agreed]")),
      "new preview preserves private reason only",
    );
    await p.check("[name=agreed]");
    await press("record");
    await p.waitForSelector("#client-editor", { state: "detached" });
    verify(
      (await project()).note === "另一个窗口已核实",
      "does not overwrite the latest note",
    );
    const revised = await project();
    verify(
      revised.extras.length === 1 &&
        revised.sale.amount === 3200 &&
        revised.quotes[0].plan.price === 2600,
      "amended, original unchanged",
    );
    verify(
      (await p.innerText(".track-log")).includes("确认增项 · ¥600") &&
        (await p.innerText(".work-gauge")).includes(
          "计划 8小时 · 预留 1小时15分",
        ),
      "amended work and its reserve appear once on the live scale",
    );
    await click(p, "page", "chart");
    await press("compare");
    await click(p, "client-group", "客户");
    verify(
      (await p.innerText("#breakdown")).includes("未区分"),
      "no customer guess",
    );
    await click(p, "close");
    await press("csv");
    const text = await capture("download");
    verify(
      text.startsWith("\ufeff") &&
        !text.includes("门店") &&
        text.trim().split("\n").length === 4,
      "export settlement only",
    );
    verify(errors.length === 0, errors.join(","));
  } finally {
    await p.close();
    await stop(server);
  }
};
