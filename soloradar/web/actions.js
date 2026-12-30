import { tr } from "./language.js";
// Dispatch explicit button actions. State-changing operations use the shared write guard.
import {
  ui,
  item,
  $,
  modal,
  drafts,
  titles,
  $$,
  mobileScreen,
  toast,
  main,
  lanes,
  services,
  sortNames,
} from "./session.js";
import { bindDrafts, setStatus, read, applyScenario } from "./draftForms.js";
import { palette } from "./finder.js";
import { list, esc, btn, field, select, note, submit } from "./controls.js";
import { trace } from "./attribution.js";
import { api } from "./transport.js";
import { draftView, revisions } from "./records.js";
import { privacyCheck } from "./intake.js";
import { openReply } from "./reply.js";
import { openSettlement } from "./evidence.js";
import { askText, applyEstimate, manageDecision } from "./decision.js";
import { renderQuote } from "./quote.js";
import { coverage, followDate } from "./pulse.js";
export function createActions({
  syncWarning,
  client,
  cards,
  focusOn,
  close,
  show,
  showHelp,
  avoid,
  render,
  analyze,
  jump,
  returnFocus,
  entryBody,
  openTab,
  reconcile,
  inspectWrite,
  messageBar,
  library,
  reveal,
  sendForm,
  setup,
  refresh,
  copy,
  example,
  write,
  updateFollowChoice,
  filtered,
  selectProject,
  reset,
  nextAction,
  goToIssue,
}) {
  async function act(b) {
    const k = b.dataset.act,
      v = b.dataset.val,
      x = item();
    if (
      ui.pending &&
      !["retry-read", "inspect-write", "release-write", "close"].includes(k)
    )
      return syncWarning();
    if (k === "client-sent" && drafts.dirty)
      return toast(tr("先保存试算并重新核对客户稿，再登记已发报价。"), true);
    if (k.startsWith("decision-")) return manageDecision(x, b, openTab);
    if (k === "client-amend" && drafts.dirty)
      return toast(tr("请先保存当前表单，再核算增项。"), true);
    if (k.startsWith("client-")) return client.act(k.slice(7), v, b);
    if (k === "search-retry") {
      if (cards()) bindDrafts();
      focusOn($("#search"));
      return;
    }
    if (k === "commands") {
      if (modal.open && !close()) return;
      return palette(show, ui.data.items);
    }
    if (k === "choose-command") {
      if (!close()) return;
      if (v === "help") return showHelp();
      const dirty = drafts.dirty;
      if (avoid()) return;
      if (v === "add") {
        if (dirty) render();
        return analyze();
      }
      if (Object.hasOwn(titles, v)) {
        ui.page = v;
        ui.mobile = false;
      } else if (ui.data.items.some((r) => r.id === v)) jump(v);
      else return;
      render(true);
      returnFocus();
      window.scrollTo(0, 0);
      $(".entry[aria-current=true]")?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (k === "density") {
      const list = $("#cards"),
        anchor = $$(".entry", list).find(
          (n) =>
            n.getBoundingClientRect().bottom >
            Math.max(0, list.getBoundingClientRect().top),
        ),
        top = anchor?.getBoundingClientRect().top;
      ui.compact = !ui.compact;
      b.setAttribute("aria-pressed", String(ui.compact));
      $("aside").classList.toggle("compact", ui.compact);
      const rows = new Map(ui.data.items.map((row) => [row.id, row]));
      for (const entry of $$(".entry", list)) {
        const changed = !!$(".changed-price:not([hidden])", entry);
        entry.innerHTML = entryBody(rows.get(entry.dataset.val));
        if (changed) $(".changed-price", entry).hidden = false;
      }
      if (anchor) {
        const delta = anchor.getBoundingClientRect().top - top;
        if (mobileScreen()) window.scrollBy(0, delta);
        else list.scrollTop += delta;
      }
      return;
    }
    if (k === "evidence") {
      if (ui.tab !== 1 && avoid()) return;
      return openTab(1, v);
    }
    if (k === "trace") return trace(api, show, x, v);
    if (k === "retry-read") return reconcile();
    if (k === "inspect-write") return inspectWrite();
    if (k === "release-write") {
      if (confirm(tr("请先核对本机记录。关闭本提示会保留输入，不重新提交。"))) {
        ui.pending = null;
        const editor = $(".sr-editor", modal);
        if (editor) editor.inert = false;
        messageBar();
      }
      return;
    }
    if (k === "held") {
      show(
        tr("未登记的草稿"),
        drafts.keys
          .map(
            (key) =>
              `<h3>${esc(ui.data.stages[key.split(":")[2]] || key.split(":").slice(1).join(" "))}</h3>${draftView(drafts.get(key).fields, ui.data)}${btn("discard-held", tr("放弃这份草稿"), "link", "", key)}`,
          )
          .join("") + btn("close", tr("返回草稿")),
      );
      return;
    }
    if (k === "discard-held") {
      if (!confirm(tr("确定放弃这份未提交草稿？"))) return;
      drafts.discard(v);
      close(true);
      render();
      return;
    }
    if (k === "close") {
      close();
      return;
    }
    if (k === "privacy-inspect" || k === "privacy-more")
      return privacyCheck(api, show, b);
    if (k === "privacy-find") {
      if (!close() || avoid()) return;
      if (!ui.data.items.some((r) => r.id === v))
        return toast(tr("请刷新清单后再定位。"), true);
      jump(v);
      render(true);
      returnFocus();
      return;
    }
    if (k === "custom-title") {
      const title = $("#create [name=title]");
      if (!title.value) {
        title.value = $("#intake-title").textContent;
        title.dispatchEvent(new Event("input", { bubbles: true }));
      }
      title.focus();
      title.select();
      return;
    }
    if (k.startsWith("lib-")) {
      if (drafts.dirty)
        return toast(tr("请先保存当前改动，再管理配置。"), true);
      return library(b, ui.data, x);
    }
    if (k === "welcome-preview") {
      const f = $("#profile");
      if (!f?.reportValidity()) return;
      if (!$("#profile [name=enabled]:checked")) {
        toast(tr("请先选择至少一个交付方向"), true);
        return reveal($("#profile [name=enabled]"));
      }
      return sendForm(f, true);
    }
    if (k.startsWith("sr-")) return setup.click(b);
    if (k === "extra-time") return reveal($("#extra [name=hours]"));
    if (k === "latest") {
      if (avoid()) return;
      close();
      return refresh();
    }
    if (k === "adjust-time") {
      const input = $("#plan [name=production]");
      if (!input || input.matches(":disabled")) return;
      if (v !== "restore" && !input.checkValidity()) {
        reveal(input);
        return;
      }
      const n =
        v === "restore"
          ? x.analysis.plan.production
          : Math.round((+input.value + Number(v)) * 100) / 100;
      if (n < 0.01 || n > 10000) {
        toast(tr("制作工时应在 0.01 到 10000 小时之间。"), true);
        return;
      }
      input.value = String(n);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (k === "basis") {
      const f = $("#plan");
      if (f.dataset.result === "valid") {
        // A WebKit pointer activation may leave focus on the body. Anchor the
        // selected basis before renderQuote replaces and refocuses the picker.
        b.focus({ preventScroll: true });
        setStatus(renderQuote(f, null, v), "valid");
      }
      return;
    }
    if (k === "result") return reveal($("#estimate"));
    if (k === "copy-local") return copy($("#unsaved").textContent, b, "local");
    if (k === "copy") {
      if ($(".letter .outdated")) {
        toast(tr("项目已更新，编辑并核对问询后再复制。"), true);
        $(".letter [data-act=decision-edit]").focus();
        return;
      }
      const text = askText(x);
      if (!text.trim()) return toast(tr("请先填写问询内容。"), true);
      return copy(text, b);
    }
    if (k === "copy-preview") return copy($(".draft", modal).textContent, b);
    if (k === "copy-code") return copy($("#pair-code").value, b, "code");
    if (k === "sample") return example();
    if (k === "try-sample") {
      analyze();
      return example(true);
    }
    if (k === "from-example") {
      $("#sample-look").remove();
      $("#create").hidden = false;
      $("textarea", modal).focus();
      return;
    }
    if (k === "save-new") {
      const f = $("#create");
      if (!f.reportValidity()) return;
      const value = read(f);
      if (JSON.stringify(value) !== ui.latest) {
        $("#first-look").innerHTML = "";
        toast(tr("内容已改变，请重新分析"));
        return;
      }
      if (f.hidden) return;
      return write("add", value, (result) => {
        if (
          f.isConnected &&
          JSON.stringify(read(f)) !== JSON.stringify(value)
        ) {
          toast(tr("原委托已保存，新输入尚未保存。"));
          return;
        }
        close(true);
        jump(result.id);
        render(true);
        returnFocus();
        toast(result.created ? tr("已加入本机清单") : tr("已存在，打开原记录"));
      });
    }
    if (k === "history") {
      const events = await api("history", { id: x.id });
      show(tr("项目历史版本"), revisions(events, ui.data));
      return;
    }
    if (k === "scenario" || k === "suggest" || k === "adopt-price")
      return applyScenario(k, v, x);
    if (k === "coverage")
      return show(tr("统计口径与最近拉取"), coverage(ui.data));
    if (k === "pulse-channels") {
      if (avoid()) return;
      close(true);
      ui.page = "plug";
      render(true);
      returnFocus();
      window.scrollTo(0, 0);
      return;
    }

    if (k === "choose-date") {
      $("#defer [name=next]").value = v;
      updateFollowChoice();
      focusOn(b);
      return;
    }
    if (k === "later") {
      if (drafts.dirty)
        return toast(tr("请先保存当前草稿，再安排日期。"), true);
      if (show(tr("稍后跟进"), followDate(x, ui.data.today)))
        updateFollowChoice();
      return;
    }
    if (k === "keep-trial") {
      ui.continuousTrial = !ui.continuousTrial;
      b.setAttribute("aria-pressed", String(ui.continuousTrial));
      b.textContent = ui.continuousTrial ? tr("✓ 连续试算中") : tr("连续试算");
      toast(
        ui.continuousTrial
          ? tr("切换项目将停在试算页，各单工时独立。")
          : tr("切换项目将先看接单判断。"),
      );
      return;
    }
    if (k === "shift") {
      if (drafts.dirty)
        return toast(tr("当前输入已保留，请先保存再切换。"), true);
      const rows = filtered(),
        pos = rows.findIndex((r) => r.id === ui.current);
      const next = rows[pos + Number(v)];
      if (pos < 0 || !next) return;
      selectProject(next.id);
      ui.tab = ui.continuousTrial && ui.tab === 2 ? 2 : 0;
      ui.mobile = true;
      render(true);
      window.scrollTo(0, 0);
      const dest = $(".fast [data-act=shift][data-val='" + v + "']:enabled");
      focusOn(dest || $("#tab-0") || main);
      return;
    }
    if (k === "help") return showHelp();
    if (k === "edit-profile") return reveal($("#profile [name=enabled]"));
    if (k === "tab" && ui.tab === +v) return focusOn(b);
    if (k === "open" && x?.id === v && mobileScreen() === false && drafts.dirty)
      return;
    if (k === "work-settle" && ui.tab === 3) return openSettlement();
    const leavingDraft = drafts.dirty;
    if (avoid()) return;
    if (k === "daily") {
      const clear =
        ui.lane === v && !ui.scope && !ui.source && !ui.service && !ui.query;
      reset();
      ui.lane = clear ? "行动清单" : v;
      ui.mobile = false;
      selectProject("");
      ui.tab = 0;
      render(true);
      focusOn($(".daily [data-val='" + v + "']"));
      return;
    }
    if (k === "slice") {
      selectProject(v);
      ui.mobile = false;
      ui.tab = 0;
      render(true);
      $("#cards").scrollTop = 0;
      const el = $(".entry[aria-current=true]");
      focusOn(el);
      el?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (leavingDraft && ["add", "filters"].includes(k)) render();
    if (k === "feedback" && x.stage === "quoted")
      return openTab(3, "op", "replied");
    if (k === "reply") return openReply(openTab, v);
    if (k === "work-settle") {
      openTab(3, "", "settled");
      return openSettlement();
    }
    if (k === "next") {
      const { tab: i, op, field } = nextAction(x);
      openTab(i, field || (op ? "op" : ""), op);
      if (i === 2) applyEstimate(x);
      return;
    }
    if (k === "issue")
      return goToIssue(x.analysis.issues.find((i) => i.code === v));
    if (k === "remove") {
      if (v === "lane") ui.lane = "行动清单";
      if (v === "scope") ui.scope = null;
      if (v === "service") ui.service = "";
      if (v === "query") ui.query = "";
      if (v === "sort") ui.sort = "priority";
      if (v === "source") ui.source = "";
      ui.mobile = false;
      render(true);
      focusOn($("[data-act=filters]"));
      return;
    }
    if (k === "hide-saved") {
      messageBar();
      returnFocus();
      return;
    }
    if (k === "view-saved" || k === "trend-project") {
      messageBar();
      jump(v);
      ui.tab = 3;
      render(true);
      returnFocus();
      window.scrollTo(0, 0);
      return;
    }
    if (k === "reload") {
      await refresh();
      focusOn($("[data-act=reload]"));
      return;
    }
    if (k === "add") {
      analyze();
      return;
    }
    if (k === "page") {
      ui.page = v;
      ui.mobile = false;
      render(true);
      focusOn($("nav [aria-current=page]"));
      window.scrollTo(0, 0);
      return;
    }
    if (k === "pair") {
      if (ui.data.paired && !confirm(tr("更换后原配对码立即失效，继续吗？")))
        return;
      return write("pair", {}, (code) => {
        render();
        if (!code.token) {
          toast(tr("已生成配对码，响应丢失。请重新生成。"), true);
          return;
        }
        show(
          tr("扩展配对码"),
          `<p>${tr("仅在你的浏览器扩展选项中粘贴。此码只能写入收藏，不能读取项目。关闭后无法再查看。")}</p>` +
            field(
              "pair",
              tr("本机配对码"),
              location.port + "." + code.token,
              'readonly id="pair-code"',
            ) +
            btn("copy-code", tr("复制配对码"), "", "copy"),
        );
      });
    }
    if (k === "revoke")
      return write("revoke", {}, () => {
        render();
        toast(tr("已撤销配对"));
      });
    if (k === "incoming") {
      const ids = v === "" ? ui.incoming : ui.data.pulls[+v]?.ids;
      if (!ids?.length) return;
      if (modal.open) close(true);
      reset();
      ui.scope = { kind: "incoming", ids: ids.slice() };
      selectProject(filtered()[0]?.id);
      ui.page = "desk";
      ui.mobile = false;
      ui.tab = 0;
      window.scrollTo(0, 0);
    }
    if (k === "ability") {
      reset();
      ui.scope = { kind: "ability", service: ui.data.abilities[+v].service };
      ui.page = "desk";
      ui.mobile = false;
      ui.tab = 0;
      window.scrollTo(0, 0);
    }
    if (k === "group") {
      reset();
      ui.tab = 0;
      window.scrollTo(0, 0);
      const g = ui.data.stats.products[+v];
      ui.scope = { kind: "group", service: g.service, niche: g.niche };
      ui.page = "desk";
      ui.mobile = false;
    }
    if (k === "filters") {
      show(
        tr("筛选与排序"),
        `<form id="filter">${select("lane", tr("跟进范围"), { ...list(lanes), 行动清单: tr("待办") }, ui.lane)}${select("service", tr("交付方向"), { "": tr("全部方向"), ...services() }, ui.service)}
  ${select(
    "source",
    tr("商机来源"),
    {
      "": tr("所有来源"),
      ...list(
        ui.data.items.map((r) => r.source),
        false,
      ),
    },
    ui.source,
  )}
  ${select("sort", tr("排序"), sortNames, ui.sort)}
  ${note(tr("待办不含排除和归档。可报价包含核实完整但尚未发出报价的跟进项目。推荐报价只含保守达标。疑似误排可进入补充证据纠正。排序和筛选保留已选历史范围。"))}<div class="row">${submit(tr("应用筛选"))}${btn("reset", tr("清空筛选与排序"), "link")}</div></form>`,
      );
      return;
    }
    if (k === "reset") {
      close();
      reset();
    }
    if (k === "lane") {
      ui.lane = v;
      ui.mobile = false;
    }
    if (k === "tab") {
      if (+v !== 2) ui.continuousTrial = false;
      openTab(+v);
      if (+v === 2) applyEstimate(x);
      return;
    }
    if (k === "open") {
      ui.selectionScroll = window.scrollY;
      selectProject(v);
      ui.mobile = true;
      ui.tab = ui.continuousTrial && ui.tab === 2 ? 2 : 0;
    }
    if (k === "back") ui.mobile = false;
    const position = $("#cards")?.scrollTop || 0;
    render(true);
    const selected = $(".entry[aria-current=true]");
    if ($("#cards") && ["back", "open"].includes(k))
      $("#cards").scrollTop = position;
    if (k === "back") {
      window.scrollTo(0, ui.selectionScroll);
      focusOn(selected || $("#search"));
    } else if (k === "open" && mobileScreen()) {
      window.scrollTo(0, 0);
      focusOn($("#tab-0"));
    } else if (k === "open") {
      focusOn(selected);
      if ($("#detail").getBoundingClientRect().top < 0) window.scrollTo(0, 0);
    } else if (k === "lane") focusOn($(".switch [aria-pressed=true]"));
    else focusOn($("#search"));
  }
  return { act };
}
