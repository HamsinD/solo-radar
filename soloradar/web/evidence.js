import { english, tr } from "./language.js";
// Evidence, accepted terms and settlement views. Never promote estimates to paid amounts.
import { ui, services, shortDate, $ } from "./session.js";
import {
  select,
  list,
  field,
  btn,
  note,
  num,
  budget,
  esc,
  submit,
  money,
  costFields,
  metrics,
  hoursText,
} from "./controls.js";
import { original } from "./finder.js";
import { replyPanel } from "./reply.js";
import { settlementHelp, workPanel } from "./worklog.js";
import { trendReturn } from "./trends.js";
import { clientTools, sentReview } from "./client.js";
import { milestones } from "./records.js";
function locked(x) {
  return ["won", "settled", "lost"].includes(x.stage);
}
function facts(x, a) {
  const e = x.facts,
    b = e.budget || a.budget;
  const prompts = {
    buyer: tr("例如 发单人确认自己是采购负责人"),
    scope: tr("两份门店流水，周五交首版"),
    accept: tr("总额一致，含一轮修改"),
    rights: tr("已授权使用脱敏样表，验收后删除"),
    pilot: tr("试跑 20 行，核对异常输出"),
    cost: tr("本地处理，已计入人工复核时间"),
  };
  const required = (key) =>
    !locked(x) && a.issues.some((i) => i.code === key)
      ? tr(" · 报价前需补")
      : "";
  const singleCheck = (key) =>
    (ui.data.reviews[key]
      ? select(
          "review_" + key,
          ui.data.checks[key] +
            (english ? " status" : tr("状态")) +
            required(key),
          list(ui.data.reviews[key]),
          e.verdicts?.[key] || "待核",
        )
      : "") +
    field(
      key,
      ui.data.checks[key] + (ui.data.reviews[key] ? "" : required(key)),
      e[key],
      `maxlength="400" placeholder="${prompts[key]}"`,
    );
  const check = (key) => {
    const content = singleCheck(key).replace(
      tr(" · 报价前需补"),
      ` <span class="fact-needed">${tr("报价前需补")}</span>`,
    );
    return key === "buyer"
      ? content
      : `<div data-proof="${key}" class="verify-line${ui.data.reviews[key] ? " paired" : ""}">${content}</div>`;
  };
  return `${replyPanel(x, locked(x))}<form id="facts"><fieldset ${locked(x) ? "disabled" : ""}>
 <div data-proof="full" class="bar review-source"><h3>${tr("买方与预算")}</h3>${!locked(x) ? btn("sr-advice", tr("提取候选字段"), "secondary", "spark", "extract") : ""}</div><blockquote data-proof="full">${original(x, locked(x))}</blockquote>
 ${
   Object.keys(a.matches).length > 1 ||
   Object.keys(x.route?.background || {}).length
     ? `<details data-proof="service" ${a.ambiguous ? "open" : ""}><summary>${tr("候选交付物与识别依据")}</summary>${Object.entries(
         a.matches,
       )
         .map(([id, words]) =>
           note(
             (ui.data.services[id]?.name || id) +
               " · " +
               words.join(tr("、")) +
               (x.route?.factors?.[id]?.support?.length
                 ? tr(" · 辅助 ") + x.route.factors[id].support.join(tr("、"))
                 : "") +
               tr(" · 优先级 ") +
               (x.route?.factors?.[id]?.priority || 0),
           ),
         )
         .join("")}${Object.entries(x.route?.background || {})
         .map(([id, why]) =>
           note((ui.data.services[id]?.name || id) + " · " + why),
         )
         .join("")}</details>`
     : ""
 }
 ${x.reply ? `<div data-proof="full">${note(tr("既往回复　") + x.reply)}</div>` : ""}
 <div data-proof="buyer" class="fields">${select("role", tr("买方状态"), list(["自动", "买方", "待核", "排除", "已结束"]), e.role)}
 ${check("buyer")}</div>
 <div data-proof="service niche" class="fields">${select("service", tr("主交付物") + required("service"), { "": tr("自动识别"), ...services(true) }, e.service)}
 ${field("niche", tr("细分场景（仅分组）"), e.niche, `maxlength="60" placeholder="${tr("例如 月末对账")}"`)}</div>
 <div data-proof="budget"><div class="fields">${select("kind", tr("整单预算") + required("budget"), list(["沿用原文", "定额", "区间", "上限", "下限", "单价", "未知", "请报价"]), e.budget?.kind || "沿用原文")}</div>
 <div id="price-proof"><div class="fields">${num("low", tr("定额或区间下界（元）"), b.low, false, 0.01)}${num("high", tr("上限或区间上界（元）"), b.high, false, 0.01)}</div><label class="toggle"><input type="checkbox" name="strict" ${b.strict ? "checked" : ""}>${tr("必须低于上限，不能等于上限")}</label>${field("proof", tr("买方计价依据"), e.budget?.proof || "", `maxlength="300" placeholder="${tr("例如 买方确认预算包含整单交付")}"`)}</div>
 <p class="meta">${e.budget ? tr("上次复核") : tr("原文识别")}　${budget(b)}　${esc(b.proof)}</p></div>
 <div data-proof="active">${a.stale ? note(tr("凭据已超过 24 小时，历史回复无法说明需求当前仍有效。"), "warning") : ""}
 ${x.verifiedAt ? note(tr("上次核实有效　") + shortDate(x.verifiedAt) + "　" + x.verifiedWhy) : ""}
 <label class="toggle"><input type="checkbox" name="confirmActive">${tr("本次已确认需求仍有效{0}", required("active"))}</label>
 ${field("confirmReason", tr("本次核实依据"), "", `maxlength="300" placeholder="${tr("例如 买方今天确认仍在征集方案")}"`)}</div>
 <h3 data-proof="full" class="rule">${tr("范围与验收")}</h3><div data-proof="scope accept" class="checks">${check("scope")}${check("accept")}</div>
 <h3 data-proof="full" class="rule">${tr("样件与成本")}</h3><div data-proof="rights pilot cost" class="checks">${check("rights")}${check("pilot")}${check("cost")}</div>
 ${note(tr("只记录脱敏摘要。仅修改细分场景或核实有效期保留试算。其他报价依据变化需重算，已发版本不变。"))}
 ${locked(x) ? "" : `<label class="toggle" hidden><input type="checkbox" id="review-finish">${tr("保存成功后清除本页暂存的原话与要点")}</label>`}
 ${submit(tr("保存并重新判断"))}</fieldset></form>`;
}
function budgetFields() {
  let f = $("#facts");
  if (!f) return;
  const confirmed = f.elements.confirmActive.checked;
  const reason = f.elements.confirmReason;
  reason.closest("label").hidden = !confirmed;
  reason.disabled = !confirmed;
  reason.required = confirmed;
  let k = f.elements.kind.value;
  $("#price-proof").hidden = k === "沿用原文";
  f.elements.strict.closest("label").hidden = k !== "上限";
  f.elements.strict.disabled = k !== "上限";
  for (const key of ["low", "high", "proof"]) {
    const input = f.elements[key],
      visible =
        key === "proof"
          ? k !== "沿用原文"
          : key === "low"
            ? ["区间", "定额", "下限"].includes(k)
            : ["区间", "上限"].includes(k);
    input.closest("label").hidden = !visible;
    input.disabled = !visible;
    input.required = visible;
  }
}
function operationInputs(x, op) {
  const a = x.analysis,
    paid = x.paid || {},
    sale = x.sale || {};
  const versions = Object.fromEntries(
    x.quotes.map((q, i) => [
      i + 1,
      tr("第 {0} 版 · {1}", i + 1, money(q.plan.price)),
    ]),
  );
  if (op === "settled" && x.workTimer) return settlementHelp(x, ui.data);
  if (op === "settled")
    return `<h4>${tr("约定 {0}", money(sale.amount))}</h4>${note(tr("按累计实收填写，修订只计最新一笔。请填写实际工时和成本，未发生的项目填 0。"))}
 ${settlementHelp(x, ui.data)}<div class="fields">${num("amount", tr("扣费前实收（元）"), paid.amount, true, 0.01)}${field("on", tr("回款日期"), paid.on || ui.data.today, `type="date" max="${ui.data.today}" required`)}
 ${costFields(paid)}${select("customer", tr("客户类别（可选）"), list(["未区分", "个人", "企业", "机构", "中介"]), paid.customer || "未区分")}</div>${field("reason", tr("回款依据"), paid.reason, 'required maxlength="450"') + field("difference", tr("实收与约定的差额说明"), paid.difference, 'maxlength="300"')}`;
  if (op === "won")
    return (
      select(
        "quote",
        tr("实际接受的已发版本"),
        { 0: tr("未关联（需说明）"), ...versions },
        x.quotes.length,
      ) +
      num(
        "amount",
        tr("约定金额（元）"),
        x.quotes.at(-1)?.plan.price,
        true,
        0.01,
      ) +
      field("reason", tr("成交依据"), "", 'required maxlength="450"') +
      field("direct", tr("未关联原因"), "", 'maxlength="300"')
    );
  if (op === "quoted")
    return (
      sentReview(x) +
      (!a.ready
        ? note(tr("报价核验未完成。补登历史报价请说明实际情况。"), "warning") +
          field("reason", tr("补登原因"), "", 'required maxlength="450"')
        : "")
    );
  if (op === "replied")
    return field("reason", tr("买方回复摘要"), "", 'maxlength="450" required');
  if (op === "lost")
    return select(
      "loss",
      tr("未成交原因"),
      { "": tr("请选择"), ...list(ui.data.losses) },
      "",
    );
  return note(tr("仅记录已发生的联系，工作台不对外发送。"));
}
function stageFields(x, op) {
  const fields = operationInputs(x, op);
  if (x.workTimer && op === "settled") return fields;
  const label = {
    contacted: tr("确认已联系"),
    replied: tr("保存买方回复"),
    quoted: tr("确认已发第 ") + (x.quotes.length + 1) + tr(" 版"),
    won: tr("确认已成交"),
    settled: x.paid ? tr("保存结算修订") : tr("确认已收款并登记"),
    lost: tr("确认未成交"),
  }[op];
  return fields + submit(label, op === "lost" ? "secondary" : "primary");
}
function progressForm(x) {
  let ops = {
    open: ["contacted", "replied", "quoted", "won", "lost"],
    contacted: ["replied", "quoted", "won", "lost"],
    replied: ["quoted", "won", "lost"],
    quoted: ["replied", "won", "quoted", "lost"],
    won: ["settled"],
    settled: ["settled"],
    lost: [],
  }[x.stage];
  if (!x.plan?.price) ops = ops.filter((k) => k !== "quoted");
  if (!ops.length) return "";
  const settle = ops.length === 1;
  const action = settle
    ? `<select name="op" aria-label="${tr("登记进展")}" hidden><option value="settled">${tr("登记回款")}</option></select>`
    : select(
        "op",
        tr("登记新进展"),
        Object.fromEntries(
          ops.map((k) => [
            k,
            k === "quoted"
              ? tr("我已发送报价")
              : k === "replied"
                ? tr("收到买方回复")
                : ui.data.stages[k],
          ]),
        ),
        ops[0],
      );
  return `<form id="stage">${action}<div id="stage-fields">${stageFields(x, ops[0])}</div></form>`;
}
function track(x) {
  const archived = x.paid || x.stage === "lost";
  const memo = `<form id="memo">${archived ? "" : `<h3>${tr("跟进安排")}</h3>`}${field("note", tr("个人备忘"), x.note, 'maxlength="800"')}
 ${archived ? "" : field("next", tr("下次跟进"), x.next, 'type="date"')}${submit(tr("保存备忘"), "secondary")}</form>`;
  const versions = x.quotes.length
    ? `<details class="track-versions"><summary>${tr("已发报价版本　{0}", x.quotes.length)}</summary>${x.quotes.map((q, i) => `<p>${tr("第 {0} 版 · {1} · {2}　{3}", i + 1, money(q.plan.price), hoursText(q.plan.production + q.plan.meeting + q.plan.acquisition + q.plan.rework), esc(q.plan.basis || q.reason))}</p>`).join("")}</details>`
    : "";
  let body = "";
  if (archived) {
    const p = x.paid;
    const latest = p
      ? `<section class="paid-facts" aria-label="${tr("结算快照")}">
  <div class="bar"><h3>${tr("结算快照")}</h3><small>${tr("回款日 {0}", esc(p.on))}</small></div>
  <p>${tr("扣费前实收")} <strong id="settled-amount">${money(p.amount)}</strong>　${tr("约定 {0}", money(x.sale.amount))}</p>
  ${realized(x)}
  <p>${tr("扣费 {0}% · 直接成本 {1} · 客户类别 {2}", p.fee, money(p.cost), esc(tr(p.customer || "未区分")))}</p>
  <p>${tr("回款依据　{0}", esc(p.reason))}</p>
  ${p.difference ? `<p>${tr("金额差异　{0}", esc(p.difference))}</p>` : ""}</section>
  <details id="payment-edit"><summary>${tr("修订结算")}</summary>${progressForm(x)}</details>`
      : stageSummary(x);
    body = `${latest}${workPanel(x)}${milestones(x)}${versions}${clientTools(x)}
  ${x.note ? note(tr("个人备忘　") + x.note) : ""}
  <details id="memo-edit"><summary>${tr("{0}个人备忘", x.note ? tr("修订") : tr("补充"))}</summary>${memo}</details>`;
  } else if (x.stage === "won") {
    body = `${workPanel(x)}${clientTools(x)}${milestones(x)}${versions}
 <section class="payment-entry"><h3>${tr("登记回款")}</h3><p class="payment-notice" id="delivery-status">${tr("交付完成后，在这里按实际到账填写。填写草稿不会计入收益。")}</p>
 ${progressForm(x)}</section>${memo}`;
  } else {
    body = `${x.stage === "quoted" ? stageSummary(x) : ""}${milestones(x)}
 ${progressForm(x)}${!x.plan?.price ? note(tr("登记已发报价前，请先保存拟价。")) : ""}
 ${versions}${clientTools(x)}${memo}`;
  }
  return `${trendReturn(x)}<div class="track-sheet">${body}</div>`;
}
function rate(value) {
  return value == null
    ? "—"
    : "¥" +
        value.toLocaleString("zh-CN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
}
function realized(r) {
  const x = r.realized;
  if (!x) return "";
  const diff =
    x.expected == null
      ? null
      : Math.round(100 * x.hours) - Math.round(100 * x.expected);
  const basis = r.extras?.length ? tr("含增项预估") : tr("成交版预估");
  const result =
    diff === null
      ? tr("本单未关联报价，不计入工时校准。")
      : tr(
          "{0} {1}，实际 {2}，{3}。{4}成交版目标 {5}/时。",
          basis,
          hoursText(x.expected),
          hoursText(x.hours),
          diff === 0
            ? tr("与预计一致")
            : (diff > 0 ? tr("超时 ") : tr("节省 ")) +
                hoursText(Math.abs(diff) / 100),
          x.met ? tr("达到") : tr("低于"),
          rate(x.target),
        );
  return `<div class="realized" data-performance="${x.met === true ? "met" : x.met === false ? "short" : "unlinked"}">
 ${metrics([
   [tr("结算净额"), money(x.net)],
   [tr("实际净时薪"), rate(x.hourly)],
   [
     x.expected == null ? tr("实际工时") : basis + tr("时薪"),
     x.expected == null ? hoursText(x.hours) : rate(x.expected_hourly),
   ],
 ])}
 ${note(result, x.met === true ? "good" : x.met === false ? "danger" : "")}</div>`;
}
export { budgetFields, stageFields, locked, facts, track, realized };

export function stageSummary(x) {
  if (x.stage === "won") return workPanel(x, { summary: true });
  if (x.stage === "lost")
    return `<section id="lost-reason"><h3>${tr("未成交原因")}</h3><p>${esc(tr(x.loss) || tr("原因未记录"))}</p></section>`;
  if (x.paid)
    return `<div class="receipt-summary"><p>${tr("扣费前实收")} <strong>${money(x.paid.amount)}</strong> ${tr("· {0} 回款", esc(x.paid.on))}</p>${realized(x)}</div>`;
  if (x.stage === "quoted") {
    const q = x.quotes.at(-1);
    return `<div class="quote-recap"><b>${tr("已发第 {0} 版 · {1}", x.quotes.length, money(q.plan.price))}</b>
 <span>${x.next ? tr("下次跟进 ") + esc(x.next) : tr("尚未安排跟进")}</span>
 ${x.reply ? `<p>${tr("最近回复　{0}", esc(x.reply))}</p>` : ""}</div>`;
  }
  return "";
}
export function openSettlement() {
  const field = $('#stage [name="amount"]');
  if (!field) {
    $("[data-work=stop]")?.focus();
    return;
  }
  const notice = $("#delivery-status");
  if (notice) {
    notice.textContent = tr(
      "正在填写回款草稿。保存前请核对实际到账日期、金额和投入，未到账请勿登记。",
    );
    notice.classList.add("payment-selected");
  }
  field.focus({ preventScroll: true });
  (notice || field).scrollIntoView({ block: "center" });
}
