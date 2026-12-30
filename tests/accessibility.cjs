// Optional local audit of rendered desktop and mobile screens. axe-core is a
// development dependency only. Never send the page or its data to a service.
const assert = require("node:assert/strict");
module.exports = async ({
  browser,
  start,
  stop,
  click,
  verify,
  state,
  submit,
}) => {
  const demo = await start("demo"),
    fresh = await start("fixture"),
    failures = [];
  try {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [720, 450],
    ]) {
      const p = await browser.newPage({ viewport: { width, height } });
      try {
        p.setDefaultTimeout(6000);
        p.on("dialog", (h) => h.accept());
        await p.addInitScript({ path: require.resolve("axe-core/axe.min.js") });
        await p.goto(demo.url);
        await p.locator(".entry").first().waitFor();
        const scan = async (label) => {
          await p.evaluate(() =>
            Promise.all(
              document
                .getAnimations()
                .filter((a) =>
                  Number.isFinite(a.effect.getComputedTiming().endTime),
                )
                .map((a) => a.finished.catch(() => {})),
            ),
          );
          const issues = await p.evaluate(async () => {
            const result = await window.axe.run(document, {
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
            });
            return result.violations.map((v) => ({
              rule: v.id,
              items: v.nodes.length,
              target: v.nodes[0].target.join(" "),
              why: v.nodes[0].failureSummary.slice(0, 230),
            }));
          });
          if (issues.length) failures.push({ width, label, issues });
          if (!issues.length) verify(issues.length === 0, width + " " + label);
        };
        await scan("desk");
        await click(p, "density");
        await scan("compact");
        await click(p, "density");
        await p.keyboard.press("Control+k");
        await p.locator("#command").waitFor();
        await scan("commands");
        await p.keyboard.press("Escape");
        if (width <= 800) {
          await p.locator(".entry").first().click();
          await scan("detail");
        }
        await click(p, "trace");
        await p.locator(".credit-trace").waitFor();
        await scan("source-trace");
        await click(p, "close");
        await click(p, "sr-advice", "buyer");
        await p.locator(".transfer").waitFor();
        await scan("local-buyer");
        await click(p, "sr-task", "questions");
        await p.locator(".rule-result").waitFor();
        await scan("questions");
        await click(p, "close");
        for (const tab of [1, 2, 3]) {
          await click(p, "tab", tab);
          await scan("tab" + tab);
          if (tab === 2) {
            await click(p, "client-create");
            await scan("client-editor");
            for (const [key, value] of Object.entries({
              term: "五天",
              delivery: "交付表格",
              payment: "验收后付款",
              revisions: "一轮",
              price: "2000",
              acceptance: "合成核对",
            }))
              await p.fill("#client-editor [name=" + key + "]", value);
            await p.click("#client-editor [type=submit]");
            await p.waitForSelector("#quote-sheet");
            await scan("client-print-preview");
            await click(p, "close");
          }
          if (tab === 1) {
            await click(p, "sr-advice", "extract");
            await p.locator(".extract-card").first().waitFor();
            await scan("extract-candidates");
            await click(p, "close");
          }
        }
        await click(p, "history");
        await p.locator(".revision > summary").first().click();
        await scan("revision");
        await click(p, "close");
        await click(p, "tab", 2);
        await p.locator("#plan [name=production]").fill("");
        await scan("invalid");
        await p.locator("#plan [name=production]").fill("4");
        await p.locator("#plan[data-result=valid]").waitFor();
        if (width <= 800) await click(p, "back");
        await click(p, "filters");
        await scan("filters");
        await click(p, "close");
        await click(p, "help");
        await scan("help");
        await click(p, "close");
        await click(p, "add");
        await scan("create");
        await p
          .locator("#create textarea")
          .fill("需要合并订单，预算 2000 元。");
        await p.locator("#create button[type=submit]").click();
        await p.waitForSelector("#intake-title");
        await scan("intake");
        await click(p, "sr-preview");
        await p.locator(".transfer").waitFor();
        await scan("inline-preview");
        await click(p, "close");
        await click(p, "sr-model");
        await scan("offline");
        for (const id of ["ollama", "custom"]) {
          await p.locator('[name="provider"][value="' + id + '"]').check();
          await scan("model-" + id);
        }
        await click(p, "close");
        if (width === 1440) {
          // Seed a real local rule once, so each viewport scans its action buttons.
          await click(p, "daily", "推荐报价");
          const ready = (await state(p)).items.find(
            (x) => x.title === "三家门店的月报",
          );
          await click(p, "open", ready.id);
          await click(p, "lib-learn");
          await p.locator("[name=learn-field]").selectOption("service");
          await p.locator("[name=learn-word]").fill("月报");
          await scan("rule-editor");
          await click(p, "lib-replay");
          await p.locator(".lib-replay").waitFor();
          await scan("rule-preview");
          await click(p, "lib-enable");
          await p.locator("#lib").waitFor({ state: "detached" });
        }
        for (const page of ["map", "chart", "plug"]) {
          await click(p, "page", page);
          await scan(page);
          if (page === "map") {
            await click(p, "sr-service", "");
            await scan("service");
            await click(p, "close");
            await click(p, "lib-home");
            await p.locator(".lib-examples").waitFor();
            await scan("industry-pack");
            await click(p, "lib-example", "sheets");
            await p.locator(".lib-diff").waitFor();
            await scan("industry-preview");
            await click(p, "close");
            await click(p, "lib-rules");
            await p.locator("#lib .lib-item").first().waitFor();
            await scan("personal-rules");
            await click(p, "close");
          }
          if (page === "chart") {
            await p.locator("[data-trend-toggle]").click();
            await scan("trend-details");
            await click(p, "client-compare");
            await p.waitForSelector("#variance");
            await scan("variance");
            await click(p, "close");
            await click(p, "client-csv");
            await p.waitForSelector("[data-act=client-download]");
            await scan("csv");
            await click(p, "close");
            await p.locator('[data-credit="terms"]').click();
            await scan("keyword-attribution");
            await click(p, "sr-advice", "review");
            await p.locator(".transfer").waitFor();
            await scan("review-decision");
            await click(p, "close");
          }
        }
        await click(p, "sr-plan", "");
        await scan("plan");
        await click(p, "sr-rehearse");
        await p.locator("#plan-feedback .receipt-graph").waitFor();
        await scan("local-preview");
        await click(p, "close");
        await click(p, "sr-channel", "");
        await scan("feed");
        await click(p, "sr-example");
        await p.locator("[data-act=sr-hints]").waitFor();
        await scan("mapping");
        await click(p, "sr-hints");
        await p.locator(".receipt").first().waitFor();
        await scan("receipt");
        await click(p, "close");
        await p.goto(fresh.url);
        await p.locator(".start-here").waitFor();
        await scan("first-use");
        await click(p, "try-sample");
        await p.locator("#sample-look").waitFor();
        await scan("first-sample");
        await click(p, "close");
        await click(p, "sr-model");
        await p.locator("[name=provider][value=openai]").check();
        await scan("env");
        await p.locator("[name=storage]").selectOption("session");
        await scan("key-input");
        await click(p, "close");
        await click(p, "page", "plug");
        await scan("enabled-sources");
        await click(p, "sr-template-shelf");
        await p.waitForSelector("#channel-file");
        await scan("template-shelf");
        await click(p, "sr-template-example", "json");
        await p.waitForSelector(".template-map");
        await scan("template-preview");
        await click(p, "close");
        await click(p, "privacy-inspect");
        await p.waitForSelector("#privacy-review");
        await scan("privacy-audit");
        await click(p, "close");
        const session = await start("demo");
        try {
          await p.goto(session.url);
          await p
            .locator(".entry")
            .filter({ hasText: "三家门店的月报" })
            .click();
          await click(p, "client-create");
          await p.waitForSelector("#offer-outline");
          await scan("incomplete-customer-quote");
          await click(p, "close");
          await click(p, "next");
          await submit(p, "stage");
          await p.waitForSelector("#stage [name=op] option[value=won]", {
            state: "attached",
          });
          await p.selectOption("#stage [name=op]", "won");
          await p.fill("#stage [name=reason]", "合成记录");
          await submit(p, "stage");
          await p.waitForSelector(".work-panel");
          await scan("work-panel");
          await p.click("[data-work=custom]");
          await scan("custom-time");
          await click(p, "close");
          await click(p, "client-amend");
          await p.fill("#client-editor [name=hours]", "2");
          await p.waitForSelector("#delta-estimate .metrics");
          await scan("change-order");
          await click(p, "close");
        } finally {
          await stop(session);
        }
      } finally {
        await p.close();
      }
    }
    if (failures.length) console.error(JSON.stringify(failures));
    assert.equal(failures.length, 0, "see audit findings");
    console.log(
      "PASS axe-core UI review across desktop, mobile and reduced viewport",
    );
  } finally {
    await stop(fresh);
    await stop(demo);
  }
};
