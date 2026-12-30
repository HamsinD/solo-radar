module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  submit,
}) => {
  const demo = await start("demo"),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5800);
  try {
    await p.goto(demo.url);
    await p.waitForSelector(".daily");
    const d = await state(p),
      first = d.items.find((x) => x.title === "连锁门店订单对账");
    verify(
      (await p.locator(".pulse-count").count()) === 4,
      "four action metrics",
    );
    await click(p, "daily", "今日新发现");
    verify(
      (await p.locator(".entry").count()) === d.items.length,
      "today includes imports",
    );
    await click(p, "daily", "推荐报价");
    verify((await p.locator(".entry").count()) === 1, "robust inbox");
    await click(p, "daily", "优先询问");
    await p.locator("#search").fill("门店订单");
    verify(
      !(await p.locator(".pulse-count[aria-pressed=true]").count()),
      "filtered subset is not the full action queue",
    );
    await p.locator("#search").fill("");
    verify(
      (await p.locator(".pulse-count[aria-pressed=true]").count()) === 1,
      "clear search restores action queue",
    );
    await click(p, "open", first.id);
    const text = await p.locator(".lead-metrics").innerText();
    verify(
      text.includes("263.70") &&
        text.includes("1,523") &&
        text.includes("余2时9分"),
      "first view includes reserve",
    );
    await p.locator("#tab-2").click();
    await click(p, "adopt-price", "cap");
    await p.waitForFunction(
      () => document.querySelector("#plan [name=price]").value === "2600",
    );
    verify(
      (await state(p)).items.find((x) => x.id === first.id).v === first.v,
      "no quote or plan written",
    );
    await p.locator("#plan [name=production]").fill("7");
    await p.waitForFunction(() =>
      document
        .querySelector(".offer-row.price-risk")
        ?.innerText.includes("182.56"),
    );
    verify(
      (await p.locator(".compare-prices").innerText()).includes("2,189"),
      "repriced after scope changes",
    );
    await p.setViewportSize({ width: 390, height: 844 });
    verify(
      (await p.locator("#plan [name=price]").inputValue()) === "2600",
      "resize keeps draft",
    );
    const plan = (key) => p.locator("#plan [name=" + key + "]");
    const valid = () => p.waitForSelector("#plan[data-result=valid]");
    await plan("price").fill("4000");
    await plan("basis").fill("需保留的测算依据");
    await valid();
    await p.locator("#scenarios summary").click();
    verify(
      (await p.locator("#scenarios").innerText()).includes(
        "拟报价超过买方上限",
      ) &&
        (await p.locator("#scenarios .scenario-hour.danger-text").count()) ===
          3,
      "out-of-budget basis is flagged beside scope options",
    );
    const reject = () => p.waitForEvent("dialog").then((d) => d.dismiss());
    await Promise.all([reject(), click(p, "scenario", "smaller")]);
    verify(
      (await plan("basis").inputValue()) === "需保留的测算依据" &&
        (await plan("rework").inputValue()) === "0.75",
      "reject scope change preserves draft",
    );
    await plan("price").fill("198");
    await plan("production").fill("1.01");
    for (const key of [
      "cost",
      "reserve",
      "meeting",
      "acquisition",
      "fee",
      "rework",
    ])
      await plan(key).fill("0");
    await valid();
    verify(
      (await p.locator("#estimate-summary").innerText()).includes(
        "缺1分12秒",
      ) && (await p.locator("#scenarios").innerText()).includes("低于目标"),
      "fractional deficit retained and low rate identified",
    );
    await p.setViewportSize({ width: 320, height: 700 });
    verify(
      await p
        .locator("#plan")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "comparison reflows on narrow screens",
    );
    const accept = (dlg) => dlg.accept();
    p.once("dialog", accept);
    await p.goto(demo.url);
    p.off("dialog", accept);
    await click(p, "open", first.id);
    await click(p, "shift", 1);
    verify(
      (await p.locator("#detail").getAttribute("data-id")) !== first.id,
      "quick switch",
    );
    await click(p, "shift", -1);
    verify(
      (await p.locator("#detail").getAttribute("data-id")) === first.id,
      "switch back",
    );
    await click(p, "later");
    await p.locator("[data-act=choose-date]").last().click();
    verify(
      (await p.locator("[data-act=choose-date][aria-pressed=true]").count()) ===
        1,
      "selected follow-up date",
    );
    const chosen = await p.locator("#defer [name=next]").inputValue();
    await Promise.all([reject(), p.keyboard.press("Escape")]);
    verify(
      (await p.locator("#defer").isVisible()) &&
        (await p.locator("#defer [name=next]").inputValue()) === chosen,
      "keep unsaved follow-up date on cancelled close",
    );
    const next = await p.locator("#defer [name=next]").inputValue();
    await submit(p, "defer");
    await p.waitForSelector("#defer", { state: "detached" });
    const after = (await state(p)).items.find((x) => x.id === first.id);
    verify(
      next > d.today &&
        after.next === next &&
        after.stage === first.stage &&
        after.note === first.note &&
        after.v === first.v + 1,
      "only next date changed",
    );
    verify(!errors.length, JSON.stringify(errors));
  } finally {
    await p.close();
    await stop(demo);
  }
};
