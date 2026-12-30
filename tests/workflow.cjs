// Browser-level acceptance of the v0.2 decision, navigation and layout rules.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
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
  const limit = (t) => ({ timeout: t });
  const go = async (width = 1440, hash = "", height = 900) => {
    if (p) await p.close();
    p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(4500);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(server.url + hash);
    await p.locator(".entry").first().waitFor({ state: "attached" });
  };
  const press = (k) => p.keyboard.press(k);
  const input = (id, name) => p.locator("#" + id + " [name=" + name + "]");
  const selected = () =>
    p.locator(".entry[aria-current=true]").getAttribute("data-val");
  const ids = () =>
    p.locator(".entry").evaluateAll((els) =>
      els
        .map((e) => e.dataset.val)
        .sort()
        .join(","),
    );
  const active = (css) =>
    p.evaluate((s) => document.activeElement.matches(s), css);
  const tab = (i) => click(p, "tab", i);
  const choose = (t) => p.locator(".entry").filter({ hasText: t }).click();
  const valid = () => p.locator('#plan[data-result="valid"]').waitFor();
  const anchor = async (el) =>
    el.evaluate((x) => x.getBoundingClientRect().top + scrollY);
  const inView = (el) =>
    el.evaluate((x) => {
      const { top, bottom } = x.getBoundingClientRect();
      return top >= -1 && bottom <= innerHeight + 1;
    });
  const shot = async (name) => {
    if (!process.env.SOLO_SHOTS) return;
    fs.mkdirSync(process.env.SOLO_SHOTS, { recursive: true });
    await p.mouse.move(0, 0);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      animations: "disabled",
      caret: "hide",
      path: path.join(process.env.SOLO_SHOTS, name + ".png"),
    });
  };
  const change = async (url, data) =>
    p.evaluate(
      async ([url, data]) => {
        const r = await fetch("/api/" + url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
          body: JSON.stringify(data),
        });
        if (!r.ok) throw Error(await r.text());
        return r.json();
      },
      [url, data],
    );
  const sort = async (value) => {
    await click(p, "filters");
    await input("filter", "sort").selectOption(value);
    await p.locator("#filter button[type=submit]").click();
  };
  try {
    await go();
    const first = await selected();
    verify(
      (await p.locator('nav [aria-current="page"]').count()) === 1,
      "current navigation",
    );
    verify(
      (await p.locator(".switch [aria-pressed=true]").count()) === 1,
      "current lane",
    );
    verify(
      !/\d+ 分$/.test(
        (await p.locator(".entry small").last().innerText()).trim(),
      ),
      "lead cards prioritize facts",
    );
    verify(
      (await p.locator(".entry").first().innerText()).includes(
        "按原文下界试算",
      ),
      "unconfirmed buyer basis",
    );
    await p.locator("#detail details summary").last().click();
    const panel = await p.locator("#detail .content").elementHandle();
    await press("Control+k");
    verify(await active("#command"), "control K");
    await press("Escape");
    await press("/");
    verify(await active("#search"), "slash search");
    await p.locator("#search").fill("连锁门店");
    verify(
      await panel.evaluate(
        (n) => n.isConnected && [...n.querySelectorAll("details")].at(-1).open,
      ),
      "same project retains DOM and expanded state",
    );
    verify(
      !decodeURIComponent(p.url()).includes("连锁门店") &&
        !JSON.stringify(await p.evaluate(() => history.state)).includes(
          "连锁门店",
        ),
      "opaque navigation state",
    );
    await p.locator("#search").fill("");
    await p.locator("#search").blur();
    await press("j");
    verify(
      (await selected()) !== first &&
        (await active(".entry[aria-current=true]")),
      "J focuses next",
    );
    await press("k");
    verify((await selected()) === first, "K returns");
    await press("2");
    verify(await active("#tab-1[aria-selected=true]"), "digit shortcuts");
    await press("ArrowRight");
    verify(await active("#tab-2"), "arrow moves tab");
    await press("End");
    verify(await active("#tab-3"), "End");
    await press("Home");
    verify(await active("#tab-0"), "Home");
    await click(p, "issue", "scope");
    verify(
      await active("#facts [name=scope]"),
      "scope chip focuses matching control",
    );
    await field(p, "scope").fill("草稿");
    await field(p, "scope").fill("");
    await p.locator("#search").fill("轻食");
    verify(
      (await p.locator(".entry").count()) === 1,
      "reverting clears dirty flag",
    );
    await p.locator("#search").fill("");
    await choose("连锁门店");
    await click(p, "issue", "plan");
    verify(await active("#plan [name=price]"), "plan issue targets price");
    await tab(0);
    await choose("访谈字幕");
    await click(p, "issue", "skill");
    verify(
      await active("[data-sid=subtitle] [name=status]"),
      "skills link opens exact service",
    );
    await click(p, "page", "desk");
    await choose("连锁门店");
    await tab(2);
    const prod = input("plan", "production");
    const v = await anchor(prod);
    for (const value of ["", "-2", "10001"]) {
      await prod.fill(value);
      await p.locator("#plan[data-result=invalid]").waitFor();
      verify(
        Math.abs((await anchor(prod)) - v) <= 8 &&
          (await active("#plan [name=production]")),
        "no input jump on " + value,
      );
      verify(
        (await p.locator("#estimate[inert] .runway").count()) === 1 &&
          (await p.locator("#plan [type=submit]").isDisabled()),
        "last view marked stale",
      );
    }
    await prod.fill("7");
    await valid();
    verify(
      (await p.locator("#estimate").innerText()).includes("182.56"),
      "net rate with buffer",
    );
    verify(
      (await p.locator("#estimate").innerText()).includes("缺少 51 分"),
      "51 minute deficit",
    );
    verify(
      (await p.locator("#estimate-summary").innerText()).includes("2,189"),
      "new price floor",
    );
    verify(
      (await p.locator(".ruler .excess").count()) === 1 &&
        !(await p.locator(".ruler").getAttribute("preserveAspectRatio")),
      "proportional overrun",
    );
    verify(
      (await active("#plan [name=production]")) &&
        Math.abs((await anchor(prod)) - v) <= 8,
      "valid estimate keeps focus/anchor",
    );
    await prod.blur();
    if (process.env.SOLO_SHOTS) {
      const size = p.viewportSize();
      await p.setViewportSize({ width: 1440, height: 1180 });
      await p.evaluate(() => window.scrollTo(0, 0));
      await shot("trial");
      await p.setViewportSize(size);
    }
    await p.route(
      "**/api/preview",
      (r) => r.fulfill({ status: 503, json: { error: "暂不可用" } }),
      { times: 1 },
    );
    await prod.fill("6");
    await p.locator("#plan[data-result=invalid]").waitFor();
    verify(
      (await active("#plan [name=production]")) &&
        Math.abs((await anchor(prod)) - v) <= 8,
      "error keeps cursor and geometry",
    );
    await prod.fill("4");
    await valid();
    await field(p, "price").fill("2250");
    await valid();
    await click(p, "basis", "budget");
    verify(
      (await field(p, "price").inputValue()) === "2250" &&
        (await p.locator("#estimate-summary").innerText()).includes("263.7"),
      "price basis isolated",
    );
    await click(p, "basis", "quote");
    verify(
      (await active("[data-act=basis][data-val=quote]")) &&
        !(await p.locator("#estimate-summary").innerText()).includes("263.7"),
      "hypothetical rate has distinct basis",
    );
    await field(p, "price").fill("");
    await valid();
    verify(
      await p.locator("#plan button[type=submit]").isEnabled(),
      "optional proposed price",
    );
    await p.route("**/api/preview", (r) => r.continue());
    await choose("门店周报图表");
    await tab(2);
    verify(
      (await p.locator("#estimate").innerText()).includes("3 小时 54 分") &&
        (await p.locator("#estimate").innerText()).includes("2 小时 54 分"),
      "cap less reserve",
    );
    verify(
      (await p.locator("[data-act=suggest]").innerText()) === "按上限模拟" &&
        !(await field(p, "price").inputValue()),
      "cap not a suggestion",
    );
    await field(p, "price").fill("901");
    await valid();
    const flags = await p.locator("#estimate .danger").first().innerText();
    verify(
      flags.includes("报价超过买方上限") && flags.includes("低于目标时薪"),
      "independent price and hourly warnings",
    );
    await go();
    await choose("访谈字幕");
    verify(
      !(await p.locator("#detail .ruler").count()),
      "no whole-job capacity for unit rates",
    );
    await tab(2);
    await field(p, "price").fill("2000");
    await valid();
    verify(
      !(await p.locator("#estimate .ruler").count()) &&
        !(await p.locator("#plan .good-text").count()),
      "unverified price cannot turn green",
    );
    await go();
    await choose("三家门店的月报");
    const before = (await state(p)).stats.total.quoted;
    verify(
      !(await p.locator(".check-gaps").count()) &&
        (await p.locator("#detail").innerText()).includes("报价条件已齐备"),
      "ready stage",
    );
    await click(p, "next");
    verify(
      (await field(p, "op").inputValue()) === "quoted" &&
        (await state(p)).stats.total.quoted === before,
      "CTA only opens stage form",
    );
    await field(p, "op").focus();
    await press("Control+Enter");
    verify(
      (await state(p)).stats.total.quoted === before,
      "shortcut cannot mark as sent",
    );
    let sent = 0;
    p.on("request", (r) => {
      if (r.url().endsWith("/api/change")) sent++;
    });
    const memo = field(p, "note");
    await memo.fill("仅保存备忘");
    await p.evaluate(() =>
      document.activeElement.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          isComposing: true,
        }),
      ),
    );
    verify(!sent, "composition guard");
    const response = p.waitForResponse((r) => r.url().endsWith("/api/change"));
    await press("Control+Enter");
    await response;
    await wait(p, "已保存到本机");
    verify(
      sent === 1 && (await state(p)).stats.total.quoted === before,
      "focused draft only",
    );
    await click(p, "history");
    await p.locator(".revision>summary").first().click();
    verify(
      (await p.locator(".revision").first().innerText()).includes("个人备忘") &&
        !(await p.locator(".raw pre").first().isVisible()),
      "localized revision comparison",
    );
    await press("Escape");
    await click(p, "help");
    await wait(p, "3 单");
    await p.locator("#quick-keys").uncheck();
    await click(p, "close");
    await press("n");
    verify(!(await p.locator("#modal").isVisible()), "disable single keys");

    await go();
    await click(p, "page", "map");
    await click(p, "ability", 0);
    const ability = await ids();
    await sort("budget");
    verify(
      (await ids()) === ability && ability.split(",").length === 4,
      "sorting must not broaden skills",
    );
    verify(
      (await p.locator("#chips").innerText()).includes("全部历史"),
      "scope caption",
    );
    await click(p, "remove", "sort");
    verify((await ids()) === ability, "remove sort only");
    await p.locator("#search").fill("无此项目");
    verify(
      (await ids()) === "" &&
        (await p.locator("#chips [data-val=scope]").count()) === 1,
      "empty subset stays empty",
    );
    await click(p, "remove", "query");
    verify((await ids()) === ability, "return from empty subset");
    await click(p, "page", "chart");
    verify(p.url().endsWith("#chart"), "review hash");
    const table = p.locator("table").last();
    verify(
      (await table.locator("th").first().innerText()) === "交付方向" &&
        !(await table.innerText()).includes("含额外找单"),
      "no service-only blank column",
    );
    verify(
      (await p.locator("main").innerText()).includes("制作工时 × 1.33") &&
        (await p.locator("main").innerText()).includes("实际总工时超出 15.8%"),
      "readable calculation factors",
    );
    await shot("review");
    await click(p, "group", 0);
    const group = await ids();
    await sort("score");
    verify(
      group === (await ids()),
      "sorting does not broaden review drilldown",
    );
    await click(p, "page", "plug");
    await p.goBack();
    await p.locator("#cards").waitFor();
    verify(
      group === (await ids()) &&
        (await p.locator("#chips [data-val=sort]").count()) === 1,
      "browser back restores subgroup and sort",
    );
    await p.goForward();
    await p.locator("#import").waitFor();
    await p.goBack();
    await p.locator("#cards").waitFor();
    await click(p, "reset");
    await choose("连锁门店");
    await tab(2);
    const target = p.url();
    await p.reload();
    await p.locator("#plan").waitFor();
    verify(
      target === p.url() && (await selected()) === first,
      "persist selected tab on reload",
    );
    await tab(3);
    await field(p, "note").fill("尚未保存");
    const choice = p.waitForEvent("dialog");
    p.once("dialog", (d) => d.dismiss());
    await p.goBack();
    await choice;
    verify(
      (await field(p, "note").inputValue()) === "尚未保存" &&
        p.url().endsWith("/track"),
      "cancel browser back with edits",
    );
    await go();
    await click(p, "add");
    await field(p, "text").fill("委托尚未保存");
    p.once("dialog", (d) => d.dismiss());
    await p.mouse.click(4, 4);
    verify(
      (await field(p, "text").inputValue()) === "委托尚未保存",
      "backdrop protects text",
    );
    p.once("dialog", (d) => d.accept());
    await press("Escape");
    verify(
      !(await p.locator("#modal").isVisible()),
      "Escape confirms and closes",
    );
    // Keep the browser's clipboard isolated from the operator's system clipboard.
    await p.evaluate(() => {
      navigator.clipboard.writeText = async (t) => {
        window.testCopy = t;
      };
    });
    await click(p, "copy");
    await p.locator("[data-act=copy]").filter({ hasText: "已复制" }).waitFor();
    verify(
      (await p.evaluate(() => window.testCopy)) ===
        (await p.locator(".draft").innerText()),
      "only buyer draft copied",
    );
    await p
      .locator("[data-act=copy]")
      .filter({ hasText: "复制问询" })
      .waitFor(limit(2400));
    await p.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error("clipboard off");
      };
    });
    await click(p, "copy");
    verify(
      (await active("textarea[readonly]")) &&
        (await p.locator("[data-act=copy]").innerText()).includes("复制问询"),
      "copy failure offers manual selection",
    );
    await go();
    await click(p, "lane", "优先询问");
    const old = await selected();
    const following = await p.locator(".entry").nth(1).getAttribute("data-val");
    await tab(3);
    await submit(p, "stage");
    verify(
      (await selected()) === following &&
        (await ids()).split(",").length === 2 &&
        (await p.locator(".switch [aria-pressed=true]").innerText()) ===
          "优先询问",
      "advance, keep lane",
    );
    await click(p, "view-saved");
    verify((await selected()) === old, "explicit open saved");
    await p.goBack();
    await p.locator("#chips [data-val=lane]").waitFor();
    verify(
      (await selected()) === following && !(await ids()).includes(old),
      "retain queue after explicit view",
    );
    await p.locator("#search").fill("合同字段");
    await tab(3);
    await field(p, "note").fill("另有备忘");
    await submit(p, "stage");
    verify(
      (await field(p, "note").inputValue()) === "另有备忘" && !(await ids()),
      "last item held for another draft",
    );
    await submit(p, "memo");
    verify(
      (await p.locator("#detail .empty").isVisible()) &&
        (await p.locator("#search").inputValue()) === "合同字段",
      "last item leaves honest empty state",
    );
    await go();
    const aged = await change("add", {
      text: "求做门店表格，每月合并，预算3000元",
      published: new Date(Date.now() - 79 * 86400000).toISOString(),
    });
    await go(1440, "#project/" + aged.id);
    await click(p, "issue", "active");
    verify(
      await active("[name=confirmActive]"),
      "expiry issue focuses confirmation",
    );
    await field(p, "confirmActive").check();
    await field(p, "confirmReason").fill("今天原帖确认仍招募");
    await submit(p, "facts");
    const analysis = (await state(p)).items.find(
      (x) => x.id === aged.id,
    ).analysis;
    verify(
      !analysis.stale &&
        !analysis.recent &&
        !(await p.locator("#detail").innerText()).includes("近 24 小时"),
      "manual check does not rewrite publication stamp",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS decision, pricing, scope, keyboard, routes, focus, draft copy, historical review and freshness",
    );
  } finally {
    await p?.close();
    await stop(server);
  }
};
