import { tr } from "./language.js";
// Local intake dialog, example isolation and clipboard feedback.
import { ui, $, modal, toast, main } from "./session.js";
import { original } from "./finder.js";
import { read } from "./draftForms.js";
import { api } from "./transport.js";
import { note, btn, field, submit, esc, tag } from "./controls.js";
import { markedBrief } from "./signals.js";
import { intakeTitle } from "./intake.js";
import { runway } from "./quote.js";
export function createIntake({ show }) {
  async function example(standalone = false) {
    const f = $("#create"),
      original = JSON.stringify(read(f)),
      seq = ++ui.createSeq;
    const a = await api("preview", {
      text: ui.data.sample,
      source: tr("示例"),
      url: "",
    });
    if (
      seq !== ui.createSeq ||
      !f.isConnected ||
      original !== JSON.stringify(read(f))
    )
      return;
    f.hidden = true;
    const aside = document.createElement("section");
    aside.id = "sample-look";
    aside.innerHTML =
      `<h3>${tr("试用示例")}</h3>` +
      note(
        standalone
          ? tr("示例只供预览，不写入清单。关闭后可继续设置个人能力。")
          : tr("示例只供预览，不写入清单。返回后可继续编辑原委托。"),
      ) +
      "<blockquote>" +
      markedBrief(ui.data.sample) +
      "</blockquote>" +
      previewItem(a, true) +
      (standalone
        ? btn("close", tr("继续设置"), "primary", "back")
        : btn("from-example", tr("返回我的需求"), "primary", "back"));
    modal.append(aside);
    $("button", aside).focus();
  }
  function analyze() {
    show(
      tr("分析一条需求"),
      `<form id="create"><label>${tr("需求原文")}<textarea name="text" rows="5" maxlength="8000" required placeholder="${tr("例如，想合并 15 份 Excel，每周自动对账，预算 1500 元。")}"></textarea></label>
 ${intakeTitle()}
 <div class="fields">${field("source", tr("渠道"), tr("手动录入"), 'maxlength="45" required')}${field("url", tr("原帖链接（可选）"), "", 'type="url" maxlength="4096"')}</div>
 ${note(tr("立即分析只在本机运行。请先删除个人信息、密钥及未授权内容。"))}
 <div class="row">${submit(tr("立即分析"))}${btn("sample", tr("试用示例"), "link")}</div><div id="first-look"></div></form>`,
    );
    ui.createBase = JSON.stringify(read($("#create")));
    ui.latest = "";
    $("textarea", modal).focus();
  }
  function previewItem(a, sample = false) {
    return `<div class="bar rule" role="status"><h3>${esc(a.name)}</h3>${tag(tr(a.lane), a.skip || a.lane === "需缩范围" ? "danger" : a.lane === "待核实" ? "warn" : "")}</div>
 <p>${esc(a.reasons.join(tr("，")))}</p>
 ${!ui.data.profile.configured ? note(tr("按通用假设试算，请在能力地图选择希望承接的方向。"), "warning") : ""}
 ${a.skip ? "" : runway(a)}${a.draft ? `<p class="draft">${esc(a.draft)}</p>` : ""}
 <div class="row">${sample ? "" : btn("save-new", tr("保存到清单"), "primary", "save")}${!sample && a.draft ? btn("copy-preview", tr("复制草稿"), "", "copy") : ""}${sample ? "" : btn("sr-preview", tr("辅助研判"), "link", "spark")}</div>`;
  }
  const copied = new WeakMap();
  async function copy(t, b, type = "draft") {
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t);
      const prev = copied.get(b);
      const html = prev?.html || b.innerHTML;
      clearTimeout(prev?.timer);
      if (b.isConnected) {
        b.textContent = tr("已复制 ✓");
        const timer = setTimeout(() => {
          b.innerHTML = html;
          copied.delete(b);
        }, 1500);
        copied.set(b, { html, timer });
      }
      toast(
        {
          draft: tr("草稿已复制，尚未发送或登记联系。"),
          client: tr("已复制客户版简版报价，发送前请再核对。"),
          code: tr("配对码已复制，请只粘贴至本机扩展。"),
          local: tr("已复制本页输入。"),
        }[type],
      );
    } catch {
      const field = document.createElement("textarea");
      field.readOnly = true;
      field.setAttribute("aria-label", tr("待手动复制的内容"));
      field.value = t;
      (modal.open ? modal : main).prepend(field);
      field.focus();
      field.select();
      field.addEventListener("blur", () => field.remove(), { once: true });
      toast(tr("剪贴板不可用，已选中文本，请手动复制。"));
    }
  }
  return { previewItem, analyze, copy, example };
}
