// Pairing stays in trusted extension storage. Never redisplay a saved code.
const find = (selector) => document.querySelector(selector);
const field = find("#code");
let en = false;
let selected = false;
const word = (zh, english) => (en ? english : zh);
let port,
  phase = "initial";

function render() {
  document.documentElement.lang = en ? "en" : "zh-CN";
  document.title = word(
    "配对本机 SoloRadar",
    "Pair SoloRadar on this computer",
  );
  find("#language").textContent = word("English", "中文");
  find("#language").lang = en ? "zh-CN" : "en";
  find("h1").textContent = word(
    "配对本机接单雷达",
    "Pair your local workspace",
  );
  find("main p").textContent = word(
    "在工作台的「渠道」页生成配对码。粘贴后，只需选择需求文字，再点击工具栏中的扩展图标。",
    "Generate a pairing code in Sources. Paste it here, then select a brief on a page and click SoloRadar in the toolbar.",
  );
  find("label").textContent = word("工作台配对码", "Workspace pairing code");
  field.placeholder = word("端口与本机配对码", "Port and code");
  find("form button").textContent = word("保存配对", "Save pairing");
  find("#clear").textContent = word("清除本机设置", "Clear pairing");
  find("small").textContent = word(
    "点击收藏后会先核对工作台身份，验证通过才会发送网页标题、路径和最多 4,000 字选区。请勿收藏带有隐私或授权凭证的页面。查询参数与片段会去掉。无选区时仅保留标题与链接。没有后台扫描。要让旧配对码失效，请在工作台撤销配对。",
    "The extension checks the workspace before sending a title, page path and up to 4,000 selected characters. Skip any page containing private data or credentials. Queries and fragments are removed. With no selection it saves only the title and link. No background scanning. To invalidate an old code, revoke it in the workspace.",
  );
  const paired = word("已配置本机端口 ", "Local port ") + port;
  find("#state").textContent = {
    initial: port
      ? paired +
        word(
          "。点击收藏时验证。端口变化后请重新配对。",
          ". The workspace is checked when you capture a page. Pair again if the port changes.",
        )
      : word("还没有配对。", "No pairing yet."),
    invalid: word(
      "格式不正确，请重新复制工作台生成的配对码。",
      "Check the format. Copy the entire code from the workspace.",
    ),
    cleared: word(
      "本浏览器配对信息已清除。",
      "Pairing cleared in this browser.",
    ),
    saved:
      paired +
      word(
        "。请回到需求网页点击扩展图标。",
        ". Go to the page and click the extension icon.",
      ),
    error: word(
      "浏览器设置未保存，请检查扩展权限。",
      "Unable to save. Check extension permissions.",
    ),
  }[phase];
  find("#state").classList.toggle(
    "warning",
    phase === "error" || phase === "invalid",
  );
}
function failed() {
  phase = "error";
  render();
}
async function init() {
  await chrome.storage.local.setAccessLevel({
    accessLevel: "TRUSTED_CONTEXTS",
  });
  const saved = await chrome.storage.local.get(["port", "language"]);
  if (!selected && saved.language) en = saved.language === "en";
  if (phase === "initial") port = saved.port;
  render();
}
find("#language").onclick = () => {
  selected = true;
  en = !en;
  render();
  chrome.storage.local.set({ language: en ? "en" : "zh" }).catch(failed);
};
find("form").onsubmit = async (e) => {
  e.preventDefault();
  const m = field.value.trim().match(/^(\d{1,5})\.([\w-]{43})$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 65535) {
    phase = "invalid";
    render();
    return;
  }
  try {
    await chrome.storage.local.set({ port: Number(m[1]), key: m[2] });
    port = Number(m[1]);
    field.value = "";
    phase = "saved";
    render();
  } catch {
    failed();
  }
};
find("#clear").onclick = async () => {
  try {
    await chrome.storage.local.remove(["port", "key"]);
    field.value = "";
    port = undefined;
    phase = "cleared";
    render();
  } catch {
    failed();
  }
};
render();
init().catch(failed);
