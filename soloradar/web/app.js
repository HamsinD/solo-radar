// An open server keeps running the original Python code while files are upgraded.
// Show a safe recovery path before importing any code that could read or write projects.
const root = document.querySelector("#main");
const english =
  (new URLSearchParams(location.search).get("lang") ||
    document.documentElement.dataset.start) === "en";
if (english) {
  document.documentElement.lang = "en";
  document.title = "SoloRadar · Freelance workspace";
  document.querySelector(".skip").textContent = "Skip to workspace";
  root.querySelector("p").textContent = "Opening your local workspace…";
}
const serverVersion = document.querySelector("meta[name=version]")?.content;

// Only request layout viewport resizing from browsers with a virtual
// keyboard API. The visualViewport handler covers the remaining engines.
const viewport = document.querySelector('meta[name="viewport"]');
if (viewport && "virtualKeyboard" in navigator)
  viewport.content += ", interactive-widget=resizes-content";

function recovery(title, message) {
  const section = document.createElement("section");
  section.className = "startup-help";
  section.setAttribute("aria-labelledby", "startup-title");
  const heading = document.createElement("h1");
  heading.id = "startup-title";
  heading.textContent = title;
  const details = document.createElement("p");
  details.setAttribute("role", "alert");
  details.textContent = message;
  const retry = document.createElement("button");
  retry.className = "secondary";
  retry.textContent = english ? "Check this address again" : "重新检查当前地址";
  retry.addEventListener("click", () => location.reload());
  section.append(heading, details, retry);
  root.replaceChildren(section);
}

if (serverVersion !== "0.9.1") {
  recovery(
    english ? "Workspace updated" : "工作台文件已升级",
    english
      ? "This address still runs an older version. Keep drafts in other tabs. For a new demo, use the updated demo launcher. For a personal library, stop the old server, back up your data and use the new start launcher. Follow the address in the new terminal."
      : "这个地址仍在运行旧版规则。请先保留其他标签页内的草稿。若要继续合成演示，在新版目录打开 demo 启动文件即可。若要使用个人库，请先停止旧服务并备份数据，再用 start 启动。以新终端里显示的地址为准。",
  );
} else {
  import("./workspace.js").catch(() => {
    recovery(
      english ? "Could not open SoloRadar" : "工作台加载失败",
      english
        ? "Unpack the source and check the local service. Keep drafts in other tabs and retry at the address shown in the terminal."
        : "请确认已完整解压源码，且本机服务还在运行。请保留其他标签页的草稿，核对终端里的地址后重试。",
    );
  });
}
