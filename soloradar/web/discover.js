import { tr, labelsForLanguage } from "./language.js";
import {
  esc,
  icon,
  btn,
  tag,
  submit,
  money,
  select,
  num,
  field,
  note,
} from "./controls.js";
const describe = (f) =>
  [
    f.hours + tr(" 小时"),
    f.priced || f.minimum || f.maximum ? tr("有整单下界") : "",
    f.minimum ? tr("下界 ≥ ") + money(f.minimum) : "",
    f.maximum ? tr("上界 ≤ ") + money(f.maximum) : "",
    f.include.length
      ? (f.mode === "all" ? tr("包含全部 ") : tr("包含任一 ")) +
        f.include.join(tr("、"))
      : "",
    f.exclude.length ? tr("排除 ") + f.exclude.join(tr("、")) : "",
    f.regions.join(" / "),
    { zh: tr("中文"), en: tr("英文") }[f.language],
  ]
    .filter(Boolean)
    .map((t) => `<span>${esc(t)}</span>`)
    .join("");
const labels = labelsForLanguage(() => ({
  budget: tr("预算"),
  regions: tr("地区"),
  unverified: tr("旧记录缺来源字段，无法判断"),
  language: tr("语言"),
  include: tr("未含目标词"),
  exclude: tr("命中排除词"),
}));
const hoursName = (h) => h + tr(" 小时");
const parts = (v) => v?.join(tr("，")) || "";
const specList = labelsForLanguage(() => ({
  items: tr("列表路径"),
  title: tr("标题"),
  url: tr("原帖链接"),
  published: tr("原始发布时间"),
  text: tr("正文"),
  language: tr("语言"),
  region: tr("地区"),
  budget: tr("整单人民币预算"),
}));
// A pull can be partial, empty or blocked. Only a readable page can have zero matches.
const pulledAt = (t) => (t.cutoff || t.at || "").slice(5, 16).replace("T", " ");
const recent = (d, s) =>
  d.pulls.filter(
    (t) =>
      !t.sample && !t.dry && t.origin !== "simulated" && t.sourceKey === s.key,
  );
const current = (receipts, s) =>
  receipts.filter(
    (t) =>
      ["public", "skipped"].includes(t.origin) &&
      t.sourceRevision === s.revision,
  );

// The recent log is finite. No receipt means unknown, even if an older
// configuration for the same source name worked before.
function coverage(d) {
  const enabled = d.plugins.filter((s) => s.enabled);
  const full = [],
    partial = [],
    blocked = [],
    unknown = [],
    empty = [];
  for (const s of enabled) {
    const [last] = current(recent(d, s), s);
    if (!last) unknown.push(s);
    else if (last.status === "部分") partial.push(s);
    else if (last.status === "未覆盖") blocked.push(s);
    else if (last.status === "当前页为空") empty.push(s);
    else if (last.status === "已读当前页") full.push(s);
    else unknown.push(s);
  }
  const names = (title, group) =>
    group.length
      ? `<span>${tr(
          "{0} {1} 个 · {2}{3}",
          title,
          group.length,
          esc(
            group
              .slice(0, 3)
              .map((s) => s.name)
              .join(tr("、")),
          ),
          group.length > 3 ? tr("等") : "",
        )}</span>`
      : "";
  const count = enabled.length;
  const headline = d.demo
    ? tr("演示不联网，尚未核实渠道覆盖")
    : !count
      ? tr("尚未启用公开入口")
      : unknown.length === count
        ? tr("{0} 个入口暂无当前版本的正式回执", count)
        : tr(
            "{0} 个已启用入口，{1} 个完整读取当前页",
            count,
            full.length + empty.length,
          );
  const alerts =
    names(tr("未覆盖"), blocked) +
    names(tr("部分覆盖"), partial) +
    names(tr("当前页为空"), empty) +
    (unknown.length < count ? names(tr("待验证"), unknown) : "");
  const detail = d.demo
    ? tr("可用合成样本预览字段映射。测试结果不计入正式回执。")
    : !count
      ? tr("可以恢复已停用的入口，或从模板添加渠道。")
      : tr(
          "从最近 30 条记录中取各入口当前版本的最新正式回执。仅读一页，未覆盖不算零匹配。",
        );
  return `<section class="paper channel-coverage"><div>
    <h2>${headline}</h2>
    ${!d.demo && alerts ? `<p class="coverage-alert">${alerts}</p>` : ""}
    <p>${detail}</p>
    </div>${btn("sr-template-report", tr("可用性与回款"), "link", "chart")}</section>`;
}
function resultLabel(t) {
  if (t.status === "未覆盖") return [tr("未覆盖"), "danger"];
  if (t.status === "当前页为空") return [tr("当前页为空"), "warn"];
  if (t.status === "部分") return [tr("部分覆盖"), "warn"];
  return [t.found ? tr("已读当前页") : tr("当前页零匹配"), "good"];
}

function repeatRate(x) {
  const n = x.added + x.duplicates;
  return n
    ? ((100 * x.duplicates) / n).toFixed(1).replace(/\.0$/, "") + "%"
    : "—";
}
function activity(d, s, full = false) {
  const receipts = recent(d, s);
  const rows = current(receipts, s);
  const prior = receipts.length > rows.length;
  const hint = prior
    ? `<small class="channel-idle">${tr("另有历史回执，未计入当前入口版本")}</small>`
    : "";
  if (!rows.length && prior)
    return `<small class="channel-idle">${tr("近期仅有历史回执 · 当前版本待验证")}</small>`;
  if (!rows.length)
    return full || d.demo
      ? ""
      : `<small class="channel-idle">${tr("近期无拉取记录")}</small>`;
  const t = rows[0],
    [label, tone] = resultLabel(t);
  const time = esc(pulledAt(t));
  if (!full) {
    const status =
      t.status === "未覆盖"
        ? esc(t.message)
        : tr(
            "读 {0} · 新增 {1} · 重复 {2}{3}",
            t.read,
            t.added,
            repeatRate(t),
            t.invalid ? tr(" · 缺失 ") + t.invalid : "",
          );
    return `<span class="channel-pulse"><span class="channel-status ${tone}">${label}</span><small>${time} · ${status}</small></span>${hint}`;
  }
  const success = rows.find(
    (x) => x.status === "已读当前页" || x.status === "当前页为空",
  );
  return `<details class="channel-history-panel"><summary>${tr("渠道健康 · {0} · {1}", label, time)}</summary>
 <p class="meta">${tr("{0}。按北京时间显示最近 30 条全局拉取中的本渠道记录，最多展示 5 次。", success ? tr("最近完整读取一页 ") + esc(pulledAt(success)) : tr("近期没有完整读取一页的记录"))}</p>${hint}
 ${rows
   .slice(0, 5)
   .map((x) => {
     const readable = x.status !== "未覆盖";
     const figures = [
       [tr("读取"), x.read],
       [tr("命中"), x.found],
       [tr("新增"), x.added],
       [tr("重复"), x.duplicates],
       [tr("重复率"), repeatRate(x)],
       [tr("缺字段或链接不符"), x.invalid],
     ];
     return `<div class="channel-attempt">
    <div class="bar">${tag(...resultLabel(x))}<span>${tr("{0} · 近 {1} 小时", esc(pulledAt(x)), x.hours || 24)}</span></div>
    ${
      readable
        ? `<dl>${figures.map(([name, val]) => `<div><dt>${name}</dt><dd>${esc(val ?? "—")}</dd></div>`).join("")}</dl>`
        : `<p class="danger-text">${tr("未能确认结果{0}", x.invalid ? tr("，缺字段或链接不符 ") + x.invalid + tr(" 条") : "")}</p>`
    }
    <small>${esc(x.strategy || tr("最新委托"))} · ${x.remote ? tr("源端搜索") : tr("固定入口")}${readable ? tr(" · 窗外 ") + x.outside + tr(" · 筛除 ") + (x.filtered || 0) : ""}</small>
    <p class="meta">${readable ? tr("覆盖范围") : tr("未覆盖原因")}　${esc(x.message)}</p></div>`;
   })
   .join("")}
  <small>${tr("重复率 = 重复 ÷（新增 + 重复）。没有可入库条目时显示「—」。单页结果无法代表全站。")}</small></details>`;
}

function trail() {
  return `<div class="channel-trail" role="group" aria-label="${tr("渠道配置步骤")}">
 ${[tr("来源"), tr("映射"), tr("预览"), tr("确认")].map((label, i) => `<button type="button" data-act="sr-guide" data-val="${i}" ${i === 0 ? 'aria-current="step"' : ""}><span>${i + 1}</span>${label}</button>`).join("")}</div>`;
}
export function channelConfirmation(c, mode) {
  const target = new URL(c.url);
  const fields =
    c.kind === "json"
      ? `<p>${tr("列表 {0} · 标题 {1} · 链接 {2} · 首发 {3}", esc(c.fields.items || tr("根数组")), esc(c.fields.title), esc(c.fields.url), esc(c.fields.published))}</p>`
      : "";
  return `<section class="channel-confirm" tabindex="-1"><h3>${tr("核对并保存")}</h3>
 <p>${esc(c.name || target.hostname)} · ${c.kind === "json" ? "JSON API" : "RSS / Atom"} · ${c.url.includes("{query}") ? tr("源端搜索") : tr("固定入口")}</p>
 <p>${tr("读取 {0} · 原帖 {1}", esc(target.hostname), esc(c.postHost || target.hostname))}</p>${fields}
 ${
   c.kind === "json"
     ? `<details><summary>${tr("其余字段映射")}</summary>${Object.keys(specList)
         .slice(4)
         .map(
           (k) => `<p>${specList[k]}　${esc(c.fields[k] || tr("未映射"))}</p>`,
         )
         .join("")}</details>`
     : ""
 }
 <p class="meta">${tr("{0}。保存只登记配置，不保存样本。选择渠道并主动拉取才会入库。", esc(mode))}</p></section>`;
}

function strategyControl(r) {
  const presets = Object.values(r.plans);
  if (presets.length > 3)
    return `<div class="strategy-choice">${icon("filter")}${select("strategy", tr("当前策略"), Object.fromEntries(presets.map((p) => [p.id, p.name])), r.selected)}</div>`;
  return `<div class="quick-strategy" role="group" aria-label="${tr("当前策略")}">${presets.map((p) => `<button type="button" data-act="sr-switch-plan" data-val="${esc(p.id)}" aria-pressed="${p.id === r.selected}">${icon({ recent: "clock", priced: "target", remote: "external" }[p.id])}${esc(p.name)}</button>`).join("")}</div>`;
}
// Tab memory only. A different address, mapping, name or disabled source
// invalidates the user's selection, even when the identifier is reused.
const chosen = new Map();
const signature = (d, s) =>
  JSON.stringify(d.radar.channels[s.key] || [s.host, s.name]);

export function rememberChannels(d, keys) {
  chosen.clear();
  for (const s of d.plugins)
    if (!d.demo && s.enabled && keys.has(s.key))
      chosen.set(s.key, signature(d, s));
}
export function selectionLabels(n, available) {
  return [
    n ? tr("拉取已选 ") + n + tr(" 个渠道") : tr("拉取所选渠道"),
    n && n === available ? tr("取消全选") : tr("全选已启用"),
  ];
}

export function controls(d) {
  const available = d.plugins.filter((s) => !d.demo && s.enabled);
  const keep = available.filter((s) => chosen.get(s.key) === signature(d, s));
  rememberChannels(d, new Set(keep.map((s) => s.key)));
  const [pullLabel, toggleLabel] = selectionLabels(
    keep.length,
    available.length,
  );
  const r = d.radar,
    filter = r.plans[r.selected];
  const custom =
    Object.hasOwn(r.plans, r.selected) && r.selected.startsWith("plan_");
  return `${coverage(d)}
 <div class="split channel-grid">
 <section class="paper sources">
 <div class="bar"><h2>${tr("拉取公开入口")}</h2>
 <div class="row">${custom ? btn("sr-plan", tr("编辑策略"), "link", "edit", filter.id) : ""}${btn("sr-plan", tr("新策略"), "link", "plus")}</div></div>
 <div class="discover-control">${strategyControl(r)}
 <div class="rule-tags">${describe(filter)}</div>
 <p class="meta">${tr("{0}按首发时间和以上条件在本机筛选。", filter.query ? tr("只向带搜索参数的渠道发送「") + esc(filter.query) + "」。" : tr("仅读取固定入口。"))}</p></div>
 <form id="pull">${d.plugins
   .map(
     (s) => `<div class="source-row ${s.enabled ? "" : "stopped"}">
 <label class="toggle source"><input type="checkbox" name="channel" value="${esc(s.key)}" ${chosen.has(s.key) ? "checked" : ""} ${d.demo || !s.enabled ? "disabled" : ""}>
 <span><b>${esc(s.name)}</b> ${!s.enabled ? `<small>${tr("已停用")}</small>` : s.search ? tag(filter.query ? tr("源端搜索") : tr("缺搜索词"), filter.query ? "tint" : "warn") : ""}
 <small>${esc(s.note)}</small>${activity(d, s)}</span></label>
 <button type="button" aria-label="${tr("管理 {0}", esc(s.name))}" title="${tr("查看渠道健康与设置")}" data-act="sr-channel" data-val="${esc(s.key)}" class="quiet">${icon("sliders")}</button></div>`,
   )
   .join("")}
 ${d.demo ? "" : `<div class="bar run-actions">${submit(pullLabel)}${btn("sr-select", toggleLabel, "link")}</div>`}
 </form>
 <p class="meta">${tr("点入口右侧设置查看覆盖时间与异常原因，时间按北京时间显示。遇登录或验证即停止读取。")}</p></section>
 <div class="channel-options"><section class="paper"><h2>${tr("接入新渠道")}</h2>
 <p>${tr("用向导配置 RSS、Atom 或 JSON，也可导入已有模板。")}</p>
 <div class="channel-tools">${btn("sr-channel", tr("添加渠道"), "", "plus")}${btn("sr-template-shelf", tr("渠道模板"), "link", "layers")}</div></section>`;
}
export function flow(t, firstLabel = tr("读到")) {
  const rows = [
    [firstLabel, t.read],
    [
      tr("近 ") + hoursName(t.hours || 24),
      Math.max(0, t.read - t.outside - t.invalid),
    ],
    [tr("符合条件"), t.found],
  ];
  if (!t.sample && !t.dry) rows.push([tr("新入库"), t.added]);
  return `<div class="receipt-graph">${rows.map(([k, n]) => `<div><small>${esc(k)}</small><strong>${n}</strong></div>`).join(icon("arrowRight"))}</div>`;
}
export function receipt(t) {
  let why = Object.entries(t.filters || {}).map(
    ([k, v]) => labels[k] + " " + v,
  );
  if (t.outside) why.unshift(tr("窗外 ") + t.outside);
  if (t.invalid) why.push(tr("缺字段或链接不符 ") + t.invalid);
  if (t.duplicates) why.push(tr("重复 ") + t.duplicates);
  return `<section class="receipt"><div class="bar"><b>${esc(t.source)} · ${t.sample ? tr("本机样本") : t.dry ? tr("测试读取") : esc(t.strategy || tr("最新委托"))}</b>${tag(tr(t.status), t.status === "已读当前页" ? "" : t.status === "未覆盖" ? "danger" : "warn")}</div>
 ${t.status === "未覆盖" ? "" : flow(t)}
 <p class="meta">${t.status === "未覆盖" ? tr("无法确认结果。") : t.status === "部分" ? tr("仅部分覆盖，未读范围未知。") : t.status === "已读当前页" && !t.found ? tr("当前页零匹配。") : ""} ${esc(t.message)}${t.remote ? tr(" · 已使用源端搜索") : ""}</p>
 ${why.length ? `<p class="meta">${esc(why.join("　"))}</p>` : ""}
 ${t.examples?.length ? `<h4>${tr("命中预览 · 最多 3 项")}</h4>` : ""}
 ${(t.examples || []).map((v) => `<p class="sample-row">${esc(v.title)}<small>${tr("首发 {0}", esc(v.published.slice(5, 16).replace("T", " ")))}</small></p>`).join("")}
 </section>`;
}

export function previewResult(r) {
  const why = Object.entries(r.filters).map(([k, v]) => labels[k] + " " + v);
  if (r.invalid) why.unshift(tr("无首发时间 ") + r.invalid);
  if (r.outside) why.unshift(tr("时间窗外 ") + r.outside);
  return `${flow(r, tr("清单样本"))}
 ${why.length ? `<p class="meta">${esc(why.join("　"))}</p>` : ""}
 ${r.examples.length ? `<div class="sample-titles">${r.examples.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : `<p class="meta">${tr("已有清单暂无匹配，可放宽筛选或时间范围。")}</p>`}
 <p class="meta">${tr("取最近录入的最多 200 条原文，含归档和排除项。地区、语言优先沿用来源字段，缺失时按文本判断，旧记录不足时单列。未执行搜索。")}</p>`;
}

function manage(kind, id, paused, custom) {
  if (!id) return "";
  return `<div class="manage">${btn("sr-switch-" + kind, paused ? tr("恢复启用") : tr("停用") + (kind === "channel" ? tr("渠道") : tr("方向")), "link", "", id)}
 ${custom ? btn("sr-remove-" + kind, tr("删除"), "link remove-link", "", id) : ""}</div>`;
}
export function channelForm(d, key) {
  const s = d.plugins.find((p) => p.key === key);
  const r = d.radar,
    c = r.channels[key] || { kind: "feed" };
  const builtin = !!s && !s.custom;
  const fields = c.kind === "json" ? c.fields : r.fields;
  const demo = d.demo;
  const plan = r.plans[r.selected];
  return `<form class="sr-editor" id="channel-edit" data-key="${key}">
 ${s ? activity(d, s, true) : ""}${builtin ? "" : trail()}
 ${
   builtin
     ? `<p class="introline">${esc(s.note)}</p><p class="meta">${tr("{0} · 内置入口，地址与读取规则固定。", esc(s.host))}</p>`
     : `
 <div class="bar editor-head"><span class="step-label">${tr("选择来源")}</span>${!s ? btn("sr-example", tr("试用合成样本"), "link", "paste") : ""}</div>
 <div class="source-type" role="group" aria-label="${tr("选择来源类型")}">${[
   ["feed", "RSS / Atom"],
   ["json", "JSON API"],
 ]
   .map(
     ([k, l]) =>
       `<label><input type="radio" name="format" value="${k}" ${c.kind === k ? "checked" : ""}>${l}</label>`,
   )
   .join("")}</div>
 ${field("url", tr("公开入口地址"), c.url, 'required type="url" maxlength="900" placeholder="https://example.com/jobs.xml"')}
 <p class="meta">${tr("可先仅用脱敏样本试映射。保存前请填写 HTTPS 公开地址，不要附凭据。源端搜索可用")} <code>?q={query}</code>。</p>
 <div class="fields">${field("name", tr("显示名称（选填）"), c.name, `maxlength="40" placeholder="${tr("默认使用域名")}"`)}${field("postHost", tr("原帖域名（选填）"), c.postHost, `placeholder="${tr("默认同入口域名")}" maxlength="253"`)}</div>
 <p class="feed-path meta" tabindex="-1" ${c.kind === "json" ? "hidden" : ""}>${tr("RSS 与 Atom 自动读取标题、原帖与首发时间，无需设置映射。")}</p>
 <details class="mapping" ${c.kind === "json" ? "" : "hidden"}><summary>${tr("字段映射 · 先用默认值或按样本推断")}</summary><p class="meta">${tr("可用 data.items 或 author.name。根数组的列表路径留空。首发时间须含时区，支持 Unix 秒或毫秒。只有明确的整单人民币总额才映射到预算。")}</p>
 <div class="fields">${Object.entries(specList)
   .map(([k, l]) =>
     field(
       "field_" + k,
       l,
       fields[k] || "",
       `maxlength="120" placeholder="${esc(r.fields[k] || tr("不使用"))}"`,
     ),
   )
   .join("")}</div></details>`
 }
 <h3 class="step-label">${builtin ? tr("测试读取") : tr("预览读取结果")}</h3><p class="meta">${tr("按「{0}」检查，不写入商机。{1}", esc(plan.name), plan.query ? tr("仅带搜索参数的渠道会收到「") + esc(plan.query) + "」。" : "")}</p>
 <details class="sample-area" ${demo ? "open" : ""}><summary>${tr("粘贴脱敏样本，在本机校验")}</summary>
 <label>${tr("响应样本")}<textarea name="sample" rows="4" maxlength="150000" placeholder="${tr("粘贴 RSS、Atom 或 JSON 响应")}"></textarea></label>
 ${btn("sr-probe-sample", tr("校验样本"), "", "check")}</details>
 ${demo ? "" : btn("sr-probe", tr("测试公开入口"), "", "test")}
 <div id="source-response" role="status" aria-label="${tr("结果预览")}" tabindex="-1"></div>
 ${builtin ? "" : `<div id="channel-review"></div><p id="channel-guidance" class="meta">${tr("预览确认读取效果，也可先核对配置，稍后测试。")}</p>`}
 <div class="editor-foot">${builtin ? btn("close", tr("完成")) : `${btn("sr-check-config", tr("仅核对设置"), "link")}<button type="submit" class="primary" disabled>${tr("确认保存渠道")}</button>`}${manage("channel", key, !s?.enabled, !builtin)}</div></form>`;
}
export function planForm(d, key) {
  const r = d.radar,
    p = r.plans[key || r.selected];
  return `<form class="sr-editor" id="plan-edit" data-key="${key}">
 <p class="introline">${tr("保存后用于下一次拉取，不改变已有商机。")}</p>
 <div class="fields">${field("name", tr("策略名称"), key ? p.name : "", `required maxlength="32" placeholder="${tr("如 华东远程设计")}"`)}${field("hours", tr("近几小时"), p.hours, 'type="number" step="1" min="1" max="720" required')}</div>
 <div class="preset-row">${[12, 24, 72, 168].map((n) => btn("sr-hours", hoursName(n), "", "clock", n)).join("")}</div>
 <h3 class="section-label">${tr("{0}仅在本机筛选", icon("filter"))}</h3>
 <p class="meta">${tr("用逗号分开多个词。没有要求的条件留空。")}</p>
 <div class="fields">${field("include", tr("关键词"), parts(p.include), `placeholder="${tr("对账，报表，库存")}"`)}${select("mode", tr("命中方式"), { any: tr("包含任一词"), all: tr("包含全部词") }, p.mode)}
 ${field("exclude", tr("排除词"), parts(p.exclude), `placeholder="${tr("全职，已结单")}"`)}${field("regions", tr("地区命中词"), parts(p.regions), `placeholder="${tr("上海，杭州，远程")}"`)}
 ${select("language", tr("语言"), { any: tr("不限"), zh: tr("中文"), en: tr("英文") }, p.language)}
 <label class="toggle"><input type="checkbox" name="priced" ${p.priced ? "checked" : ""}>${tr("仅看有整单预算下界")}</label>
 ${num("minimum", tr("最低下界（元）"), p.minimum || "", false)}${num("maximum", tr("最高上界（元）"), p.maximum || "", false)}</div>
 <p class="meta">${tr("设定金额后，单价、预算未知及只有上限的需求将被过滤。地区按原文字词或映射值匹配。")}</p>
 <details class="search-terms" ${p.query ? "open" : ""}><summary>${tr("源端搜索 · 可选")}</summary>
 ${field("query", tr("发送给搜索接口的词"), p.query, `maxlength="64" placeholder="${tr("例如 播客后期")}"`)}
 <p class="meta">${tr("仅带")} <code>{query}</code> ${tr("的渠道会收到该词。固定入口不收到筛选词。不要填写个人信息。")}</p></details>
 ${d.items.length ? `<div class="local-rehearsal"><div class="bar"><b>${tr("用已有清单预演")}</b>${btn("sr-rehearse", tr("预演筛选"), "link", "test")}</div><div id="plan-feedback" role="status"><p class="meta">${tr("只对本机原文试筛，不联网、不保存。")}</p></div></div>` : ""}
 <div class="editor-foot">${submit(tr("保存并使用"))}${key ? btn("sr-remove-plan", tr("删除策略"), "link remove-link", "", key) : ""}</div></form>`;
}

export function serviceForm(d, key) {
  const s = d.services[key] || {},
    locked = key && !s.custom;
  const paused = d.radar.paused.includes(key);
  return `<form class="sr-editor" id="service-edit" data-key="${key}">
 <p class="introline">${locked ? tr("内置方向可暂停自动识别。工具和实测样件在能力地图维护。") : tr("按交付物识别新增需求。工时用于预填，改动仅对新委托生效。")}</p>
 ${
   locked
     ? `<div class="offline-slab">${icon("layers")}<div><b>${esc(s.name)}</b><p>${esc(s.accept)}</p></div></div>`
     : `
 ${field("name", tr("交付方向"), s.name, `required maxlength="32" placeholder="${tr("如 播客后期")}"`)}
 <p class="meta">${tr("核心词用于识别交付，辅助词只增强已有匹配。排除表达会跳过此方向。")}</p>
 ${field("words", tr("核心识别词（逗号分隔）"), parts(s.words), `required maxlength="980" placeholder="${tr("播客，去杂音，音频剪辑")}"`)}
 <details><summary>${tr("匹配优先级与排除表达")}</summary>
 ${field("support", tr("辅助词"), parts(s.support), `maxlength="980" placeholder="${tr("降噪、混音")}"`)}
 ${field("exclusions", tr("排除表达"), parts(s.exclusions), `maxlength="980" placeholder="${tr("不做后期、无需混音")}"`)}
 ${field("priority", tr("优先级（−50 到 50，越大越优先）"), s.priority ?? 0, 'required type="number" min="-50" max="50" step="1"')}
 </details>
 <div class="fields tri">${num("production", tr("制作（小时）"), s.production ?? 4, true, 0.01, 5000)}${num("rework", tr("返工（小时）"), s.rework ?? 1, true, 0, 10000)}${num("cost", tr("直接成本（元）"), s.cost ?? 0)}</div>
 <p class="service-total" id="service-total" role="status"></p>
 <details ${key ? "open" : ""}><summary>${tr("工具、问询与验收建议")}</summary>
 ${field("tools", tr("可用工具"), s.tools, `maxlength="180" placeholder="${tr("如 音频编辑器")}"`)}
 ${field("question", tr("向买方确认"), s.question, `maxlength="170" placeholder="${tr("有可试听的授权片段吗？")}"`)}
 ${field("accept", tr("验收标准"), s.accept, `maxlength="180" placeholder="${tr("如 按时间轴试听，核对噪声与响度")}"`)}</details>`
 }
 ${key ? note(tr("停用仅影响后续自动识别，旧版报价、样件和历史记录会保留。")) : ""}
 <div class="editor-foot">${locked ? btn("close", tr("完成")) : submit(key ? tr("保存方向") : tr("添加方向"))}${manage("service", key, paused, !locked)}</div></form>`;
}
