import { tr, english } from "./language.js";
import {
  btn,
  esc,
  field,
  select,
  num,
  list,
  money,
  hoursText,
  note,
  submit,
  metrics,
} from "./controls.js";

const action = (key, title, cls = "", value = "") =>
  btn("client-" + key, title, cls, "", value);
const $ = (s, root = document) => root.querySelector(s);
const signed = (v) =>
  v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + money(Math.abs(v));
function download(body, mime, file) {
  const url = URL.createObjectURL(
    new Blob([body], { type: mime + ";charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export function clientTools(x) {
  if (x.stage === "lost") return "";
  const events = x.extras || [];
  const versions = x.quotes
    .map((q, i) =>
      action(
        "create",
        tr("第 {0} 版 · {1}", i + 1, money(q.plan.price)),
        "link",
        i + 1,
      ),
    )
    .join("");
  if (!versions && !events.length) return "";
  return `<div class="document-tools">
 ${versions ? `<details><summary>${tr("生成已发报价的客户副本")}</summary><div class="row">${versions}</div></details>` : ""}
 ${events.length ? `<p>${tr("初始约定 {0}　新增 {1} 项 · 当前 {2}", money(x.sale.originalAmount), events.length, money(x.sale.amount))}</p>${events.map((e, i) => `<details><summary>${tr("增项 {0} · {1} · {2}{3}", i + 1, money(e.amount), hoursText(e.hours), e.reserve ? tr(" · 另预留 ") + hoursText(e.reserve) : "")}</summary><p>${esc(e.scope)}</p><p>${tr("确认依据　{0} · {1}", esc(e.reason), esc(e.at.slice(0, 10)))}</p></details>`).join("")}${note(tr("含增项的项目按变更后总价和工时比较，不混入原模板的制作工时校准。"))}` : ""}</div>`;
}

const fact = (s, name, value, max) =>
  field(name, s, value, `maxlength="${max}" required`);
function option(i, scope = "", price = "") {
  return `<div class="offer-option"><div class="bar"><strong>${tr("方案 {0}", "ABC"[i])}</strong>${i ? action("remove", tr("移除"), "link") : ""}</div><div class="option-line">${fact(tr("交付范围"), "delivery", scope, 180)}${num("price", tr("总价（元）"), price, true, 0.01)}</div></div>`;
}
const fields = (
  data = {},
  change = false,
) => `<div class="fields">${fact(tr("交付周期"), "term", "", 60)}
${select("tax", tr("总价税费口径"), list(["税费另议", "含税", "未含税"]), "税费另议")}
${fact(tr("修改约定"), "revisions", "", 60)}${fact(tr("付款约定"), "payment", "", 100)}</div>
${fact(tr("验收方式"), "acceptance", change ? "" : data.accept || "", 140)}`;
function draft(x, D, change, version) {
  const q = version ? x.quotes[Number(version) - 1] : null;
  const ref = q?.facts || x.facts;
  const activePrice = $("#plan [name=price]");
  const price = q
    ? q.plan.price
    : activePrice
      ? activePrice.value
      : x.plan?.price;
  const linked = change && x.sale.quote;
  const plan = linked ? x.quotes[linked - 1].plan : null;
  const service = q?.service || x.sale?.service || x.analysis.service;
  const name =
    (service === x.analysis.service && x.analysis.name) ||
    D.services[service]?.name ||
    tr("项目交付");
  const previous = (x.extras || []).map((e) => e.scope);
  return `<form id="client-editor" data-id="${x.id}" data-v="${x.v}" data-mode="${change ? "change" : "offer"}" data-source-version="${esc(version || "")}">
 ${
   change
     ? `<section class="prior-scope"><small>${tr("现有约定 · {0}", money(x.sale.amount))}</small><p>${esc([ref.scope || tr("范围待核"), ...previous].join(" · "))}</p></section>
 ${fact(tr("本次新增范围"), "scope", "", 180)}
 <div class="fields extra-fields">${num("hours", tr("新增工时（小时）"), "", true, 0.01, 10000)}${num("reserve", tr("新增预留（小时）"), 0, true, 0, 10000)}${num("cost", tr("新增成本（元）"), 0)}
 ${plan ? "" : num("target", tr("测算目标（元/时）"), D.profile.target, true, 1, 100000) + num("fee", tr("本次扣费（%）"), "", true, 0, 99.99)}</div>
 ${note(plan ? tr("按成交版目标 ") + money(plan.target) + tr("/小时和扣费 ") + plan.fee + tr("% 计算。整单沿用原计划与预留，不含执行超时。") : tr("未关联报价，请自行核对费率。仅计算本次新增工作。"))}
 <div id="delta-estimate" role="status">${tr("填写新增工时后显示底线。")}</div>
 <div class="row extra-price">${num("amount", tr("追加金额（元）"), "", true, 0)}${action("floor", tr("代入较高底线"), "link")}</div>`
     : `<div class="client-steps"><b>${q ? tr("已发第 ") + esc(version) + tr(" 版 · 生成副本") : tr("第一步 · 核对客户稿")}</b><span>${price ? (q ? tr("原版报价 ") : tr("原拟价 ")) + money(price) : tr("金额待填")}</span>
         <p id="client-check" role="status"></p><small>${tr("预览只生成本地文档。请在实际发送后单独登记。")}</small></div>`
 }
 <h3>${tr("对外信息")}</h3>
 ${fact(tr("报价主题"), "title", name, 50)}
 ${!change ? `<div id="offer-options">${option(0, ref.scope || "", price || "")}</div>${action("append", tr("＋ 添加备选方案"), "link")}` : ""}
 ${fields(ref, change)}
 ${note(tr("仅使用上述对外字段。请移除个人信息、内部测算和私人条款。"))}
 ${submit(tr("预览客户版"))}
 </form><section id="outgoing" tabindex="-1" aria-label="${tr("客户版预览")}" hidden></section>`;
}

function documentView(d) {
  const change = d.total != null;
  return `<article id="quote-sheet">
 <div class="bar"><b>${change ? tr("增项报价单") : tr("项目报价单")}</b><time>${esc(d.date)}</time></div>
 <h2>${esc(d.title)}</h2>
 ${d.options.map((o) => `<div class="quote-row"><div><small>${o.name} · ${d.tax}</small><p>${esc(o.scope)}</p></div><strong>${clientMoney(o.price)}</strong></div>`).join("")}
 ${change ? `<div class="bar"><b>${tr("变更后总价")}</b><strong>${clientMoney(d.total)}</strong></div>` : ""}
 <dl>${terms(d)
   .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
   .join("")}</dl>
 <footer>${tr("{0}确认范围和交期后开始，新增范围另行协商。", d.options.length > 1 ? tr("以上方案任选其一。") : "")}</footer></article>`;
}
function clientMoney(value) {
  return english ? money(value).replace("¥", "CNY ") : money(value);
}
const terms = (d) => [
  [tr("交付周期"), d.term],
  [tr("验收方式"), d.acceptance],
  [tr("修改约定"), d.revisions],
  [tr("付款约定"), d.payment],
];
const lines = (d) => [
  d.title +
    " · " +
    (d.total != null ? tr("增项报价") : tr("项目报价")) +
    (english ? " (" : "（") +
    d.date +
    (english ? ")" : "）"),
  ...d.options.map(
    (o) =>
      o.name +
      " · " +
      o.scope +
      (english ? " · " : "　") +
      clientMoney(o.price) +
      (english ? " (" : "（") +
      d.tax +
      (english ? ")" : "）"),
  ),
  ...(d.total != null ? [tr("变更后总价　") + clientMoney(d.total)] : []),
  ...terms(d).map(([k, v]) => k + "　" + v),
  (d.options.length > 1 ? tr("以上方案任选其一。") : "") +
    tr("确认范围和交期后开始，新增范围另行协商。"),
];
function markdown(d) {
  return (
    lines(d)
      .map(
        (v, i) => (i === 0 ? "# " : "") + v.replace(/[\\[\]()*_~#|!]/g, "\\$&"),
      )
      .join("\n\n") + "\n"
  );
}
function payload(f) {
  const x = Object.fromEntries(new FormData(f));
  for (const n of ["amount", "hours", "reserve", "cost", "fee", "target"])
    if (n in x) x[n] = x[n] === "" ? null : Number(x[n]);
  return {
    ...x,
    mode: f.dataset.mode,
    id: f.dataset.id,
    v: Number(f.dataset.v),
    options: x.scope
      ? [{}]
      : [...f.querySelectorAll(".offer-option")].map((el) => ({
          scope: $("[name=delivery]", el).value,
          price: $("[name=price]", el).valueAsNumber,
        })),
  };
}

// This hand-off is session-only. The server registers the saved quote
// snapshot, never an ad-hoc option, a different amount or an old version.
let sentDraft = null;
export function sentReview(x) {
  const current =
    sentDraft?.id === x.id && sentDraft.v === x.v ? sentDraft.document : null;
  return `<section class="sent-review"><b>${tr("第 {0} 版 · {1}", x.quotes.length + 1, money(x.plan?.price))}</b>
  <p>${esc(x.facts.scope || tr("请先核对交付范围"))}</p>
  ${current ? `<details><summary>${tr("核对刚才的客户稿")}</summary><p>${lines(current).map(esc).join("<br>")}</p></details>` : ""}
  <small>${tr("仅登记已保存的报价金额和范围。对外文案不随记录保存。请确认这版已由你实际发出。")}</small></section>`;
}
function promptFields(form) {
  const box = $("#client-check", form);
  if (!box) return;
  const missing = [...form.elements]
    .filter((el) => el.required && !el.value.trim())
    .map((el) => el.closest("label")?.textContent.trim() || tr("必填项"));
  box.textContent = missing.length
    ? tr("请补齐") + [...new Set(missing)].join(tr("、")) + tr("。")
    : form.dataset.dirty
      ? tr("内容有修改，请重新预览核对。")
      : tr("信息已齐备，可预览客户版。");
}
function registrationIssue(x, f, d) {
  if (!x || x.id !== f.dataset.id || x.v !== Number(f.dataset.v))
    return tr("本机项目已更新，请重新核对报价。");
  if (f.dataset.sourceVersion || x.sale || x.stage === "lost")
    return tr("这是已有报价的副本，不会再次登记。");
  if (!x.plan?.price) return tr("尚未保存拟价，请先回到报价试算保存。");
  if (d.options.length !== 1)
    return tr("请先确认实际发送的单一方案与已保存的报价一致，再登记。");
  if (d.options[0].price !== x.plan.price)
    return (
      tr("客户稿与已保存拟价 ") +
      money(x.plan.price) +
      tr(" 不同。请在报价试算保存新版本。")
    );
  const scope = (v) =>
    String(v || "")
      .normalize("NFKC")
      .trim()
      .replace(/\s+/gu, " ");
  if (scope(d.options[0].scope) !== scope(x.facts.scope))
    return tr("客户稿与已保存的交付范围不同。请核实范围后再登记已发版本。");
  if (x.analysis.skip || x.analysis.stale || !x.analysis.ready)
    return tr("报价条件待核。补登真实发生的报价，请到跟进与结算填写依据。");
  const last = x.quotes.at(-1);
  const basis = (facts) =>
    JSON.stringify(facts, (key, v) => (key === "niche" ? undefined : v));
  if (
    last &&
    basis(last.plan) === basis(x.plan) &&
    basis(last.facts) === basis(x.facts)
  )
    return tr("同一版报价已登记，无需重复操作。");
  return "";
}
function registration(x, f, d) {
  const blocked = registrationIssue(x, f, d);
  return `<section class="client-register"><h3>${tr("第二步 · 发送后登记")}</h3>${
    blocked
      ? note(blocked)
      : `
 <p>${tr("将核对第 {0} 版 · {1}。下一页再确认，不会自动联系客户。", x.quotes.length + 1, money(x.plan.price))}</p>
 ${action("sent", tr("我已发送，去核对登记"), "secondary")}`
  }</section>`;
}

function comparison(d) {
  const t = d.totals;
  return `<div id="variance">${metrics([
    [tr("可比结算"), t.paired + " / " + t.n],
    [tr("净额偏差"), signed(t.gap)],
    [tr("净时薪偏差"), signed(t.delta)],
  ])}
 ${note(tr("仅比较已关联报价的结算，差值为实际减预估。预估含已确认的增项，不计预留时间。下方的返工和实际时薪统计全部结算。"))}
 <div class="row">${["方向", "客户", "渠道", "场景"].map((key, i) => `<button type="button" data-act="client-group" aria-pressed="${!i}" data-val="${key}">${tr(key)}</button>`).join("")}</div>
 <div id="breakdown"></div>${note(tr("目标 ") + money(d.target) + tr("/时。客户和场景按手动标记分组。少于 3 单只展示数据。"))}</div>`;
}
function breakdown(items, key) {
  const rows = items.filter((r) => r.group === key);
  return (
    rows
      .map(
        (
          r,
        ) => `<article class="variance-row"><div class="bar"><b>${esc(r.name)}</b><strong>${tr("{0}/时", money(r.actual))}</strong></div><div>${tr("{0} 单 · 返工 {1}（{2}%）{3}", r.n, hoursText(r.rework), r.share, key === "渠道" ? tr(" · 含找单 ") + money(r.allRate) + tr("/时") : "")}</div>
 <small>${r.paired ? tr("超时 {0}/{1} 单 · 工时共{2} {3} · 净额 {4} · 时薪 {5}", r.late, r.paired, r.hoursDelta >= 0 ? tr("增加") : tr("节省"), hoursText(Math.abs(r.hoursDelta)), signed(r.gap), signed(r.delta)) : tr("无可比报价")}</small>
 <p>${esc(r.cue)}</p></article>`,
      )
      .join("") || note(tr("还没有对应结算。"))
  );
}
export function clientStudio({
  api,
  show,
  toast,
  copy,
  current,
  state,
  projectAction,
  registerSent,
}) {
  let output,
    approvedSignature,
    seq = 0,
    ratio,
    base,
    ledger;
  const editor = () => $("#client-editor");
  const dirty = () => !!editor() && editor().dataset.dirty === "yes";
  function reset() {
    const f = editor();
    if (!f) return;
    $("#offer-outline", f)?.remove();
    f.dataset.dirty = "yes";
    approvedSignature = "";
    sentDraft = null;
    promptFields(f);
    output = null;
    const out = $("#outgoing");
    const memo = $("[name=agreement]", out);
    if (memo) f.dataset.agreement = memo.value;
    out.replaceChildren();
    out.hidden = true;
    if (f.dataset.mode === "change") void estimate(f);
  }
  async function estimate(f) {
    const counter = ++seq;
    const msg = $("#delta-estimate");
    base = null;
    const data = payload(f);
    if (!data.hours) {
      msg.textContent = tr("填写新增工时后显示底线。");
      return;
    }
    try {
      const r = await api("offer", { ...data, mode: "estimate" });
      if (!f.isConnected || seq !== counter) return;
      base = r;
      msg.innerHTML =
        metrics([
          [tr("含预留新增底线"), money(r.minimum)],
          [tr("整单达标需追加"), money(r.whole)],
          [tr("变更后总价"), data.amount == null ? tr("待填") : money(r.total)],
        ]) +
        (r.risk ? note(tr("追加金额低于目标，请核对范围。"), "warning") : "");
    } catch (e) {
      if (f.isConnected && seq === counter) msg.textContent = e.message;
    }
  }
  // A read-only outline runs through the same local redaction and version
  // checks. It never populates the approved output, print view or controls.
  async function outline(f) {
    const data = payload(f);
    const signature = JSON.stringify(data);
    for (const key of ["term", "payment", "revisions", "acceptance"])
      if (!data[key]?.trim()) data[key] = tr("待约定");
    if (!data.options[0].scope.trim()) data.options[0].scope = tr("范围待确认");
    const d = await api("offer", data);
    if (
      !f.isConnected ||
      f.dataset.dirty ||
      signature !== JSON.stringify(payload(f))
    )
      return;
    const opt = d.options[0];
    f.insertAdjacentHTML(
      "afterbegin",
      `<section id="offer-outline" tabindex="-1" aria-label="${tr("未完成的报价草稿")}">
    <div class="bar"><b>${tr("客户报价单 · 草稿")}</b><time>${esc(d.date)}</time></div>
    <h3>${esc(d.title)}</h3>
    <div class="quote-row"><div><small>${esc(d.tax)}</small><p>${esc(opt.scope)}</p></div><strong>${clientMoney(opt.price)}</strong></div>
    <dl>${terms(d)
      .map(
        ([field, value]) =>
          `<div><dt>${field}</dt><dd>${esc(value)}</dd></div>`,
      )
      .join("")}</dl>
    <div class="row">${action("fill", tr("补齐约定"), "secondary")}<small>${tr("补齐并重新预览后才可复制或导出。")}</small></div>
    </section>`,
    );
    $("#offer-outline", f).focus({ preventScroll: true });
  }
  async function preview(f) {
    const data = payload(f),
      signature = JSON.stringify(data);
    const change = data.mode === "change";
    const calc = change
      ? await api("offer", { ...data, mode: "estimate" })
      : null;
    const { document: d, conflictingOptions } = await api("offer-review", data);
    if (!f.isConnected || signature !== JSON.stringify(payload(f))) return;
    $("#offer-outline", f)?.remove();
    output = d;
    const summary = $("#client-check", f);
    if (summary)
      summary.textContent = tr("本次客户稿已生成，修改后需重新预览。");
    approvedSignature = signature;
    const out = $("#outgoing");
    out.hidden = false;
    const cap = current()?.analysis?.budget;
    const over =
      !change &&
      cap?.high &&
      d.options.some(
        (o) => o.price > cap.high || (cap.strict && o.price === cap.high),
      );
    const agreement =
      $("[name=agreement]", out)?.value ?? f.dataset.agreement ?? "";
    out.innerHTML = `<div class="bar preview-title"><h3>${tr("客户版预览")}</h3>${action("edit", tr("返回编辑"), "link")}</div>
 ${conflictingOptions.length ? note(esc(conflictingOptions.join(tr("、"))) + tr("的交付范围与交付周期写了不同的天数或计日方式，请在发给客户前核对。"), "warning") : ""}
 ${over ? note(tr("有报价超过预算限制，请在使用前与买方核实。"), "warning") : ""}
 ${!change && !current()?.analysis?.ready ? note(tr("当前仍有待核条件，客户版仅作沟通草稿。"), "warning") : ""}
 ${documentView(d)}
 <div class="row">${action("text", tr("复制简版"), "primary")}${action("md", tr("下载 Markdown"))}${action("print", tr("打印 / PDF"))}</div>
 ${note(tr("打印时请关闭浏览器页眉页脚。三个操作均不会发送或登记进展。"))}
 ${
   change
     ? `<section class="extra-accept"><h3>${tr("买方确认后登记")}</h3>${fact(tr("确认依据（内部）"), "agreement", agreement, 300)}
 <label class="toggle"><input type="checkbox" name="agreed">${tr("买方已确认本次范围及追加金额")}</label>
 ${calc.risk ? `<label class="toggle"><input type="checkbox" name="acceptRisk">${tr("已核实低于底线的风险，仍按实际约定登记")}</label>` : ""}
 ${action("record", tr("登记确认增项"))}</section>`
     : registration(current(), f, d)
 }`;
    out.focus({ preventScroll: true });
    out.scrollIntoView({ block: "start" });
  }
  async function act(k, v, b) {
    const x = current(),
      f = editor();
    if (k === "edit") {
      if (f) {
        f.scrollIntoView({ block: "start" });
        $("input", f)?.focus({ preventScroll: true });
      }
      return;
    }
    if (k === "sent") {
      if (!f || !output || !registerSent || !f.reportValidity()) return;
      if (
        approvedSignature !== JSON.stringify(payload(f)) ||
        registrationIssue(x, f, output)
      ) {
        reset();
        return toast(tr("内容已变化，请重新预览并核对金额。"), true);
      }
      sentDraft = { id: x.id, v: x.v, document: output };
      return registerSent();
    }
    if (k === "fill") {
      const missing = [...f.elements].find(
        (el) => el.required && !el.value.trim(),
      );
      (missing || $("input", f))?.focus();
      return;
    }
    if (k === "create" || k === "amend") {
      output = null;
      approvedSignature = "";
      base = null;
      if (
        show(
          k === "create" ? tr("生成客户报价单") : tr("范围变更与增项"),
          draft(x, state(), k === "amend", v),
        )
      ) {
        const el = editor();
        el.addEventListener("input", reset);
        promptFields(el);
        if (!v && k === "create") {
          const missing = [...el.elements].find(
            (control) => control.required && !control.value.trim(),
          );
          (missing || $("input", el))?.focus({ preventScroll: true });
          if (!missing && el.checkValidity()) await preview(el);
          else if (b.closest(".task-banner") && x.analysis.ready)
            await outline(el);
        }
      }
    } else if (k === "append" || k === "remove") {
      const group = $("#offer-options"),
        add = $('[data-act="client-append"]');
      if (k === "append" && group.children.length < 3)
        group.insertAdjacentHTML("beforeend", option(group.children.length));
      if (k === "remove") b.closest(".offer-option").remove();
      [...group.children].forEach(
        (el, i) => ($("strong", el).textContent = tr("方案 ") + "ABC"[i]),
      );
      add.hidden = group.children.length === 3;
      reset();
    } else if (k === "floor") {
      if (!base) return toast(tr("请先填写有效的工时和费用。"), true);
      f.elements.amount.value = Math.max(base.minimum, base.whole || 0);
      reset();
    } else if (k === "record") {
      if (!f || !output || output.total == null) return;
      const data = payload(f);
      const reason = $("#outgoing [name=agreement]");
      if (!reason.reportValidity()) return;
      const accepted = $("[name=agreed]").checked;
      if (!accepted) return toast(tr("请先核实买方已确认。"), true);
      await projectAction(
        {
          id: data.id,
          v: data.v,
          op: "amend",
          hours: data.hours,
          reserve: data.reserve,
          cost: data.cost,
          target: data.target,
          fee: data.fee,
          amount: data.amount,
          scope: data.scope,
          confirmed: accepted,
          acceptRisk: !!$("[name=acceptRisk]")?.checked,
          reason: reason.value,
        },
        tr("增项已登记，原报价不变。"),
      );
    } else if (k === "text" && output)
      await copy(lines(output).join("\n"), b, "client");
    else if (k === "md" && output)
      download(
        markdown(output),
        "text/markdown",
        tr("客户报价单-") + output.date + ".md",
      );
    else if (k === "print" && output) window.print();
    else if (k === "compare") {
      ratio = await api("earnings", { mode: "compare" });
      if (show(tr("报价与实际收益偏差"), comparison(ratio)))
        $("#breakdown").innerHTML = breakdown(ratio.items, "方向");
    } else if (k === "group") {
      for (const el of document.querySelectorAll(
        "#variance [data-act=client-group]",
      ))
        el.setAttribute("aria-pressed", String(el === b));
      $("#breakdown").innerHTML = breakdown(ratio.items, v);
    } else if (k === "csv") {
      ledger = await api("earnings", { mode: "csv" });
      show(
        tr("导出脱敏结算明细"),
        metrics([
          [tr("累计结算"), ledger.count + tr(" 单")],
          [tr("净收入"), money(ledger.net)],
        ]) +
          note(
            tr(
              "每项目仅最近结算。以代号替换渠道，省略标题、网址、客户原文与备忘。按分累计调差，合计与未舍入净额一致。不含额外找单工时。",
            ),
          ) +
          action("download", tr("下载 CSV"), "primary"),
      );
    } else if (k === "download" && ledger) {
      download(
        ledger.csv,
        "text/csv",
        tr("结算明细-") + state().today + ".csv",
      );
      toast(tr("已生成本机 CSV。"));
    }
  }
  function rebase(row) {
    const f = editor();
    f.dataset.v = row.v;
    if (f.dataset.mode === "change") {
      $(".prior-scope small", f).textContent =
        tr("现有约定 · ") + money(row.sale.amount);
      $(".prior-scope p", f).textContent = [
        row.facts.scope || tr("范围待核"),
        ...(row.extras || []).map((e) => e.scope),
      ].join(" · ");
    }
    reset();
  }
  return { act, preview, dirty, rebase };
}
