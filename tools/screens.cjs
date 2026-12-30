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
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto("about:blank");
    await p.goto(url + (en ? "/?lang=en" : ""));
    await select(word("连锁门店", "Chain store"));
    await at("#quick-hours").waitFor();
    await cap("phone");
    await p.setViewportSize({ width: 1360, height: 850 });
    // Keep the same synthetic brief from first question to payment. This
    // server is a new demo process. Use its ordinary, versioned save path.
    const title = word("连锁门店订单对账", "Chain store order reconciliation");
    const scope = word(
      "合并 12 份表格，交付每周可复用的对账模板",
      "A reusable weekly reconciliation template for 12 spreadsheets",
    );
    const acceptance = word(
      "逐店核对订单笔数和退款合计，结果与样表一致",
      "Order counts and refund totals match the sample for each store.",
    );
    async function record(changes) {
      return p.evaluate(
        async ({ title, changes }) => {
          const headers = {
            "X-Solo": document.querySelector("meta[name=solo]").content,
            "Content-Type": "application/json",
          };
          const state = await (await fetch("/api/state", { headers })).json();
          let row = state.items.find((x) => x.title === title);
          for (const change of changes) {
            const response = await fetch("/api/change", {
              method: "POST",
              headers,
              body: JSON.stringify({
                id: row.id,
                v: row.v,
                ...change,
                ...(change.op === "settled" ? { on: state.today } : {}),
              }),
            });
            row = await response.json();
            if (!response.ok) throw new Error(row.error);
          }
          return row;
        },
        { title, changes },
      );
    }
    const project = await record([
      {
        op: "replied",
        reason: word("确认模板范围", "Template scope confirmed"),
      },
      {
        op: "facts",
        facts: {
          role: "买方",
          buyer: word("合成门店采购需求", "Fictional retail client"),
          service: "sheets",
          budget: {
            kind: "区间",
            low: 2000,
            high: 2600,
            proof: word("已核对首期预算", "Initial budget confirmed"),
          },
          scope,
          accept: acceptance,
          rights: word(
            "可使用合成样表",
            "Use of synthetic workbook authorized",
          ),
          pilot: word("样表核对通过", "Sample reconciled"),
          cost: word("按样表试做计时", "Timed sample run"),
          verdicts: { accept: "已约定", rights: "已授权", pilot: "通过" },
        },
      },
      {
        op: "plan",
        plan: {
          production: 7,
          acquisition: 0.5,
          meeting: 0.5,
          rework: 0.75,
          reserve: 1,
          fee: 10,
          cost: 20,
          target: 200,
          price: 2200,
          basis: word(
            "按样表试做估计制作七小时",
            "Seven production hours based on a sample",
          ),
        },
      },
    ]);
    await p.goto("about:blank");
    await p.goto(url + (en ? "/?lang=en" : "/") + "#project/" + project.id);
    await at("#tab-2").click();
    await at("[data-act=client-create]").click();
    await at("#client-editor").waitFor();
    for (const [key, value] of Object.entries({
      term: word("周五交付", "By Friday"),
      delivery: scope,
      price: "2200",
      payment: word("验收后付款", "Payment upon acceptance"),
      revisions: word("一轮调整", "One round of revisions"),
      acceptance,
    }))
      await at("#client-editor [name=" + key + "]")
        .first()
        .fill(value);
    await at("#client-editor button[type=submit]").click();
    await at("#quote-sheet").waitFor();
    const sheet = await at("#quote-sheet").innerText();
    assert(
      !/时薪|成本|预留|备忘|hourly|costs?|buffer|private|internal/i.test(sheet),
    );
    assert(/2,?200/.test(sheet) && sheet.includes(scope.normalize("NFKC")));
    await cap("quote", "#quote-sheet");
    const settled = await record([
      { op: "quoted" },
      {
        op: "won",
        quote: 1,
        amount: 2200,
        reason: word("演示接受第一版", "Demo client accepted the first quote"),
      },
      {
        op: "settled",
        production: 7.5,
        rework: 1,
        acquisition: 0.5,
        meeting: 0.5,
        fee: 10,
        cost: 20,
        amount: 2200,
        reason: word("合成回款记录", "Synthetic payment"),
      },
    ]);
    assert.equal(settled.stage, "settled");
    await p.goto("about:blank");
    await p.goto(url + (en ? "/?lang=en" : "/") + "#project/" + project.id);
    await at("#tab-0").waitFor();
    await cap("receipt", "#detail");
    await at("[data-act=page][data-val=chart]").first().click();
    await at(".trend-panel").waitFor();
    await cap("review");
    await at(".estimate-finding [data-trend-service]").first().click();
    await at(".claim-item").first().waitFor();
    await cap("actual", ".trend-panel");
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
