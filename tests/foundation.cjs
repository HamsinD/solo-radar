const { pathToFileURL } = require("node:url"),
  path = require("node:path");
module.exports = async ({ browser, verify }) => {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  const urls = [];
  p.on("request", (r) => urls.push(r.url()));
  try {
    await p.goto(
      pathToFileURL(path.join(__dirname, "../docs/components.html")).href,
    );
    for (const width of [1440, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll("button")].every(
              (b) => innerWidth > 800 || b.offsetHeight >= 44,
            ),
        ),
        "component dimensions " + width,
      );
    }
    verify(
      await p
        .locator("[aria-busy]")
        .evaluate(
          (e) => getComputedStyle(e, "::after").animationName === "none",
        ),
      "reduced motion",
    );
    await p.locator(".primary").click();
    verify(
      await p.locator("details").evaluate((d) => d.open),
      "inspect evidence",
    );
    verify(
      urls.every((u) => u.startsWith("file:")),
      "local assets",
    );
  } finally {
    await p.close();
  }
};
