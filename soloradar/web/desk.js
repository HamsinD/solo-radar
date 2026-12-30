import { english, tr } from "./language.js";
import { hasReplyDraft } from "./reply.js";
// Queue filters, pagination, list rendering and the next-step policy.
import {
  ui,
  active,
  due,
  $,
  services,
  sortNames,
  $$,
  toast,
  drafts,
  item,
  main,
  lanes,
} from "./session.js";
import { esc, icon, btn, budget, note, money } from "./controls.js";
import { compactEntry } from "./finder.js";
import { locked } from "./evidence.js";
import { searchIndex } from "./transport.js";
import { bindDrafts, invalidatePlan } from "./draftForms.js";
import { daily } from "./pulse.js";
import { balance } from "./quote.js";
export function createDesk({ syncAddress, detail }) {
  function inLane(x, l) {
    if (l === "今日新发现") return x.created.slice(0, 10) === ui.data.today;
    if (l === "疑似误排") return x.analysis.reviewable;
    if (["推荐报价", "可报价有风险", "需调整范围"].includes(l))
      return (
        x.analysis.quoteStatus === l &&
        !["quoted", "won", "settled", "lost"].includes(x.stage)
      );
    if (l === "可报价")
      return (
        x.analysis.ready &&
        !["quoted", "won", "settled", "lost"].includes(x.stage)
      );
    return l === "行动清单"
      ? active(x)
      : l === "全部" || (l === "到期" ? due(x) : x.analysis.lane === l);
  }

  function scopedIds() {
    if (!ui.scope) return null;
    const { kind, service: sid, niche } = ui.scope;
    if (kind === "incoming") return new Set(ui.scope.ids);
    if (kind === "group")
      return new Set(
        ui.data.items
          .filter(
            (x) =>
              x.analysis.service === sid &&
              !x.analysis.skip &&
              ["意向", "买方"].includes(x.analysis.role) &&
              x.analysis.niche.toLowerCase() === niche,
          )
          .map((x) => x.id),
      );
    return new Set(
      ui.data.items
        .filter((x) => x.analysis.service === sid && !x.analysis.skip)
        .map((x) => x.id),
    );
  }
  function chips() {
    const box = $("#chips");
    if (!box) return;
    const tags = [
      [
        "scope",
        ui.scope?.kind === "incoming"
          ? tr("本次入库 · ") + scopedIds().size + tr(" 项")
          : ui.scope &&
            (ui.scope.kind === "group" ? tr("场景") : tr("全部历史")) +
              " · " +
              ui.data.services[ui.scope.service].name +
              (ui.scope.niche ? " · " + ui.scope.niche : "") +
              " · " +
              scopedIds().size +
              tr(" 项"),
      ],
      ["lane", ui.lane !== "行动清单" && tr(ui.lane)],
      ["service", ui.service && services()[ui.service]],
      ["source", ui.source],
      ["query", ui.query && tr("搜索 · ") + ui.query],
      ["sort", ui.sort !== "priority" && tr("排序 · ") + sortNames[ui.sort]],
    ].filter(([, s]) => s);
    box.hidden = !tags.length;
    box.innerHTML =
      tags
        .map(
          ([key, s]) =>
            `<button type="button" class="chip" aria-label="${tr("移除{0}", esc(s))}" data-act="remove" data-val="${key}"><span>${esc(s)}</span>${icon("x")}</button>`,
        )
        .join("") +
      (tags.length ? btn("reset", tr("清空筛选与排序"), "link") : "");
  }
  function selectProject(id) {
    if (ui.current !== id) ui.activeStage = "";
    ui.current = id;
  }
  function filtered() {
    const ids = scopedIds();
    const term = ui.query.trim().toLowerCase();
    const ordered = ui.data.items.filter(
      (x) =>
        inLane(x, ui.lane) &&
        (!ids || ids.has(x.id)) &&
        (!ui.source || x.source === ui.source) &&
        (!ui.service || x.analysis.service === ui.service) &&
        (!term ||
          (ui.data.columns
            ? ui.data.search?.term === term && ui.data.search.hits.has(x.id)
            : [x.text, x.title, x.source, x.note, x.analysis.name]
                .join(" ")
                .toLowerCase()
                .includes(term))),
    );
    const order = (x) =>
      due(x)
        ? 0
        : [
            "优先询问",
            "可报价",
            "跟进中",
            "需缩范围",
            "待核实",
            "归档",
            "排除",
          ].indexOf(x.analysis.lane) + 1;
    return ordered.sort((x, y) =>
      ui.sort === "new"
        ? y.created.localeCompare(x.created)
        : ui.sort === "budget"
          ? (y.analysis.budget.low || 0) - (x.analysis.budget.low || 0)
          : ui.sort === "score"
            ? y.analysis.score - x.analysis.score
            : order(x) - order(y) || y.analysis.rank - x.analysis.rank,
    );
  }

  function entryBody(x) {
    if (ui.compact) return compactEntry(x, ui.data.stages[x.stage], due(x));
    const a = x.analysis;
    const risk =
      a.skip || a.lane === "需缩范围" || a.quoteStatus === "需调整范围";
    const status = due(x)
      ? tr("跟进到期")
      : ["跟进中", "归档"].includes(a.lane)
        ? ui.data.stages[x.stage]
        : a.lane;
    const label = ["won", "lost", "quoted", "settled"].includes(x.stage)
      ? ui.data.stages[x.stage]
      : a.robust
        ? tr("推荐报价")
        : a.ready && x.stage !== "quoted"
          ? tr("可报价有风险")
          : status;
    const fact = cardFact(x);
    return `<div class="bar"><b>${esc(x.title)}</b><span class="lane-status ${due(x) ? "caution" : risk ? "risk" : a.robust && !locked(x) && x.stage !== "quoted" ? "verified" : a.lane === "待核实" ? "caution" : ""}">${esc(tr(due(x) ? status : label))}</span></div>
    <div class="bar"><small>${esc(x.source)}</small><strong>${budget(a.budget)}</strong></div>
    <span class="changed-price" hidden>${tr("试算中 · 尚未保存")}</span>${!fact || fact === label ? "" : `<small class="queue-fact">${esc(fact)}</small>`}`;
  }
  function cards(keepDetail = false) {
    for (const b of $$(".pulse-count"))
      b.setAttribute(
        "aria-pressed",
        String(
          !(ui.scope || ui.source || ui.service || ui.query) &&
            ui.lane === b.dataset.val,
        ),
      );
    const term = ui.query.trim().toLowerCase();
    if (ui.data.columns && term && ui.data.search?.term !== term) {
      const data = ui.data;
      $("#count").textContent = tr("正在搜索");
      $("#cards").setAttribute("aria-busy", "true");
      searchIndex(data, term)
        .then(() => {
          if (
            data !== ui.data ||
            ui.query.trim().toLowerCase() !== term ||
            !$("#cards")
          )
            return;
          if (cards(keepDetail)) bindDrafts();
          syncAddress();
        })
        .catch((e) => {
          if (
            data !== ui.data ||
            ui.query.trim().toLowerCase() !== term ||
            !$("#cards")
          )
            return;
          $("#cards").removeAttribute("aria-busy");
          $("#count").textContent = tr("搜索失败");
          $("#cards").innerHTML =
            `<div class="empty"><h3>${tr("无法更新匹配结果")}</h3><p>${esc(e.message)}</p>${btn("search-retry", tr("重试搜索"))}</div>`;
          toast(tr("搜索未完成，详情仍是上次选择。"), true);
        });
      return false;
    }
    $("#cards").removeAttribute("aria-busy");
    const group = filtered();
    chips();
    if (
      !keepDetail &&
      !group.some((x) => x.id === ui.current) &&
      !(drafts.dirty && item())
    ) {
      if ($("#detail").dataset.id !== undefined) ui.tab = 0;
      selectProject(group[0]?.id || "");
    }
    $("#count").textContent = group.length + tr(" 项");
    const size = 40;
    const index = group.findIndex((x) => x.id === ui.current);
    const start = Math.floor(Math.max(0, index) / size) * size;
    ui.position = { index: index + 1, count: group.length };
    const counter = $(".fast .position");
    if (counter)
      counter.textContent = index < 0 ? "" : index + 1 + " / " + group.length;
    ui.nearby = index < 0 ? [] : group.slice(Math.max(0, index - 1), index + 2);
    for (const b of $$(".fast [data-act=shift]"))
      b.disabled = index < 0 || !group[index + Number(b.dataset.val)];
    const pager = $("#pager");
    pager.hidden = group.length <= size;
    pager.innerHTML = pager.hidden
      ? ""
      : `${start ? btn("slice", tr("上一页"), "link", "", group[start - size].id) : "<span></span>"}<small>${tr("{0} / {1} 页", start / size + 1, Math.ceil(group.length / size))}</small>${start + size < group.length ? btn("slice", tr("下一页"), "link", "", group[start + size].id) : "<span></span>"}`;
    $("#cards").innerHTML =
      group
        .slice(start, start + size)
        .map(
          (x) =>
            `<button type="button" data-act="open" data-val="${x.id}" aria-current="${x.id === ui.current}" class="entry">${entryBody(x)}</button>`,
        )
        .join("") ||
      `<div class="empty">${icon("empty")}<h3>${tr("暂时没有符合条件的商机")}</h3><p>${ui.query ? tr("换个关键词，或移除部分筛选。") : tr("可以查看其他队列或从渠道导入。")}</p>${btn("reset", tr("查看全部"))}</div>`;
    if (!keepDetail && $("#detail").dataset.id !== ui.current) {
      invalidatePlan();
      detail();
      return true;
    }
    return false;
  }
  function desk() {
    if (!ui.data.items.length) {
      main.innerHTML = `${daily(ui.data, inLane, ui.lane, false)}<div class="blank"><img alt="" src="/logo.svg" width="54"><h1>${tr("先看一条需求值不值得接")}</h1><p>${tr("粘贴对方的需求，核对预算、可用工时与下一步该问什么。")}</p><div class="row">${btn("add", tr("粘贴一条需求"), "primary", "paste")}${btn("page", tr("从渠道导入"), "", "plug", "plug")}</div>${note(tr("先分析再保存。所有记录保存在这台电脑上。"))}</div>`;
      return;
    }
    main.innerHTML = `<h1 class="sr-only">${tr("商机工作台")}</h1><div class="workspace ${ui.mobile ? "selected" : ""}"><aside class="${ui.compact ? "compact" : ""}"><div class="bar"><h2>${tr("商机清单")}</h2><small id="count"></small><span class="key-hint single" aria-hidden="true"><kbd>J</kbd> <kbd>K</kbd></span><button class="quiet right density" aria-pressed="${ui.compact}" data-act="density" title="${tr("紧凑清单")}">${tr("紧凑")}</button><button aria-label="${tr("筛选与排序")}" class="quiet ${ui.source || ui.service || ui.sort !== "priority" ? "marked" : ""}" data-act="filters">${icon("filter")}</button></div>
 <div class="search">${icon("search")}<input id="search" type="search" value="${esc(ui.query)}" placeholder="${tr("搜索标题、渠道、需求")}" aria-label="${tr("搜索商机")}"><kbd class="single" aria-hidden="true">/</kbd><button type="button" data-act="commands" class="small-command" aria-label="${tr("全库查找与操作")}">${tr("全库")}</button></div>
 <div class="switch">${lanes
   .slice(0, 3)
   .map((l) =>
     btn(
       "lane",
       l === "行动清单" ? tr("待办") : tr(l),
       ui.lane === l ? "on" : "",
       "",
       l,
     ),
   )
   .join(
     "",
   )}<select id="lane" aria-label="${tr("更多状态")}" class="${lanes.indexOf(ui.lane) > 2 ? "marked" : ""}"><option disabled ${lanes.indexOf(ui.lane) < 3 ? "selected" : ""}>${tr("更多")}</option>${lanes
   .slice(3)
   .map(
     (l) =>
       `<option value="${l}" ${l === ui.lane ? "selected" : ""}>${tr(l)} ${ui.data.items.filter((x) => inLane(x, l)).length}</option>`,
   )
   .join("")}</select></div>
 <div id="chips" role="group" aria-label="${tr("已生效的范围与排序")}" hidden></div>
 <div id="pager" class="bar" role="group" aria-label="${tr("清单翻页")}" hidden></div><div id="cards"></div>${daily(ui.data, inLane, ui.lane, !!(ui.scope || ui.source || ui.service || ui.query))}</aside><article id="detail"></article></div>`;
    for (const b of $$(".switch button"))
      b.setAttribute("aria-pressed", String(b.dataset.val === ui.lane));
    cards();
  }
  // Primary recommendation and destination are shared by every viewport.
  function nextAction(x) {
    const a = x.analysis,
      c = a.calc,
      b = a.budget;
    const action = (type, label, title, tab = 1, op = "", field = "") => ({
      type,
      label,
      title,
      tab,
      op,
      field,
    });
    if (x.paid) return action("next", tr("查看结算"), tr("已登记回款"), 3);
    if (x.stage === "lost")
      return action("next", tr("查看未成交原因"), tr("本单已归档"), 3);
    if (x.stage === "won")
      return action("work", tr("管理工时"), tr("交付进度"), 3);
    if (a.skip)
      return action(
        "next",
        tr("核对排除依据"),
        a.why + tr("，复核前暂停跟进。"),
        1,
        "",
        "role",
      );
    if (a.stale)
      return action(
        "next",
        tr("核实需求有效期"),
        tr("当前需求已过复核期，先确认对方仍需要交付。"),
        1,
        "",
        "confirmActive",
      );
    if (hasReplyDraft(x.id))
      return action("reply", tr("核对新增信息"), tr("有一条客户回复待核对"));
    if (x.stage === "quoted")
      return action(
        "next",
        tr("记录客户反馈"),
        tr("等待报价反馈"),
        3,
        "replied",
      );
    if (a.robust && a.ready)
      return action(
        "client-create",
        tr("预览客户报价单"),
        tr("报价条件已齐备"),
        3,
        "quoted",
      );
    if (a.ambiguous || !a.service)
      return action(
        "next",
        tr("确认交付方向"),
        tr("先选择主交付物，再核对样件与工时。"),
        1,
        "",
        "service",
      );
    if (
      a.ready ||
      c.over ||
      (c.ceiling && !c.ceiling.robust) ||
      (c.quote && !c.quote.meets && (b.low || b.high))
    )
      return action(
        "adjust",
        tr("调整交付范围"),
        a.ready
          ? tr("可报价有风险，先核对预留和报价范围")
          : c.over
            ? tr("拟价超出上限，先调整交付范围")
            : tr("先谈缩小交付范围"),
        2,
      );
    if (a.issues.length && a.issues.every((i) => i.view === "plan"))
      return action(
        "next",
        tr("去报价试算"),
        tr("交付条件已核实，补上拟价与测算依据。"),
        2,
      );
    if (
      x.stage === "replied" &&
      a.issues.some((i) => i.view === "facts" && i.owner === "买方")
    )
      return action(
        "reply",
        tr("核对新增信息"),
        tr("已收到回复，逐项核实约定"),
      );
    if (!a.issues.some((i) => i.owner === "买方"))
      return action("self", tr("核对报价依据"), tr("先核实自己的交付条件"));
    let title =
      b.kind === "单价"
        ? b.period
          ? tr("先确认计费周期与整单总额")
          : tr("先确认每条工作量和首批数量")
        : c.conservative && !c.conservative.robust && c.ceiling?.robust
          ? tr("先确认范围和预算弹性")
          : a.issues.some((i) => i.code === "scope")
            ? tr("先问清首期交付范围")
            : tr("先确认剩余条件");
    return action("copy", tr("复制问询"), title);
  }
  function cardFact(x) {
    const a = x.analysis,
      b = a.budget,
      c = a.calc;
    if (x.paid) return tr("实收净时薪 ") + money(x.realized.hourly);
    if (x.stage === "lost") return tr(x.loss);
    if (x.stage === "won")
      return tr("约定 ") + money(x.sale.amount) + tr(" · 待回款");
    if (a.skip) return a.why;
    if (a.stale) return tr("需重新确认有效");
    if (x.stage !== "open" && x.stage !== "quoted" && a.ready)
      return a.robust ? tr("推荐报价 · 保守测算达标") : tr("可报价有风险");
    if (x.stage !== "open") {
      const next = x.next ? tr("跟进 ") + x.next : tr("未安排下次跟进");
      return x.quotes.length
        ? tr("已发 ") + money(x.quotes.at(-1).plan.price) + " · " + next
        : next;
    }
    if (a.robust) return tr("保守测算达标");
    if (a.ready) return tr("先核对预算与预留");
    if (a.ambiguous) return tr("多项交付 · 请核主方向");
    if (a.quoteStatus === "需调整范围")
      return (
        tr("需调整范围 · ") + (c.over ? tr("拟价超过上限") : tr("预留不足"))
      );
    if (b.unpriced) return tr("核实整单人民币预算");
    if (b.kind === "下限") return tr("仅下限 · 请核范围");
    if (b.strict && !c.ceiling) return tr("先核整单金额");
    if (b.period) return tr("周期计价 · 先核整单");
    if (b.kind === "单价") return tr("仅单价 · 先核整单");
    if (!b.high) return tr("先核整单预算");
    if (c.over) return tr("拟价超过上限");
    const limit = c.conservative || c.ceiling;
    const prefix = english
      ? (b.kind === "上限"
          ? "At cap"
          : b.kind === "区间"
            ? "At low end"
            : "At fixed price") + (a.confirmed ? "" : " (brief)")
      : (a.confirmed ? tr("按") : tr("按原文")) +
        (b.kind === "上限"
          ? tr("上限")
          : b.kind === "区间"
            ? tr("下界")
            : tr("定额")) +
        tr("试算");
    if (!limit) return tr("先核整单金额");
    if (!limit.robust && c.ceiling?.robust) return tr("下界偏紧 · 上界可行");
    return prefix + " · " + balance(limit, true);
  }
  function reset() {
    ui.query = ui.service = ui.source = "";
    ui.sort = "priority";
    ui.scope = null;
    ui.lane = "全部";
  }
  function jump(id) {
    if (!ui.data.items.some((r) => r.id === id)) return;
    selectProject(id);
    ui.page = "desk";
    ui.mobile = true;
    ui.tab = 0;
    if (!filtered().some((x) => x.id === id)) reset();
  }
  return {
    nextAction,
    cards,
    jump,
    filtered,
    selectProject,
    entryBody,
    reset,
    desk,
  };
}
