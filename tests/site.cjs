// Runs offline on the files an end user opens. May point SITE_ROOT at an unpacked site/.
const { chromium, firefox, webkit } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const site = path.resolve(process.env.SITE_ROOT || path.join(root, "docs"));
const local = pathToFileURL(site + path.sep).href;
const url = local + "index.html";
let checks = 0;
let audits = 0;
const issues = [];
function verify(x, detail) {
  assert.ok(x, detail);
  checks++;
}
function reference() {
  return JSON.parse(
    execFileSync(
      process.env.PYTHON || "python3",
      [
        "-B",
        "-X",
        "utf8",
        "-c",
        String.raw`
import json
from soloradar.pricing import calculate, plan, budget
b=budget(dict(kind="区间",low=2000,high=2600,proof="演示预算"))
rows=[]
for step in range(2,25):
    c=calculate(plan(dict(target=200,price=None,production=step/2,acquisition=.5,meeting=.5,rework=.75,reserve=1,cost=20,fee=10)),b)
    v=c['conservative']
    rows.append([step/2, v['safe'],c['displayFloor'],v['remaining']-v['gap']])
print(json.dumps(rows))
`,
      ],
      { cwd: root, encoding: "utf8" },
    ),
  );
}
async function audit(p, label) {
  if (!(await p.evaluate(() => Boolean(window.axe))))
    await p.evaluate(require("axe-core").source);
  const res = await p.evaluate(async () => {
    const report = await window.axe.run(document, { preload: false });
    return report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
  });
  assert.deepEqual(res, [], label + " " + JSON.stringify(res));
  audits++;
}
async function checkDefaults(b) {
  const p = await b.newPage({
    locale: "en-US",
    viewport: { width: 360, height: 780 },
  });
  try {
    await p.route(/^https?:/i, (r) => r.abort());
    await p.addInitScript(() => {
      const platform = location.hash.slice(1);
      if (platform) {
        Object.defineProperty(navigator, "userAgentData", { value: undefined });
        Object.defineProperty(navigator, "platform", { value: platform });
      }
    });
    for (const [platform, suffix, python] of [
      ["Win32", "cmd", "py -3"],
      ["Linux", "sh", "python3"],
      ["MacIntel", "command", "python3"],
    ]) {
      await p.goto(url + "#" + platform);
      await p.reload();
      await p.waitForSelector("html.interactive", { state: "attached" });
      verify(
        (await p.locator("html").getAttribute("lang")) === "zh-CN" &&
          (await p.locator("#launcher").textContent()).includes(
            "demo." + suffix,
          ) &&
          (await p.locator("#personal").textContent()).includes(
            "start." + suffix,
          ) &&
          (await p.locator("#cmd").textContent()) ===
            python + " -m soloradar demo --open",
        "Chinese default and platform instructions on " + platform,
      );
      await p.locator("#lang").click();
      verify(
        (await p.locator("#launcher").textContent()).includes(
          "demo-en." + suffix,
        ) &&
          (await p.locator("#cmd").textContent()) ===
            python + " -m soloradar demo --lang en --open",
        "English opt-in on " + platform,
      );
    }
    await p.goto(local + "pocket.html");
    verify(
      (await p.locator("html").getAttribute("lang")) === "zh-CN",
      "Calculator defaults to Chinese in English browser",
    );
  } finally {
    await p.close();
  }
}
async function checkPage(b) {
  const p = await b.newPage({
    // WebKit's offline emulation rejects even file: navigations. Intercept all
    // web requests as a separate network guard in every engine.
    offline: b.browserType().name() !== "webkit",
    reducedMotion: "reduce",
    locale: "zh-CN",
    viewport: { width: 1440, height: 900 },
  });
  p.setDefaultTimeout(5000);
  await p.context().route(/^https?:/i, (r) => r.abort("internetdisconnected"));
  p.on("request", (r) => {
    // WebKit reports in-memory blob URLs while axe tests local graphics.
    if (
      !r.url().startsWith(local) &&
      !/^blob:null\/[0-9a-f-]{36}$/i.test(r.url())
    )
      issues.push("request outside bundle");
  });
  p.on("pageerror", (e) => issues.push(e.message.slice(0, 120)));
  p.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text().slice(0, 130));
  });
  // Synthetic clipboard only. No access to the system clipboard.
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (s) => {
          if (window.fail) throw Error();
          window.copied = s;
        },
      },
    }),
  );
  const $ = (s) => p.locator(s),
    txt = (s) => $(s).textContent();
  await p.goto(url);
  await p.waitForSelector("#ticks line", { state: "attached" });
  verify((await txt("#net")) === "¥263.70", "four hour baseline");
  const sample = (hours) => $('[data-hours="' + hours + '"]');
  const links = [];
  for (const [h, rate, floor, minutes] of reference()) {
    await $("#hours").fill(String(h));
    const selected = $("[data-hours][aria-pressed=true]");
    verify(
      [4, 7].includes(Number(h))
        ? (await selected.getAttribute("data-hours")) === String(h)
        : (await selected.count()) === 0,
      "only the matching workload is selected " + h,
    );
    const preset = await $("#continue").getAttribute("href");
    verify(
      /^pocket\.html#[a-z]+$/.test(preset),
      "only the public example ID travels",
    );
    links.push({ h, rate, floor, preset });
    const span = [
      Math.floor(Math.abs(minutes) / 60) + " 小时",
      (Math.abs(minutes) % 60) + " 分",
    ]
      .filter((v) => !v.startsWith("0 "))
      .join(" ");
    verify(
      (await txt("#net")) === "¥" + Number(rate).toFixed(2),
      "rate at " + h,
    );
    verify(
      (await txt("#floor")) === "¥" + Number(floor).toLocaleString("en-US"),
      "floor at " + h,
    );
    verify(
      (await txt("#balance")) === (minutes < 0 ? "缺 " : "余 ") + span,
      "time at " + h,
    );
    verify(
      (await $("#try").evaluate((el) => el.hasAttribute("data-risk"))) ===
        minutes < 0,
      "risk at " + h,
    );
  }
  const calc = await b.newPage();
  await calc.route(/^https?:/i, (r) => r.abort());
  for (const { h, rate, floor, preset } of links) {
    await calc.goto(local + preset);
    verify(
      Number(await calc.locator("#production").inputValue()) === Number(h) &&
        (await calc.locator("#rate").textContent()) ===
          "¥" + Number(rate).toFixed(2) &&
        (await calc.locator("#floor").textContent()) ===
          "¥" + Number(floor).toLocaleString("en-US"),
      "calculator and homepage agree at " + h,
    );
    await calc.goto("about:blank");
  }
  await calc.goto(local + "pocket.html#price=8888");
  verify(
    (await calc.locator("#rate").textContent()) === "¥182.56",
    "unknown input cannot override the sample",
  );
  await calc.close();
  await sample(4).click();
  await $("#hours").press("ArrowRight");
  verify((await txt("#duration")) === "4 小时 30 分", "keyboard step");
  await sample(7).press("Enter");
  verify(
    (await txt("#gap")) === "低于目标 ¥17.44" &&
      (await txt("#floor")) === "¥2,189",
    "downside",
  );
  await $("#lang").click();
  verify(
    (await txt("#balance")) === "51m short" &&
      (await txt("#net")) === "¥182.56",
    "language preserves trial",
  );
  await audit(p, "EN desktop risk");
  verify(
    (await txt("#cmd")).includes("demo --lang en --open"),
    "English command",
  );
  verify(
    (await $("#pocket-link").getAttribute("href")) ===
      (process.env.SITE_ROOT ? "pocket-en.html" : "pocket.html?lang=en") +
        "#blank",
    "English offline calculator",
  );
  verify(
    (await $("#phone-link").getAttribute("href")) === "intro/phone-en.png",
    "English mobile screenshot",
  );
  for (const os of ["Windows", "Linux", "macOS"]) {
    await $('[data-os="' + os + '"]').click();
    verify(
      (await txt("#launcher")).includes("demo-en.") &&
        (await txt("#personal")).includes("start-en."),
      os + " English shortcuts",
    );
    await $("#copy").click();
    verify(
      (await p.evaluate(() => window.copied)) ===
        (os === "Windows" ? "py -3" : "python3") +
          " -m soloradar demo --lang en --open",
      "copy English launch command",
    );
  }
  for (const name of ["reply", "change", "quote", "review", "decision"]) {
    await $('[data-step="' + name + '"]').click();
    await $("#screen").evaluate((el) => el.decode());
    verify(
      (await $("#screen").getAttribute("src")) === "intro/" + name + "-en.png",
      "English screenshot " + name,
    );
  }
  verify(
    (await $("video").getAttribute("src")) === "intro/tour-en.mp4",
    "English tour",
  );
  await $("#play").click();
  await p.waitForFunction(
    () =>
      document.querySelector("video").currentTime > 0 ||
      document.querySelector("video").error,
  );
  verify(
    await $("video").evaluate((v) =>
      v.error
        ? !v.canPlayType('video/mp4; codecs="avc1.42E01E"') &&
          !document.querySelector("#unsupported").hidden
        : v.videoWidth === 1920 &&
          v.videoHeight === 1080 &&
          Math.abs(v.duration - 60) < 0.1,
    ),
    "English tour plays or unsupported codec explained",
  );
  await $("#close").click();
  await $("#lang").click();
  await sample(4).click();
  await audit(p, "Chinese desktop");
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [781, 860],
    [768, 1024],
    [390, 844],
    [375, 667],
    [320, 640],
    [320, 700],
  ]) {
    await p.setViewportSize({ width, height });
    for (const lang of ["zh-CN", "en"]) {
      if ((await $("html").getAttribute("lang")) !== lang)
        await $("#lang").click();
      for (const alt of [false, true]) {
        if (alt) await sample(7).click();
        const geometry = await p.evaluate(() => {
          const box = (sel) =>
            document.querySelector(sel).getBoundingClientRect();
          const clips = [
            ...document.querySelectorAll(
              "header,.instrument,.control,.options,.below,.oses,.command,.downloads,footer",
            ),
          ]
            .filter((x) => x.scrollWidth > x.clientWidth + 1)
            .map((x) => x.className);
          const small = [
            ...document.querySelectorAll(
              "button,header a,a.solid, summary, #hours, .downloads a",
            ),
          ]
            .filter(
              (el) =>
                el.getBoundingClientRect().height > 0 &&
                el.getBoundingClientRect().height < 43.9,
            )
            .map((el) => el.id || el.className || el.tagName);
          return {
            page: document.documentElement.scrollWidth <= innerWidth,
            clips,
            small,
            separate: box("#gap").bottom <= box(".pairs").top,
            summaryBottom: box("#verdict").bottom + scrollY,
            sliderBottom: box("#hours").bottom + scrollY,
          };
        });
        verify(
          geometry.page && !geometry.clips.length && geometry.separate,
          lang + " " + width + " " + JSON.stringify(geometry),
        );
        if (width === 1280 || width <= 430)
          verify(
            geometry.summaryBottom <= height,
            lang + " first summary below fold " + geometry.summaryBottom,
          );
        if (width === 390 && height === 844 && lang === "zh-CN")
          verify(geometry.sliderBottom <= height, "slider below fold on phone");
        if (width <= 768)
          verify(
            !geometry.small.length,
            lang + " " + width + " short controls " + geometry.small,
          );
        if (alt) await sample(4).click();
      }
      if (width === 390) await audit(p, lang + " phone");
    }
    await $("#lang").click();
  }
  for (const name of ["decision", "reply", "change", "quote", "review"]) {
    await $('[data-step="' + name + '"]').click();
    await $("#screen").evaluate((el) => el.decode());
    verify(
      (await $("#screen").getAttribute("src")) === "intro/" + name + ".png",
      "tour " + name,
    );
    await $("#zoom").press("Enter");
    await $("#large").evaluate((el) => el.decode());
    verify(
      await $("#pan").evaluate((el) => el.scrollWidth > el.clientWidth),
      "native-sized image",
    );
    await $("#pan").focus();
    await $("#pan").press("ArrowRight");
    await p.waitForFunction(
      () => document.querySelector("#pan").scrollLeft > 0,
    );
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => document.activeElement.id === "zoom");
  }
  for (const [os, ext] of [
    ["macOS", "command"],
    ["Windows", "cmd"],
    ["Linux", "sh"],
  ]) {
    await $('[data-os="' + os + '"]').click();
    const cmd =
      (os === "Windows" ? "py -3" : "python3") + " -m soloradar demo --open";
    verify(
      (await txt("#launcher")).includes("demo." + ext) &&
        (await txt("#personal")).includes("start." + ext),
      "launcher " + os,
    );
    verify((await txt("#cmd")) === cmd, "commands");
    await $("#copy").click();
    verify((await p.evaluate(() => window.copied)) === cmd, "explicit copy");
  }
  await p.evaluate(() => (window.fail = true));
  await $("#copy").click();
  verify(
    await p.evaluate(
      () =>
        String(getSelection()) === document.querySelector("#cmd").textContent,
    ),
    "manual copy fallback",
  );
  await $("#play").click();
  await p.waitForFunction(
    () =>
      document.querySelector("video").currentTime > 0 ||
      document.querySelector("video").error,
  );
  const film = await $("video").evaluate((el) => ({
    error: el.error?.code,
    w: el.videoWidth,
    h: el.videoHeight,
    d: el.duration,
    codec: el.canPlayType('video/mp4; codecs="avc1.42E01E"'),
  }));
  if (film.error) {
    verify(
      !film.codec && (await $("#unsupported").isVisible()),
      "video failed on supported browser",
    );
    console.log("H.264 not available, checked the text fallback only");
  } else {
    verify(
      film.w === 1920 && film.h === 1080 && Math.abs(film.d - 60) < 0.1,
      "video dimensions and runtime",
    );
    console.log("PASS local H.264 playback");
  }
  await $("#close").click();
  await p.waitForFunction(
    () =>
      document.activeElement.id === "play" &&
      document.querySelector("video").paused,
  );
  await p.setViewportSize({ width: 1280, height: 900 });
  for (const d of await $("summary").all()) await d.click();
  await audit(p, "expanded questions");
  if (process.env.SITE_ROOT) {
    const names = ["solo-radar-source.zip", "solo-radar-extension.zip"];
    const sums = fs
      .readFileSync(path.join(site, "download", "SHA256SUMS"), "utf8")
      .trim()
      .split("\n");
    const hashes = await $(".hashes samp").allTextContents();
    assert.deepEqual(await $(".hashes code").allTextContents(), names);
    assert.deepEqual(
      hashes.map((hash, i) => hash + "  " + names[i]),
      sums,
    );
    verify(
      await $(".hashes samp").first().isVisible(),
      "expanded integrity list",
    );
    verify(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "checksums fit",
    );
    if (b.browserType().name() !== "chromium") {
      assert.deepEqual(await $(".downloads code").allTextContents(), names);
      verify(
        (await $(".downloads a[download]").count()) === 0,
        "no binary navigation",
      );
      verify(
        (await txt("#install")).includes("site/download"),
        "offline folder",
      );
      console.log("PASS local file instructions and inline hashes");
    } else {
      assert.deepEqual(
        await $(".downloads a").evaluateAll((els) =>
          els.map((x) => x.getAttribute("href")),
        ),
        names.map((n) => "download/" + n),
      );
      for (const name of names) {
        const a = $('[download][href="download/' + name + '"]');
        const [dl] = await Promise.all([p.waitForEvent("download"), a.click()]);
        verify(
          !(await dl.failure()) &&
            fs
              .readFileSync(await dl.path())
              .equals(fs.readFileSync(path.join(site, "download", name))),
          "offline download " + name,
        );
      }
      console.log("PASS both file downloads and inline hashes");
    }
  } else
    verify(
      (await $(".downloads").count()) === 0,
      "no broken download links in source",
    );
  await $("#keep").click();
  verify(
    await $("#personal-guide").evaluate((el) => el.open),
    "personal instructions open at the link",
  );
  await sample(4).click();
  await $("#continue").click();
  await p.waitForURL(local + "pocket.html#once");
  verify((await txt("#rate")) === "¥263.70", "four hour continuation");
  await $("#production").fill("3.25");
  await $("#language").click();
  verify(
    (await $("#production").inputValue()) === "3.25" &&
      !p.url().includes("3.25"),
    "private input stays in the form",
  );
  await p.goto(url);
  await $("#pocket-link").click();
  await p.waitForURL(local + "pocket.html#blank");
  verify(
    (await $("#editor input:not([type=checkbox])").evaluateAll(
      (inputs) => inputs.length > 0 && inputs.every((i) => !i.value),
    )) && (await txt("#rate")) === "—",
    "blank calculator has no assumptions",
  );
  await $("#production").fill("4.25");
  await $("#quote").fill("2200");
  await $("#fee").fill("8");
  await $("#reset-assumptions").press("Enter");
  verify(
    (await $("#production").inputValue()) === "4.25" &&
      (await $("#fee").inputValue()) === "8" &&
      (await $("#target").inputValue()) === "200" &&
      (await $("#quote").inputValue()) === "2200" &&
      !p.url().includes("2200"),
    "defaults fill blanks only and preserve private edits",
  );
  await p.goto(local + "pocket.html");
  await p.waitForURL(local + "pocket.html");
  verify((await txt("#floor")) === "¥2,189", "portable calculator");
  await p.goto(process.env.SITE_ROOT ? local + "en.html" : url + "?lang=en");
  await p.waitForSelector("html[lang=en]", { state: "attached" });
  verify(
    /demo-en\.(command|cmd|sh)/.test(await txt("#launcher")) &&
      (await $("#screen").getAttribute("src")).endsWith("-en.png"),
    "English deep link",
  );
  verify(
    (await p.title()).includes("freelancers") &&
      (await $("meta[name=description]").getAttribute("content")).includes(
        "net hourly",
      ),
    "English title and page description",
  );
  if (process.env.SITE_ROOT) {
    await $("#lang").click();
    verify(
      (await txt("#headline")).includes("两千元") &&
        (await txt("#cmd")).endsWith("demo --open") &&
        (await $("#screen").getAttribute("src")) === "intro/decision.png",
      "English file can switch back to Chinese",
    );
    await $("#lang").click();
    verify(
      (await txt("#headline")).includes("Worth your time?") &&
        !(await txt("#launcher")).includes("双击"),
      "pre-rendered labels round trip",
    );
    const basic = await b.newPage({ javaScriptEnabled: false });
    try {
      await basic.route(/^https?:/i, (r) => r.abort());
      await basic.goto(url);
      verify(
        (await basic.locator("body").innerText()).includes("试算") &&
          (await basic.locator(".fallback a:visible").count()) === 6 &&
          (await basic.locator("button:visible,input:visible").count()) === 0 &&
          (await basic.locator("#cmd").textContent()).includes("demo --open"),
        "Chinese static tour has working links and no inert controls",
      );
      await basic.goto(local + "en.html");
      const fallback = await basic.locator("body").innerText();
      verify(
        fallback.includes("Worth your time?") &&
          fallback.includes("demo --lang en --open") &&
          fallback.includes("Enable JavaScript") &&
          (await basic.locator("button:visible,input:visible").count()) === 0 &&
          (await basic.locator(".fallback a:visible").count()) === 6 &&
          (await basic
            .locator(".fallback a")
            .evaluateAll((links) =>
              links.every((a) => /-en\.(png|mp4)$/.test(a.href)),
            )) &&
          !/[\u3400-\u9fff]/.test(fallback.replace("中文", "")),
        "English first paint and fallback links",
      );
      for (const [file, headline] of [
        ["pocket-en.html", "Quick estimate"],
        ["pocket.html", "随身报价"],
      ]) {
        await basic.goto(local + file);
        const rendered = await basic.locator("body").innerText();
        verify(
          rendered.includes(headline) &&
            rendered.includes("¥182.56") &&
            rendered.includes("¥2,189") &&
            (file !== "pocket-en.html" || !/[\u3400-\u9fff]/.test(rendered)) &&
            (await basic.locator("button:visible,input:visible").count()) === 0,
          "offline example without JavaScript in " + file,
        );
      }
    } finally {
      await basic.close();
    }
  }
  await sample(7).click();
  verify(
    (await txt("#decision")).includes("¥189"),
    "minimum increase stated in English",
  );
  await $("#continue").click();
  await p.waitForURL(
    local +
      (process.env.SITE_ROOT ? "pocket-en.html" : "pocket.html?lang=en") +
      "#template",
  );
  verify(
    (await $("html").getAttribute("lang")) === "en" &&
      (await txt("#rate")) === "¥182.56",
    "English link preserves locale and chosen scenario",
  );
  if (process.env.SITE_ROOT) {
    await p.goto(local + "pocket-en.html");
    verify(
      (await $("html").getAttribute("lang")) === "en" &&
        (await txt("#rate")) === "¥182.56",
      "standalone English calculator",
    );
    await $("#language").click();
    verify(
      (await $("html").getAttribute("lang")) === "zh-CN",
      "can switch back",
    );
  }
  await p.close();
}
(async () => {
  const engine = process.env.SOLO_ENGINE || "chromium";
  const selected = { chromium, firefox, webkit };
  assert(Object.hasOwn(selected, engine), "Unknown SOLO_ENGINE");
  const b = await selected[engine].launch(
    engine !== "chromium"
      ? {}
      : process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: "chromium" },
  );
  try {
    console.log("Browser", engine, b.version());
    await checkDefaults(b);
    await checkPage(b);
    assert.deepEqual(issues, []);
    console.log(
      "PASS homepage",
      checks,
      "assertions,",
      audits,
      "axe states, 23 reference prices, no external requests",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(
    e.message.slice(0, 1400),
    e.stack
      .split("\n")
      .filter((s) => s.includes("site.cjs"))
      .slice(0, 2),
    issues.slice(0, 4),
  );
  process.exitCode = 1;
});
