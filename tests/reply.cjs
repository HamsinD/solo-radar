// The temporary reply is a private page note, never a stage or API payload.
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  submit,
  competingEdit,
}) => {
  const server = await start("demo");
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [],
    writes = [];
  p.setDefaultTimeout(5500);
  const privateMarker = "只存在本页的原话甲";
  const L = (s) => p.locator(s);
  const mode = (k) => L("[data-review-mode=" + k + "]").click();
  const topic = (k) => L("[data-review-key=" + k + "]").click();
  const action = (k) => L("[data-review-command=" + k + "]").click();
  const field = (n) => L("#facts [name=" + n + "]");
  const turn = (title) =>
    p.locator(".entry").filter({ hasText: title }).first().click();
  const project = async (title) =>
    (await state(p)).items.find((x) => x.title === title);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (
      !r.url().startsWith(server.url) ||
      r.postData()?.includes(privateMarker)
    )
      errors.push("unexpected transport");
    if (r.url().endsWith("/api/change")) writes.push(r.postDataJSON());
  });
  try {
    await p.goto(server.url);
    const title = "连锁门店订单对账",
      other = "合同字段批量提取";
    await turn(title);
    const initial = await project(title);
    await click(p, "reply", "reply");
    verify(
      await L("#reply-words").evaluate((el) => el === document.activeElement),
      "reply focuses the original words",
    );
    await L("#reply-words").fill(privateMarker + "，周五交模板。");
    await L("#reply-summary").fill("周五交一次模板");
    await topic("scope");
    await action("stash");
    await L("#tab-0[aria-selected=true]").waitFor();
    verify(
      !writes.length && (await project(title)).v === initial.v,
      "stashing neither writes nor registers contact",
    );
    verify(
      !(await p.evaluate(
        (marker) =>
          [
            location.href,
            JSON.stringify(history.state),
            JSON.stringify(localStorage),
            JSON.stringify(sessionStorage),
          ].some((v) => v.includes(marker)),
        privateMarker,
      )),
      "no reply notes in URL, history or browser storage",
    );
    verify(
      !(await p.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
      )),
      "a page reload cannot silently discard the only copy of a reply",
    );
    await turn(other);
    await click(p, "tab", 1);
    await mode("reply");
    verify(
      (await L("#reply-words").inputValue()) === "",
      "a different project has no note",
    );
    await turn(title);
    await click(p, "tab", 0);
    await click(p, "reply", "new");
    verify(
      (await L("#reply-quote").innerText()).includes(privateMarker),
      "exact reply retained on return",
    );
    verify(
      (await field("scope").isVisible()) &&
        (await field("kind").isHidden()) &&
        (await field("rights").isHidden()),
      "only the selected scope is shown",
    );
    verify(
      (await field("scope").inputValue()) === "",
      "a selection does not overwrite evidence",
    );
    await action("use");
    verify(
      (await field("scope").inputValue()) === "周五交一次模板",
      "explicitly apply just the summary",
    );
    await mode("full");
    verify(
      (await field("rights").isVisible()) &&
        (await field("scope").inputValue()) === "周五交一次模板",
      "full and quick editors share the same draft",
    );
    await mode("self");
    verify(
      await field("scope").isVisible(),
      "modified controls remain visible while changing mode",
    );
    await submit(p, "facts");
    const saved = await project(title);
    verify(
      saved.facts.scope === "周五交一次模板" &&
        saved.stage === initial.stage &&
        !saved.reply,
      "independent evidence write without recording a buyer reply",
    );
    verify(
      saved.facts.budget === null &&
        saved.facts.verdicts.rights === "待核" &&
        !saved.verifiedAt,
      "no money or approvals inferred",
    );
    await click(p, "tab", 1);
    await action("continue");
    verify(
      await L("[data-review-command=use]").isHidden(),
      "older scratch notes cannot overwrite a new revision",
    );
    p.once("dialog", (d) => d.accept());
    await action("clear");
    verify(
      (await L("#reply-words").inputValue()) === "",
      "explicit discard removes the temporary text",
    );
    await mode("full");
    await turn("三家门店的月报");
    await click(p, "tab", 1);
    const quoted = await project("三家门店的月报");
    await mode("reply");
    await L("#reply-words").fill("本次加一轮修改");
    await topic("accept");
    await action("check");
    await field("accept").fill("按样本逐项验收，允许一轮修改");
    verify(
      (await field("review_accept").inputValue()) === "待核",
      "changed evidence requires a new decision",
    );
    await field("review_accept").selectOption("已约定");
    await submit(p, "facts");
    const revised = await project("三家门店的月报");
    for (const key of [
      "buyer",
      "role",
      "rights",
      "pilot",
      "scope",
      "budget",
      "niche",
      "service",
      "cost",
      "verdicts",
    ]) {
      verify(
        JSON.stringify(revised.facts[key]) ===
          JSON.stringify(quoted.facts[key]),
        "preserve " + key,
      );
    }
    verify(
      !revised.plan &&
        JSON.stringify(revised.quotes) === JSON.stringify(quoted.quotes),
      "invalidate draft assumptions only",
    );
    await click(p, "tab", 1);
    await action("continue");
    await field("accept").fill("不同页面待核对的口径");
    await L("#review-finish").check();
    await competingEdit(p, revised);
    await L("#facts button[type=submit]").click();
    await L("#modal[open]").waitFor();
    verify(
      (await field("accept").inputValue()) === "不同页面待核对的口径" &&
        (await project("三家门店的月报")).facts.accept === revised.facts.accept,
      "conflict preserves newer record and local input",
    );
    await click(p, "close");
    verify(
      (await L("#reply-words").inputValue()) === "本次加一轮修改",
      "failed save retains the original even if clearing was requested",
    );
    p.once("dialog", (d) => d.accept());
    await turn(other);
    await click(p, "tab", 1);
    await mode("reply");
    await p.setViewportSize({ width: 320, height: 680 });
    await L("#reply-words").fill("预算调整，待确认");
    await topic("budget");
    await action("check");
    await field("kind").selectOption("上限");
    verify(
      (await field("high").isVisible()) &&
        (await field("proof").isVisible()) &&
        (await field("low").isHidden()),
      "conditional inputs work in quick mode",
    );
    verify(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "narrow screen fits",
    );
    await field("high").fill("1800");
    await field("proof").fill("首期整单最高金额");
    verify(
      !(await L("#review-finish").isChecked()),
      "clearing a note requires explicit consent",
    );
    await L("#review-finish").check();
    await submit(p, "facts");
    await click(p, "tab", 1);
    await mode("reply");
    verify(
      (await L("#reply-words").inputValue()) === "" &&
        (await project(other)).facts.budget.high === 1800,
      "receipt consumes only its matching note",
    );
    verify(!errors.length, errors.join(" / ") || "reply flow stays local");
    console.log("PASS reply / scoped evidence / conflict / narrow screen");
  } finally {
    await p.close();
    await stop(server);
  }
};
