import { tr, labelsForLanguage } from "./language.js";
import { esc, money, budget, tag } from "./controls.js";

// Only navigational destinations. No submissions or dispatch to arbitrary actions.
const actions = labelsForLanguage(() => [
  ["desk", tr("商机清单")],
  ["add", tr("分析需求")],
  ["chart", tr("收益复盘")],
  ["map", tr("能力地图")],
  ["plug", tr("渠道配置")],
  ["help", tr("快捷键与判断口径")],
]);
const recent = [];
export function seen(id) {
  if (!id || recent[0] === id) return;
  const pos = recent.indexOf(id);
  if (pos >= 0) recent.splice(pos, 1);
  recent.unshift(id);
  recent.length = Math.min(recent.length, 6);
}
export const modifier = /Mac|iPhone|iPad/.test(navigator.platform)
  ? "⌘"
  : "Ctrl+";
export function palette(show, rows) {
  if (
    !show(
      tr("查找与操作"),
      `<div class="finder"><label>${tr("搜索全库项目或操作")}<input id="command" type="text" autocomplete="off" spellcheck="false" placeholder="${tr("输入项目标题、渠道或操作")}" role="combobox" aria-autocomplete="list" aria-controls="choices" aria-expanded="true"></label>
 <small id="matches" role="status"></small><div id="choices" role="listbox" aria-label="${tr("搜索结果")}"></div><small>${tr("↑ ↓ 选择　Enter 打开　Esc 返回")}</small></div>`,
    )
  )
    return;
  const input = document.querySelector("#command"),
    box = document.querySelector("#choices");
  let pos = -1;
  function active(i, scroll = true) {
    const n = box.children.length;
    if (!n) return;
    box.children[pos]?.setAttribute("aria-selected", "false");
    pos = (i + n) % n;
    const el = box.children[pos];
    el.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", el.id);
    if (scroll) el.scrollIntoView({ block: "nearest" });
  }
  function draw() {
    const q = input.value.trim().toLowerCase();
    const choices = actions
      .filter(([, s]) => s.toLowerCase().includes(q))
      .map(([key, title]) => [key, title, tr("操作")]);
    const hits = q
      ? rows.filter((x) => (x.title + " " + x.source).toLowerCase().includes(q))
      : recent.map((id) => rows.find((r) => r.id === id)).filter(Boolean);
    const cap = 40;
    const results = hits
      .slice(0, cap)
      .map((x) => [
        x.id,
        x.title,
        (q ? tr("项目") : tr("最近查看")) + " · " + x.source,
      ]);
    const options = q ? [...choices, ...results] : [...results, ...choices];
    document.querySelector("#matches").textContent =
      hits.length > cap
        ? tr("共 {0} 个项目，显示前 {1} 项，请细化搜索", hits.length, cap)
        : options.length
          ? tr("{0} 个结果", options.length)
          : tr("没有匹配项，换一个标题或来源试试");
    input.removeAttribute("aria-activedescendant");
    box.innerHTML = options
      .map(
        ([key, title, kind], i) =>
          `<div role="option" id="opt-${i}" data-act="choose-command" data-val="${esc(key)}" aria-selected="false"><span>${esc(title)}</span><small>${esc(kind)}</small></div>`,
      )
      .join("");
    box.scrollTop = 0;
    pos = -1;
    active(0, false);
  }
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (!["ArrowUp", "ArrowDown", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Enter") {
      if (!e.repeat) box.children[pos]?.click();
      return;
    }
    active(pos + (e.key === "ArrowDown" ? 1 : -1));
  });
  draw();
  input.focus();
}
export function compactEntry(x, stage, due) {
  const a = x.analysis,
    b = a.budget,
    q = a.calc.conservative;
  const real = x.paid,
    eligible =
      q &&
      b.low &&
      !a.skip &&
      !a.stale &&
      !a.ambiguous &&
      x.stage !== "lost" &&
      x.stage !== "won";
  const hourly = real ? x.realized.hourly : eligible ? q.safe : null;
  const basis = real
    ? tr("实收")
    : hourly == null
      ? tr("待核")
      : a.confirmed
        ? tr("预留后")
        : tr("待核估算");
  const good = real ? x.realized.met : a.robust && eligible;
  const risk = real ? !x.realized.met : eligible && !q.robust;
  return `<span class="dense-line"><span><b>${esc(x.title)}</b><small>${esc(x.source)}</small></span>
 <span><b>${budget(b)}</b><small class="${risk ? "danger-text" : good ? "good-text" : ""}">${basis}${hourly == null ? "" : " " + money(hourly) + tr("/时")}</small></span>
 ${tag(due ? tr("跟进到期") : x.stage !== "open" ? stage : tr(a.lane), due ? "warn" : a.skip || risk ? "danger" : good ? "good" : "")}
 <span class="changed-price" hidden>${tr("草稿")}</span></span>`;
}

// Each slice is escaped exactly once. No replacement or guessed evidence in the source.
const types = labelsForLanguage(() => ({
  budget: [tr("预算"), "kind"],
  quantity: [tr("数量"), "scope"],
  due: [tr("期限"), "scope"],
  risk: [tr("风险"), "rights"],
}));
const pattern =
  /(?:预算|报价|整单|包干)?\s{0,4}(?:[¥￥]\s{0,4})?\d{1,10}(?:[,.]\d{1,4}){0,4}(?:\s{0,4}(?:-|到|至|~|–)\s{0,4}\d{1,10}(?:[,.]\d{1,4}){0,4})?\s{0,4}(?:万元|元|块|[wW万](?![a-zA-Z]))(?:以内|以下|以上|\/条)?|(?:[0-9一二两三四五六七八九十百]{1,8})\s{0,4}(?:份|套|张|页|条|段|期|家|个视频|天内|小时内)|(?:周|星期)[一二三四五六日天]前|每[周日月年天]|(?:今天|明天|后天|月底|本周)(?:前|交付|交稿)|(?:\d{1,2}月\d{1,2}日)(?:前|交付)?|(?:无限修改|先付押金|垫资|侵权|未授权|无授权|免费试稿|先交保证金|索要密码)|\b(?:\d{1,6}\s+(?:(?:excel|csv|pdf|short|video|product) )?(?:files?|spreadsheets?|sheets?|invoices?|contracts?|pages?|clips?|posts?|videos?|images?|photos?|stores?|slides?)|(?:by|before|due(?: on)?) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|noon)|within \d{1,4} (?:hours?|days?|weeks?)|every (?:week|month|day)|unlimited (?:free )?(?:edits|changes|revisions)|unpaid (?:test|trial)|share your password)\b/gi;
export function original(x, readOnly) {
  const t = x.text || "";
  let start = 0,
    out = "",
    n = 0;
  // Parser evidence may carry a currency prefix but no suffix, or a strict bound.
  const proof = String(x.analysis.budget.proof || "").trim();
  const exact =
    proof.length > 0 &&
    t.includes(proof) &&
    !["冲突", "未知"].includes(x.analysis.budget.kind);
  const candidates = Array.from(t.matchAll(pattern), (m) => ({
    s: m[0].trimStart(),
    i: m.index + m[0].length - m[0].trimStart().length,
  }));
  if (exact) candidates.unshift({ s: proof, i: t.indexOf(proof), price: true });
  candidates.sort((a, b) => a.i - b.i);
  for (const { s, i, price } of candidates) {
    if (i < start) continue;
    if (n++ >= 32) break;
    const key =
      price || /(元|万|块|\d\s*[wW]\b)/.test(s)
        ? "budget"
        : /(内$|前$|日$|^每|交付|交稿|^(?:due|every|by|within|before) )/i.test(
              s,
            )
          ? "due"
          : /[份套张页条段期家]$|视频$|^\d+ [a-z]/i.test(s)
            ? "quantity"
            : "risk";
    if (
      key === "risk" &&
      /(?:\b(?:not|no|without)\b|无需|不用|不必|不需(?:要)?|不接受|拒绝|不要求|不支持|不含|禁止|没有)(?:任何|提供|进行|先|做|支付)?\s*$/.test(
        t.slice(Math.max(0, i - 14), i),
      )
    )
      continue;
    const [label, field] = types[key];
    const evidence = key === "budget" ? x.facts.budget?.proof : x.facts[field];
    const verified = !!(
      key === "budget" &&
      price &&
      evidence === s &&
      x.analysis.confirmed
    );
    const hint =
      label +
      (verified ? tr(" · 已核实") : "") +
      (readOnly ? "" : tr(" · 查看并复核"));
    const mark = `<mark class="e-${key}${verified ? " verified" : ""}">${esc(s)}</mark>`;
    out +=
      esc(t.slice(start, i)) +
      (readOnly
        ? mark
        : `<button class="inline-mark" type="button" title="${hint}" aria-label="${hint} ${esc(s)}" data-act="evidence" data-val="${field}">${mark}</button>`);
    start = i + s.length;
  }
  return (out + esc(t.slice(start))).replaceAll("[已隐藏]", tr("[已隐藏]"));
}
