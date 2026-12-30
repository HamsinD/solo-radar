import { tr } from "./language.js";
import { taskArea, decisionMeter, bindDecision } from "./decision.js";
// Lazy project detail, tab content and the evidence overview.
import { ui, $$, $, item, shortDate, steps } from "./session.js";
import { btn, note, esc, icon, tag } from "./controls.js";
import { api } from "./transport.js";
import { bindDrafts } from "./draftForms.js";
import { seen, original } from "./finder.js";
import { facts, track, locked, stageSummary } from "./evidence.js";
import { trial } from "./quote.js";
import { shortcuts } from "./pulse.js";
import { checklist } from "./signals.js";
import { personal } from "./library.js";
export function createDetail({ returnFocus, showHeld, nextAction }) {
  function detail() {
    for (const changed of $$(".entry .changed-price")) changed.hidden = true;
    const d = $("#detail"),
      x = item();
    if (!d) return;
    d.dataset.id = ui.current;
    if (!x) {
      d.innerHTML = `${btn("back", tr("清单"), "link mobileOnly", "back")}<div class="empty"><h2>${tr("当前范围没有商机")}</h2><p>${tr("可移除某项筛选，或分析新的需求。")}</p>${btn("add", tr("分析需求"), "primary", "plus")}</div>`;
      return;
    }
    if (x.brief) {
      d.innerHTML = `<p role="status" class="meta">${tr("正在读取本机详情…")}</p>`;
      api("detail", { id: x.id, v: x.v })
        .then((row) => {
          if (!d.isConnected || item() !== x || !x.brief) return;
          Object.assign(x, row, { brief: false });
          detail();
          bindDrafts();
          showHeld();
          if (ui.mobile && document.activeElement === document.body)
            returnFocus();
        })
        .catch((e) => {
          if (d.isConnected && item() === x && x.brief)
            d.innerHTML =
              btn("back", tr("清单"), "link mobileOnly", "back") +
              note(e.message, "warning") +
              btn("reload", tr("刷新清单"));
        });
      return;
    }
    seen(x.id);
    const a = x.analysis;
    const when = x.published
      ? tr("首发 ") +
        shortDate(x.published) +
        (a.recent ? tr(" · 近 24 小时") : tr(" · 超过 24 小时"))
      : tr("录入 ") + shortDate(x.created) + tr(" · 首发待核");
    const status = a.skip
      ? tag(tr("已排除"), "danger")
      : a.stale && !locked(x)
        ? tag(tr("时效待核"), "warn")
        : a.robust && x.stage !== "quoted" && !locked(x)
          ? tag(tr("保守达标"), "good")
          : !a.confirmed && !locked(x) && x.stage !== "quoted"
            ? tag(tr("预算待核"), "warn")
            : "";
    d.dataset.view = String(ui.tab);
    d.innerHTML = `<div class="heading">
    <div class="project-context">
    ${btn("back", tr("清单"), "link mobileOnly", "back")}
    <span class="source-meta">${esc(x.source)}　/　</span><span class="project-stage">${esc(ui.data.stages[x.stage])}</span>${status}
    <span class="stamp">${when}</span>
    ${shortcuts(x, ui.nearby)}
    </div>
    <div class="subject-line"><h2>${esc(x.title)}</h2></div>
    </div>
    <div class="tabbar">
 <div class="tabs" role="tablist" aria-label="${tr("项目操作")}">${steps.map((l, i) => `<button id="tab-${i}" role="tab" type="button" data-act="tab" data-val="${i}" aria-selected="${ui.tab === i}" tabindex="${ui.tab === i ? 0 : -1}" aria-controls="tab-panel" class="${ui.tab === i ? "on" : ""}">${l}<kbd class="single" aria-hidden="true">${i + 1}</kbd></button>`).join("")}</div>
    <div class="tools"><button type="button" class="link" data-act="history" title="${tr("项目历史版本")}">${tr("{0}历史 v{1}", icon("clock"), x.v)}</button><button type="button" class="link" data-act="sr-advice" data-val="buyer" title="${tr("辅助研判")}">${tr("{0}辅助研判", icon("spark"))}</button></div></div>
 <div class="content" role="tabpanel" tabindex="0" id="tab-panel" aria-labelledby="tab-${ui.tab}">${[overview, facts, trial, track][ui.tab](x, a, when)}</div>`;
    bindDecision(x);
  }
  function overview(x, a, when) {
    const skill = ui.data.profile.skills[a.service],
      task = nextAction(x);
    const checks = !locked(x) && !a.skip,
      long = x.text.length > 244;
    const originalBlock = `<blockquote class="brief-text" aria-label="${tr("需求原文")}">${original(x, locked(x))}</blockquote>`;
    // Long briefs keep every sentence involving a limit, permission or deadline visible.
    const source = long
      ? `<p class="excerpt">${esc(
          x.text
            .split(/(?<=[。？！!?；\n])|(?<=\.)(?=\s)/)
            .filter(
              (s, i) =>
                i === 0 ||
                /授权|许可|截止|交付|期限|之前|前交|[天日周月]|费用|价格|预算|[元¥￥]|验收|禁止|不得|必须|修改|版权|\b(?:due|by|within|rights|permission|consent|CNY|RMB|USD|EUR|currency|price|per|each|budget|total|payment|acceptance|deadlines?|deliver(?:y)?|can(?:not|’t|'t)|may not|must|should|edits?|revisions?|changes?|no|exclude|includes?|copyright)\b|[$€£]/i.test(
                  s,
                ),
            )
            .join(""),
        ).replaceAll(
          "[已隐藏]",
          tr("[已隐藏]"),
        )}</p><details class="full-original"><summary>${tr("展开原文 · {0} 字", x.text.length)}</summary>${originalBlock}</details>`
      : originalBlock;
    const link = x.url
      ? `<a class="brief-link" href="${esc(x.url)}" target="_blank" rel="noreferrer">${tr("查看原帖 {0}", icon("arrow"))}</a>`
      : "";
    const final = locked(x) || x.stage === "quoted";
    const provenance = `<div class="provenance"><span>${esc(a.name)} · ${esc(x.source)} · ${when}</span>${link}${x.verifiedAt ? `<span>${tr("核实于 {0}", shortDate(x.verifiedAt))}</span>` : ""}</div>`;
    return `${final ? stageSummary(x) : source}
    ${a.ambiguous ? note(tr("交付方向有歧义，暂按较长单项工时展示，尚未合并。"), "warn") : ""}
    ${taskArea(x, task)}
    ${final ? `<details class="history-brief"><summary>${tr("需求原文")}</summary>${originalBlock}</details>` : ""}
    ${checks && x.stage !== "quoted" ? decisionMeter(x) : ""}
    ${provenance}
    ${checks ? `<div class="review-tools">${btn("reply", tr("自己核对"), "link", "check", "self")}${btn("tab", tr("完整复核"), "link", "sliders", "1")}${x.stage === "quoted" ? (task.type === "reply" ? btn("feedback", tr("记录客户反馈"), "link", "ask") : btn("reply", tr("核对新增信息"), "link", "ask", "reply")) : ""}</div>${checklist(a)}` : ""}
    ${checks && a.followups?.length ? `<details><summary>${tr("后续问询 · {0} 项", a.followups.length)}</summary>${a.followups.map((q) => `<p>${esc(q)}</p>`).join("")}</details>` : ""}
 <details><summary>${tr("判断依据与评分　{0}", a.skip ? tr("排除") : a.grade + " · " + a.score + " / 100")}</summary>
 <p>${esc(tr(a.role) + " · " + a.why)}　${esc(Object.values(a.matches).flat().join(tr("、")))}</p>
 <p>${tr("预算依据　{0}", esc(a.budget.proof || tr("待核实")))}</p>
 <p>${tr("样件　{0}", esc(skill?.sample || tr("尚无已登记样件")))}</p><p>${tr("验收建议　{0}", esc(a.acceptance))}</p>
 ${x.verifiedAt ? `<p>${tr("核实记录　{0}", esc(x.verifiedWhy))}</p>` : ""}
 ${a.parts.map(([k, n, total, why]) => `<div class="part"><b>${k}</b><span>${esc(why)}</span><strong>${n}/${total}</strong></div>`).join("")}
 ${note(tr("分数比较证据与交付条件。优先询问还会考虑技能、时效和预算空间，不能用于推算成交概率。"))}</details>
 ${x.possibleSample ? note(tr("疑似旧示例，请先核查来源。系统没有改写旧记录。"), "warning") : ""}
 ${x.note ? note(tr("备忘　") + x.note) : ""}
 ${personal(x, ui.data)} ${btn("trace", tr("来源与命中记录"), "link", "clock")}`;
  }
  return { detail };
}
