import { tr, labelsForLanguage } from "./language.js";
import { btn, esc, money, note, select, tag } from "./controls.js";

const action = (k, label, key = "", style = "") =>
  btn("sr-template-" + k, label, style, "", key);
const fieldNames = labelsForLanguage(() => ({
  items: tr("列表"),
  title: tr("标题"),
  url: tr("原帖"),
  published: tr("首发时间"),
  text: tr("正文"),
  region: tr("地区"),
  language: tr("语言"),
  budget: tr("人民币总额"),
}));
const labels = {
  feed: "RSS / Atom",
  rss: "RSS",
  atom: "Atom",
  json: "JSON API",
  github: "JSON API",
};

function library(data, d) {
  const names = Object.fromEntries(
    Object.values(d.radar.channels).map((c) => [c.key, c.name]),
  );
  const exportPanel = Object.keys(names).length
    ? `<div class="template-file">
 ${select("share-channel", tr("选择自定义渠道"), names, "")}
 ${action("export", tr("核对导出内容"))}</div>`
    : `<small>${tr("添加自定义渠道后可导出模板。")}</small>`;
  return `<section class="channel-shelf">
 <p>${tr("模板 v{0} · 仅在本机读取。先看映射和合成样本，再按需另存为停用的渠道。", data.edition)}</p>
 <div class="channel-catalog">${Object.entries(data.examples)
   .map(
     ([key, title]) =>
       `<button type="button" data-act="sr-template-example" data-val="${esc(key)}"><b>${labels[key]}</b><span>${esc(title)}</span><small>${key === "json" ? tr("需要填写公开地址") : tr("与内置入口相同")}</small></button>`,
   )
   .join("")}</div>
 <div class="template-file"><label>${tr("本机模板文件")}<input id="channel-file" type="file" accept=".json" aria-describedby="channel-limits"></label>${action("file", tr("预览文件"))}</div>
 <p id="channel-limits" class="meta">${tr("仅限 8 KB 以内的 JSON。地址须留空或在公开清单内，禁止脚本和私密数据。")}</p>
 <h3>${tr("分享字段映射")}</h3>${exportPanel}
 <small>${tr("导出会移除本机名称、私有地址、搜索条件、样本及业务数据。仅保留公开字段名和清单内的固定入口。")}</small>
 </section>`;
}

function preview(result, exporting) {
  const { pack, mapped } = result;
  const config =
    pack.format === "json"
      ? Object.entries(fieldNames)
          .map(
            ([key, title]) =>
              `<div><dt>${title}</dt><dd>${esc(pack.fields[key] || (key === "items" ? tr("根数组") : tr("未映射")))}</dd></div>`,
          )
          .join("")
      : "";
  return `<section class="channel-shelf">
 <div class="bar"><h3>${labels[pack.format]}</h3>${tag(tr("模板 v") + pack.version)}</div>
 <p>${pack.url ? esc(pack.url) + tr(" · 原帖域名 ") + esc(result.postHost) : tr("模板不含地址，请在本机另填公开入口和原帖域名。")}</p>
 ${config ? `<dl class="template-map">${config}</dl>` : `<small>${tr("自动读取标题、原帖、正文和首发时间。")}</small>`}
 <div class="template-read"><strong>${tr("合成样本通过 · 未联网")}</strong>
 <p>${esc(mapped.title)}</p><small>${esc([mapped.published, mapped.region, mapped.language].filter(Boolean).join(" · "))}</small>
 ${mapped.text ? `<p>${esc(mapped.text)}</p>` : ""}
 <details><summary>${tr("查看本机生成的样本")}</summary><pre>${esc(result.sample)}</pre></details></div>
 <details ${exporting ? "open" : ""}><summary>${exporting ? tr("即将下载的文件") : tr("查看模板内容")}</summary><pre>${esc(JSON.stringify(pack, null, 2))}</pre></details>
 ${exporting ? note(tr("仅下载到本机，不会上传或发布。分享前请自行确认字段可公开。")) : note(tr("本机样本只用于检查结构，未验证公开入口是否可用。不会替换现有同名渠道。"))}
 <div class="row">${action(exporting ? "download" : "apply", exporting ? tr("下载模板") : tr("带入渠道向导"), "", "primary")}${action("back", tr("返回模板清单"), "", "link")}</div>
 </section>`;
}

const when = (at) => esc(at.slice(0, 16).replace("T", " "));
const ratio = (percent, n, base) =>
  percent == null ? "—" : percent + "% · " + n + "/" + base;
const revenue = (n, amt) => (n == null ? "—" : n + tr(" 单 · ") + money(amt));
function priorReceipts(g) {
  const past = [
    g.legacy && tr("版本未确认 ") + g.legacy + tr(" 条"),
    g.previous && tr("其他版本 ") + g.previous + tr(" 条"),
  ].filter(Boolean);
  return past.length
    ? `<p class="channel-history-note"><b>${tr("仅计当前入口版本")}</b> ${tr("· 历史回执未计入（{0}）。历史项目回款请看「收益复盘 → 累计获客归因」。", past.join(tr("、")))}</p>`
    : "";
}
function channelReport(data) {
  const rows = data.rows
    .map((g) => {
      const state = g.latest?.status || tr("待验证");
      const tone =
        state === "未覆盖"
          ? "danger"
          : state === "部分" || state === "当前页为空"
            ? "warn"
            : "";
      const cells = [
        [tr("近 30 天新增"), g.new == null ? "—" : g.new + tr(" 项")],
        [tr("有整单下界"), ratio(g.budgetShare, g.priced, g.new)],
        [tr("下界试算达标"), ratio(g.targetShare, g.meets, g.priced)],
        [tr("成交"), revenue(g.sales, g.agreed)],
        [tr("实收（扣费前）"), revenue(g.paid, g.received)],
      ];
      return `<section class="channel-score">
  <div class="bar"><h3>${esc(g.name)}${g.enabled ? "" : tr(" · 停用")}</h3>${tag(tr(state), tone)}</div>
  <p>${g.lastRead ? tr("最近读取 ") + when(g.lastRead.at) + " · " + (g.lastRead.read ?? "—") + tr(" 条") : tr("暂无可确认的正式读取")}</p>
  ${g.latest ? `<small>${tr("最近尝试 {0}{1} · {2}", when(g.latest.at), g.latest.hours ? tr(" · 近 ") + esc(g.latest.hours) + tr(" 小时") : "", esc(g.latest.message))}</small>` : ""}
  ${priorReceipts(g)}
  <dl>${cells.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
  <p class="channel-tip">${esc(g.advice)}</p>
  </section>`;
    })
    .join("");
  return `<div class="channel-report">
 <p><b>${tr("{0} 至 {1}", esc(data.start), esc(data.end))}</b> ${tr("· 北京时间")}</p>
 <small>${tr("只计当前版本的正式拉取和首次发现。无可核对记录或分母时显示「—」。读取条数仅代表当前页。")}</small>
 <details><summary>${tr("统计口径与覆盖边界")}</summary>
 <p>${tr("预算占比按本期首次发现的项目中有整单下界的比例计算。达标比以有整单下界的项目为分母，按当前试算目标和含预留工时判断。含未核实金额，不代表具备报价条件。")}</p>
 <p>${tr("成交按成交日，实收按回款日和最新结算，均可含早先发现的项目。重复命中、手动录入、样本及只读测试不计入。缺少来源依据、模拟或不是当前入口的回执共 {0} 条。", data.ignored)}</p>
 </details>${rows}</div>`;
}

export function templateActions({ api, show, state, editor, toast, modal }) {
  const pending = new WeakMap();
  return async (button, name, key) => {
    const origin = button.closest(".channel-shelf");
    if (name === "apply" || name === "download") {
      const result = pending.get(origin);
      if (!result) return;
      if (name === "apply") return editor("channel", "", result);
      const blob = new Blob([JSON.stringify(result.pack, null, 2) + "\n"], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "solo-channel-" + result.pack.format + "-v1.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    if (name === "back") name = "shelf";
    const d = state();
    const query = { v: d.radar.v, op: name };
    try {
      if (name === "example") {
        query.op = "preview";
        query.key = key;
      } else if (name === "file") {
        const file = origin.querySelector("#channel-file").files[0];
        if (!file || file.size > 8192)
          throw Error(tr("请选择 8 KB 以内的模板文件。"));
        query.content = await file.text();
        query.op = "preview";
      } else if (name === "export")
        query.key = origin.querySelector("[name=share-channel]").value;
      if (!button.isConnected) return;
      const data = await api("templates", query);
      if (!button.isConnected) return;
      if (name === "report")
        return show(tr("渠道可用性与回款"), channelReport(data));
      if (name === "shelf") {
        if (!show(tr("社区渠道模板"), library(data, d))) return;
        const file = modal.querySelector("#channel-file"),
          previewButton = modal.querySelector("[data-act=sr-template-file]");
        previewButton.disabled = true;
        file.addEventListener("change", () => {
          previewButton.disabled = !file.files.length;
        });
        return;
      }
      const exporting = name === "export";
      if (
        show(
          exporting ? tr("核对导出") : tr("模板预览"),
          preview(data, exporting),
        )
      )
        pending.set(modal.querySelector(".channel-shelf"), data);
    } catch (err) {
      if (button.isConnected)
        toast(
          err.status === 409
            ? tr("配置已有更新，请重读工作台后再试。")
            : err.message,
          true,
        );
    }
  };
}
