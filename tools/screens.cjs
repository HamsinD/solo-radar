// Recreate illustrated guide screens. Only a newly spawned, offline demo is accepted.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
const en = process.argv.includes("--en");
const word = (zh, english) => (en ? english : zh);
const directory = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "solo-screens-"),
);
async function run() {
  const server = spawn(
    process.env.PYTHON || "python3",
    [
      "-X",
      "utf8",
      "-B",
      "-m",
      "soloradar",
      "demo",
      "--port",
      "0",
      "--lang",
      word("zh", "en"),
    ],
    { cwd: root, stdio: ["ignore", "pipe", "inherit"] },
  );
  let b;
  try {
    const first = String((await once(server.stdout, "data"))[0]);
    const url = first.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert(url && first.includes(word("合成数据", "Temporary data")));
    b = await chromium.launch(
      process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: "chromium" },
    );
    const p = await b.newPage({
      viewport: { width: 1360, height: 850 },
      reducedMotion: "reduce",
      locale: word("zh-CN", "en-US"),
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.name));
    p.setDefaultTimeout(6500);
    await p.route("**/*", (r) => {
      if (new URL(r.request().url()).origin === url) return r.continue();
      errors.push("unexpected request");
      return r.abort();
    });
    const at = (s) => p.locator(s);
    const select = (name) =>
      at(".entry").filter({ hasText: name }).first().click();
    async function cap(name, selector) {
      await p.mouse.move(0, 0);
      await p.evaluate(async () => {
        await document.fonts.ready;
        document.activeElement?.blur();
        window.scrollTo(0, 0);
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      });
      const opts = {
        animations: "disabled",
        caret: "hide",
        path: path.join(directory, name + ".png"),
      };
      if (en) {
        const region = selector ? at(selector) : at("body");
        const copy = (await region.innerText()).replaceAll("中文", "");
        assert(
          !/[一-龥]/.test(copy),
          "Unexpected system copy · " +
            name +
            " " +
            (copy.match(/.{0,12}[一-龥].{0,12}/g) || []).slice(0, 4).join(", "),
        );
      }
      if (selector) await at(selector).screenshot(opts);
      else await p.screenshot(opts);
      console.log(name, selector || "page");
    }
    console.log(directory);
    await p.goto(url + (en ? "/?lang=en" : ""));
    await at(".letter").waitFor();
    await cap("decision");
    await cap("ask", "#detail");
    await at("#quick-hours").fill("7");
    await at('#quick-trial[data-result="valid"]').waitFor();
    assert((await at("#quick-values").innerText()).includes("182.56"));
    await cap("change");
    await cap("risk", "#detail");
    await at("[data-act=decision-restore]").click();
    await at(".letter [data-act=reply]").click();
    await at("#reply-words").fill(
      word(
        "周五只交可复用的模板。每周由门店自己操作。",
        "Just the reusable template by Friday. Our stores will run it every week.",
      ),
    );
    await at("[data-review-key=scope]").click();
    await cap("reply", "#detail");
    await at("[data-review-command=check]").click();
    await cap("evidence", "#detail");
    await at("#tab-0").click();
    await select(word("三家门店", "Monthly report"));
    await at("[data-act=client-create]").click();
    await at("#offer-outline").waitFor();
    for (const [key, value] of Object.entries({
      term: word("三天内", "Within 3 days"),
      payment: word("验收后付款", "Payment upon acceptance"),
      revisions: word("一轮调整", "One round of revisions"),
      acceptance: word(
        "按样表逐店核对订单笔数和退款金额",
        "Match order counts and refunds to the sample for each store.",
      ),
    }))
      await at("#client-editor [name=" + key + "]").fill(value);
    await at("#client-editor button[type=submit]").click();
    await at("#quote-sheet").waitFor();
    assert(
      !/时薪|成本|预留|备忘|hourly|costs?|buffer|private|internal/i.test(
        await at("#quote-sheet").innerText(),
      ),
    );
    await cap("quote", "#quote-sheet");
    await p.goto("about:blank");
    await p.goto(url + (en ? "/?lang=en" : ""));
    await at("[data-act=page][data-val=chart]").first().click();
    await at(".trend-panel").waitFor();
    await cap("review");
    await at(".estimate-finding [data-trend-service]").first().click();
    await at(".claim-item").first().waitFor();
    await cap("actual", ".trend-panel");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto("about:blank");
    await p.goto(url + (en ? "/?lang=en" : ""));
    await select(word("连锁门店", "Chain store"));
    await at("#quick-hours").waitFor();
    await cap("phone");
    assert.deepEqual(errors, []);
  } finally {
    await b?.close();
    if (server.exitCode === null) server.kill();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
