// Self-contained, synthetic example. No storage, telemetry or online services.
(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  // Under file: some engines navigate to a binary ZIP instead of downloading it.
  // Keep the verified local filenames visible there. Hosted sites always use links.
  if (location.protocol === "file:" && navigator.vendor !== "Google Inc.") {
    for (const link of all(".downloads a[download]")) {
      const row = document.createElement("div");
      const label = document.createElement("span");
      const file = document.createElement("code");
      const source = link.getAttribute("href").endsWith("-source.zip");
      label.textContent = source ? "源码" : "浏览器扩展";
      label.dataset.en = source ? "Source" : "Chrome extension";
      file.textContent = link.getAttribute("href").split("/").pop();
      row.append(label, file);
      link.replaceWith(row);
    }
  }
  const zh = new Map(
    all("[data-en]").map((el) => [el, el.dataset.zh ?? el.textContent]),
  );
  const description = document.querySelector("meta[name=description]");
  const originalDescription = description.dataset.zh ?? description.content;
  let english = false;
  const tr = (cn, en) => (english ? en : cn);
  const text = (selector, value) => {
    $(selector).textContent = value;
  };
  // Only choose a convenient launcher. Device language never selects the UI.
  const platform =
    navigator.userAgentData?.platform || navigator.platform || "";
  let os = /^Win/i.test(platform)
      ? "Windows"
      : /^Linux/i.test(platform)
        ? "Linux"
        : "macOS",
    step = "decision";
  function choose(key, choice) {
    for (const el of all("[data-" + key + "]")) {
      el.setAttribute("aria-pressed", String(el.dataset[key] === choice));
    }
  }

  // Display a linear 0–500 scale with
  // a 200 marker, leaving room for the one-hour result at the right edge.
  function position(p, r) {
    return [216 - Math.cos(Math.PI * p) * r, 196 - Math.sin(Math.PI * p) * r];
  }
  function drawScale() {
    for (let i = 0; i <= 50; i++) {
      const line = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line",
      );
      const [x1, y1] = position(i / 50, 176);
      const [x2, y2] = position(i / 50, i % 5 ? 170 : 162);
      Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) =>
        line.setAttribute(k, v),
      );
      $("#ticks").append(line);
    }
    const target = $(".goal");
    target.setAttribute(
      "d",
      "M" + position(0.4, 205).join(" ") + " L" + position(0.4, 158).join(" "),
    );
  }
  const currency = (amount) =>
    "¥" +
    amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  function duration(minutes) {
    const h = Math.floor(minutes / 60),
      m = minutes % 60;
    return [h ? h + tr(" 小时", "h") : "", m ? m + tr(" 分", "m") : ""]
      .filter(Boolean)
      .join(" ");
  }
  // Only this public, fixed set of synthetic examples can cross pages.
  // Never include a form value, a custom price or project text in a URL.
  const samples =
    "a b c d e f once h i j k l template n o p q r s t u v w".split(" ");
  const calculator = () =>
    tr(
      "pocket.html",
      $(".downloads") ? "pocket-en.html" : "pocket.html?lang=en",
    );
  const hours = $("#hours");
  function estimate() {
    const work = Number(hours.value);
    // Use minutes for the 30 + 30 + 45 + 60 minute overhead.
    const total = work * 60 + 165;
    const net = (2000 * 90) / 100 - 20;
    const cents = Math.round((net * 6000) / total);
    const remaining = (net * 60) / 200 - total;
    const low = remaining < 0;
    const minPrice = Math.ceil(((200 * total + 20 * 60) * 10) / (60 * 9));
    const p = cents / 50000;
    const [cx, cy] = position(p, 190);
    $("#dot").setAttribute("cx", cx);
    $("#dot").setAttribute("cy", cy);
    $("#arc").setAttribute("stroke-dasharray", p * 100 + " 100");
    $("#try").toggleAttribute("data-risk", low);
    hours.style.setProperty("--progress", (100 * (work - 1)) / 11 + "%");
    const difference = currency(Math.abs(cents - 20000) / 100);
    text(
      "#gap",
      english
        ? difference + (low ? " below target" : " above target")
        : (low ? "低于目标 " : "高于目标 ") + difference,
    );
    text("#net", currency(cents / 100));
    text("#duration", duration(work * 60));
    hours.setAttribute("aria-valuetext", $("#duration").textContent);
    text(
      "#balance",
      tr(
        (low ? "缺 " : "余 ") + duration(Math.abs(remaining)),
        duration(Math.abs(remaining)) + (low ? " short" : " left"),
      ),
    );
    text("#floor", "¥" + minPrice.toLocaleString("en-US"));
    choose("hours", String(work));
    $("#continue").setAttribute(
      "href",
      calculator() + "#" + samples[2 * (work - 1)],
    );
    $("#sign").setAttribute("d", low ? "M12 7v6m0 3v.5" : "M7.5 12l3 3 6-6");
    const increase = "¥" + (minPrice - 2000).toLocaleString("en-US");
    text(
      "#decision",
      low
        ? tr(
            "至少加价 " + increase + "，或缩小范围",
            "Ask for at least " + increase + " more.",
          )
        : tr("时薪达标，先确认交付范围", "On target. Check the scope first."),
    );
    text(
      "#next",
      low
        ? tr(
            "若维持原价，需协商减少 " + duration(-remaining) + "的工作量。",
            "Or agree to cut " + duration(-remaining) + " of work at ¥2,000.",
          )
        : tr(
            "“您只需要这次的对账结果，还是希望下周也能用这份模板？”",
            "“Do you need a single report or a template you can reuse next week?”",
          ),
    );
    text(
      "#math",
      "¥1,780 ÷ " +
        duration(total) +
        " ≈ " +
        currency(cents / 100) +
        tr("/小时，已含预留。", "/h including the buffer."),
    );
  }
  function announce() {
    text(
      "#status",
      [
        $("#duration").textContent,
        tr("预留后净时薪 ", "Net hourly with buffer ") + $("#net").textContent,
        $("#gap").textContent,
        tr("报价底线 ", "Price floor ") + $("#floor").textContent,
        $("#balance").textContent,
        $("#decision").textContent,
      ].join(" · "),
    );
  }
  hours.addEventListener("input", estimate);
  hours.addEventListener("change", announce);
  for (const button of all("[data-hours]")) {
    button.addEventListener("click", () => {
      hours.value = button.dataset.hours;
      estimate();
      announce();
    });
  }
  function revealGuide() {
    if (location.hash === "#personal-guide") $("#personal-guide").open = true;
  }
  $("#keep").addEventListener("click", () => {
    $("#personal-guide").open = true;
    $("#personal-guide summary").focus({ preventScroll: true });
  });
  window.addEventListener("hashchange", revealGuide);
  revealGuide();
  function screen() {
    choose("step", step);
    const title = $('.rail button[aria-pressed="true"] b').textContent;
    const current = $("#screen");
    current.alt = title;
    current.setAttribute("src", "intro/" + step + tr(".png", "-en.png"));
    $("#zoom").setAttribute(
      "aria-label",
      tr("放大实屏", "Enlarge") + " · " + title,
    );
  }
  all("[data-step]").forEach((button) =>
    button.addEventListener("click", () => {
      step = button.dataset.step;
      screen();
    }),
  );
  const dialog = $("#viewer"),
    video = $("video"),
    image = $("#large");
  let opener;
  function openViewer(movie) {
    opener = movie ? $("#play") : $("#zoom");
    $("#pan").hidden = movie;
    $("#unsupported").hidden = !(movie && video.error);
    video.hidden = !movie;
    if (!movie) {
      image.alt = $("#screen").alt;
      image.src = $("#screen").src;
    }
    text(
      "#viewer-label",
      movie
        ? tr("60 秒操作演示 · 静音", "60s tour · Silent, in English")
        : image.alt,
    );
    dialog.showModal();
    $("#pan").scrollTo(0, 0);
    if (movie)
      video.play().catch(() => {
        /* Native controls and the text tour remain available. */
      });
  }
  $("#pan").addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing)
      return;
    const delta = {
      ArrowRight: [80, 0],
      ArrowLeft: [-80, 0],
      ArrowDown: [0, 80],
      ArrowUp: [0, -80],
    };
    if (!Object.hasOwn(delta, e.key)) return;
    e.preventDefault();
    e.currentTarget.scrollBy(...delta[e.key]);
  });
  video.addEventListener("error", () => {
    if (!video.hidden) $("#unsupported").hidden = false;
  });
  $("#zoom").addEventListener("click", () => openViewer(false));
  $("#play").addEventListener("click", () => openViewer(true));
  $("#close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    video.pause();
    opener?.focus({ preventScroll: true });
  });
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      dialog.close();
  });

  function instructions() {
    choose("os", os);
    const suffix = { macOS: ".command", Windows: ".cmd", Linux: ".sh" }[os];
    const action =
      os === "Linux" ? tr("运行 sh ", "Run sh ") : tr("双击 ", "Double-click ");
    text(
      "#launcher",
      action +
        tr("demo", "demo-en") +
        suffix +
        tr("，或在项目根目录运行", " or run this from the project folder"),
    );
    text(
      "#cmd",
      (os === "Windows" ? "py -3" : "python3") +
        tr(" -m soloradar demo --open", " -m soloradar demo --lang en --open"),
    );
    text("#copied", "");
    text(
      "#personal",
      action +
        tr("start", "start-en") +
        suffix +
        tr(
          "，确认终端标注「本地个人库」。默认保存在 .local/solo.sqlite3，未加密。升级前先停止服务并备份整个 .local 目录。",
          ". Check for “Local workspace” in the terminal. The default .local/solo.sqlite3 file is unencrypted. Stop the service and back up the entire .local directory before upgrading.",
        ),
    );
  }
  all("[data-os]").forEach((b) =>
    b.addEventListener("click", () => {
      os = b.dataset.os;
      instructions();
    }),
  );
  $("#copy").addEventListener("click", async () => {
    const cmd = $("#cmd").textContent;
    try {
      await navigator.clipboard.writeText(cmd);
      if (cmd === $("#cmd").textContent)
        text("#copied", tr("已复制演示命令", "Demo command copied"));
    } catch {
      if (cmd !== $("#cmd").textContent) return;
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents($("#cmd"));
      selection.removeAllRanges();
      selection.addRange(range);
      text(
        "#copied",
        tr("命令已选中，请手动复制", "Command selected. Copy it manually."),
      );
    }
  });
  function applyLanguage(next) {
    english = next;
    document.documentElement.lang = tr("zh-CN", "en");
    description.content = tr(
      originalDescription,
      description.dataset.description,
    );
    $("#lang").lang = tr("en", "zh-CN");
    text("#lang", tr("English", "中文"));
    for (const [el, original] of zh)
      el.textContent = tr(original, el.dataset.en);
    $(".rail").setAttribute("aria-label", tr("操作步骤", "Workflow"));
    $(".oses").setAttribute("aria-label", tr("选择系统", "Operating system"));
    video.setAttribute(
      "aria-label",
      tr("60 秒静音操作演示", "Silent product tour in English"),
    );
    const movie = tr("intro/tour.mp4", "intro/tour-en.mp4");
    if (video.getAttribute("src") !== movie) {
      video.pause();
      video.setAttribute("src", movie);
      video.load();
    }
    for (const link of all("#pocket-link, [data-pocket]")) {
      link.setAttribute("href", calculator() + link.hash);
    }
    $("#phone-link").setAttribute(
      "href",
      tr("intro/phone.png", "intro/phone-en.png"),
    );
    text("#status", "");
    estimate();
    screen();
    instructions();
  }
  $("#lang").addEventListener("click", () => {
    applyLanguage(!english);
    try {
      history.replaceState(
        null,
        "",
        (document.documentElement.hasAttribute("data-hosted")
          ? tr("index.html", "en.html")
          : english
            ? "?lang=en"
            : "?lang=zh") + location.hash,
      );
    } catch {}
  });
  drawScale();
  window.addEventListener("pageshow", estimate);
  applyLanguage(
    (new URLSearchParams(location.search).get("lang") ||
      document.documentElement.dataset.start) === "en",
  );
  document.documentElement.classList.add("interactive");
})();
