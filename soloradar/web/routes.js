import { tr, entry } from "./language.js";
// Opaque navigation, focus, position restoration and evidence expiry.
import {
  ui,
  drafts,
  modal,
  item,
  toast,
  $,
  mobileScreen,
  titles,
  main,
} from "./session.js";
import { api } from "./transport.js";
import { queueEstimate, invalidatePlan, bindDrafts } from "./draftForms.js";
import { field } from "./controls.js";
import { reviewField } from "./reply.js";
export function createRoutes({
  render,
  cards,
  jump,
  close,
  avoid,
  detail,
  showHeld,
}) {
  let nextTick = 0,
    tickTimer,
    checkingClock = false;
  function watchClock() {
    clearTimeout(tickTimer);
    const at = Date.parse(ui.data.asOf);
    const midnight = Date.parse(ui.data.today + "T00:00:00+08:00") + 86400000;
    nextTick = midnight;
    for (const x of ui.data.items) {
      for (const time of [
        x.published,
        x.verifiedAt || x.published || x.created,
      ]) {
        const expiry = Date.parse(time) + 86400000;
        if (expiry > at) nextTick = Math.min(nextTick, expiry);
      }
    }
    tickTimer = setTimeout(
      checkClock,
      Math.max(1000, nextTick - Date.now() + 300),
    );
  }
  async function checkClock() {
    if (
      !ui.data ||
      !nextTick ||
      checkingClock ||
      document.hidden ||
      Date.now() < nextTick
    )
      return;
    if (ui.busy || ui.pending || ui.inFlight) {
      clearTimeout(tickTimer);
      tickTimer = setTimeout(checkClock, 5000);
      return;
    }
    checkingClock = true;
    const old = ui.data;
    let unavailable = false;
    try {
      const fresh = await api("state");
      if (old !== ui.data || ui.inFlight || ui.pending || ui.busy) return;
      if (
        !drafts.dirty &&
        !modal.open &&
        !document.activeElement.closest?.("form,#search")
      ) {
        const sameProject = item()?.id;
        const y = window.scrollY;
        ui.data = fresh;
        render();
        window.scrollTo(0, y);
        if (sameProject !== ui.current)
          toast(tr("时效已更新，已显示当前范围内的商机。"));
        return;
      }
      // No rebasing: a different revision must still take the conflict path.
      ui.data.today = fresh.today;
      ui.data.asOf = fresh.asOf;
      const rows = new Map(fresh.items.map((x) => [x.id, x]));
      for (const x of ui.data.items) {
        const other = rows.get(x.id);
        if (
          other?.v === x.v &&
          ui.data.profile.v === fresh.profile.v &&
          (!other.brief || x.brief)
        )
          x.analysis = other.analysis;
      }
      const on = $("#stage [name=on]");
      if (on) on.max = ui.data.today;
      if ($("#cards")) cards(true);
      if ($("#plan") && !$("#plan fieldset").disabled)
        queueEstimate($("#plan"));
      toast(
        tr(
          "已更新北京时间和待办，保留本页输入。保存前请核对日期和需求有效期。",
        ),
      );
    } catch {
      unavailable = true;
      toast(tr("时效更新失败，保留当前输入。请核对本机服务。"), true);
    } finally {
      checkingClock = false;
      if (unavailable) {
        clearTimeout(tickTimer);
        tickTimer = setTimeout(checkClock, 60000);
      } else watchClock();
    }
  }
  document.addEventListener("visibilitychange", checkClock);
  window.addEventListener("focus", checkClock);
  window.addEventListener("pageshow", checkClock);
  const visits = new Map(),
    tabNames = ["overview", "facts", "trial", "track"];
  let visitKey;
  history.scrollRestoration = "manual";
  function address() {
    if (ui.page !== "desk") return "#" + ui.page;
    if (!ui.current || (!ui.mobile && mobileScreen())) return "#desk";
    return "#project/" + ui.current + (ui.tab ? "/" + tabNames[ui.tab] : "");
  }
  function rememberPosition() {
    const visit = visits.get(visitKey);
    if (!visit) return;
    visit.y = window.scrollY;
    visit.listY = $("#cards")?.scrollTop || 0;
  }
  function syncAddress(push = false) {
    const hash = address();
    if (!visitKey || push) visitKey = crypto.randomUUID();
    const state = { visit: visitKey };
    history[push ? "pushState" : "replaceState"](state, "", entry() + hash);
    visits.set(visitKey, {
      page: ui.page,
      current: ui.current,
      tab: ui.tab,
      lane: ui.lane,
      query: ui.query,
      sort: ui.sort,
      service: ui.service,
      source: ui.source,
      scope: ui.scope,
      mobile: ui.mobile,
      selectionScroll: ui.selectionScroll,
      hash,
    });
    if (visits.size > 250) visits.delete(visits.keys().next().value);
    rememberPosition();
    document.title = titles[ui.page] + " · SoloRadar";
  }
  function restoreAddress() {
    const stored = visits.get(history.state?.visit);
    if (stored && stored.hash === location.hash) {
      visitKey = history.state.visit;
      ({
        page: ui.page,
        current: ui.current,
        tab: ui.tab,
        lane: ui.lane,
        query: ui.query,
        sort: ui.sort,
        service: ui.service,
        source: ui.source,
        scope: ui.scope,
        mobile: ui.mobile,
        selectionScroll: ui.selectionScroll,
      } = stored);
      return stored;
    }
    const id = location.hash.match(
      /^#project\/([a-f0-9]{16})(?:\/(overview|facts|trial|track))?$/,
    );
    const key = location.hash.slice(1);
    if (id && ui.data.items.some((x) => x.id === id[1])) {
      jump(id[1]);
      ui.tab = Math.max(0, tabNames.indexOf(id[2]));
    } else {
      ui.page = Object.hasOwn(titles, key)
        ? key
        : ui.data.profile.configured
          ? "desk"
          : "map";
      if (id) toast(tr("本机没有这个项目，已返回清单。"));
      ui.mobile = false;
    }
  }
  function pop() {
    if (
      !ui.data ||
      (history.state?.visit === visitKey &&
        visits.get(visitKey)?.hash === location.hash)
    )
      return;
    if (ui.pending || ui.inFlight || (modal.open && !close()) || avoid()) {
      const hash = visits.get(visitKey)?.hash || address();
      history.pushState({ visit: visitKey }, "", entry() + hash);
      return;
    }
    ui.activeStage = "";
    visitKey = null;
    const old = restoreAddress();
    render();
    if ($("#cards")) $("#cards").scrollTop = old?.listY || 0;
    window.scrollTo(0, old?.y || 0);
    returnFocus();
  }
  window.addEventListener("popstate", pop);
  window.addEventListener("hashchange", pop);
  window.addEventListener("scroll", rememberPosition, { passive: true });
  document.addEventListener(
    "scroll",
    (e) => {
      if (e.target.id === "cards") rememberPosition();
    },
    true,
  );
  function focusOn(el) {
    if (el && el.getClientRects().length) el.focus({ preventScroll: true });
  }
  function reveal(el) {
    if (!el) return;
    for (let p = el.parentElement; p; p = p.parentElement)
      if (p.tagName === "DETAILS") p.open = true;
    focusOn(el);
    el.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "instant",
    });
  }
  function returnFocus() {
    const el =
      ui.page !== "desk"
        ? $("nav [aria-current=page]")
        : mobileScreen() && !ui.mobile
          ? $(".entry[aria-current=true]") || $("#search")
          : $("[role=tab][aria-selected=true]") || $("#search");
    focusOn(el || main);
  }
  function openTab(i, field = "", stage = "") {
    if (i !== ui.tab || stage) {
      ui.tab = i;
      ui.mobile = true;
      if (stage) ui.activeStage = stage;
      invalidatePlan();
      detail();
      // Re-enter at the start of the new task, even after a long form.
      if ($("#detail")?.getBoundingClientRect().top < 0) window.scrollTo(0, 0);
      bindDrafts();
      showHeld();
      $(".workspace")?.classList.add("selected");
      syncAddress(true);
    }
    if (i === 1 && field) reviewField(field);
    const target = field ? $(`#detail [name="${field}"]`) : $("#tab-" + i);
    if (field) reveal(target);
    else {
      focusOn(target);
      target?.scrollIntoView({ block: "nearest" });
      if (mobileScreen()) {
        const gap =
          $("#tab-panel").getBoundingClientRect().top -
          $(".tabbar").getBoundingClientRect().bottom;
        if (gap < -1) window.scrollBy({ top: gap, behavior: "instant" });
      }
    }
  }
  function goToIssue(i) {
    if (!i) return;
    if (i.view === "map") {
      const sid = item().analysis.service;
      ui.page = "map";
      render(true);
      const section = $(`[data-sid="${sid}"]`);
      if (section) reveal($(`[name="${i.field}"]`, section));
      return;
    }
    openTab(i.view === "plan" ? 2 : 1, i.field);
  }
  const small = matchMedia("(max-width:800px)");
  let lastDetailInput;
  document.addEventListener("focusin", (e) => {
    if (e.target.closest("#detail")) {
      ui.detailActive = true;
      lastDetailInput = e.target;
    } else if (!modal.open && !e.target.closest("#modal"))
      ui.detailActive = false;
  });
  small.addEventListener("change", () => {
    if (ui.page !== "desk" || !ui.data || !ui.current) return;
    const keep = ui.detailActive || drafts.dirty || ui.mobile;
    if (small.matches && keep) {
      ui.mobile = true;
      $(".workspace")?.classList.add("selected");
      if (lastDetailInput?.isConnected && ui.detailActive && !modal.open)
        reveal(lastDetailInput);
    }
    syncAddress();
  });
  return {
    syncAddress,
    returnFocus,
    focusOn,
    rememberPosition,
    openTab,
    reveal,
    goToIssue,
    watchClock,
    restoreAddress,
  };
}
