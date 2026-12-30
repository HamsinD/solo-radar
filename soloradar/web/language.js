// Language is a view preference. Keep API enums and amounts intact.
// Never pass a client brief, a note or an input value to tr().
import tools from "./en-tools.js";
import leads from "./en-leads.js";
import review from "./en-review.js";
import settings from "./en-settings.js";
import pricing from "./en-pricing.js";
import reports from "./en-reports.js";
import common from "./en-common.js";

const words = Object.freeze({
  ...tools,
  ...leads,
  ...review,
  ...settings,
  ...pricing,
  ...reports,
  ...common,
});
export let english =
  (new URLSearchParams(location.search).get("lang") ||
    document.documentElement.dataset.start) === "en";
export function entry() {
  if (english) return "/?lang=en";
  return document.documentElement.dataset.start === "en" ? "/?lang=zh" : "/";
}

// Each slot is already escaped for its context. The callback preserves dollar signs and braces.
export function tr(key, ...slots) {
  if (typeof key !== "string") return key;
  let value = key;
  if (english) {
    const phrase = key.trim();
    if (Object.hasOwn(words, phrase))
      value =
        key.slice(0, key.length - key.trimStart().length) +
        words[phrase] +
        key.slice(key.trimEnd().length);
  }
  return slots.length
    ? value.replace(/\{(\d+)\}/g, (_, n) => String(slots[n]))
    : value;
}

// Module-level label tables keep their identity across a live language change.
const updateLabels = [];
export function labelsForLanguage(create) {
  const table = create();
  updateLabels.push(() => Object.assign(table, create()));
  return table;
}
function setPage() {
  document.documentElement.lang = english ? "en" : "zh-CN";
  document.title = english
    ? "SoloRadar · Freelance workspace"
    : "SoloRadar · 接单雷达";
  document.querySelector(".skip").textContent = english
    ? "Skip to workspace"
    : "跳至工作区";
}
setPage();

export function setEnglish(enabled) {
  english = enabled;
  setPage();
  for (const refresh of updateLabels) refresh();
}
export function languageControl() {
  const label = english ? "Switch to Chinese" : "切换到英文界面";
  return `<button type="button" class="language" aria-label="${label}" title="${label}" data-act="language"><span lang="${english ? "zh-CN" : "en"}">${english ? "中文" : "EN"}</span></button>`;
}
