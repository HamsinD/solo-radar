module.exports = async ({ browser, start, stop, click, state, verify }) => {
  const srv = await start("demo");
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  p.setDefaultTimeout(5500);
  try {
    await p.goto(srv.url);
    await click(p, "page", "map");
    const before = await state(p);
    await click(p, "lib-home");
    await click(p, "lib-example", "sheets");
    await p.locator(".lib-diff").waitFor();
    verify(
      (await state(p)).radar.v === before.radar.v,
      "preview does not write",
    );
    await click(p, "lib-apply");
    await p.locator("#lib").waitFor({ state: "detached" });
    let s = await state(p);
    verify(
      Object.keys(s.radar.services).length === 1 &&
        s.radar.selected === before.radar.selected,
      "local import preserves selected query",
    );
    await click(p, "lib-home");
    await p.locator("#library-out summary").click();
    await p.locator(".lib-checks input").first().check();
    await click(p, "lib-export");
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      click(p, "lib-download"),
    ]);
    verify(
      download.suggestedFilename() === "solo-radar-v1.json",
      "explicit export",
    );
    await click(p, "lib-back");
    await p.locator("#sector-file").setInputFiles(await download.path());
    await click(p, "lib-file");
    await p.locator(".lib-diff").waitFor();
    verify(
      (await p.locator(".lib-diff").innerText()).includes("重名跳过"),
      "same-name skip",
    );
    await click(p, "lib-back");
    await click(p, "lib-undo");
    await p.locator("#lib").waitFor({ state: "detached" });
    verify(!Object.keys((await state(p)).radar.services).length, "undo");
    await click(p, "page", "desk");
    await click(p, "daily", "推荐报价");
    const ready = (await state(p)).items.find(
      (x) => x.title === "三家门店的月报",
    );
    await p.setViewportSize({ width: 320, height: 700 });
    await click(p, "open", ready.id);
    await click(p, "lib-learn");
    await p.locator("[name=learn-field]").selectOption("service");
    await p.locator("[name=learn-word]").fill("月报");
    await click(p, "lib-replay");
    await p.locator(".lib-replay").waitFor();
    verify(
      await p.evaluate(
        () =>
          document.querySelector("dialog").scrollWidth <=
          document.querySelector("dialog").clientWidth + 1,
      ),
      "narrow preview",
    );
    await click(p, "lib-enable");
    await p.locator("#lib").waitFor({ state: "detached" });
    verify(
      (await state(p)).items.find((x) => x.id === ready.id).v === ready.v,
      "no retroactive changes",
    );
    await click(p, "page", "map");
    await click(p, "lib-rules");
    await click(p, "lib-disable");
    await p.locator("#lib").waitFor({ state: "detached" });
    await click(p, "lib-rules");
    await click(p, "lib-resume");
    await click(p, "lib-enable");
    await p.locator("#lib").waitFor({ state: "detached" });
    await click(p, "lib-rules");
    await click(p, "lib-revoke");
    await p.locator("#lib").waitFor({ state: "detached" });
    await click(p, "lib-rules");
    verify(!(await p.locator("#lib .lib-item").count()), "rule revoked");
    verify(!errors.length, JSON.stringify(errors));
  } finally {
    await p.close();
    await stop(srv);
  }
};
