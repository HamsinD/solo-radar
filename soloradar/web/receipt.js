import { tr } from "./language.js";
// Own the write lifecycle, receipt recovery and modal dismissal guards.
import {
  ui,
  $,
  drafts,
  modal,
  $$,
  main,
  item,
  toast,
  shortDate,
} from "./session.js";
import { read } from "./draftForms.js";
import { workEditing } from "./worklog.js";
import { esc, icon, btn } from "./controls.js";
import { api } from "./transport.js";
import { revisions } from "./records.js";
export function createReceipt({ getClient, getSetup }) {
  function typedCreate() {
    const f = $("#create");
    return !!f && JSON.stringify(read(f)) !== ui.createBase;
  }
  function avoid() {
    if (!drafts.dirty) return false;
    if (!confirm(tr("当前改动还没有保存，离开后会丢失。确定离开吗？")))
      return true;
    drafts.clear();
    return false;
  }
  function close(force = false) {
    if (
      !force &&
      getClient().dirty() &&
      !confirm(tr("关闭后将丢弃客户版编辑，确定关闭吗？"))
    )
      return false;
    if (
      !force &&
      workEditing() &&
      !confirm(tr("工时修改尚未保存，确定放弃吗？"))
    )
      return false;
    const next = $("#defer [name=next]");
    if (
      !force &&
      next &&
      next.value !== next.defaultValue &&
      !confirm(tr("跟进日期尚未保存，确定放弃吗？"))
    )
      return false;
    if (
      !force &&
      getSetup().dirty() &&
      !confirm(tr("当前修改尚未保存，确定放弃本次修改吗？"))
    )
      return false;
    if (
      !force &&
      typedCreate() &&
      !confirm(tr("这条需求还没有保存，确定放弃输入吗？"))
    )
      return false;
    movableNotice();
    document.body.append($("#toast"));
    getSetup().clear();
    modal.close();
    modal.innerHTML = "";
    ui.createSeq++;
    return true;
  }
  function show(title, body) {
    if (!close()) return;
    modal.innerHTML =
      '<div class="bar"><h2 id="modal-title">' +
      esc(title) +
      `</h2><button aria-label="${tr("关闭")}" data-act="close" class="quiet">` +
      icon("x") +
      "</button></div>" +
      body;
    modal.showModal();
    return true;
  }
  function messageBar(html = "", kind = "info") {
    const el = $("#notice");
    el.dataset.kind = kind;
    el.hidden = !html;
    el.innerHTML = html;
  }
  function syncWarning() {
    const text = ui.pending.result
      ? tr("已保存，列表待刷新。请只重读记录。")
      : tr("尚未收到保存回执，请先核对本机记录，避免重复登记。");
    const bar = $("#notice");
    if (modal.open) modal.prepend(bar);
    else $("#header").after(bar);
    messageBar(
      "<span>" +
        text +
        "</span>" +
        btn("retry-read", tr("重读记录"), "link", "refresh") +
        (!ui.pending.result
          ? btn("inspect-write", tr("核对记录"), "link")
          : ""),
      "danger",
    );
  }
  function movableNotice() {
    const el = $("#notice");
    if (modal.contains(el)) $("#header").after(el);
  }
  function showHeld() {
    if (ui.pending) return syncWarning();
    const visible = new Set(
      $$("form[data-draft]", main).map((x) => x.dataset.draft),
    );
    const hidden = drafts.keys.filter((k) => !visible.has(k));
    if (hidden.length)
      messageBar(
        `<span>${tr("另有")} ` +
          hidden.length +
          ` ${tr("份未提交草稿。阶段变化后仅可继续允许的操作。")}</span>` +
          btn("held", tr("查看草稿"), "link"),
      );
    else if ($("#notice [data-act=held]")) messageBar();
  }
  function commitVersion(form, submission) {
    if (!submission) return;
    const expected =
      form.id === "extra"
        ? ui.data.extras
        : form.id === "profile"
          ? ui.data.profile.v
          : item()?.v;
    if (submission.version !== expected)
      throw Object.assign(Error(tr("已更新，请对照修改")), { status: 409 });
  }
  async function write(path, data, done, form = null) {
    if (ui.pending) {
      syncWarning();
      return;
    }
    const snapshot = drafts.submitted(form);
    commitVersion(form, snapshot);
    const id = crypto.randomUUID().replaceAll("-", "");
    const job = { id, path, data: { id: data.id }, snapshot, done };
    ui.inFlight = true;
    try {
      try {
        job.result = await api(path, data, { "X-Operation": id });
      } catch (e) {
        if (e.status && e.status < 500) throw e;
        ui.pending = job;
        syncWarning();
        return;
      }
      ui.pending = job;
      await reconcile();
    } finally {
      ui.inFlight = false;
    }
  }
  async function reconcile() {
    if (!ui.pending) return;
    const job = ui.pending;
    let fresh;
    try {
      fresh = await api("state", null, { "X-Read-Operation": job.id });
    } catch {
      syncWarning();
      return;
    }
    const answer = job.result ?? fresh.receipt;
    if (!answer) {
      syncWarning();
      toast(tr("未找到对应回执，请核对记录后再操作。"), true);
      return;
    }
    const version = answer.v ?? (job.snapshot?.version || 0) + 1;
    drafts.acknowledge(job.snapshot, version);
    ui.pending = null;
    movableNotice();
    messageBar();
    ui.data = job.path === "ai-config" ? { ...ui.data, ai: fresh.ai } : fresh;
    job.done(answer);
    showHeld();
  }
  async function inspectWrite() {
    if (!ui.pending || ui.pending.result) return;
    const job = ui.pending;
    const fresh = await api("state", null, { "X-Read-Operation": job.id });
    if (fresh.receipt) {
      job.result = fresh.receipt;
      return reconcile();
    }
    const x = fresh.items.find((i) => i.id === job.data.id);
    const msg = x
      ? x.title +
        tr(" · 最新版本 v") +
        x.v +
        tr("，") +
        ui.data.stages[x.stage] +
        tr("，") +
        shortDate(x.updated)
      : job.path === "pull"
        ? fresh.pulls
            .slice(0, 4)
            .map(
              (s) => s.source + " " + shortDate(s.at) + tr(" 新增 ") + s.added,
            )
            .join(tr("，"))
        : tr("本机共 ") +
          fresh.items.length +
          tr(" 个项目，能力设置 v") +
          fresh.profile.v +
          tr("，找单工时 v") +
          fresh.extras;
    const area = $("#notice");
    let detail = "";
    if (x) {
      const events = await api("history", { id: x.id });
      detail = `<details class="receipt-history"><summary>${tr("核对本机历史记录")}</summary>${revisions(events.slice(0, 5), fresh)}</details>`;
    }
    area.innerHTML =
      "<span>" +
      esc(msg) +
      `${tr("。尚未取得写入回执，请先核实结果。")}</span>` +
      btn("retry-read", tr("再查回执"), "link") +
      btn("release-write", tr("保留草稿并返回"), "link") +
      detail;
  }
  function signalPending() {
    if (!ui.pending) return false;
    syncWarning();
    return true;
  }
  return {
    show,
    showHeld,
    close,
    avoid,
    signalPending,
    write,
    messageBar,
    syncWarning,
    reconcile,
    inspectWrite,
    typedCreate,
  };
}
