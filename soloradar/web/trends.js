import { tr, labelsForLanguage, english } from "./language.js";
import { esc, money, hoursText, biasText, icon, btn } from "./controls.js";

const short = (s) => esc(s.slice(5).replace("-", "/"));
const dates = (start, end) =>
  start === end ? short(start) : short(start) + " – " + short(end);
const dateText = (d) => (d.on === d.until ? d.on : d.on + tr(" 至 ") + d.until);
const line = (label, value, detail, tone = "") =>
  `<div><dt>${label}</dt><dd class="${tone}">${esc(value)}<small>${esc(detail)}</small></dd></div>`;
const pct = (b) => (b == null ? "—" : (b > 0 ? "+" : "") + b.toFixed(1) + "%");
const gap = (b, met) =>
  b === 0
    ? met
      ? tr("达到目标")
      : tr("低于目标不足 ¥0.01")
    : english
      ? money(Math.abs(b)) + (b > 0 ? " above target" : " below target")
      : (b > 0 ? tr("高于") : tr("低于")) + tr("目标 ") + money(Math.abs(b));
const intervals = labelsForLanguage(() => ({
  day: tr("按日"),
  week: tr("按周"),
}));
const oneDay = 86400000;
let active, returnTo;

// Use UTC only to increment the server-provided Beijing civil dates.
// No client-side monetary aggregation or reconstruction from rounded daily figures.
function axis(t) {
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const paid = new Map(t.days.map((r) => [r.on, r]));
  const bins = [];
  const end = Date.parse(t.end);
  for (let at = Date.parse(t.start); at <= end;) {
    const on = iso(at),
      to =
        t.period === "week"
          ? Math.min(end, at + ((7 - new Date(at).getUTCDay()) % 7) * oneDay)
          : at;
    bins.push(paid.get(on) || { on, until: iso(to), settled: 0 });
    at = to + oneDay;
  }
  return bins;
}
function prepare(state, t, only) {
  const full = axis(t);
  const bins = only && t.days.length ? t.days : full;
  const last = t.days.at(-1);
  const i = bins.findIndex(
    (b) => b.on === state.bins?.[state.i]?.on && b.settled,
  );
  Object.assign(state, {
    t,
    only,
    full,
    bins,
    i: i >= 0 ? i : last ? bins.indexOf(last) : bins.length - 1,
    receipts: null,
    group: null,
  });
}
const pos = (i, n) => (((i + 0.5) * 100) / n).toFixed(4) + "%";
const textFor = (d) =>
  dateText(d) +
  (d.settled
    ? tr("，") +
      d.settled +
      tr(" 单，净收入 ") +
      money(d.net) +
      tr("，实收 ") +
      money(d.gross)
    : tr("，无回款"));
function selected(d) {
  return `<div class="trend-day-amount"><b>${dates(d.on, d.until)}</b>${d.settled ? `<strong class="${d.net < 0 ? "danger-text" : ""}">${tr("净收入 {0}", money(d.net))}</strong>` : `<span>${tr("暂无回款")}</span>`}</div>
 <small>${d.settled ? tr("{0} 单 · 实收 {1} · {2} · 净时薪 {3}", d.settled, money(d.gross), hoursText(d.hours), money(d.hourly)) : tr("这个时段没有登记结算")}</small>`;
}
function daily(s) {
  const { t, bins, i, only, full } = s;
  const values = t.days.map((d) => d.net),
    minimum = Math.min(0, ...values),
    maximum = Math.max(0, ...values);
  const unit = t.period === "week" ? tr("周") : tr("日");
  const scale = 88 / (maximum - minimum || 1),
    zero = maximum === minimum ? 50 : 6 + maximum * scale;
  const barWidth = Math.min(8, 66 / bins.length);
  const marks = bins
    .map((d, j) => {
      if (!d.settled) return "";
      const h = Math.max(2, Math.abs(d.net * scale));
      return `<rect x="${((j + 0.5) * 100) / bins.length - barWidth / 2}%" width="${barWidth}%" y="${d.net > 0 ? zero - h : d.net < 0 ? zero : zero - 1}" height="${h}" rx="2" fill="${d.net < 0 ? "var(--danger)" : d.net === 0 ? "var(--sub)" : "var(--accent)"}"><title>${textFor(d)}</title></rect>`;
    })
    .join("");
  const small = only
    ? `<svg height="12" width="100%" aria-hidden="true"><line x1="0" x2="100%" y1="6" y2="6" stroke="var(--line)"/>${full.map((d, j) => (d.settled ? `<circle cx="${pos(j, full.length)}" cy="6" r="3" fill="var(--accent)"/>` : "")).join("")}</svg>`
    : "";
  return `<figure class="daily-net">
 <figcaption><strong>${tr("每{0}净收入 · {1} {2}有回款", unit, t.days.length, unit)}</strong>
 <label class="trend-only"><input type="checkbox" data-trend-only ${only ? "checked" : ""}>${tr("仅看回款{0}", unit)}</label></figcaption>
 <div class="trend-slider" tabindex="0" role="slider" aria-label="${tr("按{0}查看净收入", unit)}" aria-describedby="trend-keys" aria-valuemin="1" aria-valuemax="${bins.length}" aria-valuenow="${i + 1}" aria-valuetext="${textFor(bins[i])}">
 <svg aria-hidden="true" height="100" width="100%">
 <line x1="0" x2="100%" y1="${zero}" y2="${zero}" stroke="var(--line)"/>
 <g fill="var(--sub)">${bins.map((d, j) => `<circle cx="${pos(j, bins.length)}" cy="${zero}" r="1.4"/>`).join("")}</g>
 ${marks}
 <g class="trend-cursor" stroke="var(--ink)" stroke-width="1.5"><line x1="${pos(i, bins.length)}" x2="${pos(i, bins.length)}" y1="4" y2="98"/><circle cx="${pos(i, bins.length)}" cy="5" r="3" fill="var(--ink)"/></g>
 </svg></div>
 <div class="daily-axis"><span>${short(bins[0].on)}</span><span>${only ? tr("仅回款") + unit + tr("等距展示") : tr("完整时间轴")}</span><span>${short(bins.at(-1).until)}</span></div>
 ${only ? `<div class="trend-full"><small>${tr("完整时间轴 · {0}，上图省略空白{1}期", dates(t.start, t.end), unit)}</small>${small}</div>` : ""}
 <div class="trend-scrub">
 <button type="button" data-step="-1" aria-label="${tr("上一{0}", unit)}" aria-disabled="${i === 0}">‹</button>
 <button type="button" data-trend-focus aria-label="${tr("查看所选时段的结算")}" aria-controls="trend-claims">${selected(bins[i])}</button>
 <button type="button" data-step="1" aria-label="${tr("下一{0}", unit)}" aria-disabled="${i + 1 === bins.length}">›</button>
 </div>
 <small id="trend-keys">${tr("悬停、轻触或按方向键查看金额。点选或按回车回看结算。")}</small>
 </figure>`;
}

function estimateButton(g, text) {
  if (!g.service || !g.quotesCompared) return "";
  return `<button type="button" class="link" data-trend-service="${esc(g.service)}" aria-controls="trend-claims" aria-label="${esc(text + tr("，") + g.name)}">${esc(text)}${icon("arrowRight")}</button>`;
}

// Count the projects that ran over, separately from total hours over plan.
// One very large overrun must not turn into a claim about frequency.
function finding(t) {
  const paired = t.services.filter((g) => g.service && g.quotesCompared);
  const eligible = paired.filter((g) => g.quotesCompared >= t.minSample);
  const ranked = [...(eligible.length ? eligible : paired)].sort((a, b) =>
    eligible.length
      ? b.underestimated / b.quotesCompared -
          a.underestimated / a.quotesCompared ||
        b.bias - a.bias ||
        b.quotesCompared - a.quotesCompared
      : b.quotesCompared - a.quotesCompared,
  );
  const g = ranked[0];
  if (!g)
    return `<div class="estimate-finding"><div><strong>${tr("本期暂无可比工时")}</strong><p>${tr("结算时关联实际成交的报价版本，才能检查哪类工作容易低估。")}</p></div></div>`;
  const enough = eligible.length > 0;
  const frequent = eligible.length > 1 && g.underestimated > 0;
  const tied =
    frequent &&
    ranked[1].underestimated * g.quotesCompared ===
      g.underestimated * ranked[1].quotesCompared;
  const scope = enough
    ? frequent
      ? tr(
          "{0} 个可比方向中超时占比{1}最高",
          eligible.length,
          tied ? tr("并列") : "",
        )
      : g.underestimated
        ? tr("仅一个方向达到样本门槛")
        : tr("可比方向未见超时")
    : tr("样本不足，暂不比较方向");
  return `<div class="estimate-finding"><div>
    <small>${tr("估时复盘 · {0}", scope)}</small>
    <strong>${esc(g.name)}<span>${tr("{0} 单中 {1} 单超时", g.quotesCompared, g.underestimated)}</span></strong>
    <p>${tr("合计预估 {0}，实际 {1}。{2}", hoursText(g.expected), hoursText(g.actual), enough && g.actual > g.expected ? tr("下次报价前先核对超时环节。") : "")}</p>
    <small>${tr("含已确认增项，同方向至少 {0} 单关联报价才比较。", t.minSample)}</small>
   </div>${estimateButton(g, tr("核对结算"))}</div>`;
}

function byGroup(title, items, min) {
  return `<div><h3>${title}</h3><ul>${items
    .map(
      (g) => `<li>
 <div><strong>${esc(g.name)}</strong><small>${tr("{0} 单{1} · 净收入 {2}", g.settled, g.settled < min ? tr(" · 样本少") : "", money(g.net))}</small></div>
 <div><b class="${g.met === false ? "danger-text" : ""}">${tr("{0}/时", money(g.hourly))}</b><small>${tr("共 {0}", hoursText(g.hours))}</small></div>
 <small>${tr("获客 {0} · 返工 {1}{2}", hoursText(g.acquisition), hoursText(g.rework), g.quotesCompared ? " · " + g.quotesCompared + tr(" 单") + biasText(g.bias) : tr(" · 无关联报价"))}</small>
 ${g.service && g.quotesCompared ? estimateButton(g, tr("核对 {0} 单 · 超时 {1} 单", g.quotesCompared, g.underestimated)) : ""}
 </li>`,
    )
    .join("")}</ul></div>`;
}
function options(s) {
  const choice = (attr, value, label, on) =>
    `<button type="button" data-trend-${attr}="${value}" aria-pressed="${on}">${label}</button>`;
  return `<div class="trend-switches"><div role="group" aria-label="${tr("收益时间范围")}">${[7, 30, 90].map((n) => choice("days", n, n + tr(" 天"), s.t.span === n)).join("")}</div>
 <div role="group" aria-label="${tr("汇总周期")}">${Object.entries(intervals)
   .map(([key, label]) => choice("period", key, label, key === s.t.period))
   .join("")}</div></div>`;
}
export function claims(r, label, owner) {
  if (!r) return "";
  const page = owner + "-offset";
  const prev = r.offset > 0,
    next = r.offset + r.items.length < r.total;
  const nav =
    prev || next
      ? `<div class="claims-nav">${prev ? `<button type="button" data-${page}="${Math.max(0, r.offset - r.pageSize)}">${tr("上一页")}</button>` : ""}<span>${r.offset + 1} – ${r.offset + r.items.length} / ${r.total}</span>${next ? `<button type="button" data-${page}="${r.offset + r.pageSize}">${tr("下一页")}</button>` : ""}</div>`
      : "";
  return `<section class="claim-list" aria-label="${tr("回款明细")}"><div class="claim-head"><h3 tabindex="-1">${tr("{0} · {1} 笔结算", esc(label), r.total)}</h3><button type="button" class="link" data-${owner}-hide>${tr("收起明细")}</button></div>
 ${
   r.items
     .map(
       (d) => `<div class="claim-item">
 <div><strong>${esc(d.title)}</strong><small>${esc(d.on || tr("回款日未知"))} · ${esc(d.source)}</small></div>
 <div>${tr("净收入 {0}", money(d.net))}<small>${tr("实收 {0}", money(d.gross))}</small></div>
 <div>${tr("项目内 {0}/时", money(d.hourly))}<small>${d.expected != null ? tr("预估 ") + hoursText(d.expected) + tr(" · 实际 ") : tr("共 ")}${hoursText(d.hours)}</small>
 ${d.expected != null ? `<small class="${d.hours > d.expected ? "danger-text" : ""}">${d.hours === d.expected ? tr("符合预估") : (d.hours > d.expected ? tr("超时 ") : tr("节省 ")) + hoursText(Math.abs(d.hours - d.expected))}</small>` : ""}</div>
 ${btn("trend-project", tr("查看结算"), "link", "arrowRight", d.id)}</div>`,
     )
     .join("") || `<p>${tr("未找到回款。记录可能已更新，请重读本机数据。")}</p>`
 }
 ${nav}<small>${tr("逐笔展示最新结算。分组按未舍入金额汇总，可能有分位尾差。")}</small></section>`;
}
function body(s) {
  const t = s.t,
    g = t.current,
    p = t.previous;
  const heading = `<div class="trend-heading"><div><h2 id="trend-heading">${tr("近 {0} 天收益", t.span)}</h2><small>${tr("{0} 至 {1} · 北京时间 · 按回款日", esc(t.start), esc(t.end))}</small></div>${options(s)}</div>
 <p class="trend-alert" role="status"></p>`;
  const scope =
    t.period === "week" ? tr("每周一至周日汇总，首尾仅计窗口内日期。") : "";
  if (!g.settled)
    return `${heading}<div class="trend-empty"><strong>${tr("近 {0} 天没有回款记录", t.span)}</strong><p>${tr("{0}可切换时间范围。历史回款仍计入下方累计指标。", scope)}</p></div>`;
  const compare =
    t.hourlyChange == null
      ? tr("两期各满 {0} 单再比较时薪", t.minSample)
      : tr(
          "本期每小时{0}",
          t.hourlyChange === 0
            ? tr("持平")
            : (t.hourlyChange > 0 ? tr("多 ") : tr("少 ")) +
                money(Math.abs(t.hourlyChange)),
        );
  const enough = g.settled >= t.minSample;
  const color = enough ? (g.met ? "good-text" : "danger-text") : "";
  const diff = g.actual - g.expected;
  const detailed = g.quotesCompared
    ? diff === 0
      ? tr("实际用时符合预估")
      : tr(
          "实际{0} {1}",
          diff > 0 ? tr("超时") : tr("节省"),
          hoursText(Math.abs(diff)),
        )
    : tr("尚无可比报价");
  const target = gap(g.hourlyGap, g.met);
  const label = s.t.period === "week" ? tr("周") : tr("日期");
  const chosen = s.bins[s.i];
  return `${heading}
 ${finding(t)}
 <dl class="trend-stats">
  ${line(tr("净收入"), money(g.net), g.settled + tr(" 单 · 实收 ") + money(g.gross), g.net < 0 ? "danger-text" : "")}
  ${line(tr("项目内净时薪"), money(g.hourly), english ? target : tr("每小时") + (target ? " · " : "") + target, color)}
  ${line(tr("返工占总工时"), g.reworkShare.toFixed(1) + "%", hoursText(g.rework).replaceAll(" ", "") + " / " + hoursText(g.hours).replaceAll(" ", ""))}
  ${line(tr("估时偏差"), pct(g.bias), detailed, g.bias > 0 ? "danger-text" : "")}
 </dl>
 <div class="trend-body">
  ${daily(s)}
  <div class="trend-read">
    <strong>${tr("{0}当前目标 {1}/时", icon("target"), money(t.target))}</strong>
    <p>${tr("项目共 {0}，总净收入{1}。{2}", hoursText(g.hours), gap(g.targetGap, g.met), g.quotesCompared ? tr("估时对照 ") + g.quotesCompared + tr(" 单，预估 ") + hoursText(g.expected) + tr("，实际 ") + hoursText(g.actual) + tr("。") : "")}</p>
    <p>${esc(t.advice)}</p>
    <small>${tr("上期 {0} · {1} 单 · {2}", dates(t.previousStart, t.previousEnd), p.settled, compare)}</small>
  </div>
 </div>
 <div id="trend-claims">${claims(s.receipts, s.group?.name || dateText(chosen), "trend")}</div>
 <div class="trend-follow"><small>${tr("{0}仅计项目工时。额外找单时间只计入下方累计复盘。", scope)}</small>
  <button type="button" class="link" aria-expanded="${s.expanded}" aria-controls="trend-details" data-trend-toggle>${tr("{0}渠道与交付明细", s.expanded ? tr("收起") : tr("展开"))}</button></div>
 <div id="trend-details" ${s.expanded ? "" : "hidden"}>
 <div class="trend-groups">${byGroup(tr("渠道投入与回报"), t.channels, t.minSample)}${byGroup(tr("按交付方向看收益"), t.services, t.minSample)}</div>
 <h3>${tr("有回款的{0}", label)}</h3>
 <ul class="trend-days">${t.days.map((d) => `<li><button class="link" type="button" data-trend-date="${d.on}">${tr("{0} · {1} 单　净收入 {2}", dates(d.on, d.until), d.settled, money(d.net))}</button><small>${tr("总工时 {0} · 返工 {1}", hoursText(d.hours), hoursText(d.rework))}</small></li>`).join("")}</ul>
 <p>${tr("仅计每个项目最新结算。净时薪按总净收入除以总工时，包含制作、获客、沟通与返工。估时偏差只比较关联成交版报价的项目，正值表示实际用时更长。")}</p>
 </div>`;
}

export function trends(D, api) {
  const base = D.stats.trends;
  if (!base) return "";
  if (!active || active.base !== base) {
    active = { base, api, expanded: false, request: 0 };
    prepare(active, base, false);
  }
  if (returnTo?.focus) {
    returnTo.focus = false;
    requestAnimationFrame(() => {
      const anchor = document.querySelector(
        `#${returnTo.panel}-claims [data-act=trend-project][data-val="${returnTo.id}"]`,
      );
      if (anchor) {
        anchor.focus({ preventScroll: true });
        anchor.scrollIntoView({ block: "center" });
      }
    });
  }
  return `<section class="paper trend-panel" aria-labelledby="trend-heading">${body(active)}</section>`;
}
export function trendReturn(x) {
  return returnTo?.id === x.id
    ? btn("page", tr("返回收益复盘"), "link trend-return", "back", "chart")
    : "";
}
function select(box, s, i, preview = false) {
  const d = s.bins[i];
  if (!d) return;
  if (!preview && s.i !== i) {
    s.i = i;
    s.request++;
    s.receipts = null;
    s.group = null;
    box.querySelector("#trend-claims").replaceChildren();
    box.querySelector(".trend-alert").textContent = "";
  }
  const slider = box.querySelector(".trend-slider");
  slider.setAttribute("aria-valuenow", String(i + 1));
  slider.setAttribute("aria-valuetext", textFor(d));
  const x = pos(i, s.bins.length);
  const cursor = slider.querySelector(".trend-cursor");
  cursor.querySelector("line").setAttribute("x1", x);
  cursor.querySelector("line").setAttribute("x2", x);
  cursor.querySelector("circle").setAttribute("cx", x);
  box.querySelector("[data-trend-focus]").innerHTML = selected(d);
  for (const b of box.querySelectorAll("[data-step]"))
    b.setAttribute(
      "aria-disabled",
      String(+b.dataset.step < 0 ? i === 0 : i + 1 === s.bins.length),
    );
}
async function read(box, s, params, refocus, group = null) {
  const seq = ++s.request;
  const message = box.querySelector(".trend-alert");
  message.textContent = tr("正在读取本机明细…");
  try {
    const data = await s.api("trends", params);
    if (active !== s || seq !== s.request || !message.isConnected) return;
    if (params.on || group) {
      s.receipts = data;
      s.group = group;
      box.querySelector("#trend-claims").innerHTML = claims(
        data,
        group?.name || dateText(s.bins[s.i]),
        "trend",
      );
      message.textContent = "";
      box.querySelector(".claim-head h3").focus();
    } else {
      prepare(s, data, s.only);
      box.innerHTML = body(s);
      box.querySelector(refocus)?.focus({ preventScroll: true });
    }
  } catch (err) {
    if (active === s && seq === s.request && message.isConnected)
      message.textContent = err.message || tr("无法加载明细，请重读本机数据");
  }
}
function drill(box, s, i = s.i, offset = 0) {
  select(box, s, i);
  const d = s.bins[s.i];
  if (d?.settled)
    void read(box, s, { days: s.t.span, period: s.t.period, on: d.on, offset });
}
function drillService(box, s, service, offset = 0) {
  const group = s.t.services.find((g) => g.service === service);
  if (group)
    void read(
      box,
      s,
      { days: s.t.span, period: s.t.period, service, offset },
      null,
      group,
    );
}
function point(slider, e) {
  const r = slider.getBoundingClientRect();
  return Math.max(
    0,
    Math.min(
      active.bins.length - 1,
      Math.floor(((e.clientX - r.left) * active.bins.length) / r.width),
    ),
  );
}

document.addEventListener("pointermove", (e) => {
  if (!active) return;
  const slider = e.target.closest?.(".trend-slider");
  if (!slider || e.pointerType === "touch") return;
  const i = point(slider, e);
  if (+slider.getAttribute("aria-valuenow") !== i + 1)
    select(slider.closest(".trend-panel"), active, i, true);
});
document.addEventListener("pointerout", (e) => {
  const slider = e.target.closest?.(".trend-slider");
  if (
    slider &&
    active &&
    (!(e.relatedTarget instanceof Node) || !slider.contains(e.relatedTarget))
  )
    select(slider.closest(".trend-panel"), active, active.i, true);
});
document.addEventListener("keydown", (e) => {
  if (!e.target.matches?.(".trend-slider") || !active || e.isComposing) return;
  const s = active,
    box = e.target.closest(".trend-panel");
  const steps = {
    ArrowLeft: s.i - 1,
    ArrowDown: s.i - 1,
    ArrowRight: s.i + 1,
    ArrowUp: s.i + 1,
    Home: 0,
    End: s.bins.length - 1,
  };
  if (Object.hasOwn(steps, e.key)) {
    e.preventDefault();
    select(box, s, Math.max(0, Math.min(s.bins.length - 1, steps[e.key])));
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    drill(box, s);
  }
});
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-trend-only]") || !active) return;
  const box = e.target.closest(".trend-panel");
  prepare(active, active.t, e.target.checked);
  box.innerHTML = body(active);
  box.querySelector("[data-trend-only]").focus({ preventScroll: true });
});
document.addEventListener(
  "click",
  (e) => {
    const receipt = e.target.closest('[data-act="trend-project"]');
    if (receipt)
      returnTo = {
        id: receipt.dataset.val,
        focus: true,
        panel: receipt.closest("#credit-claims") ? "credit" : "trend",
      };
    const box = e.target.closest(".trend-panel");
    if (!box || !active) return;
    const slider = e.target.closest(".trend-slider"),
      s = active;
    if (slider) return drill(box, s, point(slider, e));
    const b = e.target.closest("button");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    const v = b.dataset;
    if (v.trendDays || v.trendPeriod) {
      const attr = v.trendDays ? "days" : "period",
        val = v.trendDays || v.trendPeriod;
      return void read(
        box,
        s,
        {
          days: Number(v.trendDays || s.t.span),
          period: v.trendPeriod || s.t.period,
        },
        `[data-trend-${attr}="${val}"]`,
      );
    }
    if (v.step) select(box, s, s.i + Number(v.step));
    if ("trendFocus" in v) drill(box, s);
    if (v.trendService) drillService(box, s, v.trendService);
    if (v.trendOffset) {
      if (s.group) drillService(box, s, s.group.service, +v.trendOffset);
      else drill(box, s, s.i, +v.trendOffset);
    }
    if (v.trendDate)
      drill(
        box,
        s,
        s.bins.findIndex((d) => d.on === v.trendDate),
      );
    if ("trendHide" in v) {
      const group = s.group;
      s.request++;
      s.receipts = null;
      s.group = null;
      box.querySelector(".trend-alert").textContent = "";
      box.querySelector("#trend-claims").replaceChildren();
      const origin =
        group &&
        [...box.querySelectorAll("[data-trend-service]")].find(
          (e) =>
            e.dataset.trendService === group.service &&
            e.getClientRects().length,
        );
      (origin || box.querySelector("[data-trend-focus]")).focus();
    }
    if ("trendToggle" in v) {
      s.expanded = !s.expanded;
      box.querySelector("#trend-details").hidden = !s.expanded;
      b.setAttribute("aria-expanded", String(s.expanded));
      b.textContent = tr(
        "{0}渠道与交付明细",
        s.expanded ? tr("收起") : tr("展开"),
      );
    }
  },
  true,
);
