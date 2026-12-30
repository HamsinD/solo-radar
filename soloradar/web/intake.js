import { tr } from "./language.js";
import { btn, esc, icon, tag } from "./controls.js";

export function intakeTitle() {
  return `<label>${tr("项目标题（可选）")}<input name="title" maxlength="180" placeholder="${tr("留空将从需求中选取短句，可在保存前修改")}" autocomplete="off"></label>`;
}

const kinds = (values) =>
  Object.entries(values)
    .map(([label, count]) => esc(label) + " " + count)
    .join(" · ");
function marked(value) {
  return esc(value).replaceAll(
    "[已隐藏]",
    "<mark>" + tr("[已隐藏]") + "</mark>",
  );
}

export function intakeView(info) {
  if (!info) return "";
  return `<section class="intake-review" aria-label="${tr("本机入库预览")}">
    <div class="bar"><b>${tr("{0} 保存前核对", icon("shield"))}</b>${tag(tr("已隐藏 ") + info.hidden + tr(" 处"), info.hidden ? "warn" : "")}</div>
    <div class="bar"><strong id="intake-title">${esc(info.title)}</strong>${btn("custom-title", tr("修改标题"), "link", "edit")}</div>
    <small>${esc(info.source)}${info.url ? " · " + esc(info.url) : ""}</small>
    ${info.stripped ? `<small>${tr("链接已去除查询参数和片段。")}</small>` : ""}
    <details ${info.hidden ? "open" : ""}>
      <summary>${tr("将保存的正文{0}", info.hidden ? " · " + kinds(info.kinds) : "")}</summary>
      <p>${marked(info.text)}</p>
    </details>
    <small>${tr("本机规则可能遗漏个人信息。请检查标题和正文，修改后重新分析。")}</small>
  </section>`;
}

const reports = new WeakMap();

export async function privacyCheck(api, show, button) {
  const first = button.dataset.act === "privacy-inspect";
  if (
    first &&
    !show(
      tr("检查历史隐私"),
      `<div id="privacy-review">
    <p>${tr("只读检查本机商机和历史版本。下方仅列出编号、版本与疑似残留位置。定位后可在「项目历史版本」核对原记录。")}</p>
    <strong role="status"></strong>
    <div class="privacy-rows"></div>${btn("privacy-more", tr("继续检查"), "link")}
    <small>${tr("同一信息可能在不同版本重复出现。自动检查可能误报或遗漏，未改动任何历史。")}</small>
  </div>`,
    )
  )
    return;
  const panel = document.getElementById("privacy-review");
  if (!panel) return;
  const state = reports.get(panel) || { checked: 0, hits: 0 };
  const status = panel.querySelector("[role=status]");
  const more = panel.querySelector("button[data-act=privacy-more]");
  more.disabled = true;
  status.textContent = tr("正在本机检查…");
  let data;
  try {
    data = await api("privacy", { after: state.after, end: state.end });
  } catch (error) {
    status.textContent = tr("未能完成本次检查，请稍后重试。");
    more.disabled = false;
    throw error;
  }
  if (!panel.isConnected) return;
  state.checked += data.checked;
  state.hits += data.hits.length;
  state.after = data.after;
  state.end = data.end;
  reports.set(panel, state);
  status.textContent =
    (data.more ? tr("已检查 ") : tr("检查完成 · ")) +
    state.checked +
    tr(" 个版本 · ") +
    state.hits +
    tr(" 个版本疑似有残留");
  const rows = panel.querySelector(".privacy-rows");
  rows.innerHTML =
    data.hits
      .map(
        (hit) => `<div>
    <div><strong>${tr("项目 {0} · v{1}", esc(hit.id), hit.v)}</strong>
      <p>${hit.fields.map(esc).join(tr("、"))}</p>
      <small>${kinds(hit.kinds)}</small></div>
      <button type="button" class="link" data-act="privacy-find" data-val="${esc(hit.id)}" aria-label="${tr("定位项目 {0}，核对第 {1} 版", esc(hit.id), hit.v)}">${tr("定位项目")}</button>
    </div>`,
      )
      .join("") || `<p>${tr("本批未发现已知规则可识别的残留。")}</p>`;
  rows.scrollTop = 0;
  more.hidden = !data.more;
  more.disabled = false;
  if (!first) {
    const focus = rows.querySelector("button") || (data.more ? more : status);
    if (focus === status) focus.tabIndex = -1;
    focus.focus();
  }
}
