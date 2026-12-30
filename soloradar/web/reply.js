import { tr, labelsForLanguage } from "./language.js";
// Reply notes live only in this tab. They are deliberately outside #facts,
// so FormData, project updates, model previews and navigation cannot pick them up.
import { $, $$, ui, item, toast, drafts } from "./session.js";
import { esc, icon } from "./controls.js";
import { snapshot } from "./drafts.js";

const pending = new Map();
const forms = new WeakMap();
const areas = labelsForLanguage(() => ({
  scope: tr("范围与交期"),
  budget: tr("整单预算"),
  accept: tr("验收与修改"),
  rights: tr("样本授权"),
  active: tr("仍在征集"),
  buyer: tr("买方身份"),
  service: tr("交付方向"),
  pilot: tr("本单试做"),
  cost: tr("工时与费用"),
}));
const groupOf = {
  role: "buyer",
  kind: "budget",
  low: "budget",
  high: "budget",
  strict: "budget",
  proof: "budget",
  confirmActive: "active",
  confirmReason: "active",
  review_accept: "accept",
  review_rights: "rights",
  review_pilot: "pilot",
};
export const hasReplyDraft = (id) => pending.has(id);

window.addEventListener("beforeunload", (e) => {
  if (!pending.size) return;
  e.preventDefault();
  e.returnValue = true;
});

function chip(code) {
  return `<button type="button" data-review-key="${code}" aria-pressed="false">${icon("check")}${esc(areas[code])}</button>`;
}
function modeButton(mode, caption) {
  return `<button type="button" data-review-mode="${mode}" aria-pressed="${mode === "full"}">${caption}</button>`;
}
export function replyPanel(x, locked = false) {
  const saved = pending.get(x.id);
  if (locked)
    return saved
      ? `<details id="reply-archive" data-id="${esc(x.id)}">
    <summary>${tr("本页还有暂存回复，项目已锁定")}</summary>
    <blockquote>${esc(saved.words)}</blockquote><p>${esc(saved.summary)}</p>
    <button type="button" class="link">${tr("清除暂存")}</button></details>`
      : "";
  return `<section id="reply-panel" aria-label="${tr("补充证据方式")}" data-id="${esc(x.id)}">
  <div class="review-modes" role="group" aria-label="${tr("选择核对方式")}">
  ${modeButton("reply", tr("已有回复"))}${modeButton("self", tr("自己核对"))}${modeButton("full", tr("完整表单"))}
  </div>
  <div id="reply-pad" hidden>
    <label>${tr("客户原话")}<textarea id="reply-words" rows="3" autocomplete="off" maxlength="1800" placeholder="${tr("例如 周五交对账模板，后续每周由我们自己跑。")}">${esc(saved?.words)}</textarea></label>
    <p class="meta">${tr("仅本页暂存。请去掉姓名和联系方式。不会登记或发给模型。")}</p>
    <label>${tr("待核对的要点（可选）")}<textarea id="reply-summary" rows="2" autocomplete="off" maxlength="400" placeholder="${tr("例如 只交一次模板，不含每周对账服务。")}">${esc(saved?.summary)}</textarea></label>
  </div>
  <div id="reply-context" hidden>
    <div class="bar"><b>${tr("客户回复 · 待核对")}</b><button type="button" class="link" data-review-command="edit">${tr("编辑暂存")}</button></div>
    <p id="reply-quote"></p><p id="reply-keypoint"></p>
    <button type="button" class="secondary" data-review-command="use" hidden>${tr("带入范围草稿")}</button>
  </div>
  <div id="review-topics" hidden>
    <h3 id="review-question"></h3>
    <div class="review-keys" role="group" aria-labelledby="review-question">${Object.keys(areas).map(chip).join("")}</div>
    <p class="meta" id="review-guidance"></p>
  </div>
  <div class="review-buttons" id="reply-steps" hidden>
    <button type="button" data-review-command="stash">${tr("暂存并返回")}</button>
    <button type="button" class="primary" data-review-command="check">${tr("核对新增信息")}</button>
  </div>
  <div class="review-buttons" id="reply-state" hidden>
    <span class="meta" id="reply-label"></span>
    <button type="button" class="link" data-review-command="continue">${tr("核对新增信息")}</button>
    <button type="button" class="link" data-review-command="clear">${tr("清除暂存")}</button>
  </div>
  </section>`;
}

// Compare with the complete, pre-restore form. Hidden fields never become
// empty placeholders when the user switches between focused and full editing.
function modified(form, initial) {
  const values = snapshot(form);
  return Object.keys(values).filter(
    (k) => values[k] !== initial[k] || form.elements[k]?.validity.badInput,
  );
}
export function mergeEvidence(form, payload) {
  const info = forms.get(form);
  if (!info) return payload;
  const before = info.row.facts,
    after = payload.facts;
  const changes = new Set(modified(form, info.initial));
  for (const k of Object.keys(after)) {
    if (k === "budget") {
      if (![...changes].some((n) => groupOf[n] === "budget"))
        after.budget = before.budget ?? null;
    } else if (k === "verdicts") {
      for (const code of Object.keys(after.verdicts)) {
        if (!changes.has("review_" + code))
          after.verdicts[code] = before.verdicts?.[code] ?? "待核";
      }
    } else if (!changes.has(k) && Object.hasOwn(before, k))
      after[k] = before[k];
  }
  return payload;
}

// Only a matching write receipt may consume a note. Edits made while the
// submission is in flight belong to a different draft.
export function afterReviewSave(form) {
  const id = forms.get(form)?.row.id;
  const saved = pending.get(id);
  const finish = $("#review-finish", form);
  if (!saved || !finish?.checked || finish.closest("[hidden]")) return;
  return () => {
    if (
      finish.checked &&
      pending.get(id) === saved &&
      !drafts.get(form.dataset.draft)
    )
      pending.delete(id);
  };
}

export function openReply(openTab, mode = "reply") {
  const row = item();
  if (!row || row.brief || ["won", "lost", "settled"].includes(row.stage))
    return;
  openTab(1);
  const context = forms.get($("#facts"));
  if (context?.row.id === row.id) context.show(mode || "reply");
}

export function reviewField(field) {
  forms.get($("#facts"))?.focusField(groupOf[field] || field);
}

export function bindReply(form) {
  if (forms.has(form)) return;
  const archive = $("#reply-archive");
  if (archive) {
    $("button", archive).onclick = () => {
      if (!confirm(tr("清除本页暂存的文字？历史记录会保留。"))) return;
      pending.delete(archive.dataset.id);
      archive.remove();
      $("#tab-1")?.focus();
    };
    return;
  }
  const panel = $("#reply-panel"),
    row = item();
  if (!panel || panel.dataset.id !== row?.id) return;
  const q = (selector) => $(selector, panel);
  const words = q("#reply-words"),
    summary = q("#reply-summary");
  const initial = snapshot(form);
  const missing = row.analysis.issues.filter(
    (i) => i.view === "facts" && areas[i.code],
  );
  const first = missing.find((i) => i.owner === "本人") || missing[0];
  const own = new Set(first ? [first.code] : []);
  const chosen = new Set(pending.get(row.id)?.keys || []);
  let mode = "full";
  const current = () => (mode === "self" ? own : chosen);
  const changedAreas = () =>
    new Set(modified(form, initial).map((k) => groupOf[k] || k));
  const focus = (el) => {
    if (!el || !el.getClientRects().length) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", behavior: "instant" });
  };
  function remember() {
    if (!words.value.trim() && !summary.value.trim()) {
      pending.delete(row.id);
      return;
    }
    pending.set(row.id, {
      words: words.value,
      summary: summary.value,
      keys: [...chosen],
      v: pending.get(row.id)?.v ?? row.v,
    });
  }
  function render() {
    const full = mode === "full",
      writing = mode === "reply",
      checking = mode === "new";
    const changed = changedAreas(),
      visible = new Set([...current(), ...changed]);
    const saved = pending.get(row.id);
    const stale = saved && saved.v !== row.v;
    const text = saved ? saved.words : row.reply || "";
    panel.dataset.mode = mode;
    for (const b of $$("[data-review-mode]", panel))
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.reviewMode === (checking ? "reply" : mode)),
      );
    q("#reply-pad").hidden = !writing;
    q("#reply-steps").hidden = !writing;
    q("#reply-state").hidden = !saved && (!row.reply || checking || writing);
    q("#reply-label").textContent = saved
      ? stale
        ? tr("项目已有更新，请对照新记录核实暂存内容。")
        : tr("回复已暂存在本页，刷新后会丢失。")
      : tr("有已登记的回复");
    q("[data-review-command=clear]").hidden = !saved;
    q("[data-review-command=continue]").hidden = writing || checking;
    q("[data-review-command=stash]").disabled = !saved;
    q("#reply-context").hidden = !checking || (!text && !saved?.summary);
    q("[data-review-command=edit]").textContent = saved
      ? tr("编辑暂存")
      : tr("补记新回复");
    q("#reply-quote").textContent = text;
    q("#reply-keypoint").textContent = saved?.summary
      ? tr("要点　") + saved.summary
      : "";
    q("[data-review-command=use]").hidden =
      stale ||
      !saved?.summary.trim() ||
      !chosen.has("scope") ||
      saved.summary.trim().replace(/[\r\n]+/g, "，") ===
        form.elements.scope.value;
    q("#review-topics").hidden = full;
    q("#review-question").textContent = writing
      ? tr("这条回复说清了什么？")
      : checking
        ? tr("本次核对哪些信息？")
        : tr("需要自己核对什么？");
    const keys = $$("[data-review-key]", panel);
    for (const b of keys) {
      const code = b.dataset.reviewKey;
      b.hidden =
        mode === "self"
          ? !missing.some((i) => i.code === code) && !visible.has(code)
          : ["pilot", "cost"].includes(code) && !changed.has(code);
      b.setAttribute(
        "aria-pressed",
        String((writing ? chosen : visible).has(code)),
      );
    }
    const guidance = q("#review-guidance");
    guidance.textContent = writing
      ? tr("可多选，也可先暂存。核对时只展开相关字段。")
      : changed.size
        ? tr("已改动的字段始终展开。保存时只合并你的修改。")
        : mode === "self" && !missing.length && !visible.size
          ? tr("当前没有待补证据，调整已有信息请切换到完整表单。")
          : visible.size
            ? tr("按需选择。未改动的证据和已发版本保留。")
            : tr("选择上方项目，展开相应字段。");
    form.hidden = writing || (!full && !visible.size);
    form.dataset.focused = full ? "no" : "yes";
    for (const el of $$("[data-proof]", form))
      el.hidden =
        !full && !el.dataset.proof.split(" ").some((k) => visible.has(k));
    const save = $("button[type=submit]", form);
    save.disabled = !full && !changed.size;
    const finish = $("#review-finish", form);
    finish.closest("label").hidden = !checking || !saved;
    if (!checking || !saved) finish.checked = false;
  }
  function show(next, move = true) {
    mode = next;
    render();
    if (!move) return;
    const selected = q("[data-review-key][aria-pressed=true]:not([hidden])");
    if (mode === "reply") focus(words);
    else if (mode === "full") focus(q("[data-review-mode=full]"));
    else
      focus(
        selected ||
          q("[data-review-key]:not([hidden])") ||
          q("[data-review-mode=self]"),
      );
  }
  forms.set(form, {
    row,
    initial,
    show,
    focusField(key) {
      if (!Object.hasOwn(areas, key)) return;
      own.clear();
      own.add(key);
      show("self", false);
    },
  });
  panel.addEventListener("input", () => {
    $("#review-finish", form).checked = false;
    remember();
    render();
  });
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || ui.inFlight || ui.pending || ui.busy || item()?.id !== row.id)
      return;
    if (b.dataset.reviewMode) return show(b.dataset.reviewMode);
    const key = b.dataset.reviewKey;
    if (key) {
      if (mode !== "reply" && changedAreas().has(key))
        return toast(tr("这项有未保存改动，还原原值后可收起。"));
      const selected = current();
      if (selected.has(key)) selected.delete(key);
      else selected.add(key);
      if (mode !== "self") {
        $("#review-finish", form).checked = false;
        remember();
      }
      render();
      return;
    }
    switch (b.dataset.reviewCommand) {
      case "edit":
        return show("reply");
      case "check":
      case "continue":
        return show("new");
      case "stash":
        if (drafts.dirty) {
          show("full");
          return toast(tr("回复已暂存。请先核对表单中未保存的修改。"));
        }
        $("#tab-0").click();
        toast(tr("回复已暂存在本页，未登记联系。"));
        return;
      case "clear":
        if (
          !confirm(
            tr("清除本页暂存的原话和要点？已录入的证据与历史记录会保留。"),
          )
        )
          return;
        pending.delete(row.id);
        words.value = summary.value = "";
        chosen.clear();
        return show(changedAreas().size ? "full" : "reply");
      case "use": {
        const memo = pending.get(row.id);
        if (!memo || memo.v !== row.v || !chosen.has("scope")) return;
        const target = form.elements.scope;
        const text = memo.summary.trim().replace(/[\r\n]+/g, "，");
        if (
          target.value.trim() &&
          target.value !== text &&
          !confirm(tr("将替换现有范围文字。只带入草稿，核对后再保存。继续吗？"))
        )
          return;
        target.value = text;
        target.dispatchEvent(new Event("input", { bubbles: true }));
        focus(target);
      }
    }
  });
  // A positive decision applies only to its original proof. Retain negative
  // decisions until the user explicitly changes them, as in candidate import.
  const automatic = new Set();
  form.addEventListener("input", ({ target }) => {
    const key = target.name;
    const name = key === "buyer" ? "role" : "review_" + key;
    const status = form.elements.namedItem(name);
    if (
      status &&
      status.value === initial[name] &&
      ["买方", "已授权", "已约定", "通过"].includes(status.value) &&
      target.value !== initial[key]
    ) {
      status.value = "待核";
      automatic.add(key);
      toast(tr("依据已变化，请重新确认相关状态。"));
    } else if (
      status &&
      target.value === initial[key] &&
      automatic.delete(key) &&
      status.value === "待核"
    ) {
      status.value = initial[name];
    } else if (key === "role" || key.startsWith("review_"))
      automatic.delete(groupOf[key]);
    render();
  });
  form.addEventListener(
    "invalid",
    (e) => {
      if (e.target.closest("[hidden]")) show("full", false);
    },
    true,
  );
  render();
}
