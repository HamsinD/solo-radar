import { tr } from "./language.js";
// Validate form actions and restore focus after writes and conflicts.
import {
  ui,
  $,
  item,
  $$,
  main,
  drafts,
  toast,
  mobileScreen,
} from "./session.js";
import { api } from "./transport.js";
import { profileData, read, changePayload } from "./draftForms.js";
import { diffView, compare } from "./records.js";
import { trial } from "./quote.js";
import { afterReviewSave } from "./reply.js";
import { intakeView } from "./intake.js";
import { note, btn, esc } from "./controls.js";
import { receipt } from "./discover.js";
export function createSubmitForms({
  show,
  signalPending,
  client,
  setup,
  write,
  close,
  filtered,
  render,
  focusOn,
  previewItem,
  analyze,
  selectProject,
  messageBar,
  returnFocus,
}) {
  function editorConflict(editor, fresh, base, remote) {
    $(".editor-conflict")?.remove();
    const alert = document.createElement("section");
    alert.className = "editor-conflict";
    alert.tabIndex = -1;
    alert.setAttribute("role", "alert");
    const work = editor.id === "work-edit";
    const existing = Number(editor.dataset.line || 0);
    const editable =
      ((!work && editor.dataset.mode === "offer") || remote.stage === "won") &&
      (!existing || remote.worklog?.some((x) => x.workId === existing));
    const canLoad = editable && !drafts.dirty;
    const text = !editable
      ? tr("项目已结算或该记录已撤销。请复制所需内容后关闭。")
      : drafts.dirty
        ? tr("主表单也有未保存改动。请先复制所需内容，再返回主表单核对。")
        : tr("可载入新版，保留输入。核对后再提交。");
    alert.innerHTML =
      note(
        tr("已更新到 v") + remote.v + tr("，当前输入仍在。") + text,
        "danger",
      ) + compare([base, remote], [tr("编辑前"), tr("最新记录")], fresh);
    if (canLoad) {
      const load = document.createElement("button");
      load.type = "button";
      load.className = "secondary";
      load.textContent = tr("载入新版并保留输入");
      alert.append(load);
      load.addEventListener("click", () => {
        if (
          ui.busy ||
          ui.pending ||
          !editor.isConnected ||
          item()?.id !== base.id ||
          item().v !== base.v
        )
          return;
        ui.data = fresh;
        alert.remove();
        if (work) editor.dataset.version = remote.v;
        else client.rebase(remote);
        render();
        $("input:not([type=hidden])", editor)?.focus();
        toast(tr("已保留输入。请核对变动并重新提交。"));
      });
    }
    editor.before(alert);
    focusOn(alert);
  }
  async function conflict() {
    const fresh = await api("state");
    let base, local, remote;
    if (ui.page === "map") {
      base = ui.data.profile;
      local = profileData($("#profile"));
      remote = fresh.profile;
    } else if (ui.page === "chart") {
      const f = $("#extra"),
        ch = f.elements.source.value;
      const values = (d) => ({
        source: ch,
        hours: d.stats.channels.find((r) => r.name === ch)?.extra || 0,
        v: d.extras,
      });
      base = values(ui.data);
      local = { ...base, ...read(f) };
      remote = values(fresh);
    } else {
      const clean = ({
        analysis,
        possibleSample,
        realized,
        workSummary,
        ...r
      }) => r;
      base = clean(item());
      remote = clean(fresh.items.find((x) => x.id === ui.current));
      const editor = $("#work-edit,#client-editor");
      if (editor) return editorConflict(editor, fresh, base, remote);
      local = structuredClone(base);
      for (const f of $$("form[data-dirty=yes]", main)) {
        const { op, ...fields } = changePayload(f, read(f));
        if (f.id === "stage") {
          local.stage = op;
          if (op === "settled" || op === "won")
            local[op === "won" ? "sale" : "paid"] = fields;
          else if (op === "replied") local.reply = fields.reason;
          else Object.assign(local, fields);
        } else if (f.id === "plan")
          local.plan = { ...base.plan, ...fields.plan };
        else if (f.id === "facts") {
          local.facts = fields.facts;
          if (fields.confirmActive) local.verifiedWhy = fields.confirmReason;
        } else Object.assign(local, fields);
      }
    }
    show(tr("记录已有更新"), diffView(base, local, remote, ui.data));
  }
  async function sendForm(f, trial = false) {
    if (signalPending()) return;
    if (f.id === "client-editor") return client.preview(f);
    if (f.classList.contains("sr-editor")) return setup.submit(f);
    const raw = read(f);
    if (f.id === "defer") {
      const currentRow = item();
      if (!currentRow || currentRow.brief || drafts.dirty) return;
      return write(
        "change",
        {
          op: "memo",
          id: currentRow.id,
          v: currentRow.v,
          note: currentRow.note,
          next: raw.next,
        },
        () => {
          close(true);
          const stay = filtered().some((x) => x.id === currentRow.id);
          if (!stay) {
            ui.mobile = false;
            ui.tab = 0;
          }
          render();
          focusOn(
            $(".fast [data-act=later]") ||
              $(".entry[aria-current=true]") ||
              main,
          );
          toast(tr("已安排 ") + raw.next + tr(" 跟进，仅记录在本机。"));
        },
      );
    }
    if (f.id === "create") {
      let seq = ++ui.createSeq;
      const result = await api("preview", raw);
      if (seq !== ui.createSeq || !f.isConnected) return;
      ui.latest = JSON.stringify(raw);
      $("#first-look").innerHTML =
        intakeView(result.intake) + previewItem(result);
      $("#first-look").scrollIntoView({ block: "nearest" });
      return;
    }
    if (f.id === "filter") {
      ({
        sort: ui.sort,
        source: ui.source,
        service: ui.service,
        lane: ui.lane,
      } = raw);
      close();
      render(true);
      $("[data-act=filters]")?.focus({ preventScroll: true });
      return;
    }
    if (f.id === "profile") {
      return write(
        "profile",
        profileData(f),
        () => {
          if (!drafts.dirty) ui.page = "desk";
          ui.mobile = false;
          render(!drafts.dirty);
          toast(
            drafts.dirty
              ? tr("原设置已保存，后续修改仍在编辑")
              : tr("已更新能力和试算假设"),
          );
          if (!drafts.dirty) window.scrollTo(0, 0);
          if (trial && !drafts.dirty) analyze();
        },
        f,
      );
    }
    if (f.id === "extra") {
      return write(
        "track",
        { ...raw, v: ui.data.extras },
        () => {
          render();
          $("#extra").parentElement.open = true;
          toast(tr("累计工时已更新"));
        },
        f,
      );
    }
    if (f.id === "import") {
      const file = raw.file;
      if (!file || !file.size || file.size > 800000)
        throw Error(tr("请选择 800 KB 以内的非空文件"));
      return write(
        "import",
        {
          content: await file.text(),
          format: file.name.split(".").at(-1).toLowerCase(),
        },
        (result) => {
          render();
          toast(
            tr("已导入 ") +
              result.added +
              tr(" 条，重复 ") +
              result.duplicates +
              tr(" 条"),
          );
        },
      );
    }
    if (f.id === "pull") {
      const keys = new FormData(f).getAll("channel");
      if (!keys.length) throw Error(tr("请先选择渠道"));
      $("button[type=submit]", f).textContent = tr("正在读取公开入口…");
      try {
        return await write("pull", { keys, v: ui.data.radar.v }, (out) => {
          render();
          ui.incoming = out.flatMap((r) => r.ids || []);
          const missed = out.filter((r) => r.status === "未覆盖").length,
            partial = out.filter((r) => r.status === "部分").length;
          const label =
            missed === out.length
              ? tr("全部未覆盖，请检查渠道状态后重试。")
              : missed || partial
                ? tr(
                    "部分完成 · {0} 个未覆盖，{1} 个只读到部分范围。请展开渠道状态查看限制。",
                    missed,
                    partial,
                  )
                : tr("已读取 {0} 个入口，以本次读取范围为准。", out.length);
          show(
            tr("本次拉取"),
            note(label, missed || partial ? "warning" : "") +
              out.map(receipt).join("") +
              (ui.incoming.length
                ? btn(
                    "incoming",
                    tr("查看本次入库 ") + ui.incoming.length + tr(" 项"),
                    "primary",
                    "desk",
                  )
                : btn("page", tr("返回商机"), "primary", "desk", "desk")),
          );
        });
      } finally {
        if (f.isConnected) setup.tally();
      }
    }
    const x = item(),
      index = filtered().findIndex((r) => r.id === ui.current);
    const payload = changePayload(f, raw);
    const finish = f.id === "facts" ? afterReviewSave(f) : null;
    if (f.id === "plan" && f.dataset.result !== "valid")
      throw Error(tr("请等待最新试算结果"));
    return write(
      "change",
      { id: x.id, v: x.v, ...payload },
      (res) => {
        finish?.();
        if (f.id === "facts" && !drafts.dirty) ui.tab = 0;
        if (f.id === "stage" && !drafts.get(f.dataset.draft))
          ui.activeStage = "";
        const group = filtered(),
          removed = !group.some((r) => r.id === res.id);
        const oldY = window.scrollY;
        const focus = document.activeElement;
        const input = focus?.form
          ? {
              id: focus.form.id,
              name: focus.name,
              start: focus.selectionStart,
              end: focus.selectionEnd,
            }
          : null;
        const moved = removed && !drafts.dirty;
        if (moved) {
          selectProject(
            group[Math.min(Math.max(index, 0), group.length - 1)]?.id || "",
          );
          ui.tab = 0;
          ui.mobile = false;
        }
        render();
        if (moved) {
          const saved = ui.data.items.find((x) => x.id === res.id);
          messageBar(
            `<span>${tr("已保存 · 已移入{0}，原筛选保留。", esc(tr(saved.analysis.lane)))}</span>${btn("view-saved", tr("查看刚保存项目"), "link", "", res.id)}${btn("hide-saved", tr("关闭提示"), "link")}`,
          );
          window.scrollTo(0, mobileScreen() ? ui.selectionScroll : 0);
          focusOn($("#notice [data-act=view-saved]"));
        } else if (input) {
          const f = document.getElementById(input.id);
          const el = input.name
            ? f?.elements.namedItem(input.name)
            : f?.querySelector("[type=submit]");
          if (el) {
            focusOn(el);
            if (input.start != null && el.setSelectionRange)
              el.setSelectionRange(input.start, input.end);
            window.scrollTo(0, oldY);
          } else returnFocus();
        } else returnFocus();
        toast(
          tr("已保存到本机 · v") +
            res.v +
            (drafts.dirty ? tr("，另有未保存输入") : ""),
        );
      },
      f,
    );
  }
  return { sendForm, conflict };
}
