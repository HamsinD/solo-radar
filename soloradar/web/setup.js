import { tr, labelsForLanguage } from "./language.js";
import { adviceController } from "./advice.js";
import { channelWizard } from "./wizard.js";
// Modal editors share the workspace's receipts and conflict guard. Their
// drafts (especially a secret) never enter the navigation or project drafts.
import { templateActions } from "./templates.js";
import { note } from "./controls.js";
import {
  extractionApply,
  extractionChoice,
  extractionEdited,
  extractionTop,
  extractionDirty,
} from "./extract.js";
import {
  channelForm,
  rememberChannels,
  selectionLabels,
  serviceForm,
  planForm,
} from "./discover.js";
import { modelForm, modelFields, credential, coachTop } from "./assist.js";

const $ = (s, parent = document) => parent.querySelector(s);
const $$ = (s, parent = document) => Array.from(parent.querySelectorAll(s));
const get = (f, n) => f.elements.namedItem(n);
const snapshot = (f) => JSON.stringify(Array.from(new FormData(f)));
const actions = labelsForLanguage(() => ({
  channel: tr("渠道"),
  service: tr("交付方向"),
  plan: tr("策略"),
}));
const options = (t) => Object.fromEntries(t);

export function studio({
  state,
  awaitingReceipt,
  current,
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
}) {
  const { advise, resetAdvice } = adviceController({
    state,
    current,
    api,
    toast,
    modal,
  });
  const formState = { initial: "", seq: 0, suggestion: null };
  const {
    update,
    channelValue,
    reviewed,
    step,
    resetCheck,
    guide,
    planValue,
    previewFilter,
    probe,
    demo,
  } = channelWizard({
    state,
    api,
    reveal,
    toast,
    dirty: () => dirty(),
    report,
    valid,
    draft: formState,
  });
  const dirty = () => {
    if (extractionDirty(modal)) return true;
    const f = $(".sr-editor", modal);
    return Boolean(
      f &&
      !(f.id === "model-config" && state().demo) &&
      (formState.initial !== snapshot(f) || $("#api-secret", f)?.value),
    );
  };
  const clear = () => {
    formState.seq++;
    resetAdvice();
    formState.suggestion = null;
    formState.initial = "";
  };
  const editor = (kind, key, template) => {
    const d = state();
    const title =
      kind === "model"
        ? tr("模型与隐私")
        : (key ? tr("管理") : tr("添加")) + actions[kind];
    const content = {
      model: modelForm,
      channel: channelForm,
      plan: planForm,
      service: serviceForm,
    }[kind](d, key);
    if (!show(title, content)) return;
    const f = $("form", modal);
    if (template) {
      const { pack, name, sample } = template;
      f.dataset.imported = "yes";
      get(f, "format").value = pack.format === "json" ? "json" : "feed";
      get(f, "url").value = pack.url;
      get(f, "postHost").value = template.postHost;
      get(f, "name").value = name;
      get(f, "sample").value = sample;
      for (const [k, v] of Object.entries(pack.fields))
        get(f, "field_" + k).value = v;
      f.querySelector("[type=submit]").textContent = tr("确认保存为停用渠道");
      f.querySelector("[data-act=sr-example]")?.remove();
      f.insertAdjacentHTML(
        "afterbegin",
        note(
          tr(
            "模板导入 · 另存为停用渠道。下方附有合成样本，正式测试将读取公开地址。保存后请按需手动启用。",
          ),
        ),
      );
    }
    formState.initial = snapshot(f);
    update(f);
    modal.scrollTop = 0;
    if (kind === "service" || kind === "plan")
      $("input[name=name]", f)?.focus();
  };
  const templates = templateActions({ api, show, state, editor, toast, modal });
  function modelValue(f) {
    const raw = new FormData(f);
    const value = options(raw);
    value.v = state().ai.v;
    value.features = raw.getAll("feature");
    delete value.feature;
    const secret = $("#api-secret", f);
    if (secret?.value) value.secret = secret.value.trim();
    return value;
  }
  function valid(f) {
    const el = $(":invalid", f);
    if (el) reveal(el);
    return f.reportValidity();
  }
  async function save(f, path, data, after) {
    if (f) f.inert = true;
    try {
      await write(path, data, (answer) => {
        if (modal.open && (!f || f.isConnected)) close(true);
        if (path === "ai-config") {
          header();
          $("[data-act=sr-model]")?.focus({ preventScroll: true });
        } else {
          render();
          tally();
          returnFocus();
        }
        if (answer.warning) toast(answer.warning, true);
        else after?.(answer);
      });
    } catch (e) {
      if (e.status === 409) {
        const message = tr(
          "另一页已更新设置，本页未覆盖。请保留需要的输入，重读本机数据后重试。",
        );
        if (f && f.isConnected) {
          let banner = $(".setting-conflict", f);
          if (!banner) {
            banner = document.createElement("div");
            banner.className = "setting-conflict";
            f.prepend(banner);
          }
          banner.innerHTML = note(message, "danger");
          modal.scrollTop = 0;
        }
        toast(message, true);
        return;
      }
      throw e;
    } finally {
      if (f?.isConnected) f.inert = awaitingReceipt();
    }
  }
  function change(f, op, key, value, after) {
    return save(
      f,
      "settings",
      { v: state().radar.v, op, key, ...value },
      after || (() => toast(tr("设置已保存"))),
    );
  }
  async function submit(f) {
    const d = state(),
      key = f.dataset.key;
    if (f.id === "model-config") {
      if (d.demo) return;
      const value = modelValue(f);
      if (
        d.ai.provider !== "offline" &&
        (value.provider !== d.ai.provider ||
          value.storage !== d.ai.storage ||
          value.base?.replace(/\/+$/, "") !== d.ai.base) &&
        !confirm(tr("保存后将移除原凭据绑定，是否继续？"))
      )
        return;
      const input = $("#api-secret", f);
      if (input) input.value = "";
      return save(f, "ai-config", value, () =>
        toast(
          state().ai.provider === "offline"
            ? tr("已切回本地规则")
            : state().ai.ready
              ? tr("设置已保存。仅在确认时调用模型。")
              : tr("已保存，凭据未就绪，继续使用本地规则。"),
        ),
      );
    }
    const data = options(new FormData(f));
    if (f.id === "channel-edit") {
      if (!get(f, "format")) return close(true);
      if (reviewed.get(f) !== snapshot(f)) {
        resetCheck(f);
        throw Error(tr("请先核对本次设置后再保存。"));
      }
      if (
        get(f, "url").value.startsWith("https://feeds.example.test/") &&
        !d.demo
      )
        throw Error(tr("请换成自己的公开入口，合成地址只供本机测试。"));
      const imported = f.dataset.imported === "yes";
      return change(
        f,
        imported ? "import-channel" : "channel",
        key,
        { ...channelValue(f), confirm: imported },
        ({ id }) => {
          toast(
            imported
              ? tr("已另存并停用。请在设置中测试后再恢复启用。")
              : tr("已保存渠道。选择后才会拉取。"),
          );
          reveal($('[data-act=sr-channel][data-val="' + id + '"]'));
        },
      );
    }
    if (f.id === "plan-edit") {
      return change(f, "plan", key, { value: planValue(f) }, () => {
        toast(tr("策略已启用，不会改动旧记录"));
        $("[name=strategy]").focus({ preventScroll: true });
      });
    }
    if (f.id === "service-edit") {
      if (!get(f, "name")) return close(true);
      for (const k of ["production", "rework", "cost", "priority"])
        data[k] = Number(data[k]);
      return change(f, "service", key, { value: data }, ({ id }) => {
        const enabled = $('[data-sid="' + id + '"] [name=enabled]');
        reveal(enabled);
        toast(
          key
            ? tr("已更新模板，新需求将使用此设置。")
            : tr("已添加方向。勾选后保存为个人能力。"),
        );
      });
    }
  }
  function report(el, text, error = false) {
    if (!el?.isConnected) return;
    el.textContent = text;
    el.classList.toggle("danger-text", error);
  }
  async function testAI(b, f) {
    if (!valid(f)) return;
    const id = ++formState.seq,
      display = $("#test-state", f);
    b.disabled = true;
    report(display, tr("等待测试响应…"));
    try {
      const r = await api("ai-test", { ...modelValue(f), consent: true });
      if (id === formState.seq) report(display, r.message, !r.ok);
    } catch (e) {
      if (id === formState.seq) report(display, e.message, true);
    } finally {
      b.disabled = false;
    }
  }
  function tally() {
    const f = $("#pull");
    if (!f || !$("button[type=submit]", f)) return;
    const all = $$("[name=channel]:enabled", f);
    const keys = new Set(all.filter((x) => x.checked).map((x) => x.value));
    rememberChannels(state(), keys);
    const [pullLabel, toggleLabel] = selectionLabels(keys.size, all.length);
    $("button[type=submit]", f).textContent = pullLabel;
    $("[data-act=sr-select]", f).textContent = toggleLabel;
  }
  function click(b) {
    const name = b.dataset.act.slice(3),
      key = b.dataset.val || "",
      d = state(),
      f = b.form;
    if (name.startsWith("template-")) return templates(b, name.slice(9), key);
    if (name === "start") {
      const profile = $("#profile");
      if (!profile) return;
      const dest =
        key === "1"
          ? "[name=enabled]"
          : key === "2"
            ? "[name=target]"
            : "[data-act=welcome-preview]";
      reveal($(dest, profile));
      return;
    }
    if (["model", "service", "plan", "channel"].includes(name))
      return editor(name, key);
    if (name === "guide" || name === "check-config") {
      if ($("[data-act=sr-check-config]", f)?.disabled) return;
      return guide(f, name === "guide" ? Number(key) : 3);
    }
    if (name === "probe" || name === "probe-sample") {
      void probe(f, name === "probe-sample");
      return;
    }
    if (name === "example") return demo(f);
    if (name === "test-ai") {
      void testAI(b, f);
      return;
    }
    if (name === "hints" && formState.suggestion) {
      const { fields, offline } = formState.suggestion;
      const untouched = !dirty();
      for (const [k, v] of Object.entries(fields))
        get(f, "field_" + k).value = v;
      $(".mapping", f).open = !offline;
      formState.suggestion = null;
      if (offline) {
        if (untouched) formState.initial = snapshot(f);
        void probe(f, true);
      } else
        $("#source-response", f).innerHTML = note(
          tr("映射已填入。请核对后再次测试。"),
        );
      return;
    }
    if (name === "clear-ai") {
      if (
        !confirm(tr("确认清除本机的模型设置和凭据绑定？环境变量本身不会删除。"))
      )
        return;
      return save(f, "ai-config", { provider: "offline", v: d.ai.v }, () =>
        toast(tr("已清除配置，切回本地规则")),
      );
    }
    if (name === "switch-plan") {
      if (key === d.radar.selected) return;
      return change(null, "select", key, {}, () => {
        $("[data-act=sr-switch-plan][aria-pressed=true]")?.focus({
          preventScroll: true,
        });
        toast(tr("已切换策略，下一次拉取生效"));
      });
    }
    if (name === "rehearse") {
      void previewFilter(f);
      return;
    }
    if (name === "hours") {
      get(f, "hours").value = key;
      get(f, "hours").dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (name === "select") {
      const boxes = $$("[name=channel]:enabled", f);
      const checked = boxes.some((x) => !x.checked);
      for (const box of boxes) box.checked = checked;
      return tally();
    }
    if (name.startsWith("switch-") || name.startsWith("remove-")) {
      const which = name.split("-")[1];
      if (name.startsWith("remove-")) {
        if (
          !confirm(
            tr("删除这项") +
              actions[which] +
              tr("设置？已有项目及收款不会删除。"),
          )
        )
          return;
        return change(f, name, key, {}, () =>
          toast(tr("已删除设置，原有项目保留")),
        );
      }
      if (dirty() && !confirm(tr("切换状态将放弃当前未保存的设置，是否继续？")))
        return;
      const enabled =
        d.radar[which === "channel" ? "disabled" : "paused"].includes(key);
      return change(f, name, key, { enabled }, () =>
        toast(enabled ? tr("已恢复启用") : tr("已停用，已有项目保留")),
      );
    }
    if (name === "preview" || name === "hide") {
      const panel = $(".coach", modal);
      const trigger = $("[data-act=sr-preview]", modal);
      if (panel) {
        panel.remove();
        resetAdvice();
        formState.seq++;
        trigger.setAttribute("aria-expanded", "false");
        trigger.focus();
      } else if (trigger) {
        trigger.setAttribute("aria-expanded", "true");
        $("#first-look").insertAdjacentHTML("beforeend", coachTop(d, "buyer"));
        $(".coach [aria-pressed=true]", modal)?.focus();
        void advise("buyer");
      }
      return;
    }
    if (name === "extract-source") {
      const panel = b.closest(".extract");
      if (panel.dataset.source === key) return;
      if (
        (extractionDirty(panel) || $(".passage.adjusted", panel)) &&
        !confirm(tr("切换来源将放弃当前候选与发送范围的修改，继续吗？"))
      )
        return;
      panel.dataset.source = key;
      for (const el of $$(".extract-source button", panel))
        el.setAttribute("aria-pressed", String(el === b));
      void advise("extract");
      return;
    }
    if (name === "extract-accept" || name === "extract-skip")
      return extractionChoice(modal, b);
    if (name === "extract-apply")
      return extractionApply(modal, $("#facts"), close, toast, reveal);
    if (name === "advice" && key === "extract") {
      if ($("#facts") && show(tr("提取候选字段"), extractionTop(current())))
        void advise("extract");
      return;
    }
    if (name === "advice") {
      if (
        show(
          key === "review" ? tr("收益解读") : tr("辅助研判"),
          coachTop(d, key),
        )
      )
        void advise(key);
      return;
    }
    if (name === "task") {
      $(".coach", modal).dataset.task = key;
      for (const pill of $$(".task-pills button", modal))
        pill.setAttribute("aria-pressed", String(pill === b));
      void advise(key);
    }
    if (name === "recheck")
      return void advise(
        $(".coach", modal).dataset.task,
        false,
        b.closest(".scope-editor"),
      );
    if (name === "send") void advise($(".coach", modal).dataset.task, true);
    if (name === "copy-ai") return copy($("#ai-draft").textContent, b);
  }
  document.addEventListener("focusin", (e) => {
    if (!e.target.closest("#profile") || !$(".start-route")) return;
    const step = e.target.closest(".welcome-trial")
      ? "3"
      : e.target.closest(".policy")
        ? "2"
        : "1";
    for (const b of $$(".start-route [data-act=sr-start]")) {
      if (b.dataset.val === step) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    }
  });
  modal.addEventListener("keydown", (e) => {
    if (
      e.target.closest("#model-config") &&
      e.target.matches("input") &&
      e.key === "Enter" &&
      !e.isComposing
    )
      e.preventDefault();
  });
  modal.addEventListener("input", (e) => {
    if (e.target.closest(".extract-card"))
      return extractionEdited(modal, e.target);
    const part = e.target.closest(".passage");
    if (part) {
      resetAdvice();
      formState.seq++;
      const editor = part.closest(".scope-editor");
      part.classList.add("adjusted");
      const skipped = !$("input", part).checked;
      part.classList.toggle("omitted", skipped);
      if ($("textarea", part)) $("textarea", part).disabled = skipped;
      $(".edited-status", editor).textContent =
        tr("已修改 · 重新预览后才能确认");
      $(".payload", modal).hidden = true;
      $(".transfer > details:not(.scope-editor)", modal).hidden = true;
      const send = $("[data-act=sr-send]", modal);
      if (send) send.disabled = true;
      return;
    }
    const f = e.target.form;
    if (!f?.classList.contains("sr-editor")) return;
    formState.seq++;
    formState.suggestion = null;
    update(f);
    if (f.id === "channel-edit") {
      if (e.target.name === "sample") step(f, 2);
      if (e.target.name.startsWith("field_")) step(f, 1);
    }
    const old = $("#source-response", f) || $("#test-state", f);
    const result = $("#plan-feedback", f);
    if (result)
      result.innerHTML = `<p class="meta">${tr("只对本机原文试筛，不联网、不保存。")}</p>`;
    if (old) old.textContent = "";
  });
  modal.addEventListener("change", (e) => {
    const el = e.target,
      f = el.form;
    if (f?.id !== "model-config") return;
    const provider = get(f, "provider").value;
    if (el.name === "provider") {
      const was = $("#api-secret", f);
      if (was) was.value = "";
      $("#model-fields", f).innerHTML = modelFields(state(), provider);
    }
    if (el.name === "storage")
      $("#credential-wrap", f).innerHTML = credential(
        state(),
        provider,
        el.value,
      );
  });
  return {
    click,
    submit,
    clear,
    dirty,
    tally,
    applyPlan: async (el) => {
      const key = el.value;
      el.value = state().radar.selected;
      return change(null, "select", key, {}, () => {
        $("[name=strategy]")?.focus({ preventScroll: true });
        toast(tr("已切换策略，下一次拉取生效"));
      });
    },
  };
}
