import { tr, english } from "./language.js";
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n) =>
  n == null
    ? "—"
    : "¥" +
      Number(n).toLocaleString("zh-CN", {
        minimumFractionDigits: Number.isInteger(+n) ? 0 : 2,
        maximumFractionDigits: 2,
      });
// Capacities are truncated, deficits rounded up. Edited values are hundredths
// of an hour, so show exact whole seconds for fractional minutes.
function duration(seconds, compact = false, deficit = false) {
  if (seconds == null) return "—";
  if (seconds > 0 && seconds < 60)
    return compact ? tr("<1分") : tr("少于 1 分钟");
  const s = (deficit ? Math.ceil : Math.floor)(seconds);
  const hrs = Math.floor(s / 3600),
    min = Math.floor(s / 60) % 60,
    sec = s % 60;
  if (english)
    return [
      hrs ? hrs + "h" : "",
      min || (!hrs && !sec) ? min + "m" : "",
      sec && (!compact || deficit) ? sec + "s" : "",
    ]
      .filter(Boolean)
      .join(compact ? "" : " ");
  if (compact) {
    const minutes =
      (hrs ? hrs + tr("时") : "") + (min || !hrs ? min + tr("分") : "");
    return deficit && sec ? minutes + sec + tr("秒") : minutes;
  }
  return [
    hrs ? hrs + tr(" 小时") : "",
    min || !s ? min + tr(" 分") : "",
    sec ? sec + tr(" 秒") : "",
  ]
    .filter(Boolean)
    .join(" ");
}
const hoursText = (hours) => duration(Math.round(hours * 3600));
const pct = (x, n) => (n ? Math.round((100 * x) / n) + "%" : "—");
function biasText(n) {
  return n == null
    ? tr("暂无工时对照")
    : n === 0
      ? tr("实际工时符合预估")
      : tr("实际总工时") +
        (n > 0 ? tr("超出 ") : tr("节省 ")) +
        Math.abs(n).toFixed(1) +
        "%";
}
const budget = (b) =>
  b.unpriced === "ambiguous"
    ? tr("金额待核")
    : b.unpriced
      ? tr("币种待核")
      : b.kind === "定额"
        ? money(b.low)
        : b.kind === "区间"
          ? money(b.low) + " – " + money(b.high)
          : b.kind === "上限"
            ? (b.strict ? "< " : "≤ ") + money(b.high)
            : b.kind === "下限"
              ? "≥ " + money(b.low)
              : b.kind === "近似"
                ? tr("约 ") + money(b.amount)
                : b.kind === "冲突"
                  ? tr("多笔金额待核")
                  : b.kind === "单价"
                    ? b.unit
                      ? money(b.amount) + " / " + esc(tr(b.unit))
                      : tr("仅有单价")
                    : b.kind === "请报价"
                      ? tr("请报价")
                      : tr("预算待核");
const rate = (n) =>
  n == null
    ? "—"
    : "¥" +
      Number(n).toLocaleString("zh-CN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export { rate };
const icons = {
  ask: "M3 5h18v12H9l-6 4zM8 9h8M8 13h5",
  prev: "m14 6-6 6 6 6",
  next: "m10 6 6 6-6 6",
  document: "M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h5",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  spark:
    "m10 4 1.9 6.1L18 12l-6.1 1.9L10 20l-1.9-6.1L2 12l6.1-1.9L10 4ZM19 2v6m-3-3h6",
  signal: "M4 18h.01M4 12c4 0 7 3 7 7M4 6c7 0 13 6 13 13M8 3c7 1 12 7 13 13",
  shield: "M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5zM8.5 12l2.5 2.5L16 9",
  layers: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  edit: "m15 5 4 4M4 20l5-1L21 7l-4-4L5 15z",
  arrowRight: "M4 12h16m-6-6 6 6-6 6",
  key: "M14 15a6 6 0 1 0-5-5L3 16v5h4v-3h3zM16 8h.01",
  local: "M3 4h18v13H3zM8 21h8m-4-4v4",
  test: "m5 3 14 9-14 9z",
  external: "M3 12h18M12 3a9 9 0 1 0 .01 0M12 3c-5 6-5 12 0 18 5-6 5-12 0-18Z",
  info: "M12 21a9 9 0 1 0-.01 0M12 11v5m0-9v.2",
  desk: "M3 5h18v14H3zM10 5v14M6 9h1m-1 3h1m6-3h5m-5 4h3",
  chart: "M4 18v-4m6 4V9m6 9V5m5 16H2",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15",
  plug: "M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M6 18 18 6",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  refresh: "M20 7V3m0 4h-4M4 17v4m0-4h4M20 7A9 9 0 0 0 3 11m1 6a9 9 0 0 0 17-4",
  copy: "M9 9h11v12H9zM5 16H3V3h11v2",
  arrow: "M7 17 17 7M7 7h10v10",
  back: "M20 12H4m7-7-7 7 7 7",
  check: "m4 13 5 5L20 6",
  filter: "M3 6h6m4 0h8M3 17h10m4 0h4M9 4h4v4H9zM13 15h4v4h-4z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6l3 2",
  paste: "M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h4",
  target: "M14 4A9 9 0 1 0 20 10m-8 3 8-9m-4 0h4v4M10 9a4 4 0 1 0 5 5",
  save: "M4 3h13l4 4v14H4zM8 4v6h8V4M8 21v-6h8v6",
  empty: "M4 5h16l2 12v3H2v-3zM3 13h5l2 3h4l2-3h5",
};
const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`;
const btn = (act, label, cls = "", ic = "", val = "") =>
  `<button type="button" class="${cls}" data-act="${act}" data-val="${esc(val)}">${ic ? icon(ic) : ""}${esc(label)}</button>`;
const submit = (label, cls = "primary") =>
  `<button class="${cls}" type="submit">${esc(label)}</button>`;
const field = (name, label, value = "", opts = "") =>
  `<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${opts}></label>`;
const num = (name, label, value, required = true, min = 0, max = 10000000) =>
  field(
    name,
    label,
    value,
    `type="number" inputmode="decimal" step=".01" min="${min}" max="${max}" ${required ? "required" : ""}`,
  );
const select = (name, label, choices, value) =>
  `<label>${esc(label)}<select name="${name}">${Object.entries(choices)
    .map(
      ([k, v]) =>
        `<option value="${esc(k)}" ${k === String(value) ? "selected" : ""}>${esc(v)}</option>`,
    )
    .join("")}</select></label>`;
const list = (x, labels = true) =>
  Object.fromEntries(x.map((k) => [k, labels ? tr(k) : k]));
const note = (label, kind = "") => `<p class="note ${kind}">${esc(label)}</p>`;
const tag = (t, kind = "") => `<span class="tag ${kind}">${esc(t)}</span>`;
function costFields(v, includeProduction = true) {
  return (
    (includeProduction
      ? num("production", tr("制作（小时）"), v.production, true, 0.01, 10000)
      : "") +
    num("rework", tr("返工（小时）"), v.rework, true, 0, 10000) +
    num("meeting", tr("沟通及验收（小时）"), v.meeting, true, 0, 10000) +
    num("acquisition", tr("获客（小时）"), v.acquisition, true, 0, 10000) +
    num("fee", tr("扣费（%）"), v.fee, true, 0, 99.99) +
    num("cost", tr("直接成本（元）"), v.cost)
  );
}
function metrics(values) {
  return `<dl class="metrics">${values.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
}

export {
  esc,
  money,
  duration,
  hoursText,
  pct,
  biasText,
  budget,
  icon,
  btn,
  submit,
  field,
  num,
  select,
  list,
  note,
  tag,
  costFields,
  metrics,
};
