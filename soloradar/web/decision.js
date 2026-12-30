import { tr, english } from "./language.js";
// An inquiry is a private scratchpad, and a quick estimate is a projection.
// Neither is a quote, a contact event or an input to the assistant.
import { ui, $, item, toast } from "./session.js";
import { esc, btn, note, icon, money, hoursText } from "./controls.js";
import { api } from "./transport.js";
import { runway, resultLine } from "./quote.js";
import { hasReplyDraft } from "./reply.js";

const messages = new Map(),
  experiments = new Map();
const stamp = (x) => JSON.stringify([x.v, x.analysis.plan, x.analysis.budget]);
export function askText(x) {
  return messages.get(x.id)?.value ?? x.analysis.draft;
}
export function hasMessageEdits() {
  return messages.size > 0;
}

function parkedLetter(x) {
  const draft = messages.get(x.id);
  if (!draft) return "";
  return `<details class="parked"><summary>${tr("查看暂存问询 · 尚未发送")}</summary>
  <p>${tr("当前进展已变化，请重新核实草稿内容。")}</p><p class="draft">${esc(draft.value)}</p>
  ${btn("decision-discard", tr("清除本页草稿"), "link")}</details>`;
}
function letter(x, task, primary) {
  const a = x.analysis,
    saved = messages.get(x.id),
    value = askText(x);
  const changedLanguage = saved && saved.english !== english;
  const edited =
    saved &&
    (saved.v !== x.v || (!changedLanguage && saved.original !== a.draft));
  const description = edited
    ? tr("需求已变化，请核对暂存问询")
    : changedLanguage
      ? tr("暂存问询保留原语言，请核对后复制。")
      : tr("问询草稿，仅复制文字");
  const actions = `<div class="ask-actions">
    <span class="meta ${edited || changedLanguage ? "outdated" : ""}">${description}</span>
    ${btn("reply", tr("已有回复"), "", "", "reply")}
    <span class="carry"><button type="button" class="${primary ? "primary" : ""}" data-act="copy" ${value.trim() ? "" : "disabled"}>${tr("{0}复制问询", icon("copy"))}</button></span>
    </div>`;
  return `<section class="letter ${primary ? "" : "subtask"}">
   <div class="letter-top"><h3>${icon("ask")}${esc(primary ? task.title : tr("问询草稿"))}</h3>
   ${ui.data.ai.features.includes("questions") && ui.data.ai.ready ? btn("sr-advice", tr("润色"), "link", "spark", "questions") : ""}
   ${btn("decision-edit", tr("编辑"), "link", "edit")}</div>
   <p class="draft">${esc(value)}</p>
   <div class="draft-edit" hidden><label>${tr("问询草稿")}<textarea rows="3" id="local-inquiry" autocomplete="off" maxlength="1600">${esc(value)}</textarea></label>
   <div class="bar"><small>${tr("仅暂存在当前页面，刷新会丢弃。")}</small>${btn("decision-reset", tr("恢复建议"), "link")}</div></div>
   ${actions}
   </section>`;
}
export function taskArea(x, task) {
  const a = x.analysis,
    reply = hasReplyDraft(x.id);
  if (task.type === "work") return parkedLetter(x);
  if (task.type === "copy") return letter(x, task, true);
  const canAsk =
    !a.skip && !a.stale && ["open", "contacted", "replied"].includes(x.stage);
  const reprice = task.type === "adjust" && !a.ready;
  const alternate =
    task.type === "client-create"
      ? btn("next", tr("我已发送"), "", "", "quoted")
      : canAsk && !reply && !reprice && task.type !== "reply"
        ? btn("reply", tr("已有回复"), "", "", "reply")
        : "";
  const action =
    task.type === "reply" || task.type === "self"
      ? btn(
          "reply",
          task.label,
          "primary",
          "ask",
          task.type === "self" ? "self" : "new",
        )
      : btn(
          task.type === "client-create" ? "client-create" : "next",
          task.label,
          "primary",
          task.type === "client-create" ? "document" : "arrowRight",
        );
  const reason =
    task.type === "client-create"
      ? tr("拟报价 ") + money(a.plan.price) + tr("，预览不会记录为已发送。")
      : reprice
        ? a.budget.kind !== "定额" && a.calc.ceiling && !a.calc.ceiling.robust
          ? tr("先和买方确认哪些交付可以留到下一期。")
          : tr("拟价与投入不匹配，请核对范围和费用。")
        : task.type === "reply"
          ? tr("选择本次回复涉及的字段，确认后再保存。")
          : "";
  return `<section data-task="${task.type}" class="task-banner ${task.type === "adjust" || a.skip ? "risk-banner" : ""}">
    <div><h3>${esc(task.title)}</h3>${reason ? `<p>${esc(reason)}</p>` : ""}</div>
    <div class="row">${alternate}<span class="carry">${action}</span></div>
  </section>${reprice && a.draft ? letter(x, task, false) : parkedLetter(x)}`;
}

function simulation(x) {
  const r = experiments.get(x.id);
  return r?.key === stamp(x) ? r : null;
}
function feedback(a) {
  const c = a.calc;
  if (!a.budget.low && !a.budget.high) return "";
  if (c.conservative && !c.conservative.robust && c.ceiling?.robust)
    return tr("下界不足，上界仍能覆盖预留。先确认可接受的整单金额。");
  if (c.ceiling && !c.ceiling.robust)
    return a.budget.kind === "定额"
      ? tr("按整单预算无法覆盖预留，请调整工时或范围。")
      : tr("即使按上限，也需调整工时或交付范围。");
  if (a.budget.kind === "上限")
    return tr("按上限试算，仍需确认实际可用的整单金额。");
  return "";
}
function mainNumbers(a, basis) {
  const hint = feedback(a);
  return (
    runway(a, basis, true) +
    (hint ? `<div class="capacity-note">${esc(hint)}</div>` : "")
  );
}
export function decisionMeter(x) {
  const r = simulation(x),
    a = r?.a || x.analysis,
    p = a.plan;
  const basis = r?.basis || "budget";
  return `<section id="quick-trial" data-result="valid" data-basis="${basis}" aria-label="${tr("工时与报价")}">
   <div id="quick-values">${mainNumbers(a, basis)}</div>
   <div class="quick-row">
   <label for="quick-hours">${tr("制作时间")}</label><div class="inline-hours">
   <button type="button" data-act="decision-step" data-val="-0.5" aria-label="${tr("制作时间减少30分钟")}">−</button>
   <input id="quick-hours" aria-label="${tr("制作时间（小时）")}" aria-describedby="quick-state" inputmode="decimal" type="number" min="0.01" max="10000" step=".01" required value="${p.production}"><span>${tr("小时")}</span>
   <button type="button" data-act="decision-step" data-val="0.5" aria-label="${tr("制作时间增加30分钟")}">＋</button></div>
   ${btn("decision-restore", tr("还原"), "link")}
   ${btn("decision-plan", tr("详细试算"), "link", "sliders")}
   </div>
   <div role="status" aria-atomic="true" id="quick-state">${r && r.a.plan.production !== x.analysis.plan.production ? tr("本页试算，未更改已保存的方案。") : ""}</div>
   <details class="price-notes"><summary>${tr("试算依据与费用")}</summary>
    <p>${tr("返工 {0}、沟通及验收 {1}、获客 {2}。扣费 {3}%，直接成本 {4}。含预留底线按目标时薪倒推。", hoursText(p.rework), hoursText(p.meeting), hoursText(p.acquisition), p.fee, money(p.cost))}</p>
    <p>${tr("预算依据　{0}　{1}", esc(a.budget.proof || tr("未给出明确预算")), btn("evidence", tr("核对预算"), "link", "", "kind"))}</p>
    ${p.n ? note(tr("按 ") + p.n + tr(" 单历史制作工时校准，系数 × ") + p.factor.toFixed(2) + tr("。")) : ""}
    ${a.budget.kind === "区间" ? btn("decision-basis", basis === "cap" ? tr("按下界试算") : tr("按上界试算"), "", "", basis === "cap" ? "budget" : "cap") : ""}
   </details></section>`;
}
// Only a saved, qualified plan can open a customer quote from the summary.
function showProjection(x, state, changed) {
  const banner = $('[data-task="client-create"]');
  const projected = state !== "valid" || changed;
  const badge = $(".project-context .tag.good");
  if (badge) badge.hidden = projected;
  const card = $(".entry[aria-current=true] .changed-price");
  if (card) card.hidden = !projected;
  if (!banner) return;
  const primary = $("button.primary", banner);
  primary.dataset.act = projected ? "decision-plan" : "client-create";
  primary.disabled = state !== "valid";
  primary.innerHTML = projected
    ? icon("sliders") + tr("核对试算")
    : icon("document") + tr("预览客户报价单");
  $("h3", banner).textContent = projected
    ? tr("当前工时仅供试算")
    : tr("报价条件已齐备");
  $("p", banner).textContent = projected
    ? tr("已保存拟价 ") +
      money(x.analysis.plan.price) +
      tr("。先核对新工时，或还原后预览原报价。")
    : tr("拟报价 ") +
      money(x.analysis.plan.price) +
      tr("，预览不会记录为已发送。");
  $("[data-act=next]", banner).hidden = projected;
}
let timer,
  request = 0,
  observer;
function watchAction() {
  observer?.disconnect();
  const slot = $("#detail .carry:has(button.primary)");
  if (!slot) return;
  observer = new IntersectionObserver(([entry]) => {
    if (!slot.isConnected) return;
    slot.classList.toggle("dock", entry.boundingClientRect.bottom < 0);
  });
  observer.observe(slot);
}

function refresh(x, basis) {
  const root = $("#quick-trial"),
    input = $("#quick-hours"),
    status = $("#quick-state"),
    values = $("#quick-values");
  if (!root || item() !== x) return;
  const seq = ++request;
  clearTimeout(timer);
  root.dataset.basis = basis;
  experiments.delete(x.id);
  const plan = x.analysis.plan,
    production = input.valueAsNumber;
  const set = (state, t) => {
    root.dataset.result = state;
    showProjection(x, state, production !== plan.production);
    input.setAttribute("aria-invalid", String(state === "invalid"));
    status.textContent = t;
    $("#quick-values").setAttribute("aria-busy", String(state === "waiting"));
    root.querySelector('[data-act="decision-plan"]').disabled =
      state !== "valid";
  };
  if (!input.validity.valid)
    return set(
      "invalid",
      tr("上次有效结果 · 请输入 0.01 至 10000 小时，最多两位小数。"),
    );
  function showResult(a) {
    if (seq !== request || !root.isConnected || x !== item()) return;
    if (production === plan.production && basis === "budget")
      experiments.delete(x.id);
    else experiments.set(x.id, { key: stamp(x), a, basis });
    values.innerHTML = mainNumbers(a, basis);
    $(".ruler", values)?.classList.add("measured");
    const toggle = $('[data-act="decision-basis"]', root);
    if (toggle) {
      toggle.dataset.val = basis === "cap" ? "budget" : "cap";
      toggle.textContent =
        basis === "cap" ? tr("按下界试算") : tr("按上界试算");
    }
    set(
      "valid",
      production === plan.production ? "" : tr("本页试算，未改动原方案。"),
    );
    status.insertAdjacentHTML(
      "beforeend",
      `<span class="sr-only">${esc(resultLine(a, basis))}</span>`,
    );
  }
  if (production === plan.production) return showResult(x.analysis);
  set("waiting", tr("重算中 · 显示上次有效结果"));
  timer = setTimeout(async () => {
    try {
      const a = await api("preview", {
        id: x.id,
        v: x.v,
        plan: { ...plan, production },
      });
      showResult(a);
    } catch (e) {
      if (seq === request && root.isConnected && item() === x)
        set("invalid", tr("上次有效结果 · ") + e.message);
    }
  }, 120);
}

export function bindDecision(x) {
  const current = $("#quick-trial");
  if (current)
    showProjection(
      x,
      "valid",
      $("#quick-hours").valueAsNumber !== x.analysis.plan.production,
    );
  watchAction();
  $("#quick-hours")?.addEventListener("input", () =>
    refresh(x, $("#quick-trial").dataset.basis),
  );
  const editor = $("#local-inquiry");
  if (!editor) return;
  editor.addEventListener("input", () => {
    const value = editor.value;
    if (value === x.analysis.draft) messages.delete(x.id);
    else
      messages.set(x.id, {
        value,
        original: x.analysis.draft,
        v: x.v,
        english,
      });
    $(".letter .draft").textContent = value;
    $(".letter [data-act=copy]").disabled = !value.trim();
  });
}
export function applyEstimate(x) {
  const r = simulation(x),
    f = $("#plan");
  if (
    !r ||
    !f ||
    f.dataset.dirty === "yes" ||
    f.querySelector("fieldset").disabled
  )
    return;
  f.dataset.basis = r.basis;
  if (r.a.plan.production === x.analysis.plan.production && r.basis !== "cap")
    return;
  f.elements.production.value = r.a.plan.production;
  if (r.a.plan.production !== x.analysis.plan.production)
    f.elements.basis.value = "";
  f.elements.production.dispatchEvent(new Event("input", { bubbles: true }));
  if (r.a.plan.production !== x.analysis.plan.production)
    toast(tr("已带入本页工时，请重新核对测算依据。"));
}
export function manageDecision(x, b, openTab) {
  const k = b.dataset.act,
    v = b.dataset.val;
  if (k === "decision-discard") {
    if (confirm(tr("清除这份本页暂存的问询？"))) {
      messages.delete(x.id);
      b.closest("details").remove();
      $("#tab-0").focus({ preventScroll: true });
    }
    return;
  }
  if (k === "decision-edit") {
    const area = $(".draft-edit"),
      draft = $(".letter .draft");
    if (!area.hidden && !askText(x).trim())
      return toast(tr("请输入问询内容，或恢复建议。"), true);
    area.hidden = !area.hidden;
    draft.hidden = !area.hidden;
    b.innerHTML = area.hidden
      ? icon("edit") + tr("编辑")
      : icon("check") + tr("完成");
    if (!area.hidden) $("#local-inquiry").focus();
    else {
      const hint = $(".letter .outdated");
      if (hint) {
        hint.textContent = tr("已核对本页草稿");
        hint.classList.remove("outdated");
      }
      if (messages.has(x.id))
        Object.assign(messages.get(x.id), {
          original: x.analysis.draft,
          english,
          v: x.v,
        });
    }
    return;
  }
  if (k === "decision-reset") {
    const editor = $("#local-inquiry");
    editor.value = x.analysis.draft;
    editor.dispatchEvent(new Event("input"));
    const hint = $(".letter .outdated");
    if (hint) {
      hint.textContent = tr("已恢复最新问询");
      hint.classList.remove("outdated");
    }
    editor.focus();
    return;
  }
  if (k === "decision-plan") {
    openTab(2);
    applyEstimate(x);
    return;
  }
  const input = $("#quick-hours");
  if (!input) return;
  if (k === "decision-basis") return refresh(x, v);
  if (k === "decision-step" && !input.validity.valid) return input.focus();
  const n =
    k === "decision-restore"
      ? x.analysis.plan.production
      : Math.round((input.valueAsNumber + Number(v)) * 100) / 100;
  if (n < 0.01 || n > 10000)
    return toast(tr("可输入 0.01 至 10000 小时。"), true);
  input.value = n;
  refresh(
    x,
    k === "decision-restore" ? "budget" : $("#quick-trial").dataset.basis,
  );
}
