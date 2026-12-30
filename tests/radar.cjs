// v0.3.0. Mock only the final outbound transport, never the workbench API.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
module.exports = async ({
  browser,
  start,
  stop,
  verify,
  click,
  state,
  wait,
  field,
  submit,
}) => {
  const server = await start("fixture"),
    sandbox = await start("demo");
  const errors = [],
    secret = "sim-" + crypto.randomBytes(16).toString("hex");
  const p = await browser.newPage({ viewport: { width: 1440, height: 990 } });
  p.setDefaultTimeout(4900);
  let phase = "new user",
    sent = 0;
  const find = (s) => p.locator(s),
    go = (k, v) => click(p, k, v),
    info = () => state(p),
    modal = (s) => find("#modal " + s).first(),
    input = (n) => modal('[name="' + n + '"]'),
    fill = async (name, value) => input(name).fill(String(value));
  const waitOpen = () => find("dialog[open]").waitFor(),
    close = async () => {
      await go("close");
      await find("dialog").waitFor({ state: "hidden" });
    };
  const done = async (id) => {
    const r = await submit(p, id);
    await find("dialog").waitFor({ state: "hidden" });
    return r;
  };
  const snap = async (name) => {
    if (!process.env.SOLO_SHOTS) return;
    fs.mkdirSync(process.env.SOLO_SHOTS, { recursive: true });
    await p.mouse.move(0, 0);
    await p.waitForFunction(() => !document.querySelector("#toast.show"));
    await p.waitForTimeout(250);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      animations: "disabled",
      caret: "hide",
      path: path.join(process.env.SOLO_SHOTS, name + ".png"),
    });
  };
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith(server.url) && !r.url().startsWith(sandbox.url))
      errors.push("unexpected browser origin");
    if (r.url().endsWith("/api/assist") && r.postDataJSON().confirm) sent++;
  });
  const chooser = async (id) =>
    modal('[name="provider"][value="' + id + '"]').check();
  const resize = async (width) => {
    await p.setViewportSize({ width, height: 844 });
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r(true))),
        ),
    );
  };
  const fit = async (where) => {
    const bad = await p.evaluate(() => {
      const root =
        document.querySelector("dialog[open]") || document.documentElement;
      const nodes = Array.from(
        root.querySelectorAll(
          "button,.toggle,.provider-option,.feature-switches label,summary,select,input:not([type=checkbox],[type=radio]),textarea",
        ),
      );
      const area = root.getBoundingClientRect();
      return [
        root.scrollWidth - root.clientWidth,
        nodes
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width &&
              r.height &&
              (r.left < area.left - 1 ||
                r.right > area.right + 1 ||
                r.width < 43.9 ||
                r.height < 43.9)
            );
          })
          .map((el) => el.outerHTML.slice(0, 85))
          .slice(0, 5),
      ];
    });
    verify(bad[0] <= 1 && !bad[1].length, where + " " + JSON.stringify(bad));
  };
  try {
    await p.goto(server.url);
    await wait(p, "先选一项会做的");
    await snap("welcome");
    await find("#profile [name=target]").fill("265");
    await go("try-sample");
    await modal("#sample-look").waitFor();
    verify(
      !(await modal("[data-act=save-new]").isVisible()),
      "walkthrough read only",
    );
    await close();
    verify(
      (await find("#profile [name=target]").inputValue()) === "265" &&
        (await info()).items.length === 0,
      "first steps keep changed settings",
    );
    await find("#profile [name=target]").fill("200");
    verify((await info()).ai.provider === "offline", "initial offline");
    await go("sr-model");
    await waitOpen();
    await snap("providers");
    await chooser("ollama");
    await snap("local-model");
    await chooser("offline");
    verify(await modal(".offline-slab").isVisible(), "onboarding no API key");
    await close();
    await go("sr-service", "");
    await fill("name", "播客后期");
    await fill("words", "播客后期、音频处理");
    await fill("production", 3);
    await fill("cost", 30);
    await snap("service");
    const added = await done("service-edit");
    const skill = find('[data-sid="' + added.id + '"]');
    await skill.locator("[name=enabled]").check();
    await skill.locator("[name=status]").selectOption("已实测");
    await skill.locator("[name=sample]").fill("合成音频，去噪后人工试听");
    await submit(p, "profile");
    await wait(p, "先看一条需求");
    verify(
      (await info()).profile.skills[added.id].status === "已实测",
      "new capability configured",
    );
    phase = "channels";
    await go("page", "plug");
    await go("sr-switch-plan", "priced");
    await find(
      "[data-act=sr-switch-plan][aria-pressed=true][data-val=priced]",
    ).waitFor();
    verify((await info()).radar.selected === "priced", "one action preset");
    await go("sr-switch-plan", "recent");
    await find(
      "[data-act=sr-switch-plan][aria-pressed=true][data-val=recent]",
    ).waitFor();
    await go("sr-plan", "");
    await fill("name", "有预算的播客委托");
    await go("sr-hours", "72");
    await fill("include", "播客后期");
    await fill("exclude", "全职");
    await fill("minimum", 1200);
    await modal(".search-terms summary").click();
    await fill("query", "podcast");
    await snap("strategy");
    const chosen = await done("plan-edit");
    verify((await info()).radar.selected === chosen.id, "new plan activated");
    await go("sr-channel", "");
    await go("sr-example");
    await modal("[data-act=sr-hints]").waitFor();
    await snap("auto-map");
    await go("sr-hints");
    await modal(".receipt").waitFor();
    verify(
      (await input("field_items").inputValue()) === "data.jobs",
      "json auto mapping",
    );
    await fill("name", "音频项目库");
    await fill("url", "https://list.example.test/jobs?q={query}");
    await go("sr-probe");
    await modal(".sample-row").waitFor();
    verify((await info()).items.length === 0, "probe only no save");
    await snap("probe");
    const channel = await done("channel-edit");
    const box = find('input[name=channel][value="' + channel.id + '"]');
    await box.check();
    await find("[name=strategy]").selectOption("recent");
    await find(".rule-tags").getByText("24 小时").waitFor();
    verify(await box.isChecked(), "change plan keeps sources");
    await find("[name=strategy]").selectOption(chosen.id);
    await find(".rule-tags").getByText("72 小时").waitFor();
    verify(await box.isChecked(), "restore plan keeps sources");
    for (let i = 0; i < 2; i++) {
      await box.check();
      const results = await submit(p, "pull");
      await modal(".receipt-graph").waitFor();
      verify(
        results[0].read === 3 &&
          results[0].outside === 1 &&
          results[0].filtered === 1 &&
          results[0].found === 1,
        "separate filter reasons",
      );
      verify(
        results[0].added === 1 - i && results[0].duplicates === i,
        "same link dedup",
      );
      if (!i) {
        await snap("coverage");
        await modal("[data-act=incoming]").click();
        await find("#chips").getByText("本次入库", { exact: false }).waitFor();
        verify(
          (await find(".entry").count()) === 1 &&
            (await find(".entry").innerText()).includes("播客后期"),
          "receipt opens exact batch",
        );
        await go("page", "plug");
      } else {
        verify(
          !(await modal("[data-act=incoming]").count()),
          "repeat receipts do not show new batch",
        );
        await close();
        await find(".logs details").nth(1).locator("summary").click();
        await go("incoming", 1);
        await wait(p, "本次入库");
        verify(
          (await find(".entry").count()) === 1,
          "channel log can reopen previous additions",
        );
        await go("remove", "scope");
        await go("page", "plug");
      }
    }
    let before = await info();
    verify(
      before.items[0].analysis.service === added.id &&
        before.items[0].analysis.budget.low === 2400,
      "custom service classified from json",
    );
    verify(
      !before.items[0].analysis.ready,
      "model-free qualification still applies",
    );
    await go("sr-channel", channel.id);
    await go("sr-switch-channel", channel.id);
    await find("dialog").waitFor({ state: "hidden" });
    verify(await box.isDisabled(), "disabled channel");
    await go("sr-channel", channel.id);
    await go("sr-switch-channel", channel.id);
    await find("dialog").waitFor({ state: "hidden" });
    verify(await box.isEnabled(), "enabled channel");
    await go("sr-channel", channel.id);
    p.once("dialog", (h) => h.accept());
    await go("sr-remove-channel", channel.id);
    await find("dialog").waitFor({ state: "hidden" });
    verify(
      (await info()).items.length === 1 && !(await box.count()),
      "remove safely keeps imported project",
    );
    phase = "model";
    await go("page", "desk");
    await go("sr-advice", "buyer");
    await modal(".rule-result").waitFor();
    verify(
      !(await modal("[data-act=sr-send]").count()),
      "disabled never sends",
    );
    await modal("[data-act=sr-model]").click();
    await chooser("openai");
    await input("storage").selectOption("session");
    await find("#api-secret").fill(secret);
    await find("#api-secret").press("Enter");
    verify(
      (await modal("#api-secret").isVisible()) && !(await info()).ai.ready,
      "enter on key cannot save or send",
    );
    await go("sr-test-ai");
    await wait(p, "已收到模型确认");
    verify(!(await info()).ai.ready, "connection test did not persist");
    await done("model-config");
    const conf = await info();
    verify(
      conf.ai.ready && !JSON.stringify(conf).includes(secret),
      "UI key never returned",
    );
    verify(
      await p.evaluate(
        (key) =>
          ![
            JSON.stringify(localStorage),
            JSON.stringify(sessionStorage),
            document.body.innerHTML,
            location.href,
            JSON.stringify(history.state),
          ].some((s) => s.includes(key)),
        secret,
      ),
      "no persistent browser key",
    );
    phase = "unsaved preview";
    const raw =
      "想请人做播客后期，每周 2 期，预算 2300 元。联系人：合成姓名，手机 13800000000。";
    await go("add");
    await fill("text", raw);
    await fill("url", "https://private.example.test/data");
    await modal("#create button[type=submit]").click();
    await go("sr-preview");
    await modal(".transfer").waitFor();
    const scrubbed = await modal(".payload").innerText();
    verify(
      scrubbed.includes("每周") &&
        !/合成姓名|13800000000|private.example.test/.test(scrubbed),
      "inline preview uses only redacted excerpt",
    );
    await modal(".scope-editor summary").click();
    await modal(".passage textarea").fill(
      "微信小程序试单。我叫夏小风，家住花语路8号。",
    );
    await find(".passage input").nth(1).uncheck();
    verify(
      await modal("[data-act=sr-send]").isDisabled(),
      "scope edit must revoke send",
    );
    verify(!(await modal(".payload").isVisible()), "discard stale payload");
    await go("sr-recheck");
    await modal(".payload.renewed").waitFor();
    const amended = await modal(".payload").innerText();
    verify(
      amended.includes("微信小程序") && !/夏小风|花语路|每周/.test(amended),
      "second redaction and removal",
    );
    verify(
      (await modal("[data-act=sr-send]").isEnabled()) && !sent,
      "confirm again before any call",
    );
    await go("sr-hide");
    verify(
      (await input("text").inputValue()) === raw &&
        (await modal("[data-act=save-new]").isVisible()),
      "keep unsaved paste when declining",
    );
    await go("sr-preview");
    await modal(".transfer").waitFor();
    await fill("text", raw + " 新内容");
    verify(
      !(await modal(".transfer").count()) &&
        !(await modal("[data-act=save-new]").count()),
      "editing text invalidates advice",
    );
    p.once("dialog", (h) => h.accept());
    await close();
    verify(
      (await info()).items.length === 1 && !sent,
      "no save and no transmission on preview",
    );
    phase = "model";
    await go("sr-advice", "buyer");
    await modal(".transfer").waitFor();
    for (const task of ["deliverables", "questions"]) {
      await go("sr-task", task);
      await modal(".transfer").waitFor();
    }
    await modal(".scope-editor summary").click();
    await modal(".passage textarea").fill("委托播客后期，联系人是熊小川。");
    await go("sr-recheck");
    await modal(".payload.renewed").waitFor();
    verify(
      !(await modal(".payload").innerText()).includes("熊小川"),
      "redact before transmission",
    );
    verify(sent === 0, "all previews local until click");
    await go("sr-send");
    await modal(".finding.model").waitFor();
    await snap("advice-result");
    verify(
      (await modal("#ai-draft").innerText()).includes("几期节目"),
      "AI question limited to a real gap",
    );
    verify(sent === 1, "exactly one confirmed call");
    await close();
    assert.deepEqual((await info()).items, before.items);
    verify((await info()).items[0].v === 1, "model cannot edit record");
    for (const name of ["bad-format", "timeout"]) {
      await go("sr-model");
      await fill("model", name);
      await done("model-config");
      await go("sr-advice", "buyer");
      await modal(".transfer").waitFor();
      await go("sr-send");
      await wait(p, "已回退本地规则");
      verify(
        (await modal(".rule-result").isVisible()) &&
          !(await modal(".finding.model").count()),
        "fallback " + name,
      );
      await close();
    }
    await go("sr-model");
    p.once("dialog", (h) => h.accept());
    await go("sr-clear-ai");
    await find("dialog").waitFor({ state: "hidden" });
    verify((await info()).ai.provider === "offline", "cleared binding");
    phase = "demo";
    await p.goto(sandbox.url);
    await find(".entry").first().waitFor();
    await go("tab", 2);
    await go("adjust-time", "0.5");
    await find("#plan[data-result=valid]").waitFor();
    verify(
      (await field(p, "production").inputValue()) === "4.5" &&
        (await find(".changed-price:visible").count()) === 1,
      "quick adjustment signaled",
    );
    await go("adjust-time", "restore");
    await find("#plan[data-result=valid]").waitFor();
    verify(
      (await field(p, "production").inputValue()) === "4" &&
        !(await find(".changed-price:visible").count()),
      "restore production",
    );
    await go("tab", 0);
    await go("sr-advice", "buyer");
    await modal(".transfer").waitFor();
    verify(
      !(await modal("[data-act=sr-send]").count()),
      "offline demonstration preview",
    );
    verify(
      (await modal(".proof").innerText()).includes("12 份 Excel"),
      "buyer evidence includes context",
    );
    await snap("assistant");
    await close();
    const original = await find(".content blockquote").first().textContent();
    verify(
      (await find(".content blockquote mark").count()) === 4 &&
        (await info()).items.some((x) => x.text === original),
      "mark dates, budget and quantities, preserve verbatim text",
    );
    await go("page", "chart");
    await go("extra-time");
    verify(
      await find("#extra [name=hours]").evaluate(
        (el) => document.activeElement === el,
      ),
      "jump to sourcing hours",
    );
    await find("#extra [name=hours]").fill("2");
    await submit(p, "extra");
    await find(".rate-caption").getByText("另花", { exact: false }).waitFor();
    verify(
      (await info()).stats.total.allHourly < (await info()).stats.total.hourly,
      "sourcing time lowers net rate",
    );
    await p.evaluate(() => window.scrollTo(0, 0));
    await snap("comparison");
    verify(
      (await find(".rate-line").count()) === 2,
      "compare actual hourly with time sourcing",
    );
    await go("sr-advice", "review");
    await modal(".transfer").waitFor();
    verify(
      !(await modal(".payload").innerText()).includes("门店"),
      "review sends no project title",
    );
    await close();
    phase = "strategy preview";
    await go("page", "plug");
    await go("sr-plan", "");
    await fill("include", "对账");
    await go("sr-rehearse");
    await modal("#plan-feedback .receipt-graph").waitFor();
    verify(
      (await modal("#plan-feedback").innerText()).includes("连锁门店订单对账"),
      "preview names first match",
    );
    verify(
      (await info()).radar.v === 0 && !(await info()).pulls.length,
      "preview never saves",
    );
    await snap("rehearsal");
    await go("sr-hours", "72");
    verify(
      !(await modal("#plan-feedback .receipt-graph").count()),
      "changing window invalidates display",
    );
    await fill("minimum", 5000);
    await go("sr-rehearse");
    await modal("#plan-feedback .receipt-graph").waitFor();
    verify(
      (await modal("#plan-feedback").innerText()).includes("清单暂无匹配"),
      "empty historical matches under explicit new rule",
    );
    p.once("dialog", (d) => d.accept());
    await close();
    phase = "mobile controls";
    p.on("dialog", (h) => h.accept());
    for (const w of [320, 390, 550, 768]) {
      await resize(w);
      await go("sr-model");
      await chooser("ollama");
      await fit("model " + w);
      if (w === 390) await snap("mobile-model");
      await close();
      await go("page", "map");
      await go("sr-service", "");
      await fit("service " + w);
      await close();
      await go("page", "plug");
      await fit("preset " + w);
      await go("sr-plan", "");
      await go("sr-rehearse");
      await modal("#plan-feedback .receipt-graph").waitFor();
      await fit("plan " + w);
      await close();
      await go("sr-channel", "");
      await go("sr-example");
      await modal("[data-act=sr-hints]").waitFor();
      await fit("mapping " + w);
      await go("sr-hints");
      await modal(".receipt").waitFor();
      await fit("probe " + w);
      await close();
      await go("page", "desk");
      await find(".entry").first().click();
      await go("sr-advice", "buyer");
      await modal(".transfer").waitFor();
      await fit("advice " + w);
      if (w === 390) await snap("mobile-assistant");
      await close();
      await go("back");
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS v0.3 setup / custom skills / channel mapping, strategy, probe and dedup / model consent and fallback / mobile",
    );
  } catch (error) {
    console.error(
      "Phase",
      phase,
      errors.slice(0, 3),
      (await find("#toast").textContent())?.slice(0, 120),
    );
    throw error;
  } finally {
    await p.close();
    await stop(sandbox);
    await stop(server);
  }
};
