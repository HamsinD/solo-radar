import { tr, english, setEnglish, entry } from "./language.js";
// Compose controllers and delegate DOM events. No persistent browser state.
import {
  ui,
  toast,
  $,
  modal,
  item,
  $$,
  drafts,
  lanes,
  main,
} from "./session.js";
import { libraryActions } from "./library.js";
import { api } from "./transport.js";
import { clientStudio } from "./client.js";
import { hasMessageEdits } from "./decision.js";
import { studio } from "./setup.js";
import { header, review, profile, plugins, updateSkillCount } from "./pages.js";
import {
  invalidatePlan,
  bindDrafts,
  queueEstimate,
  stageInputs,
  extraInputs,
} from "./draftForms.js";
import { note } from "./controls.js";
import { bindWork, workEditing, freezeInputs } from "./worklog.js";
import { syncHours } from "./quote.js";
import { budgetFields } from "./evidence.js";
import { createReceipt } from "./receipt.js";
import { createIntake } from "./create.js";
import { createDesk } from "./desk.js";
import { createDetail } from "./detail.js";
import { createRoutes } from "./routes.js";
import { createSubmitForms } from "./submitForms.js";
import { createShortcuts } from "./shortcuts.js";
import { createActions } from "./actions.js";
const {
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
} = createReceipt({ getClient: () => client, getSetup: () => setup });
const { previewItem, analyze, copy, example } = createIntake({ show });
const {
  nextAction,
  cards,
  jump,
  filtered,
  selectProject,
  entryBody,
  reset,
  desk,
} = createDesk({
  syncAddress: (...args) => syncAddress(...args),
  detail: (...args) => detail(...args),
});
const { detail } = createDetail({
  returnFocus: (...args) => returnFocus(...args),
  showHeld,
  nextAction,
});
const {
  syncAddress,
  returnFocus,
  focusOn,
  rememberPosition,
  openTab,
  reveal,
  goToIssue,
  watchClock,
  restoreAddress,
} = createRoutes({ render, cards, jump, close, avoid, detail, showHeld });
const library = libraryActions({
  api,
  write,
  show,
  close,
  toast,
  render,
  returnFocus,
});
const client = clientStudio({
  api,
  show,
  toast,
  copy,
  current: item,
  state: () => ui.data,
  projectAction,
  registerSent: () => {
    close(true);
    openTab(3, "op", "quoted");
  },
});
const setup = studio({
  state: () => ui.data,
  awaitingReceipt: () => !!ui.pending,
  current: item,
  modal,
  show,
  close,
  api,
  write,
  render,
  header,
  toast,
  copy,
  returnFocus,
  reveal,
});

function render(push = false) {
  const previousY = $("#cards")?.scrollTop || 0;
  invalidatePlan();
  header();
  ({ desk, chart: review, map: profile, plug: plugins })[ui.page]();
  bindDrafts();
  if ($("#cards")) $("#cards").scrollTop = previousY;
  showHeld();
  syncAddress(push);
  watchClock();
}
async function refresh(id) {
  ui.data = await api("state");
  if (id) jump(id);
  render();
}
function updateFollowChoice() {
  const day = $("#defer [name=next]")?.value;
  for (const b of $$("#defer [data-act=choose-date]"))
    b.setAttribute("aria-pressed", String(b.dataset.val === day));
}
async function guard(fn, b) {
  if (ui.busy) return;
  ui.busy = true;
  const pressing =
    b?.type === "submit" ||
    [
      "reload",
      "sr-send",
      "sr-test",
      "lib-apply",
      "lib-replay",
      "save-new",
    ].includes(b?.dataset.act);
  if (pressing) b.setAttribute("aria-busy", "true");
  try {
    await fn();
  } catch (e) {
    if (e.status === 409 && b?.dataset.act?.startsWith("lib-")) {
      const where = $("#lib", modal);
      if (!where) {
        toast(tr("配置已更新，请重新预览。"), true);
        return;
      }
      for (const el of $$(
        '[data-act="lib-apply"],[data-act="lib-enable"],[data-act="lib-undo"]',
        where,
      ))
        el.disabled = true;
      const notice =
        $(".setting-conflict", where) || document.createElement("div");
      notice.className = "setting-conflict";
      notice.tabIndex = -1;
      notice.setAttribute("role", "alert");
      notice.innerHTML = note(
        tr("配置或来源记录已更新。已保留本次预览，请返回重新预览后再确认。"),
        "danger",
      );
      where.prepend(notice);
      modal.scrollTop = 0;
      focusOn(notice);
      return;
    }
    if (e.status === 409) {
      try {
        await conflict();
      } catch {
        toast(
          tr("记录有更新，暂时无法读取最新版本。你的输入仍在，请稍后重试。"),
          true,
        );
      }
    } else toast(e.message, true);
  } finally {
    if (pressing) b.removeAttribute("aria-busy");
    ui.busy = false;
  }
}
async function projectAction(payload, label) {
  if (signalPending() || drafts.dirty)
    return toast(tr("请先保存当前表单，再更新项目。"), true);
  if (!item() || payload.id !== item().id || payload.v !== item().v)
    return toast(tr("记录已更新，请重新核对。"), true);
  const resume = payload.op === "amend" ? freezeInputs() : () => {};
  try {
    return await write("change", payload, () => {
      if (modal.open) close(true);
      render();
      toast(label);
    });
  } finally {
    resume();
  }
}
const { sendForm, conflict } = createSubmitForms({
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
});
const { showHelp } = createShortcuts({
  show,
  close,
  filtered,
  rememberPosition,
  guard,
  act: (...args) => act(...args),
});
const { act } = createActions({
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
});
bindWork({
  getItem: item,
  show,
  close,
  toast,
  write: (payload) => guard(() => projectAction(payload, tr("工时记录已更新"))),
});
async function switchLanguage() {
  // Never rebase a dirty form or send it while changing display language.
  const trialIncomplete = () => !!$("#quick-trial:not([data-result=valid])");
  if (trialIncomplete())
    return toast(tr("请先完成或还原本次工时试算，再切换语言。"), true);
  const editing = () =>
    trialIncomplete() ||
    drafts.dirty ||
    typedCreate() ||
    setup.dirty() ||
    ui.inFlight ||
    ui.pending ||
    modal.open ||
    workEditing() ||
    client.dirty();
  if (editing()) return toast(tr("请先保存或取消当前编辑，再切换语言。"), true);
  const current = english,
    position = window.scrollY;
  const fresh = await api("state", null, {
    "X-Language": current ? "zh" : "en",
    "X-Revision": "",
  });
  if (editing() || english !== current) return;
  setEnglish(!current);
  history.replaceState(history.state, "", entry() + location.hash);
  ui.data = fresh;
  render();
  window.scrollTo(0, position);
  $("#header .language").focus({ preventScroll: true });
  toast(
    english
      ? tr("界面使用英文。金额按人民币显示，统计日期按北京时间计算。")
      : "已切换为中文。金额、日期与已保存记录保持不变。",
  );
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-act]");
  if (b) rememberPosition();
  if (!b) return;
  if (b.dataset.act === "page" && modal.open && !close()) return;
  void guard(
    () => (b.dataset.act === "language" ? switchLanguage() : act(b)),
    b,
  );
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  void guard(() => sendForm(e.target), e.submitter);
});
document.addEventListener("input", (e) => {
  const el = e.target,
    f = el.form;
  if (el.id === "search") {
    if (drafts.dirty || ui.inFlight || ui.pending) {
      el.value = ui.query;
      toast(tr("请先保存当前改动"));
      return;
    }
    ui.query = el.value;
    if (cards()) bindDrafts();
    syncAddress();
    return;
  }
  if (!f) return;
  if (f.id === "create") {
    if (el.closest(".scope-editor")) return;
    ui.createSeq++;
    $("#first-look").innerHTML = "";
    return;
  }
  if (!["profile", "facts", "stage", "plan", "memo", "extra"].includes(f.id))
    return;
  if (
    el.name === "op" ||
    el.name === "quote" ||
    (f.id === "extra" && el.name === "source")
  )
    return;
  if (f.id === "plan") syncHours(f, el);
  drafts.update(f);
  if (f.id === "plan") queueEstimate(f);
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.matches("#defer [name=next]")) updateFollowChoice();
  if (el.name === "strategy") {
    if (ui.busy || ui.inFlight || ui.pending) {
      el.value = ui.data.radar.selected;
      return;
    }
    void guard(() => setup.applyPlan(el));
    return;
  }
  if (el.name === "channel") {
    setup.tally();
    return;
  }
  if (el.id === "lane") {
    if (ui.busy || ui.pending || ui.inFlight || avoid()) {
      renderLane(el);
      return;
    }
    ui.lane = el.value;
    render(true);
    focusOn($("#lane"));
    return;
  }
  if (el.matches("#import input[type=file]")) {
    const file = el.files[0];
    const ready = file?.size > 0 && file.size <= 800000;
    $("#file-name").textContent = file
      ? file.name + (ready ? "" : tr(" · 请选择 800 KB 以内非空文件"))
      : tr("CSV 或 JSON · 最大 800 KB");
    $("#import [type=submit]").disabled = !ready;
  }
  if (el.id === "quick-keys") {
    ui.singleKeys = el.checked;
    document.body.classList.toggle("no-keys", !ui.singleKeys);
  }
  if (el.name === "enabled") {
    const info = $(".skillinfo", el.closest(".skill"));
    info.hidden = !el.checked;
    if (el.checked) info.open = true;
    updateSkillCount();
  }
  if (el.name === "kind" || el.name === "confirmActive") budgetFields();
  if (el.name === "op") {
    stageInputs(el.form);
    showHeld();
  }
  if (el.name === "quote") {
    const f = el.form,
      amt = f.elements.amount;
    if (
      amt.value !== f.dataset.amount &&
      !confirm(tr("切换版本会更新约定金额，是否继续？"))
    ) {
      el.value = f.dataset.quote;
      return;
    }
    f.dataset.quote = el.value;
    amt.value = item().quotes[+el.value - 1]?.plan.price ?? "";
    f.dataset.amount = amt.value;
    drafts.update(f);
  }
  if (el.name === "source" && el.form?.id === "extra") {
    extraInputs(el.form);
    showHeld();
  }
});
function renderLane(el) {
  el.value = lanes.indexOf(ui.lane) > 2 ? ui.lane : tr("更多");
}
let downOutside = false;
function outside(e) {
  const r = modal.getBoundingClientRect();
  return (
    e.target === modal &&
    (e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom)
  );
}
modal.addEventListener("pointerdown", (e) => {
  downOutside = outside(e);
});
modal.addEventListener("click", (e) => {
  if (downOutside && outside(e) && !ui.busy && !ui.inFlight) close();
  downOutside = false;
});
modal.addEventListener("cancel", (e) => {
  e.preventDefault();
  if (!ui.inFlight) close();
  if (!e.cancelable)
    queueMicrotask(() => {
      if (!modal.open && modal.children.length) modal.showModal();
    });
});
$(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  reveal(main);
});
window.addEventListener("beforeunload", (e) => {
  if (
    hasMessageEdits() ||
    client.dirty() ||
    workEditing() ||
    drafts.dirty ||
    typedCreate() ||
    setup.dirty() ||
    ui.inFlight ||
    ui.pending
  ) {
    e.preventDefault();
    e.returnValue = true;
  }
});
try {
  ui.data = await api("state");
  restoreAddress();
  render();
} catch (e) {
  main.innerHTML = note(
    e.message + tr("，请确认本机服务仍在运行后重新载入。"),
    "warning",
  );
  main.insertAdjacentHTML(
    "beforeend",
    `<button type="button" id="restart">${tr("重新载入")}</button>`,
  );
  $("#restart").addEventListener("click", () => location.reload());
}
function fitKeyboard() {
  document.body.classList.toggle(
    "soft-input",
    !!window.visualViewport &&
      innerHeight - visualViewport.height > 120 &&
      visualViewport.scale <= 1.01,
  );
}
window.visualViewport?.addEventListener("resize", fitKeyboard);
fitKeyboard();
