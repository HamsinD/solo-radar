import { english, tr, labelsForLanguage } from "./language.js";
// Human-readable history and three-way conflict comparison. Escape every local,
// imported and persisted value. Raw snapshots are opt-in and never merged.
import { esc, btn, note, money } from "./controls.js";
const labels = labelsForLanguage(() => ({
  id: tr("项目号"),
  worklog: tr("工时账本"),
  workTimer: tr("计时器"),
  seconds: tr("耗时（秒）"),
  micros: tr("暂停余数（微秒）"),
  workKind: tr("工作类型"),
  workDate: tr("工作日期"),
  started: tr("开始"),
  workId: tr("工时编号"),
  via: tr("录入方式"),
  extras: tr("已确认增项"),
  originalAmount: tr("初始约定"),
  extraId: tr("增项编号"),
  amendment: tr("增项"),
  v: tr("版本"),
  source: tr("渠道"),
  url: tr("原帖"),
  text: tr("需求原文"),
  title: tr("标题"),
  published: tr("首发时间"),
  created: tr("录入时间"),
  updated: tr("修改时间"),
  stage: tr("进展"),
  op: tr("操作"),
  note: tr("个人备忘"),
  next: tr("下次跟进"),
  quotes: tr("已发报价"),
  replied: tr("回复时间"),
  contacted: tr("联系时间"),
  reply: tr("买方回复"),
  paid: tr("结算"),
  sale: tr("成交"),
  loss: tr("未成交原因"),
  price: tr("拟价（元）"),
  on: tr("回款日期"),
  amount: tr("金额（元）"),
  reason: tr("依据"),
  difference: tr("实收差额说明"),
  direct: tr("未关联原因"),
  customer: tr("客户类别"),
  whole: tr("整单追加底线"),
  minimum: tr("增项底线"),
  total: tr("合计"),
  risk: tr("低于目标"),
  quote: tr("关联报价版本"),
  at: tr("记录时间"),
  ready: tr("报价条件齐备"),
  robust: tr("保守达标"),
  plan: tr("试算"),
  basis: tr("测算依据"),
  reserve: tr("预留工时"),
  rework: tr("返工工时"),
  production: tr("制作工时"),
  meeting: tr("沟通验收工时"),
  acquisition: tr("获客工时"),
  cost: tr("成本"),
  fee: tr("扣费率（%）"),
  target: tr("目标净时薪"),
  factor: tr("制作系数"),
  origin: tr("制作基准"),
  n: tr("样本数"),
  hours: tr("累计工时"),
  extra: tr("额外找单"),
  memo: tr("备忘"),
  profile: tr("能力设置"),
  skills: tr("交付能力"),
  enabled: tr("已启用"),
  configured: tr("已配置"),
  status: tr("样件状态"),
  sample: tr("样件与限制"),
  tools: tr("工具"),
  auto: tr("自动校准"),
  facts: tr("证据"),
  verdicts: tr("复核状态"),
  scope: tr("范围与交期"),
  role: tr("买方状态"),
  buyer: tr("买方依据"),
  rights: tr("授权"),
  accept: tr("验收"),
  pilot: tr("试做"),
  service: tr("交付方向"),
  niche: tr("细分场景"),
  budget: tr("预算"),
  kind: tr("计价方式"),
  proof: tr("计价依据"),
  low: tr("定额或下界"),
  high: tr("上限或上界"),
  strict: tr("不含上限端点"),
  confirmActive: tr("已确认有效"),
  confirmReason: tr("本次核实依据"),
  verifiedAt: tr("最后核实时间"),
  verifiedWhy: tr("核实依据"),
}));
const name = (key, d) =>
  key
    .split(/[./]/)
    .map(
      (k) =>
        d.services[k]?.name ||
        labels[k] ||
        labels[k.replace(/^review_/, "")] ||
        (/^\d+$/.test(k)
          ? english
            ? "v" + (+k + 1)
            : tr("第 ") + (+k + 1) + tr(" 版")
          : k),
    )
    .join(" · ");
function values(row, d) {
  const result = new Map();
  function walk(x, key) {
    if (x && typeof x === "object") {
      for (const [k, v] of Object.entries(x)) {
        if (
          [
            "analysis",
            "realized",
            "workSummary",
            "possibleSample",
            "token",
            "paired",
          ].includes(k)
        )
          continue;
        walk(v, key ? key + "." + k : k);
      }
    } else if (x != null && x !== "") {
      const value =
        typeof x === "boolean"
          ? x
            ? tr("是")
            : tr("否")
          : key.endsWith("workKind")
            ? {
                production: tr("制作"),
                rework: tr("返工"),
                meeting: tr("沟通"),
                acquisition: tr("获客"),
              }[x] || String(x)
            : key.endsWith("stage") || key === "op"
              ? d.stages[x] || x
              : key.endsWith("service")
                ? d.services[x]?.name || x
                : /(^|\.)(?:role|kind|tax|loss|customer|asRole|status|verdicts\.(?:rights|pilot|accept))$/.test(
                      key,
                    )
                  ? tr(String(x))
                  : String(x);
      result.set(key, value);
    }
  }
  walk(row, "");
  return result;
}
export function compare(data, columns, d) {
  const tables = data.map((row) => values(row, d));
  const keys = new Set(tables.flatMap((m) => [...m.keys()]));
  const rows = [...keys]
    .map((key) => {
      const cells = tables.map((m) => m.get(key) ?? "—");
      const diff = new Set(cells).size > 1;
      return diff || tables.length === 1
        ? `<div class="change"><b>${esc(name(key, d))}</b><dl>${cells.map((cell, i) => `<div class="${i && cell !== cells[0] ? "changed" : ""}"><dt>${esc(columns[i])}</dt><dd>${esc(cell)}</dd></div>`).join("")}</dl></div>`
        : "";
    })
    .join("");
  return `<div class="comparison">${rows || note(tr("本次未检测到字段变化。"))}</div>`;
}
const raw = (r) =>
  `<details class="raw"><summary>${tr("查看原始数据")}</summary><pre>${esc(JSON.stringify(r, null, 2))}</pre></details>`;
export function revisions(events, d) {
  return events
    .map(({ at, action, row }, i) => {
      const prev = events[i + 1]?.row;
      return `<details class="revision"><summary>v${row.v}　${esc(action)}　${esc(at.slice(0, 16).replace("T", " "))}</summary>${compare(prev ? [prev, row] : [row], prev ? [tr("上版"), tr("本版")] : [tr("录入")], d)}${raw(row)}</details>`;
    })
    .join("");
}
export function draftView(fields, d) {
  return compare([fields], [tr("本页输入")], d);
}
export function diffView(base, local, fresh, d) {
  const saved = values(local, d);
  const text = [...saved].map(([k, v]) => name(k, d) + "　" + v).join("\n");
  return `<p>${tr("仅列出改动字段。返回后可继续查看本页输入，系统不会自动覆盖最新记录。")}</p>
 ${compare([base, local, fresh], [tr("原始"), tr("我的修改"), tr("最新记录")], d)}
 <pre id="unsaved" hidden>${esc(text)}</pre>${raw({ 原始: base, 本页: local, 最新: fresh })}
 <div class="row">${btn("copy-local", tr("复制本页输入"), "", "copy")}${btn("close", tr("返回草稿"))}${btn("latest", tr("舍弃草稿并重读"), "secondary")}</div>`;
}

// A project snapshot keeps the latest reply, all offers and confirmed changes.
// The complete version log remains available separately. Never infer dates
// from "updated": editing a private note also updates that timestamp.
export function milestones(x) {
  const rows = [];
  const add = (at, label, detail = "") => rows.push({ at, label, detail });
  if (x.created) add(x.created, tr("收录需求"), x.source);
  if (x.contacted) add(x.contacted, tr("首次联系"));
  if (x.replied) add(x.replied, tr("最近回复"), x.reply);
  x.quotes.forEach((q, i) =>
    add(
      q.at,
      tr("已发第 ") + (i + 1) + tr(" 版 · ") + money(q.plan.price),
      q.facts?.scope,
    ),
  );
  if (x.sale)
    add(
      x.sale.at,
      tr("确认成交 · ") + money(x.sale.originalAmount ?? x.sale.amount),
      x.sale.quote
        ? tr("接受第 ") + x.sale.quote + tr(" 版")
        : tr("未关联已发版本"),
    );
  for (const e of x.extras || [])
    add(e.at, tr("确认增项 · ") + money(e.amount), e.scope);
  if (x.paid)
    add(
      x.paid.at,
      tr("结算 · ") + money(x.paid.amount),
      tr("回款日 ") + x.paid.on,
    );
  const ordered = rows
    .reverse()
    .sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  const entry = ({ at, label, detail }) =>
    `<li><div><b>${esc(label)}</b>${at ? `<time datetime="${esc(at)}">${esc(at.slice(0, 16).replace("T", " "))}</time>` : ""}</div>${detail ? `<p>${esc(detail)}</p>` : ""}</li>`;
  return `<section class="track-log" aria-label="${tr("跟进时间线")}"><div class="bar"><h3>${tr("跟进时间线")}</h3>${btn("history", tr("全部记录"), "link", "clock")}</div>
 <ol>${ordered.slice(0, 3).map(entry).join("")}</ol>
 ${ordered.length > 3 ? `<details><summary>${tr("较早的 {0} 条进展", ordered.length - 3)}</summary><ol>${ordered.slice(3).map(entry).join("")}</ol></details>` : ""}</section>`;
}
