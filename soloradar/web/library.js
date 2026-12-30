import { tr, labelsForLanguage } from "./language.js";
// Previews are local to this dialog. All writes repeat validation on the server.
import { btn, esc, tag, note, select, field } from "./controls.js";
const labels = labelsForLanguage(() => ({
  service: tr("主交付方向"),
  role: tr("买方身份"),
  budget: tr("预算类型"),
}));
const choices = (x) =>
  Object.entries({
    role:
      x?.facts?.role !== "自动" &&
      x?.facts?.role !== "已结束" &&
      x?.facts?.role,
    service: x?.facts?.service,
    budget:
      ["上限", "单价", "未知"].includes(x?.facts?.budget?.kind) &&
      x.facts.budget.kind,
  }).filter(([, v]) => v);
const describe = (d, f, val) =>
  f === "service" ? d.services[val]?.name || tr("已停用方向") : tr(val);
const link = (k, label, v = "") => btn("lib-" + k, label, "link", "", v);
const action = (k, label, v = "") => btn("lib-" + k, label, "primary", "", v);
const caption = (r, d) =>
  labels[r.field] + " · " + describe(d, r.field, r.value);
export function personal(x, d) {
  const hits = Object.entries(x.personal || {})
    .map(
      ([field, h]) =>
        `<p>${tr("入库命中「{0}」　{1}", esc(h.word), esc(caption({ ...h, field }, d)))}</p>`,
    )
    .join("");
  return `${hits ? `<div class="hint-hit">${hits}<small>${tr("记录入库时的提示。以人工证据为准。")}</small></div>` : ""}${choices(x).length ? link("learn", tr("用已保存的复核建立规则")) : ""}`;
}
const groupTitle = (group) => (group === "services" ? tr("方向") : tr("策略"));
const checks = (s, group) =>
  Object.entries(s[group])
    .map(
      ([key, name]) =>
        `<label><input type="checkbox" name="out-${group}" value="${esc(key)}">${groupTitle(group)} · ${esc(name)}</label>`,
    )
    .join("");
function shelf(s) {
  const last = s.latest,
    choices = checks(s, "services") + checks(s, "plans");
  return `<p>${tr("只导入方向和本机筛选策略。不会访问渠道、配置模型、改变当前策略或声明技能已实测。")}</p>
 <div class="lib-examples">${Object.entries(s.examples)
   .map(([k, label]) => btn("lib-example", label, "", "layers", k))
   .join("")}</div>
 <div class="lib-options"><label>${tr("本机行业包")}<input id="sector-file" type="file" accept=".json" aria-describedby="lib-limit"></label>${btn("lib-file", tr("预览文件"))}</div>
 <small id="lib-limit">${tr("版本 1 · JSON，最多 48 KB。仅接受公开词表和限定数值。")}</small>
 ${select("pack-policy", tr("遇到同名配置"), { skip: tr("保留本机，跳过重名项"), rename: tr("保留本机，为新项另取名称") }, "skip")}
 ${last ? `<section class="lib-item"><h3>${tr("最近导入")}</h3><p>${esc(last.labels.join(tr("、")))}</p>${last.summary ? `<small>${packTotals(last.summary)}</small>` : ""}<small>${tr("回退会删除这批未被引用的配置。已关联方向会停用，历史不变。若已另行编辑则保留改动。")}</small>${link("undo", tr("回退这批导入"))}</section>` : ""}
 <details id="library-out"><summary>${tr("导出自定义方向和策略")}</summary>
 <p>${tr("只导出公开词、工时与筛选参数。工具说明、个人规则、地区、源端查询、样件、渠道、凭据和个人记录均不导出。")}</p>
 ${choices ? `<div class="lib-checks">${choices}</div>${btn("lib-export", tr("先检查导出内容"))}` : note(tr("还没有自定义配置，可先试用上方示例。"))}</details>
 <details><summary>${tr("查看公开行业词")}</summary><p>${esc(s.vocabulary.join(" · "))}</p></details>`;
}
function rules(s, d) {
  const body = s.hints.rules
    .map(
      (
        r,
      ) => `<section class="lib-item"><div class="bar"><h3>${esc(r.word)}</h3>${tag(!r.enabled ? tr("已停用") : r.field === "service" && d.radar.paused.includes(r.value) ? tr("方向暂停") : tr("生效中"), r.enabled ? "tint" : "")}</div>
 <p>${esc(caption(r, d))}</p><small>${tr("来源 {0} · 版本 {1}", esc(r.source), r.sourceV)}</small>
 <div class="row">${r.enabled ? link("disable", tr("停用"), r.key) : link("resume", tr("回放并启用"), r.key)}${link("revoke", tr("撤销规则"), r.key)}</div></section>`,
    )
    .join("");
  return `<p>${tr("在商机中保存补充证据，回到「接单判断」底部，可将这次复核用作以后录入的提示。不会改动历史、确认事实或代填其他项目金额。")}</p>
 ${body || note(tr("还没有个人规则。"))}`;
}
const guidance = labelsForLanguage(() => ({
  service: tr(
    "方向规则只提示主交付物。例如「自动核销」指向表格自动化。原文明确排除的方向不适用，多方向仍需核实工时。",
  ),
  role: tr(
    "身份规则可提示委托意向、待核或排除。例如「外发制作」提示买方意向。不会把已结束的委托变成买方，也不会自动确认买方身份。",
  ),
  budget: tr(
    "预算规则只可将疑似定额改为单价、上限或未知。例如「分集计费」提示单价。不沿用其他项目金额，也不抬高预算下界。",
  ),
}));
function form(x, d) {
  const fields = Object.fromEntries(
    choices(x).map(([f, v]) => [f, labels[f] + " · " + describe(d, f, v)]),
  );
  return `<p>${tr("从原委托选一段反复出现的业务用语。规则仅在本机生效，区分字段，优先匹配长短语。")}</p>
 <blockquote>${esc(x.title)}<br>${esc(x.text)}</blockquote>
 ${select("learn-field", tr("复用哪项人工判断"), fields, Object.keys(fields)[0])}
 ${field("learn-word", tr("原文中的连续短语"), "", `required minlength=2 maxlength=30 placeholder='${tr("仅中英文，避开个人信息")}'`)}
 <p id="learn-hint" role="status"></p>
 ${action("replay", tr("先回放影响"))}`;
}

const keys = labelsForLanguage(() => ({
  words: tr("核心词"),
  support: tr("辅助词"),
  exclusions: tr("排除表达"),
  priority: tr("优先级"),
  production: tr("制作工时"),
  rework: tr("返工工时"),
  cost: tr("直接成本"),
  include: tr("包含词"),
  exclude: tr("排除词"),
  mode: tr("匹配方式"),
  hours: tr("发布时间窗"),
  minimum: tr("最低预算"),
  maximum: tr("最高预算"),
  priced: tr("需整单下界"),
  language: tr("语言"),
}));
const groups = ["services", "plans"];
function display(k, v) {
  if (v == null) return "—";
  if (Array.isArray(v)) return v.join(tr("、")) || tr("无");
  if (typeof v === "boolean") return v ? tr("是") : tr("否");
  if (k === "mode") return v === "any" ? tr("任意词") : tr("全部词");
  if (k === "language")
    return { any: tr("不限"), zh: tr("中文"), en: tr("英文") }[v];
  if (["production", "rework", "hours"].includes(k)) return v + tr(" 小时");
  if (["minimum", "maximum"].includes(k) && !v) return tr("不限");
  return k === "cost" || k === "minimum" || k === "maximum" ? "¥" + v : v;
}
function deltaRows(fields) {
  return `<dl class="lib-fields">${fields
    .map(
      (
        f,
      ) => `<div class="${f.changed ? "delta" : ""}"><dt>${keys[f.field] || labels[f.field]}</dt>
 <dd><span><span class="sr-only">${tr("原值")} </span>${f.hidden ? tr("本机私有词") : esc(display(f.field, f.before))}</span>
 <span class="transfer-arrow" aria-hidden="true">${f.changed ? "→" : "="}</span>
 <strong><span class="sr-only">${tr("新值")} </span>${esc(display(f.field, f.after))}</strong></dd></div>`,
    )
    .join("")}</dl>`;
}
function groupedFields(row) {
  const changes = row.fields.filter((f) => f.changed),
    same = row.fields.filter((f) => !f.changed);
  return `${deltaRows(changes)}${same.length ? `<details class="lib-unchanged"><summary>${tr("{0} 项未变", same.length)}</summary>${deltaRows(same)}</details>` : ""}`;
}
function packTotals(summary) {
  if (!summary) return "";
  const count = (k) => groups.reduce((total, g) => total + summary[g][k], 0);
  return tr(
    "新增 {0} · 另存 {1} · 跳过 {2}",
    count("new"),
    count("renamed"),
    count("skipped"),
  );
}
function packSection(data, g) {
  const rows = data.items.filter((r) => r.group === g);
  if (!rows.length) return "";
  return `<section class="lib-pack-group"><h4>${tr("{0} · {1} 项", groupTitle(g), rows.length)}</h4>
  ${rows
    .map(
      (r) => `<div class="lib-item" data-pack-item="${r.key}">
 <div class="bar"><b>${esc(r.original)}</b>${r.conflict ? tag(tr("同名"), "warn") : tag(tr("新增"), "tint")}</div>
 ${r.conflict ? `<div class="lib-choice"><span>${r.name ? tr("另存为 ") + esc(r.name) : tr("重名跳过")}</span><button type="button" class="link" data-act="lib-change" data-val="${r.key}" aria-label="${esc(r.original)} · ${r.name ? tr("改为跳过") : tr("改为另存")}">${r.name ? tr("改为跳过") : tr("改为另存")}</button></div>` : ""}
 ${groupedFields(r)}</div>`,
    )
    .join("")}</section>`;
}
function packPreview(data, out) {
  const importing = !out && data.items.some((r) => r.name);
  const conflict = !out && data.items.some((r) => r.conflict);
  return `<h3>${out ? tr("本次文件内容") : tr("兼容版本 1")}</h3>
 ${
   out
     ? `<p>${tr("方向 {0} 项 · 策略 {1} 项。仅下载下方公开字段。", data.pack.services.length, data.pack.plans.length)}</p>`
     : `<p role="status" class="lib-totals">${packTotals(data.summary)}</p>
 <small>${tr("本机值 → 文件值。{0}确认前不写入。", conflict ? tr("同名可跳过或另存，保留本机原项。本机私人用词不展开。") : tr("新增项目没有旧值。"))}</small>
 <div class="lib-diff">${groups.map((g) => packSection(data, g)).join("")}</div>`
 }
 <details ${out ? "open" : ""}><summary>${tr("查看完整文件数据")}</summary><pre>${esc(JSON.stringify(data.pack, null, 2))}</pre></details>
 <div class="row lib-confirm">${out ? action("download", tr("下载到本机")) : importing ? action("apply", tr("确认导入")) : ""}${link("back", tr("返回行业包"))}</div>`;
}
function replay(data, d) {
  const changed = data.examples.filter((e) => e.changed),
    unchanged = data.examples.filter((e) => !e.changed);
  return `<h3>${tr("出现「{0}」时", esc(data.rule.word))}</h3><p>${esc(caption(data.rule, d))}${data.rule.field === "role" && data.rule.value === "买方" ? tr(" · 仅提示买方意向") : ""}</p>
  <div class="lib-counts">${[
    [tr("回放"), data.read],
    [tr("短语命中"), data.hits],
    [tr("判断改变"), data.changed],
  ]
    .map(([l, n]) => `<div><small>${l}</small><strong>${n}</strong></div>`)
    .join("")}</div>
  ${note(tr("仅用于未来录入。按当前配置重放最近 200 条，比较启用前后自动判断，不改人工复核、历史报价或结算。"))}
  <div class="lib-replay">${changed.length ? changed.map((e) => `<section class="lib-item"><b>${esc(e.title)}</b>${groupedFields(e)}</section>`).join("") : note(tr("这次回放没有改变判断，建议先检查匹配短语。"), "warning")}
  ${
    unchanged.length
      ? `<details class="lib-steady"><summary>${tr("命中但判断未变 · {0} 条", unchanged.length)}</summary>
  ${unchanged.map((e) => `<div class="lib-item"><b>${esc(e.title)}</b><small>${esc(e.before)}</small></div>`).join("")}</details>`
      : ""
  }</div>
 <div class="row lib-confirm">${action("enable", tr("确认用于未来录入"))}${link("rules", tr("查看个人规则"))}</div>`;
}

export function libraryActions({
  api,
  write,
  show,
  close,
  toast,
  render,
  returnFocus,
}) {
  let state, proposal, view;
  const imports = new WeakMap();
  const $ = (selector) => document.querySelector("#lib " + selector);
  function open(title, html) {
    if (show(title, `<section id="lib">${html}</section>`))
      view = document.getElementById("lib");
  }
  const active = () => view?.isConnected;
  const save = (data, msg) =>
    write("library-save", data, (result) => {
      close(true);
      render();
      returnFocus();
      if (data.op === "import" && result?.v != null) {
        const parent = document.querySelector(".lib-quick");
        if (parent) {
          parent.insertAdjacentHTML(
            "afterend",
            `<div class="pack-undo"><span role="status">${tr("行业包已导入 · {0} 项", result.added)}</span>${link("quick-undo", tr("回退这次导入"))}</div>`,
          );
          const button = parent.nextElementSibling.querySelector("button");
          imports.set(button, {
            task: "pack",
            op: "undo",
            token: data.token,
            v: result.v,
          });
          button.focus();
        }
      }
      toast(
        result?.summary
          ? tr("已导入 · ") + packTotals(result.summary)
          : result?.removed != null
            ? tr("已回退 · 删除 ") +
              result.removed +
              tr(" 项，停用 ") +
              result.paused +
              tr(" 项")
            : msg,
      );
    });
  async function preview(request, d) {
    const source = view,
      data = await api("library", request);
    if (!source.isConnected || source !== view) return;
    proposal = { request, data };
    if (request.task === "pack")
      open(
        request.export ? tr("核对导出") : tr("预览行业包"),
        packPreview(data, request.export),
      );
    else open(tr("回放纠错影响"), replay(data, d));
  }
  return async (b, d, x) => {
    const k = b.dataset.act === "lib-back" ? "home" : b.dataset.act.slice(4),
      v = b.dataset.val;
    if (["home", "rules", "learn"].includes(k)) {
      if (k === "learn") {
        open(tr("建立个人规则"), form(x, d));
        const choice = $("[name=learn-field]");
        if (!choice) return;
        const hint = $("#learn-hint");
        const update = () => {
          hint.textContent = guidance[choice.value] || "";
        };
        choice.setAttribute("aria-describedby", "learn-hint");
        choice.addEventListener("change", update);
        update();
        return;
      }
      const next = await api("library", { task: "list" });
      if (!b.isConnected) return;
      state = next;
      return k === "home"
        ? open(tr("行业配置包"), shelf(state))
        : open(tr("个人纠错规则"), rules(state, d));
    }
    if (k === "quick-undo" && imports.has(b)) {
      const undo = imports.get(b);
      const current = await api("library", { task: "list" });
      if (!b.isConnected) return;
      if (current.v !== undo.v || current.latest?.token !== undo.token) {
        b.disabled = true;
        return toast(tr("配置已更新，请重新打开行业包核对导入记录。"), true);
      }
      if (
        confirm(
          tr(
            "回退这次导入？仅删除未引用的配置，已引用方向停用，已有记录不变。",
          ),
        )
      )
        return save(undo, tr("已回退该批导入。"));
      return;
    }
    if (!active() || !view.contains(b)) return;
    if (k === "example" || k === "file") {
      const req = { task: "pack", mode: $("[name=pack-policy]").value };
      if (k === "example") req.example = v;
      else {
        const f = $("#sector-file").files[0];
        if (!f || f.size > 48000)
          return toast(tr("请选择 48 KB 以内的行业包。"), true);
        try {
          req.pack = JSON.parse(await f.text());
        } catch {
          return toast(tr("文件不是有效的 JSON 行业包。"), true);
        }
        if (!b.isConnected) return;
      }
      return preview(req, d);
    }
    if (k === "change") {
      const row = proposal.data.items.find((item) => item.key === v);
      if (!row?.conflict) return;
      const request = proposal.request;
      await preview(
        {
          ...request,
          choices: { ...request.choices, [v]: row.name ? "skip" : "rename" },
        },
        d,
      );
      if (active()) $('[data-act="lib-change"][data-val="' + v + '"]')?.focus();
      return;
    }
    if (k === "export") {
      const chosen = (key) =>
        [...view.querySelectorAll("[name=out-" + key + "]:checked")].map(
          (el) => el.value,
        );
      return preview(
        {
          task: "pack",
          export: true,
          services: chosen("services"),
          plans: chosen("plans"),
        },
        d,
      );
    }
    if (k === "download") {
      const blob = new Blob([JSON.stringify(proposal.data.pack)], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.download = "solo-radar-v1.json";
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    if (k === "apply" || k === "enable") {
      return save(
        {
          ...proposal.request,
          v: proposal.data.v,
          token: proposal.data.token,
          op: k === "apply" ? "import" : "enable",
        },
        k === "apply"
          ? tr("已导入到本机，请按需选择方向或策略。")
          : tr("规则已启用，仅影响之后的录入。"),
      );
    }
    if (k === "undo" && confirm(tr("回退最近导入的配置？已关联方向只停用。")))
      return save(
        { task: "pack", op: "undo", v: state.v, token: state.latest.token },
        tr("已回退，已引用的方向保留为停用。"),
      );
    if (k === "replay")
      return preview(
        {
          task: "rule",
          field: $("[name=learn-field]").value,
          word: $("[name=learn-word]").value,
          id: x.id,
          projectV: x.v,
        },
        d,
      );
    if (k === "resume") return preview({ task: "rule", key: v }, d);
    if (
      k === "revoke" &&
      !confirm(tr("撤销这条规则？原项目和已入库的判断会保留。"))
    )
      return;
    if (["disable", "revoke"].includes(k))
      return save(
        { task: "rule", op: k, key: v, v: state.hints.v },
        k === "disable" ? tr("已停用规则。") : tr("已撤销规则。"),
      );
  };
}
