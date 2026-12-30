// Mobile emulation, keyboard focus and a simulated Beijing midnight.
// No OS clock changes, login state, online sources or long-running jobs.
const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs");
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
  const go = async (w = 1440, hash = "", h = 900, touch = false) => {
    if (p) await p.close();
    p = await browser.newPage({
      viewport: { width: w, height: h },
      hasTouch: touch,
      isMobile: touch,
      deviceScaleFactor: 1,
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(server.url + hash);
    await p.locator(".entry").first().waitFor({ state: "attached" });
  };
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
  const frame = async () =>
    p.evaluate(
      () =>
        new Promise((fn) =>
          requestAnimationFrame(() => requestAnimationFrame(() => fn(true))),
        ),
    );
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await frame();
  };
  const fits = async (area, touch = true) => {
    await frame();
    const result = await p.evaluate((touch) => {
      const nodes = [
        ...document.querySelectorAll(
          "button,.toggle,summary,select,input:not([type=checkbox]),a:not(.skip)",
        ),
      ];
      const fails = [];
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (
          (touch && (r.height < 43.9 || r.width < 43.9)) ||
          r.right > innerWidth + 1 ||
          r.left < -1 ||
          (el.scrollWidth > el.clientWidth + 2 && el.matches("button"))
        ) {
          fails.push([
            el.outerHTML.slice(0, 75),
            r.width,
            r.height,
            r.left,
            r.right,
            el.scrollWidth,
            el.clientWidth,
          ]);
        }
      }
      return {
        fails,
        width: innerWidth,
        body: document.documentElement.scrollWidth,
      };
    }, touch);
    verify(
      result.width === result.body && !result.fails.length,
      area + " " + JSON.stringify(result).slice(0, 650),
    );
  };
  const reach = async (sel, summary = false) => {
    await p
      .locator(sel)
      .first()
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await frame();
    const status = await p.evaluate(
      ([selector, summary]) => {
        const el = document.querySelector(selector),
          r = el.getBoundingClientRect(),
          x = r.left + r.width / 2,
          y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        const s = document
          .querySelector("#estimate-summary")
          ?.getBoundingClientRect();
        return {
          visible: !!top && (el === top || el.contains(top)),
          y,
          over: top?.className,
          room:
            !summary ||
            (!!s && s.top >= -1 && s.bottom < innerHeight && s.bottom < y),
        };
      },
      [sel, summary],
    );
    verify(
      status.visible && status.room,
      sel + " unobscured " + JSON.stringify(status),
    );
  };
  try {
    await go();
    const data = await state(p),
      first = data.items.find((r) => r.title === "连锁门店订单对账");
    const other = data.items.find((r) => r.title === "合同字段批量提取");
    for (const entry of ["initial", "click", "deep-link"]) {
      await go(801, entry === "deep-link" ? "#project/" + other.id : "", 860);
      if (entry === "click") await p.locator(".entry").nth(1).click();
      const id = await p
        .locator(".entry[aria-current=true]")
        .getAttribute("data-val");
      await click(p, "tab", 1);
      const txt = field(p, "scope");
      await txt.fill("保留范围和光标");
      await txt.evaluate((el) => el.setSelectionRange(1, 4));
      for (const width of [800, 390, 1440]) {
        await resize(width, 850);
        const ok = await txt.evaluate(
          (el) =>
            el === document.activeElement &&
            el.value === "保留范围和光标" &&
            el.selectionStart === 1 &&
            el.selectionEnd === 4,
        );
        verify(
          (await txt.isVisible()) && ok && p.url().includes(id),
          entry + " keep focused draft at " + width,
        );
      }
      await txt.fill("");
    }
    await go(801, "", 840);
    await fits("desktop", false);
    await resize(800, 850);
    verify(
      await p.locator("#cards").isVisible(),
      "list remains visible without active edit",
    );
    for (const width of [320, 375, 390, 550, 768, 800]) {
      await go(width, "", width === 320 ? 680 : 848, true);
      await fits("list");
      verify(
        (await p
          .locator(".logo")
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 14 &&
          (await p.locator(".tag.mode").isVisible()),
        "brand and mode " + width,
      );
      await p.locator(".entry").first().tap();
      await fits("overview");
      if (p.viewportSize().height >= 580) {
        await p
          .locator("#detail .content")
          .evaluate((el) => el.scrollIntoView({ block: "end" }));
        await frame();
        verify(
          await p.evaluate(() => {
            const action = document.querySelector(".carry button.primary"),
              nav = document.querySelector("nav").getBoundingClientRect(),
              r = action.getBoundingClientRect();
            return (
              nav.height === 0 &&
              r.bottom <= innerHeight &&
              r.top >= innerHeight - 100 &&
              action.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              )
            );
          }),
          "quick actions within reach " + width,
        );
      }
      await click(p, "tab", 2);
      await fits("trial");
      if (width <= 550)
        verify(
          (await p
            .locator(".trial-controls .fields")
            .evaluate(
              (el) =>
                getComputedStyle(el).gridTemplateColumns.split(" ").length,
            )) === 1,
          "single-column quote " + width,
        );
      await reach("#plan [name=cost]", true);
      await reach("#plan [type=submit]", true);
      if (width === 390) {
        await field(p, "production").fill("7");
        await p.locator('#plan[data-result="valid"]').waitFor();
        await field(p, "production").blur();
        await reach("#plan [name=production]", true);
        await shot("mobile-trial");
        await resize(844, 390);
        await reach("#plan [name=production]", true);
        await resize(390, 844);
        verify(
          (await field(p, "production").inputValue()) === "7",
          "landscape round trip",
        );
        await field(p, "production").fill("4");
        await p.locator('#plan[data-result="valid"]').waitFor();
      }
      await click(p, "tab", 1);
      await fits("facts");
      verify(
        await p
          .locator("#tab-panel")
          .evaluate(
            (el) =>
              el.getBoundingClientRect().top >=
              document.querySelector(".tabbar").getBoundingClientRect().bottom -
                1,
          ),
        "tab change shows first field below sticky tabs",
      );
      await reach("#facts button[type=submit]");
      await click(p, "back");
      await click(p, "page", "map");
      await fits("map");
      verify(
        (await p.locator("details.skillinfo[open]:not([hidden])").count()) ===
          0,
        "configured skills folded",
      );
      await click(p, "page", "plug");
      await fits("channels");
      await click(p, "page", "chart");
      await fits("review");
      await click(p, "add");
      await fits("new request");
      await reach("#create textarea");
      await reach("#create button[type=submit]");
      await click(p, "close");
    }

    // Control the front-end clock and a single mock state response.
    const stamp = Date.parse(data.today + "T00:00:00+08:00") + 86400000;
    const tomorrow = new Date(stamp + 28800000).toISOString().slice(0, 10);
    let after = false;
    await go(1440);
    await p.clock.setFixedTime(stamp - 2500);
    await p.route("**/api/state", async (r) => {
      const res = await r.fetch(),
        state = await res.json();
      const paid = state.items.find((x) => x.paid);
      const row = state.items.find((x) => x.id === first.id);
      row.next = tomorrow;
      state.asOf = after
        ? tomorrow + "T00:00:01+08:00"
        : data.today + "T23:59:57+08:00";
      if (after) state.today = tomorrow;
      if (!paid) throw Error("missing fixture");
      await r.fulfill({ response: res, json: state });
    });
    const target = data.items.find((x) => x.paid);
    await p.goto(server.url + "#project/" + target.id + "/track");
    await p.reload();
    await p.locator("#payment-edit > summary").click();
    await p.locator("#memo-edit > summary").click();
    const date = field(p, "on");
    verify(
      (await date.getAttribute("max")) === data.today,
      "before midnight receipt cap",
    );
    await field(p, "note").fill("保留零点前的草稿");
    after = true;
    await p.clock.setFixedTime(stamp + 1000);
    await p.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await p.locator('[name=on][max="' + tomorrow + '"]').waitFor();
    verify(
      (await field(p, "note").inputValue()) === "保留零点前的草稿",
      "receipt cap updates without losing unsaved text",
    );
    await field(p, "note").fill(target.note);
    await click(p, "reset");
    verify(
      (
        await p.locator('.entry[data-val="' + first.id + '"]').innerText()
      ).includes("到期"),
      "new Beijing day moves follow-up to due",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS touch geometry, viewport transitions, sticky summary and simulated Beijing midnight",
    );
  } finally {
    await p?.close();
    await stop(server);
  }
};
