// Synthetic, isolated source. Verify the same first touch in the detail and the ledger.
module.exports = async ({ browser, start, stop, verify, click, state }) => {
  const srv = await start("fixture"),
    p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(srv.url)) errors.push("unexpected origin");
  });
  p.setDefaultTimeout(5500);
  const post = (verb, body) =>
    p.evaluate(
      async ([verb, body]) => {
        const r = await fetch("/api/" + verb, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
          body: JSON.stringify(body),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        return data;
      },
      [verb, body],
    );
  try {
    await p.goto(srv.url);
    await p.waitForSelector("[data-act=add]");
    const channel = {
      kind: "json",
      name: "公开列表 <b>一</b>",
      url: "https://list.example.test/jobs?q={query}",
      fields: {
        items: "data.jobs",
        title: "headline",
        published: "published_at",
        text: "body",
        url: "link",
      },
    };
    const a = await post("settings", { op: "channel", v: 0, value: channel });
    const b = await post("settings", {
      op: "channel",
      v: 1,
      value: { ...channel, name: "重复来源" },
    });
    await post("settings", {
      op: "plan",
      v: 2,
      value: {
        name: "播客需求",
        query: "podcast",
        include: ["播客", "后期", "线上", "想找人", "整单", "预算", "2400"],
        exclude: ["全职"],
      },
    });
    const [first, second] = await post("pull", { keys: [a.id, b.id], v: 3 });
    verify(
      first.added === 1 && second.duplicates === 1,
      "deduplication across feeds",
    );
    const id = first.ids[0];
    await post("change", {
      op: "won",
      id,
      v: 1,
      direct: "口头成交模拟",
      amount: 1800,
      reason: "合成凭证",
    });
    await post("change", {
      op: "settled",
      id,
      v: 2,
      amount: 1800,
      production: 5,
      meeting: 1,
      rework: 1,
      acquisition: 1,
      cost: 40,
      fee: 10,
      on: (await state(p)).today,
      reason: "合成凭证",
    });
    await post("track", { v: 0, source: channel.name, hours: 2 });
    await p.reload();
    await p.goto(srv.url + "#project/" + id);
    await click(p, "trace");
    const trace = p.locator("dialog .credit-trace");
    await trace.waitFor();
    verify(
      (await trace.locator(".credit-event").count()) === 2,
      "first and subsequent receipts",
    );
    verify(
      (await trace.innerText()).includes("归因词　播客") &&
        !(await trace.locator("b").count()),
      "proof includes primary term, safely escaped",
    );
    await click(p, "close");
    await click(p, "page", "chart");
    const panel = p.locator(".credits"),
      items = panel.locator("li");
    await panel.waitFor();
    verify(
      (await items.first().innerText()).includes("¥158/时"),
      "actual weighted hourly net including extra time",
    );
    const terms = panel.locator('[data-credit="terms"]');
    await terms.focus();
    await p.keyboard.press("Enter");
    verify(
      (await items.first().innerText()).includes("播客") &&
        (await terms.getAttribute("aria-pressed")) === "true",
      "keyboard changes dimension",
    );
    await panel.locator('[data-credit-page="1"]').click();
    verify((await items.count()) === 2, "page two of eight terms");
    await panel.locator('[data-credit="channels"]').click();
    verify(
      (await items.count()) === 2 &&
        (await items.nth(1).innerText()).includes("辅助命中 1 次") &&
        !(await items.nth(1).innerText()).includes("¥1,800"),
      "later source has no second payment",
    );
    for (const width of [320, 375, 768, 1440]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await panel.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.getBoundingClientRect().right <= innerWidth + 1,
        ),
        "no overflow " + width,
      );
      verify(
        await panel
          .locator("button:visible")
          .evaluateAll((bs) =>
            bs.every((b) => b.getBoundingClientRect().height >= 44),
          ),
        "touch sizes " + width,
      );
    }
    verify(!errors.length, errors.join(" "));
  } finally {
    await p.close();
    await stop(srv);
  }
};
