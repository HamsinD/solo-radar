// Local onboarding, previews, conflict choices and future-only rule effects.
module.exports = async ({ browser, start, stop, click, state, verify }) => {
  const srv = await start("fixture");
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
    errors = [];
  p.setDefaultTimeout(5800);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(srv.url)) errors.push("unexpected origin");
  });
  const find = (s) => p.locator(s);
  const go = (act, val) => click(p, act, val);
  const closed = () => find("dialog").waitFor({ state: "hidden" });
  const noOverflow = async (sel, label) => {
    for (const width of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 840 });
      verify(
        await find(sel)
          .first()
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        label + " layout " + width,
      );
    }
  };
  const post = (task, x) =>
    p.evaluate(
      async ([task, x]) => {
        const r = await fetch("/api/" + task, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
          body: JSON.stringify(x),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        return data;
      },
      [task, x],
    );
  try {
    await p.goto(srv.url);
    await find(".start-here").waitFor();
    await noOverflow("main", "welcome");
    await go("sr-start", "3");
    verify(
      await find("[data-act=welcome-preview]").evaluate(
        (e) => e === document.activeElement,
      ),
      "jumping to trial does not submit",
    );
    await go("welcome-preview");
    verify(
      !(await state(p)).profile.configured &&
        (await find("#profile [name=enabled]")
          .first()
          .evaluate((e) => e === document.activeElement)),
      "no accidental writes before selecting",
    );
    await go("lib-home");
    await go("lib-example", "sheets");
    await find(".lib-diff").waitFor();
    verify(
      (await find(".lib-pack-group").count()) === 2 &&
        (await find(".lib-fields .delta").count()) >= 10,
      "diff grouped by direction and strategy",
    );
    await noOverflow("dialog", "pack diff");
    await go("lib-apply");
    await closed();
    const imported = await state(p);
    verify(
      !imported.items.length &&
        !imported.profile.configured &&
        imported.ai.provider === "offline",
      "no profile claims, model or leads",
    );
    await go("lib-home");
    await go("lib-example", "sheets");
    await find(".lib-totals").filter({ hasText: "跳过 2" }).waitFor();
    verify(
      !(await find("[data-act=lib-apply]").count()),
      "nothing new cannot submit",
    );
    await go("lib-change", "services:0");
    await find(".lib-totals").filter({ hasText: "另存 1 · 跳过 1" }).waitFor();
    verify(
      (await state(p)).radar.v === imported.radar.v &&
        (await find(".lib-unchanged:not([open])").count()) === 2,
      "choice is preview-only and unchanged fields are collapsed",
    );
    await go("lib-apply");
    await closed();
    const d = await state(p);
    verify(
      Object.keys(d.radar.services).length === 2 &&
        Object.keys(d.radar.plans).length ===
          Object.keys(imported.radar.plans).length,
      "only selected conflict imported",
    );
    await go("lib-home");
    await find("#lib .lib-item").filter({ hasText: "另存 1" }).waitFor();
    p.once("dialog", (dialog) => dialog.accept());
    await go("lib-undo");
    await closed();
    verify(
      Object.keys((await state(p)).radar.services).length === 1,
      "undo single conflict",
    );
    await p.setViewportSize({ width: 390, height: 840 });
    await go("sr-start", "1");
    await find('[data-sid="sheets"] [name=enabled]').check();
    await go("sr-start", "2");
    const goal = find("#profile [name=target]");
    verify(
      await goal.evaluate((el) => el === document.activeElement),
      "keyboard focus on goal",
    );
    await goal.fill("260");
    await go("try-sample");
    await find("#sample-look").waitFor();
    await go("close");
    verify(
      (await goal.inputValue()) === "260" &&
        !(await state(p)).profile.configured,
      "sample preserves unsaved inputs",
    );
    await go("sr-start", "3");
    await go("welcome-preview");
    await find("#create [name=text]").waitFor();
    const profile = (await state(p)).profile;
    verify(
      profile.target === 260 && profile.skills.sheets.status === "可尝试",
      "explicitly save selected settings only",
    );
    const raw = "拟请人做表格，预算 3000 元。";
    await find("#create [name=text]").fill(raw);
    await go("sample");
    await find("#sample-look").waitFor();
    await go("from-example");
    verify(
      (await find("#create [name=text]").inputValue()) === raw,
      "trial cannot overwrite typed project",
    );
    await find("#create button[type=submit]").click();
    await find("#first-look .rule").waitFor();
    verify(
      !(await state(p)).items.length,
      "analysis has no intake side effects",
    );
    p.once("dialog", (dialog) => dialog.accept());
    await go("close");
    await closed();
    const source = await post("add", { text: "素材合并，预算 2000 元。" });
    await post("change", {
      id: source.id,
      v: 1,
      op: "facts",
      facts: { budget: { kind: "单价", proof: "按份计费" } },
    });
    await post("add", { text: "素材合并，整单预算 3300 元。" });
    await p.goto("about:blank");
    await p.goto(srv.url + "/#project/" + source.id);
    await go("lib-learn");
    await find("[name=learn-field]").selectOption("budget");
    await find("[name=learn-word]").fill("素材合并");
    await go("lib-replay");
    await find(".lib-counts").waitFor();
    verify(
      (await find(".lib-counts strong").allTextContents()).join(",") ===
        "2,2,1",
      "hits distinct from actual changes",
    );
    const delta = await find(".lib-replay .delta").first().textContent();
    verify(
      delta.includes("定额") && delta.includes("单价") && delta.includes("→"),
      "explicit before and after values",
    );
    verify(
      (await find(".lib-steady:not([open])").count()) === 1,
      "unchanged matches collapsed",
    );
    await find(".lib-steady summary").click();
    await noOverflow("dialog", "rule comparison");
    await go("lib-enable");
    await closed();
    verify(
      (await state(p)).items.find((r) => r.id === source.id).v === 2,
      "never rewrite manual history",
    );
    verify(!errors.length, errors.join(","));
  } finally {
    await p.close();
    await stop(srv);
  }
};
