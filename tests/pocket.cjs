// Exercise the same file a user double-clicks, with networking disabled.
// Price expectations come from the Python core, not a second JS calculator.
const { spawnSync } = require("node:child_process"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path");
const generate = String.raw`
import json
from soloradar.pricing import calculate,plan,budget

defaults = dict(target=200,price=None,production=7,rework=.75,meeting=.5,acquisition=.5,reserve=1,cost=20,fee=10)
cases=[]
def add(mode, low=None,high=None,strict=False,**changes):
    names=dict(range='区间',fixed='定额',lower='下限',cap='上限',unknown='未知')
    b=budget(dict(kind=names[mode],low=low,high=high,strict=strict,proof="合成预算"))
    p=dict(defaults,**changes)
    c=calculate(plan(p),b)
    def one(row):
        return {k:row[k] for k in ("hourly","safe","net","gap","remaining","robust")} if row else None
    main=c["quote"] or c["conservative"] or c["ceiling"]
    rows={r["key"]:[r["price"],r["result"]["net"],r["result"]["safe"]] for r in c["comparison"]} if main else {}
    cases.append(dict(mode=mode,low=low,high=high,strict=strict,values=p,
                      floor=c["displayFloor"],minimum=c["displayMinimum"],rows=rows,rate=one(main)))

add("range",2000,2600)
add("range",2000,2600,production=4)
add("fixed",2000,production=7)
add("unknown")
add("unknown",price=2102.37)
add("cap",None,2000,True,price=2000)
add("cap",None,2188.90)
add("cap",None,2188.89,True)
add("lower",2100,price=2000)
add("fixed",1800,production=6.25,cost=20.01,reserve=0)
add("fixed",.01,production=.01,rework=0,meeting=0,acquisition=0,reserve=0,fee=0,cost=0,target=1)
add("fixed",100,cost=101.01,fee=0)
add("cap",None,10000000,production=10000,rework=10000,meeting=10000,acquisition=10000,reserve=1000,fee=99.99,target=100000,cost=10000000)
for i in range(75):
    amount=1200.01+i
    p=dict(price=None if i%3 else 1300.15+i,fee=[0,1.5,10,12.25,99.99][(i*3+i//5)%5],
           reserve=(i%11)/100,production=(i*17+1)/100,target=150.45+(i%4),cost=(i*3+1)/100)
    if i%5==0:add("fixed",amount,**p)
    elif i%5==1:add("cap",None,amount,i%2==1,**p)
    elif i%5==2:add("unknown",**p)
    elif i%5==3:add("range",amount,2400.35,**p)
    else:add("lower",amount,**p)
print(json.dumps(cases))
`;
module.exports = async ({ browser, verify }) => {
  const root = path.resolve(__dirname, "..");
  const ref = spawnSync(
    process.env.PYTHON || "python3",
    ["-B", "-c", generate],
    { cwd: root, encoding: "utf8" },
  );
  verify(ref.status === 0, ref.stderr);
  const cases = JSON.parse(ref.stdout),
    url = pathToFileURL(path.resolve(root, "docs/pocket.html")).href;
  const p = await browser.newPage({
    // WebKit's offline emulation rejects even file: navigations. Intercept all
    // web requests as a separate network guard in every engine.
    offline: browser.browserType().name() !== "webkit",
    viewport: { width: 1280, height: 930 },
    hasTouch: true,
  });
  const issues = [];
  await p.context().route(/^https?:/i, (r) => r.abort("internetdisconnected"));
  p.on("request", (r) => {
    if (r.url() !== url) issues.push(r.url());
  });
  p.on("pageerror", (e) => issues.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text());
  });
  p.setDefaultTimeout(4800);
  const q = (sel) => p.locator(sel);
  const text = (sel) => q(sel).innerText();
  const set = (id, v) => q("#" + id).fill(String(v));
  try {
    await p.goto(url);
    verify(
      (await text("#floor")) === "¥2,189" &&
        (await text("#rate")) === "¥182.56" &&
        (await text("#space")) === "51分",
      "reference lower amount and 51 minute shortfall",
    );
    verify(
      (await q("button.price-row:visible").count()) === 4,
      "four-price example",
    );
    await q("[data-key=rounded]").press("Enter");
    verify(
      (await text("#rate")) === "¥201.03" &&
        (await q("#quote").inputValue()) === "",
      "keyboard inspects scenario without writing quote",
    );
    await q("[data-key=cap]").tap();
    verify(
      (await text("#rate")) === "¥237.95" &&
        (await text("#status")).includes("上界"),
      "tap ceiling remains hypothetical",
    );
    for (const width of [320, 375, 390, 540, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: 844 });
      verify(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [
              ...document.querySelectorAll("button,input[type=text],summary"),
            ].every((el) => {
              const b = el.getBoundingClientRect();
              return (
                !b.width ||
                (b.left >= -1 &&
                  b.right <= innerWidth + 1 &&
                  b.height >= 43.9 &&
                  b.width >= 43.9)
              );
            }),
        ),
        "fits controls " + width,
      );
    }
    await q("#clear").click();
    verify(
      await p.evaluate(
        () =>
          [...document.querySelectorAll("input[type=text]")].every(
            (el) => el.value === "",
          ) && document.querySelector("#floor").textContent === "—",
      ),
      "clears all",
    );
    await q("#reset-assumptions").click();
    await set("production", "7.25");
    verify(
      (await text("#rate")) === "—" &&
        (await text("#status")).includes("未知") &&
        (await q("#rates").isHidden()),
      "unknown does not suggest buyer amount",
    );
    await q("[data-mode=cap]").click();
    await set("high", "2000");
    await q("#strict").check();
    await set("quote", "2000");
    verify(
      (await text("#status")).includes("超出") &&
        (await text("[data-key=cap]")).includes("1,999.99"),
      "exclusive budget boundary",
    );
    for (const raw of ["", "-1", "0", "7.001", "1e3", ".", "1,000", "10001"]) {
      await set("production", raw);
      verify(
        (await text("#floor")) === "—" &&
          (await text("#rate")) === "—" &&
          (await q("#rates").isHidden()),
        "no stale results " + raw,
      );
    }
    p.once("dialog", (d) => d.dismiss());
    await q("#demo").click();
    verify(
      (await q("#production").inputValue()) === "10001",
      "example overwrite can be cancelled",
    );
    p.once("dialog", (d) => d.accept());
    await q("#demo").click();
    await set("low", "2700");
    verify(
      (await text("#floor")) === "—" &&
        (await q("#high").getAttribute("aria-invalid")) === "true",
      "reject inverted interval",
    );
    for (const english of [false, true]) {
      if (english) {
        await q("[data-mode=range]").click();
        await set("low", "2700");
        await set("high", "2600");
        await q("#language").click();
        verify(
          (await q("#low").inputValue()) === "2700" &&
            (await q("html").getAttribute("lang")) === "en",
          "language preserves invalid edited state",
        );
      }
      const checks = await p.evaluate((all) => {
        const en = document.documentElement.lang === "en";
        const el = (k) => document.getElementById(k);
        const val = (s) =>
          s === "—"
            ? null
            : Number(
                s.replaceAll("¥", "").replaceAll(",", "").replace("−", "-"),
              );
        const get = (k) => el(k).textContent;
        return all.map((c) => {
          document.querySelector('[data-mode="' + c.mode + '"]').click();
          el("low").value = c.low ?? "";
          el("high").value = c.high ?? "";
          el("strict").checked = c.strict;
          for (const [k, n] of Object.entries(c.values))
            el(k === "price" ? "quote" : k).value = n ?? "";
          el("production").dispatchEvent(new Event("input", { bubbles: true }));
          const actual = {};
          for (const b of document.querySelectorAll(
            "button.price-row:not([hidden])",
          )) {
            actual[b.dataset.key] = [
              b.children[0].children[1],
              b.children[1],
              b.children[2],
            ].map((n) => val(n.textContent));
          }
          const problems = [];
          if (
            val(get("floor")) !== c.floor ||
            val(
              get("minimum").replace(en ? "Before buffer " : "未含预留 ", ""),
            ) !== c.minimum
          )
            problems.push(["floors", get("floor"), get("minimum")]);
          if (val(get("rate")) !== (c.rate?.safe ?? null))
            problems.push(["hourly", get("rate")]);
          if (c.rate) {
            const n = c.rate.gap || c.rate.remaining;
            const expected = (
              (n >= 60 ? Math.floor(n / 60) + (en ? "h " : "时") : "") +
              (n % 60 || !n ? (n % 60) + (en ? "m" : "分") : "")
            ).trim();
            if (
              get("space") !== expected &&
              !(n === 0 && get("space") === (en ? "<1 min" : "不足 1 分"))
            )
              problems.push(["time", get("space"), expected]);
            if (
              c.rate.gap &&
              get("space-label") !== (en ? "Time shortfall" : "工时缺口")
            )
              problems.push("missing warning");
            if (
              !c.rate.robust &&
              !get("status").includes(en ? "falls below" : "低于目标")
            )
              problems.push(["rounding", get("status")]);
          }
          if (
            Object.keys(c.rows).length !== Object.keys(actual).length ||
            Object.keys(c.rows).some(
              (k) => String(actual[k]) !== String(c.rows[k]),
            )
          )
            problems.push(["prices", actual]);
          return problems;
        });
      }, cases);
      checks.forEach((problems, i) =>
        verify(
          !problems.length,
          "reference " + i + " " + JSON.stringify([problems, cases[i]]),
        ),
      );
    }
    verify(
      await p.evaluate(() => !localStorage.length && !sessionStorage.length),
      "no browser persistent data",
    );
    verify(!issues.length, issues.join(" "));
    console.log(
      "PASS pocket • offline file, 320–1440 widths, 88 pricing.py cases × zh/en",
    );
  } finally {
    await p.close();
  }
};
