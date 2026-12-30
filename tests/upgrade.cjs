// Simulate an old foreground server serving new files, without opening another user's data.
module.exports = async ({ browser, start, stop, verify }) => {
  const srv = await start("demo");
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(5500);
  const requests = [];
  p.on("request", (req) => requests.push(new URL(req.url()).pathname));
  const address = srv.url.replace(/\/$/, "") + "/";
  try {
    await p.route(address, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /<meta name="version" content="[^"]+" \/>/,
        '<meta name="version" content="0.7.1" />',
      );
      await route.fulfill({ response, body });
    });
    await p.goto(address);
    await p.locator(".startup-help").waitFor();
    verify(
      (await p.locator("#startup-title").textContent()) === "工作台文件已升级",
      "older version notice",
    );
    verify(
      (await p.locator(".startup-help [role=alert]").textContent()).includes(
        "备份数据",
      ),
      "personal backup instruction",
    );
    verify(
      !requests.some((s) => s.startsWith("/api/") || s === "/workspace.js"),
      "no requests to old business layer",
    );
    verify(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "notice fits mobile",
    );
    verify(
      await p.evaluate(
        () =>
          document
            .querySelector('meta[name="viewport"]')
            .content.includes("interactive-widget=resizes-content") ===
          "virtualKeyboard" in navigator,
      ),
      "viewport extension limited to supported environments",
    );
    await p.unroute(address);
    await p.locator(".startup-help button").press("Enter");
    await p.locator(".entry").filter({ hasText: "连锁门店订单对账" }).click();
    await p.locator(".letter").waitFor();
    verify(
      (await p.locator("#quick-values").textContent()).includes("263.70"),
      "new server recovered",
    );
    console.log(
      "PASS stale server blocked before first API read, then clean restart",
    );
  } finally {
    await p.close();
    await stop(srv);
  }
};
