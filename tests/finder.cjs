const assert = require("node:assert/strict");
module.exports = async ({ browser, start, stop, click, verify, state }) => {
  const srv = await start("demo"),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
    errors = [];
  p.setDefaultTimeout(5300);
  p.on("pageerror", (e) => errors.push(e.message));
  const active = (sel) =>
    p
      .locator(sel)
      .first()
      .evaluate((el) => el === document.activeElement);
  const open = () => p.keyboard.press("Control+k");
  try {
    await p.goto(srv.url);
    await p.locator(".lead-metrics").waitFor();
    const d = await state(p),
      x = d.items.find((v) => v.title === "连锁门店订单对账");
    verify(
      await p
        .locator(".lead-metrics")
        .innerText()
        .then((s) => s.includes("高于目标") && s.includes("63.70")),
      "confirmed rate delta",
    );
    verify(
      (await p.locator(".content blockquote").first().textContent()) === x.text,
      "lossless highlights",
    );
    for (const [kind, name] of [
      ["quantity", "scope"],
      ["budget", "kind"],
      ["due", "scope"],
    ]) {
      await p
        .locator(".e-" + kind)
        .first()
        .locator("..")
        .press("Enter");
      verify(
        await active("#facts [name=" + name + "]"),
        kind + " follows the source into the editor",
      );
      verify(
        (await p.locator("#facts").getAttribute("data-focused")) === "yes" &&
          !(await p.locator("#facts [name=buyer]").isVisible()),
        "source opens only the relevant review section",
      );
      await click(p, "tab", 0);
    }
    await click(p, "tab", 2);
    const field = p.locator("#plan [name=production]");
    await field.fill("7.25");
    await p.locator("#plan[data-result=valid]").waitFor();
    await click(p, "density");
    verify(
      (await p.locator(".compact #cards .changed-price:visible").count()) ===
        1 && (await field.inputValue()) === "7.25",
      "switch density protects draft",
    );
    await field.focus();
    await open();
    const cmd = p.locator("#command");
    await cmd.fill("三家门店");
    await cmd.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    verify(await cmd.isVisible(), "composition Enter does not navigate");
    await cmd.press("Escape");
    verify(await active("#plan [name=production]"), "returns to editor");
    await open();
    await cmd.fill("三家门店");
    p.once("dialog", (v) => v.dismiss());
    await cmd.press("Enter");
    verify(
      (await field.inputValue()) === "7.25",
      "navigation cancellation preserves edit",
    );
    await open();
    await cmd.fill("三家门店");
    p.once("dialog", (v) => v.accept());
    await cmd.press("Enter");
    await p.locator(".heading h2", { hasText: "三家门店" }).waitFor();
    verify(
      !decodeURIComponent(p.url()).includes("三家门店"),
      "command private",
    );
    await open();
    verify(
      (await p.locator("#choices").innerText()).includes("最近查看"),
      "recent local navigation",
    );
    await cmd.press("ArrowDown");
    verify(
      (await cmd.getAttribute("aria-activedescendant")) === "opt-1",
      "active descendant",
    );
    await cmd.fill("无结果xxxx");
    verify((await cmd.getAttribute("aria-activedescendant")) === null, "empty");
    await cmd.fill("能力地图");
    await cmd.press("Enter");
    await p.locator("#profile").waitFor();
    await open();
    await cmd.fill("商机清单");
    await cmd.press("Enter");
    await click(p, "help");
    await p.locator("#quick-keys").uncheck();
    await p.keyboard.press("Escape");
    verify(
      !(await p.locator(".single:visible").count()),
      "single-key hints disabled",
    );

    await p.setViewportSize({ width: 320, height: 768 });
    await p.locator(".small-command").click();
    await cmd.fill("门店");
    verify(
      (await p.locator("#choices [role=option]").count()) > 0,
      "touch command palette",
    );
    await cmd.press("Escape");
    const evidence = await p.evaluate(async () => {
      const { original } = await import("/finder.js");
      const text =
        "无需先付押金，不要求无限修改，预算￥2500，期望3天内。<b>尾款</b>";
      const proof = "预算￥2500",
        x = {
          text,
          analysis: { budget: { proof, kind: "定额" }, confirmed: true },
          facts: { budget: { proof } },
        };
      const div = document.createElement("div");
      div.innerHTML = original(x, false);
      return [
        div.textContent === text,
        !div.querySelector(".e-risk,b"),
        div.querySelector(".verified")?.textContent,
      ];
    });
    assert.deepEqual(evidence, [true, true, "预算￥2500"]);
    assert.deepEqual(errors, []);
  } finally {
    await p.close();
    await stop(srv);
  }
};
