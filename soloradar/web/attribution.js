import { tr, labelsForLanguage } from "./language.js";
import { esc, money, hoursText, btn } from "./controls.js";
import { claims } from "./trends.js";

const dimensions = labelsForLanguage(() => ({
  plans: tr("搜索策略"),
  terms: tr("关键词"),
  channels: tr("来源渠道"),
}));
const pageSize = 6;
let current;
const incomeRate = (n) => (n == null ? "—" : money(n) + tr("/时"));
const tone = (met) => (met === false ? "danger-text" : "");
function rows() {
  const { data, dimension, page } = current;
  const all = data[dimension];
  const part = all.slice(page * pageSize, (page + 1) * pageSize);
  const labels = new Set(),
    repeated = new Set();
  for (const g of all) {
    if (labels.has(g.name)) repeated.add(g.name);
    labels.add(g.name);
  }
  const cards = part
    .map((g) => {
      const label =
        g.name +
        (g.version && repeated.has(g.name)
          ? tr(" · 版本 ") + g.version.slice(0, 6)
          : "");
      const delta =
        g.allGap == null
          ? ""
          : g.allGap === 0
            ? g.allMet
              ? tr(" · 达标")
              : tr(" · 略低于目标")
            : " · " +
              (g.allGap < 0 ? tr("差 ") : tr("多 ")) +
              money(Math.abs(g.allGap));
      const scope = g.settled > 0 && g.settled < 3 ? tr(" · 样本少") : "";
      return `<li role="none"><div role="row">
   <div role="rowheader"><strong>${esc(label)}</strong>${scope ? `<span class="credit-sample">${tr("样本少")}</span>` : ""}
   <small>${tr("首次发现 {0} 项 · 辅助命中 {1} 次", g.count, g.assists)}</small></div>
   <div role="cell">${tr("成交 {0} 单 · {1}", g.won, money(g.agreed))}
    <small>${tr("回款 {0} 单 · {1}", g.settled, money(g.gross))}</small></div>
   <div role="cell"><span class="credit-mobile">${tr("净收入")} </span>${money(g.net)}
    <small>${tr("项目工时 {0}", hoursText(g.hours))}</small></div>
   <div role="cell"><span class="credit-mobile">${tr("项目内")} </span><span class="${tone(g.met)}">${incomeRate(g.hourly)}</span>
    <small>${g.extraSeconds > 0 ? tr("额外找单 ") + (g.extraSeconds < 60 ? (g.extraSeconds < 1 ? tr("不足 1 秒") : tr("约 ") + Math.round(g.extraSeconds) + tr(" 秒")) : hoursText(g.extraSeconds / 3600)) : tr("未另计找单")}</small></div>
   <div role="cell"><span class="credit-mobile">${tr("含找单")} </span><b class="${tone(g.allMet)}">${incomeRate(g.allHourly)}</b>
   <small>${delta ? tr("对比目标") + delta : tr("无结算")}</small></div>
   <div role="cell">${g.settled ? `<button type="button" class="link" data-credit-show="${g.ref}" aria-label="${tr("{0}，回看 {1} 笔结算", esc(label), g.settled)}" aria-controls="credit-claims">${tr("回看")}</button>` : "—"}</div>
   </div></li>`;
    })
    .join("");
  const pages = Math.ceil(all.length / pageSize);
  return `<div class="credit-title"><small role="status">${tr("按{0} · {1} 组{2}", dimensions[dimension], all.length, pages > 1 ? tr(" · 第 ") + (page + 1) + " / " + pages + tr(" 页") : "")}</small><span>${tr("累计 · 按净收入排序")}</span></div>
 <div class="credit-grid" role="table" aria-label="${tr("按{0}查看累计回款", dimensions[dimension])}">
 <div class="credit-labels" role="row">${[dimensions[dimension], tr("成交与回款"), tr("净收入"), tr("项目内净时薪"), tr("含找单净时薪"), tr("结算")].map((h) => `<span role="columnheader">${h}</span>`).join("")}</div>
 <div role="rowgroup"><ul role="none">${cards}</ul></div></div>`;
}
export function attribution({ stats, profile }, api) {
  const data = stats.attribution;
  if (!data || !stats.total.count) return "";
  if (data !== current?.data)
    current = { data, dimension: "plans", page: 0, api, seq: 0 };
  const tabs = Object.entries(dimensions)
    .map(
      ([key, label]) =>
        `<button type="button" data-credit="${key}" aria-pressed="${key === current.dimension}" aria-controls="credit-list">${label}</button>`,
    )
    .join("");
  const n = data[current.dimension].length;
  return `<section class="paper credits" aria-labelledby="credit-heading">
 <div class="credit-bar">
 <h2 id="credit-heading">${tr("累计获客归因")}</h2>
 <div role="group" class="credit-choices" aria-label="${tr("按哪一项查看归因")}">${tabs}</div>
 </div>
 <p>${tr("{0} 项 · {1} 次发现{2} · 目标 {3}/时", stats.total.count, data.events, data.unknown ? " · " + data.unknown + tr(" 项旧记录沿用原渠道，策略与关键词未知") : "", money(profile.target))}</p>
 <div id="credit-list">${rows()}</div>
 <div class="credit-pages" ${n <= pageSize ? "hidden" : ""}>
 <button type="button" data-credit-page="-1" aria-disabled="${!current.page}">${tr("上一页")}</button>
 <button type="button" data-credit-page="1" aria-disabled="${(current.page + 1) * pageSize >= n}">${tr("下一页")}</button></div>
 <div class="credit-status" role="status"></div>
 <div id="credit-claims">${claims(current.receipts, current.label, "credit")}</div>
 <small>${tr("累计数据不受上方时间范围影响。首次发现记金额，辅助命中只记次数。三个视角不可相加。")}</small>
 <small>${tr("同单按策略顺序取首个本地匹配词，无匹配时取源端查询。含找单时薪在项目工时外，计入按渠道首次发现项目数分摊的额外找单时间，含未成交项目。零头按余数从大到小分配，时薪按未舍入值计算。")}</small>
 </section>`;
}
async function review(box, owner, ref, offset) {
  const seq = ++owner.seq;
  const status = box.querySelector(".credit-status");
  const group = owner.data[owner.dimension].find((g) => g.ref === ref);
  if (!group) return;
  status.textContent = tr("正在读取本机结算…");
  try {
    const res = await owner.api("trends", {
      dimension: owner.dimension,
      ref,
      offset,
    });
    if (owner !== current || seq !== owner.seq || !status.isConnected) return;
    status.textContent = "";
    owner.receipts = res;
    owner.ref = ref;
    owner.label = tr("累计 · ") + group.name;
    box.querySelector("#credit-claims").innerHTML = claims(
      res,
      owner.label,
      "credit",
    );
    box.querySelector(".claim-head h3").focus();
  } catch (err) {
    if (owner === current && seq === owner.seq && status.isConnected)
      status.textContent = err.message || tr("读取失败，请重读本机数据");
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".credits button");
  if (!b || !current || b.getAttribute("aria-disabled") === "true") return;
  const box = b.closest(".credits"),
    d = b.dataset;
  if (d.creditShow) return void review(box, current, d.creditShow, 0);
  if (d.creditOffset)
    return void review(box, current, current.ref, +d.creditOffset);
  if ("creditHide" in d || d.credit || d.creditPage) {
    current.seq++;
    current.receipts = null;
    box.querySelector(".credit-status").textContent = "";
    box.querySelector("#credit-claims").replaceChildren();
    if ("creditHide" in d) {
      box.querySelector(`[data-credit-show="${current.ref}"]`)?.focus();
      return;
    }
  } else return;
  if (d.credit) {
    current.dimension = d.credit;
    current.page = 0;
    for (const tab of box.querySelectorAll("[data-credit]"))
      tab.setAttribute("aria-pressed", String(tab === b));
  } else current.page += Number(d.creditPage);
  const length = current.data[current.dimension].length;
  box.querySelector("#credit-list").innerHTML = rows();
  box.querySelector(".credit-pages").hidden = length <= pageSize;
  for (const button of box.querySelectorAll("[data-credit-page]"))
    button.setAttribute(
      "aria-disabled",
      String(
        +button.dataset.creditPage < 0
          ? current.page === 0
          : (current.page + 1) * pageSize >= length,
      ),
    );
});

const at = (s) => esc(s.slice(0, 16).replace("T", " "));
function receipt(d, first = false) {
  const mode = d.strategy || tr("未使用策略");
  const primary = d.words[0] || d.query;
  return `<div class="credit-event">
      <strong>${esc(d.channel)} · ${esc(mode)}</strong>
      <small>${at(d.at)}${d.batch ? tr("　批次 ") + esc(d.batch) : ""}</small>
      ${first && primary ? `<p>${tr("归因词")}　` + esc(primary) + "</p>" : ""}
      ${d.words.length ? `<p>${tr("本地命中")}　` + d.words.map(esc).join(tr("、")) + "</p>" : ""}
      ${d.query ? `<p>${tr("源端查询")}　` + esc(d.query) + "</p>" : ""}
      ${d.version ? `<small>${tr("策略版本")} ` + esc(d.version.slice(0, 6)) + "</small>" : ""}
  </div>`;
}
export async function trace(api, show, x, v) {
  if (!x) return;
  const anchor = document.querySelector('[data-act="trace"]');
  const modal = document.querySelector("dialog[open]");
  const route = location.hash;
  const t = await api("trace", { id: x.id, offset: Number(v || 0) });
  if (
    anchor?.isConnected === false ||
    location.hash !== route ||
    document.querySelector("dialog[open]") !== modal
  )
    return;
  const first = t.first
    ? receipt(t.first, true)
    : `<p>${tr("{0} · {1} 录入。旧记录的首次发现策略和关键词未知。", esc(t.source), at(t.created))}</p>`;
  const earlier = t.offset + t.pageSize < t.total;
  const later = t.offset > 0;
  const nav =
    earlier || later
      ? `<div class="credit-pages">
     ${later ? btn("trace", tr("较新记录"), "", "", Math.max(t.offset - t.pageSize, 0)) : ""}
     ${earlier ? btn("trace", tr("较早记录"), "", "", t.offset + t.pageSize) : ""}
   </div>`
      : "";
  show(
    tr("来源与命中记录"),
    `<section class="credit-trace"><p>${esc(x.title)}</p><h3>${tr("首次发现")}</h3>${first}
    <h3>${tr("后续命中 · {0} 次", t.total)}</h3>
    <small>${tr("北京时间，按入库顺序倒排。后续命中不重复计收入。")}</small>
    ${t.assists.map((d) => receipt(d)).join("")}
    ${nav}</section>`,
  );
}
