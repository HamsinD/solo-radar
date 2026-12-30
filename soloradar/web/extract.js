import { tr } from "./language.js";
// Suggestions live only in the open dialog. Applying changes merely fires the
// normal draft input event. Only the existing evidence form can persist them.
import { esc, tag, note, budget } from "./controls.js";

const allowed = new Set(["scope", "buyer", "accept", "rights"]);
const cards = (root) => [...root.querySelectorAll(".extract-card")];
const draft = (card) => card.querySelector("textarea");
const confirmed = (card) => card.dataset.choice === "accept";
const changed = (card) => draft(card).value !== draft(card).defaultValue;

export function extractionTop(row) {
  const toggle = (source, label) =>
    `<button type="button" data-act="sr-extract-source" data-val="${source}" aria-pressed="${source === "brief"}">${label}</button>`;
  return `<div class="coach extract" data-task="extract" data-source="brief" data-project="${esc(row.id)}">
   <div class="extract-source" role="group" aria-label="${tr("提取来源")}">${toggle("brief", tr("委托原文"))}${row.reply ? toggle("reply", tr("买方回复")) : `<small>${tr("登记回复后可切换来源")}</small>`}</div>
   <p class="meta">${tr("先核对原句，可编辑再采纳。只带入已选项，仍需回到表单保存。")}</p>
   <div id="coach-result"></div></div>`;
}

const content = (card) =>
  draft(card)
    .value.trim()
    .replace(/[\r\n]+/g, tr("，"));
const skipped = (card) => card.dataset.choice === "skip";

export function extractionDirty(root) {
  return cards(root).some((c) => !skipped(c) && (changed(c) || confirmed(c)));
}

// A common prefix/suffix makes short edits easy to spot. Quoted evidence
// stays unchanged even when a user rewrites the suggestion in the editor.
function diff(before, next) {
  const a = [...before],
    b = [...next];
  let lo = 0,
    endA = a.length,
    endB = b.length;
  while (lo < endA && lo < endB && a[lo] === b[lo]) lo++;
  while (endA > lo && endB > lo && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const previous =
    esc(a.slice(0, lo).join("")) +
    (endA === lo ? "" : `<del>${esc(a.slice(lo, endA).join(""))}</del>`) +
    esc(a.slice(endA).join(""));
  if (!before) return `<span>${tr("当前未填写")}</span>`;
  const added = b.slice(lo, endB).join("");
  return `<span><b>${tr("表单当前值")}</b> ${previous}</span>${added ? `<span><b>${tr("新增文字")}</b> <ins>${esc(added)}</ins></span>` : ""}`;
}

function badge(before, value) {
  if (!value) return tr("请输入候选内容");
  return before === value
    ? tr("与当前相同")
    : before
      ? tr("替换原文")
      : tr("新增");
}

function quoteCard(item, source, form) {
  const current = form.elements.namedItem(item.key).value;
  const same = current.trim() === item.value.trim();
  const label = esc(item.label);
  return `<section class="extract-card" data-origin="${source === "模型建议" ? "model" : "local"}" data-field="${item.key}" data-before="${esc(current)}" aria-labelledby="extract-${item.key}">
  <div class="extract-title"><h3 id="extract-${item.key}">${label}</h3>${tag(source, source === "模型建议" ? "candidate-source" : "")}</div>
  <div class="extract-current">${diff(current.trim(), item.value.trim())}</div>
  <div class="extract-edit">
    <label>${tr("候选文字")} <span class="extract-difference">${badge(current.trim(), item.value.trim())}</span>
      <textarea rows="2" maxlength="400" aria-label="${tr("编辑{0}候选文字", label)}" aria-describedby="extract-proof-${item.key} extract-question-${item.key}">${esc(item.value)}</textarea>
    </label>
  </div>
  <div class="extract-proof" id="extract-proof-${item.key}"><b>${tr("原文依据")}</b>${item.evidence.map((q) => `<q><mark>${esc(q)}</mark></q>`).join("")}</div>
  <p class="extract-question" id="extract-question-${item.key}">${esc(item.uncertainty)}</p>
  <div class="extract-actions">
    <button type="button" data-act="sr-extract-skip" aria-pressed="false" class="link">${tr("忽略")}</button>
    <button type="button" data-act="sr-extract-accept" aria-pressed="false" ${same ? "disabled" : ""}>${tr("采纳这项")}</button>
  </div>
  </section>`;
}

function counts(total, selected, ignored) {
  return tr("已选 {0} / {1} · 忽略 {2}", selected, total, ignored);
}
function progress(total) {
  return `<div class="extract-commit">
    <div class="extract-progress"><span role="status" aria-atomic="true">${counts(total, 0, 0)}</span>
    <progress aria-label="${tr("已选候选项")}" value="0" max="${total}"></progress></div>
    <button type="button" data-act="sr-extract-apply" class="primary" disabled>${tr("带入证据草稿")}</button>
  </div>`;
}

export function extractionResult(result, form) {
  const fields = new Map();
  for (const [data, label] of [
    [result.advice, tr("模型建议")],
    [result.local, tr("本地规则")],
  ]) {
    for (const item of data?.candidates || []) {
      if (!allowed.has(item.key) || fields.has(item.key)) continue;
      fields.set(item.key, quoteCard(item, label, form));
    }
  }
  const local = result.local;
  const readOnly =
    local.budget.kind !== "未知"
      ? `<p class="extract-budget"><b>${tr("本机识别　{0}", budget(local.budget))}</b> ${tr("· 只读")}<br>${tr("{0} · 请在预算栏单独核实，不会代填金额。", esc(local.budget.proof))}</p>`
      : "";
  return `<div class="extract-results">
    <div class="extract-title"><b>${tr("{0} · {1} 项候选", esc(local.label), fields.size)}</b>${tag(tr("待人工复核"), "warn")}</div>
    ${local.truncated ? note(tr("仅分析前 1,800 字内的完整分句，余下内容请对照原文。"), "warning") : ""}
    ${readOnly}
    ${result.advice ? note(tr("模型摘录已逐字匹配，含义仍须核实。其他候选由本机提取。")) : ""}
    ${fields.size ? progress(fields.size) : ""}
    ${[...fields.values()].join("") || note(tr("没有可直接引用的完整分句，请手动填写。"))}
    ${fields.size ? `<p class="meta">${tr("买方、授权与验收状态仍需人工核实。改变报价依据后需重新试算，已发版本保留。")}</p>` : ""}
  </div>`;
}

function update(root, card) {
  const ignored = skipped(card);
  const approve = card.querySelector("[data-act=sr-extract-accept]");
  const reject = card.querySelector("[data-act=sr-extract-skip]");
  const val = content(card);
  const before = card.dataset.before.trim();
  approve.setAttribute("aria-pressed", String(confirmed(card)));
  reject.setAttribute("aria-pressed", String(ignored));
  approve.textContent = confirmed(card) ? tr("已采纳") : tr("采纳这项");
  reject.textContent = ignored ? tr("恢复") : tr("忽略");
  card.querySelector(".extract-edit").hidden = ignored;
  approve.hidden = ignored;
  approve.disabled = !val || before === val;
  card.querySelector(".extract-current").innerHTML = diff(before, val);
  card.querySelector(".extract-difference").textContent = badge(before, val);
  const all = cards(root);
  const count = all.filter(confirmed).length;
  root.querySelector(".extract-commit [role=status]").textContent = counts(
    all.length,
    count,
    all.filter(skipped).length,
  );
  root.querySelector(".extract-commit progress").value = count;
  root.querySelector("[data-act=sr-extract-apply]").disabled = !count;
}

export function extractionEdited(root, textarea) {
  const card = textarea.closest(".extract-card");
  if (!card) return;
  card.dataset.choice = "";
  update(root, card);
}

export function extractionChoice(root, button) {
  const card = button.closest(".extract-card");
  const choice = button.dataset.act === "sr-extract-accept" ? "accept" : "skip";
  card.dataset.choice = card.dataset.choice === choice ? "" : choice;
  update(root, card);
}

// Keep candidate provenance next to this draft only. A normal hand edit,
// reset or rerender removes the hint. It must never assert verification.
function markCandidate(target, origin, source) {
  target.dataset.candidate = origin;
  target.dataset.candidateSource = source;
  const annotation = document.createElement("small");
  annotation.className = "candidate-hint";
  annotation.textContent =
    (origin === "model" ? tr("模型建议") : tr("本地规则")) +
    " · " +
    (source === "reply" ? tr("买方回复") : tr("委托原文")) +
    tr(" · 待核");
  target.after(annotation);
  target.addEventListener(
    "input",
    () => {
      delete target.dataset.candidate;
      delete target.dataset.candidateSource;
      annotation.remove();
    },
    { once: true },
  );
}

export function extractionApply(root, form, close, toast, reveal) {
  const project = root.querySelector(".extract")?.dataset.project;
  if (
    !project ||
    !form?.isConnected ||
    form.dataset.draft !== project + ":facts" ||
    form.closest("#detail")?.dataset.id !== project
  ) {
    toast(tr("当前商机已变化，请重新提取。"), true);
    return;
  }
  const changes = [];
  const source = root.querySelector(".extract").dataset.source;
  for (const card of cards(root).filter(confirmed)) {
    const key = card.dataset.field;
    const target = allowed.has(key) && form?.elements.namedItem(key);
    if (
      !target ||
      target.matches(":disabled") ||
      target.value !== card.dataset.before
    ) {
      toast(tr("证据表单已变化，请关闭后重新提取。"), true);
      return;
    }
    const text = content(card);
    if (!text || text.length > 400) {
      draft(card).focus();
      return;
    }
    if (target.value.trim() === text) continue;
    const verdict = form.elements.namedItem(
      key === "buyer" ? "role" : "review_" + key,
    );
    // If an affirmative verdict refers to old evidence it must be reviewed
    // again. A negative verdict remains blocking until explicitly changed.
    const reset = ["买方", "已授权", "已约定"].includes(verdict?.value);
    changes.push({
      target,
      text,
      origin: card.dataset.origin,
      reset: reset ? verdict : null,
    });
  }
  if (!changes.length) return;
  const replacements = changes.filter((c) => c.target.value).length;
  const resets = changes.some((c) => c.reset);
  if (
    (replacements || resets) &&
    !confirm(
      (replacements ? tr("将替换 ") + replacements + tr(" 项已有文字。") : "") +
        (resets ? tr("所选项目的既有肯定状态会回到待核。") : "") +
        tr("确定带入草稿？已发报价保持不变。"),
    )
  )
    return;
  close(true);
  for (const c of changes) {
    c.target.value = c.text;
    if (c.reset) c.reset.value = "待核";
    c.target.dispatchEvent(new Event("input", { bubbles: true }));
    markCandidate(c.target, c.origin, source);
  }
  reveal(changes[0].target);
  toast(tr("已带入 ") + changes.length + tr(" 项，核对后请保存证据。"));
}
