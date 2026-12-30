module.exports = async ({ browser, start, stop, verify, click, state }) => {
  const demo = await start("demo");
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await p.goto(demo.url);
    await click(p, "page", "chart");
    const section = p.locator(".trend-panel");
    const toggle = section.locator("[data-trend-toggle]");
    const data = (await state(p)).stats.trends;
    const top = section.locator(".estimate-finding");
    const sample = data.services.find((v) => v.service === "sheets");
    verify(
      sample.quotesCompared === 3 &&
        sample.underestimated === 3 &&
        (await top.innerText()).includes("3 单中 3 单超时") &&
        !(await top.innerText()).includes("占比最高"),
      "one comparable service is not a ranking",
    );
    const compare = top.locator("[data-trend-service]");
    await compare.focus();
    await p.keyboard.press("Enter");
    await section.locator(".claim-item").first().waitFor();
    verify(
      (await section.locator(".claim-item").count()) ===
        sample.quotesCompared &&
        (await section.locator(".claim-item").first().innerText()).includes(
          "预估",
        ),
      "direction drill shows linked settlement estimates",
    );
    await section.locator("[data-trend-hide]").click();
    verify(
      await compare.evaluate((el) => el === document.activeElement),
      "direction control regains focus",
    );
    verify(
      data.current.net === 5100 &&
        data.current.settled === 3 &&
        data.current.hourly === 309.09,
      "net income and weighted rate",
    );
    verify(
      (await section.innerText()).includes("15.8%") &&
        (await section.innerText()).includes("9.1%"),
      "paired bias and rework share",
    );
    verify(
      (await section.locator(".daily-net rect").count()) === 3,
      "daily receipt dates",
    );
    await toggle.focus();
    await p.keyboard.press("Enter");
    await p.locator("#trend-details").waitFor();
    verify(
      (await toggle.getAttribute("aria-expanded")) === "true",
      "keyboard expands review",
    );
    verify(
      (await section.locator(".trend-days li").count()) === 3,
      "daily data available as text",
    );
    for (const width of [320, 375, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await section.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.getBoundingClientRect().right <= innerWidth + 1,
        ),
        "review fits " + width,
      );
      verify(
        await toggle.evaluate((b) => b.getBoundingClientRect().height >= 44),
        "action size " + width,
      );
    }
    await toggle.click();
    verify(!(await p.locator("#trend-details").isVisible()), "collapse review");
    const range = section.locator(".trend-slider");
    await section.locator('[data-trend-days="90"]').click();
    await section
      .locator('[data-trend-days="90"][aria-pressed=true]')
      .waitFor();
    verify(
      (await range.getAttribute("aria-valuemax")) === "90",
      "full 90-day axis",
    );
    await section.locator('[data-trend-period="week"]').click();
    await section
      .locator('[data-trend-period="week"][aria-pressed=true]')
      .waitFor();
    verify(
      [13, 14].includes(Number(await range.getAttribute("aria-valuemax"))),
      "clipped Monday week boundaries",
    );
    verify(
      (await section.innerText()).includes("每周一至周日"),
      "week definition",
    );
    await section.locator('[data-trend-period="day"]').click();
    await section
      .locator('[data-trend-period="day"][aria-pressed=true]')
      .waitFor();
    await section.locator('[data-trend-days="7"]').click();
    await section.locator('[data-trend-days="7"][aria-pressed=true]').waitFor();
    await range.hover({ position: { x: 1, y: 24 } });
    verify(
      (await range.getAttribute("aria-valuetext")).includes("无回款"),
      "hover full axis gap",
    );
    await section.locator("[data-trend-only]").check();
    verify(
      (await range.getAttribute("aria-valuemax")) === "3",
      "sparse dates only",
    );
    verify(
      (await section.locator(".trend-full circle").count()) === 3,
      "sparse mode retains calendar context",
    );
    await range.focus();
    await p.keyboard.press("Home");
    verify(
      (await range.getAttribute("aria-valuenow")) === "1",
      "keyboard first day",
    );
    await p.keyboard.press("ArrowRight");
    verify(
      (await range.getAttribute("aria-valuetext")).includes(data.days[1].on),
      "keyboard correct civil date",
    );
    await p.keyboard.press("Enter");
    await section.locator(".claim-item").waitFor();
    verify(
      (await section.locator(".claim-item").innerText()).includes(
        data.days[1].on,
      ),
      "keyboard reveals settlement",
    );
    await section.locator("[data-act=trend-project]").click();
    await p.locator(".trend-return").waitFor();
    verify(
      p.url().endsWith("/track") &&
        (await p.locator("#settled-amount").isVisible()) &&
        !(await p.locator("#stage [name=amount]").isVisible()),
      "jump to read-only receipt before editing",
    );
    await p.locator("#payment-edit summary").first().click();
    verify(
      (await p.locator("#stage [name=amount]").isVisible()) &&
        Number(await p.locator("#stage [name=amount]").inputValue()) ===
          data.days[1].gross,
      "explicit revision reveals the same historical payment",
    );
    await p.locator(".trend-return").click();
    await section.locator(".claim-item").waitFor();
    verify(
      (await section.locator("[data-trend-only]").isChecked()) &&
        (await range.getAttribute("aria-valuenow")) === "2",
      "return restores selection",
    );
    await section.locator("[data-trend-hide]").click();
    const credit = p.locator(".credits [data-credit-show]").first();
    await credit.click();
    const credits = p.locator(".credits .claim-item");
    await credits.first().waitFor();
    verify(
      (await credits.count()) === 2,
      "cumulative group only first-touch payments",
    );
    await credits.first().locator("[data-act=trend-project]").click();
    await p.locator(".trend-return").waitFor();
    await p.goBack();
    await credits.first().waitFor();
    verify((await credits.count()) === 2, "back to attribution detail");
    await click(p, "page", "map");
    const latest = (await state(p)).abilities.find(
      (v) => v.service === "sheets",
    ).latestPaid;
    const recent = p.locator('.matrix [data-act="view-saved"]').first();
    verify(
      (await recent.getAttribute("data-val")) === latest.id &&
        (await recent.innerText()).includes("5 小时"),
      "latest actual hours are not the average",
    );
    await p.locator(".ability details summary").first().click();
    verify(
      (await p.locator(".ability details p").first().innerText()).includes(
        "异常流水",
      ),
      "sample proof available on request",
    );
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p
          .locator(".matrix")
          .evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
        "ability and evidence fit " + width,
      );
    }
    await recent.click();
    await p.waitForURL("**/#project/" + latest.id + "/track");
    verify(
      (await p.locator("#stage [name=amount]").inputValue()) === "1800",
      "capability jumps to actual latest receipt",
    );
    verify(!errors.length, errors.join(" "));
  } finally {
    await p.close();
    await stop(demo);
  }
  const srv = await start("fixture");
  const mobile = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
  });
  mobile.setDefaultTimeout(5800);
  mobile.on("pageerror", (e) => errors.push(e.message));
  try {
    await mobile.goto(srv.url);
    await click(mobile, "page", "chart");
    await mobile.locator(".trend-empty").waitFor();
    await mobile.locator('[data-trend-days="90"]').tap();
    await mobile.locator('[data-trend-days="90"][aria-pressed=true]').waitFor();
    verify(
      (await mobile.locator(".trend-empty").innerText()).includes("90 天"),
      "switch range even without payments",
    );
    const result = await mobile.evaluate(async () => {
      const api = async (path, body) => {
        const r = await fetch("/api/" + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solo": document.querySelector("meta[name=solo]").content,
          },
          body: JSON.stringify(body),
        });
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return d;
      };
      const today = new Date(Date.now() + 8 * 3600000)
        .toISOString()
        .slice(0, 10);
      const { id } = await api("add", {
        text: "求Excel自动汇总",
        title: "较早的模拟结算",
      });
      await api("change", {
        id,
        v: 1,
        op: "won",
        direct: "线下模拟成交",
        amount: 250,
        reason: "合成凭据",
      });
      await api("change", {
        id,
        v: 2,
        op: "settled",
        on: today,
        amount: 250,
        production: 1,
        meeting: 1,
        acquisition: 0,
        rework: 0,
        cost: 300,
        fee: 0,
        reason: "合成回款",
      });
      await api("import", {
        format: "json",
        content: JSON.stringify(
          Array.from({ length: 108 }, (_, i) => ({
            text: "需要Excel处理第" + i + "批",
          })),
        ),
      });
      return id;
    });
    await mobile.reload();
    await mobile.locator(".trend-slider").waitFor();
    verify(
      (await mobile.locator(".estimate-finding").innerText()).includes(
        "暂无可比工时",
      ) && !(await mobile.locator("[data-trend-service]").count()),
      "direct sale with no linked quote is not comparable",
    );
    verify(!!(await state(mobile)).revision, "large list projection in use");
    await mobile.locator("[data-trend-only]").tap();
    await mobile.locator(".trend-slider").tap();
    await mobile.locator(".claim-item").waitFor();
    verify(
      (await mobile.locator(".claim-item").innerText()).includes("¥-50"),
      "touch selects a negative net day",
    );
    await mobile.locator(".claim-item [data-act=trend-project]").tap();
    await mobile.locator(".trend-return").waitFor();
    verify(
      mobile.url().endsWith(result + "/track") &&
        (await mobile.locator("#settled-amount").innerText()) === "¥250" &&
        !(await mobile.locator("#payment-edit[open]").count()) &&
        (await mobile.locator("#stage [name=amount]").inputValue()) === "250",
      "cross-page receipt resolves correctly",
    );
    await mobile.locator(".trend-return").tap();
    await mobile.locator(".claim-item").waitFor();
    verify(
      await mobile.locator("[data-trend-only]").isChecked(),
      "mobile return keeps sparse window",
    );
    verify(!errors.length, errors.join(" "));
  } finally {
    await mobile.close();
    await stop(srv);
  }
};
