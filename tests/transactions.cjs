// Exercise the browser's recovery path after an isolated successful POST
// loses its response, or the separate read of the new state fails.
const assert = require("node:assert/strict");
module.exports = async ({
  browser,
  start,
  stop,
  click,
  verify,
  state,
  wait,
  field,
  submit,
}) => {
  const server = await start("demo"),
    p = await browser.newPage({ viewport: { width: 1440, height: 910 } });
  const errors = [];
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => errors.push(e.message));
  let writes = 0,
    histories = 0;
  p.on("request", (r) => {
    if (r.method() !== "POST") return;
    if (r.url().endsWith("/api/history")) histories++;
    else if (!r.url().endsWith("/api/preview")) writes++;
  });
  const save = async (id, endpoint, mode = "ack") => {
    const previous = writes;
    if (mode === "ack") {
      await p.route(
        "**/api/" + endpoint,
        async (r) => {
          const res = await r.fetch();
          assert.equal(res.status(), 200);
          await r.abort("failed");
        },
        { times: 1 },
      );
    } else {
      await p.route(
        "**/api/state",
        (r) => r.fulfill({ status: 503, json: { error: "读取中断" } }),
        { times: 1 },
      );
    }
    await p.locator("#" + id + " [type=submit]").click();
    await wait(p, mode === "ack" ? "尚未收到保存回执" : "已保存，列表待刷新");
    await click(p, "retry-read");
    await p
      .locator("#notice [data-act=retry-read]")
      .waitFor({ state: "hidden" });
    verify(writes === previous + 1, endpoint + " retry only reads");
  };
  try {
    await p.goto(server.url);
    await p.locator(".entry").filter({ hasText: "三家门店的月报" }).click();
    await click(p, "next");
    await save("stage", "change");
    const monthly = async () =>
      (await state(p)).items.find((r) => r.title === "三家门店的月报");
    verify((await monthly()).quotes.length === 1, "one sent quote");
    await field(p, "op").selectOption("won");
    await field(p, "amount").fill("2300");
    p.once("dialog", (d) => d.dismiss());
    await field(p, "quote").selectOption("0");
    verify(
      (await field(p, "amount").inputValue()) === "2300" &&
        (await field(p, "quote").inputValue()) === "1",
      "protect amended sale price",
    );
    await field(p, "amount").fill("2600");
    await field(p, "reason").fill("合成确认");
    await save("stage", "change", "read");
    verify(
      (await monthly()).stage === "won",
      "confirmed sale survives reload error",
    );
    for (const [k, v] of Object.entries({
      amount: 2600,
      production: 5,
      rework: 1,
      meeting: 1,
      acquisition: 1,
      cost: 40,
      fee: 10,
      reason: "合成收款",
    }))
      await field(p, k).fill(String(v));
    await save("stage", "change");
    let s = await state(p);
    verify(
      s.stats.total.settled === 4 && s.stats.total.net === 7400,
      "one payment after lost ack",
    );
    await click(p, "page", "map");
    await field(p, "target").fill("250");
    await save("profile", "profile");
    verify((await state(p)).profile.target === 250, "profile version retained");
    await click(p, "page", "chart");
    await p.locator("#extra").locator("..").locator("summary").click();
    await field(p, "hours").fill("2.5");
    await save("extra", "track", "read");
    verify(
      (await state(p)).stats.total.extra === 2.5,
      "extra hours saved once",
    );
    await click(p, "page", "plug");
    await p.locator("input[type=file]").setInputFiles({
      name: "orders.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("text,source\n需要汇总多份台账预算5000元,合成导入\n"),
    });
    await save("import", "import");
    verify(
      (await state(p)).items.length === 13,
      "import acknowledged after dropped response",
    );
    await click(p, "page", "desk");
    await p.locator(".entry").filter({ hasText: "连锁门店订单对账" }).click();
    await click(p, "tab", 3);
    await field(p, "note").fill("未到达服务器的备注");
    const previous = writes;
    await p.route("**/api/change", (r) => r.abort("failed"), { times: 1 });
    await p.locator("#memo [type=submit]").click();
    await wait(p, "尚未收到保存回执");
    await click(p, "inspect-write");
    await wait(p, "最新版本");
    verify(
      histories === 1 &&
        (await p.locator(".receipt-history .revision").count()) > 0,
      "unconfirmed write includes history",
    );
    p.once("dialog", (d) => d.accept());
    await click(p, "release-write");
    verify(
      writes === previous + 1 &&
        (await field(p, "note").inputValue()) === "未到达服务器的备注" &&
        (await state(p)).items.every((x) => x.note !== "未到达服务器的备注"),
      "unconfirmed operation not silently resubmitted",
    );
    await submit(p, "memo");
    verify(writes === previous + 2, "explicit fresh write");
    assert.deepEqual(errors, []);
    console.log(
      "PASS post-write recovery for offers, sales, settlements, skills, time, imports and unresolved writes",
    );
  } finally {
    await p.close();
    await stop(server);
  }
};
