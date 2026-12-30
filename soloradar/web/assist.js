import { tr, labelsForLanguage } from "./language.js";
import {
  esc,
  icon,
  btn,
  field,
  select,
  tag,
  note,
  submit,
} from "./controls.js";

export function modeButton(d) {
  const { provider, ready, presets, features } = d.ai;
  const label =
    !ready || !features.length
      ? tr("本地规则")
      : provider === "ollama"
        ? tr("本机模型")
        : presets[provider].name;
  return `<button type="button" class="quiet ai-mode" data-act="sr-model" title="${tr("模型与隐私 · {0}", esc(label))}" aria-label="${tr("模型与隐私 · {0}", esc(label))}">${icon("sliders")}<span>${esc(label)}</span></button>`;
}
const providerNotes = labelsForLanguage(() => ({
  offline: tr("无须密钥，离线可用"),
  openai: "OpenAI API",
  deepseek: "DeepSeek API",
  qwen: tr("阿里云百炼"),
  ollama: tr("回环地址，无须密钥"),
  custom: "Chat Completions",
}));
export function modelForm(d) {
  const c = d.ai;
  return `<form id="model-config" class="sr-editor" autocomplete="off">
 <p class="introline">${tr("本地规则负责接单判断与金额。按需启用模型后，每次传输前均可预览。")}</p>
 <fieldset class="provider-group"><legend>${tr("处理方式")}</legend>
 <div class="option-grid">${Object.entries(c.presets)
   .map(
     ([id, p]) =>
       `<label class="provider-option"><input type="radio" name="provider" value="${id}" ${id === c.provider ? "checked" : ""}><span><b>${esc(p.name)}</b><small>${providerNotes[id]}</small></span></label>`,
   )
   .join("")}</div></fieldset>
 <div id="model-fields">${modelFields(d, c.provider)}</div>
 <div class="policy-path" role="group" aria-label="${tr("传输流程")}"><span>${tr("{0}本机判断", icon("local"))}</span>${icon("arrowRight")}<span>${tr("{0}脱敏预览", icon("shield"))}</span>${icon("arrowRight")}<span>${tr("{0}逐次确认", icon("check"))}</span></div>
 <p class="meta">${tr("密钥不会返回页面或写入项目库。切回本地规则并保存，会移除此工作台绑定的凭据。环境变量需在系统中自行清除。")}</p>
 ${d.demo ? note(tr("演示仅展示设置，不读取密钥、不连接模型。可在商机详情查看脱敏示例。")) : ""}
 <div class="editor-foot">${d.demo ? btn("close", tr("知道了"), "primary") : submit(tr("保存设置"))}${c.provider !== "offline" ? btn("sr-clear-ai", tr("清除配置与凭据"), "link remove-link") : ""}</div></form>`;
}
export function modelFields(d, provider, previous = null) {
  const c = d.ai;
  if (provider === "offline")
    return `<div class="offline-slab">${icon("shield")}<div><b>${tr("所有判断留在本机")}</b><p>${tr("粘贴需求、核对预算、报价与结算都能直接使用。网络或模型不可用时也会回到这里。")}</p></div></div>`;
  const p = c.provider === provider ? c : c.presets[provider],
    local = provider === "ollama",
    free = ["qwen", "ollama", "custom"].includes(provider);
  const storage = local
    ? "none"
    : p.storage || (c.keychain ? "keychain" : "env");
  const selected =
    previous ??
    (c.provider === provider
      ? c.features
      : ["buyer", "deliverables", "questions", "risk"]);
  return `<section class="connection">
 <div class="bar"><h3>${tr("连接设置")}</h3>${c.provider === provider ? tag(c.ready ? tr("已配置 · 可测试") : tr("凭据待补"), c.ready ? "tint" : "warn") : tag(tr("未保存"))}</div>
 <div class="model-address ${free ? "with-base" : ""}">${free ? field("base", local ? tr("本机基础地址") : tr("API 基础地址"), p.base, 'required type="url" maxlength="900" placeholder="https://api.example.com/v1"') : `<input type="hidden" name="base" value="${esc(p.base)}"><p class="meta">${esc(p.base)}</p>`}
 ${field("model", tr("模型名"), p.model, `required maxlength="96" spellcheck="false" placeholder="${tr("填写服务提供的模型名")}"`)}</div>
 ${provider === "qwen" ? `<p class="meta">${tr("使用百炼业务空间时，请粘贴控制台提供的兼容模式基础地址。")}</p>` : ""}
 ${
   local
     ? `<input type="hidden" name="storage" value="none">${note(tr("仅连接本机。请选择已安装的模型，确认服务不会转发到云端。"))}`
     : `${select(
         "storage",
         tr("凭据保管"),
         {
           ...(c.keychain || c.storage === "keychain"
             ? { keychain: tr("macOS 钥匙串") }
             : {}),
           env: tr("专用环境变量"),
           session: tr("仅本次运行"),
         },
         storage,
       )}
 <div id="credential-wrap">${credential(d, provider, storage)}</div>`
 }
 <p class="meta">${tr("测试仅发送固定短句 OK，{0}", local ? tr("不含商机。") : tr("服务商可能计费，不含商机。"))} </p>
 <div class="testline"><button type="button" data-act="sr-test-ai" ${d.demo ? "disabled" : ""}>${tr("{0}测试连接", icon("test"))}</button><span class="meta" id="test-state" role="status"></span></div></section>
 <fieldset class="feature-control"><legend>${tr("允许使用模型的功能")}</legend>
 <div class="feature-switches">${Object.entries(c.tasks)
   .map(
     ([id, l]) =>
       `<label><input type="checkbox" name="feature" value="${id}" ${selected.includes(id) ? "checked" : ""}>${esc(l)}</label>`,
   )
   .join("")}</div></fieldset>`;
}
export function credential(d, provider, kind) {
  const current = d.ai;
  if (kind === "env")
    return `<p class="meta key-hint">${tr("启动前配置")} <code>SOLORADAR_${provider.toUpperCase()}_KEY</code>。${provider === "custom" ? `${tr("另设")} <code>SOLORADAR_CUSTOM_BASE</code> ${tr("与基础地址一致。")}` : ""}</p>`;
  const same =
    current.provider === provider && current.storage === kind && current.ready;
  return `<label>${same ? tr("替换密钥（可留空）") : "API Key"}<input type="password" id="api-secret" autocomplete="new-password" spellcheck="false" autocapitalize="off" maxlength="512" ${d.demo ? `disabled placeholder="${tr("演示不接收密钥")}"` : same ? `placeholder="${tr("留空沿用当前地址的凭据")}"` : `required placeholder="${tr("仅发送至本机服务和所选接口")}"`}></label>
 <p class="meta">${kind === "session" ? tr("关闭本机服务后失效，其他进程和 CLI 无法共用。") : tr("仅在保存和主动调用时访问本机凭据。更换地址需重新输入。")}</p>`;
}

export function coachTop(d, task) {
  return `<div class="coach" data-task="${task}">${
    task === "review"
      ? ""
      : `<div class="task-pills" role="group" aria-label="${tr("选择辅助任务")}">${Object.entries(
          d.ai.tasks,
        )
          .filter(([k]) => k !== "review" && k !== "extract")
          .map(
            ([k, l]) =>
              `<button type="button" data-act="sr-task" data-val="${k}" aria-pressed="${k === task}">${esc(l)}</button>`,
          )
          .join("")}</div>`
  }<div id="coach-result" aria-live="polite"></div></div>`;
}
function part(s, label, kind) {
  return `<section class="finding ${kind}"><div class="bar"><h3>${label}</h3>${kind === "model" ? tag(tr("仅供复核"), "tint") : ""}</div>
 <p class="finding-text">${esc(s.summary)}</p>${s.evidence.length ? `<div class="proof"><small>${tr("依据")}</small><div>${s.evidence.map((t) => `<span>${esc(t)}</span>`).join("")}</div></div>` : ""}
 <p class="meta">${esc(s.uncertainty)}</p>${s.labels?.length ? note(s.labels.join("　")) : ""}
 ${s.draft ? `<p id="ai-draft" class="draft">${esc(s.draft)}</p>${btn("sr-copy-ai", tr("复制备选草稿"), "", "copy")}` : ""}</section>`;
}

function selection(values) {
  const parts = Object.entries(values)
    .map(([k, v]) => {
      const editable = typeof v === "string";
      const entries = editable
        ? v.match(/[^,。;\n]+[,。;\n]*|[,。;\n]+/g) || []
        : Object.values(v);
      return `<fieldset data-scope="${esc(k)}"><legend>${esc(k)}</legend>${entries.map((s, i) => `<div class="passage"><label class="toggle"><input type="checkbox" checked>${editable ? tr("第 ") + (i + 1) + tr(" 段") : esc(s)}</label>${editable ? `<textarea aria-label="${tr("第 {0} 段内容", i + 1)}" maxlength="1800" rows="2">${esc(s)}</textarea>` : ""}</div>`).join("")}</fieldset>`;
    })
    .join("");
  return `<details class="scope-editor"><summary>${tr("选择或编辑发送内容")}</summary><p class="meta">${tr("取消勾选即可移除。仅调整本次传输，原始记录不变。每类至少保留一项。")}</p>${parts}<div class="bar"><span class="meta edited-status" role="status"></span>${btn("sr-recheck", tr("重新脱敏并预览"), "", "shield")}</div></details>`;
}
export function readScope(el) {
  const choice = {};
  for (const field of el.querySelectorAll("[data-scope]")) {
    const parts = [...field.querySelectorAll(".passage")];
    const text = field.querySelector("textarea");
    const selected = parts.flatMap((p, i) =>
      p.querySelector("input").checked
        ? [text ? p.querySelector("textarea").value : i]
        : [],
    );
    if (!selected.length) throw Error(tr("每类至少保留一项，或选择留在本地"));
    choice[field.dataset.scope] = text ? selected.join("").trim() : selected;
  }
  return choice;
}
export function coachResult(r, d, inline = false, candidates = "") {
  const p = r.preview;
  const localFirst =
    candidates && p && !d.demo
      ? `<p class="meta">${tr("当前为本地候选。如需模型补充，请在下方核对本次发送内容。")}</p>`
      : "";
  const diagnostic = r.cause
    ? `<div class="intake-failure" role="status" data-issue="${esc(r.cause)}">${icon("shield")}<span>${esc(r.status)}</span></div>`
    : "";
  return `${diagnostic}${localFirst}${candidates || (r.advice ? part(r.advice, tr("模型建议"), "model") + note(tr("建议未写入项目。请回原帖逐项复核，不会自动报价或联系。")) : "") + part(r.local, tr("本地规则"), "rule-result")}
 ${
   p
     ? `<section class="transfer"><div class="bar"><h3>${d.demo ? tr("脱敏预览示例") : tr("本次准备发送")}</h3>${tag(p.loopback ? tr("回环地址") : d.demo ? tr("不联网") : tr("仅本次"), d.demo ? "" : "warn")}</div>
 <p class="meta">${esc(p.base)}　${esc(p.model)}</p>
 ${selection(p.values)}
 <div class="payload">${Object.entries(p.values)
   .map(
     ([k, v]) =>
       `<small>${esc(k)}</small><p>${esc(typeof v === "string" ? v : Array.isArray(v) ? v.join(" · ") : Object.values(v).join(" · ")).replace(/\[(?:已隐藏|Hidden)\]/g, "<mark>$&</mark>")}</p>`,
   )
   .join("")}</div>
 <details><summary>${tr("查看完整请求内容")}</summary><pre>${esc(p.system)}

${esc(JSON.stringify(p.values))}</pre></details>
 ${
   d.demo
     ? note(tr("这里展示本机会整理哪些材料，没有发给任何模型。"))
     : `<p class="meta">${tr("请先核对是否仍有姓名、单位或私密信息。自动脱敏可能遗漏。{0}不确认就不会发送。", p.loopback ? tr("请确认使用本地模型。") : tr("第三方可能留存材料或收取费用。"))}</p>
 <div class="editor-foot">${btn("sr-send", p.loopback ? tr("仅本次调用本机模型") : tr("确认本次发送"), "primary", "shield")}${btn(inline ? "sr-hide" : "close", tr("留在本地"), "link")}</div>`
 }</section>`
     : `<div class="coach-bottom">${r.cause ? "" : `<span class="meta" role="status">${esc(r.status)}</span>`}${inline ? btn("sr-hide", tr("收起研判"), "link") : r.mode === "local" ? btn("sr-model", tr("模型设置"), "link", "sliders") : ""}</div>`
 }`;
}
