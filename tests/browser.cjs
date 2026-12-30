// Run with an isolated Chromium and Playwright. No access to a personal browser.
const { chromium, firefox, webkit } = require("playwright");
const engine = process.env.SOLO_ENGINE || "chromium";
const assert = require("node:assert/strict");
const os = require("node:os"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { spawn } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "solo-ui-"));
const errors = [];
const options = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chromium" };
let assertions = 0;
function verify(x, why) {
  assert(x, why);
  assertions++;
}
function monitor(p) {
  p.setDefaultTimeout(4500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("status of 409"))
      errors.push(m.text().slice(0, 180));
  });
  return p;
}
async function start(mode, lang = "zh") {
  const child = spawn(
    process.env.PYTHON || "python3",
    [
      "-B",
      "-m",
      mode === "fixture" ? "tests.isolated_server" : "soloradar",
      "--home",
      path.join(sandbox, "me"),
      mode,
      ...(mode === "demo" ? ["--lang", lang] : []),
      "--port",
      "0",
    ],
    { cwd: root, stdio: ["ignore", "pipe", "inherit"] },
  );
  return await new Promise((resolve, reject) => {
    child.stdout.once("data", (b) =>
      resolve({ child, url: b.toString().match(/http:\/\/[^\s]+/)[0] }),
    );
    child.once("exit", (code) => {
      if (code) reject(Error("server failed " + code));
    });
  });
}
async function stop(server) {
  if (server && !server.child.killed) {
    const end = new Promise((resolve) => server.child.once("exit", resolve));
    server.child.kill("SIGINT");
    await end;
  }
}
const one = (p, a) => p.locator('[data-act="' + a + '"]').first();
const by = (p, a, v) =>
  p.locator('[data-act="' + a + '"][data-val="' + v + '"]').first();
const field = (p, n) => p.locator("[name=" + n + "]").first();
const fill = async (p, pairs) => {
  for (const [n, v] of Object.entries(pairs)) await field(p, n).fill(String(v));
};
const wait = async (p, txt) =>
  p.getByText(txt, { exact: false }).first().waitFor({ state: "visible" });
async function click(p, act, value) {
  // Project view intentionally has no second mobile navigation bar.
  if (
    ["page", "add", "sr-model", "reload", "help"].includes(act) &&
    (await p.locator("#detail [data-act=back]").isVisible()) &&
    !(await p.locator("header").isVisible())
  )
    await one(p, "back").click();
  await (value == null ? one(p, act) : by(p, act, String(value))).click();
}
async function submit(p, id) {
  const resp = p.waitForResponse(
    (r) => r.request().method() === "POST" && !r.url().endsWith("preview"),
    { timeout: 5000 },
  );
  await p.locator("#" + id + " button[type=submit]").click();
  const r = await resp;
  const data = await r.json();
  assert(r.ok(), JSON.stringify(data));
  await p.waitForFunction(
    () => !document.querySelector("button[type=submit][aria-busy=true]"),
  );
  return data;
}
async function state(p) {
  return await p.evaluate(
    async () =>
      await (
        await fetch("/api/state", {
          headers: {
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
        })
      ).json(),
  );
}
async function personal(b, url) {
  const p = monitor(
    await b.newPage({ viewport: { width: 1400, height: 960 } }),
  );
  await p.goto(url);
  await wait(p, "你愿意接哪类项目");
  const skill = p.locator('[data-sid="sheets"]');
  await skill.locator("[name=enabled]").check();
  await skill.locator("[name=status]").selectOption("已实测");
  await skill.locator("[name=sample]").fill("脱敏表合并，核对异常行");
  await field(p, "target").fill("210");
  await submit(p, "profile");
  await wait(p, "先看一条需求");
  await p.reload();
  await wait(p, "先看一条需求");
  verify((await state(p)).profile.target === 210, "first run persistence");
  await click(p, "add");
  await p
    .locator("[name=text]")
    .fill("想找人做 Excel 门店对账，预算2000元，只需输出两个表。");
  await p.locator("#create button[type=submit]").click();
  await wait(p, "保存到清单");
  verify((await state(p)).items.length === 0, "preview does not save");
  await click(p, "save-new");
  await p.locator(".letter .draft").waitFor();
  verify((await p.locator(".entry").count()) === 1, "save lead");
  await click(p, "tab", 1);
  await field(p, "role").selectOption("买方");
  await field(p, "kind").selectOption("定额");
  await fill(p, {
    low: 2000,
    proof: "买方确认整单",
    buyer: "本人发单",
    scope: "两表周五前",
    accept: "对账相符一次修改",
    rights: "授权合成样本",
    pilot: "试做成功",
    cost: "本地工时测算",
  });
  for (const [key, value] of Object.entries({
    pilot: "通过",
    accept: "已约定",
    rights: "已授权",
  }))
    await field(p, "review_" + key).selectOption(value);
  await submit(p, "facts");
  await click(p, "tab", 2);
  await click(p, "suggest");
  await p.waitForFunction(
    () => document.querySelector("[name=price]").value === "2000",
  );
  await fill(p, {
    price: 2000,
    production: 4,
    rework: 1,
    meeting: 0.5,
    acquisition: 0.5,
    cost: 40,
    basis: "本地脚本两表合并",
  });
  await wait(p, "按预算下界和报价试算均达标");
  await submit(p, "plan");
  verify((await state(p)).stats.total.quoted === 0, "draft isolation");
  await click(p, "tab", 3);
  await field(p, "op").selectOption("quoted");
  await submit(p, "stage");
  await wait(p, "已发报价版本");
  await field(p, "op").selectOption("won");
  await fill(p, { reason: "买方确认第1版" });
  await submit(p, "stage");
  await wait(p, "约定 ¥2,000");
  await fill(p, {
    amount: 2000,
    production: 4.5,
    rework: 1.5,
    meeting: 0.5,
    acquisition: 1,
    fee: 10,
    cost: 60,
    reason: "合成收款",
  });
  await submit(p, "stage");
  await click(p, "view-saved");
  await p.locator("#payment-edit > summary").click();
  await wait(p, "成交版预估");
  let data = await state(p);
  verify(
    data.stats.total.hourly === 232 && data.stats.total.settled === 1,
    "settlement",
  );
  verify(
    data.calibration.sheets.n === 1 && !data.calibration.sheets.factor,
    "guard",
  );
  await fill(p, { amount: 1900, difference: "合成折让" });
  await submit(p, "stage");
  data = await state(p);
  verify(
    data.stats.total.net === 1650 &&
      data.stats.total.settled === 1 &&
      data.stats.total.hourly === 220,
    "amend",
  );
  await click(p, "page", "chart");
  await wait(p, "¥1,650");
  await p.locator("summary").first().click();
  await fill(p, { hours: 2 });
  await submit(p, "extra");
  verify(
    (await state(p)).stats.total.allHourly === 173.68,
    "extra hours included once",
  );
  await click(p, "page", "plug");
  await p.locator("input[type=file]").setInputFiles({
    name: "feed.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("text,source\n求做Excel脚本预算900元,测试\n"),
  });
  await submit(p, "import");
  await wait(p, "已导入 1 条");
  verify((await state(p)).items.length === 2, "file import");
  await p.close();
  console.log(
    "PASS setup / paste / evidence / price / deal / settlement / review / import",
  );
}
async function checkSizes(b, url) {
  if (process.env.SOLO_SHOTS) {
    fs.mkdirSync(process.env.SOLO_SHOTS, { recursive: true });
    for (const [name, width, height] of [
      ["workspace", 1440, 1180],
      ["mobile", 390, 1140],
    ]) {
      const page = monitor(await b.newPage({ viewport: { width, height } }));
      await page.goto(url);
      await page.locator(".entry").first().waitFor();
      if (width < 800) await page.locator(".entry").first().click();
      await page.mouse.move(0, 0);
      await page.locator(".draft").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        animations: "disabled",
        caret: "hide",
        path: path.join(process.env.SOLO_SHOTS, name + ".png"),
      });
      await page.close();
    }
  }
  const p = monitor(await b.newPage());
  await p.goto(url);
  await p.locator(".letter .draft").waitFor();
  for (const width of [1440, 1100, 1024, 901, 820, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 850 });
    const fit = async (area) => {
      const measure = await p.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        nodes: [
          ...document.querySelectorAll(
            "button,input,select,table,.metrics,.tabs,dl,.line",
          ),
        ]
          .filter((n) => n.getBoundingClientRect().right > innerWidth + 1)
          .map((n) => n.outerHTML.slice(0, 75)),
      }));
      verify(
        measure.width <= width && !measure.nodes.length,
        area + " " + width + " " + JSON.stringify(measure),
      );
    };
    await click(p, "page", "desk");
    await fit("desk");
    await p.locator(".entry").first().click();
    for (let tab = 0; tab < 4; tab++) {
      await click(p, "tab", tab);
      await fit("tab " + tab);
    }
    for (const section of ["map", "chart", "plug"]) {
      await click(p, "page", section);
      await fit(section);
    }
    await click(p, "add");
    await fit("add");
    await click(p, "close");
  }
  await p.close();
  console.log("PASS responsive screens");
}
async function conflict(b, url) {
  const a = monitor(await b.newPage()),
    c = monitor(await b.newPage());
  for (let p of [a, c]) {
    await p.goto(url);
    await click(p, "tab", 3);
  }
  await field(a, "note").fill("A未保存");
  await field(c, "note").fill("B最新版");
  await submit(c, "memo");
  await a.locator("#memo button").click();
  await wait(a, "记录已有更新");
  verify(
    (await a.locator("#modal").textContent()).includes("B最新版") &&
      (await a.locator("#modal").textContent()).includes("A未保存"),
    "conflict comparison",
  );
  await click(a, "close");
  verify(
    (await field(a, "note").inputValue()) === "A未保存",
    "preserve local draft",
  );
  verify((await state(a)).items[0].note === "B最新版", "preserve saved");
  await a.close();
  await c.close();
  console.log("PASS optimistic conflict");
}
async function interaction(b, url) {
  const p = monitor(
    await b.newPage({ viewport: { width: 1340, height: 800 } }),
  );
  await p.goto(url);
  await click(p, "add");
  await click(p, "sample");
  await wait(p, "示例只供预览");
  verify(!(await one(p, "save-new").isVisible()), "example is preview-only");
  await click(p, "from-example");
  await field(p, "text").fill("求做对账，预算只有上限 1000元以内");
  verify(
    (await p.locator("#first-look").textContent()) === "",
    "invalidate stale preview",
  );
  await p.locator("#create button[type=submit]").click();
  await wait(p, "按上限最多");
  verify(
    (await p.locator("#first-look").textContent()).includes("尚未确认成交价格"),
    "cap warning",
  );
  p.once("dialog", (d) => d.accept());
  await click(p, "close");
  await click(p, "page", "map");
  await wait(p, "把能力对照实际订单");
  verify((await p.locator(".ability").count()) >= 5, "skill breakdown");
  await click(p, "ability", 0);
  await p.locator(".entry").first().waitFor();
  verify((await p.locator(".entry").count()) === 4, "scope skill history");
  await click(p, "reset");
  await click(p, "lane", "优先询问");
  verify((await p.locator(".entry").count()) === 3, "inquiry lane");
  await click(p, "tab", 2);
  await p.locator("#plan [name=price]").fill("2750");
  await wait(p, "报价超过买方上限");
  await click(p, "suggest");
  await p.waitForFunction(
    () => document.querySelector("[name=price]").value === "2000",
  );
  await p.locator("#scenarios summary").click();
  await p.locator("#scenarios [data-val=smaller]").click();
  await p.waitForFunction(
    () => document.querySelector("[name=rework]").value === "0",
  );
  verify(
    (await field(p, "price").inputValue()) === "2000",
    "scope changes preserve price",
  );
  await p.waitForFunction(
    () =>
      document.querySelector("#scenarios")?.open &&
      !document.querySelector("#scenarios [data-val=smaller]"),
  );
  p.on("dialog", async (dialog) => await dialog.accept());
  await click(p, "tab", 0);
  await click(p, "filters");
  await field(p, "sort").selectOption("budget");
  await field(p, "lane").selectOption("归档");
  await p.locator("#filter button[type=submit]").click();
  await p.locator(".entry").first().waitFor();
  verify(
    (await p.locator("#cards").innerText()).includes("已结算"),
    "closed filter",
  );
  await p.locator(".entry").filter({ hasText: "已结算" }).first().click();
  await wait(p, "成交版预估时薪");
  await click(p, "history");
  await wait(p, "项目历史版本");
  await click(p, "close");
  await click(p, "reset");
  await click(p, "page", "chart");
  await wait(p, "可复用的交付场景");
  await click(p, "group", 0);
  await p.locator(".entry").first().waitFor();
  verify((await p.locator(".entry").count()) >= 2, "repeat demand history");
  await click(p, "reset");
  await p.setViewportSize({ width: 390, height: 650 });
  await click(p, "page", "desk");
  await p.locator(".entry").last().scrollIntoViewIfNeeded();
  const pos = await p.evaluate(() => window.scrollY);
  verify(pos > 0, "fixture has multiple screens");
  await p.locator(".entry").last().click();
  await click(p, "back");
  verify(
    Math.abs((await p.evaluate(() => window.scrollY)) - pos) < 10,
    "restore scroll",
  );
  await p.locator(".entry").first().click();
  await p.keyboard.press("Escape");
  verify(await p.locator("#cards").isVisible(), "Esc returns to mobile list");
  await p.close();
  console.log(
    "PASS sample / estimate / capability / groups / long mobile list",
  );
}
async function clip(url) {
  const ext = path.join(root, "extension");
  const ctx = await chromium.launchPersistentContext(
    path.join(sandbox, "chrome"),
    {
      ...options,
      headless: true,
      locale: "en-US",
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    },
  );
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
    res.end(
      "<title>工作室对账</title><p>求做 Excel 清洗，整单预算 3000 元</p><div>不得采集其他内容</div>",
    );
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const worker =
      ctx.serviceWorkers()[0] ||
      (await ctx.waitForEvent("serviceworker", { timeout: 6500 }));
    // Invoke the installed click handler in its real service worker with a controlled tab.
    const extId = worker.url().split("/")[2];
    const p = monitor(await ctx.newPage());
    await p.goto(url);
    await click(p, "page", "plug");
    await click(p, "pair");
    await wait(p, "扩展配对码");
    const code = await p.locator("#pair-code").inputValue();
    const settings = monitor(await ctx.newPage());
    await settings.goto("chrome-extension://" + extId + "/options.html");
    await wait(settings, "还没有配对");
    verify(
      (await settings.locator("html").getAttribute("lang")) === "zh-CN" &&
        (await p.locator("html").getAttribute("lang")) === "zh-CN",
      "Fresh extension and workspace default to Chinese in an English browser",
    );
    const checkTitle = (title) =>
      settings.waitForFunction(
        async (s) => (await chrome.action.getTitle({})) === s,
        title,
      );
    await checkTitle("收藏当前网页到 SoloRadar");
    await settings.locator("#code").fill(code);
    await settings.locator("form button").first().click();
    await wait(settings, "已配置本机端口");
    const target = monitor(await ctx.newPage());
    await target.goto(
      "http://127.0.0.1:" +
        server.address().port +
        "/task/7?private=secret#secret",
    );
    await target.evaluate(() => {
      let range = document.createRange();
      range.selectNodeContents(document.querySelector("p"));
      getSelection().addRange(range);
    });
    const trigger = async () =>
      worker.evaluate(async () => {
        const tab = (await chrome.tabs.query({})).find((t) =>
          t.url?.includes("/task/7?"),
        );
        if (!tab) throw Error("fixture tab not found");
        return self.capture(tab);
      });
    const [clipResult, opened] = await Promise.all([
      trigger(),
      ctx.waitForEvent("page", { timeout: 5500 }),
    ]);
    verify(clipResult === "saved", "saved via installed worker");
    await opened.waitForLoadState();
    await wait(opened, "工作室对账");
    verify(
      (await opened.locator("html").getAttribute("lang")) === "zh-CN",
      "Fresh capture opens the Chinese view",
    );
    const r = (await state(p)).items[0];
    verify(
      r.text === "求做 Excel 清洗，整单预算 3000 元" &&
        r.url.endsWith("/task/7"),
      "selection only, no query",
    );
    await settings.locator("#language").click();
    await checkTitle("Save this page to SoloRadar");
    await settings.reload();
    await wait(settings, "Local port");
    verify(
      (await settings.locator("#code").inputValue()) === "" &&
        !(await settings.locator("body").innerText()).includes(code),
      "Explicit English survives reload without displaying the pairing code",
    );
    await target.bringToFront();
    const [again, english] = await Promise.all([
      trigger(),
      ctx.waitForEvent("page", { timeout: 5500 }),
    ]);
    verify(again === "duplicate", "clip dedup");
    await wait(english, "工作室对账");
    verify(
      (await english.locator("html").getAttribute("lang")) === "en",
      "Extension opens local lead in selected English view",
    );
    // Simulate a different service taking the old port. A plausible public
    // status page must never receive a credential or selected content.
    const seen = [];
    const foreign = http.createServer((req, res) => {
      seen.push({ method: req.method, path: req.url, headers: req.headers });
      const data = JSON.stringify({ proof: "0".repeat(64) });
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data),
      });
      res.end(data);
    });
    const setPort = (port) =>
      worker.evaluate((port) => chrome.storage.local.set({ port }), port);
    try {
      await new Promise((resolve) => foreign.listen(0, "127.0.0.1", resolve));
      await setPort(foreign.address().port);
      for (let i = 0; i < 2; i++) {
        await target.bringToFront();
        verify((await trigger()) === "denied", "wrong listener blocked");
      }
      verify(
        seen.length === 2 &&
          seen.every(
            (r) =>
              r.method === "GET" &&
              r.path === "/health" &&
              !r.headers.authorization &&
              !r.headers.referer &&
              /^[a-f0-9]{32}$/.test(r.headers["x-solo-capture"]),
          ) &&
          seen[0].headers["x-solo-capture"] !==
            seen[1].headers["x-solo-capture"] &&
          !JSON.stringify(seen).includes(code.split(".")[1]),
        "only fresh challenges reach an unrelated listener",
      );
    } finally {
      foreign.close();
      await setPort(Number(new URL(url).port));
    }
    await click(p, "close");
    await click(p, "revoke");
    await wait(p, "已撤销配对");
    await target.bringToFront();
    verify((await trigger()) === "denied", "revoke");
    console.log(
      "PASS extension / pairing / real tab selection / dedup / revocation",
      extId,
    );
  } finally {
    server.close();
    await ctx.close();
  }
}
(async () => {
  let live, demo, b;
  try {
    live = await start("serve");
    demo = await start("demo");
    const selected = { chromium, firefox, webkit };
    assert(Object.hasOwn(selected, engine), "Unknown SOLO_ENGINE");
    if (engine !== "chromium") {
      assert(
        process.argv.length > 2 &&
          !process.argv
            .slice(2)
            .some((k) => ["clip", "commercial"].includes(k)),
        "Use named portable suites. Extension and PDF checks need Chromium.",
      );
    }
    b = await selected[engine].launch(engine === "chromium" ? options : {});
    console.log("Browser", engine, b.version());
    async function competingEdit(p, row) {
      const peer = await b.newPage();
      try {
        await peer.goto(new URL("/", p.url()).toString());
        const ok = await peer.evaluate(async ({ id, v }) => {
          const result = await fetch("/api/change", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Solo": document.querySelector("meta[name=solo]").content,
            },
            body: JSON.stringify({
              op: "memo",
              id,
              v,
              note: "另一个窗口已核实",
              next: "",
            }),
          });
          return result.ok;
        }, row);
        verify(ok, "concurrent save in a different tab");
      } finally {
        await peer.close();
      }
    }
    const fixtures = {
      competingEdit,
      browser: b,
      start,
      stop,
      verify,
      click,
      state,
      submit,
      wait,
      field,
    };
    const suites = {
      english: () => require("./english.cjs")(fixtures),
      firstEnglish: () => require("./english-start.cjs")(fixtures),
      upgrade: () => require("./upgrade.cjs")(fixtures),
      decision: () => require("./decision.cjs")(fixtures),
      reply: () => require("./reply.cjs")(fixtures),
      pocket: () => require("./pocket.cjs")(fixtures),
      commercial: () => require("./commercial.cjs")(fixtures),
      boundaries: () => require("./boundaries.cjs")(fixtures),
      intake07: () => require("./intake07.cjs")(fixtures),
      templates: () => require("./templates.cjs")(fixtures),
      worklog: () => require("./worklog.cjs")(fixtures),
      review: () => require("./review.cjs")(fixtures),
      guide: () => require("./guide.cjs")(fixtures),
      scenarios: () => require("./scenarios.cjs")(fixtures),
      finder: () => require("./finder.cjs")(fixtures),
      foundation: () => require("./foundation.cjs")(fixtures),
      library: () => require("./library.cjs")(fixtures),
      attribution: () => require("./attribution.cjs")(fixtures),
      channels: () => require("./channels.cjs")(fixtures),
      trends: () => require("./trends.cjs")(fixtures),
      extract: () => require("./extract.cjs")(fixtures),
      pulse: () => require("./pulse.cjs")(fixtures),
      personal: () => personal(b, live.url),
      sizes: () => checkSizes(b, demo.url),
      interaction: () => interaction(b, demo.url),
      conflict: () => conflict(b, demo.url),
      appearance: () => require("./appearance.cjs")(fixtures),
      viewport: () => require("./viewport.cjs")(fixtures),
      transactions: () => require("./transactions.cjs")(fixtures),
      workflow: () => require("./workflow.cjs")(fixtures),
      reliability: () => require("./reliability.cjs")(fixtures),
      clip: () => clip(live.url),
      radar: () => require("./radar.cjs")(fixtures),
      large: () => require("./large.cjs")(fixtures),
      qualification: () => require("./qualification.cjs")(fixtures),
    };
    const chosen = process.argv.slice(2);
    if (chosen.includes("accessibility"))
      suites.accessibility = () => require("./accessibility.cjs")(fixtures);
    for (const name of chosen)
      assert(Object.hasOwn(suites, name), "Unknown test suite: " + name);
    for (const [k, fn] of Object.entries(suites)) {
      if (chosen.length && !chosen.includes(k)) continue;
      try {
        await fn();
      } catch (e) {
        console.error(
          "FAILED",
          k,
          e.message.slice(0, 700),
          e.stack
            .split("\n")
            .filter((t) => t.includes(".cjs"))
            .slice(0, 2),
        );
        process.exitCode = 1;
      }
    }
    assert.deepEqual(errors, []);
    console.log(assertions, "checks complete");
  } finally {
    await b?.close();
    await stop(live);
    await stop(demo);
    fs.rmSync(sandbox, { force: true, recursive: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
