/** Действия I.R.I.S., которые повторяют кнопки приложения: день, визит, маршрут, поставка, настройки.
 * Работают прямо с базой телефона. Права проверяются здесь и ещё раз на сервере. */

import {
  STORES, addDays, adoptStores, applyProposedRoute, assessStore, beersOf, findStores, haversine, orderLabel, personRoute,
  planDay, primaryReason, shelfLabel, storeById, storeLine, todayISO,
} from "./model.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function norm(value) {
  return String(value || "").trim().toLowerCase().replaceAll("ё", "е");
}

function isoOr(value, fallback) {
  return ISO.test(String(value || "")) ? String(value) : fallback;
}

function label(store) {
  return store ? `${store.chain}, ${storeLine(store)}` : "?";
}

function dist(left, right) {
  const rows = Array.from({ length: left.length + 1 }, () => Array(right.length + 1).fill(0));
  for (let i = 0; i <= left.length; i += 1) rows[i][0] = i;
  for (let j = 0; j <= right.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      rows[i][j] = left[i - 1] === right[j - 1] ? rows[i - 1][j - 1] : 1 + Math.min(rows[i - 1][j], rows[i][j - 1], rows[i - 1][j - 1]);
    }
  }
  return rows[left.length][right.length];
}

/** Один магазин по адресу, id или с опечаткой. */
export function pickStore(query) {
  const raw = String(query || "").trim();
  if (!raw) return { error: "Не назван магазин." };
  const byId = storeById(raw);
  if (byId) return { store: byId };
  const found = findStores(raw);
  if (found.length === 1) return { store: found[0] };
  if (found.length > 1) return { error: `Под «${raw}» несколько магазинов: ${found.map(label).join("; ")}. Уточните адрес.` };
  const numbers = new Set(norm(raw).match(/\d+/g) || []);
  const words = norm(raw).split(/[^a-zа-я0-9]+/i).filter((word) => word.length >= 5);
  let best = [];
  let bestDist = 3;
  for (const store of STORES) {
    const hayLine = norm(`${store.chain} ${store.address} ${store.place}`);
    const hayNumbers = new Set(hayLine.match(/\d+/g) || []);
    if (numbers.size && ![...numbers].some((num) => hayNumbers.has(num))) continue;
    const hay = hayLine.split(/[^a-zа-я0-9]+/i).filter((word) => word.length >= 5);
    if (!words.length || !hay.length) continue;
    const distance = Math.min(...words.map((word) => Math.min(...hay.map((part) => dist(word, part)))));
    if (distance < bestDist) {
      best = [store];
      bestDist = distance;
    } else if (distance === bestDist) best.push(store);
  }
  if (best.length === 1 && bestDist <= 2) return { store: best[0] };
  return { error: `Магазин не найден: «${raw}».` };
}

function people(db) {
  return Array.isArray(db.people) ? db.people : [];
}

function findBeer(db, query) {
  const q = norm(query);
  if (!q) return null;
  const beers = beersOf(db);
  return beers.find((beer) => norm(beer.name) === q || beer.id === query)
    || beers.find((beer) => norm(beer.name).includes(q) || q.includes(norm(beer.name)))
    || null;
}

function isMerch(db) {
  return db.settings?.door === "merch";
}

function me(db) {
  return db.settings?.personId || null;
}

function closeStay(db, personId, at, forget) {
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

function markPresence(db, phase, storeId, opts = {}) {
  const personId = me(db);
  if (!personId || !isMerch(db)) return;
  if (!db.presence || typeof db.presence !== "object") db.presence = {};
  if (!Array.isArray(db.stays)) db.stays = [];
  const prev = db.presence[personId] || {};
  const here = phase === "here";
  const at = new Date().toISOString();
  const open = db.stays.find((row) => row.personId === personId && !row.to);
  if (here) {
    if (!open || open.storeId !== storeId) {
      if (open) closeStay(db, personId, at, false);
      db.stays.push({ id: `${personId}-${at}`, personId, storeId, from: at, to: "", minutes: 0 });
    }
  } else {
    closeStay(db, personId, at, Boolean(opts.forget));
  }
  db.presence[personId] = {
    phase: here ? "here" : "free",
    storeId: here ? (storeId || null) : (opts.forget ? null : (storeId || prev.storeId || null)),
    at,
  };
}

function claimDay(db, day) {
  const personId = me(db);
  if (!day || !personId || !isMerch(db)) return;
  if (!day.personId) day.personId = personId;
  for (const stop of day.stops || []) {
    if (!stop.personId && db.owners?.[stop.storeId] === personId) stop.personId = personId;
  }
}

function myStop(db, date, storeId) {
  const day = db.days?.[date];
  return { day, stop: day?.stops?.find((item) => item.storeId === storeId) || null };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

/** Начать день: снимок для отмены и точки из маршрута. Второй мерч добавляет свои точки в уже начатый день. */
export function startDayIn(db, today) {
  const personId = me(db);
  const plan = planDay(today, db);
  const existing = db.days?.[today];
  if (existing) {
    const mine = (existing.stops || []).filter((stop) => stop.personId === personId || (!stop.personId && existing.personId === personId));
    if (mine.length) return { ok: false, text: "День уже начат." };
    if (!plan.stops.length) return { ok: false, text: "Маршрут на сегодня пустой. Сначала соберите маршрут." };
    existing.stops = (existing.stops || []).concat(plan.stops.map((stop) => ({ ...stop, personId, reasons: stop.reasons.slice() })));
    if (existing.status === "done") existing.status = "active";
    return { ok: true, text: `День начат, ${plan.stops.length} точек.` };
  }
  if (!plan.stops.length) return { ok: false, text: "Маршрут на сегодня пустой. Сначала соберите маршрут." };
  if (!db.days || typeof db.days !== "object") db.days = {};
  db.days[today] = {
    status: "active",
    personId,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    mode: plan.mode,
    snapshot: { signals: clone(db.signals), overrides: clone(db.overrides) },
    stops: plan.stops.map((stop) => ({ ...stop, personId, reasons: stop.reasons.slice() })),
  };
  return { ok: true, text: `День начат, ${plan.stops.length} точек.` };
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

const SHELF = { ok: "ok", норма: "ok", low: "low", мало: "low", empty: "empty", пусто: "empty", раскупили: "empty" };
const ORDER = { done: "done", сделан: "done", not_done: "not_done", "не сделан": "not_done", not_needed: "not_needed", "не нужен": "not_needed" };

function recordVisit(db, input, today) {
  const hit = pickStore(input.store);
  if (hit.error) return { ok: false, text: hit.error };
  const date = isoOr(input.date, today);
  const { day, stop } = myStop(db, date, hit.store.id);
  if (!day) return { ok: false, text: `День ${date} не начат. Сначала начните день.` };
  if (!stop) return { ok: false, text: `${label(hit.store)} нет в маршруте на ${date}. Сначала добавьте её в маршрут.` };
  if (stop.personId && stop.personId !== me(db)) return { ok: false, text: "Это точка другого мерчендайзера." };
  const shelf = SHELF[norm(input.shelf)];
  if (!shelf) return { ok: false, text: "Нужно, что на полке: норма, мало или раскупили." };
  const lots = [];
  for (const row of Array.isArray(input.lots) ? input.lots : []) {
    const beer = findBeer(db, row?.beer);
    const qty = Math.max(0, Math.min(9999, Math.round(Number(row?.qty) || 0)));
    if (!beer) return { ok: false, text: `Сорт «${row?.beer || ""}» не знаю. Сорта: ${beersOf(db).map((item) => item.name).join(", ") || "не заданы"}.` };
    if (!qty) continue;
    const until = isoOr(row?.until, addDays(date, beer.days));
    lots.push({ beerId: beer.id, qty, until, packed: date, manual: ISO.test(String(row?.until || "")) });
  }
  const defects = [];
  for (const row of Array.isArray(input.defects) ? input.defects : []) {
    const beer = findBeer(db, row?.beer);
    const qty = Math.max(0, Math.min(9999, Math.round(Number(row?.qty) || 0)));
    if (!beer) return { ok: false, text: `Сорт «${row?.beer || ""}» не знаю.` };
    if (qty) defects.push({ beerId: beer.id, qty });
  }
  let warehouseQty = null;
  if (lots.length) warehouseQty = lots.reduce((sum, row) => sum + row.qty, 0);
  else if (input.warehouse != null && input.warehouse !== "") warehouseQty = Math.max(0, Math.round(Number(input.warehouse) || 0));
  const orderStatus = ORDER[norm(input.orderStatus)] || null;
  if (shelf === "empty" && warehouseQty === 0 && !orderStatus) {
    return { ok: false, text: "Товара нет ни на полке, ни на складе. Нужно сказать, сделали ли заказ у товароведа." };
  }
  const visit = {
    shelf,
    warehouseQty,
    defectQty: defects.reduce((sum, row) => sum + row.qty, 0),
    defects,
    lots,
    defectDate: isoOr(input.defectDate, "") || (defects.length ? date : null),
    orderStatus,
    putOnShelf: Boolean(input.putOnShelf),
    note: String(input.note || "").trim().slice(0, 1000),
  };
  stop.visit = visit;
  stop.status = "done";
  stop.finishedAt = new Date().toISOString();
  stop.arrivedAt = stop.arrivedAt || stop.finishedAt;
  stop.personId = stop.personId || me(db);
  delete stop.draft;
  claimDay(db, day);
  markPresence(db, "free", hit.store.id);
  const prev = db.signals?.[hit.store.id];
  if (!db.signals || typeof db.signals !== "object") db.signals = {};
  if (!(prev?.lastVisitDate && prev.lastVisitDate > date)) db.signals[hit.store.id] = signalFromVisit(date, visit);
  const bits = [`полка: ${shelfLabel(shelf)}`];
  if (warehouseQty != null) bits.push(`склад ${warehouseQty}`);
  if (visit.defectQty) bits.push(`брак ${visit.defectQty}`);
  if (orderStatus) bits.push(orderLabel(orderStatus).toLowerCase());
  return { ok: true, text: `Визит ${label(hit.store)} сохранён: ${bits.join(", ")}. Фото с камеры добавляют в самой карточке визита.` };
}

function moveStop(db, input, today) {
  const hit = pickStore(input.store);
  if (hit.error) return { ok: false, text: hit.error };
  const date = isoOr(input.date, today);
  const day = db.days?.[date];
  const dir = input.direction === "up" ? -1 : input.direction === "down" ? 1 : 0;
  const position = Math.round(Number(input.position) || 0);
  const shift = (ids) => {
    const index = ids.indexOf(hit.store.id);
    if (index < 0) return null;
    let next = position > 0 ? position - 1 : index + dir;
    next = Math.max(0, Math.min(ids.length - 1, next));
    if (next === index) return ids;
    const out = ids.slice();
    out.splice(index, 1);
    out.splice(next, 0, hit.store.id);
    return out;
  };
  if (day) {
    const ids = day.stops.map((stop) => stop.storeId);
    const next = shift(ids);
    if (!next) return { ok: false, text: `${label(hit.store)} нет в маршруте на ${date}.` };
    const byId = new Map(day.stops.map((stop) => [stop.storeId, stop]));
    day.stops = next.map((id) => byId.get(id));
    return { ok: true, text: `${label(hit.store)} теперь ${next.indexOf(hit.store.id) + 1}-я.` };
  }
  const personId = me(db);
  const route = personRoute(db, personId, date).stops.map((stop) => stop.storeId);
  const next = shift(route);
  if (!next) return { ok: false, text: `${label(hit.store)} нет в маршруте на ${date}.` };
  if (!db.overrides || typeof db.overrides !== "object") db.overrides = {};
  const prev = db.overrides[date] || { pin: [], drop: [], order: [], routes: {} };
  db.overrides[date] = { ...prev, manual: true, owner: prev.owner || personId, order: next, pin: next, routes: { ...(prev.routes || {}), [personId]: next } };
  return { ok: true, text: `${label(hit.store)} теперь ${next.indexOf(hit.store.id) + 1}-я.` };
}

function storeInfo(db, input) {
  const hit = pickStore(input.store);
  if (hit.error) return { ok: false, text: hit.error };
  const store = hit.store;
  const owner = people(db).find((person) => person.id === db.owners?.[store.id])?.name || "не закреплён";
  const signal = db.signals?.[store.id] || null;
  const visits = [];
  for (const [date, day] of Object.entries(db.days || {}).sort(([a], [b]) => b.localeCompare(a))) {
    const stop = (day.stops || []).find((item) => item.storeId === store.id && item.visit);
    if (!stop) continue;
    const v = stop.visit;
    visits.push(`${date}: полка ${shelfLabel(v.shelf).toLowerCase()}${v.warehouseQty != null ? `, склад ${v.warehouseQty}` : ""}${v.defectQty ? `, брак ${v.defectQty}` : ""}${v.note ? `, «${v.note}»` : ""}`);
    if (visits.length >= 5) break;
  }
  const deliveries = Object.entries(db.deliveries || {}).filter(([, ids]) => (ids || []).includes(store.id)).map(([date]) => date).sort().slice(-3);
  return {
    ok: true,
    text: [
      `${label(store)}. Закреплён: ${owner}.${store.hint ? ` ${store.hint}` : ""}`,
      signal?.lastVisitDate ? `Последний визит ${signal.lastVisitDate}.` : "Визитов ещё не было.",
      signal?.defectDate ? `Брак отмечен с ${signal.defectDate}.` : "",
      deliveries.length ? `Поставки: ${deliveries.join(", ")}.` : "",
      visits.length ? `Визиты:\n${visits.join("\n")}` : "",
    ].filter(Boolean).join("\n"),
  };
}

function journal(db, input, today) {
  const from = isoOr(input.from, addDays(today, -7));
  const to = isoOr(input.to, today);
  const personId = isMerch(db) ? me(db) : (people(db).find((person) => norm(person.name).includes(norm(input.person)) && input.person)?.id || "");
  const lines = [];
  for (const [date, day] of Object.entries(db.days || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (date < from || date > to) continue;
    const stops = (day.stops || []).filter((stop) => !personId || stop.personId === personId || db.owners?.[stop.storeId] === personId);
    if (!stops.length) continue;
    const done = stops.filter((stop) => stop.status === "done");
    const skipped = stops.filter((stop) => stop.status === "skipped");
    const defect = done.filter((stop) => Number(stop.visit?.defectQty) > 0).map((stop) => label(storeById(stop.storeId)));
    lines.push(`${date}: ${day.status === "done" ? "закрыт" : "в работе"}, визитов ${done.length} из ${stops.length}${skipped.length ? `, пропусков ${skipped.length}` : ""}${defect.length ? `, брак: ${defect.join("; ")}` : ""}`);
  }
  return { ok: true, text: lines.join("\n") || `С ${from} по ${to} в журнале пусто.` };
}

const SCREENS = {
  sveta: "Главная", routes: "Маршруты", desk: "Люди и магазины", deliveries: "Поставки", settings: "Настройки",
  history: "Журнал", iris: "I.R.I.S.", guide: "Инструкция", today: "Сегодня", tomorrow: "Завтра", stores: "Точки",
};

export const ACTION_TOOLS = [
  ["start_day", "Мерч: начать рабочий день по собранному маршруту (кнопка «Начать работу»).", {}],
  ["finish_day", "Мерч: завершить день. Оставшиеся точки станут пропуском.", {}],
  ["cancel_day", "Мерч: отменить начало сегодняшнего дня, отметки за сегодня исчезнут. Только если человек прямо попросил; confirm=true.", { confirm: { type: "boolean" } }, ["confirm"]],
  ["reopen_day", "Мерч: снова открыть закрытый сегодняшний день.", {}],
  ["arrive", "Мерч: отметить «я на точке» в магазине из сегодняшнего маршрута.", { store: { type: "string" } }, ["store"]],
  ["cancel_arrival", "Мерч: снять отметку «я на точке».", { store: { type: "string" } }],
  ["skip_stop", "Мерч: пропустить точку сегодня.", { store: { type: "string" } }, ["store"]],
  ["record_visit", "Мерч: сохранить визит в магазине. shelf: ok|low|empty (норма, мало, раскупили) — обязательно. warehouse — бутылок на складе. lots — партии на складе по сортам, defects — брак по сортам. orderStatus: done|not_done|not_needed, обязателен если полка пустая и склад 0. Фото так не добавить.", {
    store: { type: "string" },
    date: { type: "string" },
    shelf: { type: "string", enum: ["ok", "low", "empty"] },
    warehouse: { type: "number" },
    lots: { type: "array", items: { type: "object", properties: { beer: { type: "string" }, qty: { type: "number" }, until: { type: "string" } } } },
    defects: { type: "array", items: { type: "object", properties: { beer: { type: "string" }, qty: { type: "number" } } } },
    defectDate: { type: "string" },
    orderStatus: { type: "string", enum: ["done", "not_done", "not_needed"] },
    putOnShelf: { type: "boolean" },
    note: { type: "string" },
  }, ["store", "shelf"]],
  ["move_stop", "Мерч: передвинуть точку в своём маршруте. direction up|down или position — номер места с 1.", { store: { type: "string" }, date: { type: "string" }, direction: { type: "string", enum: ["up", "down"] }, position: { type: "number" } }, ["store"]],
  ["rebuild_day", "Мерч: сбросить сегодняшний начатый день без отметок, чтобы маршрут собрался заново.", {}],
  ["remove_delivery", "Светлана: убрать магазин из поставки на дату.", { store: { type: "string" }, date: { type: "string" } }, ["store"]],
  ["set_start_store", "Точка старта маршрута на этом телефоне. Пусто — без точки старта.", { store: { type: "string" } }],
  ["set_defect_date", "Дата брака в карточке магазина. Пустая дата — снять.", { store: { type: "string" }, date: { type: "string" } }, ["store"]],
  ["reset_day", "Сбросить один день целиком: маршрут, отметки и поставку на дату. Только по прямой просьбе; confirm=true.", { date: { type: "string" }, confirm: { type: "boolean" } }, ["date", "confirm"]],
  ["reset_all_days", "Светлана: сбросить все дни, маршруты, отметки и поставки. Только по прямой просьбе; confirm=true.", { confirm: { type: "boolean" } }, ["confirm"]],
  ["store_info", "Карточка магазина: кто закреплён, последние визиты, брак, поставки.", { store: { type: "string" } }, ["store"]],
  ["journal", "Журнал по дням за период: визиты, пропуски, брак. person — имя (для Светланы).", { from: { type: "string" }, to: { type: "string" }, person: { type: "string" } }],
  ["open_screen", `Открыть экран приложения: ${Object.entries(SCREENS).map(([id, name]) => `${id} — ${name}`).join(", ")}.`, { screen: { type: "string", enum: Object.keys(SCREENS) } }, ["screen"]],
  ["export_copy", "Скачать резервную копию данных этого телефона в файл.", {}],
  ["add_store", "Светлана: добавить в программу новую точку (магазин). chain — сеть (Санта, Гиппо, Евроопт…), address — улица и номер дома, place — посёлок или деревня, если не Минск. Координаты не придумывай: lat/lon или map_link — только если Светлана сама их дала, иначе программа найдёт адрес на карте. Новая точка ни за кем не закреплена: закрепить — assign_store.", {
    chain: { type: "string" },
    address: { type: "string" },
    place: { type: "string" },
    lat: { type: "number" },
    lon: { type: "number" },
    map_link: { type: "string" },
  }, ["chain", "address"]],
].map(([name, description, properties, required]) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, ...(required ? { required } : {}) } },
}));

export const MERCH_ONLY = new Set(["start_day", "finish_day", "cancel_day", "reopen_day", "arrive", "cancel_arrival", "skip_stop", "record_visit", "move_stop", "rebuild_day"]);
export const LEAD_ONLY = new Set(["add_person", "assign_store", "assign_all", "release_store", "set_deliveries", "remove_delivery", "set_max_stops", "set_low_stock", "set_beer", "remove_beer", "reset_all_days", "reset_day", "add_store"]);
export const READ_ONLY = new Set(["brief", "list_stores", "list_people", "plan", "store_info", "journal", "open_screen", "export_copy"]);

/** Выполнить действие. Возвращает { ok, text } или null, если имя не отсюда. ui — мост к экрану (необязателен). */
export function runAction(db, name, input = {}, today = todayISO(), ui = null) {
  const lead = db.settings?.door === "svetlana";
  if (MERCH_ONLY.has(name) && !isMerch(db)) return { ok: false, text: "Это действие мерчендайзера в его телефоне: день, визиты и отметки ведёт он сам." };
  if (LEAD_ONLY.has(name) && !lead) return { ok: false, text: "Это делает Светлана." };
  if (name === "start_day") return startDayIn(db, today);
  if (name === "add_store") return addStore(db, input);
  if (name === "finish_day") {
    const day = db.days?.[today];
    if (!day) return { ok: false, text: "Сегодняшний день не начат." };
    if (day.status === "done") return { ok: false, text: "День уже закрыт." };
    let skipped = 0;
    for (const stop of day.stops || []) {
      if (stop.status === "pending" && (!stop.personId || stop.personId === me(db))) {
        stop.status = "skipped";
        skipped += 1;
      }
    }
    day.status = "done";
    day.finishedAt = new Date().toISOString();
    claimDay(db, day);
    markPresence(db, "free", null);
    return { ok: true, text: `День закрыт.${skipped ? ` Пропусков: ${skipped}.` : ""}` };
  }
  if (name === "cancel_day") {
    if (!input.confirm) return { ok: false, text: "Отмена дня стирает сегодняшние отметки. Нужна прямая просьба." };
    const day = db.days?.[today];
    if (!day) return { ok: false, text: "Сегодняшний день не начат." };
    if (day.snapshot?.signals) {
      db.signals = clone(day.snapshot.signals);
      db.overrides = clone(day.snapshot.overrides || {});
    }
    delete db.days[today];
    return { ok: true, text: "Начало дня отменено." };
  }
  if (name === "reopen_day") {
    const day = db.days?.[today];
    if (!day) return { ok: false, text: "Сегодняшнего дня нет." };
    if (day.status !== "done") return { ok: false, text: "День и так открыт." };
    day.status = "active";
    day.finishedAt = null;
    for (const stop of day.stops || []) if (stop.status === "skipped" && !stop.visit) stop.status = "pending";
    return { ok: true, text: "День снова открыт." };
  }
  if (name === "rebuild_day") {
    const day = db.days?.[today];
    if (!day) return { ok: false, text: "Сегодняшний день не начат, пересобирать нечего." };
    if ((day.stops || []).some((stop) => stop.visit || stop.arrivedAt || stop.status === "done")) return { ok: false, text: "В дне уже есть отметки. Пересобрать можно только пустой день." };
    delete db.days[today];
    return { ok: true, text: "Сегодняшний день сброшен, маршрут соберётся заново." };
  }
  if (name === "arrive" || name === "cancel_arrival" || name === "skip_stop") {
    let store = null;
    if (input.store) {
      const hit = pickStore(input.store);
      if (hit.error) return { ok: false, text: hit.error };
      store = hit.store;
    }
    const day = db.days?.[today];
    if (!day) return { ok: false, text: "Сегодняшний день не начат." };
    const stop = store
      ? day.stops.find((item) => item.storeId === store.id)
      : day.stops.find((item) => item.status === "pending" && item.arrivedAt && (!item.personId || item.personId === me(db)));
    if (!stop) return { ok: false, text: store ? `${label(store)} нет в сегодняшнем маршруте.` : "Отметки «я на точке» нет." };
    if (stop.personId && stop.personId !== me(db)) return { ok: false, text: "Это точка другого мерчендайзера." };
    const where = label(storeById(stop.storeId));
    if (name === "arrive") {
      if (stop.status !== "pending") return { ok: false, text: `${where}: визит уже ${stop.status === "done" ? "сохранён" : "пропущен"}.` };
      stop.arrivedAt = stop.arrivedAt || new Date().toISOString();
      stop.personId = stop.personId || me(db);
      claimDay(db, day);
      markPresence(db, "here", stop.storeId);
      return { ok: true, text: `Отметила: вы на точке ${where}.` };
    }
    if (name === "cancel_arrival") {
      if (stop.status === "pending") stop.arrivedAt = null;
      markPresence(db, "free", null, { forget: true });
      return { ok: true, text: `Отметка «на точке» ${where} снята.` };
    }
    if (stop.status === "done") return { ok: false, text: `${where}: визит уже сохранён, пропуском не сделать.` };
    stop.status = "skipped";
    stop.finishedAt = new Date().toISOString();
    delete stop.draft;
    markPresence(db, "free", stop.storeId);
    return { ok: true, text: `${where} пропущена.` };
  }
  if (name === "record_visit") return recordVisit(db, input, today);
  if (name === "move_stop") return moveStop(db, input, today);
  if (name === "remove_delivery") {
    const hit = pickStore(input.store);
    if (hit.error) return { ok: false, text: hit.error };
    const date = isoOr(input.date, today);
    const list = Array.isArray(db.deliveries?.[date]) ? db.deliveries[date] : [];
    if (!list.includes(hit.store.id)) return { ok: false, text: `${label(hit.store)} и так нет в поставке на ${date}.` };
    db.deliveries[date] = list.filter((id) => id !== hit.store.id);
    if (db.deliveryQty?.[date]) delete db.deliveryQty[date][hit.store.id];
    return { ok: true, text: `${label(hit.store)} убрана из поставки на ${date}.` };
  }
  if (name === "set_start_store") {
    if (!input.store) {
      db.settings.startStoreId = null;
      return { ok: true, text: "Точка старта убрана." };
    }
    const hit = pickStore(input.store);
    if (hit.error) return { ok: false, text: hit.error };
    db.settings.startStoreId = hit.store.id;
    return { ok: true, text: `Маршрут теперь начинается от ${label(hit.store)}.` };
  }
  if (name === "set_defect_date") {
    const hit = pickStore(input.store);
    if (hit.error) return { ok: false, text: hit.error };
    if (input.date && !ISO.test(String(input.date))) return { ok: false, text: "Дата нужна в виде ГГГГ-ММ-ДД." };
    if (!db.signals || typeof db.signals !== "object") db.signals = {};
    db.signals[hit.store.id] = { ...(db.signals[hit.store.id] || {}), defectDate: input.date || null, updatedAt: new Date().toISOString() };
    return { ok: true, text: input.date ? `${label(hit.store)}: брак с ${input.date}.` : `${label(hit.store)}: дата брака снята.` };
  }
  if (name === "reset_day") {
    if (!input.confirm) return { ok: false, text: "Сброс дня стирает маршрут и отметки. Нужна прямая просьба." };
    const date = isoOr(input.date, "");
    if (!date) return { ok: false, text: "Нужна дата дня." };
    if (!db.days?.[date] && !db.overrides?.[date] && !db.deliveries?.[date]) return { ok: false, text: `За ${date} сбрасывать нечего.` };
    if (db.days) delete db.days[date];
    if (!db.dayResets || typeof db.dayResets !== "object") db.dayResets = {};
    db.dayResets[date] = new Date().toISOString();
    if (db.deliveries) delete db.deliveries[date];
    if (db.deliveryQty) delete db.deliveryQty[date];
    if (db.overrides) delete db.overrides[date];
    return { ok: true, text: `День ${date} сброшен.` };
  }
  if (name === "reset_all_days") {
    if (!input.confirm) return { ok: false, text: "Сброс всех дней стирает все маршруты и отметки. Нужна прямая просьба." };
    db.wipedAt = new Date().toISOString();
    db.days = {};
    db.deliveries = {};
    db.deliveryQty = {};
    db.overrides = {};
    db.signals = {};
    return { ok: true, text: "Все дни сброшены." };
  }
  if (name === "store_info") return storeInfo(db, input);
  if (name === "journal") return journal(db, input, today);
  if (name === "open_screen") {
    if (!ui?.open) return { ok: false, text: "Экран отсюда не открыть." };
    const done = ui.open(String(input.screen || ""));
    return done ? { ok: true, text: `Открыла «${SCREENS[input.screen] || input.screen}».` } : { ok: false, text: "Этот экран для вашей роли недоступен." };
  }
  if (name === "export_copy") {
    if (!ui?.exportCopy) return { ok: false, text: "Копию отсюда не скачать: откройте Настройки." };
    ui.exportCopy();
    return { ok: true, text: "Скачиваю копию данных." };
  }
  return null;
}

/** Самопроверка маршрута после сборки: есть ли точки у человека на дату. */
export function routeCount(db, personId, date) {
  return personRoute(db, personId, date).stops.length;
}

export { applyProposedRoute, assessStore, primaryReason };


// ---------- новая точка ----------

const AREA = { latMin: 53.4, latMax: 54.4, lonMin: 26.9, lonMax: 28.6 };

function inArea(lat, lon) {
  return lat >= AREA.latMin && lat <= AREA.latMax && lon >= AREA.lonMin && lon <= AREA.lonMax;
}

function addressKey(value) {
  return norm(value)
    .replace(/\b(ул|улица|пр|пр-т|проспект|пер|переулок|д|дом|просп|бульв|б-р|тракт|шоссе)\b\.?/g, " ")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
}

/** Координаты из ссылки Яндекс или Google Карт. Яндекс пишет «долгота,широта», Google — «широта,долгота». */
export function coordsFromLink(link) {
  const text = decodeURIComponent(String(link || ""));
  if (!text) return null;
  const pair = (a, b) => {
    const x = Number(a);
    const y = Number(b);
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };
  let hit = text.match(/[?&](?:pt|ll|whatshere\[point\])=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (hit && /yandex|ya\.ru/.test(text)) {
    const p = pair(hit[1], hit[2]);
    return p ? { lat: p[1], lon: p[0] } : null;
  }
  hit = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || text.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (hit) {
    const p = pair(hit[1], hit[2]);
    return p ? { lat: p[0], lon: p[1] } : null;
  }
  hit = text.match(/(-?\d{2}\.\d{3,})\s*[, ]\s*(-?\d{2}\.\d{3,})/);
  if (hit) {
    const p = pair(hit[1], hit[2]);
    if (!p) return null;
    return p[0] > p[1] ? { lat: p[0], lon: p[1] } : { lat: p[1], lon: p[0] };
  }
  return null;
}

/** Ответ карты → одна точка, несколько разных мест или ничего. Ближе 300 м считаем одним местом. */
export function pickGeocode(results) {
  const rows = (Array.isArray(results) ? results : [])
    .map((row) => ({ lat: Number(row?.lat), lon: Number(row?.lon), name: String(row?.name || "") }))
    .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon) && inArea(row.lat, row.lon));
  if (!rows.length) return { status: "none" };
  const places = [];
  for (const row of rows) {
    if (!places.some((place) => haversine(place, row) < 0.3)) places.push(row);
  }
  if (places.length === 1) return { status: "ok", lat: places[0].lat, lon: places[0].lon, name: places[0].name };
  return { status: "ambiguous", options: places.slice(0, 4) };
}

function addStore(db, input) {
  const chain = String(input.chain || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const address = String(input.address || "").trim().replace(/\s+/g, " ").replace(/^(ул\.?|улица)\s+/i, "").slice(0, 80);
  const place = String(input.place || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!chain) return { ok: false, text: "НЕ ВЫПОЛНЕНО. Нужна сеть магазина (Санта, Гиппо, Евроопт…)." };
  if (!address) return { ok: false, text: "НЕ ВЫПОЛНЕНО. Нужен адрес: улица и номер дома." };
  if (!/\d/.test(address)) return { ok: false, text: `НЕ ВЫПОЛНЕНО. В адресе «${address}» нет номера дома. Уточните дом.` };
  const key = addressKey(address);
  const placeKey = addressKey(place);
  const same = STORES.find((store) => norm(store.chain) === norm(chain) && addressKey(store.address) === key && addressKey(store.place) === placeKey);
  if (same) return { ok: false, text: `НЕ ВЫПОЛНЕНО. Такая точка уже есть: ${label(same)}. Новую не добавляла.` };
  let coords = null;
  const fromLink = input.map_link ? coordsFromLink(input.map_link) : null;
  if (input.map_link && !fromLink) return { ok: false, text: "НЕ ВЫПОЛНЕНО. Из ссылки на карту не получилось достать координаты. Пришлите ссылку с точкой или сами координаты." };
  if (fromLink) coords = { ...fromLink, source: "ссылка на карту" };
  else if (Number.isFinite(Number(input.lat)) && Number.isFinite(Number(input.lon)) && input.lat !== "" && input.lon !== "" && input.lat != null && input.lon != null) {
    coords = { lat: Number(input.lat), lon: Number(input.lon), source: "координаты от Светланы" };
  } else if (input._geocode?.status === "ok") {
    coords = { lat: input._geocode.lat, lon: input._geocode.lon, source: "найдено на карте" };
  } else if (input._geocode?.status === "ambiguous") {
    const options = input._geocode.options.map((row, index) => `${index + 1}) ${row.name || `${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}`}`).join("\n");
    return { ok: false, text: `НЕ ВЫПОЛНЕНО. На карте несколько мест с адресом «${address}»:\n${options}\nУточните посёлок или пришлите ссылку на точку в Яндекс Картах. Ничего не добавляла.` };
  } else if (input._geocode?.status === "error") {
    return { ok: false, text: `НЕ ВЫПОЛНЕНО. Карта сейчас не отвечает (${input._geocode.message || "нет связи"}). Пришлите ссылку на точку в Яндекс Картах или координаты. Ничего не добавляла.` };
  } else {
    return { ok: false, text: `НЕ ВЫПОЛНЕНО. Не нашла «${chain}, ${address}${place ? `, ${place}` : ""}» на карте. Пришлите ссылку на точку в Яндекс Картах или координаты. Ничего не добавляла.` };
  }
  if (!inArea(coords.lat, coords.lon)) return { ok: false, text: `НЕ ВЫПОЛНЕНО. Координаты ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)} далеко от Минска. Проверьте адрес или ссылку.` };
  const near = STORES.find((store) => norm(store.chain) === norm(chain) && haversine(store, coords) < 0.05);
  if (near) return { ok: false, text: `НЕ ВЫПОЛНЕНО. В этом месте уже есть ${label(near)} (меньше 50 м). Если это другой магазин, уточните адрес.` };
  let id = `s-${Date.now().toString(36)}`;
  while (STORES.some((store) => store.id === id)) id = `${id}x`;
  const store = {
    id,
    chain,
    address,
    place,
    maps: place ? `${chain}, ${place}, ${address}` : `${chain}, ${address}, Минск`,
    lat: Math.round(coords.lat * 1e6) / 1e6,
    lon: Math.round(coords.lon * 1e6) / 1e6,
    addedAt: new Date().toISOString(),
    addedBy: me(db) || "",
  };
  db.stores = (Array.isArray(db.stores) ? db.stores : []).concat([store]);
  adoptStores([store]);
  return {
    ok: true,
    text: `Добавила точку: ${label(store)} (${coords.source}: ${store.lat.toFixed(5)}, ${store.lon.toFixed(5)}). Она пока свободная — скажите, за кем её закрепить.`,
  };
}
