// v0.2.0 review B1/B2, C1–C4. Each group gets a clean, isolated demo.
const assert = require("node:assert/strict");
module.exports = async ({
  browser,
  start,
  stop,
  click,
  verify,
  state,
  submit,
  wait,
  field,
}) => {
  const server = await start("demo"),
    errors = [];
  let p;
  const page = async () => {
    if (p) await p.close();
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(4500);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(server.url);
    await p.locator(".entry").first().waitFor();
  };
  const choose = async (s) =>
    p.locator(".entry").filter({ hasText: s }).click();
  const chooseTab = async (n) => click(p, "tab", n);
  const values = async () =>
    p.locator("#create").evaluate((f) => Object.fromEntries(new FormData(f)));
  const send = async (id) =>
    p.locator("#" + id + " button[type=submit]").click();
  const input = (id, key) => p.locator("#" + id + " [name=" + key + "]");
  const gate = async (path) => {
    let unlock;
    const lock = new Promise((ok) => (unlock = ok));
    const arrived = p.waitForRequest((r) => r.url().endsWith("/api/" + path));
    await p.route(
      "**/api/" + path,
      async (r) => {
        await lock;
        await r.continue();
      },
      { times: 1 },
    );
    return { unlock, arrived };
  };
  try {
    await page();
    await click(p, "add");
    await field(p, "text").fill("求做音频字幕，预算4200元");
    await field(p, "source").fill("合成渠道");
    await field(p, "url").fill("https://example.test/orders/22");
    const original = await values();
    await send("create");
    await wait(p, "保存到清单");
    const old = await p.locator("#first-look").innerText();
    await click(p, "sample");
    await wait(p, "示例只供预览");
    verify(
      !(await p.locator("[data-act=save-new]").isVisible()),
      "isolated example is not writable",
    );
    verify(
      !(await p.locator("#sample-look").innerText()).includes("orders/22"),
      "no pasted URL",
    );
    await click(p, "from-example");
    assert.deepEqual(await values(), original);
    verify(
      (await p.locator("#first-look").innerText()) === old,
      "return to exact preview",
    );
    verify(
      (await state(p)).items.length === 12,
      "example leaves dashboard unchanged",
    );
    p.once("dialog", (d) => d.dismiss());
    await p.keyboard.press("Escape");
    verify(await p.locator("#create").isVisible(), "cancel discarding a draft");
    p.once("dialog", (d) => d.accept());
    await click(p, "close");
    await choose("连锁门店订单对账");
    await chooseTab(2);
    const prod = input("plan", "production");
    const q = await gate("preview");
    await prod.fill("7");
    await q.arrived;
    verify(
      await p.locator("#plan button[type=submit]").isDisabled(),
      "pending preview cannot be saved",
    );
    await click(p, "history");
    await wait(p, "项目历史版本");
    q.unlock();
    await click(p, "close");
    await wait(p, "182.56");
    verify(
      !(await p.locator("#estimate").innerText()).includes("263.7"),
      "closing history cannot leave stale metrics",
    );
    const later = await gate("preview");
    await prod.fill("5");
    await later.arrived;
    await prod.fill("4");
    await wait(p, "263.7");
    const received = p.waitForResponse((r) => r.url().endsWith("/api/preview"));
    later.unlock();
    await (await received).finished();
    verify(
      (await prod.inputValue()) === "4" &&
        (await p.locator("#estimate").innerText()).includes("263.7"),
      "latest changes win against out-of-order previews",
    );
    const btn = await gate("preview");
    await click(p, "suggest");
    await btn.arrived;
    await field(p, "price").fill("2311");
    btn.unlock();
    await p.waitForFunction(
      () => document.querySelector("#plan").dataset.result === "valid",
    );
    verify(
      (await field(p, "price").inputValue()) === "2311",
      "late reference cannot overwrite a manual edit",
    );
    await page();
    await chooseTab(3);
    const op = field(p, "op");
    await op.selectOption("replied");
    await input("stage", "reason").fill("样例回复");
    await op.selectOption("won");
    await input("stage", "reason").fill("样例成交");
    await op.selectOption("replied");
    verify(
      (await input("stage", "reason").inputValue()) === "样例回复",
      "reply survives a round trip",
    );
    let memo = input("memo", "note");
    await memo.fill("独立备忘");
    await submit(p, "memo");
    verify(
      (await input("stage", "reason").inputValue()) === "样例回复",
      "saving memo preserves progress draft",
    );
    await op.selectOption("won");
    verify(
      (await input("stage", "reason").inputValue()) === "样例成交",
      "separate unsent drafts",
    );
    await op.selectOption("replied");
    await memo.fill("第二份未存备忘");
    await submit(p, "stage");
    verify(
      (await memo.inputValue()) === "第二份未存备忘",
      "stage first preserves memo",
    );
    await page();
    await click(p, "page", "chart");
    await p.locator("#extra").locator("..").locator("summary").click();
    const ch = input("extra", "source"),
      hr = input("extra", "hours"),
      options = await ch.locator("option").allTextContents();
    await hr.fill("7.25");
    await ch.selectOption(options[1]);
    verify((await hr.inputValue()) !== "7.25", "no leaking across channels");
    await hr.fill("3.75");
    await submit(p, "extra");
    await ch.selectOption(options[0]);
    verify(
      (await hr.inputValue()) === "7.25",
      "channel A held while saving channel B",
    );
    await submit(p, "extra");
    verify(
      (await state(p)).stats.total.extra === 11,
      "channels not counted twice",
    );
    await page();
    await choose("连锁门店订单对账");
    await chooseTab(3);
    memo = input("memo", "note");
    const delayed = await gate("change");
    await memo.fill("第一次");
    await send("memo");
    await delayed.arrived;
    await memo.fill("第二次");
    delayed.unlock();
    await wait(p, "已保存到本机");
    verify(
      (await memo.inputValue()) === "第二次",
      "post-submit edits remain visible",
    );
    const stored = async () =>
      (await state(p)).items.find((r) => r.title === "连锁门店订单对账");
    verify((await stored()).note === "第一次", "only committed revision in DB");
    await submit(p, "memo");
    verify((await stored()).note === "第二次", "new revision can be saved");
    const writes = [];
    p.on("request", (r) => {
      if (r.url().endsWith("/api/change")) writes.push(1);
    });
    await p.route(
      "**/api/state",
      (r) => r.fulfill({ status: 503, json: { error: "模拟刷新失败" } }),
      { times: 1 },
    );
    await memo.fill("已写，列表延迟");
    await send("memo");
    await wait(p, "列表待刷新");
    await click(p, "retry-read");
    await p.locator("#notice").waitFor({ state: "hidden" });
    verify(
      writes.length === 1 && (await stored()).note === "已写，列表延迟",
      "retry after reload failure never posts twice",
    );
    await p.route(
      "**/api/change",
      async (r) => {
        await r.fetch();
        await r.abort("failed");
      },
      { times: 1 },
    );
    await memo.fill("已写，响应丢失");
    await send("memo");
    await wait(p, "尚未收到保存回执");
    await click(p, "retry-read");
    await p.locator("#notice").waitFor({ state: "hidden" });
    verify(
      writes.length === 2 && (await stored()).note === "已写，响应丢失",
      "lost acknowledgement recovered via read-only receipt",
    );
    await page();
    await choose("三家门店的月报");
    await chooseTab(1);
    await field(p, "niche").fill("把月报归入门店");
    await submit(p, "facts");
    const monthly = async () =>
      (await state(p)).items.find((r) => r.title === "三家门店的月报");
    verify(
      (await monthly()).plan?.price === 2600,
      "organizational tag does not void pricing",
    );
    await chooseTab(1);
    await field(p, "rights").fill("尚未取得授权");
    await submit(p, "facts");
    const flagged = await monthly();
    verify(
      !flagged.analysis.ready &&
        !flagged.analysis.robust &&
        flagged.analysis.checks.rights === "blocked",
      "contradictory free text is not approval",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS protected previews, receipts, sample, independent drafts, classified evidence",
    );
  } finally {
    await p?.close();
    await stop(server);
  }
};
