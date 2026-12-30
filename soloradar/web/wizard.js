import { tr } from "./language.js";
// Offline samples, mapping, query replay and the final read-only channel check.
import { $, $$ } from "./session.js";
import { btn, esc, note, hoursText, money, icon } from "./controls.js";
import { channelConfirmation, previewResult, receipt } from "./discover.js";
const get = (f, n) => f.elements.namedItem(n);
const options = (t) => Object.fromEntries(t);
const snapshot = (f) => JSON.stringify(Array.from(new FormData(f)));
export function channelWizard({
  api,
  state,
  reveal,
  toast,
  dirty,
  report,
  valid,
  draft,
}) {
  function update(f) {
    if (!f) return;
    const d = state();
    if (f.id === "channel-edit" && get(f, "format")) {
      const json = get(f, "format").value === "json";
      $(".mapping", f).hidden = !json;
      $(".feed-path", f).hidden = json;
      resetCheck(f);
    }
    if (f.id === "service-edit" && get(f, "production")) {
      const q = d.profile,
        p = +get(f, "production").value,
        r = +get(f, "rework").value,
        c = +get(f, "cost").value;
      $("#service-total").textContent =
        tr("含沟通、获客及预留约 ") +
        hoursText(p + r + q.meeting + q.acquisition + q.reserve) +
        tr(" · 直接成本 ") +
        money(c);
    }
    if (f.id === "plan-edit")
      for (const b of $$(".preset-row button", f))
        b.setAttribute(
          "aria-pressed",
          String(b.dataset.val === get(f, "hours").value),
        );
  }

  function channelValue(f) {
    const raw = options(new FormData(f));
    if (!raw.format) return { key: f.dataset.key };
    return {
      value: {
        url: raw.url.trim(),
        name: raw.name.trim(),
        postHost: raw.postHost.trim(),
        kind: raw.format,
        fields: Object.fromEntries(
          Object.keys(state().radar.fields).map((k) => [
            k,
            raw["field_" + k].trim(),
          ]),
        ),
      },
    };
  }
  // A result only applies to the exact inputs that were checked.
  const reviewed = new WeakMap();
  function step(f, index) {
    $$(".channel-trail button", f).forEach((b, i) => {
      if (i === index) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
  }
  function resetCheck(f) {
    reviewed.delete(f);
    $("#channel-review", f).replaceChildren();
    const guideText = $("#channel-guidance", f);
    if (!guideText.dataset.start)
      guideText.dataset.start = guideText.textContent;
    guideText.textContent = guideText.dataset.start;
    guideText.hidden = false;
    $("[data-act=sr-check-config]", f).hidden = false;
    $("[type=submit]", f).disabled = true;
    step(f, 0);
  }
  function reviewChannel(f, mode) {
    const value = channelValue(f).value;
    if (!value) return;
    if (!value.url) {
      $("#channel-guidance", f).textContent = tr(
        "样本仅在本机预览。请补充公开入口地址后重新核对。",
      );
      return;
    }
    let url;
    try {
      url = new URL(value.url);
    } catch {
      throw Error(tr("请填写有效的 HTTPS 公开入口。"));
    }
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      throw Error(tr("仅支持无凭据的 HTTPS 地址。"));
    $("#channel-review", f).innerHTML = channelConfirmation(value, mode);
    reviewed.set(f, snapshot(f));
    $("#channel-guidance", f).hidden = true;
    $("[data-act=sr-check-config]", f).hidden = true;
    $("[type=submit]", f).disabled = false;
    step(f, 3);
  }
  function guide(f, index) {
    const json = get(f, "format").value === "json";
    if (index === 1 && json) $(".mapping", f).open = true;
    const result = $("#source-response", f);
    if (
      index === 2 &&
      !result.textContent &&
      (!get(f, "url").value || state().demo)
    )
      $(".sample-area", f).open = true;
    if (index === 3 && !$(".channel-confirm", f)) {
      if (!valid(f)) return;
      reviewChannel(f, tr("只核对配置，读取效果仍待测试"));
    }
    step(f, index);
    reveal(
      [
        $("[name=format]:checked", f),
        json ? get(f, "field_items") : $(".feed-path", f),
        result.textContent
          ? result
          : $(".sample-area", f).open
            ? get(f, "sample")
            : $("[data-act=sr-probe]", f),
        $(".channel-confirm", f),
      ][index],
    );
  }
  function planValue(f) {
    const data = options(new FormData(f));
    for (const k of ["hours", "minimum", "maximum"])
      data[k] = Number(data[k] || 0);
    data.priced = get(f, "priced").checked;
    return data;
  }
  async function previewFilter(f) {
    const result = $("#plan-feedback", f);
    const id = ++draft.seq;
    report(result, tr("正在本机试筛…"));
    try {
      const r = await api("plan-preview", planValue(f));
      if (id !== draft.seq || !result.isConnected) return;
      result.classList.remove("danger-text");
      result.innerHTML = previewResult(r);
      result.scrollIntoView({ block: "nearest" });
    } catch (e) {
      if (id === draft.seq) report(result, e.message, true);
    }
  }

  async function probe(f, offline) {
    const x = { ...channelValue(f), v: state().radar.v };
    const sampleOnly = offline && x.value && !x.value.url;
    if (!sampleOnly && !valid(f)) return;
    if (x.value) resetCheck(f);
    step(f, 2);
    if (offline) {
      const sample = get(f, "sample");
      if (!sample.value.trim()) {
        reveal(sample);
        toast(tr("请粘贴一页脱敏样本"), true);
        return;
      }
      x.sample = sample.value;
      if (sampleOnly) {
        // Temporary validation host only. Never copy a URL out of a sample into the form.
        x.value.url = "https://offline.example.test/preview";
        if (!x.value.postHost) {
          const match = x.sample.match(/https:\/\/([a-z0-9.-]+)(?=\/)/i);
          if (match) x.value.postHost = match[1];
        }
      }
    } else x.consent = true;
    const id = ++draft.seq,
      box = $("#source-response", f);
    draft.suggestion = null;
    box.classList.remove("danger-text");
    const config = $("[data-act=sr-check-config]", f);
    if (config) config.disabled = true;
    report(
      box,
      offline ? tr("正在校验样本…") : tr("正在读取一页，遇验证即停止…"),
    );
    const probes = $$("[data-act^=sr-probe]", f);
    probes.forEach((b) => (b.disabled = true));
    try {
      const r = await api("source-test", x);
      if (id !== draft.seq || !box.isConnected) return;
      const hints = r.suggestions;
      if (hints?.title) {
        step(f, 1);
        draft.suggestion = { fields: hints, offline };
        box.innerHTML =
          note(tr("找到可能的列表和首发字段。请核对后应用。"), "warning") +
          `<div class="map-preview">${Object.entries({
            items: tr("列表"),
            title: tr("标题"),
            url: tr("原帖"),
            published: tr("首发"),
          })
            .map(
              ([k, l]) =>
                `<p>${l} ${icon("arrowRight")} <code>${esc(hints[k] || tr("根数组"))}</code></p>`,
            )
            .join("")}</div>` +
          btn(
            "sr-hints",
            offline ? tr("应用映射并校验") : tr("应用映射"),
            "",
            "check",
          );
      } else {
        box.innerHTML = receipt({ ...r, dry: true });
        if (sampleOnly)
          box.insertAdjacentHTML(
            "beforeend",
            note(
              tr("临时原帖域名 ") +
                (x.value.postHost || "offline.example.test") +
                tr("。未连接入口，请补充真实公开地址后再保存。"),
            ),
          );
        if (x.value && r.status !== "未覆盖")
          reviewChannel(
            f,
            offline
              ? tr("仅校验样本，实际入口未测试")
              : tr("已测试当前入口，请核对覆盖范围"),
          );
      }
      box.scrollIntoView({ block: "nearest" });
    } catch (e) {
      if (id === draft.seq) report(box, e.message, true);
    } finally {
      probes.forEach((b) => (b.disabled = false));
      if (config) config.disabled = false;
    }
  }
  function demo(f) {
    if (
      dirty() &&
      !confirm(tr("使用合成样本会替换当前渠道表单中的输入，是否继续？"))
    )
      return;
    f.reset();
    get(f, "format").value = "json";
    get(f, "url").value = "https://feeds.example.test/open";
    get(f, "name").value = tr("示例委托");
    get(f, "postHost").value = "work.example.test";
    get(f, "sample").value = JSON.stringify(
      {
        data: {
          jobs: [
            {
              headline: tr("有偿找人整理订单，整单预算 1800 元"),
              body: tr("每周合并门店流水"),
              link: "https://work.example.test/jobs/8",
              published_at: new Date(Date.now() - 7200000).toISOString(),
            },
          ],
        },
      },
      null,
      2,
    );
    $(".sample-area", f).open = true;
    update(f);
    draft.initial = snapshot(f);
    void probe(f, true);
  }

  return {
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
  };
}
