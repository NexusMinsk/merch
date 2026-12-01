import { addDays, adoptStores, applyProposedRoute, applyRemovedStores, assessStore, beersOf, planDay, primaryReason, reorderPersonRoute, STORES, storeById, todayISO } from "./model.js";
import { irisTurn } from "./agent.js";
import { shotFlags, shotUrl, saveShot } from "./shots.js";
import { apiFetch, ensureLive, lastServerState, liveStatus, pullShared, pushShared } from "./sync.js";
import { coordsFromLink, startDayIn } from "./iris-actions.js";
import { chatThread, emptyDb, loadDb, normalize, overrideFor, saveDb } from "./db.js";
import { mountRouteMap, render } from "./ui.js";
import {
  allGuides,
  clearAllGuides,
  clearPhoto,
  exportGuidesPayload,
  replaceGuides,
  savePhoto,
} from "./guides.js";

let db = loadDb();
const state = {
  view: "gate",
  storeId: null,
  date: null,
  chain: "all",
  query: "",
  draft: null,
  formError: "",
  pickerDate: null,
  deliveryOpen: false,
  confirm: null,
  confirmId: null,
  confirmDate: null,
  pen: "path",
  returnView: null,
  chatOpen: false,
  chatBusy: false,
  chatDraft: "",
  journalId: null,
  routePoint: null,
  routePerson: null,
  loginKind: "svetlana",
  loginError: "",
  month: "",
  roster: null,
  rosterLoaded: false,
  passwords: null,
};

let guideGen = 0;
const liveUrls = new Set();

let lastView = "";

const LEAD_VIEWS = new Set(["sveta", "routes", "desk", "deliveries", "settings", "history", "day", "iris", "guide"]);
const MERCH_VIEWS = new Set(["today", "tomorrow", "visit", "stores", "store", "history", "day", "settings", "iris", "guide"]);

function pagesLocal() {
  return Boolean(db.settings?.pagesLocal) || isGitHubPages();
}

function allowedView(view) {
  if (db.settings?.door === "svetlana") return LEAD_VIEWS.has(view);
  if (db.settings?.door === "merch") return MERCH_VIEWS.has(view) || (pagesLocal() && view === "deliveries");
  return ["gate", "login", "setup"].includes(view);
}

function clampRole() {
  if (!db.settings?.signedIn) {
    if (!["gate", "login", "setup"].includes(state.view)) state.view = "gate";
    return;
  }
  if (!allowedView(state.view)) state.view = db.settings.door === "svetlana" ? "sveta" : "today";
}

function parkOwnerMenu(menu) {
  menu.hidden = true;
  menu.classList.remove("is-open");
  menu.dataset.up = "";
  menu.style.position = "";
  menu.style.left = "";
  menu.style.top = "";
  menu.style.width = "";
  const pick = document.querySelector(`.owner-pick[data-store="${CSS.escape(menu.dataset.store || "")}"]`);
  if (pick) pick.appendChild(menu);
  else menu.remove();
  pick?.querySelector(".owner-face")?.setAttribute("aria-expanded", "false");
}

let ownerMenuGen = 0;

function closeOwnerMenus(animated = true) {
  document.querySelectorAll(".owner-menu").forEach((menu) => {
    if (menu.hidden) {
      menu.classList.remove("is-open");
      return;
    }
    const gen = String(++ownerMenuGen);
    menu.dataset.menuGen = gen;
    if (!animated) {
      parkOwnerMenu(menu);
      return;
    }
    menu.classList.remove("is-open");
    const done = () => {
      if (menu.dataset.menuGen !== gen || menu.classList.contains("is-open")) return;
      parkOwnerMenu(menu);
    };
    menu.addEventListener("transitionend", done, { once: true });
    window.setTimeout(done, 240);
  });
}

function openOwnerMenu(button) {
  const pick = button.closest(".owner-pick");
  const menu = pick?.querySelector(".owner-menu") || document.querySelector(`.owner-menu[data-store="${CSS.escape(pick?.dataset.store || "")}"]`);
  if (!pick || !menu) return;
  const wasOpen = button.getAttribute("aria-expanded") === "true" && !menu.hidden;
  closeOwnerMenus(false);
  if (wasOpen) return;
  menu.dataset.menuGen = String(++ownerMenuGen);
  document.body.appendChild(menu);
  menu.hidden = false;
  menu.classList.remove("is-open");
  const rect = button.getBoundingClientRect();
  menu.style.position = "fixed";
  menu.style.left = `${Math.round(rect.left)}px`;
  menu.style.width = `${Math.round(rect.width)}px`;
  menu.style.top = `${Math.round(rect.bottom + 6)}px`;
  const height = menu.offsetHeight;
  const upward = rect.bottom + 6 + height > window.innerHeight - 8;
  menu.dataset.up = upward ? "1" : "";
  if (upward) menu.style.top = `${Math.round(rect.top - height - 6)}px`;
  button.setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => menu.classList.add("is-open"));
}

function toggleFold(button, foldName) {
  const fold = button.closest(foldName);
  if (!fold) return;
  const token = String(Number(fold.dataset.foldToken || 0) + 1);
  fold.dataset.foldToken = token;
  const opening = !fold.classList.contains("is-open");
  if (opening) {
    fold.classList.add("is-open");
    button.setAttribute("aria-expanded", "true");
    window.setTimeout(() => {
      if (fold.dataset.foldToken !== token || !fold.classList.contains("is-open")) return;
      fold.classList.add("is-shown");
      mountRouteMap();
    }, 380);
    return;
  }
  fold.classList.remove("is-shown");
  button.setAttribute("aria-expanded", "false");
  requestAnimationFrame(() => {
    if (fold.dataset.foldToken === token) fold.classList.remove("is-open");
  });
}

function draw() {
  closeOwnerMenus(false);
  clampRole();
  if ((state.view === "gate" || state.view === "login") && !state.rosterLoaded) loadRoster();
  render(state, db);
  const log = document.querySelector(".gpt-log");
  if (log) log.scrollTop = log.scrollHeight;
  mountGuides().catch(() => {});
  mountShots().catch(() => {});
  document.body.dataset.busy = state.chatBusy ? "1" : "";
  const stage = document.getElementById("main");
  if (state.view !== lastView) {
    window.scrollTo(0, 0);
    if (state.view !== "iris" && stage) {
      stage.classList.remove("enter");
      void stage.offsetWidth;
      stage.classList.add("enter");
    }
    if (state.view === "iris") {
      document.body.dataset.iris = "enter";
      playIrisIntro();
      window.setTimeout(() => {
        if (state.view === "iris") document.body.dataset.iris = "ready";
      }, 1500);
    } else {
      document.body.dataset.iris = "";
      document.body.dataset.irisPhase = "";
      const label = document.getElementById("halo-name");
      if (label) label.style.opacity = "";
    }
    lastView = state.view;
  }
  if (state.chatFocus && state.view === "iris") {
    state.chatFocus = false;
    const input = document.querySelector("[data-chat-input]");
    if (input) {
      input.focus({ preventScroll: true });
      const pos = input.value.length;
      input.setSelectionRange(pos, pos);
    }
  }
}

let haloEffect = null;
let orbEffect = null;
let haloIntro = [];

const ORB_PX = 960;
const RING_RATIO = 0.3;

function playIrisIntro() {
  haloIntro.forEach((id) => window.clearTimeout(id));
  mountOrb();
  placeOrb("center", false);
  document.body.dataset.irisPhase = "show";
  haloIntro = [
    window.setTimeout(() => {
      if (state.view !== "iris") return;
      document.body.dataset.irisPhase = "out";
      const label = document.getElementById("halo-name");
      if (label) {
        label.style.transition = "opacity 0.6s ease";
        label.style.opacity = "0";
      }
    }, 1500),
    window.setTimeout(() => {
      if (state.view !== "iris") return;
      document.body.dataset.irisPhase = "";
      placeOrb("dock", true);
    }, 2200),
  ];
}

function placeOrb(mode, animate) {
  const el = document.getElementById("orb");
  if (!el) return;
  const label = document.getElementById("halo-name");
  let cx = window.innerWidth / 2;
  let cy = window.innerHeight * 0.46;
  let diameter = Math.min(400, Math.round(window.innerHeight * 0.48));
  if (mode === "dock") {
    const box = document.querySelector(".gpt-compose");
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const field = rect.height;
    diameter = Math.round(field * 1.16);
    cx = rect.left - 14 - diameter / 2;
    cy = rect.top + field / 2;
  }
  const scale = diameter / (ORB_PX * RING_RATIO);
  el.style.transition = animate ? "transform 1.15s cubic-bezier(.4, .02, .2, 1)" : "none";
  el.style.transform = `translate(${cx - ORB_PX / 2}px, ${cy - ORB_PX / 2}px) scale(${scale})`;
  if (label && mode === "center") {
    label.style.transition = "none";
    label.style.left = `${cx}px`;
    label.style.top = `${cy}px`;
    label.style.opacity = "1";
  }
}

function mountOrb() {
  const el = document.getElementById("orb");
  if (!el || !window.VANTA?.HALO || orbEffect) return;
  placeOrb("center", false);
  orbEffect = window.VANTA.HALO({
    el,
    mouseControls: false,
    touchControls: false,
    gyroControls: false,
    minHeight: 200,
    minWidth: 200,
    size: 0.32,
    amplitudeFactor: 0,
    xOffset: 0,
    yOffset: 0,
    backgroundColor: 0x000000,
  });
}

function mountBootHalo() {
  const el = document.getElementById("boot-halo");
  if (!el || !window.VANTA?.HALO || haloEffect) return;
  haloEffect = window.VANTA.HALO({
    el,
    mouseControls: false,
    touchControls: false,
    gyroControls: false,
    minHeight: 200,
    minWidth: 200,
    size: 1.1,
    backgroundColor: 0x000000,
  });
}

function startBoot() {
  const boot = document.getElementById("boot");
  if (!boot) return;
  document.body.dataset.boot = "1";
  mountBootHalo();
  window.setTimeout(() => { boot.dataset.step = "brand"; }, 700);
  window.setTimeout(() => { boot.dataset.step = "iris"; }, 1600);
  window.setTimeout(() => {
    boot.dataset.step = "done";
    document.body.dataset.boot = "";
    window.setTimeout(() => {
      boot.hidden = true;
      if (haloEffect) {
        haloEffect.destroy();
        haloEffect = null;
      }
    }, 700);
  }, 2600);
}
window.addEventListener("resize", () => {
  closeOwnerMenus();
  if (state.view === "iris" && !document.body.dataset.irisPhase) placeOrb("dock");
});
window.addEventListener("scroll", () => closeOwnerMenus(), true);

async function mountShots() {
  const slots = [...document.querySelectorAll("[data-shot]")];
  await Promise.all(slots.map(async (slot) => {
    const [date, storeId, kind] = slot.dataset.shot.split("|");
    const url = await shotUrl(date, storeId, kind);
    const label = slot.textContent;
    if (!url) return;
    slot.innerHTML = `<img alt="${label}" src="${url}"><span>${label}</span>`;
  }));
}

function shareSoon() {
  pushShared(db).then(() => persist()).catch(() => {
    shareSoon.failed = true;
  });
}

function isGitHubPages() {
  return typeof location !== "undefined" && /\.github\.io$/i.test(location.hostname);
}

/** На Pages нет сервера и паролей: сразу Евгений, без экрана Светлана/мерч. */
function openPagesMerch() {
  rememberPeople([
    { id: "svetlana", name: "Светлана", role: "lead" },
    { id: "m-jay7cvc2", name: "Евгений", role: "merch" },
    { id: "m-art02", name: "Артем", role: "merch" },
  ]);
  db.settings.token = "";
  db.settings.door = "merch";
  db.settings.signedIn = true;
  db.settings.personId = "m-jay7cvc2";
  db.settings.pagesLocal = true;
  adoptStores(db.stores);
  applyRemovedStores(db.removedStoreIds);
  if (!db.owners || typeof db.owners !== "object") db.owners = {};
  let owned = 0;
  for (const store of STORES) {
    if (db.owners[store.id]) continue;
    db.owners[store.id] = "m-jay7cvc2";
    owned += 1;
  }
  if (owned) db.ownersUpdatedAt = new Date().toISOString();
  state.loginError = "";
  state.view = "today";
  persist();
}

function pagesAddStore() {
  if (!pagesLocal()) return;
  const chain = (document.getElementById("pages-store-chain")?.value || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const address = (document.getElementById("pages-store-address")?.value || "").trim().replace(/\s+/g, " ").replace(/^(ул\.?|улица)\s+/i, "").slice(0, 80);
  const place = (document.getElementById("pages-store-place")?.value || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const mapLink = (document.getElementById("pages-store-map")?.value || "").trim();
  const latRaw = (document.getElementById("pages-store-lat")?.value || "").trim();
  const lonRaw = (document.getElementById("pages-store-lon")?.value || "").trim();
  if (!chain || !address) {
    toast("Нужны сеть и адрес");
    return;
  }
  if (!/\d/.test(address)) {
    toast("В адресе нужен номер дома");
    return;
  }
  const same = STORES.find((store) => store.chain.toLowerCase() === chain.toLowerCase()
    && store.address.toLowerCase() === address.toLowerCase()
    && (store.place || "").toLowerCase() === place.toLowerCase());
  if (same) {
    toast("Такая точка уже есть");
    return;
  }
  let coords = coordsFromLink(mapLink);
  if (!coords && latRaw && lonRaw) {
    const lat = Number(latRaw.replace(",", "."));
    const lon = Number(lonRaw.replace(",", "."));
    if (Number.isFinite(lat) && Number.isFinite(lon)) coords = { lat, lon };
  }
  if (!coords) {
    toast("Нужна ссылка на Яндекс/Google Карты или координаты");
    return;
  }
  let id = `s-${Date.now().toString(36)}`;
  while (STORES.some((store) => store.id === id) || (db.removedStoreIds || []).includes(id)) id = `${id}x`;
  const store = {
    id,
    chain,
    address,
    place,
    maps: place ? `${chain}, ${place}, ${address}` : `${chain}, ${address}, Минск`,
    lat: Math.round(coords.lat * 1e6) / 1e6,
    lon: Math.round(coords.lon * 1e6) / 1e6,
    addedAt: new Date().toISOString(),
    addedBy: db.settings.personId || "",
  };
  db.stores = (Array.isArray(db.stores) ? db.stores : []).concat([store]);
  db.removedStoreIds = (db.removedStoreIds || []).filter((item) => item !== id);
  adoptStores([store]);
  db.owners[store.id] = "m-jay7cvc2";
  db.ownersUpdatedAt = new Date().toISOString();
  persist();
  toast(`Добавлено: ${chain}, ${address}`);
  draw();
}

function pagesRemoveStore(id) {
  if (!pagesLocal() || !id) return;
  const store = storeById(id);
  if (!store) {
    toast("Точка не найдена");
    return;
  }
  if (!Array.isArray(db.removedStoreIds)) db.removedStoreIds = [];
  if (!db.removedStoreIds.includes(id)) db.removedStoreIds.push(id);
  db.stores = (db.stores || []).filter((row) => row?.id !== id);
  delete db.owners[id];
  for (const date of Object.keys(db.deliveries || {})) {
    db.deliveries[date] = (db.deliveries[date] || []).filter((item) => item !== id);
  }
  for (const date of Object.keys(db.deliveryQty || {})) {
    if (db.deliveryQty[date]) delete db.deliveryQty[date][id];
  }
  if (db.rates) delete db.rates[id];
  applyRemovedStores(db.removedStoreIds);
  if (state.storeId === id) {
    state.storeId = null;
    state.view = "stores";
  }
  persist();
  toast(`Удалено: ${store.chain}, ${store.address}`);
  draw();
}

function signOut(message) {
  if (isGitHubPages()) {
    openPagesMerch();
    state.confirm = null;
    state.chatOpen = false;
    state.chatBusy = false;
    draw();
    return;
  }
  const token = db.settings.token;
  db.settings.door = "";
  db.settings.signedIn = false;
  db.settings.personId = null;
  db.settings.token = "";
  state.view = "gate";
  state.confirm = null;
  state.chatOpen = false;
  state.chatBusy = false;
  state.loginError = message || "";
  persist();
  if (token) {
    fetch(authUrl("/api/logout"), { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
}

window.addEventListener("merch:unauthorized", () => {
  if (!db.settings.signedIn) return;
  signOut("Вход истёк или пароли сбросили. Войдите снова.");
  draw();
});

function claimDay(day) {
  const personId = db.settings?.personId;
  if (!day || !personId || db.settings?.door !== "merch") return;
  if (!day.personId) day.personId = personId;
  if (day.personId !== personId) return;
  for (const stop of day.stops || []) {
    if (!stop.personId) stop.personId = personId;
  }
}

function closeStay(personId, at, forget) {
  if (!Array.isArray(db.stays)) db.stays = [];
  const open = db.stays.find((row) => row.personId === personId && !row.to);
  if (!open) return;
  if (forget) {
    db.stays = db.stays.filter((row) => row !== open);
    return;
  }
  open.to = at;
  open.minutes = Math.max(1, Math.round((new Date(at) - new Date(open.from)) / 60000));
}

function markPresence(phase, storeId, opts = {}) {
  const personId = db.settings?.personId;
  if (!personId || db.settings?.door !== "merch") return;
  if (!db.presence || typeof db.presence !== "object") db.presence = {};
  if (!Array.isArray(db.stays)) db.stays = [];
  const prev = db.presence[personId] || {};
  const here = phase === "here";
  const at = new Date().toISOString();
  const open = db.stays.find((row) => row.personId === personId && !row.to);
  if (here) {
    if (!open || open.storeId !== storeId) {
      if (open) closeStay(personId, at, false);
      db.stays.push({
        id: `${personId}-${at}`,
        personId,
        storeId,
        from: at,
        to: "",
        minutes: 0,
      });
    }
  } else {
    closeStay(personId, at, Boolean(opts.forget));
  }
  db.presence[personId] = {
    phase: here ? "here" : "free",
    storeId: here ? (storeId || null) : (opts.forget ? null : (storeId || prev.storeId || null)),
    at,
  };
  if (db.stays.length > 500) db.stays = db.stays.slice(-500);
}

const irisScreen = {
  open(view) {
    if (!allowedView(view)) return false;
    state.view = view;
    state.confirm = null;
    state.pickerDate = null;
    return true;
  },
  exportCopy() {
    exportCopy().catch(() => toast("Копия не скачалась"));
  },
};

window.addEventListener("unhandledrejection", (event) => {
  console.warn("merch: необработанная ошибка", event.reason);
});

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 1800);
}

function persist() {
  // Тот же объект, а не новый: иначе I.R.I.S. или таймер, держащие ссылку на db, пишут в устаревшую копию.
  Object.assign(db, saveDb(db));
}

function authUrl(path) {
  if (typeof location !== "undefined" && location.protocol.startsWith("http")) return `${location.origin}${path}`;
  return `${String(db.settings.apiBase || "").replace(/\/$/, "")}${path}`;
}

function loadRoster() {
  state.rosterLoaded = true;
  fetch(authUrl("/api/roster")).then((response) => response.json()).then((data) => {
    state.roster = data;
    if (state.view !== "gate" && state.view !== "login") return;
    const password = document.getElementById("login-password")?.value || "";
    const login = document.getElementById("login-user")?.value || "";
    draw();
    const passwordInput = document.getElementById("login-password");
    const loginInput = document.getElementById("login-user");
    if (passwordInput && password) passwordInput.value = password;
    if (loginInput && login) loginInput.value = login;
  }).catch(() => {});
}

function rememberPeople(rows) {
  const byId = new Map((db.people || []).map((person) => [person.id, person]));
  for (const row of rows || []) {
    if (!row?.id || !row?.name) continue;
    byId.set(row.id, { id: String(row.id), name: String(row.name), role: row.role === "lead" ? "lead" : "merch" });
  }
  db.people = [...byId.values()];
}

function finishLogin(person, roster, token) {
  const lead = person?.role === "lead";
  db.settings.token = String(token || "");
  db.settings.door = lead ? "svetlana" : "merch";
  db.settings.signedIn = true;
  db.settings.personId = person.id;
  rememberPeople(roster || [person]);
  state.loginError = "";
  state.view = lead ? "sveta" : "today";
  persist();
  pushShared(db).catch(() => {});
  draw();
}

function submitLogin() {
  const password = (document.getElementById("login-password")?.value || "").trim();
  const login = (document.getElementById("login-user")?.value || "").trim();
  fetch(authUrl("/api/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: state.loginKind, login, password }),
  }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (data.needsSetup) {
      state.view = "setup";
      state.loginError = "";
      draw();
      return;
    }
    if (!response.ok || !data.person) {
      state.loginError = data.error || "Неверный пароль";
      draw();
      return;
    }
    finishLogin(data.person, data.roster, data.token);
  }).catch(() => {
    state.loginError = "Сервер не ответил. Откройте приложение с компьютера, где он запущен.";
    draw();
  });
}

function submitSetup() {
  const svetlanaPassword = document.getElementById("setup-svetlana")?.value || "";
  const merches = [0, 1, 2].map((index) => ({
    name: document.querySelector(`[data-setup-name="${index}"]`)?.value.trim() || "",
    login: document.querySelector(`[data-setup-login="${index}"]`)?.value.trim() || "",
    password: document.querySelector(`[data-setup-password="${index}"]`)?.value || "",
  })).filter((row) => row.name || row.login || row.password);
  fetch(authUrl("/api/setup"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ svetlanaPassword, merches }),
  }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      state.loginError = data.error || "Не удалось сохранить вход";
      draw();
      return;
    }
    state.view = "gate";
    state.loginError = "";
    draw();
    toast("Вход сохранён");
  }).catch(() => {
    state.loginError = "Сервер не ответил. Откройте приложение с компьютера, где он запущен.";
    draw();
  });
}

function parseQty(raw, allowNull) {
  const text = String(raw ?? "").trim();
  if (!text) return allowNull ? null : 0;
  const value = Number(text.replace(",", "."));
  if (!Number.isFinite(value) || value < 0) return allowNull ? null : 0;
  return Math.min(9999, Math.round(value));
}

function lineQty(list, beerId) {
  return (list || []).find((row) => row.beerId === beerId) || null;
}

function setLine(list, beerId, qty, extra) {
  const next = Math.max(0, Math.round(Number(qty) || 0));
  const row = lineQty(list, beerId);
  if (!row && next <= 0) return list;
  if (!row) return list.concat([{ beerId, qty: next, ...(extra || {}) }]);
  row.qty = next;
  if (extra) Object.assign(row, extra);
  return list.filter((item) => item.qty > 0 || item.until);
}

function readDraftFromDom() {
  if (state.view !== "visit" || !state.draft) return;
  const note = document.getElementById("note");
  const put = document.querySelector('[data-field="putOnShelf"]');
  if (note) state.draft.note = note.value;
  if (put) state.draft.putOnShelf = put.checked;
  document.querySelectorAll("[data-defect-qty]").forEach((input) => {
    state.draft.defects = setLine(state.draft.defects || [], input.dataset.defectQty, parseQty(input.value, false));
  });
  document.querySelectorAll("[data-lot-qty]").forEach((input) => {
    const beerId = input.dataset.lotQty;
    const prev = lineQty(state.draft.lots, beerId) || {};
    const beer = beersOf(db).find((item) => item.id === beerId);
    const packed = prev.packed || state.date || todayISO();
    const typed = document.querySelector(`[data-lot-until="${beerId}"]`)?.value || "";
    const computed = beer ? addDays(packed, beer.days) : "";
    state.draft.lots = setLine(state.draft.lots || [], beerId, parseQty(input.value, false), {
      packed,
      until: typed || computed,
      manual: Boolean(typed && typed !== computed),
    });
  });
  const lots = (state.draft.lots || []).filter((row) => row.qty > 0);
  if (state.draft.warehouseSkipped && lots.length === 0) state.draft.warehouseQty = null;
  else if (lots.length) state.draft.warehouseQty = lots.reduce((sum, row) => sum + row.qty, 0);
  state.draft.defectQty = (state.draft.defects || []).reduce((sum, row) => sum + (row.qty || 0), 0);
}

function makeDraft(stop) {
  if (stop.draft) return { ...stop.draft };
  if (stop.visit) {
    return {
      shelf: stop.visit.shelf || null,
      warehouseQty: stop.visit.warehouseQty ?? null,
      warehouseSkipped: stop.visit.warehouseQty == null && !(stop.visit.lots || []).length,
      defectQty: stop.visit.defectQty || 0,
      defects: (stop.visit.defects || []).map((row) => ({ ...row })),
      lots: (stop.visit.lots || []).map((row) => ({ ...row })),
      defectDate: stop.visit.defectDate || "",
      orderStatus: stop.visit.orderStatus || null,
      putOnShelf: Boolean(stop.visit.putOnShelf),
      note: stop.visit.note || "",
    };
  }
  const signal = db.signals[stop.storeId] || {};
  return {
    shelf: null,
    warehouseQty: null,
    warehouseSkipped: false,
    defectQty: 0,
    defects: [],
    lots: (signal.lots || []).map((row) => ({ beerId: row.beerId, qty: row.qty || 0, until: row.until || "" })),
    defectDate: signal.defectDate || "",
    orderStatus: null,
    putOnShelf: false,
    note: "",
  };
}

function openVisit(date, storeId, markArrival) {
  const day = db.days[date];
  const stop = day?.stops?.find((item) => item.storeId === storeId);
  if (!day || !stop) {
    if (state.view !== "store") state.returnView = state.view;
    state.view = "store";
    state.storeId = storeId;
    state.pickerDate = null;
    state.deliveryOpen = false;
    state.confirm = null;
    return;
  }
  if (markArrival && stop.status === "pending") {
    stop.arrivedAt = stop.arrivedAt || new Date().toISOString();
    stop.personId = stop.personId || db.settings?.personId || null;
    claimDay(day);
    markPresence("here", storeId);
    persist();
    shareSoon();
  }
  state.view = "visit";
  state.date = date;
  state.storeId = storeId;
  state.formError = "";
  state.draft = makeDraft(stop);
  if (markArrival || state.visitFor !== storeId) {
    state.visitOrder = ["photos", "defects", "shelf", "warehouse", "order", "note"];
    state.visitAt = 0;
    state.visitFor = storeId;
  }
  state.pickerDate = null;
  state.deliveryOpen = false;
  state.confirm = null;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function signalFromVisit(date, visit) {
  return {
    shelf: visit.shelf,
    warehouseQty: visit.warehouseQty,
    defectQty: visit.defectQty,
    defects: visit.defects || [],
    lots: visit.lots || [],
    defectDate: visit.defectDate || null,
    orderStatus: visit.orderStatus,
    putOnShelf: Boolean(visit.putOnShelf),
    note: visit.note || "",
    updatedAt: new Date().toISOString(),
    lastVisitDate: date,
  };
}

function writeSignal(storeId, date, visit) {
  const prev = db.signals[storeId];
  if (prev?.lastVisitDate && prev.lastVisitDate > date) return;
  db.signals[storeId] = signalFromVisit(date, visit);
}

function saveVisit() {
  readDraftFromDom();
  const draft = state.draft;
  const day = db.days[state.date];
  const stop = day?.stops?.find((item) => item.storeId === state.storeId);
  if (!draft || !stop) return;
  if (!draft.shelf) {
    state.formError = "Отметьте, что на полке: норма, мало или раскупили.";
    const shelfAt = (state.visitOrder || []).indexOf("shelf");
    if (shelfAt >= 0) state.visitAt = shelfAt;
    return;
  }
  const stockout = draft.shelf === "empty" && draft.warehouseQty === 0;
  if (stockout && !draft.orderStatus) {
    state.formError = "Товара нет ни на полке, ни на складе. Отметьте, сделали ли заказ у товароведа.";
    const orderAt = (state.visitOrder || []).indexOf("order");
    if (orderAt >= 0) state.visitAt = orderAt;
    return;
  }
  const defects = (draft.defects || []).filter((row) => row.qty > 0);
  const lots = (draft.lots || []).filter((row) => row.qty > 0).map((row) => ({
    beerId: row.beerId,
    qty: row.qty,
    until: row.until || "",
    packed: row.packed || state.date,
    manual: Boolean(row.manual),
  }));
  const visit = {
    shelf: draft.shelf,
    warehouseQty: draft.warehouseSkipped && !lots.length ? null : (lots.length ? lots.reduce((sum, row) => sum + row.qty, 0) : draft.warehouseQty),
    defectQty: defects.reduce((sum, row) => sum + row.qty, 0),
    defects,
    lots,
    defectDate: draft.defectDate || null,
    orderStatus: draft.orderStatus,
    putOnShelf: Boolean(draft.putOnShelf),
    note: (draft.note || "").trim(),
  };
  stop.visit = visit;
  stop.status = "done";
  stop.finishedAt = new Date().toISOString();
  stop.arrivedAt = stop.arrivedAt || stop.finishedAt;
  stop.personId = stop.personId || db.settings?.personId || null;
  claimDay(day);
  markPresence("free", state.storeId);
  delete stop.draft;
  writeSignal(state.storeId, state.date, visit);
  shotFlags(state.date, state.storeId).then((flags) => {
    const day = db.days[state.date];
    const saved = day?.stops?.find((item) => item.storeId === state.storeId);
    if (saved?.visit) {
      saved.visit.shots = flags;
      persist();
      shareSoon();
    }
  }).catch(() => {});
  persist();
  shareSoon();
  state.view = "today";
  state.draft = null;
  state.formError = "";
  toast("Точка сохранена");
}

function moveStop(date, id, dir) {
  const day = db.days[date];
  if (day) {
    const index = day.stops.findIndex((stop) => stop.storeId === id);
    const next = index + dir;
    if (index < 0 || next < 0 || next >= day.stops.length) return;
    const [item] = day.stops.splice(index, 1);
    day.stops.splice(next, 0, item);
    persist();
    shareSoon();
    return;
  }
  const override = overrideFor(db, date);
  override.manual = true;
  override.owner = db.settings?.personId || null;
  const ids = (override.order?.length ? override.order : planDay(date, db).stops.map((stop) => stop.storeId)).slice();
  const index = ids.indexOf(id);
  const next = index + dir;
  if (index < 0 || next < 0 || next >= ids.length) return;
  const current = ids[index];
  ids[index] = ids[next];
  ids[next] = current;
  overrideFor(db, date).order = ids;
  persist();
}

function dropStop(date, id) {
  const day = db.days[date];
  if (day) {
    if (day.status === "done") return;
    const stop = day.stops.find((item) => item.storeId === id);
    if (!stop || stop.status === "done") return;
    day.stops = day.stops.filter((item) => item.storeId !== id);
    persist();
    shareSoon();
    return;
  }
  const override = overrideFor(db, date);
  override.manual = true;
  override.owner = db.settings?.personId || null;
  override.pin = override.pin.filter((item) => item !== id);
  override.order = override.order.filter((item) => item !== id);
  if (Array.isArray(override.hand)) override.hand = override.hand.filter((item) => item !== id);
  const personId = db.settings?.personId;
  if (personId && Array.isArray(override.routes?.[personId])) {
    override.routes[personId] = override.routes[personId].filter((item) => item !== id);
  }
  if (!override.drop.includes(id)) override.drop.push(id);
  state.confirm = null;
  persist();
  shareSoon();
}

function pinStop(date, id) {
  const day = db.days[date];
  if (day) {
    const existing = day.stops.find((stop) => stop.storeId === id);
    if (existing) {
      existing.status = "pending";
      existing.finishedAt = null;
    } else {
      const store = storeById(id);
      const assessed = assessStore(store, db.signals[id], date, { ...db.settings, beers: beersOf(db) });
      if (!assessed.reasons.includes("defect") && !assessed.reasons.includes("delivery")) {
        assessed.reasons = assessed.reasons.filter((reason) => reason !== "control");
        if (!assessed.reasons.includes("pin")) assessed.reasons.push("pin");
        assessed.primary = primaryReason(assessed.reasons);
      }
      day.stops.push({
        storeId: id,
        reasons: assessed.reasons,
        primary: assessed.primary,
        score: assessed.score,
        daysSince: assessed.daysSince,
        byHand: true,
        status: "pending",
        arrivedAt: null,
        finishedAt: null,
        visit: null,
      });
    }
  } else {
    const override = overrideFor(db, date);
    override.manual = true;
    override.owner = db.settings?.personId || null;
    override.drop = override.drop.filter((item) => item !== id);
    if (!Array.isArray(override.hand)) override.hand = [];
    if (!override.hand.includes(id)) override.hand.push(id);
    if (!override.pin.includes(id)) override.pin.push(id);
    if (!override.order.includes(id)) override.order.push(id);
    const personId = db.settings?.personId;
    const route = personId ? override.routes?.[personId] : null;
    if (Array.isArray(route) && !route.includes(id)) route.push(id);
  }
  state.pickerDate = null;
  persist();
  shareSoon();
  toast("Точка в маршруте");
}

function startDay() {
  // Раньше второй мерч не мог начать день, если первый уже начал: функция молча выходила.
  const result = startDayIn(db, todayISO());
  if (!result.ok) {
    toast(result.text);
    return;
  }
  persist();
  shareSoon();
  toast("День начат");
}

function latestVisitBefore(storeId, date) {
  let found = null;
  for (const [dayDate, day] of Object.entries(db.days)) {
    if (dayDate >= date) continue;
    for (const stop of day.stops || []) {
      if (stop.storeId === storeId && stop.visit && (!found || dayDate > found.date)) {
        found = { date: dayDate, visit: stop.visit };
      }
    }
  }
  return found;
}

function cancelDay() {
  const today = todayISO();
  const day = db.days[today];
  if (!day) return;
  if (day.snapshot?.signals) {
    db.signals = clone(day.snapshot.signals);
    db.overrides = clone(day.snapshot.overrides || {});
  } else {
    const touched = (day.stops || []).filter((stop) => stop.visit).map((stop) => stop.storeId);
    for (const storeId of touched) {
      const older = latestVisitBefore(storeId, today);
      if (older) db.signals[storeId] = signalFromVisit(older.date, older.visit);
      else if (db.signals[storeId]?.lastVisitDate === today) delete db.signals[storeId];
    }
  }
  delete db.days[today];
  state.view = "today";
  state.draft = null;
  state.formError = "";
  state.confirm = null;
  state.pickerDate = null;
  persist();
  toast("День выключен");
}

function finishDay() {
  const today = todayISO();
  const day = db.days[today];
  if (!day) return;
  for (const stop of day.stops) {
    if (stop.status === "pending") stop.status = "skipped";
  }
  day.status = "done";
  day.finishedAt = new Date().toISOString();
  claimDay(day);
  markPresence("free", null);
  state.confirm = null;
  persist();
  shareSoon();
  toast("День закрыт");
}

async function exportCopy() {
  let guides = {};
  try {
    guides = await exportGuidesPayload();
  } catch {
    guides = {};
  }
  const copy = { ...db, settings: { ...db.settings, llmKey: "", token: "" }, guides };
  const blob = new Blob([JSON.stringify(copy, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `merch-${todayISO()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  toast("Копия скачана");
}

async function importCopy(file) {
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== "object" || !parsed.settings || !parsed.days) {
      toast("В файле нет данных merch");
      return;
    }
    db = normalize(parsed);
    if (parsed.guides && typeof parsed.guides === "object") {
      try {
        await replaceGuides(parsed.guides);
      } catch {
        persist();
        state.view = db.settings?.door === "svetlana" ? "sveta" : "today";
        toast("Отметки восстановлены, фото магазинов не загрузились");
        return;
      }
    }
    persist();
    state.view = db.settings?.signedIn && db.settings.door === "svetlana" ? "sveta" : db.settings?.signedIn ? "today" : "gate";
    toast("Данные восстановлены");
  } catch {
    toast("Файл не прочитался");
  }
}

function stashDraft() {
  if (state.view !== "visit" || !state.draft || !state.date) return;
  const stop = db.days[state.date]?.stops?.find((item) => item.storeId === state.storeId);
  if (!stop) return;
  stop.draft = { ...state.draft };
  persist();
}

function toggleDelivery(id) {
  if (!id) return;
  const today = todayISO();
  if (!db.deliveries || typeof db.deliveries !== "object") db.deliveries = {};
  const list = Array.isArray(db.deliveries[today]) ? db.deliveries[today].slice() : [];
  const on = list.includes(id);
  db.deliveries[today] = on ? list.filter((item) => item !== id) : list.concat(id);
  if (on && db.deliveryQty?.[today]) delete db.deliveryQty[today][id];
  persist();
  shareSoon();
  toast(on ? "Убрано из поставки" : "В списке поставки");
}

function rebuildSignals() {
  db.signals = {};
  const dates = Object.keys(db.days || {}).sort();
  for (const date of dates) {
    for (const stop of db.days[date].stops || []) {
      if (!stop.visit || stop.status === "skipped") continue;
      writeSignal(stop.storeId, date, stop.visit);
    }
  }
}

function resetDay(date) {
  if (!date) return;
  const day = db.days[date];
  const wiped = new Set((day?.stops || []).filter((stop) => stop.visit).map((stop) => stop.storeId));
  const keepDefect = {};
  for (const [storeId, signal] of Object.entries(day?.snapshot?.signals || {})) {
    if (signal?.defectDate) keepDefect[storeId] = signal.defectDate;
  }
  for (const [storeId, signal] of Object.entries(db.signals || {})) {
    if (signal?.defectDate && !wiped.has(storeId)) keepDefect[storeId] = signal.defectDate;
  }
  delete db.days[date];
  if (!db.dayResets || typeof db.dayResets !== "object") db.dayResets = {};
  db.dayResets[date] = new Date().toISOString();
  if (db.deliveries) delete db.deliveries[date];
  if (db.deliveryQty) delete db.deliveryQty[date];
  if (db.overrides) delete db.overrides[date];
  rebuildSignals();
  for (const [storeId, defectDate] of Object.entries(keepDefect)) {
    if (!db.signals[storeId]) db.signals[storeId] = { defectDate, updatedAt: new Date().toISOString() };
    else if (!db.signals[storeId].defectDate) db.signals[storeId].defectDate = defectDate;
  }
  if ((state.view === "day" || state.view === "visit") && state.date === date) {
    state.view = "settings";
    state.date = null;
    state.draft = null;
  }
  state.confirm = null;
  state.confirmDate = null;
  state.pickerDate = null;
  persist();
  shareSoon();
  toast("День сброшен");
}

function resetAllDays() {
  if (db.settings?.door === "svetlana") db.wipedAt = new Date().toISOString();
  db.days = {};
  db.deliveries = {};
  db.deliveryQty = {};
  db.overrides = {};
  db.signals = {};
  state.view = "today";
  state.date = null;
  state.draft = null;
  state.formError = "";
  state.confirm = null;
  state.confirmDate = null;
  state.pickerDate = null;
  persist();
  shareSoon();
  toast("Дни сброшены");
}

function rememberDraft() {
  readDraftFromDom();
  stashDraft();
}

function releaseUrls() {
  for (const url of liveUrls) URL.revokeObjectURL(url);
  liveUrls.clear();
}

function mediaUrl(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  const url = URL.createObjectURL(value);
  liveUrls.add(url);
  return url;
}

function guideFlag(guide) {
  return guide?.photo ? " · есть фото входа" : "";
}

async function mountGuides() {
  const gen = ++guideGen;
  const isCurrent = () => gen === guideGen;
  releaseUrls();
  let rows = [];
  try {
    rows = await allGuides();
  } catch {
    rows = [];
  }
  if (!isCurrent()) return;
  const byId = new Map(rows.map((row) => [row.id, row]));

  document.querySelectorAll("[data-thumb]").forEach((el) => {
    const guide = byId.get(el.dataset.thumb);
    if (!guide?.photo) return;
    const img = document.createElement("img");
    img.alt = "";
    img.src = mediaUrl(guide.photo);
    el.replaceChildren(img);
  });

  document.querySelectorAll("[data-guide-flag]").forEach((el) => {
    el.textContent = guideFlag(byId.get(el.dataset.guideFlag));
  });

  const frame = document.querySelector("[data-photo-frame]");
  if (frame) {
    const guide = byId.get(frame.dataset.photoFrame);
    const button = document.querySelector("[data-clear-photo]");
    if (guide?.photo) {
      const img = document.createElement("img");
      img.className = "guide-photo";
      img.alt = "Фото магазина";
      img.src = mediaUrl(guide.photo);
      frame.replaceChildren(img);
      button?.removeAttribute("hidden");
    } else {
      button?.setAttribute("hidden", "");
    }
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeOwnerMenus();
    return;
  }
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  if (event.target.matches?.("[data-chat-input]")) {
    event.preventDefault();
    document.querySelector("[data-action='send-chat']")?.click();
    return;
  }
  if (state.view !== "login") return;
  if (!event.target.closest("#login-user, #login-password")) return;
  event.preventDefault();
  submitLogin();
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".owner-menu, [data-action='owner-open']")) closeOwnerMenus();
  const button = event.target.closest("[data-action]");
  if (!button) return;
  rememberDraft();
  const action = button.dataset.action;
  const date = button.dataset.date;
  const id = button.dataset.id;

  if (action === "chain-toggle") {
    toggleFold(button, ".chain-fold");
    return;
  } else if (action === "route-toggle") {
    toggleFold(button, ".route-fold");
    return;
  } else if (action === "owner-open") {
    openOwnerMenu(button);
    return;
  } else if (action === "owner-set") {
    if (db.settings?.door !== "svetlana") return;
    if (!db.owners || typeof db.owners !== "object") db.owners = {};
    const storeId = button.dataset.owner;
    const personId = button.dataset.person;
    if (personId) db.owners[storeId] = personId;
    else delete db.owners[storeId];
    persist();
    const menu = button.closest(".owner-menu");
    menu?.querySelectorAll("button").forEach((item) => item.classList.toggle("is-on", item === button));
    const pick = document.querySelector(`.owner-pick[data-store="${CSS.escape(storeId)}"]`);
    const face = pick?.querySelector(".owner-face span");
    if (face) face.textContent = button.textContent;
    closeOwnerMenus();
    return;
  } else if (action === "open-login") {
    state.loginKind = button.dataset.door === "merch" ? "merch" : "svetlana";
    state.loginError = "";
    state.view = "login";
    state.chatOpen = false;
  } else if (action === "submit-login") {
    submitLogin();
    return;
  } else if (action === "submit-setup") {
    submitSetup();
    return;
  } else if (action === "switch-door") {
    signOut("");
  } else if (action === "go") {
    if (!allowedView(button.dataset.view)) return;
    state.view = button.dataset.view;
    state.formError = "";
    state.pickerDate = null;
    state.deliveryOpen = false;
    state.confirm = null;
    state.draft = null;
    state.routePoint = null;
    state.routePerson = null;
  } else if (action === "dismiss-hint") {
    db.settings.hintSeen = true;
    persist();
  } else if (action === "start-day") {
    if (db.settings?.door !== "merch") return;
    startDay();
  } else if (action === "arrive") {
    if (db.settings?.door !== "merch") return;
    openVisit(date || todayISO(), id, true);
  } else if (action === "open-stop") {
    if (db.settings?.door !== "merch") return;
    openVisit(date, id, false);
  } else if (action === "open-store") {
    if (state.view !== "store") state.returnView = state.view;
    state.view = "store";
    state.storeId = id;
  } else if (action === "open-day") {
    state.view = "day";
    state.date = date;
    state.journalId = null;
  } else if (action === "visit-next") {
    const order = state.visitOrder || [];
    const at = state.visitAt || 0;
    if (at >= order.length - 1) {
      saveVisit();
    } else {
      state.visitAt = at + 1;
      state.formError = "";
    }
  } else if (action === "visit-jump") {
    const order = state.visitOrder || [];
    const index = order.indexOf(button.dataset.step);
    if (index >= 0) state.visitAt = index;
    state.formError = "";
  } else if (action === "visit-move") {
    const order = (state.visitOrder || []).slice();
    const index = order.indexOf(button.dataset.step);
    const next = index + Number(button.dataset.dir);
    if (index >= 0 && next >= 0 && next < order.length) {
      const current = order[state.visitAt || 0];
      [order[index], order[next]] = [order[next], order[index]];
      state.visitOrder = order;
      const stay = order.indexOf(current);
      if (stay >= 0) state.visitAt = stay;
    }
  } else if (action === "open-journal") {
    state.journalId = id;
  } else if (action === "close-journal") {
    state.journalId = null;
  } else if (action === "open-route-point") {
    state.routePoint = id;
    state.routePerson = button.dataset.person || null;
  } else if (action === "close-route-point") {
    state.routePoint = null;
  } else if (action === "move") {
    if (db.settings?.door !== "merch") return;
    moveStop(date, id, Number(button.dataset.dir));
  } else if (action === "drop") {
    if (db.settings?.door !== "merch") return;
    dropStop(date, id);
  } else if (action === "build-route") {
    if (db.settings?.door !== "merch") return;
    const proposal = applyProposedRoute(db, date || todayISO());
    persist();
    shareSoon();
    toast(proposal.stops.length ? "I.R.I.S. собрала маршрут" : "I.R.I.S. не нашла точек");
  } else if (action === "open-picker") {
    if (db.settings?.door !== "merch") return;
    state.pickerDate = date;
    state.deliveryOpen = false;
    state.confirm = null;
  } else if (action === "open-deliveries") {
    if (db.settings?.door === "merch" && !pagesLocal()) return;
    state.view = "deliveries";
    state.deliveryOpen = false;
    state.pickerDate = null;
    state.confirm = null;
    state.draft = null;
    state.formError = "";
  } else if (action === "close-deliveries") {
    state.view = db.settings.door === "svetlana" ? "sveta" : "today";
    state.deliveryOpen = false;
  } else if (action === "toggle-delivery") {
    if (db.settings?.door === "merch" && !pagesLocal()) return;
    toggleDelivery(id);
  } else if (action === "pages-add-store") {
    pagesAddStore();
  } else if (action === "pages-remove-store") {
    if (!pagesLocal() || !id) return;
    state.confirmId = id;
    state.confirm = {
      title: "Удалить точку?",
      text: "Точка исчезнет только в этом браузере (локально на GitHub Pages).",
      confirm: "Удалить",
      action: "confirm-pages-remove-store",
    };
  } else if (action === "confirm-pages-remove-store") {
    const storeId = state.confirmId;
    state.confirm = null;
    state.confirmId = null;
    pagesRemoveStore(storeId);
  } else if (action === "close-picker" || action === "close-confirm" || action === "close-overlay") {
    state.pickerDate = null;
    state.confirm = null;
    if (action === "close-overlay") state.chatOpen = false;
  } else if (action === "toggle-chat") {
    state.view = "iris";
    state.chatOpen = false;
    state.pickerDate = null;
    state.confirm = null;
  } else if (action === "send-chat") {
    const text = (state.chatDraft || document.querySelector("[data-chat-input]")?.value || "").trim();
    if (!text || state.chatBusy) return;
    state.chatDraft = "";
    state.chatBusy = true;
    state.chatFocus = true;
    chatThread(db).push({ role: "user", content: text, at: new Date().toISOString() });
    persist();
    draw();
    irisTurn(db, {
      today: todayISO(),
      ui: irisScreen,
      push: async (publish) => {
        await pushShared(db, publish ? { publishOwners: true, publishDate: todayISO() } : {});
        return lastServerState();
      },
    }).then((turn) => {
      if (turn.synced === false) shareSoon.failed = true;
      chatThread(db).push({ role: "assistant", content: turn.reply, at: new Date().toISOString() });
      state.chatBusy = false;
      state.chatFocus = true;
      persist();
      shareSoon();
      draw();
    }).catch((error) => {
      const text = error?.message && !/^(Failed to fetch|NetworkError|Load failed)/i.test(error.message)
        ? error.message
        : "I.R.I.S. не ответила: нет связи с сервером. Проверьте Wi-Fi и повторите.";
      if (db.settings.signedIn) chatThread(db).push({ role: "assistant", content: text, at: new Date().toISOString() });
      state.chatBusy = false;
      state.chatFocus = true;
      persist();
      draw();
    });
    return;
  } else if (action === "add-person") {
    if (db.settings?.door !== "svetlana") return;
    const name = document.getElementById("person-name")?.value.trim();
    const role = document.getElementById("person-role")?.value === "lead" ? "lead" : "merch";
    if (!name) return;
    db.people = Array.isArray(db.people) ? db.people : [];
    if (db.people.some((person) => person.name.toLowerCase() === name.toLowerCase())) {
      toast("Такое имя уже есть");
      return;
    }
    const id = `p-${Date.now().toString(36)}`;
    db.people.push({ id, name, role });
    if (!db.settings.personId && role === "lead") db.settings.personId = id;
    persist();
    shareSoon();
    toast(role === "lead" ? "Руководитель добавлен" : "Мерч добавлен");
  } else if (action === "pin") {
    if (db.settings?.door !== "merch") return;
    pinStop(date, id);
  } else if (action === "shelf") {
    state.draft.shelf = button.dataset.value;
    state.formError = "";
  } else if (action === "order") {
    state.draft.orderStatus = button.dataset.value;
    state.formError = "";
  } else if (action === "step") {
    const field = button.dataset.field;
    const dir = Number(button.dataset.dir);
    const beerId = button.dataset.beer;
    if (field === "defect" && beerId) {
      const current = lineQty(state.draft.defects, beerId)?.qty || 0;
      state.draft.defects = setLine(state.draft.defects || [], beerId, current + dir);
    } else if (field === "lot" && beerId) {
      const current = lineQty(state.draft.lots, beerId)?.qty || 0;
      const beer = beersOf(db).find((item) => item.id === beerId);
      const prev = lineQty(state.draft.lots, beerId);
      const packed = prev?.packed || state.date || todayISO();
      const until = prev?.manual ? prev.until : (beer ? addDays(packed, beer.days) : "");
      state.draft.lots = setLine(state.draft.lots || [], beerId, current + dir, {
        packed,
        until,
        manual: Boolean(prev?.manual),
      });
      state.draft.warehouseSkipped = false;
    }
  } else if (action === "warehouse-clear") {
    state.draft.warehouseQty = null;
    state.draft.lots = [];
    state.draft.warehouseSkipped = true;
  } else if (action === "add-beer") {
    if (db.settings?.door !== "svetlana") return;
    const name = (document.getElementById("beer-name")?.value || "").trim();
    const days = Math.min(180, Math.max(1, parseQty(document.getElementById("beer-days")?.value, false) || 30));
    if (name.length < 2) {
      toast("Нужно название сорта");
      return;
    }
    const beers = beersOf(db);
    if (beers.some((beer) => beer.name.toLowerCase() === name.toLowerCase())) {
      toast("Такой сорт уже есть");
      return;
    }
    const base = name.toLowerCase().replaceAll("ё", "е").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 24) || "sort";
    let id = base;
    const taken = new Set(beers.map((beer) => beer.id));
    let n = 2;
    while (taken.has(id)) {
      id = `${base}-${n}`;
      n += 1;
    }
    db.beers = beers.concat([{ id, name: name.slice(0, 40), days }]);
    persist();
    shareSoon();
    toast("Сорт добавлен");
  } else if (action === "beer-drop") {
    if (db.settings?.door !== "svetlana") return;
    db.beers = beersOf(db).filter((beer) => beer.id !== button.dataset.id);
    persist();
    shareSoon();
  } else if (action === "beer-step") {
    if (db.settings?.door !== "svetlana") return;
    const beers = beersOf(db).map((beer) => ({ ...beer }));
    const beer = beers.find((item) => item.id === button.dataset.id);
    if (!beer) return;
    const typed = document.querySelector(`[data-beer-days="${beer.id}"]`);
    const current = typed ? parseQty(typed.value, false) : beer.days;
    beer.days = Math.min(180, Math.max(1, (current || beer.days) + Number(button.dataset.dir)));
    db.beers = beers;
    persist();
    shareSoon();
  } else if (action === "publish-owners") {
    if (db.settings?.door !== "svetlana") return;
    db.ownersUpdatedAt = new Date().toISOString();
    persist();
    pushShared(db, { publishOwners: true, publishDate: todayISO() }).then(() => {
      persist();
      draw();
      toast("Точки у мерчендайзеров обновлены");
    }).catch(() => toast("Сервер не принял обновление"));
    return;
  } else if (action === "order-defects") {
    const people = (db.people || []).filter((person) => person.role !== "lead");
    const targets = db.settings?.door === "merch"
      ? people.filter((person) => person.id === db.settings.personId)
      : people;
    let count = 0;
    for (const person of targets) {
      const result = reorderPersonRoute(db, person.id, todayISO());
      if (result.ok) count += 1;
    }
    persist();
    shareSoon();
    toast(count ? "Очередь по бракам собрана" : "Некого переставлять");
  } else if (action === "cal-shift") {
    const base = state.month || todayISO().slice(0, 7);
    const [year, month] = base.split("-").map(Number);
    const date = new Date(year, month - 1 + Number(button.dataset.dir), 1);
    state.month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  } else if (action === "reset-access") {
    fetch(authUrl("/api/reset-access"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        state.loginError = data.error || "Не удалось задать пароли";
        draw();
        return;
      }
      state.passwords = data;
      state.loginError = "";
      state.rosterLoaded = false;
      draw();
    }).catch(() => {
      state.loginError = "Сервер не ответил";
      draw();
    });
    return;
  } else if (action === "clear-date") {
    state.draft[button.dataset.field] = "";
  } else if (action === "save-visit") {
    if (db.settings?.door !== "merch") return;
    saveVisit();
  } else if (action === "skip-stop") {
    if (db.settings?.door !== "merch") return;
    const day = db.days[state.date];
    const stop = day?.stops?.find((item) => item.storeId === state.storeId);
    if (stop && stop.status !== "done") {
      stop.status = "skipped";
      stop.finishedAt = new Date().toISOString();
      delete stop.draft;
      markPresence("free", state.storeId);
      persist();
      shareSoon();
    }
    state.view = "today";
    state.draft = null;
  } else if (action === "cancel-arrival") {
    if (db.settings?.door !== "merch") return;
    const day = db.days[state.date];
    const stop = day?.stops?.find((item) => item.storeId === state.storeId);
    if (stop && stop.status === "pending") stop.arrivedAt = null;
    markPresence("free", null, { forget: true });
    persist();
    shareSoon();
    state.view = "today";
    state.draft = null;
  } else if (action === "ask-cancel-day") {
    if (db.settings?.door !== "merch") return;
    const day = db.days[todayISO()];
    if (!day) return;
    state.confirm = {
      title: "Отменить начало дня?",
      text: day.snapshot
        ? "Вернётесь к плану до «Начать работу». Отметки за этот день исчезнут. Список «куда привезут» останется. День при этом не закрывается."
        : "День снимется, сегодняшние отметки на точках уберу. Этот запуск был без снимка, поэтому даты, переписанные уже внутри визита, могут не вернуться.",
      confirm: "Отменить начало",
      action: "cancel-day",
    };
  } else if (action === "cancel-day") {
    if (db.settings?.door !== "merch") return;
    cancelDay();
  } else if (action === "ask-finish") {
    if (db.settings?.door !== "merch") return;
    state.confirm = {
      title: "Завершить день?",
      text: "Оставшиеся точки станут пропуском. Полка и склад по ним не изменятся.",
      confirm: "Завершить день",
      action: "finish-day",
    };
  } else if (action === "finish-day") {
    if (db.settings?.door !== "merch") return;
    finishDay();
  } else if (action === "ask-rebuild") {
    if (db.settings?.door !== "merch") return;
    state.confirm = {
      title: "Пересобрать маршрут?",
      text: "День ещё без отметок, можно собрать список заново по текущим данным.",
      confirm: "Пересобрать",
      action: "rebuild-day",
    };
  } else if (action === "rebuild-day") {
    if (db.settings?.door !== "merch") return;
    delete db.days[todayISO()];
    state.confirm = null;
    persist();
  } else if (action === "reopen-day") {
    if (db.settings?.door !== "merch") return;
    const day = db.days[todayISO()];
    if (day) {
      day.status = "active";
      day.finishedAt = null;
      for (const stop of day.stops) {
        if (stop.status === "skipped" && !stop.visit) stop.status = "pending";
      }
      persist();
    }
  } else if (action === "setting-step") {
    if (db.settings?.door !== "svetlana") return;
    const field = button.dataset.field;
    const dir = Number(button.dataset.dir);
    if (field === "maxStops") db.settings.maxStops = Math.min(12, Math.max(4, db.settings.maxStops + dir));
    if (field === "lowStock") db.settings.lowStock = Math.min(200, Math.max(0, db.settings.lowStock + dir));
    persist();
    shareSoon();
  } else if (action === "export") {
    exportCopy();
  } else if (action === "export-local") {
    // Выгрузка «как есть» для переноса на сервер: только чтение, работает и без входа.
    import("./export.js").then((mod) => mod.openExportModal()).catch(() => toast("Выгрузка не открылась"));
    return;
  } else if (action === "ask-reset-day") {
    if (!date) return;
    state.confirmDate = date;
    state.pickerDate = null;
    state.confirm = {
      title: "Сбросить этот день?",
      text: "Маршрут, отметки на точках и утренний список поставки за эту дату исчезнут. Остальные дни останутся, полка и склад пересчитаются по ним.",
      confirm: "Сбросить день",
      action: "reset-day",
    };
  } else if (action === "reset-day") {
    resetDay(state.confirmDate);
  } else if (action === "ask-reset-days") {
    state.pickerDate = null;
    state.confirm = {
      title: "Сбросить все дни?",
      text: "Все маршруты, отметки и списки поставки исчезнут. Число точек в день, порог склада и точка старта останутся.",
      confirm: "Сбросить все дни",
      action: "reset-days",
    };
  } else if (action === "reset-days") {
    resetAllDays();
  } else if (action === "ask-reset") {
    state.confirm = {
      title: "Стереть все отметки?",
      text: "Маршруты, визиты и фото на этом телефоне исчезнут. Сначала скачайте копию, если они нужны.",
      confirm: "Стереть",
      action: "reset-all",
    };
  } else if (action === "reset-all") {
    clearAllGuides().catch(() => {}).finally(() => {
      db = emptyDb();
      persist();
      state.confirm = null;
      state.view = "gate";
      toast("Данные стёрты");
      draw();
    });
    return;
  } else if (action === "close-store") {
    const back = state.returnView || "stores";
    state.returnView = null;
    if (back === "visit" && state.date && state.storeId && db.days[state.date]) {
      openVisit(state.date, state.storeId, false);
    } else {
      state.view = back === "visit" ? "stores" : back;
    }
  } else if (action === "ask-clear-photo") {
    state.confirmId = id;
    state.confirm = {
      title: "Убрать фото?",
      text: "Снимок магазина исчезнет с карточки этой точки.",
      confirm: "Убрать фото",
      action: "clear-photo",
    };
  } else if (action === "clear-photo") {
    const photoId = state.confirmId;
    state.confirm = null;
    clearPhoto(photoId).then(() => {
      toast("Фото убрано");
      draw();
    }).catch(() => {
      toast("Фото не убралось");
      draw();
    });
    return;
  } else if (action === "chain") {
    state.chain = button.dataset.value;
  }
  if (state.view === "visit") stashDraft();
  draw();
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (target.matches("[data-photo-input]")) {
    const file = target.files?.[0];
    const id = target.dataset.id;
    target.value = "";
    if (!file || !id) return;
    savePhoto(id, file).then((result) => {
      if (result === "ok") toast("Фото сохранено");
      else if (result === "too-big") toast("Фото слишком большое");
      else toast("Это фото не открылось");
      draw();
    }).catch(() => toast("Фото не сохранилось: память телефона недоступна"));
    return;
  }
  if (target.matches("[data-field='defectDate']")) {
    state.draft[target.dataset.field] = target.value;
    state.formError = "";
    stashDraft();
    draw();
    return;
  }
  if (target.matches("[data-lot-until]")) {
    const beerId = target.dataset.lotUntil;
    const beer = beersOf(db).find((item) => item.id === beerId);
    const prev = lineQty(state.draft.lots, beerId) || {};
    const packed = prev.packed || state.date || todayISO();
    const computed = beer ? addDays(packed, beer.days) : "";
    state.draft.lots = setLine(state.draft.lots || [], beerId, prev.qty || 0, {
      packed,
      until: target.value,
      manual: Boolean(target.value && target.value !== computed),
    });
    stashDraft();
    return;
  }
  if (target.matches("[data-beer-days]")) {
    if (db.settings?.door !== "svetlana") return;
    const beers = beersOf(db).map((beer) => ({ ...beer }));
    const beer = beers.find((item) => item.id === target.dataset.beerDays);
    if (!beer) return;
    beer.days = Math.min(180, Math.max(1, parseQty(target.value, false) || 1));
    db.beers = beers;
    persist();
    shareSoon();
    return;
  }
  if (target.matches("[data-field='putOnShelf']")) {
    state.draft.putOnShelf = target.checked;
    stashDraft();
    return;
  }
  if (target.matches("[data-plan]")) {
    const prev = db.signals[target.dataset.id] || {};
    db.signals[target.dataset.id] = {
      ...prev,
      [target.dataset.plan]: target.value || null,
      updatedAt: new Date().toISOString(),
    };
    persist();
    toast("Дата сохранена");
    draw();
    return;
  }
  if (target.matches("[data-setting='startStoreId']")) {
    db.settings.startStoreId = target.value || null;
    persist();
    draw();
    return;
  }
  if (target.matches("[data-setting='personId']")) {
    db.settings.personId = target.value || null;
    persist();
    draw();
    return;
  }
  if (target.matches("[data-setting='apiBase']")) {
    db.settings.apiBase = target.value.trim().replace(/\/$/, "");
    persist();
    pullShared(db).then(() => {
      persist();
      draw();
      toast("Общая база подключилась");
    }).catch(() => toast("Сервер не ответил"));
    return;
  }
  if (target.matches("[data-setting='llmKey']")) {
    db.settings.llmKey = target.value.trim();
    persist();
    return;
  }
  if (target.matches("[data-owner]")) {
    if (db.settings?.door !== "svetlana") return;
    if (!db.owners || typeof db.owners !== "object") db.owners = {};
    if (target.value) db.owners[target.dataset.owner] = target.value;
    else delete db.owners[target.dataset.owner];
    persist();
    return;
  }
  if (target.matches("[data-shot-input]")) {
    const file = target.files?.[0];
    target.value = "";
    if (!file || !state.date || !state.storeId) return;
    saveShot(state.date, state.storeId, target.dataset.kind, file).then((result) => {
      if (result === "ok") toast("Кадр сохранён");
      else if (result === "too-big") toast("Фото слишком большое");
      else toast("Это фото не открылось");
      draw();
    }).catch(() => toast("Кадр не сохранился: память телефона недоступна"));
    return;
  }
  if (target.matches("[data-import]") && target.files?.[0]) {
    importCopy(target.files[0]).then(draw);
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.matches("[data-search]")) {
    state.query = target.value;
    const pos = target.selectionStart;
    draw();
    const next = document.querySelector("[data-search]");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
    return;
  }
  if (target.matches("[data-chat-input]")) {
    state.chatDraft = target.value;
    return;
  }
  if (target.matches("[data-pages-rate]")) {
    if (!pagesLocal()) return;
    const id = target.dataset.pagesRate;
    if (!id) return;
    if (!db.rates || typeof db.rates !== "object") db.rates = {};
    const raw = String(target.value || "").trim().replace(",", ".");
    if (!raw) {
      delete db.rates[id];
      persist();
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return;
    db.rates[id] = Math.min(999999, Math.round(value * 100) / 100);
    persist();
    return;
  }
  if (target.matches("#note")) state.draft.note = target.value;
  if (target.matches("[data-defect-qty]")) {
    state.draft.defects = setLine(state.draft.defects || [], target.dataset.defectQty, parseQty(target.value, false));
  }
  if (target.matches("[data-lot-qty]")) {
    const beerId = target.dataset.lotQty;
    const until = lineQty(state.draft.lots, beerId)?.until || "";
    state.draft.lots = setLine(state.draft.lots || [], beerId, parseQty(target.value, false), { until });
    state.draft.warehouseSkipped = false;
  }
  if (target.matches("#note, [data-defect-qty], [data-lot-qty]")) stashDraft();
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

if (isGitHubPages()) {
  openPagesMerch();
} else if (db.settings.signedIn && !db.settings.token && typeof location !== "undefined" && location.protocol.startsWith("http")) {
  db.settings.signedIn = false;
  db.settings.door = "";
  db.settings.personId = null;
  state.loginError = "Сервер теперь проверяет вход. Войдите ещё раз.";
  persist();
}

if (db.settings.signedIn && db.settings.door === "svetlana") state.view = "sveta";
else if (db.settings.signedIn && db.settings.door === "merch") state.view = "today";
else if (!isGitHubPages()) {
  state.view = "gate";
  fetch(authUrl("/api/health")).then((response) => response.json()).then((data) => {
    if (data.needsSetup && !db.settings.signedIn && state.view === "gate") {
      state.view = "setup";
      draw();
    }
  }).catch(() => {});
}

pullShared(db).then(() => {
  persist();
  draw();
}).catch(() => {}).finally(() => {
  liveSync.lastPull = Date.now();
  syncTick();
});

/** Что видно на экране из общей базы: если поменялось — перерисовать. */
function sharedView() {
  const today = todayISO();
  return JSON.stringify({
    day: db.days?.[today] || null,
    tomorrow: db.overrides?.[addDays(today, 1)] || null,
    deliveries: db.deliveries || null,
    owners: db.owners || null,
    people: db.people || null,
    stores: db.stores || null,
  });
}

const liveSync = { pending: false, busy: false, lastPull: 0 };

/** Забрать базу с сервера и перерисовать экран, если что-то изменилось. Слияние — прежнее (pullShared). */
function syncTick() {
  ensureLive(db, (rev) => {
    if (rev > (db.sharedRev || 0)) {
      liveSync.pending = true;
      syncTick();
    }
  });
  // Пока I.R.I.S. отвечает, базу с сервера не тянем: слияние выкидывало только что собранные ею точки.
  if (!db.settings?.signedIn || state.view === "visit" || state.chatBusy || liveSync.busy) return;
  if (shareSoon.failed) {
    shareSoon.failed = false;
    shareSoon();
    return;
  }
  // Живой канал работает — сервер сам скажет о правке, опрашиваем редко. Канал упал — каждые 3 секунды.
  const due = liveSync.pending || !liveStatus().up || Date.now() - liveSync.lastPull >= 15000;
  if (!due) return;
  liveSync.pending = false;
  liveSync.busy = true;
  liveSync.lastPull = Date.now();
  const before = sharedView();
  pullShared(db).then(() => {
    if (sharedView() === before) return;
    persist();
    if (document.activeElement?.matches?.("input, textarea, select")) return;
    draw();
  }).catch(() => {}).finally(() => {
    liveSync.busy = false;
  });
}

setInterval(syncTick, 3000);

draw();
startBoot();
