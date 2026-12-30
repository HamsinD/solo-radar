import { tr, labelsForLanguage } from "./language.js";
import { esc, money, icon, field, select, btn } from "./controls.js";

const kinds = labelsForLanguage(() => ({
  production: tr("制作"),
  rework: tr("返工"),
  meeting: tr("沟通"),
  acquisition: tr("获客"),
}));
const names = Object.keys(kinds);
const find = (s, r = document) => r.querySelector(s);
const button = (key, text, opts = "") =>
  `<button type="button" data-work="${key}" ${opts}>${esc(text)}</button>`;
const time = (seconds) => {
  if (seconds == null) return tr("未关联");
  const h = Math.floor(seconds / 3600),
    m = Math.floor(seconds / 60) % 60,
    s = seconds % 60;
  return (
    [
      h ? h + tr("小时") : "",
      m ? m + tr("分") : "",
      s ? s + tr("秒") : "",
    ].join("") || tr("0分")
  );
};
const clock = (seconds) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
const amount = (s) =>
  s == null
    ? "—"
    : "¥" +
      s.toLocaleString("zh-CN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) +
      tr("/时");
let ticker;

// The server stores exact net after fees in millionths of a yuan. A live
// preview compares unrounded values, then rounds the displayed rate half up.
function liveRate(s, seconds) {
  if (!seconds || s.netMicros == null || s.clockSkew) return null;
  const divisor = BigInt(seconds) * 10000n;
  const numerator = BigInt(s.netMicros) * 3600n;
  const rounded =
    Number(
      ((numerator < 0n ? -1n : 1n) *
        ((numerator < 0n ? -numerator : numerator) + divisor / 2n)) /
        divisor,
    ) / 100;
  return {
    hourly: rounded,
    meets: numerator >= BigInt(Math.round(s.target * 100)) * divisor,
  };
}
function elapsed(x) {
  const timer = x.workTimer,
    s = x.workSummary;
  if (!timer?.started || s.clockSkew) return s.elapsed;
  const micros =
    (Date.now() - Date.parse(s.asOf)) * 1000 + (s.tickOffsetMicros ?? 0);
  return s.elapsed + Math.max(0, Math.floor(micros / 1_000_000));
}
function valueOfTime(x) {
  const s = x.workSummary,
    t = elapsed(x),
    total = s.seconds - s.elapsed + t;
  const fixed = t === s.elapsed;
  const rate = fixed ? s.current : liveRate(s, total);
  const longer = fixed ? s.plusOne : liveRate(s, total + 3600);
  let warning = "";
  if (s.clockSkew)
    warning = tr("本机时间已回退。请核对时钟，或放弃计时后补记。");
  else if (!s.planned)
    warning = tr("未关联已发报价，成本和扣费待核对，暂不估算时薪。");
  else if (rate && !rate.meets)
    warning = tr("已低于目标。先核对新增范围和费用，再继续投入。");
  else if (longer && !longer.meets)
    warning = tr("再用 1 小时将低于目标，建议先核对剩余工作。");
  else if (!rate) warning = tr("还没有实际工时，记录后可查看当前预估净时薪。");
  return { t, total, rate, longer, warning };
}
function workGauge(x, v) {
  const plan = x.workSummary.plannedSeconds;
  if (plan == null)
    return `<p class="work-muted">${tr("计划工时待核，暂不判断余缺。")}</p>`;
  const offer = x.quotes[x.sale.quote - 1]?.plan;
  const reserve =
    Math.round((offer?.reserve || 0) * 3600) +
    (x.extras || []).reduce(
      (t, e) => t + Math.round((e.reserve || 0) * 3600),
      0,
    );
  const allowance = plan + reserve;
  const maximum = Math.max(allowance, v.total, 1);
  const width = (t) => ((t * 100) / maximum).toFixed(4) + "%";
  const id = "work-bar-" + esc(x.id);
  const gap = allowance - v.total;
  const message =
    gap < 0
      ? tr("超出 ") + time(-gap)
      : gap === 0
        ? tr("预留已用完")
        : v.total > plan
          ? tr("已用预留，余 ") + time(gap)
          : tr("含预留还剩 ") + time(gap);
  const description = tr("计划 ") + time(plan) + tr(" · 预留 ") + time(reserve);
  return `<div class="work-gauge">
    <div class="work-line"><span>${description}</span><b class="${gap < 0 ? "work-risk" : v.total > plan ? "work-caution" : ""}">${message}</b></div>
    <svg width="100%" height="24" aria-hidden="true" focusable="false">
     <defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2M0 6l6-6M5 7l2-2" stroke="currentColor" stroke-width="1.75"/></pattern></defs>
     <rect x="0" y="6" width="100%" height="12" rx="3" fill="var(--muted)"/>
     <rect x="0" y="6" width="${width(Math.min(v.total, allowance))}" height="12" rx="3" fill="var(--accent)"/>
     <rect x="${width(plan)}" y="6" width="${width(reserve)}" height="12" fill="url(#${id})"/>
     ${gap < 0 ? `<rect x="${width(allowance)}" width="${width(-gap)}" y="6" height="12" fill="var(--danger-bg)"/><rect x="${width(allowance)}" width="${width(-gap)}" y="6" height="12" fill="url(#${id})" class="work-risk"/>` : ""}
     <line x1="${width(v.total)}" x2="${width(v.total)}" y1="2" y2="22" stroke="var(--ink)" stroke-width="2"/>
    </svg>
  </div>`;
}
function metrics(x, v) {
  const s = x.workSummary;
  const cell = (title, r) =>
    `<div><small>${title}</small><strong class="${r && !r.meets ? "work-risk" : ""}">${amount(r?.hourly)}</strong></div>`;
  return `<div class="work-stats"><div><small>${x.workTimer ? tr("累计含计时") : tr("已记工时")}</small><strong class="${s.planned && v.total > s.plannedSeconds ? "work-risk" : ""}">${time(v.total)}</strong></div>
 ${cell(tr("当前预估净时薪"), v.rate)}${cell(tr("再用 1 小时"), v.longer)}</div>${workGauge(x, v)}
 ${v.warning ? `<p class="${s.planned && (s.clockSkew || (v.longer && !v.longer.meets) || (v.rate && !v.rate.meets)) ? "work-hint" : "work-muted"}">${v.warning}</p>` : ""}`;
}
function parts(x, k, v) {
  const s = x.workSummary,
    spent = s.actual[k] + (x.workTimer?.workKind === k ? v.t : 0);
  const plan = s.planned?.[k],
    over = plan != null && spent > plan;
  return `<div class="work-line${over ? " work-over" : ""}"><b>${kinds[k]}</b>
 <span>${time(spent)}${plan != null ? " / " + time(plan) : ""}</span></div>
 ${plan != null ? `<progress aria-label="${tr("{0}已用 {1}，成交版预计 {2}", kinds[k], time(spent), time(plan))}" value="${plan ? Math.min(plan, spent) : Number(!!spent)}" max="${plan || 1}"></progress>` : ""}`;
}
function timer(x, v) {
  const t = x.workTimer;
  if (!t)
    return `<div class="work-timer">${select("clockKind", tr("工作类型"), kinds, "production")}${button("start", tr("开始计时"), 'class="work-primary"')}</div>`;
  return `<div class="work-on"><div>${icon("clock")} ${kinds[t.workKind]} · ${t.started ? tr("计时中") : tr("已暂停")} <strong role="timer" id="work-clock">${clock(v.t)}</strong></div>
 <div>${t.started ? button("pause", tr("暂停计时"), 'class="work-primary"') : button("resume", tr("继续计时"), 'class="work-primary"')}${button("stop", tr("结束并记账"))}${button("cancel", tr("放弃"), 'class="link"')}</div>
 <small>${tr("按 {0} 记账，暂停期间不计时。关闭页面后仍按本机时钟计算。", esc(t.workDate))}</small></div>`;
}
function history(x) {
  const editable = x.stage === "won",
    lines = x.worklog || [];
  if (!lines.length) return "";
  return `<details class="work-records"><summary>${tr("工时明细 · {0} 笔", lines.length)}</summary><ol>${[
    ...lines,
  ]
    .reverse()
    .map((r) => {
      const descr = esc(
        r.workDate + " " + kinds[r.workKind] + " " + time(r.seconds),
      );
      return `<li><div><b>${kinds[r.workKind]} · ${time(r.seconds)}</b><small>${esc(r.workDate)} · ${esc(r.via)}</small>${r.note ? `<p>${esc(r.note)}</p>` : ""}</div>
 ${editable ? `<div>${button("edit", tr("编辑"), `class="link" data-line="${r.workId}" aria-label="${tr("编辑 {0}", descr)}"`)}${button("undo", tr("撤销"), `class="link" data-line="${r.workId}" aria-label="${tr("撤销 {0}", descr)}"`)}</div>` : ""}</li>`;
    })
    .join("")}</ol></details>`;
}
function clockUpdate(x) {
  clearInterval(ticker);
  if (!x.workTimer?.started || x.workSummary.clockSkew) return;
  ticker = setInterval(() => {
    const box = find(".work-panel");
    if (!box || box.dataset.project !== x.id || +box.dataset.version !== x.v) {
      clearInterval(ticker);
      return;
    }
    if (document.hidden) return;
    const v = valueOfTime(x);
    find("#work-clock", box).textContent = clock(v.t);
    find(".work-readout", box).innerHTML = metrics(x, v);
    const part = find("[data-part=" + x.workTimer.workKind + "]", box);
    if (part) part.innerHTML = parts(x, x.workTimer.workKind, v);
  }, 1000);
}
export function workPanel(x, { summary = false } = {}) {
  clearInterval(ticker);
  if (!x.workSummary) return "";
  if (x.stage === "settled")
    return x.worklog?.length
      ? `<section class="work-panel"><h3>${tr("工时账本 · 已结算")}</h3><p class="work-muted">${tr("已记录 {0}，仅供核对。复盘以结算工时为准。", time(x.workSummary.seconds))}</p>${history(x)}</section>`
      : "";
  if (x.stage !== "won") return "";
  const s = x.workSummary,
    v = valueOfTime(x);
  clockUpdate(x);
  return `<section class="work-panel" data-project="${esc(x.id)}" data-version="${x.v}" aria-label="${tr("工时账本")}">
 <div class="work-title"><h3>${summary ? tr("交付进度") : tr("工时账本")}</h3><span>${tr("约定 {0} · 待回款", money(x.sale.amount))}</span></div>
 <div class="work-readout">${metrics(x, v)}</div>
 ${timer(x, v)}
 <div class="work-actions">${btn("client-amend", tr("核算增项"), "secondary", "plus")}${x.workTimer ? `<small>${tr("结束计时后可登记回款")}</small>` : btn("work-settle", tr("已完成交付，登记回款"), "secondary")}
 ${summary ? btn("tab", tr("工时明细"), "link", "", 3) : ""}</div>
 ${s.planned ? `<p class="work-muted">${tr("目标 {0} · 预计总工时 {1} · 按约定 {2} 扣费 {3}% 和成本 {4} 估算，尚未结算。", amount(s.target), time(s.plannedSeconds), money(x.sale.amount), s.fee, money(s.cost))}</p>` : ""}
 ${x.extras?.length ? `<p class="work-muted">${tr("已确认增项 {0}，成本 {1}。{2}", time(s.extraSeconds), money(s.extraCost), s.planned ? tr("已计入总预计，分项仍按原报价对照。") : tr("未推算原报价成本。"))}</p>` : ""}
 ${
   summary
     ? ""
     : `<div class="work-title"><b>${tr("快速记录")}</b><small>${tr("{0} · 北京时间", s.planned ? tr("累计 / 成交版预计") : tr("累计工时"))}</small>${button("custom", tr("补记工时"), 'class="link"')}</div>
 ${names.map((k) => `<div class="work-part"><div data-part="${k}">${parts(x, k, v)}</div><div class="work-quick">${[15, 30, 60].map((m) => button("add", "+" + m + tr("分"), `data-minutes="${m}" data-kind="${k}" aria-label="${tr("{0}增加 {1} 分钟", kinds[k], m)}"`)).join("")}</div></div>`).join("")}
 ${history(x)}`
 }</section>`;
}
export function settlementHelp(x) {
  const s = x.workSummary;
  if (x.stage !== "won" || !s) return "";
  if (x.workTimer)
    return `<div class="work-helper"><p>${tr("计时尚未入账，请先结束或放弃后再确认结算。")}</p>${button("locate", tr("回到计时"))}</div>`;
  return `<div class="work-helper"><b>${tr("带入结算草稿")}</b>
 <div>${button("amount", tr("成交金额 ") + money(x.sale.amount))}${s.planned ? button("cost", tr("扣费 {0}% 和成本 {1}", s.fee, money(s.cost))) : ""}${x.worklog?.length ? button("actual", tr("账本工时 ") + time(s.seconds)) : ""}</div>
 <small>${tr("请逐项核对实际到账、成本和工时。只有登记实际进展后才计入收益。")}</small></div>`;
}
const editData = (box) => ({
  workKind: find("select", box).value,
  workDate: find("[name=workDate]", box).value,
  seconds:
    Number(find("[name=workMinutes]", box).value) * 60 +
    Number(find("[name=workSeconds]", box).value),
  note: find("[name=workMemo]", box).value,
});
let initialEdit = "";
function editState(box) {
  return JSON.stringify(
    [...box.querySelectorAll("input,select")].map((e) => [
      e.value,
      e.validity.badInput,
    ]),
  );
}
export function workEditing() {
  const box = find("#work-edit");
  return !!box && editState(box) !== initialEdit;
}
function editor(show, x, line) {
  const today = x.workSummary.asOf.slice(0, 10),
    edit = !!line;
  const content = `<div id="work-edit" data-project="${x.id}" data-version="${x.v}" data-line="${line?.workId || ""}">
 ${select("workKind", tr("工作类型"), kinds, line?.workKind || "production")}
 ${field("workDate", tr("工作日期（北京时间）"), line?.workDate || today, `type="date" required max="${today}"`)}
 <div>${field("workMinutes", tr("分钟"), edit ? Math.floor(line.seconds / 60) : "", 'required type="number" inputmode="numeric" min="0" max="600000" step="1"')}${field("workSeconds", tr("秒"), edit ? line.seconds % 60 : 0, 'required type="number" inputmode="numeric" min="0" max="59" step="1"')}</div>
 ${field("workMemo", tr("脱敏备注（可选）"), line?.note || "", 'maxlength="120"')}
 ${button("save", edit ? tr("保存修改") : tr("记入账本"), 'class="primary"')}</div>`;
  if (!show(edit ? tr("编辑工时") : tr("补记工时"), content)) return;
  const box = find("#work-edit");
  initialEdit = editState(box);
  find("[name=workMinutes]", box).focus();
}
function useDraft(x, key, form, toast) {
  const s = x.workSummary;
  if (x.workTimer || x.stage !== "won" || !s || !form) return;
  let proposed = {},
    info = "";
  if (key === "amount") {
    proposed = { amount: x.sale.amount };
    info =
      tr("按约定带入 ") + money(x.sale.amount) + tr("，请核对扣费前实收。");
  } else if (key === "cost" && s.planned) {
    proposed = { fee: s.fee, cost: s.cost };
    info = tr(
      "按成交版与已确认增项带入扣费 {0}%，成本 {1}。请核对实际费用。",
      s.fee,
      money(s.cost),
    );
  } else if (key === "actual" && x.worklog?.length) {
    proposed = { ...s.settlement };
    if (!proposed.production) delete proposed.production;
    info =
      tr("按账本分项汇总后取到 0.01 小时。") +
      names
        .map(
          (k) =>
            kinds[k] +
            " " +
            time(s.actual[k]) +
            " → " +
            (k in proposed ? proposed[k] + tr(" 小时") : tr("需手填")),
        )
        .join(tr("，")) +
      tr("。请核对未记录项和舍入差异。");
  } else return;
  const changed = Object.entries(proposed).some(
    ([n, v]) => form.elements[n].value !== "" && +form.elements[n].value !== v,
  );
  if (
    !confirm(
      info +
        "\n" +
        (changed ? tr("将覆盖草稿中的对应值。") : "") +
        tr("确认带入草稿？"),
    )
  )
    return;
  for (const [k, v] of Object.entries(proposed))
    form.elements[k].value = String(v);
  const el = form.elements[Object.keys(proposed)[0]];
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
  toast(tr("已带入草稿，尚未结算。"));
}
// A timer start removes the settlement controls. Do not let a keystroke
// between POST and readback create a draft that the next render cannot show.
export function freezeInputs() {
  const boxes = [
    ...document.querySelectorAll(
      "#work-edit,#stage,#memo,#client-editor,#outgoing",
    ),
  ].filter((el) => !el.inert);
  for (const node of boxes) node.inert = true;
  return () => {
    const notice = find("#notice");
    const waiting = () =>
      notice?.querySelector("[data-act=retry-read],[data-act=release-write]");
    const resume = () => {
      for (const node of boxes) node.inert = false;
    };
    if (!waiting()) return resume();
    const watch = new MutationObserver(() => {
      if (waiting()) return;
      watch.disconnect();
      resume();
    });
    watch.observe(notice, { childList: true, subtree: true });
  };
}
export function bindWork({ getItem, write, toast, show }) {
  document.addEventListener("keydown", (e) => {
    if (
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.repeat ||
      e.key !== "Enter" ||
      !e.target.matches("#work-edit input")
    )
      return;
    e.preventDefault();
    find("#work-edit [data-work=save]").click();
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-work]");
    if (!b || b.disabled || b.getAttribute("aria-busy") === "true") return;
    if (find("#notice [data-act=retry-read],#notice [data-act=release-write]"))
      return toast(tr("请先核对上一次提交记录。"), true);
    const x = getItem();
    if (!x || x.stage !== "won" || !x.workSummary) return;
    const key = b.dataset.work;
    const line = (x.worklog || []).find(
      (r) => r.workId === Number(b.dataset.line),
    );
    if (key === "locate") return find(".work-on [data-work=stop]")?.focus();
    if (["amount", "cost", "actual"].includes(key))
      return useDraft(x, key, b.form, toast);
    if (key === "custom" || key === "edit") {
      if (find('main form[data-dirty="yes"]'))
        return toast(tr("请先保存当前表单，再编辑工时。"), true);
      return editor(show, x, line);
    }
    let payload = { id: x.id, v: x.v, op: "work", action: key },
      focus = `[data-work="${key}"]`;
    const detailsOpen = find(".work-records")?.open;
    let brief = false;
    if (key === "save") {
      const box = find("#work-edit");
      if (x.id !== box.dataset.project || +box.dataset.version !== x.v)
        return toast(tr("该项目已更新，请重新核对工时。"), true);
      for (const el of box.querySelectorAll("input,select"))
        if (!el.reportValidity()) return;
      const data = editData(box);
      if (!data.seconds || data.seconds > 36000000) {
        find("[name=workMinutes]", box).focus();
        return toast(tr("工时应在 1 秒到 10000 小时之间。"), true);
      }
      payload = {
        ...payload,
        ...data,
        action: box.dataset.line ? "edit" : "add",
        workId: Number(box.dataset.line),
      };
      focus = '[data-work="custom"]';
    } else if (key === "undo") {
      if (
        !line ||
        !confirm(
          tr("撤销 ") +
            line.workDate +
            " " +
            kinds[line.workKind] +
            " " +
            time(line.seconds) +
            tr("？历史版本仍保留。"),
        )
      )
        return;
      payload.workId = line.workId;
      focus = ".work-records summary";
    } else if (key === "add") {
      payload.workKind = b.dataset.kind;
      payload.seconds = +b.dataset.minutes * 60;
      focus += `[data-kind="${b.dataset.kind}"][data-minutes="${b.dataset.minutes}"]`;
    } else if (key === "start") {
      payload.workKind = find(".work-timer select").value;
      focus = "[data-work=pause]";
    } else if (key === "stop") {
      brief = elapsed(x) < 60;
      focus = "[data-work=start]";
    } else if (key === "cancel") {
      if (!confirm(tr("放弃本次尚未入账的计时？已记工时不受影响。"))) return;
      focus = "[data-work=start]";
    } else if (key === "pause" || key === "resume")
      focus = key === "pause" ? "[data-work=resume]" : "[data-work=pause]";
    else return;
    b.setAttribute("aria-busy", "true");
    const thaw = freezeInputs();
    try {
      await write(payload);
      const fresh = getItem();
      if (fresh?.id !== x.id || fresh.v === x.v) return;
      const details = find(".work-records");
      if (details && (detailsOpen || key === "save" || key === "undo"))
        details.open = true;
      if (key === "save" && details) focus = ".work-records summary";
      const target = find(focus) || find("[data-work=custom]");
      target?.focus();
      if (brief) {
        const added = fresh.worklog?.find((v) => v.workId === x.v + 1);
        if (!added) toast(tr("不足 1 秒，本次未记入账本。"));
        else if (added.seconds < 60)
          toast(
            tr("不足 1 分钟，已按实际 ") + added.seconds + tr(" 秒记入账本。"),
          );
      }
    } finally {
      thaw();
      b.removeAttribute("aria-busy");
    }
  });
}
