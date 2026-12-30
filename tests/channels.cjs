// Local-only channel guide and coverage. Fixture rejects any unsupported external target.
module.exports = async ({
  browser,
  start,
  stop,
  click,
  submit,
  verify,
  state,
}) => {
  const fixture = await start("fixture"),
    p = await browser.newPage();
  const error = [],
    requests = [];
  p.on("pageerror", (e) => error.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(fixture.url)) error.push("unexpected origin");
    if (r.url().endsWith("/api/source-test")) requests.push(r.postDataJSON());
  });
  p.setDefaultTimeout(6000);
  const form = p.locator("#channel-edit"),
    save = form.locator("[type=submit]"),
    fill = (key, t) => form.locator("[name=" + key + "]").fill(t);
  const open = async (key) => {
    await click(p, "sr-channel", key);
    await form.waitFor();
  };
  const done = async () => {
    const key = await submit(p, "channel-edit");
    await form.waitFor({ state: "hidden" });
    return key.id;
  };
  const pull = async (key) => {
    await p.locator('#pull [value="' + key + '"]').check();
    const result = await submit(p, "pull");
    await p.locator("dialog .receipt").first().waitFor();
    await click(p, "close");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const boxes = p.locator("#pull [name=channel]:checked");
    verify(
      (await boxes.count()) === result.length &&
        (await p.locator("#pull [type=submit]").innerText()) ===
          "拉取已选 " + result.length + " 个渠道",
      "redraw keeps selected channels and count",
    );
    return result.find((r) => r.sourceKey === key);
  };
  try {
    await p.goto(fixture.url);
    await click(p, "page", "plug");
    const coverage = p.locator(".channel-coverage");
    verify(
      (await coverage.innerText()).includes("暂无当前版本的正式回执"),
      "unread is not zero matches",
    );
    await open("");
    verify(await save.isDisabled(), "must review the new channel first");
    await form.locator("[name=format][value=json]").check();
    await click(p, "sr-guide", "1");
    verify(
      (await p.locator("details.mapping[open]").count()) === 1,
      "guide opens JSON mapping",
    );
    await click(p, "sr-guide", "2");
    const sample = {
      items: [
        {
          title: "找人制作表格",
          url: "https://work.example.test/jobs/9",
          published: new Date().toISOString(),
        },
      ],
    };
    await fill("sample", JSON.stringify(sample));
    await click(p, "sr-probe-sample");
    await form.locator(".sample-row").waitFor();
    verify(
      requests.length === 1 && requests[0].sample && !requests[0].consent,
      "sample alone works offline",
    );
    verify(
      (await save.isDisabled()) &&
        !(await form.locator("[name=url]").inputValue()),
      "never copy response URL or authorize a save",
    );
    await fill("url", "https://list.example.test/feed");
    await fill("name", "试验源");
    await form.locator("[name=format][value=feed]").check();
    verify(
      !(await form.locator(".sample-row").count()),
      "input cancels stale validation",
    );
    await click(p, "sr-probe");
    await form.locator(".channel-confirm").waitFor();
    verify(
      (await save.isEnabled()) && requests[1].consent && !requests[1].sample,
      "probe has no sample payload",
    );
    await fill("name", "门店订阅");
    verify(await save.isDisabled(), "changing name invalidates prior receipt");
    await click(p, "sr-probe");
    await form.locator(".sample-row").waitFor();
    const feed = await done();
    const data = await state(p);
    verify(
      !data.items.length &&
        !JSON.stringify(data.radar).includes("找人制作表格"),
      "saving source never imports or saves sample",
    );
    const result = await pull(feed);
    verify(result.added === 1, "active pull saves");
    verify((await pull(feed)).duplicates === 1, "second pull deduplicated");
    verify(
      (
        await p
          .locator(".source-row")
          .filter({ hasText: "门店订阅" })
          .locator(".channel-pulse")
          .innerText()
      ).includes("重复 100%"),
      "latest duplicate rate is visible without opening settings",
    );
    await open(feed);
    await form.locator(".channel-history-panel summary").click();
    verify(
      (await form.locator(".channel-attempt").count()) === 2 &&
        (
          await form
            .locator(".channel-attempt")
            .first()
            .locator("dd")
            .allTextContents()
        ).join(",") === "1,1,0,1,100%,0" &&
        (await form.locator(".channel-attempt").last().innerText()).includes(
          "0%",
        ),
      "health includes duplicates",
    );
    await click(p, "close");
    await open("");
    await fill("url", "https://list.example.test/denied");
    await fill("name", "拒绝演示");
    await click(p, "sr-check-config");
    await form.locator(".channel-confirm").waitFor();
    verify(
      (await form.locator(".channel-confirm").innerText()).includes("待测试") &&
        requests.length === 3,
      "local review does not contact source",
    );
    const denied = await done();
    verify((await pull(denied)).status === "未覆盖", "blocked source");
    verify(
      (await coverage.innerText()).includes("未覆盖 1 个 · 拒绝演示") &&
        (await coverage.innerText()).includes("部分覆盖 1 个 · 门店订阅"),
      "source summary separates partial receipt from blocked request",
    );
    const row = p.locator(".source-row").filter({ hasText: "拒绝演示" });
    verify(
      (await row.innerText()).includes("未覆盖") &&
        (await row.innerText()).includes("403") &&
        !(await row.innerText()).includes("新增 0"),
      "blocked is not zero",
    );
    for (const width of [320, 390, 768]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p
          .locator(".channels-page")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        "channel landing page reflows " + width,
      );
      await open(denied);
      await form.locator(".channel-history-panel summary").click();
      verify(
        !(await form.locator(".channel-attempt dd").count()) &&
          (await form.locator(".channel-attempt").innerText()).includes(
            "未覆盖原因",
          ),
        "failed request has no fabricated rate",
      );
      verify(
        await form.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        "health reflows " + width,
      );
      await click(p, "close");
    }
    verify(!error.length, error.join(","));
  } finally {
    await p.close();
    await stop(fixture);
  }
};
