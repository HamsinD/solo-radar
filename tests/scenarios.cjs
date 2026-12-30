module.exports = async ({ browser, start, stop, verify, click, state }) => {
  const demo = await start("demo"),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  const n = (name) => p.locator("#plan [name=" + name + "]");
  const knob = p.getByRole("slider", { name: "调整制作工时" });
  const valid = () => p.waitForSelector("#plan[data-result=valid]");
  const row = (key) => p.locator(".price-grid [data-option=" + key + "]");
  const inside = async () =>
    p.locator("#plan").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  const clean = async () =>
    await p
      .locator("#plan")
      .evaluate(
        (form) =>
          new FormData(form).has("production") &&
          ![...new FormData(form).keys()].some((key) =>
            /hours-slider|range/.test(key),
          ),
      );
  try {
    await p.goto(demo.url);
    await p.locator(".entry").first().waitFor();
    const d = await state(p),
      lead = d.items.find((x) => x.title === "连锁门店订单对账"),
      cap = d.items.find((x) => x.title === "门店周报图表");
    await click(p, "open", lead.id);
    await click(p, "tab", 2);
    verify(!(await knob.isVisible()), "slider is optional");
    await p.locator(".work-slider summary").click();
    await knob.waitFor();
    verify(
      (await knob.inputValue()) === (await n("production").inputValue()) &&
        (await clean()),
      "single named field",
    );
    await knob.focus();
    await knob.press("ArrowRight");
    await valid();
    verify(
      (await n("production").inputValue()) === "4.01" &&
        (await knob.evaluate((el) => el === document.activeElement)),
      "keyboard slider retains focus",
    );
    await click(p, "adjust-time", "0.5");
    await valid();
    verify((await knob.inputValue()) === "4.51", "stepper preserves decimal");
    await click(p, "adjust-time", "restore");
    await valid();
    verify((await knob.inputValue()) === "4", "slider restoration");
    await n("production").fill("7");
    await valid();
    verify(
      (await knob.inputValue()) === "7" &&
        (await knob.getAttribute("aria-valuetext")).includes("7 小时"),
      "field to slider",
    );
    for (const [key, rate] of [
      ["budget", "182.56"],
      ["floor", "200.01"],
      ["rounded", "201.03"],
      ["cap", "237.95"],
    ])
      verify(
        (await row(key).locator(".offer-rate").innerText()).includes(rate),
        key + " reserve rate",
      );
    verify(
      (await row("budget").innerText()).includes("预留不足") &&
        !(await row("floor").innerText()).includes("低于目标"),
      "threshold risk by scenario",
    );
    verify(!(await n("price").inputValue()), "rounding cannot prefill a quote");
    await click(p, "adopt-price", "rounded");
    await p.waitForFunction(
      () => document.querySelector("#plan [name=price]").value === "2200",
    );
    await valid();
    verify(
      (await n("price").inputValue()) === "2200" &&
        (await row("quote").innerText()).includes("2,200"),
      "adopt round option as draft",
    );
    for (const width of [1440, 1191, 1024, 801, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 824 });
      verify(await inside(), "comparison fits " + width);
      verify(
        await p.locator(".compare-prices").evaluate((table) => {
          const rect = (selector) =>
            document.querySelector(selector).getBoundingClientRect();
          return (
            table.getBoundingClientRect().top >=
              Math.max(
                rect(".trial-controls").bottom,
                rect(".quote-core").bottom,
              ) -
                1 && rect(".offer-row th").width >= 100
          );
        }),
        "separate rows for trial and amounts at " + width,
      );
      const targets = p.locator(".price-grid button");
      verify(
        await targets.evaluateAll((els) =>
          els.every((el) => el.getBoundingClientRect().height >= 44),
        ),
        "large table controls " + width,
      );
    }
    await knob.press("End");
    await valid();
    verify((await n("production").inputValue()) === "8", "keyboard end");
    await n("production").fill("14.27");
    await valid();
    verify(
      (await knob.inputValue()) === "14.27" &&
        Number(await knob.getAttribute("max")) > 14.27,
      "typed hours extend slider without clipping",
    );
    await n("production").fill("");
    await p.waitForSelector("#plan[data-result=invalid]");
    verify(
      (await n("production").inputValue()) === "" &&
        (await p.locator("#estimate[inert] .price-grid").count()) === 1,
      "clearing keeps stale table and empty field",
    );
    await knob.press("ArrowLeft");
    await valid();
    verify(
      (await n("production").inputValue()) === "14.26",
      "slider repairs invalid field",
    );
    const current = (await state(p)).items.find((x) => x.id === lead.id);
    verify(
      current.v === lead.v && current.quotes.length === lead.quotes.length,
      "no automatic persistence",
    );
    p.on("dialog", (dialog) => dialog.accept());
    await p.goto("about:blank");
    await p.goto(demo.url + "/#project/" + cap.id + "/trial");
    await valid();
    verify(
      !(await n("price").inputValue()) &&
        !(await row("rounded").count()) &&
        !(await row("floor").locator("button").count()),
      "no inflated ceiling suggestion",
    );
    verify(
      (await p.locator(".compare-prices").innerText()).includes("仅给上限"),
      "ceiling warning",
    );
    verify(!errors.length, JSON.stringify(errors));
  } finally {
    await p.close();
    await stop(demo);
  }
};
