import { english, tr, labelsForLanguage } from "./language.js";
// One in-memory session per tab. Only opaque navigation state may reach history.
import { DraftBook } from "./drafts.js";
export const ui = {
  compact: false,
  continuousTrial: false,
  data: undefined,
  current: "",
  page: "desk",
  tab: 0,
  lane: "行动清单",
  query: "",
  sort: "priority",
  service: "",
  source: "",
  scope: null,
  mobile: false,
  selectionScroll: 0,
  latest: undefined,
  busy: false,
  pending: null,
  activeStage: "",
  extraSource: "",
  createBase: "",
  createSeq: 0,
  planSeq: 0,
  planTimer: undefined,
  inFlight: false,
  incoming: [],
  nearby: [],
  detailActive: false,
  singleKeys: true,
};
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const main = $("#main"),
  modal = $("#modal");
const token = $("meta[name=solo]").content;
const titles = labelsForLanguage(() => ({
  desk: tr("商机"),
  chart: tr("收益复盘"),
  map: tr("能力地图"),
  plug: english ? "Sources" : tr("渠道"),
}));
const lanes = [
  "行动清单",
  "优先询问",
  "可报价",
  "推荐报价",
  "可报价有风险",
  "需调整范围",
  "疑似误排",
  "今日新发现",
  "跟进中",
  "待核实",
  "需缩范围",
  "到期",
  "归档",
  "排除",
  "全部",
];
const steps = labelsForLanguage(() => [
  tr("接单判断"),
  tr("补充证据"),
  tr("报价试算"),
  tr("跟进结算"),
]);
const active = (x) => !["排除", "归档"].includes(x.analysis.lane);

let toastTimer;
const item = () => ui.data.items.find((x) => x.id === ui.current);
const services = (onlyActive = false) =>
  Object.fromEntries(
    Object.values(ui.data.services)
      .filter(
        (c) =>
          !onlyActive ||
          !ui.data.radar.paused.includes(c.id) ||
          item()?.analysis.service === c.id,
      )
      .map((c) => [c.id, c.name]),
  );
const mobileScreen = () => matchMedia("(max-width:800px)").matches;
const shortDate = (t) =>
  t ? t.slice(5, 16).replace("T", " ") : tr("时间待核");
function toast(t, error = false) {
  let el = $("#toast");
  if (modal.open) modal.append(el);
  else document.body.append(el);
  el.textContent = t;
  el.className = error ? "show error" : "show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ""), error ? 6200 : 3000);
}
const drafts = new DraftBook();
const due = (x) => active(x) && x.next && x.next <= ui.data.today;
const sortNames = labelsForLanguage(() => ({
  priority: tr("先看到期与优先询问"),
  new: tr("最近录入"),
  score: tr("评分最高"),
  budget: tr("整单预算下界最高"),
}));
export {
  token,
  $,
  titles,
  $$,
  main,
  shortDate,
  services,
  drafts,
  item,
  toast,
  modal,
  active,
  due,
  sortNames,
  lanes,
  steps,
  mobileScreen,
};
