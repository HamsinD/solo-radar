import { tr } from "./language.js";
// Requests and confirmation tokens never leave this short-lived editor.
import { $ } from "./session.js";
import { note } from "./controls.js";
import { readScope, coachResult } from "./assist.js";
import { extractionDirty, extractionResult } from "./extract.js";
export function adviceController({ state, current, api, toast, modal }) {
  let ticket = "",
    scopeChoice = null;
  const formState = { seq: 0 };
  function resetAdvice() {
    formState.seq++;
    ticket = "";
    scopeChoice = null;
  }
  async function advise(task, send = false, edit = null) {
    const d = state(),
      x = current(),
      box = $("#coach-result");
    if (!box) return;
    const extract = task === "extract";
    if (
      extract &&
      (edit || send) &&
      extractionDirty(box) &&
      !confirm(tr("刷新候选会丢弃尚未带入的选择和编辑，继续吗？"))
    )
      return;
    if (!send) {
      ticket = "";
      scopeChoice = null;
    }
    if (edit) {
      try {
        scopeChoice = readScope(edit);
      } catch (e) {
        toast(e.message, true);
        return;
      }
    }
    const id = ++formState.seq;
    const source = box.closest("#create");
    const request =
      task === "review"
        ? { task }
        : source
          ? { task, text: source.elements.namedItem("text").value }
          : { task, id: x.id, v: x.v };
    if (extract) request.source = box.closest(".extract").dataset.source;
    if (d.demo) request.simulate = true;
    if (scopeChoice) request.scope = scopeChoice;
    if (send) {
      if (!ticket) return;
      request.confirm = ticket;
      ticket = "";
    }
    const old = box.querySelector(
      extract ? ".extract-results" : ".rule-result",
    );
    if (extract && old) old.inert = true;
    if (send) {
      box.querySelector(".transfer")?.remove();
      box.insertAdjacentHTML(
        "beforeend",
        note(tr("正在等待模型，不影响本地判断…")),
      );
    } else if (!edit) box.innerHTML = note(tr("正在读取本地判断…"));
    try {
      const r = await api("assist", request);
      if (id !== formState.seq || !box.isConnected) return;
      ticket = r.preview?.token || "";
      const form = extract ? $("#facts") : null;
      if (
        extract &&
        (!form || current()?.id !== x.id || current()?.v !== x.v)
      ) {
        ticket = "";
        box.innerHTML = note(tr("表单或版本发生变化，请重新提取。"), "warning");
        return;
      }
      box.innerHTML = coachResult(
        r,
        d,
        Boolean(source),
        extract ? extractionResult(r, form) : "",
      );
      if (edit && r.preview) {
        const fresh = $(".scope-editor", box);
        fresh.replaceWith(edit);
        edit.open = false;
        $(".edited-status", edit).textContent = tr("已按选择重新脱敏");
        $(".payload", box).classList.add("renewed");
        $(".payload", box).insertAdjacentHTML(
          "afterbegin",
          note(tr("已更新 · 请核对下方最终内容"), "good"),
        );
        $("summary", edit).focus();
      }
      if (source) $(".coach", modal).scrollIntoView({ block: "nearest" });
      else if (send) modal.scrollTop = 0;
    } catch (e) {
      if (id !== formState.seq || !box.isConnected) return;
      if (edit) {
        toast(e.message, true);
        return;
      }
      box.innerHTML = note(
        e.status === 409
          ? tr("项目已更新，请重读后再查看。")
          : extract && !send
            ? tr("读取失败，请重新提取。")
            : tr("读取失败，原有本地判断仍然可用。"),
        "danger",
      );
      if (old && (!extract || send)) box.prepend(old);
    } finally {
      if (extract && old) old.inert = false;
    }
  }

  return { advise, resetAdvice };
}
