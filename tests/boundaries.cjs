const { spawn } = require("node:child_process"),
  { once } = require("node:events"),
  path = require("node:path");
module.exports = async ({ browser, start, stop, click, verify }) => {
  const root = path.resolve(__dirname, "..");
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    for (const n of [40, 41, 77, 80, 81, 160]) {
      const fixture = spawn(
        "python3",
        ["-B", path.join(__dirname, "large_fixture.py"), root, String(n)],
        { stdio: ["pipe", "pipe", "inherit"] },
      );
      try {
        const url = String((await once(fixture.stdout, "data"))[0]).split(
          " ",
        )[0];
        await p.goto(url);
        await p.locator("#detail h2").first().waitFor();
        await p.selectOption("#lane", "全部");
        verify(
          (await p.locator(".entry").count()) === 40 &&
            (await p.locator("#pager").isVisible()) === n > 40,
          "page bound " + n,
        );
        if (n > 40) {
          await p.locator("#pager button").last().click();
          await p.locator(".entry[aria-current=true]").waitFor();
          await p.keyboard.press("k");
          verify((await p.innerText("#pager")).includes("1 /"), "K prev " + n);
          await p.keyboard.press("j");
          verify((await p.innerText("#pager")).includes("2 /"), "J next " + n);
        }
        await click(p, "filters");
        await p.selectOption("#filter [name=sort]", "budget");
        await p.selectOption("#filter [name=service]", "sheets");
        await p.click("#filter [type=submit]");
        for (const width of [1440, 1024]) {
          await p.setViewportSize({
            width,
            height: width === 1440 ? 900 : 768,
          });
          await click(p, "density");
          verify(
            await p.locator("#chips").evaluate(
              (el) =>
                el.scrollHeight <= el.clientHeight + 1 &&
                el.querySelectorAll(".chip").length === 3 &&
                [...el.children].every((b) => {
                  const r = el.getBoundingClientRect(),
                    q = b.getBoundingClientRect();
                  return (
                    q.height >= 32 && q.top >= r.top && q.bottom <= r.bottom + 1
                  );
                }),
            ),
            "complete chip rows " + n + " " + width,
          );
        }
        await p.locator("#chips [data-val=sort]").click();
      } finally {
        fixture.stdin.end();
        if (fixture.exitCode == null) await once(fixture, "exit");
      }
    }
    const s = await start("demo");
    try {
      await p.goto(s.url);
      await p.waitForSelector("#tab-0");
      await p.keyboard.press("Shift+Slash");
      await p.waitForSelector(".helpbody");
      await p.keyboard.press("Shift+Slash");
      verify(!(await p.locator("#modal").isVisible()), "toggle help");
      await click(p, "add");
      await p.fill(
        "#create textarea",
        "找人制作 Excel 自动对账表，预算 2300 元。",
      );
      await p.keyboard.press("Control+Enter");
      await p.waitForSelector("[data-act=save-new]");
      p.once("dialog", (d) => d.accept());
      await p.keyboard.press("Escape");
      await click(p, "tab", 1);
      verify(
        await p
          .locator(".verify-line.paired")
          .evaluateAll(
            (els) =>
              els.length >= 3 &&
              els.every(
                (e) => e.querySelector("select") && e.querySelector("input"),
              ),
          ),
        "review grouping",
      );
      await p.fill("#facts [name=niche]", "核对数量");
      await p.keyboard.press("Control+Enter");
      await p.waitForSelector("#tab-0[aria-selected=true]");
      await click(p, "page", "plug");
      verify(
        await p.locator("#import [type=submit]").isDisabled(),
        "file before import",
      );
      verify(!errors.length, errors.join(","));
    } finally {
      await stop(s);
    }
  } finally {
    await p.close();
  }
};
