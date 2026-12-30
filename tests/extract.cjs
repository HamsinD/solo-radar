// The only external transport in this suite is a deterministic stub.
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  submit,
}) => {
  const srv = await start("fixture"),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  let confirmations = 0;
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(srv.url)) errors.push("Unexpected origin");
    if (r.url().endsWith("/api/assist") && r.postDataJSON().confirm)
      confirmations++;
  });
  p.setDefaultTimeout(6000);
  const post = (name, body) =>
    p.evaluate(
      async ([name, body]) => {
        const res = await fetch("/api/" + name, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
          body: JSON.stringify(body),
        });
        const result = await res.json();
        if (!res.ok) throw Error(result.error);
        return result;
      },
      [name, body],
    );
  const scope = p.locator(".extract-card[data-field=scope]");
  const skip = p.locator(".extract-card[data-field=accept]");
  const form = (n) => p.locator("#facts [name=" + n + "]");
  const open = async () => {
    await click(p, "sr-advice", "extract");
    await scope.waitFor();
  };
  try {
    await p.goto(srv.url);
    await p.waitForSelector("[data-act=add]");
    await post("profile", {
      v: 0,
      skills: { sheets: { status: "已实测", sample: "合成测试" } },
    });
    const { id } = await post("add", {
      text: "找人做 Excel，输出三份汇总表，周五交付，核对余额验收，附样本，预算2300元。我叫樊小沫。",
    });
    await post("change", {
      id,
      v: 1,
      op: "facts",
      facts: {
        scope: "旧版范围",
        buyer: "既有手工意见",
        role: "买方",
        rights: "旧授权尚未成立",
        accept: "原验收",
        verdicts: { accept: "已约定" },
      },
    });
    await post("change", {
      id,
      v: 2,
      op: "replied",
      reason: "延期至下周二，调整为两份，含一次修改，联系人：陈小白。",
    });
    const project = srv.url + "/#project/" + id + "/facts";
    await p.goto("about:blank");
    await p.goto(project);
    await form("scope").waitFor();
    await form("scope").fill("本地未保存范围");
    await open();
    verify(
      (await scope.innerText()).includes("本地未保存范围"),
      "compare against unsaved current form",
    );
    verify(
      (await p.locator(".extract-results").innerText()).includes("2,300"),
      "budget preview only",
    );
    verify(
      (await p.locator(".transfer").count()) === 0,
      "offline requires no model",
    );
    verify(
      (await scope.locator(".tag").innerText()) === "本地规则" &&
        (await scope.locator("q mark").count()) > 0,
      "local attribution and verbatim highlights",
    );
    verify(
      (await scope.locator(".extract-current ins").count()) === 1 &&
        (await scope.locator(".extract-current del").count()) === 1,
      "field differences",
    );
    await click(p, "sr-extract-source", "reply");
    await scope.locator("q").filter({ hasText: "两份" }).waitFor();
    verify(
      !(await p.locator(".extract-results").innerText()).includes("三份"),
      "reply isolated from brief",
    );
    await skip.locator("[data-act=sr-extract-skip]").click();
    verify(await skip.locator("textarea").isHidden(), "reject a field");
    const progress = p.locator(".extract-progress [role=status]");
    verify((await progress.innerText()).includes("忽略 1"), "ignored count");
    await scope.locator("[data-act=sr-extract-accept]").click();
    verify((await progress.innerText()).includes("已选 1"), "selected count");
    await scope.locator("textarea").fill("下周二交两份");
    verify(
      (await progress.innerText()).includes("已选 0") &&
        (await p.locator("[data-act=sr-extract-apply]").isDisabled()),
      "editing reopens choice",
    );
    await scope.locator("[data-act=sr-extract-accept]").click();
    p.once("dialog", (d) => d.dismiss());
    await click(p, "sr-extract-apply");
    verify(
      (await form("scope").inputValue()) === "本地未保存范围",
      "declined overwrite protects unsaved evidence",
    );
    p.once("dialog", (d) => d.accept());
    await click(p, "sr-extract-apply");
    verify(
      (await form("scope").inputValue()) === "下周二交两份",
      "selectively apply edit",
    );
    verify(
      (await form("accept").inputValue()) === "原验收" &&
        (await form("review_accept").inputValue()) === "已约定",
      "declined item and verdict untouched",
    );
    verify(
      (await form("kind").inputValue()) === "沿用原文" &&
        (await form("role").inputValue()) === "买方",
      "budget and role unchanged",
    );
    verify((await state(p)).items[0].v === 3, "changes are still drafts");
    verify(
      (await form("scope").getAttribute("data-candidate")) === "local" &&
        (await form("scope").getAttribute("data-candidate-source")) ===
          "reply" &&
        (await p.locator("#facts .candidate-hint").count()) === 1,
      "candidate mark on the selected item only",
    );
    await form("scope").fill("下周二交两份表");
    verify(
      !(await p.locator("#facts .candidate-hint").count()),
      "manual edit clears temporary provenance",
    );
    await form("scope").fill("下周二交两份");
    await form("review_rights").selectOption("未授权");
    await open();
    await skip.locator("[data-act=sr-extract-accept]").click();
    for (const key of ["buyer", "rights"])
      await p
        .locator(
          `.extract-card[data-field=${key}] [data-act=sr-extract-accept]`,
        )
        .click();
    p.once("dialog", (d) => d.accept());
    await click(p, "sr-extract-apply");
    verify(
      (await form("review_accept").inputValue()) === "待核",
      "affirmative review not applied to changed text",
    );
    verify(
      (await form("role").inputValue()) === "待核" &&
        (await form("review_rights").inputValue()) === "未授权",
      "replace affirmative buyer, preserve authorization veto",
    );
    await submit(p, "facts");
    verify(
      (await state(p)).items[0].facts.scope === "下周二交两份",
      "only explicit submit persists",
    );
    await post("ai-config", {
      v: 0,
      provider: "ollama",
      features: ["extract"],
    });
    await p.goto("about:blank");
    await p.goto(project);
    await form("scope").waitFor();
    await open();
    verify(
      await skip.locator("[data-act=sr-extract-accept]").isDisabled(),
      "already copied text cannot be applied twice",
    );
    await p.locator(".scope-editor summary").click();
    const payload = p.locator(".transfer .payload");
    verify(
      !/樊小沫|陈小白|本地未保存范围|旧版范围/.test(
        await payload.textContent(),
      ),
      "minimum scrubbed outgoing data",
    );
    await p.locator(".passage textarea").first().fill("我叫方小碗。");
    verify(
      await p.locator("[data-act=sr-send]").isDisabled(),
      "edit invalidates permission",
    );
    await click(p, "sr-recheck");
    await p.locator(".payload.renewed").waitFor();
    verify(
      !(await payload.textContent()).includes("方小碗") && !confirmations,
      "no call before confirmation",
    );
    await click(p, "sr-send");
    await scope.locator(".tag").filter({ hasText: "模型" }).waitFor();
    verify(
      confirmations === 1 && (await state(p)).items[0].v === 4,
      "one confirmed model call with no writes",
    );
    for (const width of [390, 320]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p
          .locator("#modal")
          .evaluate((x) => x.scrollWidth <= x.clientWidth + 1),
        "candidate layout " + width,
      );
      verify(
        await p
          .locator(".extract button")
          .evaluateAll((nodes) =>
            nodes.every(
              (el) => el.hidden || el.getBoundingClientRect().height >= 44,
            ),
          ),
        "candidate touch size " + width,
      );
    }
    verify(
      (await scope.locator(".tag").innerText()) === "模型建议" &&
        (await skip.locator(".tag").innerText()) === "本地规则",
      "separate per-field origins after model response",
    );
    await scope.locator("[data-act=sr-extract-accept]").click();
    p.once("dialog", (d) => d.accept());
    await click(p, "sr-extract-apply");
    verify(
      (await form("scope").getAttribute("data-candidate")) === "model" &&
        (await state(p)).items[0].v === 4,
      "model candidate stays in the active draft",
    );
    verify(!errors.length, errors.join(","));
  } finally {
    await p.close();
    await stop(srv);
  }
};
