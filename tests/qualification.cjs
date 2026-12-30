// Reproduce the two quote scenarios through the actual loopback application.
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  wait,
  state,
}) => {
  const srv = await start("fixture"),
    p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(6000);
  try {
    await p.goto(srv.url);
    await p.waitForSelector("[data-act=add]");
    const post = (verb, body) =>
      p.evaluate(
        async ([verb, body]) => {
          const result = await fetch("/api/" + verb, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Solo": document.querySelector("meta[name=solo]").content,
            },
            body: JSON.stringify(body),
          });
          const data = await result.json();
          if (!result.ok) throw Error(data.error);
          return data;
        },
        [verb, body],
      );
    await post("profile", {
      v: 0,
      skills: { sheets: { status: "已实测", sample: "合成表试做" } },
    });
    const facts = {
      role: "买方",
      buyer: "原帖委托核实",
      scope: "两张表后日交付",
      accept: "抽样复核含一轮返工",
      rights: "书面同意试做",
      pilot: "合成表对账完成",
      cost: "本机工时已记录",
      verdicts: { accept: "已约定", rights: "已授权", pilot: "通过" },
      budget: { kind: "定额", low: 2000, proof: "对方确认总额" },
    };
    for (const production of [4, 7, 12]) {
      const { id } = await post("add", {
        text: "找人做Excel，整单预算2000元，批次" + production,
      });
      await post("change", { op: "facts", id, v: 1, facts });
      await post("change", {
        op: "plan",
        id,
        v: 2,
        plan: {
          price: 2000,
          target: 200,
          fee: 10,
          cost: 20,
          reserve: 1,
          production,
          rework: 0.75,
          meeting: 0.5,
          acquisition: 0.5,
          basis: "根据本次试做记录",
        },
      });
    }
    await post("add", { text: "个人接单，提供剪辑服务" });
    await post("add", { text: "求剪辑，2000元一周" });
    await p.reload();
    await click(p, "page", "desk");
    await p.waitForSelector("#lane");
    for (const [lane, n] of [
      ["推荐报价", 4],
      ["可报价有风险", 7],
      ["需调整范围", 12],
      ["疑似误排", 0],
    ]) {
      await p.selectOption("#lane", lane);
      await p
        .locator("#detail .subject-line h2")
        .filter({ hasText: n ? "批次" + n : "个人接单" })
        .waitFor();
      verify((await p.locator(".entry").count()) === 1, lane + " exact filter");
      await click(p, "tab", 0);
      if (n === 0) {
        await click(p, "next");
        await p.locator("#facts select[name=role]").waitFor();
        continue;
      }
      const card = await p.locator(".entry").textContent();
      verify(card.includes(lane), "list " + lane);
      await click(p, "next");
      if (n === 4) await p.locator("#stage").waitFor();
      else await p.locator("#plan").waitFor();
      if (n === 7) {
        const text = await p.locator("#estimate").textContent();
        verify(
          text.includes("182.56") &&
            text.includes("51") &&
            text.includes("2,189"),
          "reserve budget floor",
        );
      }
    }
    await p.selectOption("#lane", "全部");
    await p.fill("#search", "一周");
    await wait(p, "周期计费");
    verify(
      (await state(p)).items.length === 5,
      "view and filter never save actions",
    );
    const cents = await post("add", {
      text: "找人做Excel，整单预算1522.23元，按分报价",
    });
    const amount = 1522.23;
    await post("change", {
      id: cents.id,
      op: "facts",
      v: 1,
      facts: { ...facts, budget: { ...facts.budget, low: amount } },
    });
    await post("change", {
      id: cents.id,
      op: "plan",
      v: 2,
      plan: {
        price: amount,
        target: 200,
        fee: 10,
        cost: 20,
        reserve: 1,
        production: 4,
        rework: 0.75,
        meeting: 0.5,
        acquisition: 0.5,
        basis: "按试做时长和费用核对",
      },
    });
    await p.goto(srv.url + "#project/" + cents.id);
    await p.reload();
    await p
      .locator("#detail .subject-line h2")
      .filter({ hasText: "按分报价" })
      .waitFor();
    await click(p, "tab", 2);
    const trial = await p.locator("#estimate").innerText();
    verify(
      trial.includes("1,522.23") &&
        trial.includes("推荐报价") &&
        trial.includes("整元") &&
        !trial.includes("超预算"),
      "fractional floor meets exact budget",
    );
    verify(!errors.length, errors.join(","));
  } finally {
    await p.close();
    await stop(srv);
  }
};
