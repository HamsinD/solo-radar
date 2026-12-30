import { english, tr } from "./language.js";
import { ui } from "./session.js";
import { snapshot } from "./pulse.js";
import { markedBrief } from "./signals.js";
import {
  money,
  rate,
  esc,
  tag,
  field,
  num,
  submit,
  btn,
  note,
  costFields,
  metrics,
  budget,
  duration,
  hoursText,
} from "./controls.js";

export function viewFor(a, basis = "auto") {
  const c = a.calc,
    b = a.budget;
  const high = basis === "cap" && !!c.ceiling;
  const own =
    !!c.quote &&
    !high &&
    (basis !== "budget" || !(c.ceiling || c.conservative));
  const q = own ? c.quote : high ? c.ceiling : c.conservative || c.ceiling;
  const cap = b.kind === "上限",
    label = high
      ? tr("上界")
      : own
        ? tr("拟报价")
        : c.conservative
          ? ["下限", "区间"].includes(b.kind)
            ? tr("下界")
            : tr("定额")
          : cap
            ? tr("上限")
            : tr("待核");
  const price = own
    ? a.plan.price
    : high
      ? c.ceilingPrice
      : b.low || c.ceilingPrice;
  return { q, own, label, cap, price };
}

export function balance(q, compact = false) {
  if (!q) return tr("待核总额");
  const s = q.balanceSeconds;
  if (!s) return tr("无余量");
  const delta = duration(Math.abs(s), compact, s < 0);
  if (english) return delta + (s < 0 ? " short" : " left");
  return (
    (s < 0 ? tr("缺") : tr("余")) +
    (compact ? "" : s < 0 ? tr("少 ") : tr("量 ")) +
    delta
  );
}

function meter(c, q, label, positive, summary = false) {
  const time = c.plannedSeconds,
    reserve = c.reserveSeconds,
    cap = q.capacitySeconds;
  const end = time + reserve,
    max = Math.max(cap, end, 1);
  const pct = (s) => (Math.max(0, Math.min(1, s / max)) * 100).toFixed(5) + "%";
  const segment = (start, stop, cls) =>
    stop > start
      ? `<rect x="${pct(start)}" y="10" width="${pct(stop - start)}" height="12" class="${cls} ${summary ? "quick" : "full"}"/>`
      : "";
  const desc =
    tr("计划 ") +
    duration(time) +
    tr("，预留 ") +
    duration(reserve) +
    tr("，按") +
    label +
    (english ? ", " : "") +
    tr("最多 ") +
    duration(cap) +
    tr("，") +
    balance(q);
  // Native CSS pixels vertically, percentages horizontally. No stretched
  // viewBox, no inline styles. Insets leave space for both ends of the pin.
  const pattern = summary ? "quick" : "full";
  return `<div class="gauge">
 <svg class="ruler" role="img" aria-label="${esc(desc)}" width="100%" height="30">
 <defs>${["buffer", "excess"].map((t) => `<pattern id="hatch-${pattern}-${t}" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(30)"><rect class="hatch-${t}" width="6" height="6"/><path class="stroke-${t}" d="M0 0V6" stroke-width="3"/></pattern>`).join("")}</defs>
 ${segment(0, Math.min(time, cap), "planned")}
 ${segment(time, Math.min(end, cap), "buffer")}
 ${segment(end, cap, positive ? "positive" : "space")}
 ${segment(cap, end, "excess")}
 ${Array.from({ length: 41 }, (_, i) => `<line x1="${i * 2.5}%" x2="${i * 2.5}%" y1="${i % 5 ? 6 : 2}" y2="9" class="tick"/>`).join("")}
 <line x1="${pct(cap)}" x2="${pct(cap)}" y1="4" y2="27" class="pin"/>
 <circle cx="${pct(cap)}" cy="4" r="3" class="knob"/>
 </svg></div>
 <div class="legend"><span>${tr("计划 {0}", duration(time))}</span><span>${tr("预留 {0}", duration(reserve))}</span>${summary ? `<span class="capacity">${tr("最多 {0}", duration(cap, true))}</span>` : `<b class="${!q.robust ? "danger-text" : positive ? "good-text" : ""}">${balance(q)}</b>`}</div>`;
}

export function runway(a, basis = "budget", lead = false, detailed = false) {
  const b = a.budget,
    c = a.calc,
    p = a.plan,
    { q, own, label, cap, price } = viewFor(a, basis);
  const showMeter = q && (b.high || b.low);
  if (lead) {
    const basisText = showMeter
      ? (a.confirmed ? tr("已核") : tr("原文")) +
        (english ? " · " : "") +
        label +
        " " +
        money(price)
      : budget(b);
    const reason =
      b.unpriced === "ambiguous"
        ? tr("核实整单人民币预算")
        : b.unpriced
          ? tr("请确认人民币整单金额。系统未换算币种。")
          : b.kind === "单价"
            ? b.period
              ? tr("周期计费，未确认周期数与整单总额，整单时薪与余缺待核。")
              : tr("仅有单价，未确认总量。整单时薪与余缺待核。")
            : tr("整单金额待核，底线仅为内部测算。");
    return `<section class="runway benchmark" aria-label="${tr("工时与预算")}">
      <div class="bar money-head"><h3>${tr("工时与报价")}</h3><div>
      ${btn("evidence", basisText, "link", "", "kind")}<small>${tr("目标 {0}/时", money(p.target))}</small></div></div>
      ${snapshot(a, showMeter ? q : null)}
      ${showMeter ? meter(c, q, label, a.robust && q.robust, true) : `<p>${esc(reason)}</p>`}
    </section>`;
  }
  const positive = a.robust && q?.robust;
  const head =
    b.unpriced === "ambiguous"
      ? tr("金额待核")
      : b.unpriced
        ? tr("币种待核")
        : b.kind === "未知"
          ? tr("买方未给整单预算")
          : b.kind === "请报价"
            ? tr("买方请你报价")
            : a.confirmed
              ? tr("已复核预算")
              : tr("原文识别 · 待确认");
  let caption;
  if (!b.high && !b.low) {
    caption =
      b.unpriced === "ambiguous"
        ? tr("核实整单人民币预算")
        : b.unpriced
          ? tr("请确认人民币整单金额。系统未换算币种。")
          : (b.kind === "单价"
              ? b.period
                ? tr("周期计费，先核周期数与整单总额。")
                : tr("仅有单价，需确认数量与整单总额。")
              : b.kind === "近似" || b.kind === "冲突"
                ? tr("金额尚不确定，需核实整单总额。")
                : tr("整单预算未披露。")) +
            (english ? " " : "") +
            tr("下方金额为内部假设。");
  } else if (cap && !own) {
    caption =
      tr("仅有预算上限，尚未确认成交价格。扣除预留，最多安排 ") +
      duration(Math.max(0, q.capacitySeconds - c.reserveSeconds)) +
      tr("。");
  } else if (!own && label === tr("下界") && b.kind === "区间" && !q.robust) {
    caption =
      (q.meets ? tr("下界仅够计划工时。") : tr("下界不足。")) +
      (english ? " " : "") +
      (c.ceiling.robust
        ? tr("上界可覆盖预留。")
        : c.ceiling.meets
          ? tr("上界也只能覆盖计划工时。")
          : tr("即使按上界也需缩小范围。"));
  } else
    caption =
      tr("按") +
      label +
      " " +
      money(price) +
      tr(" 测算，预留后净时薪 ") +
      money(q.safe) +
      tr("。");
  const limit = showMeter
    ? `<span class="limit">${tr("按{0}最多", label)} <b>${duration(q.capacitySeconds)}</b></span>`
    : "";
  return `<section class="runway" aria-label="${tr("工时与预算")}">
 <div class="bar"><span class="${!a.confirmed || !b.low ? "unconfirmed" : ""}">${head}</span><small>${tr("目标 {0}/小时", money(p.target))}</small></div>
 <div class="bar primaryline"><strong>${budget(b)}</strong>${limit}</div>
 ${showMeter ? meter(c, q, label, positive, lead) : ""}
 ${detailed && caption.startsWith(tr("按")) ? "" : `<p>${esc(caption)}${detailed ? "" : c.capped ? ` <b class="danger-text">${tr("含预留底线 {0} 超预算。", money(c.displayFloor))}</b>` : tr(" 含预留底线 {0}。", money(c.displayFloor))}</p>`}</section>`;
}

function priceRow(s, plan, confirmed) {
  const risk = s.over || !s.result.robust;
  const why = [
    s.over && tr("超上限"),
    !s.result.meets ? tr("低于目标") : !s.result.robust && tr("预留不足"),
    s.below && tr("低于下界"),
  ]
    .filter(Boolean)
    .join(" · ");
  const adopted = s.key === "quote" || s.price === plan.price;
  const action = adopted
    ? tag(tr("拟价"))
    : s.over
      ? tag(tr("需调整"), "danger")
      : s.price > 10000000
        ? tag(tr("超范围"), "danger")
        : `<button type="button" class="link" data-act="adopt-price" data-val="${s.key}" aria-label="${tr("代入{0} {1}", esc(s.label), money(s.price))}">${tr("代入")}</button>`;
  const basis = {
    budget: confirmed ? tr("买方预算已核实") : tr("原文识别 · 待核"),
    floor: tr("按目标倒算，含扣费与成本"),
    rounded: tr("下界与底线取高，向上取整百"),
    cap: tr("仅测可用上限"),
    quote: tr("个人填写"),
  }[s.key];
  return `<tr class="offer-row ${risk ? "price-risk" : ""}" data-option="${s.key}">
    <th scope="row">${esc(s.label)}<small>${basis}</small></th>
    <td class="offer-amount" data-label="${tr("试算金额")}"><b>${money(s.price)}</b></td>
    <td class="offer-net" data-label="${tr("扣费后净额")}">${money(s.result.net)}</td>
    <td class="offer-rate" data-label="${tr("预留后净时薪")}"><b>${rate(s.result.safe)}</b></td>
    <td class="offer-reason" data-label="${tr("余缺与风险")}">${esc(balance(s.result, true))}${why ? `<small class="${risk ? "danger-text" : "offer-watch"}">${esc(why)}</small>` : ""}</td>
    <td class="offer-action">${action}</td></tr>`;
}

function prices(a) {
  const { calc, plan, budget: b } = a;
  const byKey = new Map(calc.comparison.map((s) => [s.key, s]));
  const hint =
    b.kind === "上限"
      ? tr("买方仅给上限，此处只测算可用空间。成交价需另行商定。")
      : !b.low
        ? tr("买方未给可用的整单下界，以下仅为个人假设。")
        : byKey.has("cap")
          ? tr("上界只测算可用空间，成交价仍需与买方商定。")
          : tr("请对照买方范围与验收条件。");
  return `<section class="compare-prices" aria-labelledby="compare-heading">
    <div class="bar"><h4 id="compare-heading">${tr("金额方案")}</h4><small>${tr("预留后共 {0} · 扣费 {1}% · 成本 {2}", duration(calc.plannedSeconds + calc.reserveSeconds), plan.fee, money(plan.cost))}</small></div>
    <p class="meta">${tr("{0}代入只改个人拟价。", hint)}</p>
    <table class="price-grid" aria-label="${tr("按金额对比")}"><thead><tr>
    <th scope="col">${tr("金额依据")}</th><th scope="col">${tr("试算金额")}</th><th scope="col">${tr("净额")}</th>
    <th scope="col">${tr("预留后净时薪")}</th><th scope="col">${tr("余缺与风险")}</th><th scope="col">${tr("草稿")}</th>
    </tr></thead><tbody>
    ${["budget", "floor", "rounded", "cap", "quote"].map((k) => (byKey.has(k) ? priceRow(byKey.get(k), plan, a.confirmed) : "")).join("")}
    </tbody></table>
    ${!plan.price ? `<small>${tr("还没有个人拟价。可代入方案，或在金额栏直接填写。")}</small>` : ""}
  </section>`;
}

function compareScope(a) {
  const { calc, plan } = a;
  const { label, q } = viewFor(a);
  const source = q ? label : tr("当前底线假设");
  return `<details id="scenarios"><summary>${tr("范围变化时，报价底线怎么变？")}</summary>
  <p class="meta">${tr("统一按{0} {1} 模拟，计划工时另加预留 {2}。扣费 {3}% · 成本 {4}。", source, money(calc.scenarios[0].at), hoursText(plan.reserve), plan.fee, money(plan.cost))}</p>
  ${calc.over ? note(tr("拟报价超过买方上限，以下预留后净时薪仅供比较，请先调整金额。"), "danger") : ""}
 ${calc.scenarios
   .map(
     (
       s,
     ) => `<div class="line"><span>${esc(s.label)}　${hoursText(s.hours)}<small class="scenario-hour ${calc.over || !s.result.robust ? "danger-text" : ""}">${tr("{0}/时 · {1}{2}", rate(s.result.safe), esc(balance(s.result, true)), !s.result.robust ? tr(" · 低于目标") : "")}</small></span><b>${tr("底线 {0} {1}", money(s.price), s.over ? tag(tr("超预算"), "danger") : "")}</b>
 ${s.key !== "current" ? btn("scenario", tr("代入工时"), "link", "", s.key) : tag(tr("当前"))}</div>`,
   )
   .join("")}
 ${note(tr("先与买方谈妥范围。代入只改工时并清空旧方案依据。"))}</details>`;
}

export function resultLine(a, basis) {
  const { q, label } = viewFor(a, basis);
  return (
    tr("含预留底线 ") +
    money(a.calc.displayFloor) +
    (q
      ? tr("，按") +
        label +
        (english ? " · " : "") +
        tr("预留后净时薪 ") +
        money(q.safe) +
        (a.budget.high || a.budget.low ? tr("，") + balance(q) : "")
      : tr("，整单预算待核"))
  );
}

function summary(a, basis) {
  const { q, label, own } = viewFor(a, basis),
    c = a.calc;
  const tone = (risk) => (risk ? "danger-text" : a.robust ? "good-text" : "");
  return `<div><small>${tr("含预留底线")}</small><strong class="${c.capped ? "danger-text" : ""}">${money(c.displayFloor)}</strong></div>
 <div><small>${tr("{0} · 预留后净时薪", label)}</small><strong class="${tone(q && (!q.robust || (own && c.over)))}">${rate(q?.safe)}</strong></div>
 <div><small>${tr("预留后余缺")}</small><strong class="${tone(q && !q.robust)}">${a.budget.high || a.budget.low ? esc(balance(q, true)) : tr("待核总额")}</strong></div>`;
}

function explanation(a, basis, locked = false) {
  const c = a.calc,
    p = a.plan,
    b = a.budget,
    { q, label, price, own } = viewFor(a, basis);
  const flags = [];
  if (!locked && a.quoteStatus === "需调整范围") flags.push(tr("需调整范围"));
  if (c.over) flags.push(tr("报价超过买方上限"));
  if (c.quote && !c.quote.robust)
    flags.push(
      c.quote.meets
        ? tr("拟报价计入预留后低于目标时薪")
        : tr("拟报价低于目标时薪"),
    );
  if (!own && q && !q.robust)
    flags.push(
      tr("按") + label + (english ? " · " : "") + tr("计入预留后低于目标时薪"),
    );
  const guidance = locked
    ? tr("历史测算仅供对照，实际收入以跟进结算中的回款为准。")
    : a.robust
      ? tr("推荐报价 · 按预算下界和报价试算均达标，报价条件已齐备。")
      : a.skip
        ? tr("当前有阻断条件，金额仅供模拟。")
        : a.missing.length
          ? tr("还有 ") +
            a.missing.length +
            tr(" 项待确认，") +
            (a.missing.length > 2 ? tr("包括") : "") +
            a.missing.slice(0, 2).join(tr("、")) +
            tr("。可在接单判断中逐项查看。")
          : tr("可报价有风险 · 尚未满足保守达标要求，请先调整范围或确认预算。");
  return `${runway(a, basis, false, true)}
 ${flags.length ? note(flags.join(" · "), "danger") : ""}${c.below ? note(tr("报价低于预算下界，请核对范围。"), "warning") : ""}
 ${
   q
     ? `<div class="bar calc-heading"><h4>${tr("按{0} {1} 模拟", label, money(price))}</h4><small>${tr("扣费 {0}% · 成本 {1}", p.fee, money(p.cost))}</small></div>
 ${metrics([
   [tr("净额"), money(q.net)],
   [tr("净时薪"), rate(q.hourly)],
   [tr("预留后总工时"), duration(c.plannedSeconds + c.reserveSeconds)],
 ])}`
     : ""
 }
 <p class="meta floor-detail">${tr("{0}普通底线 {1}　取消返工可降 {2}", c.displayFloor !== c.suggested ? tr("按分报价可达标，向上取整元为 {0}，高于可用上限。", money(c.suggested)) : tr("含预留底线按整元向上取整。"), money(c.displayMinimum), money(c.saving))}</p>
 ${note(guidance, a.robust ? "good" : "")}`;
}

function suggestLabel(a) {
  if (a.budget.kind === "上限" && a.calc.reference === a.calc.ceilingPrice)
    return tr("按上限模拟");
  if (a.calc.capped) return tr("按上界模拟");
  if (a.budget.low === a.calc.reference)
    return ["下限", "区间"].includes(a.budget.kind)
      ? tr("按下界模拟")
      : tr("按定额模拟");
  return tr("按底线模拟");
}

const sliderMax = (value) =>
  Math.min(10000, Math.max(8, Math.ceil(value * 1.5)));
const sliderText = (value) => value + tr(" 小时 · ") + hoursText(value);
function slider(p) {
  return `<details class="work-slider">
    <summary>${tr("制作工时滑杆")} <b data-hours-display>${tr("{0} 小时", p.production)}</b></summary>
    <input type="range" aria-label="${tr("调整制作工时（小时）")}" aria-valuetext="${sliderText(p.production)}" aria-describedby="slider-guide" data-hours-slider min="0.01" max="${sliderMax(p.production)}" step="0.01" value="${p.production}">
    <small id="slider-guide">${tr("方向键微调 0.01 小时，或在制作栏直接输入。")}</small>
  </details>`;
}

// Only the named number control enters the draft, validation and API. The
// slider is a projection, including after a draft restore or a programmatic edit.
export function syncHours(form, target) {
  const knob = form.querySelector("[data-hours-slider]");
  if (!knob) return;
  const number = form.elements.production;
  if (target === knob) number.value = knob.value;
  const label = form.querySelector("[data-hours-display]");
  if (!number.validity.valid || !number.value) {
    label.textContent = tr("待修正");
    return;
  }
  const value = number.valueAsNumber;
  if (value > Number(knob.max)) knob.max = String(sliderMax(value));
  if (target !== knob) knob.value = number.value;
  label.textContent = value + tr(" 小时");
  knob.setAttribute("aria-valuetext", sliderText(value));
}

function estimate(a, basis, locked) {
  return `<div class="quote-core">${pickers(a, basis)}${explanation(a, basis, locked)}</div>
    ${prices(a)}${compareScope(a)}`;
}

const previews = new WeakMap();
function pickers(a, basis) {
  const { own } = viewFor(a, basis);
  if (
    !(a.calc.ceiling || a.calc.conservative) ||
    (!a.calc.quote && a.budget.kind !== "区间")
  )
    return "";
  const name =
    a.budget.kind === "上限"
      ? tr("上限")
      : ["下限", "区间"].includes(a.budget.kind)
        ? tr("下界")
        : tr("定额");
  return `<div class="choices" role="group" aria-label="${tr("选择工时尺测算金额")}">
 <button type="button" data-act="basis" data-val="budget" aria-pressed="${!own && basis !== "cap"}">${tr("按{0}", name)}</button>
 ${a.budget.kind === "区间" ? `<button type="button" data-act="basis" data-val="cap" aria-pressed="${basis === "cap"}">${tr("按上界")}</button>` : ""}
 ${a.calc.quote ? `<button type="button" data-act="basis" data-val="quote" aria-pressed="${own}">${tr("按拟报价")}</button>` : ""}</div>`;
}
export function renderQuote(f, a, basis = f.dataset.basis || "auto") {
  if (!a) a = previews.get(f);
  if (!a) return;
  previews.set(f, a);
  syncHours(f);
  if (!a.calc.quote && basis === "quote") basis = "auto";
  if (basis === "cap" && a.budget.kind !== "区间") basis = "auto";
  f.dataset.basis = basis;
  const open = f.querySelector("#scenarios")?.open;
  const focus = document.activeElement;
  const wasDetails = focus.matches("#scenarios summary");
  const wasPicker = focus.matches("[data-act=basis]") && focus.dataset.val;
  const wasPrice = focus.matches("[data-act=adopt-price]");
  const wasSwap = focus.matches("[data-act=scenario]") && focus.dataset.val;
  const oldScale = f.querySelector("#estimate .ruler");
  f.querySelector("#estimate").innerHTML = estimate(
    a,
    basis,
    f.querySelector("fieldset").disabled,
  );
  const scale = f.querySelector("#estimate .ruler");
  if (
    oldScale &&
    scale &&
    matchMedia("(prefers-reduced-motion: no-preference)").matches
  ) {
    const from = oldScale.querySelector(".planned"),
      to = scale.querySelector(".planned");
    // Keep the cap and risk segment exact. Highlight the new reading, never interpolate the figures.
    if (from?.getAttribute("width") !== to?.getAttribute("width"))
      scale.classList.add("measured");
  }
  f.querySelector("#scenarios").open = !!open;
  f.querySelector("#estimate-summary").innerHTML = summary(a, basis);
  f.querySelector("[data-act=suggest]").textContent = suggestLabel(a);
  if (wasPrice) f.elements.price.focus({ preventScroll: true });
  if (wasPicker)
    f.querySelector(`[data-act=basis][data-val="${wasPicker}"]`)?.focus({
      preventScroll: true,
    });
  if (wasDetails || wasSwap)
    (
      f.querySelector(`[data-act=scenario][data-val="${wasSwap}"]`) ||
      f.querySelector("#scenarios summary")
    ).focus({ preventScroll: true });
  return resultLine(a, basis);
}

export function trial(x, a) {
  const p = a.plan,
    locked = ["won", "lost", "settled"].includes(x.stage);
  const origin = p.n
    ? tr("历史参考 · ") +
      p.n +
      tr(" 单，制作基准 ") +
      hoursText(p.origin) +
      " × " +
      p.factor.toFixed(2) +
      tr("。")
    : x.plan
      ? tr("沿用已保存的试算。")
      : tr("按服务模板预填，请按本单调整。");
  return `<div class="trial-top">
 <button type="button" class="link" aria-pressed="${ui.continuousTrial}" data-act="keep-trial" title="${tr("切换项目时保持试算页")}">${ui.continuousTrial ? tr("✓ 连续试算中") : tr("连续试算")}</button>
 <details class="brief"><summary>${tr("需求原文速览")}</summary><blockquote>${markedBrief(x.text)}</blockquote></details>
 </div><form id="plan" data-result="valid"><fieldset ${locked ? "disabled" : ""}>
 <div class="summary-box"><div id="estimate-summary">${summary(a, "auto")}</div>
 <div id="estimate-status" role="status" aria-live="polite" aria-atomic="true">${esc(resultLine(a, "auto"))}</div></div>
 <div class="trial-layout">
 <section class="trial-controls"><div class="bar"><h3>${tr("内部情景测算")}</h3>${btn("suggest", suggestLabel(a), "link")}</div>
 <p class="meta">${tr("{0} 保存试算不会登记已发报价。", esc(origin))}</p>
 ${locked ? "" : `<div class="time-stepper" role="group" aria-label="${tr("快速调整制作工时")}"><label for="full-production">${tr("制作（小时）")}</label><div class="inline-hours"><button type="button" data-act="adjust-time" data-val="-0.5" aria-label="${tr("减少30分钟")}">−</button><input type="number" name="production" id="full-production" min="0.01" max="10000" required step=".01" inputmode="decimal" value="${p.production}"><button type="button" data-act="adjust-time" data-val="0.5" aria-label="${tr("增加30分钟")}">＋</button></div>${btn("adjust-time", tr("还原"), "link", "", "restore")}</div>${slider(p)}`}
 <div class="fields tri">${num("price", tr("个人拟价（元，可留空）"), p.price, false, 0.01)}${num("target", tr("目标时薪（元）"), p.target, true, 1, 100000)}${num("reserve", tr("额外预留（小时）"), p.reserve, true, 0, 1000)}${costFields(p, locked)}</div>
 ${field("basis", tr("方案及测算依据"), p.basis, `maxlength="280" placeholder="${tr("范围、假设与版本差异")}"`)}
 <div class="row actions">${submit(tr("保存试算"))}${btn("client-create", tr("客户报价单"), "secondary")}${btn("result", tr("查看工时尺"), "link")}</div></section>
 <div id="estimate" tabindex="-1">${estimate(a, "auto", locked)}</div></div>
 </fieldset></form>`;
}
