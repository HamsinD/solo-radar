// This handler runs only on an explicit toolbar click. No content scripts, no tab polling.
async function badge(tabId, text, title, color = "#3349bf") {
  await chrome.action.setBadgeBackgroundColor({ tabId, color });
  await chrome.action.setBadgeText({ tabId, text });
  await chrome.action.setTitle({ tabId, title });
}
// A port is not an identity. Send only a fresh challenge before releasing
// the selected text, page metadata or write credential to a loopback listener.
async function paired(port, key) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
  const response = await fetch("http://127.0.0.1:" + port + "/health", {
    headers: { "X-Solo-Capture": nonce },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(3000),
  });
  if (
    !response.ok ||
    !/^\d{1,3}$/.test(response.headers.get("Content-Length") || "") ||
    !response.headers.get("Content-Type")?.startsWith("application/json") ||
    response.headers.has("Content-Encoding")
  )
    return false;
  const { proof } = await response.json();
  if (typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)) return false;
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(key));
  const verifier = await crypto.subtle.importKey(
    "raw",
    digest,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    verifier,
    Uint8Array.from(proof.match(/../g), (b) => parseInt(b, 16)),
    encoder.encode("SoloRadar/capture/v1:" + port + ":" + nonce),
  );
}
async function capture(tab) {
  const id = tab.id;
  let en = false;
  const label = (zh, english) => (en ? english : zh);
  try {
    const { port, key, language } = await chrome.storage.local.get([
      "port",
      "key",
      "language",
    ]);
    if (language) en = language === "en";
    if (
      typeof key !== "string" ||
      !/^[\w-]{43}$/.test(key) ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      await chrome.runtime.openOptionsPage();
      return "unpaired";
    }
    if (!/^https?:\/\//.test(tab.url || "")) {
      await badge(
        id,
        "!",
        label(
          "只支持可访问的 HTTP(S) 需求网页",
          "Open an accessible HTTP(S) page first.",
        ),
        "#914708",
      );
      return "unsupported";
    }
    const page = new URL(tab.url);
    if (
      page.username ||
      page.password ||
      (page.hostname === "127.0.0.1" && Number(page.port) === port)
    )
      throw Error("private");
    if (!(await paired(port, key).catch(() => false))) {
      await badge(
        id,
        "!",
        label(
          "未验证到配对工作台，请核对端口、扩展版本和配对码",
          "Workspace not verified. Check the port, version and pairing code.",
        ),
        "#914708",
      );
      await chrome.runtime.openOptionsPage();
      return "denied";
    }
    page.search = "";
    page.hash = "";
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: () => {
        const el = document.activeElement;
        const editable =
          el?.isContentEditable ||
          ["TEXTAREA", "INPUT", "SELECT"].includes(el?.tagName);
        return {
          selection: editable
            ? ""
            : (window.getSelection()?.toString() || "").trim().slice(0, 4000),
          path: location.origin + location.pathname,
        };
      },
    });
    if (result.path !== page.origin + page.pathname) throw Error("tab changed");
    const title = (tab.title || page.hostname).slice(0, 160);
    const data = { url: page.href, title, text: result.selection || title };
    const home = "http://127.0.0.1:" + port;
    const response = await fetch(home + "/api/capture", {
      method: "POST",
      redirect: "error",
      referrerPolicy: "no-referrer",
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify(data),
    });
    if (response.status === 403) {
      await badge(
        id,
        "!",
        label("配对失效，请重新配对", "Pairing expired. Pair again."),
        "#914708",
      );
      await chrome.runtime.openOptionsPage();
      return "denied";
    }
    if (!response.ok) throw Error("rejected");
    const info = await response.json();
    if (!/^[0-9a-f]{16}$/.test(info.id)) throw Error("wrong service");
    await badge(
      id,
      info.created ? "✓" : "= ",
      info.created
        ? label("已保存到本机", "Saved locally")
        : label("已经收藏，打开原记录", "Already saved. Opening the original."),
    );
    await chrome.tabs.create({
      url: home + (en ? "/?lang=en" : "/?lang=zh") + "#project/" + info.id,
    });
    return info.created ? "saved" : "duplicate";
  } catch {
    await badge(
      id,
      "!",
      label(
        "未能完成收藏，请检查工作台、选区、页面授权和配对信息",
        "Could not save. Check the workspace, selection, page access and pairing.",
      ),
      "#914708",
    );
    return "error";
  }
}
chrome.action.onClicked.addListener(capture);

// The browser localizes its own extensions list. Our toolbar and settings
// use Chinese on a fresh profile and respect an explicit language choice.
function toolbar(language) {
  return chrome.action.setTitle({
    title:
      language === "en"
        ? "Save this page to SoloRadar"
        : "收藏当前网页到 SoloRadar",
  });
}
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.language) toolbar(changes.language.newValue);
});
chrome.storage.local.get("language").then(({ language }) => toolbar(language));
