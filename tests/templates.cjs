// Loopback-only server. No calls to a real feed, including the explicit probe.
const fs = require("node:fs/promises");
module.exports = async ({
  browser,
  start,
  stop,
  click,
  submit,
  verify,
  state,
}) => {
  const fixture = await start("fixture");
  const p = await browser.newPage();
  const errors = [],
    calls = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(fixture.url)) errors.push("unexpected origin");
    if (r.url().endsWith("/api/source-test") || r.url().endsWith("/api/pull"))
      calls.push(r.postDataJSON());
  });
  p.setDefaultTimeout(6500);
  const go = (s, k) => click(p, s, k);
  const at = (s) => p.locator(s);
  const wait = (s) => at(s).first().waitFor();
  const close = async () => {
    await go("close");
    await at("dialog").waitFor({ state: "hidden" });
  };
  const shelf = async () => {
    await go("sr-template-shelf");
    await wait("#channel-file");
    verify(
      await at("[data-act=sr-template-file]").isDisabled(),
      "no empty template preview",
    );
  };
  const narrow = async (width) => {
    await p.setViewportSize({ width, height: 820 });
    verify(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          document.querySelector("dialog").scrollWidth <=
            document.querySelector("dialog").clientWidth + 1,
      ),
      "dialog reflows " + width,
    );
  };
  const box = (k) => at('#pull [value="' + k + '"]');
  const input = (n) => at("#channel-edit [name=" + n + "]");
  const edit = async (k) => {
    await go("sr-channel", k);
    await wait("#channel-edit");
  };
  const save = async () => {
    await go("sr-check-config");
    await wait(".channel-confirm");
    const data = await submit(p, "channel-edit");
    await at("#channel-edit").waitFor({ state: "hidden" });
    return data.id;
  };
  try {
    await p.goto(fixture.url);
    await go("page", "plug");
    await go("sr-select");
    verify(
      (await at("#pull [name=channel]:checked").count()) === 4,
      "select enabled",
    );
    await go("sr-select");
    await box("v2ex").check();
    await go("page", "map");
    await go("page", "plug");
    verify(
      await box("v2ex").isChecked(),
      "tab memory survives returning to channels",
    );
    await shelf();
    await narrow(320);
    await narrow(390);
    await go("sr-template-example", "rss");
    await wait(".template-read");
    verify(
      (await at(".channel-shelf").innerText()).includes("eleduck.com"),
      "review exact public endpoint",
    );
    await narrow(320);
    await go("sr-template-back");
    await at("[data-act=sr-template-example][data-val=github]").press("Enter");
    await wait(".template-read");
    await narrow(320);
    await go("sr-template-apply");
    await wait("#channel-edit");
    verify(
      (await input("url").inputValue()).startsWith("https://api.github.com/") &&
        (await input("postHost").inputValue()) === "github.com" &&
        (await input("field_published").inputValue()) === "created_at",
      "GitHub API and post hosts differ",
    );
    await p.keyboard.press("Escape");
    await at("#channel-edit").waitFor({ state: "hidden" });
    await shelf();
    await go("sr-template-example", "json");
    await wait(".template-map");
    await narrow(320);
    verify(
      (await at(".template-read").innerText()).includes("上海"),
      "synthetic mapping",
    );
    await go("sr-template-apply");
    await wait("#channel-edit");
    verify(
      !(await input("url").inputValue()) &&
        (await input("field_region").inputValue()) === "location.city",
      "portable mapping only",
    );
    await at(".sample-area summary").click();
    await go("sr-probe-sample");
    await wait(".sample-row");
    verify(
      calls.length === 1 && calls[0].sample && !calls[0].consent,
      "no external test",
    );
    calls.length = 0;
    await input("url").fill("https://list.example.test/local?q={query}");
    await input("name").fill("仅限本地库");
    const key = await save();
    verify(
      (await state(p)).radar.disabled.includes(key) &&
        (await box(key).isDisabled()) &&
        !calls.length,
      "import saves disabled without sending",
    );
    verify(
      await box("v2ex").isChecked(),
      "adding disabled channel preserves selection",
    );
    await shelf();
    await go("sr-template-export");
    await wait("[data-act=sr-template-download]");
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      go("sr-template-download"),
    ]);
    const content = await fs.readFile(await file.path(), "utf8");
    const data = JSON.parse(content);
    verify(
      !content.includes("仅限本地库") &&
        !content.includes("list.example.test") &&
        !content.includes("上海") &&
        !content.includes("query") &&
        !data.url &&
        data.fields.language === "language",
      "no host, name, sample or query in export",
    );
    await go("sr-template-back");
    await at("#channel-file").setInputFiles({
      name: "rss.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
    await go("sr-template-file");
    await wait(".template-read");
    await close();
    await edit(key);
    await go("sr-switch-channel", key);
    await at("#channel-edit").waitFor({ state: "hidden" });
    verify(
      !(await box(key).isChecked()) && !calls.length,
      "re-enable does not select or read",
    );
    await box(key).check();
    await edit(key);
    await input("url").fill("https://list.example.test/other");
    await save();
    verify(
      !(await box(key).isChecked()) && (await box("v2ex").isChecked()),
      "edited channel loses selection only",
    );
    await edit("v2ex");
    await go("sr-switch-channel", "v2ex");
    await at("#channel-edit").waitFor({ state: "hidden" });
    verify(
      (await box("v2ex").isDisabled()) && !(await box("v2ex").isChecked()),
      "disable discards selection",
    );
    await go("sr-template-report");
    await wait(".channel-report");
    await narrow(320);
    verify(
      !calls.length &&
        (await at(".channel-report").innerText()).includes("暂无可确认") &&
        !(await at(".channel-report").innerText()).includes("0 单"),
      "unknown not reported as zero",
    );
    await close();
    await edit("");
    await input("name").fill("合成订阅");
    await input("url").fill("https://list.example.test/feed");
    const active = await save();
    await box(active).check();
    await submit(p, "pull");
    await wait("dialog .receipt");
    await close();
    verify(
      (await box(active).isChecked()) && calls.length === 1,
      "manual read only, selection stays",
    );
    await go("sr-template-report");
    await wait(".channel-score");
    const row = at(".channel-score").filter({ hasText: "合成订阅" });
    verify(
      (await row.innerText()).includes("最近读取") &&
        (await row.innerText()).includes("1 条") &&
        (await row.innerText()).includes("1 项"),
      "formal pull projection",
    );
    await narrow(320);
    await narrow(768);
    await close();
    await edit(active);
    await input("url").fill("https://list.example.test/feed-edited");
    await save();
    const activeRow = at(".source-row").filter({ hasText: "合成订阅" });
    verify(
      (await activeRow.innerText()).includes("当前版本待验证"),
      "earlier endpoint not shown as currently readable",
    );
    await go("sr-template-report");
    await wait(".channel-history-note");
    verify(
      (await row.innerText()).includes("其他版本 1 条") &&
        (await row.innerText()).includes("累计获客归因") &&
        !(await row.innerText()).includes("0 单"),
      "explain earlier receipts beside current figures",
    );
    await narrow(320);
    await close();
    await box(active).check();
    await submit(p, "pull");
    await wait("dialog .receipt");
    await close();
    await go("sr-template-report");
    await wait(".channel-history-note");
    verify(
      (await row.innerText()).includes("仅计当前入口版本") &&
        (await row.innerText()).includes("0 项") &&
        (await row.innerText()).includes("其他版本 1 条"),
      "deduplicating an older project keeps the prior receipt warning",
    );
    await close();
    await p.reload();
    await wait("#pull");
    verify(
      !(await at("#pull :checked").count()),
      "reload starts a clean document",
    );
    verify(!errors.length, errors.join(","));
  } finally {
    await p.close();
    await stop(fixture);
  }
};
