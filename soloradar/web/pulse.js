import { tr, labelsForLanguage, english } from "./language.js";
import { ui } from "./session.js";
import {
  esc,
  btn,
  icon,
  money,
  rate,
  duration,
  field,
  submit,
  note,
} from "./controls.js";

const metrics = labelsForLanguage(() => [
  ["今日新发现", tr("今日入库"), "layers"],
  ["优先询问", tr("优先询问"), "spark"],
  ["推荐报价", tr("保守达标"), "target"],
  ["到期", tr("跟进到期"), "clock"],
]);
export function daily(d, inLane, lane, scoped) {
  const recent = d.pulls[0],
    batch = recent ? d.pulls.filter((r) => r.cutoff === recent.cutoff) : [];
  const read = batch.filter((r) => r.status !== "未覆盖").length,
    partial = batch.filter((r) => r.status === "部分").length;
  const date = recent?.cutoff || recent?.at;
  const time = date ? date.slice(5, 16).replace("T", " ") : "";
  const summary = recent
    ? tr(
        "最近拉取 {0} · {1}/{2} 已读{3}",
        esc(time),
        read,
        batch.length,
        partial ? " · " + partial + tr(" 部分") : "",
      )
    : d.demo
      ? tr("演示样本 · 未联网")
      : tr("尚无拉取记录");
  return `<section class="daily" aria-label="${tr("全库行动统计")}"><div class="pulse-title"><div class="sweep" aria-hidden="true"><i></i></div><b>${tr("今日雷达")}</b><small>${tr("{0}　北京", esc(d.today.slice(5).replace("-", " / ")))}</small></div>
 ${metrics
   .map(([key, label, shape], i) => {
     const n = d.items.filter((x) => inLane(x, key)).length;
     return `<button type="button" class="pulse-count p${i}" data-act="daily" data-val="${key}" aria-pressed="${!scoped && lane === key}" aria-label="${tr("全库{0} {1} 项", label, n)}"><span>${icon(shape)}${label}</span><b>${n}</b></button>`;
   })
   .join("")}
 <button type="button" class="pulse-coverage" data-act="coverage"><b>${summary}${english ? " · CNY · UTC+8" : ""} ${icon("info")}</b><small>${tr("今日入库 · 其余为全库当前待办")}</small></button></section>`;
}

export function coverage(d) {
  const first = d.pulls[0];
  const rows = first ? d.pulls.filter((r) => r.cutoff === first.cutoff) : [];
  return `<p>${tr("按北京时间统计。新发现包括今天首次录入的所有项目，含手动、导入和待排查记录。它不等于今日首发或有效买方数。")}</p>
 <p>${tr("其余三项统计当前全库，可能重叠。保守达标要求核实整单下界、拟报价和预留后时薪，且尚未发出报价。跟进到期含逾期未完成项。点击数字切换全库范围，可后退返回原筛选。")}</p>
 <h3>${tr("最近一批")}</h3>
 ${rows.length ? rows.map((r) => `<div class="line"><b>${esc(r.source)}</b>${esc(tr(r.status))} · ${r.status === "未覆盖" ? tr("未计入零结果") : tr("读取 {0} 条 · 新增 {1} 条", r.read, r.added)}</div>`).join("") + note(tr("仅显示本机近 30 个渠道回执内与最近截止时间相同的记录。当前页、受限入口或时间窗不完整均不能代表全站覆盖。")) : note(d.demo ? tr("合成演示没有向外部渠道发送请求。") : tr("尚无拉取记录。没有读取来源时不能推断没有商机。"))}
 ${btn("pulse-channels", tr("查看渠道与覆盖"), "primary", "plug")}`;
}

export function shortcuts(x, rows) {
  const pos = rows.findIndex((r) => r.id === x.id);
  const nav = (step, label) =>
    `<button type="button" aria-label="${label}" title="${label}" data-act="shift" data-val="${step}" ${pos < 0 || !rows[pos + step] ? "disabled" : ""}>${icon(step < 0 ? "prev" : "next")}</button>`;
  return `<div class="fast" role="group" aria-label="${tr("快速处理")}">
   ${!x.analysis.skip && !["lost", "settled"].includes(x.stage) ? `<button type="button" class="link" title="${tr("稍后跟进")}" aria-label="${tr("稍后跟进")}" data-act="later">${icon("clock")}<span>${tr("稍后跟进")}</span></button>` : ""}
   <span class="position">${ui.position?.index ? ui.position.index + " / " + ui.position.count : ""}</span>${nav(-1, tr("上一条"))}${nav(1, tr("下一条"))}</div>`;
}
export function followDate(x, today) {
  const day = (n) =>
    new Date(Date.parse(today + "T00:00:00Z") + n * 86400000)
      .toISOString()
      .slice(0, 10);
  return `<p>${esc(x.title)}</p><form id="defer">
 <div class="row">${[1, 3, 7].map((n, i) => btn("choose-date", [tr("明天"), tr("三天后"), tr("一周后")][i] + " · " + day(n).slice(5), "", "", day(n))).join("")}</div>
 ${field("next", tr("下次跟进日期"), x.next > today ? x.next : day(1), `type="date" min="${today}" required`)}
 ${note(tr("只更新本机跟进日期。原有备忘和联系状态不变，不发送消息或系统通知。"))}
 ${submit(tr("保存跟进日期"))}</form>`;
}

export function snapshot(a, q) {
  const c = a.calc;
  const risk = q && !q.robust;
  const delta = q
    ? Math.round(q.safe * 100) - Math.round(a.plan.target * 100)
    : null;
  const gap =
    delta === null
      ? tr("缺少测算依据")
      : !delta
        ? risk
          ? tr("略低于目标")
          : tr("约等于目标")
        : english
          ? money(Math.abs(delta) / 100) +
            (delta > 0 ? " above target" : " below target")
          : (delta > 0 ? tr("高于目标 ") : tr("低于目标 ")) +
            money(Math.abs(delta) / 100);
  return `<div class="lead-metrics">
 <div><small>${tr("预留后净时薪")}</small><strong class="${risk ? "danger-text" : a.robust ? "good-text" : ""}">${q ? rate(q.safe) : tr("待核")}</strong><small class="delta ${risk ? "danger-text" : ""}">${gap}</small></div>
 <div><small>${tr("含预留底线")}</small><strong class="${c.capped ? "danger-text" : ""}">${money(c.displayFloor)}</strong></div>
 <div><small>${tr("预留后余缺")}</small><strong class="${risk ? "danger-text" : ""}">${!q ? tr("待核") : !q.balanceSeconds ? tr("无余量") : (english ? (risk ? "−" : "+") : risk ? tr("缺") : tr("余")) + duration(Math.abs(q.balanceSeconds), true, risk)}</strong></div></div>
`;
}
