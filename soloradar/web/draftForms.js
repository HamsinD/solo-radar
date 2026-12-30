import { tr } from "./language.js";
// Keep transient form values, versions and estimate requests together.
import { ui, $$, main, drafts, $, item, toast } from "./session.js";
import { updateSkillCount } from "./pages.js";
import { modifier } from "./finder.js";
import { budgetFields, stageFields } from "./evidence.js";
import { renderQuote } from "./quote.js";
import { api } from "./transport.js";
import { bindReply, mergeEvidence } from "./reply.js";
function bindDrafts() {
  for (const f of $$("form", main)) {
    const key = f.id;
    if (key === "stage") {
      const op = f.elements.op;
      if ([...op.options].some((o) => o.value === ui.activeStage))
        op.value = ui.activeStage;
      stageInputs(f);
    } else if (key === "extra") {
      const source = f.elements.source;
      if ([...source.options].some((o) => o.value === ui.extraSource))
        source.value = ui.extraSource;
      extraInputs(f);
    } else if (key === "profile") {
      drafts.attach(f, "profile:skills", ui.data.profile.v);
      for (const box of $$(".skill [name=enabled]", f))
        $(".skillinfo", box.closest(".skill")).hidden = !box.checked;
      updateSkillCount();
    } else if (["facts", "plan", "memo"].includes(key)) {
      if (key === "facts") bindReply(f);
      drafts.attach(f, ui.current + ":" + key, item().v);
    }
  }
  for (const s of $$(
    "#plan button[type=submit],#memo button[type=submit],#facts button[type=submit],#profile button[type=submit]",
  ))
    if (!$("kbd", s))
      s.insertAdjacentHTML(
        "beforeend",
        `<kbd aria-hidden="true">${modifier}↵</kbd>`,
      );
  budgetFields();
  if ($("#plan")) {
    renderQuote($("#plan"), item().analysis);
    if ($("#plan").dataset.dirty === "yes") queueEstimate($("#plan"));
  }
}
function stageInputs(f) {
  const op = f.elements.op.value;
  ui.activeStage = op;
  $("#stage-fields", f).innerHTML = stageFields(item(), op);
  drafts.attach(f, ui.current + ":stage:" + op, item().v);
  if (op === "won") {
    f.dataset.quote = f.elements.quote.value;
    f.dataset.amount = String(
      item().quotes[+f.dataset.quote - 1]?.plan.price ?? "",
    );
  }
}
function extraInputs(f) {
  const ch = f.elements.source.value;
  ui.extraSource = ch;
  f.elements.hours.value = ui.data.stats.channels.find(
    (c) => c.name === ch,
  ).extra;
  drafts.attach(f, "extra:" + ch, ui.data.extras);
}
function invalidatePlan() {
  clearTimeout(ui.planTimer);
  ui.planSeq++;
}
function setStatus(text, state) {
  const f = $("#plan");
  if (!f) return;
  f.dataset.result = state;
  const changed = $(".entry[aria-current=true] .changed-price");
  if (changed)
    for (const el of $$(".entry[aria-current=true] .changed-price"))
      el.hidden = f.dataset.dirty !== "yes";
  const box = $("#estimate", f);
  const status = $("#estimate-status", f);
  status.setAttribute("aria-live", state === "waiting" ? "off" : "polite");
  if (status.textContent !== text) status.textContent = text;
  box.toggleAttribute("inert", state !== "valid");
  box.setAttribute("aria-busy", String(state === "waiting"));
  $("#estimate-summary", f).setAttribute(
    "aria-hidden",
    String(state !== "valid"),
  );
  for (const b of $$(
    "[data-act=suggest],[data-act=result],button[type=submit]",
    f,
  ))
    b.disabled = state !== "valid";
}
function queueEstimate(f) {
  invalidatePlan();
  const seq = ui.planSeq,
    id = ui.current;
  const plan = read(f),
    signature = JSON.stringify(plan);
  if (!f.checkValidity()) {
    setStatus(tr("请补齐或修正输入，上次结果已失效"), "invalid");
    return;
  }
  setStatus(tr("正在重新计算，上次结果已失效"), "waiting");
  ui.planTimer = setTimeout(
    async () => {
      if (!f.isConnected || seq !== ui.planSeq) return;
      try {
        const a = await api("preview", { id, v: item().v, plan });
        if (
          !f.isConnected ||
          seq !== ui.planSeq ||
          id !== ui.current ||
          JSON.stringify(read(f)) !== signature
        )
          return;
        setStatus(renderQuote(f, a), "valid");
      } catch (e) {
        if (f.isConnected && seq === ui.planSeq)
          setStatus(e.message + tr("，上次结果已失效。"), "invalid");
      }
    },
    f.querySelector("[data-hours-slider]:focus") ? 32 : 150,
  );
}
async function applyScenario(k, v, x) {
  const f = $("#plan");
  if (f.dataset.result !== "valid" || !f.reportValidity()) return;
  const signature = JSON.stringify(read(f)),
    seq = ui.planSeq;
  const a = await api("preview", { id: x.id, v: x.v, plan: read(f) });
  if (
    !f.isConnected ||
    seq !== ui.planSeq ||
    signature !== JSON.stringify(read(f))
  )
    return;
  if (k === "adopt-price") {
    const choice = a.calc.comparison.find((row) => row.key === v);
    if (!choice || choice.over || choice.price <= 0 || choice.price > 10000000)
      return;
    f.elements.price.value = choice.price;
    f.dataset.basis = "quote";
    f.elements.price.dispatchEvent(new Event("input", { bubbles: true }));
    toast(tr("已代入个人拟价，尚未保存或发出。"));
  } else if (k === "scenario") {
    const s = a.calc.scenarios.find((row) => row.key === v);
    if (!s) return;
    if (
      f.elements.basis.value.trim() &&
      !confirm(tr("代入新工时后，原方案依据将清空并需要重新核对。继续吗？"))
    )
      return;
    f.elements.rework.value = s.rework;
    f.elements.production.value = s.production;
    f.elements.basis.value = "";
    f.elements.production.dispatchEvent(new Event("input", { bubbles: true }));
    toast(tr("已代入工时，报价保持不变。请重新核对方案依据。"));
  } else {
    if (a.calc.reference <= 0 || a.calc.reference > 10000000)
      return toast(tr("金额超出可模拟范围，请先核实。"), true);
    f.elements.price.value = a.calc.reference;
    f.elements.price.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
function read(form) {
  const x = Object.fromEntries(new FormData(form));
  for (let el of $$("input[type=number],select[name=quote]", form))
    if (!el.disabled) x[el.name] = el.value === "" ? null : Number(el.value);
  return x;
}
function changePayload(f, raw) {
  let payload = { op: f.id };
  if (f.id === "facts") {
    const {
      low,
      high,
      proof,
      kind,
      strict,
      confirmActive,
      confirmReason,
      ...facts
    } = raw;
    payload.confirmActive = !!confirmActive;
    payload.confirmReason = confirmReason;
    const verdicts = {};
    for (const key of Object.keys(ui.data.reviews)) {
      verdicts[key] = facts["review_" + key];
      delete facts["review_" + key];
    }
    payload.facts = {
      ...facts,
      verdicts,
      budget:
        kind === "沿用原文"
          ? null
          : {
              kind,
              low,
              high,
              proof,
              ...(strict && kind === "上限" ? { strict: true } : {}),
            },
    };
    return mergeEvidence(f, payload);
  } else if (f.id === "plan") payload.plan = raw;
  else payload = { ...payload, ...raw };

  return payload;
}
function profileData(f) {
  const raw = read(f),
    skills = {};
  for (const section of $$(".skill", f)) {
    const val = (n) => $("[name=" + n + "]", section).value;
    if ($("[name=enabled]", section).checked)
      skills[section.dataset.sid] = {
        status: val("status"),
        tools: val("tools"),
        sample: val("sample"),
      };
  }
  const { target, fee, reserve, acquisition, meeting } = raw;
  return {
    target,
    fee,
    reserve,
    acquisition,
    meeting,
    skills,
    auto: f.elements.auto.checked,
    v: ui.data.profile.v,
  };
}
export {
  read,
  bindDrafts,
  invalidatePlan,
  queueEstimate,
  profileData,
  changePayload,
  setStatus,
  applyScenario,
  stageInputs,
  extraInputs,
};
