import { english, tr } from "./language.js";
import { esc, icon, btn, money, hoursText, tag } from "./controls.js";

// Use complete, escaped slices of the original. Highlights never become facts.
export function markedBrief(value) {
  const parts = String(value ?? "").split(
    /(\b(?:CNY|RMB|CN¥)\s*\d[\d,.]*(?:\s*[-–—]\s*[\d,.]+)?|\b(?:\d+ (?:files?|days?|hours?|weeks?|reports?|videos?|edits?|revisions?)|by (?:Friday|Monday|Tuesday|Wednesday|Thursday|Saturday|Sunday)|every (?:day|week|month))\b|(?:[0-9一二两三四五六七八九十百]+)\s*(?:份|套|张|页|条|段|期|天内|小时内)|(?:周|星期)[一二三四五六日天]前|每[周日月年天]|(?:预算|报价|整单|包干)\s*[¥￥]?\s*[\d,.]+(?:\s*(?:-|到|至|~)\s*[\d,.]+)?\s*(?:万元|元|块)(?:以内|以下|以上)?)/gi,
  );
  return parts
    .map((s, i) => (i % 2 && i < 13 ? `<mark>${esc(s)}</mark>` : esc(s)))
    .join("")
    .replaceAll("[已隐藏]", tr("[已隐藏]"));
}
export function skillHint(s, group) {
  const questions = group.filter((r) => r.analysis.lane === "优先询问").length,
    paid = group.filter((r) => r.paid).length;
  const counts = [
    questions && questions + tr(" 待问"),
    paid && paid + tr(" 已结算"),
  ].filter(Boolean);
  if (counts.length) return esc(counts.join(" · "));
  if (group.length)
    return english && group.length === 1
      ? "1 record"
      : group.length + tr(" 条记录");
  const examples = (
    s.words ||
    s.examples?.split("|") ||
    s.niches?.split("|") ||
    []
  )
    .slice(0, 2)
    .join(" · ");
  return esc(examples);
}
export function checklist(a) {
  if (!a.issues.length) return "";
  const groups = [
    ["买方", tr("向买方确认")],
    ["本人", tr("自己核对")],
  ];
  return `<section class="check-gaps"><h4>${tr("报价前还需确认 · {0} 项", a.issues.length)}</h4>${groups
    .map(([k, t]) => {
      const list = a.issues.filter((i) => i.owner === k);
      return list.length
        ? `<div class="issue-row"><small>${esc(t)}</small><div class="row">${list.map((i) => `<button type="button" data-act="issue" data-val="${esc(i.code)}" class="chip" title="${esc(i.reason)}" aria-description="${esc(i.reason)}">${esc(i.label)}</button>`).join("")}</div></div>`
        : "";
    })
    .join("")}</section>`;
}

export function welcome(d, part = "intro") {
  if (d.profile.configured || !d.radar.welcome) return "";
  if (part === "trial")
    return `<div class="welcome-trial">
   ${btn("welcome-preview", tr("保存设置并试分析"), "", "spark")}
   <small>${tr("只保存上面的设置，需求由你决定是否入库。")}</small>
   </div>`;
  const step = (index, label) =>
    `<button type="button" data-act="sr-start" data-val="${index}" ${index === 1 ? 'aria-current="step"' : ""}><span>${index}</span>${label}</button>`;
  return `<section class="start-here"><div class="start-symbol" aria-hidden="true">${icon("target")}</div>
  <div class="start-plan"><h1>${tr("你愿意接哪类项目？")}</h1><p>${tr("先选一项会做的，稍后可补样件。本机分析无需密钥。")}</p>
  <div class="start-route" role="group" aria-label="${tr("首次使用步骤")}">${step(1, tr("选方向"))}${step(2, tr("核目标"))}${step(3, tr("试分析"))}</div></div>
  <div class="start-actions">${btn("try-sample", tr("先看示例"), "", "paste")}${btn("lib-home", tr("行业包"), "link", "layers")}${btn("sr-model", tr("可选 AI"), "link", "spark")}</div></section>`;
}

export function earnings(g, goal) {
  if (!g.settled) return "";
  const max = Math.max(goal, g.allHourly, g.hourly, 1);
  const bar = (label, n, over) => {
    const pct = (x) => Math.max(0, (x / max) * 100).toFixed(2) + "%";
    return `<div class="rate-line"><span>${label}</span><svg aria-hidden="true" height="24" width="100%">
    <rect x="0" width="100%" y="7" height="10" rx="3" class="track"/>
    <rect x="0" width="${pct(n)}" y="7" height="10" rx="3" class="${over ? "earned" : "short"}"/>
    <line x1="${pct(goal)}" x2="${pct(goal)}" y1="2" y2="22" stroke-width="2" class="goal"/></svg>
    <b class="${over ? "good-text" : "danger-text"}">${money(n)}<small>${over ? tr("达标") : tr("未达标")}</small></b></div>`;
  };
  return `<div class="earnings-compare"><div class="bar"><strong>${tr("找单时间对净时薪的影响")}</strong><span class="meta">${tr("当前目标 {0}/小时", money(goal))}</span></div>
 ${bar(tr("项目内"), g.hourly, g.meetsTarget)}${bar(tr("含额外找单"), g.allHourly, g.allMeetsTarget)}
 <div class="rate-caption"><small>${tr("{0} 项已结算 · 项目投入 {1} · {2}{3}", g.settled, hoursText(g.hours), g.extra ? tr("另花 ") + hoursText(g.extra) + tr(" 找单，两种时薪相差 ") + money(g.hourlyDifference) : tr("尚未登记额外找单时间，两种时薪相同"), (g.hourly === goal && !g.meetsTarget) || (g.allHourly === goal && !g.allMeetsTarget) ? tr("。按未四舍五入的值判断，略低于目标。") : "")}</small>${btn("extra-time", g.extra ? tr("修改找单工时") : tr("登记找单工时"), "link", "edit")}</div></div>`;
}

export function serviceTools(s, d) {
  const stopped = d.radar.paused.includes(s.id);
  return `<button type="button" class="quiet service-tool" aria-label="${tr("管理 {0}", esc(s.name))}" title="${tr("设置方向与识别词")}" data-act="sr-service" data-val="${s.id}">${icon("sliders")}</button>
 ${stopped ? tag(tr("停用自动识别"), "warn") : ""}`;
}
