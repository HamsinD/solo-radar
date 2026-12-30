// Multi-page flows on a synthetic, disposable legacy store.
const path = require("node:path"),
  { spawn } = require("node:child_process"),
  { once } = require("node:events");
module.exports = async ({ browser, submit, verify, click, wait, state }) => {
  const root = path.resolve(__dirname, "..");
  const child = spawn(
    "python3",
    ["-B", path.join(__dirname, "large_fixture.py"), root, "141"],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const errors = [],
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const b = await browser.newPage();
  for (const t of [p, b]) {
    t.setDefaultTimeout(5500);
    t.on("pageerror", (e) => errors.push(e.message));
  }
  try {
    const url = String((await once(child.stdout, "data"))[0])
      .trim()
      .split(" ")[0];
    const name = () => p.locator("#detail .subject-line h2");
    const selected = () =>
      p.locator(".entry[aria-current=true] b").first().textContent();
    const settled = async () =>
      await name()
        .filter({ hasText: await selected() })
        .waitFor();
    await p.goto(url);
    await name().waitFor();
    const first = await selected();
    verify((await p.locator(".entry").count()) === 40, "limited cards");
    const all = await state(p);
    verify(
      all.items.length === 141 &&
        !JSON.stringify(all.items).includes("蓝色风铃"),
      "no body sent on list fetch",
    );
    await p.locator("#pager button").last().click();
    await settled();
    verify((await selected()) !== first, "page advanced");
    const start2 = await selected();
    await p.keyboard.press("k");
    await settled();
    verify(
      (await p.locator("#pager").innerText()).includes("1 / 4"),
      "keyboard previous page",
    );
    await p.keyboard.press("j");
    await settled();
    verify((await selected()) === start2, "keyboard next page");
    await click(p, "tab", 3);
    await p.fill("#memo [name=note]", "个人保留草稿");
    p.once("dialog", (d) => d.dismiss());
    await p.locator("#pager button").last().click();
    verify(
      (await p.inputValue("#memo [name=note]")) === "个人保留草稿",
      "guard paging while editing",
    );
    await submit(p, "memo");
    await wait(p, "历史 v2");
    verify(
      (await p.locator("#pager").innerText()).includes("2 / 4"),
      "position after delta",
    );
    await p.fill("#search", "个人保留草稿");
    await wait(p, "1 项");
    verify(!decodeURIComponent(p.url()).includes("个人保留"), "no URL query");
    await p.fill("#search", "蓝色风铃");
    await name().filter({ hasText: "00001" }).waitFor();
    await p.fill("#search", "");
    await p.locator(".entry").nth(1).waitFor();
    await click(p, "page", "map");
    await click(p, "ability");
    await settled();
    verify(
      (await p.locator("#count").textContent()).includes("94"),
      "full ability drill",
    );
    await click(p, "filters");
    await p.selectOption("#filter [name=sort]", "budget");
    await p.click("#filter button[type=submit]");
    verify(
      (await p.locator("#count").textContent()).includes("94"),
      "retain scope on sort",
    );
    await p.locator("#pager button").last().click();
    await settled();
    const next = await selected();
    await b.goto(p.url());
    await b.locator("#detail h2").filter({ hasText: next }).waitFor();
    await click(p, "tab", 3);
    await click(b, "tab", 3);
    await p.fill("#memo [name=note]", "分页未保存");
    await b.fill("#memo [name=note]", "分页新记录");
    await submit(b, "memo");
    await p.click("#memo button");
    await wait(p, "记录已有更新");
    verify(
      /分页新记录/.test(await p.locator("#modal").innerText()),
      "conflict resolves with full row",
    );
    await click(p, "close");
    verify(
      (await p.inputValue("#memo [name=note]")) === "分页未保存",
      "conflict retains draft",
    );
    for (const width of [320, 390, 768]) {
      await b.setViewportSize({ width, height: 844 });
      if (await b.locator("[data-act=back]").isVisible())
        await click(b, "back");
      await b.locator("#pager button").first().click();
      await b.locator(".entry").nth(10).click();
      await b.locator("#tab-0").waitFor();
      await click(b, "sr-advice", "buyer");
      await b.locator(".scope-editor summary").click();
      verify(
        await b.evaluate(
          () =>
            document.querySelector("#modal").scrollWidth <=
            document.querySelector("#modal").clientWidth + 1,
        ),
        "editor fits " + width,
      );
      await click(b, "close");
      await click(b, "back");
      verify(
        await b.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "list fits " + width,
      );
    }
    verify(!errors.length, errors.join(","));
  } finally {
    child.stdin.end();
    await p.close();
    await b.close();
    if (child.exitCode == null) await once(child, "exit");
  }
};
