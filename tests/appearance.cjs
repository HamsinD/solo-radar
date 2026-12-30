// Check actual computed styles and money/time edge cases in a fresh browser.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
module.exports = async ({ browser, start, stop, verify, click, field }) => {
  const server = await start("demo"),
    p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(4800);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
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
  const valid = () => p.locator('#plan[data-result="valid"]').waitFor();
  const colors = async () => {
    const ratios = await p.evaluate(() => {
      function luminance(rgb) {
        const a = rgb
          .match(/\d+/g)
          .slice(0, 3)
          .map((n) => {
            const x = n / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
      }
      const ratio = (fg, bg) => {
        const x = luminance(fg),
          y = luminance(bg);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };
      const root = getComputedStyle(document.documentElement),
        token = (k) => root.getPropertyValue("--" + k).trim();
      const rgb = (c) => {
        const el = document.createElement("span");
        el.setAttribute("class", "contrast-probe");
        document.body.append(el);
        el.style.color = c;
        const r = getComputedStyle(el).color;
        el.remove();
        return r;
      };
      const search = document.querySelector("#search"),
        s = getComputedStyle(search);
      return {
        placeholder: ratio(
          getComputedStyle(search, "::placeholder").color,
          s.backgroundColor,
        ),
        edge: ratio(s.borderTopColor, s.backgroundColor),
        danger: ratio(rgb(token("danger")), rgb(token("danger-bg"))),
        good: ratio(rgb(token("good")), rgb(token("good-bg"))),
        warn: ratio(rgb(token("warn")), rgb(token("warn-bg"))),
        candidate: ratio(rgb(token("candidate")), rgb(token("candidate-bg"))),
        primary: ratio("rgb(255,255,255)", rgb(token("accent"))),
      };
    });
    console.log(
      "contrast ratios",
      Object.fromEntries(
        Object.entries(ratios).map(([k, v]) => [k, v.toFixed(2)]),
      ),
    );
    for (const [role, value] of Object.entries(ratios))
      verify(value >= (role === "edge" ? 3 : 4.5), role + " contrast " + value);
  };
  try {
    await p.goto(server.url);
    await p.locator(".draft").waitFor();
    await colors();
    verify(
      await p
        .locator(".tag.mode")
        .evaluate(
          (el) =>
            getComputedStyle(el).borderStyle === "dashed" &&
            !el.matches(".warn,.good,.danger"),
        ),
      "neutral demo mode",
    );
    verify(
      await p
        .locator("#detail .draft")
        .evaluate((el) => getComputedStyle(el).borderWidth === "1px"),
      "draft surface",
    );
    const next = p.locator(".entry").nth(1);
    await next.hover();
    verify(
      await next.evaluate(
        (el) => getComputedStyle(el).borderColor === "rgba(0, 0, 0, 0)",
      ),
      "no hover border flash",
    );
    await p.locator(".entry").filter({ hasText: "三家门店的月报" }).click();
    verify(
      (await p.locator(".ruler .positive").count()) === 1 &&
        (await p.locator(".heading .tag.good").isVisible()),
      "verified positive only",
    );
    await shot("qualified");
    await click(p, "tab", 2);
    for (const [k, v] of Object.entries({
      target: 200,
      production: 1.01,
      fee: 0,
      cost: 0,
      meeting: 0,
      acquisition: 0,
      rework: 0,
      reserve: 0,
      price: 202,
    }))
      await field(p, k).fill(String(v));
    await valid();
    const result = () => p.locator("#estimate .runway").innerText();
    verify(
      (await result()).includes("1 小时 36 秒") &&
        (await result()).includes("无余量") &&
        !(await p.locator(".ruler .excess").count()),
      "exact hour and 36 seconds",
    );
    for (const price of ["201.99", "202.01"]) {
      await field(p, "price").fill(price);
      await valid();
      verify((await result()).includes("少于 1 分钟"), "sub minute " + price);
    }
    await field(p, "cost").fill("900");
    await valid();
    verify(
      (await result()).includes("最多 0 分") &&
        (await p.locator(".ruler .excess").count()) === 1,
      "no capacity",
    );
    verify(!(await p.locator("#estimate .good").count()), "overrun not green");
    await p.reload();
    await click(p, "tab", 3);
    verify(
      !(await p
        .locator("#memo [type=submit]")
        .evaluate((el) => el.classList.contains("primary"))),
      "secondary memo",
    );
    await click(p, "page", "map");
    verify(
      await p
        .locator("progress")
        .first()
        .evaluate(
          (el) =>
            el.getBoundingClientRect().height <= 6 &&
            el.getAttribute("aria-valuetext"),
        ),
      "native labelled progress",
    );
    await shot("skills");
    await click(p, "page", "plug");
    verify(
      await p
        .locator(".source")
        .first()
        .evaluate((n) => getComputedStyle(n).cursor === "default"),
      "disabled source cursor",
    );
    await shot("channels");
    const file = p.locator("input[type=file]");
    await file.focus();
    verify(
      await file.evaluate(
        (el) =>
          el === document.activeElement &&
          getComputedStyle(el.parentElement).outlineStyle !== "none",
      ),
      "file selection visible focus",
    );
    await file.setInputFiles({
      name: "测试委托.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("text,source\n需要表格自动化,脱敏样本"),
    });
    verify(
      (await p.locator("#file-name").innerText()) === "测试委托.csv",
      "chosen file label",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS visual semantics, economic boundaries and input affordances",
    );
  } finally {
    await p.close();
    await stop(server);
  }
};
