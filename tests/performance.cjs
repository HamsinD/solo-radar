// Optional SOLO_LANG=en selects English content and rendering.
// Usage: node tests/performance.cjs [trusted-source] [1000,5000,10000]
const { chromium } = require("playwright"),
  { spawn } = require("node:child_process"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { once } = require("node:events");
const english = process.env.SOLO_LANG === "en";
const root = path.resolve(process.argv[2] || ".");
async function test(browser, n) {
  const child = spawn(
    "python3",
    ["-B", path.join(__dirname, "large_fixture.py"), root, String(n)],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(120000);
  try {
    const [url, version] = String(
      (
        await Promise.race([
          once(child.stdout, "data"),
          once(child, "exit").then(() => {
            throw Error("fixture");
          }),
        ])
      )[0],
    )
      .trim()
      .split(" ");
    const r = {
      version,
      n,
      lang: english ? "en" : "zh",
      browser: browser.version(),
    };
    const measure = async (key, f) => {
      const start = performance.now();
      await f();
      await p.evaluate(
        () =>
          new Promise((ok) =>
            requestAnimationFrame(() => requestAnimationFrame(() => ok())),
          ),
      );
      r[key] = Math.round(performance.now() - start);
    };
    const title = () => p.locator("#detail .subject-line h2");
    await measure("cold", async () => {
      await p.goto(english ? new URL("/?lang=en", url).href : url);
      // Frame polling avoids the long auto-backoff interval of locator.waitFor
      // when a large dashboard finishes just after a poll.
      await p.waitForFunction(
        () =>
          document.querySelector("#detail .subject-line h2")?.getClientRects()
            .length > 0,
      );
    });
    const size = () =>
      p.evaluate(() => {
        const e = performance
          .getEntriesByType("resource")
          .filter((e) => e.name.endsWith("/api/state"))
          .at(-1);
        return [e.decodedBodySize, e.encodedBodySize];
      });
    r.bytes = await size();
    r.firstDetail = await p.evaluate(() => {
      const e = performance
        .getEntriesByType("resource")
        .filter((e) => e.name.endsWith("/api/detail"))
        .at(-1);
      return e?.encodedBodySize || 0;
    });
    r.cards = await p.locator(".entry").count();
    if (english) {
      assert.equal(await p.locator("html").getAttribute("lang"), "en");
      assert.match(await title().innerText(), /Order review/);
      assert.ok(r.cards <= 40);
    }
    await measure("search", async () => {
      await p.fill("#search", english ? "Blue wind chime" : "蓝色风铃");
      await title().filter({ hasText: "00001" }).waitFor();
      assert.equal(await p.locator(".entry").count(), 1);
    });
    await p.fill("#search", "");
    await p.locator(".entry").nth(1).waitFor();
    await measure("filter", async () => {
      await p.locator("[data-act=lane][data-val=优先询问]").click();
      await p
        .locator("[data-act=lane][data-val=优先询问][aria-pressed=true]")
        .waitFor();
      await title().waitFor();
    });
    const second = p.locator(".entry").nth(1),
      name = await second.locator("b").first().textContent();
    await measure("detail", async () => {
      await second.click();
      await title().filter({ hasText: name }).waitFor();
    });
    await p.click("#tab-3");
    await p.fill(
      "#memo [name=note]",
      english ? "Synthetic note" : "合成性能检查",
    );
    await measure("save", async () => {
      await p.click("#memo button");
      await p
        .locator("#detail [data-act=history]")
        .filter({ hasText: "v2" })
        .waitFor();
    });
    r.savedBytes = await size();
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(r));
  } finally {
    child.stdin.end();
    await p.close();
    if (child.exitCode == null) await once(child, "exit");
  }
}
(async () => {
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  );
  try {
    for (const n of (process.argv[3] || "1000,5000,10000").split(","))
      await test(browser, Number(n));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
