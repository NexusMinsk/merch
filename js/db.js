import { adoptStores, applyRemovedStores, mergeStoreLists } from "./model.js";

const KEY = "merch.v1";

export function emptyDb() {
  return {
    version: 1,
    settings: {
      maxStops: 8,
      lowStock: 12,
      startStoreId: null,
      hintSeen: false,
      personId: null,
      door: "",
      signedIn: false,
      apiBase: "",
      llmKey: "",
      token: "",
      pagesLocal: false,
    },
    people: [],
    owners: {},
    ownersUpdatedAt: "",
    chats: {},
    sharedRev: 0,
    signals: {},
    overrides: {},
    presence: {},
    stays: [],
    beers: [],
    deliveries: {},
    deliveryQty: {},
    days: {},
    dayResets: {},
    wipedAt: "",
    stores: [],
    removedStoreIds: [],
    rates: {},
  };
}

function memory() {
  if (!globalThis.__merchMemory) globalThis.__merchMemory = emptyDb();
  return globalThis.__merchMemory;
}

export function loadDb() {
  try {
    if (!localStorage.getItem(KEY)) {
      const legacy = localStorage.getItem("obhod.v2") || localStorage.getItem("obhod.v1");
      if (legacy) localStorage.setItem(KEY, legacy);
    }
    localStorage.removeItem("obhod.v1");
    localStorage.removeItem("obhod.v2");
  } catch {
    // старые проверочные данные больше не читаем
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw);
    return normalize(parsed);
  } catch {
    return normalize(memory());
  }
}

export function saveDb(db) {
  const next = normalize(db);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    globalThis.__merchMemory = next;
  }
  return next;
}

export function normalize(input) {
  const base = emptyDb();
  const db = input && typeof input === "object" ? input : {};
  base.settings = {
    ...base.settings,
    ...(db.settings || {}),
  };
  base.settings.maxStops = clamp(Number(base.settings.maxStops) || 8, 4, 12);
  base.settings.lowStock = clamp(Number(base.settings.lowStock) || 12, 0, 500);
  base.settings.startStoreId = base.settings.startStoreId || null;
  base.settings.hintSeen = Boolean(base.settings.hintSeen);
  base.settings.personId = base.settings.personId || null;
  base.settings.door = base.settings.door === "merch" || base.settings.door === "svetlana" ? base.settings.door : "";
  base.settings.signedIn = Boolean(base.settings.signedIn) && Boolean(base.settings.door);
  base.settings.apiBase = String(base.settings.apiBase || "").trim().replace(/\/$/, "");
  // Свой ключ OpenRouter в телефоне больше не нужен: I.R.I.S. ходит только через сервер.
  base.settings.llmKey = "";
  base.settings.token = String(base.settings.token || "");
  base.settings.pagesLocal = Boolean(base.settings.pagesLocal);
  base.people = Array.isArray(db.people)
    ? db.people.filter((person) => person && person.id && person.name).map((person) => ({
      id: String(person.id),
      name: String(person.name).slice(0, 40),
      role: person.role === "lead" ? "lead" : "merch",
    }))
    : [];
  base.owners = {};
  if (db.owners && typeof db.owners === "object") {
    for (const [storeId, personId] of Object.entries(db.owners)) {
      if (storeId && personId) base.owners[String(storeId)] = String(personId);
    }
  }
  base.ownersUpdatedAt = String(db.ownersUpdatedAt || "");
  base.chats = {};
  const rawChats = db.chats && typeof db.chats === "object" && !Array.isArray(db.chats) ? db.chats : {};
  for (const [id, list] of Object.entries(rawChats)) {
    const clean = cleanMessages(list);
    if (id && clean.length) base.chats[String(id)] = clean;
  }
  const legacy = cleanMessages(db.chat);
  if (legacy.length && !base.chats["m-jay7cvc2"]) base.chats["m-jay7cvc2"] = legacy;
  base.sharedRev = Number(db.sharedRev) || 0;
  base.wipedAt = String(db.wipedAt || "");
  base.signals = db.signals && typeof db.signals === "object" ? db.signals : {};
  base.overrides = db.overrides && typeof db.overrides === "object" ? db.overrides : {};
  base.presence = {};
  if (db.presence && typeof db.presence === "object") {
    for (const [id, row] of Object.entries(db.presence)) {
      if (!id || !row || typeof row !== "object") continue;
      base.presence[String(id)] = {
        phase: row.phase === "here" ? "here" : "free",
        storeId: row.storeId ? String(row.storeId) : null,
        at: String(row.at || ""),
      };
    }
  }
  base.stays = Array.isArray(db.stays)
    ? db.stays.filter((row) => row && row.personId && row.storeId && row.from).slice(-500).map((row) => ({
      id: String(row.id || `${row.personId}-${row.from}`),
      personId: String(row.personId),
      storeId: String(row.storeId),
      from: String(row.from),
      to: String(row.to || ""),
      minutes: Math.max(0, Math.round(Number(row.minutes) || 0)),
    }))
    : [];
  base.beers = Array.isArray(db.beers)
    ? db.beers.filter((beer) => beer && beer.id && beer.name).map((beer) => ({
      id: String(beer.id).slice(0, 40),
      name: String(beer.name).slice(0, 40),
      days: clamp(Number(beer.days) || 30, 1, 180),
    }))
    : [];
  base.deliveries = {};
  const rawDeliveries = db.deliveries && typeof db.deliveries === "object" ? db.deliveries : {};
  for (const [date, ids] of Object.entries(rawDeliveries)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(ids)) continue;
    base.deliveries[date] = [...new Set(ids.map(String))];
  }
  base.deliveryQty = {};
  const rawQty = db.deliveryQty && typeof db.deliveryQty === "object" ? db.deliveryQty : {};
  for (const [date, book] of Object.entries(rawQty)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !book || typeof book !== "object" || Array.isArray(book)) continue;
    const clean = {};
    for (const [id, qty] of Object.entries(book)) {
      const count = Math.round(Number(qty));
      if (!id || !Number.isFinite(count) || count < 0) continue;
      clean[String(id)] = Math.min(9999, count);
    }
    if (Object.keys(clean).length) base.deliveryQty[date] = clean;
  }
  base.days = db.days && typeof db.days === "object" ? db.days : {};
  base.dayResets = {};
  if (db.dayResets && typeof db.dayResets === "object") {
    for (const [date, at] of Object.entries(db.dayResets)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && at) base.dayResets[date] = String(at);
    }
  }
  base.stores = mergeStoreLists(db.stores, []);
  base.removedStoreIds = [...new Set((Array.isArray(db.removedStoreIds) ? db.removedStoreIds : []).map(String).filter(Boolean))];
  base.rates = {};
  if (db.rates && typeof db.rates === "object" && !Array.isArray(db.rates)) {
    for (const [storeId, raw] of Object.entries(db.rates)) {
      const value = Number(String(raw).replace(",", "."));
      if (!storeId || !Number.isFinite(value)) continue;
      base.rates[String(storeId)] = Math.min(999999, Math.max(0, Math.round(value * 100) / 100));
    }
  }
  adoptStores(base.stores);
  applyRemovedStores(base.removedStoreIds);
  base.version = 1;
  return base;
}

function cleanMessages(list) {
  return Array.isArray(list)
    ? list.filter((message) => message && (message.role === "user" || message.role === "assistant") && message.content).slice(-30).map((message) => ({
      role: message.role,
      content: String(message.content).slice(0, 4000),
      at: message.at || "",
    }))
    : [];
}

export function chatThread(db) {
  const key = String(db?.settings?.personId || "");
  if (!key) return [];
  if (!db.chats || typeof db.chats !== "object" || Array.isArray(db.chats)) db.chats = {};
  if (!Array.isArray(db.chats[key])) db.chats[key] = [];
  return db.chats[key];
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function overrideFor(db, date) {
  if (!db.overrides[date]) db.overrides[date] = { pin: [], drop: [], order: [] };
  const item = db.overrides[date];
  item.pin = Array.isArray(item.pin) ? item.pin : [];
  item.drop = Array.isArray(item.drop) ? item.drop : [];
  item.order = Array.isArray(item.order) ? item.order : [];
  if (!item.routes || typeof item.routes !== "object") item.routes = {};
  return item;
}

export function exportPayload(db) {
  return JSON.stringify(db, null, 2);
}
