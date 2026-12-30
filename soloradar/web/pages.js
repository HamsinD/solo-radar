import { tr, languageControl, english } from "./language.js";
// Page headers, capabilities, historical review and channel landing page.
import { ui, $, titles, $$, main, shortDate } from "./session.js";
import {
  btn,
  tag,
  icon,
  esc,
  money,
  field,
  select,
  list,
  note,
  biasText,
  num,
  submit,
  metrics,
  pct,
  hoursText,
} from "./controls.js";
import { modeButton } from "./assist.js";
import { modifier } from "./finder.js";
import { welcome, skillHint, serviceTools, earnings } from "./signals.js";
import { trends } from "./trends.js";
import { api } from "./transport.js";
import { attribution } from "./attribution.js";
import { controls as channelControls, receipt } from "./discover.js";
function header() {
  $("#header").innerHTML =
    `<div class="wrap"><div class="logo"><img src="/logo.svg" width="36" height="36" alt="">SoloRadar</div>
 <nav aria-label="${tr("工作区")}">${Object.entries(titles)
   .map(([k, l]) => btn("page", l, ui.page === k ? "on" : "", k, k))
   .join("")}</nav>
 <div class="row right">${ui.data.demo ? tag(tr("合成演示"), "mode") : tag(tr("本机保存"), "mode")}${modeButton(ui.data)}${languageControl()}<button class="commands" data-act="commands" aria-label="${tr("查找与操作")}" aria-keyshortcuts="Control+k Meta+k" title="${tr("查找与操作")}">${icon("search")}<kbd aria-hidden="true">${modifier}K</kbd></button><button class="quiet help" aria-label="${tr("快捷键与判断口径")}" title="${tr("快捷键与判断口径")}" data-act="help">?</button><button class="quiet" aria-label="${tr("重读本机数据")}" title="${tr("重读本机数据")}" data-act="reload">${icon("refresh")}</button><button type="button" data-act="add" class="${ui.page === "desk" && ui.data.items.length ? "add-subtle" : "primary"}" aria-label="${tr("分析需求")}">${icon("plus")}<span>${tr("分析")}<span class="add-tail">${tr("需求")}</span></span><kbd class="single" aria-hidden="true">N</kbd></button></div></div>`;
  for (const b of $$("nav button"))
    if (b.dataset.val === ui.page) b.setAttribute("aria-current", "page");
}
function intro(title, desc) {
  return `<div class="intro"><h1>${esc(title)}</h1><p>${esc(desc)}</p></div>`;
}
function abilityTable() {
  const { profile, abilities, radar } = ui.data;
  if (!profile.configured || !abilities.length) return "";
  const max = Math.max(1, ...abilities.map((v) => v.active));
  const selected = abilities.filter((v) => profile.skills[v.service]);
  const verified = selected.filter((v) => v.verified).length;
  const card = (v, i) => {
    const skill = profile.skills[v.service];
    const status = !skill
      ? tr("未选方向")
      : v.verified
        ? tr("有实测样件")
        : tr("待试做");
    const recent = v.latestPaid;
    const count = v.count ?? v.ids.length;
    const evidence = skill?.sample
      ? `<details><summary>${tr("{0} · 查看记录", status)}</summary><p>${esc(skill.sample)}</p></details>`
      : `<small>${status}</small>`;
    const latest = recent
      ? `<button class="link" type="button" data-act="view-saved" data-val="${esc(recent.id)}" aria-label="${tr("查看{0}最近回款项目，实际用时 {1}", esc(v.name), hoursText(recent.hours))}">${hoursText(recent.hours)}${icon("arrowRight")}</button><small>${esc(recent.on)}${recent.sameDay > 1 ? tr(" · 当日 ") + recent.sameDay + tr(" 单之一") : ""}</small>`
      : `<span>${v.settled ? tr("回款日期待核") : tr("暂无结算")}</span>`;
    return `<div class="ability">
     <div><b>${esc(v.name)}</b>${radar.paused.includes(v.service) ? `<small>${tr("已暂停自动识别")}</small>` : ""}${evidence}</div>
     <div><small class="mobileOnly">${tr("最近一单实际用时")}</small>${latest}</div>
     <div><small class="mobileOnly">${tr("实际净时薪")}</small>${money(v.hourly)}<small>${tr("已结算 {0} 单", v.settled)}</small></div>
     <div><small class="mobileOnly">${tr("待问 / 候选")}</small>${v.ask} / ${v.active}
       <progress title="${tr("当前有 {0} 条候选", v.active)}" aria-label="${tr("{0}当前候选数量", esc(v.name))}" aria-valuetext="${tr("{0} 项，最多的方向有 {1} 项", v.active, max)}" value="${v.active}" max="${max}"></progress>
       <small>${v.priced ? tr("预算下界中位数 ") + money(v.median) + " · " + v.priced + tr(" 单") : tr("暂无预算下界")}</small>
     </div>
     <div><span>${esc(v.advice)}</span>${count ? btn("ability", tr("全部历史 ") + count + tr(" 项 →"), "link", "", i) : ""}</div>
    </div>`;
  };
  return `<section class="paper matrix"><div class="bar"><h2>${tr("把能力对照实际订单")}</h2>${btn("edit-profile", tr("编辑技能与目标"), "link")}</div>
   <p>${tr("已选 {0} 个方向，{1} 个有实测样件。最近用时取最新回款日的单个项目，包含获客、沟通和返工。", selected.length, verified)}</p>
   <div class="ability labels"><span>${tr("能接什么 / 样件")}</span><span>${tr("最近一单实际用时")}</span><span>${tr("实际净时薪")}</span><span>${tr("待问 / 候选")}</span><span>${tr("下一步")}</span></div>
   ${abilities.map(card).join("")}
   <details class="matrix-note"><summary>${tr("查看候选、预算与收益口径")}</summary><p>${tr("候选只含未联系、未排除且未过期的买方及意向。预算中位数只算整单下界。历史包括跟进和归档项目，不含排除项。实际净时薪按累计已结算净额除以总工时。")}</p></details>
  </section>`;
}
function updateSkillCount() {
  const n = $$("#profile [name=enabled]:checked").length;
  $("#skill-count").textContent = n
    ? tr("已选 ") + n + tr(" 个方向")
    : tr("勾选你能交付的成果，可多选");
}
function profile() {
  const p = ui.data.profile;
  main.innerHTML = `<div class="page capability-page">${p.configured ? intro(tr("我的能力地图"), tr("样件验证范围有限，接单前仍需核对当前素材。未保存试算的项目随设置重算。")) : ui.data.radar.welcome ? "" : `<h1>${tr("你愿意接哪类项目？")}</h1>`}
 ${welcome(ui.data)}${abilityTable()}<form id="profile" class="profile">
 <section class="paper"><div class="bar"><h2>${tr("交付方向")}</h2>${btn("sr-service", tr("添加方向"), "", "plus")}</div><div class="lib-quick">${btn("lib-home", tr("行业配置包"), "link", "layers")}${btn("lib-rules", tr("个人纠错规则"), "link", "edit")}</div><p class="meta" id="skill-count">${tr("已选 {0} 个方向", Object.keys(p.skills).length)}</p>
 ${Object.values(ui.data.services)
   .map((s) => {
     let skill = p.skills[s.id],
       h = ui.data.calibration[s.id],
       group = ui.data.items.filter((i) => i.analysis.service === s.id);
     return `<section class="skill" data-sid="${s.id}"><div class="skill-row"><label class="toggle"><input name="enabled" type="checkbox" ${skill ? "checked" : ""}><b>${esc(s.name)}</b><small class="right">${skillHint(s, group)}</small></label>${serviceTools(s, ui.data)}</div>
  <details class="skillinfo" ${skill ? "" : "hidden"} ><summary>${tr("{0} · 编辑能力", esc(tr(skill?.status) || tr("填写样件和限制")))}</summary><div class="fields">${field("tools", tr("可复用工具"), skill?.tools ?? s.tools, 'maxlength="200"')}${select("status", tr("样件状态"), list(["可尝试", "已实测"]), skill?.status)}</div>
 ${field("sample", tr("样件记录及限制"), skill?.sample, `maxlength="350" placeholder="${tr("已实测需注明输入、验证结果和限制")}"`)}
 <p class="meta">${esc(s.accept)}</p>
 ${h ? note(biasText(h.bias) + " · " + h.n + tr(" 单。") + (h.factor ? tr("制作工时 × ") + h.factor.toFixed(2) : tr("校准需至少 3 份。"))) : ""}
 </details></section>`;
   })
   .join("")}</section>
 <section class="paper policy"><h2>${tr("接单目标")}</h2>${num("target", tr("目标净时薪（元）"), p.target, true, 1, 100000)}
 <div class="fields">${num("fee", tr("扣费（%）"), p.fee, true, 0, 99.99)}${num("reserve", tr("预留（小时）"), p.reserve)}${num("acquisition", tr("获客（小时）"), p.acquisition)}${num("meeting", tr("沟通验收（小时）"), p.meeting)}</div>
 <label class="toggle"><input name="auto" type="checkbox" ${p.auto ? "checked" : ""}>${tr("按已结算项目校准制作工时")}</label>
 ${note(tr("同方向至少 3 个已关联成交版本才启用。制作工时按历史中位比例调整，最多为原基准的 0.7 至 2 倍。"))}
 ${submit(p.configured ? tr("保存能力设置") : tr("保存并开始"))}${welcome(ui.data, "trial")}
 </section></form></div>`;
}
function review() {
  const s = ui.data.stats,
    g = s.total;
  const table = (title, rows) => `<h2>${title}</h2>
 <table><thead><tr>${[title === tr("按渠道") ? tr("渠道") : tr("交付方向"), tr("录入"), tr("回复 / 联系"), tr("接受 / 已报价"), tr("未关联成交"), tr("结算"), tr("净收入"), tr("实际时薪"), ...(title === tr("按渠道") ? [tr("含额外找单")] : [])].map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead>
 <tbody>${rows
   .map(
     (r) =>
       `<tr>${[
         [title === tr("按渠道") ? tr("渠道") : tr("交付方向"), r.name],
         [tr("录入"), r.count],
         [tr("回复 / 联系"), r.replies + " / " + r.contacted],
         [tr("接受 / 已报价"), r.accepted + " / " + r.quoted],
         [tr("未关联成交"), r.direct],
         [tr("已结算"), r.settled],
         [tr("净收入"), money(r.net)],
         [tr("实际时薪"), money(r.hourly)],
         ...(title === tr("按渠道")
           ? [[tr("含额外找单"), money(r.allHourly)]]
           : []),
       ]
         .map(([k, v]) => `<td data-label="${k}">${esc(v)}</td>`)
         .join("")}</tr>`,
   )
   .join("")}</tbody></table>`;
  main.innerHTML = `<div class="page review-page"><div class="bar review-title">${intro(tr("收益复盘"), tr("每个项目只计最新结算，切换天数只影响近期收益。"))}<div class="row">${btn("client-compare", tr("收益偏差"), "link", "chart")}${btn("client-csv", tr("导出结算"), "link")}${btn("sr-advice", tr("收益解读"), "link", "spark", "review")}</div></div>
 ${trends(ui.data, api)}
 ${attribution(ui.data, api)}
 <section class="paper"><h2>${tr("累计经营结果")}</h2>${metrics([
   [tr("累计净收入"), money(g.net)],
   [tr("实际净时薪"), money(g.hourly)],
   [tr("含找单净时薪"), money(g.allHourly)],
 ])}
 ${earnings(g, ui.data.profile.target)}
 <p>${tr("已联系 {0} 个，回复率 {1}，已发报价接受率 {2}。", g.contacted, pct(g.replies, g.contacted), pct(g.accepted, g.quoted))}</p>
 ${note(tr("分母分别为有实际联系记录和已发过报价的项目。未关联报价的成交不计入接受数。净收入已扣费及直接成本。"))}
 ${
   g.count
     ? table(tr("按渠道"), s.channels) +
       `<details><summary>${tr("登记未分配到单个项目的找单工时")}</summary>${note(tr("填写该渠道历史累计值，更新会替换旧值，避免重复填写项目内已记的获客时间。"))}<form id="extra">${select(
         "source",
         tr("选择渠道"),
         list(
           s.channels.map((r) => r.name),
           false,
         ),
         s.channels[0].name,
       )}${num("hours", tr("累计工时"), s.channels[0].extra)}${submit(tr("保存累计工时"))}</form></details>` +
       table(tr("按交付物"), s.services)
     : note(tr("尚未录入商机。结算后即可对照预估与实际收益。"))
 }
 </section><section class="paper"><h2>${tr("估时偏差")}</h2>
 ${note(tr("累计校准仅统计已关联报价且没有增项的结算。总偏差按真实总工时 ÷ 成交版预估总工时 − 1 计算，校准系数单独比较制作部分。"))}
 ${
   Object.entries(ui.data.calibration)
     .map(
       ([sid, h]) =>
         `<div class="line"><b>${tr("{0}　{1} 单", esc(ui.data.services[sid]?.name || sid), h.n)}</b><span>${tr("预估 {0}　实际 {1}", hoursText(h.estimated), hoursText(h.actual))}　<b class="${h.bias > 0 ? "danger-text" : ""}">${biasText(h.bias)}</b></span>${tag(!h.factor ? tr("至少需要 3 单") : ui.data.profile.auto ? tr("制作工时 × ") + h.factor.toFixed(2) : tr("校准已关闭"), "tint")}</div>`,
     )
     .join("") || note(tr("还没有已关联结算，暂不调整工时。"))
 }
 <h3>${tr("未成交原因")}</h3>${
   Object.entries(s.losses)
     .map(([l, n]) => tag(l + " " + n))
     .join(" ") || tr("暂无记录")
 }
 </section><section class="paper"><h2>${tr("可复用的交付场景")}</h2>${note(tr("按主服务和细分场景分组，包含买方意向。预算中位数只使用有整单下界的记录。"))}
 ${s.products.map((g, i) => `<div class="line"><b>${esc(ui.data.services[g.service].name)} · ${esc(g.niche)}</b><span>${tr("{0} 个项目，已复核买方 {1} 个　下界中位数 {2}（{3} 项）", g.n, g.confirmed, money(g.median), g.prices)}</span>${btn("group", tr("回看项目"), "link", "", i)}</div>`).join("") || note(tr("同类买方或意向累计至少两项后显示。"))}</section></div>`;
}
function plugins() {
  const { data } = ui;
  const logs = data.pulls
    .map((r, i) => {
      const status =
        r.status === "未覆盖"
          ? tr("未覆盖")
          : (r.status === "部分" ? tr("部分覆盖 · ") : "") +
            tr("新增 ") +
            r.added +
            tr(" 条");
      const kind =
        r.origin === "simulated" || r.sample
          ? tr("合成样本")
          : r.dry
            ? tr("测试读取")
            : data.plugins.some(
                  (s) =>
                    s.key === r.sourceKey &&
                    s.revision === r.sourceRevision &&
                    ["public", "skipped"].includes(r.origin),
                )
              ? ""
              : tr("历史回执");
      return `<details><summary>${esc(r.source)} · ${shortDate(r.cutoff)}　${kind ? kind + " · " : ""}${esc(status)}</summary>${receipt(r)}${r.ids?.length ? btn("incoming", tr("查看该批 ") + r.ids.length + tr(" 项"), "link", "desk", i) : ""}</details>`;
    })
    .join("");
  main.innerHTML = `<div class="page channels-page">${intro(tr("渠道与收藏"), tr("仅在你主动操作时读取公开入口或导入资料，不会代发消息。"))}
 ${channelControls(data)}
 <section class="paper"><div class="bar"><h2>${tr("浏览器一键收藏")}</h2><small>${data.paired ? tr("已发配对码") : tr("尚未配对")}</small></div>
 <p>${tr("小红书等登录页面请先核对原帖。扩展保存选区、标题与去除参数的链接，无选区时只保存标题和链接。")}</p>
 <details><summary>${tr("如何安装扩展")}</summary><p>${tr("在 Chrome 扩展管理页开启开发者模式，加载本项目的")} <code>extension</code> ${tr("目录。生成配对码并在扩展选项中粘贴。")}</p></details>
 <div class="row">${btn("pair", data.paired ? tr("更换配对码") : tr("生成配对码"), "", "plug")}${data.paired ? btn("revoke", tr("撤销配对"), "link") : ""}</div></section>
 <section class="paper"><div class="bar"><h2>${tr("批量导入")}</h2>${btn("privacy-inspect", tr("检查历史隐私"), "link", "shield")}</div>
 <p>${tr("CSV 或 JSON 数组，最多 200 条。每项必填 text，选填 title、url、source、published（含时区）。")}</p>
 <form id="import"><label class="upload">${icon("plus")}<span>${tr("选择导入文件")}</span><small id="file-name">${tr("CSV 或 JSON · 最大 800 KB")}</small><input name="file" type="file" aria-label="${tr("选择导入文件")}" aria-describedby="file-name" accept=".json,.csv" required></label><button type="submit" disabled>${tr("导入本机")}</button></form></section></div></div>
 <section class="paper logs"><h2>${tr("拉取记录")}</h2>${logs || note(tr("还没有拉取记录。未覆盖的入口不会记作零命中。"))}</section></div>`;
}
export { updateSkillCount, header, review, profile, plugins };
