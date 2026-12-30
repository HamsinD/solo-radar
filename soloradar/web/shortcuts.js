import { tr } from "./language.js";
// Tab-local keyboard actions. Editing and composition take priority.
import { ui, modal, $, mobileScreen, item, $$ } from "./session.js";
import { btn, note } from "./controls.js";
import { palette } from "./finder.js";
export function createShortcuts({
  show,
  close,
  filtered,
  rememberPosition,
  guard,
  act,
}) {
  function showHelp() {
    show(
      tr("快捷键与判断口径"),
      `<div class="helpbody">
 ${btn("commands", tr("查找全库项目与操作"), "link", "search")}
 <h3>${tr("桌面快捷键")}</h3>
 <dl class="shortcuts">${[
   ["⌘ / Ctrl + K", tr("查找全库项目或操作")],
   ["?", tr("打开或关闭帮助")],
   ["/", tr("搜索当前清单")],
   ["J / K", tr("下一项 / 上一项")],
   ["1 – 4", tr("切换商机页签")],
   ["← → · Home / End", tr("在页签间移动")],
   ["N / C", tr("分析需求 / 复制问询草稿")],
   [
     "⌘ / Ctrl + Enter",
     tr("分析原文，或保存焦点所在的证据、试算、备忘、能力设置"),
   ],
   ["Esc", tr("关闭弹窗或返回手机清单")],
 ]
   .map(([k, v]) => `<div><dt><kbd>${k}</kbd></dt><dd>${v}</dd></div>`)
   .join("")}</dl>
 <label class="toggle"><input id="quick-keys" type="checkbox" ${ui.singleKeys ? "checked" : ""}>${tr("启用单键快捷方式（仅本次打开）")}</label>
 ${note(tr("输入法选字和弹窗优先。按键仅作用于当前表单。不会登记联系、已发报价、成交或结算。"))}
 <details><summary>${tr("渠道、本机规则与可选模型")}</summary>
 <p>${tr("渠道默认取近 24 小时的首发记录。策略可以更改拉取范围，项目有效性仍按 24 小时独立核实。「预演筛选」只试已有清单。")}</p>
 <p>${tr("直接分析不调用模型。使用「辅助研判」可以先看本机证据，启用模型后仍需核对脱敏预览并逐次确认。任何建议都不会替你登记、核价或联系。")}</p></details>
 <h3>${tr("如何判断值得跟进")}</h3>
 <p>${tr("待办排除已归档和被排除的项目。买方意向与能力匹配时优先询问，预算上界也无法覆盖计划工时则先缩范围。缺证据或有效期已过，先复核。")}</p>
 <p>${tr("可报价要求确认买方、整单计价或主动询价、交付能力、授权、试做、范围、验收和成本，并保存未超限且常规工时达标的拟价。跟进中也可满足可报价条件。推荐报价要求已复核下界和拟价计入预留后都达标。其他可报价项标明风险。")}</p>
 <p>${tr("净时薪 =（金额 ×（1 − 扣费率）− 直接成本）÷ 总工时。总工时计入制作、返工、获客和沟通验收。保守达标要求已核实的整单下界和范围内的拟价加上预留工时后都达标。")}</p>
 <p>${tr("同方向至少 3 单未增项且有明确关联报价的结算后，可按实际制作工时与原始基准的中位比例校准，范围为 0.7 至 2 倍。已保存试算保留原值。")}</p>
 </div>`,
    );
  }

  document.addEventListener("keydown", (e) => {
    if (
      !ui.data ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.defaultPrevented ||
      e.altKey
    )
      return;
    const plain = !e.metaKey && !e.ctrlKey;
    if (!ui.busy && !ui.pending && !ui.inFlight) {
      if (
        plain &&
        ui.singleKeys &&
        !e.repeat &&
        (e.key === "?" || e.key === "？" || (e.key === "/" && e.shiftKey)) &&
        !e.target.closest("input,textarea,select,[contenteditable]")
      ) {
        if (!modal.open || $(".helpbody", modal)) {
          e.preventDefault();
          if (modal.open) close();
          else showHelp();
        }
        return;
      }
      if (!plain && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (e.repeat) return;
        const f = e.target.closest(
          modal.open ? "#create" : "#memo,#plan,#facts,#profile",
        );
        const submitter = f?.querySelector("button[type=submit]");
        if (
          submitter &&
          !submitter.matches(":disabled") &&
          submitter.getClientRects().length
        )
          f.requestSubmit(submitter);
        return;
      }
    }
    if (modal.open && e.key === "Escape") {
      e.preventDefault();
      if (!ui.inFlight) close();
      return;
    }
    if (modal.open || ui.busy || ui.pending || ui.inFlight) return;
    const el = e.target,
      mod = e.metaKey || e.ctrlKey,
      k = e.key.toLowerCase();
    const input = el.closest("input,textarea,select,[contenteditable]");
    const run = (b) => {
      if (!b || b.disabled || !b.getClientRects().length) return;
      e.preventDefault();
      b.click();
    };
    if (k === "escape" && mobileScreen() && ui.mobile && ui.page === "desk") {
      run($("#detail [data-act=back]"));
      return;
    }
    if (mod && k === "k" && !e.shiftKey && !e.repeat) {
      e.preventDefault();
      palette(show, ui.data.items);
      return;
    }
    if (input) return;
    if (el.matches("[role=tab]") && !mod && !e.shiftKey) {
      const dest = {
        arrowleft: (ui.tab + 3) % 4,
        arrowright: (ui.tab + 1) % 4,
        home: 0,
        end: 3,
      }[k];
      if (dest != null) {
        run($("#tab-" + dest));
        return;
      }
    }
    if (e.shiftKey || (e.repeat && k !== "j" && k !== "k")) return;
    if (
      !mod &&
      ui.singleKeys &&
      k === "/" &&
      ui.page === "desk" &&
      $("#search")?.getClientRects().length
    ) {
      e.preventDefault();
      $("#search").focus();
      $("#search").select();
      return;
    }
    if (mod || !ui.singleKeys || mobileScreen()) return;
    if (k === "n") {
      run($("#header [data-act=add]"));
      return;
    }
    if (ui.page !== "desk" || !item()) return;
    if (k === "j" || k === "k") {
      const group = $$(".entry"),
        index = group.findIndex((b) => b.dataset.val === ui.current);
      const next = group[index + (k === "j" ? 1 : -1)];
      if (!next && !$("#pager").hidden) {
        const rows = filtered(),
          adjacent =
            rows[
              rows.findIndex((x) => x.id === ui.current) + (k === "j" ? 1 : -1)
            ];
        if (adjacent) {
          const b = document.createElement("button");
          b.dataset.act = "open";
          b.dataset.val = adjacent.id;
          e.preventDefault();
          rememberPosition();
          void guard(() => act(b), b);
          $(".entry[aria-current=true]")?.scrollIntoView({ block: "nearest" });
        }
      } else if (next) {
        run(next);
        $(".entry[aria-current=true]")?.scrollIntoView({ block: "nearest" });
      }
    } else if (/^[1-4]$/.test(k)) run($("#tab-" + (Number(k) - 1)));
    else if (k === "c" && !getSelection()?.toString())
      run($("#detail [data-act=copy]"));
  });
  return { showHelp };
}
