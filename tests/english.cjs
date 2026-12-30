// Browser acceptance for the English entry point. Synthetic data and local requests only.
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  submit,
}) => {
  const server = await start("demo", "en");
  const p = await browser.newPage({
    locale: "en-US",
    timezoneId: "America/New_York",
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const q = (s) => p.locator(s),
    go = (a, v) => click(p, a, v),
    text = (s) => q(s).innerText();
  p.setDefaultTimeout(6000);
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  const origin = new URL(server.url).origin;
  await p.route(/^https?:/i, (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    problems.push("Unexpected external resource");
    return route.abort();
  });
  const scan = async (name, axe = false) => {
    const res = await p.evaluate(async (check) => {
      await new Promise((ok) =>
        requestAnimationFrame(() => requestAnimationFrame(ok)),
      );
      const han = /[\u3400-\u9fff]/;
      const live = [...document.querySelectorAll("body *")].filter(
        (el) =>
          el.offsetWidth &&
          el.offsetHeight &&
          !el.closest("pre,[data-act=language],.raw,script,style,option"),
      );
      const labels = live
        .flatMap((el) => [
          ...Array.from(el.childNodes)
            .filter((t) => t.nodeType === 3)
            .map((t) => t.nodeValue),
          el.title,
          el.getAttribute("placeholder"),
          el.getAttribute("aria-label"),
        ])
        .filter((x) => x && han.test(x))
        .map((s) => s.slice(0, 55));
      const failures = check
        ? (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "best-practice",
                ],
              },
              resultTypes: ["violations"],
            })
          ).violations.map((x) => [
            x.id,
            x.nodes[0].target,
            x.nodes[0].failureSummary.slice(0, 96),
          ])
        : [];
      return {
        labels: [...new Set(labels)],
        overflow: document.documentElement.scrollWidth - innerWidth,
        failures,
      };
    }, axe && !!process.env.SOLO_AXE);
    if (res.labels.length || res.overflow > 1 || res.failures.length)
      problems.push([name, res]);
    else verify(true, name);
  };
  const signature = async () =>
    JSON.stringify(
      (await state(p)).items.map((r) => [
        r.id,
        r.title,
        r.text,
        r.v,
        r.stage,
        r.quotes.length,
      ]),
    );
  const login = async () => {
    await p.goto(server.url);
    await q(".letter").waitFor();
  };
  try {
    if (process.env.SOLO_AXE)
      await p.addInitScript({ path: require.resolve("axe-core/axe.min.js") });
    await p.goto(origin);
    await q(".letter").waitFor();
    verify(
      (await q("html").getAttribute("lang")) === "en" &&
        (await text("header")).includes("Leads"),
      "English demo starts in English on the bare port",
    );
    await login();
    verify(
      new URL(p.url()).searchParams.get("lang") === "en" &&
        (await q("html").getAttribute("lang")) === "en",
      "English entry",
    );
    const original = await signature();
    verify(
      (await state(p)).items.length === 12 && !/[\u3400-\u9fff]/.test(original),
      "native demo records",
    );
    const title = await text(".heading h2");
    await scan("dashboard", true);
    verify(
      title.includes("reconciliation") &&
        (await text("#quick-values")).includes("263.70") &&
        (await text("#quick-values")).includes("1,523") &&
        (await text("#quick-values")).includes("2h9m"),
      "4h with buffer",
    );
    verify(
      (await q(".letter [data-act=copy]").boundingBox()).y < 520,
      "inquiry in first screen",
    );
    await p.evaluate(() => {
      navigator.clipboard.writeText = async (s) => {
        window.testCopy = s;
      };
    });
    await go("copy");
    verify(
      (await p.evaluate(() => window.testCopy))?.includes("redacted samples"),
      "English client inquiry",
    );
    await go("language");
    await q('html[lang="zh-CN"]').waitFor();
    await p.reload();
    await q(".letter").waitFor();
    verify(
      new URL(p.url()).searchParams.get("lang") === "zh" &&
        (await q("html").getAttribute("lang")) === "zh-CN",
      "explicit preference overrides English port",
    );
    verify(
      (await text("header")).includes("商机") &&
        (await text(".heading h2")) === title &&
        (await text(".draft")).includes("您好"),
      "language leaves original text intact",
    );
    await go("language");
    await q('html[lang="en"]').waitFor();
    await q("#quick-hours").fill("");
    await go("language");
    verify(
      (await q("#quick-hours").inputValue()) === "" &&
        (await q("html").getAttribute("lang")) === "en",
      "unfinished quick estimate is preserved",
    );
    await q("#quick-hours").fill("7");
    await q('#quick-trial[data-result="valid"]').waitFor();
    const risky = await text("#quick-values");
    verify(
      risky.includes("182.56") &&
        risky.includes("2,189") &&
        risky.includes("51m"),
      "7h buffered time and rate " + risky,
    );
    const customInquiry = "Can we review the first twelve files together?";
    await go("decision-edit");
    await q("#local-inquiry").fill(customInquiry);
    await go("decision-edit");
    await go("language");
    await q('html[lang="zh-CN"]').waitFor();
    verify(
      (await text(".letter .draft")) === customInquiry &&
        (await text(".letter .meta")).includes("保留原语言") &&
        (await q("#quick-hours").inputValue()) === "7" &&
        (await text("#quick-values")).includes("182.56"),
      "keep draft and valid trial when switching language",
    );
    await go("language");
    await q('html[lang="en"]').waitFor();
    verify(
      (await text(".letter .draft")) === customInquiry &&
        (await text("#quick-values")).includes("51m"),
      "English trial and private contents survive a round trip",
    );
    await go("decision-edit");
    await go("decision-reset");
    await go("decision-edit");
    await go("tab", 1);
    await scan("evidence", true);
    await go("sr-advice", "extract");
    await q(".extract-card").first().waitFor();
    await scan("extraction", true);
    await go("close");
    await go("tab", 2);
    await scan("estimate", true);
    const production = q("#full-production");
    await production.fill("6.5");
    await q("#plan[data-result=valid]").waitFor();
    await go("language");
    verify(
      (await production.inputValue()) === "6.5" &&
        (await q("html").getAttribute("lang")) === "en",
      "unsaved changes survive language request",
    );
    await production.fill("4");
    await q("#plan[data-result=valid]").waitFor();
    await go("client-create");
    for (const [key, val] of Object.entries({
      term: "Five working days",
      delivery: "A reconciliation workbook",
      price: "2000",
      revisions: "One round of adjustments",
      acceptance: "Totals agree with sample",
      payment: "After acceptance",
    }))
      await q("#client-editor [name=" + key + "]")
        .first()
        .fill(val);
    await q("#client-editor button[type=submit]").click();
    await q("#quote-sheet").waitFor();
    const quote = await text("#quote-sheet");
    verify(
      quote.includes("reconciliation workbook") &&
        /2,?000/.test(quote) &&
        !/\b(?:buffer|hourly|profit|target|costs?)\b|[\u3400-\u9fff]/i.test(
          quote,
        ),
      "public quote excludes internal figures " + quote.slice(0, 190),
    );
    await scan("client quote", true);
    p.once("dialog", (d) => d.accept());
    await go("close");
    await go("tab", 3);
    await scan("follow-up", true);
    await go("history");
    await q(".revision > summary").first().click();
    await scan("history");
    await go("close");
    await go("tab", 0);
    await go("density");
    await scan("compact");
    await go("density");
    await p.keyboard.press("Control+k");
    await q("#command").fill("monthly report");
    await q("#command").dispatchEvent("keydown", {
      key: "Enter",
      isComposing: true,
    });
    verify(await q("#command").isVisible(), "IME preserved");
    await q("#command").press("Enter");
    await q(".heading h2").filter({ hasText: "Monthly report" }).waitFor();
    await p.reload();
    await q(".heading h2").filter({ hasText: "Monthly report" }).waitFor();
    verify(
      !p.url().includes("monthly") && p.url().includes("lang=en"),
      "private language-aware route",
    );
    await p.goBack();
    await q(".heading h2").filter({ hasText: title }).waitFor();
    for (const page of ["map", "chart", "plug", "desk"]) {
      await go("page", page);
      await scan(page, true);
    }
    await go("add");
    const brief = q("#create [name=text]");
    for (const [raw, expected] of [
      [
        "I need an Excel script. Budget USD 3,000. Contact: Pat Rivers, buyer@example.test",
        "currency",
      ],
      ["Please add captions. 2,000 RMB per video", "video"],
      ["We need a WeChat mini program. Budget CNY 3,000.", "3,000"],
    ]) {
      await brief.fill(raw);
      await q("#create button[type=submit]").click();
      await q("#intake-title").waitFor();
      const preview = await text("dialog");
      verify(
        preview.toLowerCase().includes(expected) &&
          !/Pat Rivers|buyer@example/.test(await text(".intake-review")),
        "intake " + expected + " " + preview.slice(-245),
      );
      await scan("intake " + expected);
    }
    p.once("dialog", (d) => d.accept());
    await p.keyboard.press("Escape");
    verify(
      original === (await signature()),
      "preview, language and client drafts are read-only",
    );
    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [801, 800],
      [768, 810],
      [390, 844],
      [360, 760],
      [320, 700],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(85);
      if (width <= 800 && (await q("#detail [data-act=back]").isVisible()))
        await go("back");
      await scan("lead list " + width, width === 390);
      if (width <= 800) await q("#cards .entry").first().click();
      await go("tab", 0);
      await scan("decision " + width, width === 390);
      await go("tab", 2);
      await scan("pricing " + width, width === 390);
      await go("tab", 0);
    }
    await p.setViewportSize({ width: 1360, height: 880 });
    await p.waitForTimeout(90);
    await q(".entry")
      .filter({ hasText: "Monthly report for three stores" })
      .click();
    await go("next");
    await submit(p, "stage");
    const stage = (k) => q("#stage [name=" + k + "]");
    await stage("op").selectOption("won");
    await stage("reason").fill("Accepted by the demo client.");
    await submit(p, "stage");
    await q(".work-panel").waitFor();
    await scan("work log", true);
    await go("work-settle");
    for (const [k, v] of Object.entries({
      amount: "2600",
      production: "4",
      rework: "1",
      meeting: "0.5",
      acquisition: "0.5",
      fee: "10",
      cost: "40",
      reason: "Demo receipt checked against order",
    }))
      await stage(k).fill(v);
    await submit(p, "stage");
    const paid = (await state(p)).items.find((x) =>
      x.title.includes("Monthly report"),
    );
    verify(
      paid.stage === "settled" && paid.paid.amount === 2600,
      "English settlement saved",
    );
    await go("page", "chart");
    await scan("earnings after payment", true);
    verify(!problems.length, JSON.stringify(problems).slice(0, 3100));
    console.log(
      "PASS English demo, client quote, decision, model preview, language switch, routes, intake, settlement and 320–1440 px",
    );
  } catch (e) {
    if (problems.length) console.error(JSON.stringify(problems).slice(0, 2200));
    throw e;
  } finally {
    await p.close();
    await stop(server);
  }
};
