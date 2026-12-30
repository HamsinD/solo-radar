// A new English user, with the same offline files as in the guide.
const path = require("node:path");
module.exports = async ({
  start,
  stop,
  browser,
  click,
  state,
  submit,
  verify,
}) => {
  const server = await start("fixture");
  const origin = new URL(server.url).origin;
  const p = await browser.newPage({
    locale: "en-GB",
    timezoneId: "Europe/London",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 860 },
  });
  const problems = [];
  p.setDefaultTimeout(6400);
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.route(/^https?:/i, (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    problems.push("external request");
    return r.abort();
  });
  const q = (s) => p.locator(s),
    go = (a, v) => click(p, a, v);
  const close = async () => {
    await go("close");
    await q("dialog").waitFor({ state: "hidden" });
  };
  const scan = async (label) => {
    const check = await p.evaluate(async (run) => {
      await new Promise((ok) =>
        requestAnimationFrame(() => requestAnimationFrame(ok)),
      );
      const area = document.querySelector("dialog[open]") || document.body;
      const live = [...area.querySelectorAll("*")].filter(
        (e) =>
          e.getBoundingClientRect().width > 0 &&
          e.getBoundingClientRect().height > 0 &&
          !e.closest("pre, .raw, [data-act=language]"),
      );
      const ch = live
        .flatMap((el) => [
          ...Array.from(el.childNodes)
            .filter((t) => t.nodeType === 3)
            .map((t) => t.nodeValue),
          el.title,
          el.getAttribute("placeholder"),
          el.getAttribute("aria-label"),
          ...(el.tagName === "SELECT"
            ? Array.from(el.options).map((x) => x.text)
            : []),
        ])
        .filter((x) => x && /[\u3400-\u9fff]/.test(x))
        .map((s) => s.slice(0, 56));
      const failures = run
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
        ch: [...new Set(ch)].slice(0, 10),
        overflow: Math.max(
          document.documentElement.scrollWidth - innerWidth,
          area.scrollWidth - area.clientWidth,
        ),
        failures,
      };
    }, !!process.env.SOLO_AXE);
    if (check.ch.length || check.overflow > 1 || check.failures.length)
      problems.push([label, check]);
    else verify(true, label);
  };
  try {
    if (process.env.SOLO_AXE)
      await p.addInitScript({ path: require.resolve("axe-core/axe.min.js") });
    await p.goto(origin + "/?lang=en");
    await q(".start-here").waitFor();
    await scan("welcome");
    await go("try-sample");
    await q("#sample-look").waitFor();
    await scan("sample");
    await close();
    await go("lib-home");
    await q(".lib-examples").waitFor();
    await scan("industry pack");
    await go("lib-example", "sheets-en");
    await q(".lib-diff").waitFor();
    await scan("English pack");
    const prior = await state(p);
    verify(
      !prior.items.length && !prior.profile.configured,
      "no background writes",
    );
    await go("lib-apply");
    await q("#lib").waitFor({ state: "detached" });
    const imported = await state(p);
    verify(
      Object.keys(imported.radar.services).length === 1 &&
        imported.radar.selected === prior.radar.selected,
      "pack is data only",
    );
    await scan("pack applied");
    await go("lib-home");
    await go("lib-undo");
    await q("#lib").waitFor({ state: "detached" });
    verify(!Object.keys((await state(p)).radar.services).length, "undo");
    await go("sr-model");
    await q("[name=provider][value=openai]").check();
    await scan("model settings");
    await close();
    verify(
      (await state(p)).ai.provider === "offline",
      "no connection from changing a form",
    );
    await p.setViewportSize({ width: 390, height: 844 });
    await go("sr-start", "1");
    await q('[data-sid="sheets"] [name=enabled]').check();
    await go("sr-start", "2");
    await q("#profile [name=target]").fill("240");
    await scan("custom goal");
    await go("sr-start", "3");
    await go("welcome-preview");
    await q("#create [name=text]").waitFor();
    verify((await state(p)).profile.target === 240, "explicit save");
    await q("#create [name=text]").fill(
      "Please build an Excel script for sales reconciliation. The budget is CNY 2,000.",
    );
    await q("#create button[type=submit]").click();
    await q("#first-look .rule").waitFor();
    await scan("new brief");
    await go("save-new");
    await q("dialog").waitFor({ state: "hidden" });
    verify((await state(p)).items.length === 1, "one manual intake");
    await go("page", "plug");
    await scan("mobile sources");
    await go("sr-channel", "");
    await q("#channel-edit [name=format][value=json]").check();
    await go("sr-guide", "1");
    await scan("mapping");
    await go("sr-guide", "2");
    await q("#channel-edit [name=sample]").fill(
      JSON.stringify({
        items: [
          {
            title: "Please automate monthly reports. CNY 2100",
            url: "https://list.example.test/jobs/7",
            published: new Date().toISOString(),
          },
        ],
      }),
    );
    await go("sr-probe-sample");
    await q(".sample-row").first().waitFor();
    await scan("offline source");
    await close();
    await go("sr-template-shelf");
    await q("#channel-file").waitFor();
    await scan("templates");
    await go("sr-template-example", "json");
    await q(".template-map").waitFor();
    await scan("template");
    await close();
    await go("sr-template-report");
    await q(".channel-report").waitFor();
    await scan("30-day channel outcomes");
    await close();
    await go("privacy-inspect");
    await q("#privacy-review").waitFor();
    await scan("privacy review");
    await close();
    for (const [format, expected] of [
      ["json", 4],
      ["json", 4],
      ["csv", 6],
    ]) {
      await q("#import input[type=file]").setInputFiles(
        path.resolve(__dirname, "../examples/leads-en." + format),
      );
      await submit(p, "import");
      verify(
        (await state(p)).items.length === expected,
        "English " + format + " count and dedup",
      );
      await scan("import " + format);
    }
    const rows = (await state(p)).items;
    const usd = rows.find((r) => r.text.includes("USD"));
    verify(
      usd && !usd.analysis.budget.low && !usd.analysis.robust,
      "foreign amount remains uncertain",
    );
    await go("page", "desk");
    await scan("new leads");
    verify(!problems.length, JSON.stringify(problems));
    console.log(
      "PASS English first use, sample, skills, industry pack and undo, models, source previews, privacy, JSON/CSV and dedup",
    );
  } catch (error) {
    if (problems.length)
      console.error("English first use", JSON.stringify(problems));
    throw error;
  } finally {
    await p.close();
    await stop(server);
  }
};
