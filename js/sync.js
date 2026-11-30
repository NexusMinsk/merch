import { adoptStores, mergeStoreLists } from "./model.js";

/** Общая база для телефона руководителя и телефонов мерчей. Ключ модели на сервере, не здесь. */

function sharedSlice(db) {
  return {
    people: db.people || [],
    owners: db.owners || {},
    ownersUpdatedAt: db.ownersUpdatedAt || "",
    deliveries: db.deliveries || {},
    deliveryQty: db.deliveryQty || {},
    chats: db.chats || {},
    maxStops: db.settings?.maxStops,
    lowStock: db.settings?.lowStock,
    days: db.days || {},
    signals: db.signals || {},
    overrides: db.overrides || {},
    presence: db.presence || {},
    stays: db.stays || [],
    beers: db.beers || [],
    dayResets: db.dayResets || {},
    wipedAt: db.wipedAt || "",
    stores: db.stores || [],
  };
}

const SEEN_KEY = "merch.overrides.seen";

function readSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) || {}) : null;
  } catch {
    return null;
  }
}

function writeSeen(seen) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // без localStorage просто не помним
  }
}

function overrideSig(item) {
  if (!item || typeof item !== "object") return "";
  const { at, ...rest } = item;
  return JSON.stringify(rest);
}

/** Ручной маршрут, изменённый на этом телефоне, получает свежую отметку времени: так чужой старый
 * телефон его не перезапишет, а свежая правка Светланы дойдёт до мерча. */
export function stampOverrides(db) {
  const seen = readSeen();
  if (!seen) return; // первый запуск после обновления: ничего не считаем своей правкой
  const now = new Date().toISOString();
  for (const [date, item] of Object.entries(db.overrides || {})) {
    if (!item || typeof item !== "object") continue;
    if (overrideSig(item) !== seen[date]) item.at = now;
  }
}

function rememberOverrides(db) {
  const seen = {};
  for (const [date, item] of Object.entries(db.overrides || {})) seen[date] = overrideSig(item);
  writeSeen(seen);
}

function mergeOverrides(local, remote) {
  const out = { ...(remote || {}) };
  for (const [date, item] of Object.entries(local || {})) {
    const other = out[date];
    if (!other || String(item?.at || "") >= String(other?.at || "")) out[date] = item;
  }
  return out;
}

/** Общий вход в сервер: токен, таймаут и понятная ошибка. 401 — вернуться ко входу. */
export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export function authToken(db) {
  return String(db?.settings?.token || "");
}

export async function apiFetch(db, path, options = {}) {
  const base = serverBase(db);
  if (!base) throw new ApiError("Нет связи с сервером", 0, null);
  const headers = { ...(options.headers || {}) };
  if (options.body != null && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const token = authToken(db);
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeout || 20000) : null;
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body,
      signal: controller?.signal,
    });
  } catch (error) {
    const aborted = error?.name === "AbortError";
    throw new ApiError(aborted ? "Сервер слишком долго не отвечает" : "Сервер не ответил. Проверьте Wi-Fi и что сервер запущен.", 0, null);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (response.status === 401) {
    if (typeof window !== "undefined" && token) window.dispatchEvent(new CustomEvent("merch:unauthorized"));
    throw new ApiError("Нужно войти заново", 401, null);
  }
  return response;
}

function serverBase(db) {
  const base = String(db.settings?.apiBase || "").replace(/\/$/, "");
  if (base) return base;
  if (typeof location !== "undefined" && location.protocol.startsWith("http")) return location.origin;
  return "";
}

function mergePresence(local, remote) {
  const out = {};
  const ids = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const id of ids) {
    const left = local?.[id];
    const right = remote?.[id];
    if (!right) out[id] = left;
    else if (!left) out[id] = right;
    else out[id] = String(left.at || "") >= String(right.at || "") ? left : right;
  }
  return out;
}

function stopRank(stop) {
  if (stop?.status === "done" || stop?.visit) return 3;
  if (stop?.arrivedAt) return 2;
  if (stop?.status === "skipped") return 1;
  return 0;
}

function fresherStop(left, right) {
  const rank = stopRank(left) - stopRank(right);
  if (rank !== 0) return rank > 0 ? left : right;
  const leftAt = left?.finishedAt || left?.arrivedAt || "";
  const rightAt = right?.finishedAt || right?.arrivedAt || "";
  return leftAt >= rightAt ? left : right;
}

function mergeDays(local, remote) {
  const out = {};
  const dates = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const date of dates) {
    const left = local?.[date];
    const right = remote?.[date];
    if (!left) {
      out[date] = right;
      continue;
    }
    if (!right) {
      out[date] = left;
      continue;
    }
    const byId = new Map();
    for (const stop of right.stops || []) byId.set(stop.storeId, stop);
    for (const stop of left.stops || []) {
      const other = byId.get(stop.storeId);
      if (!other || fresherStop(stop, other) === stop) byId.set(stop.storeId, stop);
    }
    const remoteIds = new Set((right.stops || []).map((stop) => stop.storeId));
    const order = [];
    for (const stop of left.stops || []) {
      const pending = stop.status !== "done" && stop.status !== "skipped" && !stop.visit && !stop.arrivedAt;
      if (pending && !remoteIds.has(stop.storeId)) continue;
      order.push(stop.storeId);
    }
    for (const stop of right.stops || []) {
      if (!order.includes(stop.storeId)) order.push(stop.storeId);
    }
    out[date] = {
      ...right,
      ...left,
      status: left.status === "done" || right.status === "done" ? "done" : (left.status || right.status),
      stops: order.map((id) => byId.get(id)).filter(Boolean),
    };
  }
  return out;
}

function lastAt(list) {
  const last = Array.isArray(list) ? list[list.length - 1] : null;
  return last?.at || "";
}

function mergeChats(local, remote, legacy) {
  const out = {};
  const ids = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const id of ids) {
    const left = local?.[id];
    const right = remote?.[id];
    if (!right) out[id] = left;
    else if (!left) out[id] = right;
    else out[id] = lastAt(left) >= lastAt(right) ? left : right;
  }
  if (Array.isArray(legacy) && legacy.length && !out["m-jay7cvc2"]?.length) out["m-jay7cvc2"] = legacy;
  return out;
}

function mergeStays(local, remote) {
  const out = new Map();
  for (const row of [...(remote || []), ...(local || [])]) {
    if (!row?.id) continue;
    const prev = out.get(row.id);
    if (!prev) {
      out.set(row.id, row);
      continue;
    }
    const prevClosed = Boolean(prev.to);
    const nextClosed = Boolean(row.to);
    if (nextClosed && !prevClosed) out.set(row.id, row);
    else if (nextClosed === prevClosed && (row.minutes || 0) >= (prev.minutes || 0)) out.set(row.id, row);
  }
  return [...out.values()].slice(-500);
}

function mergeSignals(local, remote) {
  const out = {};
  const ids = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const id of ids) {
    const left = local?.[id];
    const right = remote?.[id];
    if (!left) out[id] = right;
    else if (!right) out[id] = left;
    else out[id] = (left.lastVisitDate || "") >= (right.lastVisitDate || "") ? left : right;
  }
  return out;
}

/** Светлана сбросила день: убираем его и на этом телефоне, если день не начат заново после сброса. */
function applyDayResets(db, remote) {
  if (!remote || typeof remote !== "object") return;
  if (!db.dayResets || typeof db.dayResets !== "object") db.dayResets = {};
  for (const [date, at] of Object.entries(remote)) {
    if (!at || String(at) <= String(db.dayResets[date] || "")) continue;
    db.dayResets[date] = String(at);
    const day = db.days?.[date];
    if (day && String(day.startedAt || "") > String(at)) continue;
    if (db.days) delete db.days[date];
    if (db.overrides) delete db.overrides[date];
    if (db.deliveries) delete db.deliveries[date];
    if (db.deliveryQty) delete db.deliveryQty[date];
  }
}

export function applyShared(db, payload) {
  if (!payload || typeof payload !== "object") return db;
  const remoteRev = Number(payload.rev) || 0;
  const remote = payload.shared || {};
  if (String(remote.wipedAt || "") > String(db.wipedAt || "")) {
    db.days = {};
    db.chats = {};
    db.signals = {};
    db.stays = [];
    db.presence = {};
    db.overrides = {};
    db.deliveries = {};
    db.deliveryQty = {};
    db.wipedAt = remote.wipedAt;
  }
  applyDayResets(db, remote.dayResets);
  adoptSharedStores(db, remote.stores);
  if (remoteRev > (db.sharedRev || 0)) {
    db.people = remote.people || db.people || [];
    adoptOwners(db, remote, true);
    db.deliveries = remote.deliveries || {};
    db.deliveryQty = remote.deliveryQty || {};
    db.chats = mergeChats(db.chats, remote.chats, remote.chat);
    if (remote.maxStops) db.settings.maxStops = remote.maxStops;
    if (typeof remote.lowStock === "number") db.settings.lowStock = remote.lowStock;
    if (Array.isArray(remote.beers)) db.beers = remote.beers;
    db.sharedRev = remoteRev;
  }
  db.presence = mergePresence(db.presence, remote.presence);
  db.stays = mergeStays(db.stays, remote.stays);
  db.days = mergeDays(db.days, remote.days);
  db.signals = mergeSignals(db.signals, remote.signals);
  stampOverrides(db);
  db.overrides = mergeOverrides(db.overrides, remote.overrides);
  return db;
}

/** Новые точки Светланы: список только растёт, сразу попадают в общий список магазинов. */
function adoptSharedStores(db, remoteStores) {
  if (!Array.isArray(remoteStores) || !remoteStores.length) return;
  db.stores = mergeStoreLists(db.stores, remoteStores);
  adoptStores(db.stores);
}

function adoptOwners(db, remote, serverRevWins) {
  const remoteOwners = remote?.owners && typeof remote.owners === "object" ? remote.owners : {};
  const remoteAt = String(remote?.ownersUpdatedAt || "");
  const localAt = String(db.ownersUpdatedAt || "");
  const remoteCount = Object.keys(remoteOwners).length;
  const localCount = Object.keys(db.owners || {}).length;
  if (remoteAt > localAt || (serverRevWins && localCount === 0 && remoteCount > 0 && remoteAt >= localAt)) {
    db.owners = remoteOwners;
    db.ownersUpdatedAt = remoteAt;
  }
}

export function takeServerState(db, saved, published) {
  if (!saved || typeof saved !== "object") return db;
  if (saved.rev) db.sharedRev = saved.rev;
  const shared = saved.shared;
  if (!shared || typeof shared !== "object") return db;
  adoptSharedStores(db, shared.stores);
  adoptOwners(db, shared, !published);
  if (published) {
    db.owners = shared.owners || {};
    db.ownersUpdatedAt = shared.ownersUpdatedAt || db.ownersUpdatedAt || "";
    if (shared.days) db.days = shared.days;
    if (shared.overrides) db.overrides = shared.overrides;
  }
  return db;
}

export async function pullShared(db) {
  const base = serverBase(db);
  if (!base || !authToken(db)) return db;
  const response = await apiFetch(db, "/api/state");
  if (!response.ok) throw new Error("Сервер не отдал базу");
  const payload = await response.json();
  applyShared(db, payload);
  rememberOverrides(db);
  return db;
}

let lastSaved = null;

/** Что сервер вернул на последнюю запись: по этому I.R.I.S. сверяет, принял ли он её правку. */
export function lastServerState() {
  return lastSaved;
}

export async function pushShared(db, options = {}) {
  const base = serverBase(db);
  if (!base || !authToken(db)) return db;
  const publish = Boolean(options.publishOwners);
  stampOverrides(db);
  const body = () => JSON.stringify({
    rev: db.sharedRev || 0,
    publishOwners: publish,
    publishDate: options.publishDate || "",
    shared: sharedSlice(db),
  });
  const send = () => apiFetch(db, "/api/state", { method: "PUT", body: body(), timeout: 25000 });
  let response = await send();
  for (let attempt = 0; response.status === 409 && attempt < 2; attempt += 1) {
    const payload = await response.json();
    applyShared(db, payload);
    response = await send();
  }
  if (response.status === 409) throw new Error("База на сервере разошлась");
  if (!response.ok) throw new Error("Сервер не принял базу");
  const saved = await response.json();
  takeServerState(db, saved, publish);
  rememberOverrides(db);
  lastSaved = saved;
  return db;
}

/** Живые обновления: сервер шлёт номер базы после каждой записи (/api/events, Server-Sent Events).
 * Само слияние не меняется: по сигналу телефон делает обычный pullShared. Если канал не работает,
 * остаётся обычный опрос сервера. */
const live = { source: null, key: "", up: false, retry: 0, timer: null, lastEventAt: 0 };

export function liveStatus() {
  return { up: live.up, lastEventAt: live.lastEventAt };
}

export function stopLive() {
  if (live.timer) clearTimeout(live.timer);
  live.timer = null;
  if (live.source) live.source.close();
  live.source = null;
  live.key = "";
  live.up = false;
}

/** Держать канал открытым, пока человек вошёл. Вызывать часто: лишнего соединения не будет. */
export function ensureLive(db, onRev) {
  const base = serverBase(db);
  const token = authToken(db);
  if (!db?.settings?.signedIn || !base || !token || typeof EventSource === "undefined") {
    if (live.source || live.timer) stopLive();
    return;
  }
  const key = `${base}|${token}`;
  if (live.key === key && (live.source || live.timer)) return;
  stopLive();
  live.key = key;
  const open = () => {
    live.timer = null;
    const source = new EventSource(`${base}/api/events?token=${encodeURIComponent(token)}`);
    live.source = source;
    source.addEventListener("open", () => {
      live.up = true;
      live.retry = 0;
    });
    source.addEventListener("rev", (event) => {
      live.up = true;
      live.lastEventAt = Date.now();
      let rev = 0;
      try {
        rev = Number(JSON.parse(event.data)?.rev) || 0;
      } catch {
        rev = 0;
      }
      onRev(rev);
    });
    source.addEventListener("logout", () => {
      stopLive();
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("merch:unauthorized"));
    });
    source.onerror = () => {
      live.up = false;
      // Обрыв сети EventSource переподключает сам. Закрытый канал (сервер перезапущен, 401) — пробуем позже.
      if (source.readyState === 2 && live.source === source) {
        live.source = null;
        live.retry = Math.min(live.retry + 1, 5);
        live.timer = setTimeout(open, Math.min(30000, 1500 * 2 ** live.retry));
      }
    };
  };
  open();
}
