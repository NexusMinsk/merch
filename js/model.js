/** merch — точки и сборка маршрута.
 *  День брака идёт первым.
 *  Потом точки, где пиво лежит на складе и не стоит на полке: его надо выставить, пока не кончился срок.
 *  Дальше — пустые полки, ноль на складе, контроль. Поставка сегодня — только если точек мало.
 *  Внутри группы точки стоят так, чтобы меньше петлять по Минску.
 */

export const MINSK_CENTER = { lat: 53.9023, lon: 27.5619 };

export const STORES = [
  { id: "gippo-nekrasova", chain: "Гиппо", address: "Некрасова 3А", place: "", maps: "Гиппо, ул. Некрасова 3А, Минск", hint: "На картах это ул. Некрасова, 3А.", lat: 53.93012, lon: 27.595881 },
  { id: "santa-makayonka", chain: "Санта", address: "Макаёнка 11", place: "", maps: "Санта, ул. Макаёнка 11, Минск", lat: 53.921417, lon: 27.628248 },
  { id: "santa-kalinovskogo", chain: "Санта", address: "Калиновского 55", place: "", maps: "Санта, ул. Калиновского 55, Минск", lat: 53.947314, lon: 27.629512 },
  { id: "santa-slavinskogo", chain: "Санта", address: "Славинского 45", place: "", maps: "Санта, ул. Славинского 45, Минск", lat: 53.938773, lon: 27.64203 },
  { id: "santa-tolbukhina", chain: "Санта", address: "Толбухина 4", place: "", maps: "Санта, ул. Толбухина 4, Минск", lat: 53.92698, lon: 27.613994 },
  { id: "green-pobediteley", chain: "Грин", address: "Победителей 84", place: "", maps: "Грин, пр-т Победителей 84, Минск", lat: 53.937874, lon: 27.485292 },
  { id: "santa-kamennogorskaya", chain: "Санта", address: "Каменногорская 8", place: "", maps: "Санта, ул. Каменногорская 8, Минск", lat: 53.912034, lon: 27.416725 },
  { id: "gippo-partizansky", chain: "Гиппо", address: "Партизанский 79", place: "", maps: "Гиппо, пр-т Партизанский 79, Минск", lat: 53.876342, lon: 27.625826 },
  { id: "gippo-pobediteley", chain: "Гиппо", address: "Победителей 9", place: "", maps: "Гиппо, пр-т Победителей 9, Минск", lat: 53.908456, lon: 27.548499 },
  { id: "almi-partizansky", chain: "Алми", address: "Партизанский 19А", place: "", maps: "Алми, пр-т Партизанский 19А, Минск", lat: 53.884111, lon: 27.59295 },
  { id: "santa-partizansky-106", chain: "Санта", address: "Партизанский 106", place: "", maps: "Санта, пр-т Партизанский 106, Минск", lat: 53.868047, lon: 27.649835 },
  { id: "santa-partizansky-48", chain: "Санта", address: "Партизанский 48", place: "", maps: "Санта, пр-т Партизанский 48, Минск", lat: 53.874845, lon: 27.624732 },
  { id: "gippo-gorodetskaya", chain: "Гиппо", address: "Городецкая 30", place: "", maps: "Гиппо, ул. Городецкая 30, Минск", lat: 53.947689, lon: 27.678211 },
  { id: "santa-russiyanova", chain: "Санта", address: "Руссиянова 36", place: "", maps: "Санта, ул. Руссиянова 36, Минск", lat: 53.93588, lon: 27.688734 },
  { id: "santa-nezavisimosti", chain: "Санта", address: "Независимости 179", place: "", maps: "Санта, пр-т Независимости 179, Минск", lat: 53.946287, lon: 27.68853 },
  { id: "evroopt-nikiforova", chain: "Евроопт", address: "Никифорова 51", place: "", maps: "Евроопт, ул. Никифорова 51, Минск", lat: 53.942433, lon: 27.698273 },
  { id: "evroopt-lozhinskaya", chain: "Евроопт", address: "Ложинская 22", place: "", maps: "Евроопт, ул. Ложинская 22, Минск", lat: 53.951786, lon: 27.681514 },
  { id: "santa-valeryanovo", chain: "Санта", address: "Логойская 5А", place: "Валерьяново", maps: "Санта, д. Валерьяново, ул. Логойская 5А", lat: 53.969426, lon: 27.648114 },
  { id: "evroopt-borovlyany", chain: "Евроопт", address: "40 лет Победы 43", place: "Боровляны", maps: "Евроопт, д. Боровляны, ул. 40 лет Победы 43", hint: "Боровлянский с/с, 43 — это ул. 40 лет Победы, 43.", lat: 53.988666, lon: 27.676057 },
  { id: "km9", chain: "Санта", address: "9-й км", place: "Московское шоссе", maps: "Санта, Московское шоссе, 9-й километр, 4А", hint: "На картах это Санта на 9-м километре, дом 4А.", lat: 53.964035, lon: 27.741099 },
  { id: "kolodishchi", chain: "Санта", address: "Энтузиастов 2", place: "Колодищи", maps: "Санта, аг. Колодищи, ул. Энтузиастов 2", hint: "На картах это Санта, ул. Энтузиастов, 2.", lat: 53.918779, lon: 27.752712 },
  { id: "santa-ilimskaya", chain: "Санта", address: "Илимская 27", place: "", maps: "Санта, ул. Илимская 27, Минск", lat: 53.891492, lon: 27.683512 },
  { id: "santa-nesterova", chain: "Санта", address: "Нестерова 58", place: "", maps: "Санта, ул. Нестерова 58, Минск", lat: 53.883868, lon: 27.685071 },
];

/** Встроенные точки. Новые точки Светланы лежат в общей базе (shared.stores) и дописываются в STORES. */
const BUILTIN_STORE_IDS = new Set(STORES.map((store) => store.id));

export function isBuiltinStore(id) {
  return BUILTIN_STORE_IDS.has(id);
}

/** Точка из общей базы: id, сеть, адрес и координаты обязательны. Иначе маршрут не посчитать. */
export function cleanStore(row) {
  if (!row || typeof row !== "object") return null;
  const id = String(row.id || "").trim().slice(0, 60);
  const chain = String(row.chain || "").trim().slice(0, 40);
  const address = String(row.address || "").trim().slice(0, 80);
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!id || !chain || !address || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const out = { id, chain, address, place: String(row.place || "").trim().slice(0, 60), maps: String(row.maps || "").trim().slice(0, 160), lat, lon };
  for (const key of ["hint", "addedAt", "addedBy"]) if (row[key]) out[key] = String(row[key]).slice(0, 160);
  return out;
}

/** Дописать новые точки в общий список. Встроенные и уже известные не трогаем. Возвращает, сколько добавлено. */
export function adoptStores(list) {
  let added = 0;
  for (const row of Array.isArray(list) ? list : []) {
    const store = cleanStore(row);
    if (!store || STORES.some((item) => item.id === store.id)) continue;
    STORES.push(store);
    added += 1;
  }
  return added;
}

/** Локальный каталог Pages: спрятать удалённые id из STORES (после перезагрузки builtins снова в модуле). */
export function applyRemovedStores(removedIds) {
  const removed = new Set((Array.isArray(removedIds) ? removedIds : []).map(String).filter(Boolean));
  if (!removed.size) return 0;
  let cut = 0;
  for (let i = STORES.length - 1; i >= 0; i -= 1) {
    if (!removed.has(STORES[i].id)) continue;
    STORES.splice(i, 1);
    cut += 1;
  }
  return cut;
}

/** Объединить два списка новых точек по id: первая запись остаётся. */
export function mergeStoreLists(left, right) {
  const out = new Map();
  for (const row of [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])]) {
    const store = cleanStore(row);
    if (store && !out.has(store.id)) out.set(store.id, store);
  }
  return [...out.values()];
}

export const CHAINS = ["Гиппо", "Санта", "Грин", "Алми", "Евроопт"];

export const WARN_DAYS = 5;

const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MONTHS_NOM = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];

export function storeById(id) {
  return STORES.find((store) => store.id === id) || null;
}

export function currentPerson(db) {
  const people = Array.isArray(db?.people) ? db.people : [];
  return people.find((person) => person.id === db?.settings?.personId) || null;
}

/** Маршрут мерча — только его магазины. Общий список без роли не режем: им пользуется закрепление. */
export function scopeStores(db) {
  if (db?.settings?.door === "merch") {
    const id = db.settings.personId;
    return STORES.filter((store) => db?.owners?.[store.id] === id);
  }
  return STORES;
}

function stopsFor(day, personId) {
  const stops = day?.stops || [];
  const own = stops.filter((stop) => stop.personId === personId);
  if (own.length) return own;
  if (day?.personId === personId) return stops;
  return [];
}

/** Где мерчендайзер сейчас. Без геолокации: день, «я на точке» и маршрут. */
export function whereNow(db, date) {
  const merches = (Array.isArray(db?.people) ? db.people : []).filter((person) => person.role !== "lead");
  const day = db?.days?.[date] || null;
  return merches.map((person) => {
    const stops = stopsFor(day, person.id);
    const arrived = stops
      .filter((stop) => stop.status === "pending" && stop.arrivedAt)
      .sort((a, b) => String(a.arrivedAt).localeCompare(String(b.arrivedAt)));
    const current = arrived[arrived.length - 1];
    if (current) {
      return { person, phase: "here", store: storeById(current.storeId), index: stops.indexOf(current) + 1 };
    }
    const mark = db?.presence?.[person.id];
    if (mark?.phase === "here" && String(mark.at || "").slice(0, 10) === date && mark.storeId) {
      const index = stops.findIndex((stop) => stop.storeId === mark.storeId);
      return { person, phase: "here", store: storeById(mark.storeId), index: index + 1 };
    }
    const started = Boolean(stops.length) && (day?.status === "active" || day?.startedAt);
    if (day?.status === "done" && stops.length) {
      return { person, phase: "done", store: null, index: 0 };
    }
    if (started) {
      const next = stops.find((stop) => stop.status === "pending" && !stop.arrivedAt);
      if (next) {
        return { person, phase: "road", store: storeById(next.storeId), index: stops.indexOf(next) + 1 };
      }
      return { person, phase: "done", store: null, index: 0 };
    }
    return { person, phase: "idle", store: null, index: 0 };
  });
}

export function personRoute(db, personId, date) {
  const scoped = {
    ...db,
    settings: { ...(db.settings || {}), door: "merch", personId },
  };
  const plan = planDay(date, scoped);
  const ownedIds = Object.entries(db?.owners || {}).filter(([, id]) => id === personId).map(([storeId]) => storeId);
  const dropped = new Set(db?.overrides?.[date]?.drop || []);
  const saved = (db?.days?.[date]?.stops || []).filter((stop) => ownedIds.includes(stop.storeId) && !(dropped.has(stop.storeId) && stop.status !== "done" && !stop.visit));
  return {
    owned: ownedIds.length,
    started: saved.length > 0,
    stops: saved.length ? saved : (plan.stops || []),
  };
}

export function findStores(query) {
  const text = String(query || "").trim().toLowerCase().replaceAll("ё", "е");
  if (!text) return [];
  const skip = new Set(["ул", "улица", "пр", "проспект", "пер", "переулок", "дом", "корп", "корпус", "магазин", "точка", "сеть"]);
  // «9-й км», «9 км», «9км» — целая фраза в адресе важнее отдельных цифр
  const phrase = text.replace(/\s+/g, " ").replace(/(\d)\s*-?\s*й?\s*км(?![а-я])/, "$1-й км");
  const whole = STORES.filter((store) => `${store.chain} ${store.address} ${store.place}`.toLowerCase().replaceAll("ё", "е").includes(phrase));
  if (whole.length === 1) return whole;
  const words = text.split(/[^a-zа-я0-9]+/i).filter((word) => (word.length > 2 || /^\d+$/.test(word) || word === "км") && !skip.has(word));
  if (!words.length) return [];
  return STORES.filter((store) => {
    const hay = `${store.chain} ${store.address} ${store.place} ${store.maps}`.toLowerCase().replaceAll("ё", "е");
    return words.every((word) => hay.includes(word));
  });
}

export function storeLine(store) {
  return store.place ? `${store.address} · ${store.place}` : store.address;
}

export function todayISO(now = new Date()) {
  return isoFromDate(now);
}

export function isoFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, days) {
  const date = parseISO(iso);
  date.setDate(date.getDate() + days);
  return isoFromDate(date);
}

export function daysBetween(fromISO, toISO) {
  const ms = parseISO(toISO) - parseISO(fromISO);
  return Math.round(ms / 86400000);
}

export function prettyDate(iso, { weekday = true } = {}) {
  const date = parseISO(iso);
  const body = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  if (!weekday) return body;
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${body}`;
}

export function longDate(iso) {
  const date = parseISO(iso);
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Эти точки ездим через день: если вчера уже были, сегодня в маршрут не ставим. */
export const EVERY_OTHER_DAY = ["km9", "santa-partizansky-106"];

export const REASONS = {
  defect: { label: "Много брака", tone: "alert" },
  expiry: { label: "Срок пива", tone: "alert" },
  delivery: { label: "Выставить поставку", tone: "delivery" },
  deliveryHint: { label: "Поставка сегодня", tone: "warn" },
  stockout: { label: "Нет товара", tone: "alert" },
  emptyShelf: { label: "Полка пустая", tone: "warn" },
  backstock: { label: "Выставить со склада", tone: "warn" },
  lowStock: { label: "Мало на складе", tone: "warn" },
  orderCheck: { label: "Проверить заказ", tone: "info" },
  control: { label: "Контроль", tone: "calm" },
  pin: { label: "Добавили сами", tone: "info" },
  everyOther: { label: "Через день", tone: "info" },
};

const REASON_ORDER = ["defect", "delivery", "deliveryHint", "expiry", "backstock", "stockout", "emptyShelf", "lowStock", "orderCheck", "pin", "everyOther", "control"];

export function primaryReason(reasons) {
  return REASON_ORDER.find((key) => reasons.includes(key)) || "control";
}

export function beersOf(db) {
  const rows = Array.isArray(db?.beers) ? db.beers : [];
  return rows.filter((beer) => beer && beer.id && beer.name).map((beer) => ({
    id: String(beer.id),
    name: String(beer.name).slice(0, 40),
    days: Math.min(180, Math.max(1, Math.round(Number(beer.days) || 1))),
  }));
}

export function beerName(beers, id) {
  const found = (beers || []).find((beer) => beer.id === id);
  if (found) return found.name;
  return String(id || "сорт").replace(/^custom:/, "") || "сорт";
}

export function defectLines(source) {
  if (!source || !Array.isArray(source.defects)) return [];
  return source.defects
    .map((row) => ({
      beerId: String(row?.beerId || ""),
      qty: Math.max(0, Math.round(Number(row?.qty) || 0)),
    }))
    .filter((row) => row.beerId && row.qty > 0);
}

export function defectTotal(source) {
  const lines = defectLines(source);
  if (lines.length) return lines.reduce((sum, row) => sum + row.qty, 0);
  return Math.max(0, Math.round(Number(source?.defectQty) || 0));
}

export function defectText(source, beers) {
  const lines = defectLines(source);
  if (!lines.length) {
    const total = Math.max(0, Math.round(Number(source?.defectQty) || 0));
    return total ? `${total} шт` : "0";
  }
  return lines.map((row) => `${beerName(beers, row.beerId)} ${row.qty}`).join(", ");
}

function beersFrom(settings) {
  return Array.isArray(settings?.beers) ? settings.beers : [];
}

export function lotUntil(lot, beer) {
  if (lot?.manual && /^\d{4}-\d{2}-\d{2}$/.test(lot.until || "")) return lot.until;
  if (lot?.packed && beer) return addDays(lot.packed, beer.days);
  return /^\d{4}-\d{2}-\d{2}$/.test(lot?.until || "") ? lot.until : "";
}

export function openLots(signal, date, beers = []) {
  const lots = Array.isArray(signal?.lots) ? signal.lots : [];
  return lots.map((lot) => {
    const beer = (beers || []).find((item) => item.id === lot?.beerId);
    const qty = Math.max(0, Math.round(Number(lot?.qty) || 0));
    const until = lotUntil(lot, beer);
    const left = until ? daysBetween(date, until) : null;
    return {
      beerId: String(lot?.beerId || ""),
      name: beer?.name || beerName(beers, lot?.beerId),
      qty,
      until,
      left,
    };
  }).filter((lot) => lot.qty > 0 && lot.until && lot.left != null);
}

export function soonestLot(signal, date, beers = []) {
  const lots = openLots(signal, date, beers).filter((lot) => lot.left <= WARN_DAYS);
  if (!lots.length) return null;
  return lots.slice().sort((a, b) => a.left - b.left || b.qty - a.qty)[0];
}

export function dueDelivery(storeId, date, deliveries, signal) {
  const book = deliveries || {};
  const dates = Object.keys(book)
    .filter((day) => Array.isArray(book[day]) && book[day].includes(storeId) && addDays(day, 1) <= date)
    .sort();
  if (dates.length === 0) return null;
  const latest = dates[dates.length - 1];
  const lastVisit = signal?.lastVisitDate || null;
  if (lastVisit && lastVisit > latest) return null;
  return latest;
}

export function assessStore(store, signal, date, settings) {
  const info = signal || {};
  const reasons = [];
  let score = 0;
  const lastVisit = info.lastVisitDate || null;
  const daysSince = lastVisit ? daysBetween(lastVisit, date) : null;

  if (info.defectDate && info.defectDate <= date && (!lastVisit || lastVisit < info.defectDate)) {
    reasons.push("defect");
    score += 10000;
    if (info.defectDate < date) score += 500;
  }

  const deliveryOn = dueDelivery(store.id, date, settings.deliveries, info);
  if (deliveryOn) {
    reasons.push("delivery");
    score += 8000;
    if (addDays(deliveryOn, 1) < date) score += 400;
  }

  const shelf = info.shelf || null;
  const warehouse = info.warehouseQty;
  const hasWarehouse = typeof warehouse === "number";

  const onShelf = shelf === "ok";
  const backstock = hasWarehouse && warehouse > 0 && !onShelf && (shelf === "empty" || shelf === "low");

  if (shelf === "empty" && hasWarehouse && warehouse === 0) {
    reasons.push("stockout");
    score += 5000;
    if (info.orderStatus === "not_done") score += 700;
  } else if (shelf === "empty") {
    reasons.push("emptyShelf");
    score += 3400;
  } else if (shelf === "low") {
    score += 500;
  }

  if (backstock) {
    reasons.push("backstock");
    score += 4600 + Math.min(warehouse, 80) * 20;
  } else if (hasWarehouse && warehouse <= settings.lowStock && !reasons.includes("stockout")) {
    reasons.push("lowStock");
    score += 700 + (settings.lowStock - warehouse) * 35;
  }

  if (info.orderStatus === "done" && (shelf === "empty" || shelf === "low")) {
    reasons.push("orderCheck");
    score += 1800;
  }

  const lot = soonestLot(info, date, beersFrom(settings));
  if (lot) {
    reasons.push("expiry");
    const late = Math.min(WARN_DAYS, Math.max(0, WARN_DAYS - lot.left));
    score += Math.min(9600, 8200 + late * 200 + (lot.left < 0 ? 400 : 0));
  }

  const controlDays = daysSince == null ? 9 : Math.min(daysSince, 14);
  score += controlDays * 70;
  if (reasons.length === 0) reasons.push("control");

  return {
    store,
    storeId: store.id,
    lat: store.lat,
    lon: store.lon,
    reasons,
    primary: primaryReason(reasons),
    score,
    daysSince,
    tier: REASON_ORDER.indexOf(primaryReason(reasons)),
    deliveryOn: deliveryOn || null,
  };
}

export function haversine(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function nearestNeighbor(points, start) {
  const left = points.slice();
  const route = [];
  let cursor = start;
  while (left.length) {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < left.length; i += 1) {
      const distance = haversine(cursor, left[i]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    cursor = left.splice(best, 1)[0];
    route.push(cursor);
  }
  return route;
}

function twoOpt(route, start) {
  const path = route.slice();
  let guard = 0;
  let improved = true;
  while (improved && guard < 80) {
    improved = false;
    guard += 1;
    for (let i = 0; i < path.length - 1; i += 1) {
      for (let k = i + 1; k < path.length; k += 1) {
        const prev = i === 0 ? start : path[i - 1];
        const next = k + 1 < path.length ? path[k + 1] : null;
        const before = haversine(prev, path[i]) + (next ? haversine(path[k], next) : 0);
        const after = haversine(prev, path[k]) + (next ? haversine(path[i], next) : 0);
        if (after + 0.0001 < before) {
          const reversed = path.slice(i, k + 1).reverse();
          path.splice(i, reversed.length, ...reversed);
          improved = true;
          i = path.length;
          break;
        }
      }
    }
  }
  return path;
}

export function startPoint(settings) {
  if (settings.startStoreId) {
    const store = storeById(settings.startStoreId);
    if (store) return store;
  }
  return MINSK_CENTER;
}

function arrange(chosen, start) {
  const defects = chosen.filter((item) => item.reasons.includes("defect"));
  const delivery = chosen.filter((item) => !item.reasons.includes("defect") && item.reasons.includes("delivery"));
  const neverVisited = chosen.filter((item) => !item.reasons.includes("defect") && !item.reasons.includes("delivery") && item.daysSince == null);
  const rest = chosen.filter((item) => !item.reasons.includes("defect") && !item.reasons.includes("delivery") && item.daysSince != null);
  const defectPath = defects.length ? twoOpt(nearestNeighbor(defects, start), start) : [];
  let anchor = defectPath.length ? defectPath[defectPath.length - 1].store : start;
  const deliveryPath = delivery.length ? twoOpt(nearestNeighbor(delivery, anchor), anchor) : [];
  anchor = deliveryPath.length ? deliveryPath[deliveryPath.length - 1].store : anchor;
  const restPath = rest.length ? twoOpt(nearestNeighbor(rest, anchor), anchor) : [];
  anchor = restPath.length ? restPath[restPath.length - 1].store : anchor;
  const neverPath = neverVisited.length ? twoOpt(nearestNeighbor(neverVisited, anchor), anchor) : [];
  return [...defectPath, ...deliveryPath, ...restPath, ...neverPath];
}

function applyManualOrder(stops, orderIds, start) {
  if (!orderIds || orderIds.length === 0) return arrange(stops, start);
  const rank = new Map(orderIds.map((id, index) => [id, index]));
  const key = (item) => {
    if (item.reasons.includes("defect") && !rank.has(item.storeId)) return -1000;
    if (item.reasons.includes("delivery") && !rank.has(item.storeId)) return -400;
    if (rank.has(item.storeId)) return rank.get(item.storeId);
    if (item.daysSince == null) return 2000;
    return 1000;
  };
  return stops.slice().sort((a, b) => key(a) - key(b) || a.tier - b.tier);
}

export function explainStop(stop, signal, date, beers = []) {
  const info = signal || {};
  if (stop.reasons.includes("defect")) {
    const text = defectText(info, beers);
    if (info.defectDate === date) return `На сегодня отмечен брак${text && text !== "0" ? `: ${text}` : ""}. Эта точка первая.`;
    if (info.defectDate) return `Брак с ${prettyDate(info.defectDate, { weekday: false })}${text && text !== "0" ? ` (${text})` : ""}. Визита после этой даты ещё не было.`;
    return text && text !== "0" ? `Брак: ${text}. Точка идёт первой.` : "На этот день отмечен большой брак — точка идёт первой.";
  }
  if (stop.reasons.includes("expiry")) {
    const lot = soonestLot(info, date, beers);
    if (!lot) return "На складе пиво с коротким сроком. Его надо выставить, чтобы к дате склад был пуст.";
    if (lot.left < 0) return `${lot.name}: срок вышел ${prettyDate(lot.until, { weekday: false })}, на складе ещё ${lot.qty} шт.`;
    if (lot.left === 0) return `${lot.name}: срок сегодня, на складе ${lot.qty} шт. Склад надо опустошить.`;
    return `${lot.name}: годен до ${prettyDate(lot.until, { weekday: false })}, осталось ${lot.left} ${plural(lot.left, "день", "дня", "дней")}. На складе ${lot.qty} шт. — ехать заранее, чтобы к сроку склад был пуст.`;
  }
  if (stop.reasons.includes("delivery")) {
    const when = stop.deliveryOn ? prettyDate(stop.deliveryOn, { weekday: false }) : "вчера";
    return `Поставка ${when}. Сегодня нужно приехать и выставить товар.`;
  }
  if (stop.reasons.includes("deliveryHint")) {
    const qty = Number.isFinite(stop.deliveryQty) ? ` ${stop.deliveryQty} шт.` : "";
    return `Сегодня сюда привезут${qty}`;
  }
  if (stop.reasons.includes("backstock")) {
    const qty = typeof info.warehouseQty === "number" ? info.warehouseQty : null;
    return qty == null
      ? "На складе осталось пиво, на полке его нет. Нужно выставить, пока не кончился срок."
      : `На складе ${qty} шт., на полке этого нет. Нужно выставить, пока не кончился срок.`;
  }
  if (stop.reasons.includes("stockout")) {
    return info.orderStatus === "not_done"
      ? "На полке пусто, на складе ноль, заказ товароведу не сделан."
      : "На полке пусто и на складе ничего не осталось.";
  }
  if (stop.reasons.includes("emptyShelf")) return "В прошлый раз полку раскупили.";
  if (stop.reasons.includes("lowStock")) {
    return typeof info.warehouseQty === "number"
      ? `На складе было ${info.warehouseQty} шт.`
      : "На складе мало.";
  }
  if (stop.reasons.includes("orderCheck")) return "Заказ товароведу сделан — проверить, доехал ли товар.";
  if (stop.byHand && stop.reasons.includes("pin")) return "Точку добавили в маршрут вручную.";
  if (stop.reasons.includes("everyOther")) {
    if (stop.daysSince == null) return "Эту точку ездим через день. Здесь ещё не были.";
    return `Эту точку ездим через день. Последний визит ${stop.daysSince} ${plural(stop.daysSince, "день", "дня", "дней")} назад.`;
  }
  if (stop.daysSince == null) return "Здесь ещё не были. Обычный контроль полки.";
  if (stop.daysSince === 0) return stop.byHand ? "Уже были сегодня. Точку добавили в маршрут вручную." : "Уже были сегодня.";
  return `Контроль: последний визит ${stop.daysSince} ${plural(stop.daysSince, "день", "дня", "дней")} назад.`;
}

export function plural(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last > 1 && last < 5) return few;
  return many;
}

function cooledDown(item) {
  return item.daysSince == null || item.daysSince >= 2;
}

function rotationRank(item) {
  if (item.daysSince == null) return 100;
  let rank = item.daysSince;
  if (item.reasons.includes("backstock")) rank += 6;
  if (item.reasons.includes("emptyShelf")) rank += 3;
  if (item.reasons.includes("lowStock")) rank += 2;
  if (item.reasons.includes("orderCheck")) rank += 2;
  return rank;
}

function distanceToGroup(item, anchors) {
  let near = Infinity;
  for (const anchor of anchors) {
    const distance = haversine({ lat: anchor.lat, lon: anchor.lon }, { lat: item.lat, lon: item.lon });
    if (distance < near) near = distance;
  }
  return near;
}

function clusterFill(must, pool, count, start) {
  const chosen = [];
  const left = pool.slice();
  const home = must.length ? must : [start];
  while (chosen.length < count && left.length) {
    const anchors = home.concat(chosen);
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < left.length; i += 1) {
      const item = left[i];
      let urgency = 0;
      if (item.reasons.includes("expiry")) urgency = 10;
      else if (item.reasons.includes("backstock")) urgency = 9;
      else if (item.reasons.includes("stockout")) urgency = 7;
      else if (item.reasons.includes("emptyShelf")) urgency = 4;
      else if (item.reasons.includes("lowStock") || item.reasons.includes("orderCheck")) urgency = 3;
      const score = (rotationRank(item) + urgency) * 3.2 - distanceToGroup(item, anchors);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    chosen.push(left.splice(best, 1)[0]);
  }
  return chosen;
}

function pickRotation(pool, count, start) {
  if (count <= 0 || pool.length === 0) return [];
  const ranked = pool.slice().sort((a, b) => rotationRank(b) - rotationRank(a) || a.store.address.localeCompare(b.store.address, "ru"));
  const best = rotationRank(ranked[0]);
  const group = ranked.filter((item) => rotationRank(item) === best);
  const source = group.length >= count ? group : ranked;
  if (source.length <= count) return source.slice(0, count);
  return twoOpt(nearestNeighbor(source, start).slice(0, count), start);
}

function onEveryOtherDay(item) {
  if (!EVERY_OTHER_DAY.includes(item.storeId)) return false;
  return item.daysSince == null || item.daysSince >= 2;
}

function markEveryOther(item) {
  if (!onEveryOtherDay(item)) return;
  item.reasons = item.reasons.filter((reason) => reason !== "control");
  if (!item.reasons.includes("everyOther")) item.reasons.push("everyOther");
  item.primary = primaryReason(item.reasons);
  item.tier = REASON_ORDER.indexOf(item.primary);
}

function arrangedSince(db, storeId, deliveryDate) {
  const signal = db.signals?.[storeId];
  if (signal?.putOnShelf && signal.lastVisitDate && signal.lastVisitDate >= deliveryDate) return true;
  for (const [day, record] of Object.entries(db.days || {})) {
    if (day < deliveryDate) continue;
    const stop = (record?.stops || []).find((item) => item.storeId === storeId);
    if (stop?.status === "done" && stop.visit?.putOnShelf) return true;
  }
  return false;
}

/** Поставки — текст для I.R.I.S., не список обязательных точек. */
export function irisNotices(db, date) {
  const mine = new Set(scopeStores(db).map((store) => store.id));
  const today = (db.deliveries?.[date] || []).filter((id) => mine.has(id));
  const latest = new Map();
  for (const [day, ids] of Object.entries(db.deliveries || {})) {
    if (!Array.isArray(ids) || day >= date) continue;
    for (const id of ids) {
      if (!mine.has(id)) continue;
      if (!latest.has(id) || latest.get(id) < day) latest.set(id, day);
    }
  }
  const reminders = [];
  for (const [storeId, day] of latest) {
    if (!arrangedSince(db, storeId, day)) reminders.push({ storeId, date: day });
  }
  const beers = beersOf(db);
  const expiring = [];
  for (const store of scopeStores(db)) {
    const lots = openLots(db.signals?.[store.id], date, beers).filter((lot) => lot.left <= WARN_DAYS);
    if (lots.length) expiring.push({ storeId: store.id, lots });
  }
  return { today, reminders, expiring };
}

function stopFromItem(item) {
  return {
    storeId: item.storeId,
    reasons: item.reasons.slice(),
    primary: item.primary,
    score: item.score,
    daysSince: item.daysSince,
    deliveryOn: null,
    status: "pending",
  };
}

function withBeers(db) {
  return { ...db.settings, deliveries: db.deliveries || {}, beers: beersOf(db) };
}

function manualPlan(date, db, override, settings) {
  const dropped = new Set(override.drop || []);
  const handed = new Set(override.hand || []);
  const ids = (override.order?.length ? override.order : override.pin) || [];
  const allowed = new Set(scopeStores(db).map((store) => store.id));
  const stops = [];
  for (const id of ids) {
    if (dropped.has(id) || !allowed.has(id)) continue;
    const store = storeById(id);
    if (!store) continue;
    const item = assessStore(store, db.signals?.[id], date, settings);
    markEveryOther(item);
    if (handed.has(id)) {
      item.reasons = item.reasons.filter((reason) => reason !== "control");
      if (!item.reasons.includes("pin")) item.reasons.push("pin");
      item.primary = primaryReason(item.reasons);
    }
    const stop = stopFromItem(item);
    if (handed.has(id)) stop.byHand = true;
    stops.push(stop);
  }
  return { date, mode: "manual", locked: false, overflow: false, stops };
}

/** Предложение I.R.I.S. Маршрут не записывается, пока его не применят. */
function markDelivery(item, forced) {
  item.reasons = item.reasons.filter((reason) => reason !== "control");
  const tag = forced ? "delivery" : "deliveryHint";
  if (!item.reasons.includes(tag)) item.reasons.push(tag);
  item.primary = primaryReason(item.reasons);
}

export function proposeRoute(db, date, options = {}) {
  const settings = withBeers(db);
  const start = startPoint(settings);
  const assessed = scopeStores(db).map((store) => assessStore(store, db.signals?.[store.id], date, settings));
  for (const item of assessed) markEveryOther(item);
  const todayDelivery = new Set((db.deliveries?.[date] || []).filter((id) => assessed.some((item) => item.storeId === id)));
  const stale = (item) => item.daysSince == null || item.daysSince >= 4;
  const core = assessed.filter((item) => (
    item.reasons.includes("defect")
    || item.reasons.includes("expiry")
    || item.reasons.includes("everyOther")
    || item.reasons.includes("stockout")
    || item.reasons.includes("emptyShelf")
    || item.reasons.includes("backstock")
    || item.reasons.includes("lowStock")
    || stale(item)
  ));
  const must = core.filter((item) => item.reasons.includes("defect") || item.reasons.includes("expiry") || item.reasons.includes("everyOther"));
  const mustIds = new Set(must.map((item) => item.storeId));
  const pool = core.filter((item) => !mustIds.has(item.storeId));
  const max = settings.maxStops || 8;
  let chosen = must.concat(clusterFill(must, pool, Math.max(0, max - must.length), start));
  chosen = arrange(chosen, start);
  const notes = [];
  if (options.includeDeliveries && todayDelivery.size) {
    for (const item of chosen) {
      if (todayDelivery.has(item.storeId)) markDelivery(item, true);
    }
    const have = new Set(chosen.map((item) => item.storeId));
    const forced = assessed.filter((item) => todayDelivery.has(item.storeId) && !have.has(item.storeId));
    for (const item of forced) markDelivery(item, true);
    chosen = arrange(chosen.concat(forced), start);
    notes.push(forced.length
      ? "Сегодняшняя поставка поставлена в маршрут."
      : "Магазины с поставкой сегодня уже были в маршруте.");
  } else if (chosen.length < max && todayDelivery.size) {
    const have = new Set(chosen.map((item) => item.storeId));
    const optional = assessed.filter((item) => todayDelivery.has(item.storeId) && !have.has(item.storeId)).slice(0, max - chosen.length);
    for (const item of optional) markDelivery(item, false);
    chosen = chosen.concat(optional);
    if (optional.length) notes.push("Точек немного, в конец добавлены магазины с поставкой сегодня: можно заехать и расставить пиво либо оставить на завтра.");
  } else if (todayDelivery.size) {
    notes.push("Точек уже достаточно. Поставка сегодня есть — расставить пиво можно завтра.");
  }
  return {
    note: notes.join(" "),
    stops: chosen.map(stopFromItem),
  };
}

export function applyProposedRoute(db, date, options = {}) {
  const personId = options.personId || (db.settings?.door === "merch" ? db.settings.personId : "") || "";
  const scoped = personId
    ? { ...db, settings: { ...(db.settings || {}), door: "merch", personId } }
    : db;
  const proposal = proposeRoute(scoped, date, options);
  const day = db.days?.[date];
  if (day && day.status !== "done") {
    const owned = personId
      ? new Set(Object.entries(db.owners || {}).filter(([, id]) => id === personId).map(([storeId]) => storeId))
      : null;
    const mine = (stop) => !owned || owned.has(stop.storeId) || stop.personId === personId;
    const kept = (day.stops || []).filter((stop) => mine(stop) && (stop.status === "done" || stop.status === "skipped" || stop.arrivedAt));
    const others = (day.stops || []).filter((stop) => !mine(stop));
    const have = new Set(kept.map((stop) => stop.storeId));
    const fresh = proposal.stops.filter((stop) => !have.has(stop.storeId)).map((stop) => ({
      ...stop,
      personId: personId || db.owners?.[stop.storeId] || null,
      reasons: stop.reasons.slice(),
      status: "pending",
      arrivedAt: null,
      finishedAt: null,
      visit: null,
    }));
    day.stops = others.concat(kept, fresh);
    return proposal;
  }
  if (!db.overrides || typeof db.overrides !== "object") db.overrides = {};
  const ids = proposal.stops.map((stop) => stop.storeId);
  const prev = db.overrides[date] || {};
  const prevRoutes = prev.routes || {};
  const keepShared = Boolean(prev.owner && personId && prev.owner !== personId);
  db.overrides[date] = {
    ...prev,
    manual: true,
    owner: prev.owner || personId || null,
    pin: keepShared ? (prev.pin || []) : ids,
    drop: keepShared ? (prev.drop || []) : [],
    order: keepShared ? (prev.order || []) : ids,
    routes: personId ? { ...prevRoutes, [personId]: ids } : prevRoutes,
  };
  return proposal;
}

export function planDay(date, db) {
  const settings = withBeers(db);
  const override = db.overrides?.[date] || { pin: [], drop: [], order: [], routes: {} };
  if (db?.settings?.door === "merch") {
    const personId = db.settings.personId;
    const routed = override.routes?.[personId];
    if (Array.isArray(routed) && routed.length === 0) {
      return { date, mode: "manual", locked: false, overflow: false, stops: [] };
    }
    const hasOwn = Array.isArray(routed) && routed.length > 0;
    const ownsDraft = hasOwn || !override.owner || override.owner === personId;
    if (override.manual && ownsDraft) {
      const source = hasOwn ? { ...override, pin: routed, order: routed } : override;
      return manualPlan(date, db, source, settings);
    }
    if (override.manual && !ownsDraft) {
      return { date, mode: "manual", locked: false, overflow: false, stops: [] };
    }
    // Нет своего сохранённого маршрута — собираем авто: assessStore + must (брак, срок, поставка).
  }
  const dropped = new Set(override.drop || []);
  const pinned = new Set(override.pin || []);
  const start = startPoint(settings);
  const assessed = scopeStores(db).map((store) => assessStore(store, db.signals[store.id], date, settings))
    .filter((item) => !dropped.has(item.storeId));
  for (const item of assessed) markEveryOther(item);

  const informed = Object.values(db.signals).some((signal) => signal && (
    signal.lastVisitDate || signal.defectDate || signal.shelf || signal.orderStatus || typeof signal.warehouseQty === "number" || signal.lots || signal.defects
  ));
  const due = assessed.some((item) => item.reasons.includes("delivery") || item.reasons.includes("defect") || item.reasons.includes("expiry") || item.reasons.includes("everyOther"));
  let chosen;
  let mode = "priority";

  const max = settings.maxStops || 8;
  if (!informed && pinned.size === 0 && !due) {
    mode = "first";
    const path = nearestNeighbor(assessed, start);
    chosen = twoOpt(path.slice(0, max), start);
  } else {
    const handed = new Set(override.hand || []);
    for (const item of assessed) {
      if (handed.has(item.storeId) && !item.reasons.includes("defect") && !item.reasons.includes("expiry") && !item.reasons.includes("delivery")) {
        item.reasons = item.reasons.filter((reason) => reason !== "control");
        item.reasons.push("pin");
        item.primary = primaryReason(item.reasons);
      }
    }
    // Приоритет слотов: 1) брак, 2) поставка, 3) всё остальное, 4) «ещё не были» — в самый низ.
    const take = (list, limit) => {
      const out = [];
      for (const item of list) {
        if (out.length >= limit) break;
        out.push(item);
      }
      return out;
    };
    const defects = assessed
      .filter((item) => item.reasons.includes("defect") || pinned.has(item.storeId))
      .sort((a, b) => b.score - a.score || a.tier - b.tier);
    const picked = take(defects, max);
    const pickedIds = new Set(picked.map((item) => item.storeId));
    const deliveries = assessed
      .filter((item) => !pickedIds.has(item.storeId) && item.reasons.includes("delivery"))
      .sort((a, b) => b.score - a.score || a.tier - b.tier);
    for (const item of take(deliveries, max - picked.length)) {
      picked.push(item);
      pickedIds.add(item.storeId);
    }
    const rest = assessed.filter((item) => !pickedIds.has(item.storeId) && item.daysSince != null && (
      item.reasons.includes("expiry")
      || item.reasons.includes("everyOther")
      || item.reasons.includes("stockout")
      || item.reasons.includes("backstock")
      || item.reasons.includes("emptyShelf")
      || item.reasons.includes("lowStock")
      || item.reasons.includes("orderCheck")
      || cooledDown(item)
    ));
    const filled = clusterFill(picked, rest, Math.max(0, max - picked.length), start);
    for (const item of filled) {
      picked.push(item);
      pickedIds.add(item.storeId);
    }
    const neverVisited = assessed
      .filter((item) => !pickedIds.has(item.storeId) && item.daysSince == null)
      .sort((a, b) => b.score - a.score || a.tier - b.tier);
    for (const item of take(neverVisited, max - picked.length)) {
      picked.push(item);
      pickedIds.add(item.storeId);
    }
    chosen = picked;
    chosen = override.order?.length ? applyManualOrder(chosen, override.order, start) : arrange(chosen, start);
  }

  const mustCount = chosen.filter((item) => item.reasons.includes("defect") || item.reasons.includes("delivery")).length;

  return {
    date,
    mode,
    locked: false,
    overflow: mustCount > settings.maxStops,
    stops: chosen.map((item) => ({
      storeId: item.storeId,
      reasons: item.reasons,
      primary: item.primary,
      score: item.score,
      daysSince: item.daysSince,
      deliveryOn: item.deliveryOn || null,
      status: "pending",
      arrivedAt: null,
      finishedAt: null,
      visit: null,
    })),
  };
}

export function straightKm(stops) {
  const stores = stops.map((stop) => storeById(stop.storeId)).filter(Boolean);
  let total = 0;
  for (let i = 1; i < stores.length; i += 1) total += haversine(stores[i - 1], stores[i]);
  return Math.round(total);
}

export function yandexRouteUrls(stops) {
  const stores = stops.map((stop) => storeById(stop.storeId)).filter(Boolean);
  if (stores.length === 0) return [];
  const chunkSize = 9;
  const links = [];
  for (let index = 0; index < stores.length; index += chunkSize) {
    const chunk = stores.slice(index, index + chunkSize);
    const points = chunk.map((store) => `${store.lat.toFixed(6)},${store.lon.toFixed(6)}`);
    links.push({
      label: stores.length > chunkSize ? `Часть ${links.length + 1} в Яндекс Картах` : "Открыть маршрут в Яндекс Картах",
      href: `https://yandex.ru/maps/?rtext=~${points.join("~")}&rtt=auto`,
    });
  }
  return links;
}

export function yandexEmbedUrl(stops) {
  const stores = stops.map((stop) => storeById(stop.storeId)).filter(Boolean).slice(0, 10);
  if (stores.length === 0) return "";
  const rtext = stores.map((store) => `${store.lat.toFixed(6)},${store.lon.toFixed(6)}`).join("~");
  const lat = stores.reduce((sum, store) => sum + store.lat, 0) / stores.length;
  const lon = stores.reduce((sum, store) => sum + store.lon, 0) / stores.length;
  return `https://yandex.ru/map-widget/v1/?rtext=${rtext}&rtt=auto&ll=${lon.toFixed(6)},${lat.toFixed(6)}&z=11`;
}

export function yandexPointUrl(store) {
  return `https://yandex.ru/maps/?rtext=~${store.lat.toFixed(6)},${store.lon.toFixed(6)}&rtt=auto`;
}

export function yandexSearchUrl(store) {
  return `https://yandex.ru/maps/?text=${encodeURIComponent(store.maps)}`;
}

export function supplyNote(stop, db, date) {
  const ids = db?.deliveries?.[date];
  if (!stop || !Array.isArray(ids) || !ids.includes(stop.storeId)) return stop;
  const raw = Number(db?.deliveryQty?.[date]?.[stop.storeId]);
  const qty = Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  const reasons = (stop.reasons || []).filter((reason) => reason !== "control" && (reason !== "pin" || stop.byHand));
  if (!reasons.includes("delivery") && !reasons.includes("deliveryHint")) reasons.push("delivery");
  return {
    ...stop,
    reasons,
    primary: reasons.includes(stop.primary) ? stop.primary : primaryReason(reasons),
    deliveryQty: qty,
  };
}

export function reasonChips(stop) {
  const reasons = (stop.reasons || []).filter((key) => key !== "pin" || stop.byHand);
  const list = reasons.length ? reasons : ["control"];
  const primary = list.includes(stop.primary) ? stop.primary : primaryReason(list);
  const chips = [primary];
  for (const key of REASON_ORDER) {
    if (chips.length >= 3) break;
    if (key === primary || key === "control" || !list.includes(key)) continue;
    chips.push(key);
  }
  return chips.map((key) => {
    const meta = REASONS[key];
    let label = meta.label;
    if (key === "deliveryHint" && Number.isFinite(stop.deliveryQty)) label = `Поставка сегодня · ${stop.deliveryQty} шт`;
    else if (key === "deliveryHint") label = "Поставка сегодня";
    else if (key === "delivery" && Number.isFinite(stop.deliveryQty)) label = `Выставить поставку · ${stop.deliveryQty} шт`;
    else if (key === "control" && stop.daysSince == null) label = "Ещё не были";
    else if (key === "control" && typeof stop.daysSince === "number") {
      label = stop.daysSince === 0 ? "Контроль" : `Контроль · ${stop.daysSince} дн.`;
    }
    return { key, label, tone: meta.tone };
  });
}

export function monthKey(iso) {
  return String(iso || "").slice(0, 7);
}

export function shiftMonth(key, delta) {
  const [year, month] = String(key || monthKey(todayISO())).split("-").map(Number);
  const date = new Date(year, (month || 1) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthTitle(key) {
  const [year, month] = String(key || "").split("-").map(Number);
  return `${MONTHS_NOM[(month || 1) - 1] || ""} ${year || ""}`.trim();
}

export function monthCells(key) {
  const [year, month] = String(key).split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const pad = (first.getDay() + 6) % 7;
  const days = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = 0; i < pad; i += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) {
    cells.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

function urgencyKey(db, storeId, date) {
  const signal = db.signals?.[storeId] || {};
  const pending = Boolean(signal.defectDate && signal.defectDate <= date && (!signal.lastVisitDate || signal.lastVisitDate < signal.defectDate));
  const qty = defectTotal(signal);
  const lot = soonestLot(signal, date, beersOf(db));
  const group = pending || qty > 0 ? 0 : lot ? 1 : 2;
  return { group, qty: pending ? qty + 1000 : qty, left: lot ? lot.left : 99 };
}

export function defectBoard(db, date) {
  const beers = beersOf(db);
  const stores = db?.settings?.door === "merch" ? scopeStores(db) : STORES;
  return stores.map((store) => {
    const signal = db.signals?.[store.id] || {};
    const lines = defectLines(signal);
    const qty = defectTotal(signal);
    const pending = Boolean(signal.defectDate && signal.defectDate <= date && (!signal.lastVisitDate || signal.lastVisitDate < signal.defectDate));
    if (!qty && !pending) return null;
    return {
      store,
      qty,
      lines,
      pending,
      defectDate: signal.defectDate || "",
      ownerId: db.owners?.[store.id] || "",
      text: defectText(signal, beers),
    };
  }).filter(Boolean).sort((a, b) => Number(b.pending) - Number(a.pending) || b.qty - a.qty || a.store.address.localeCompare(b.store.address, "ru"));
}

function freshStop(db, storeId, date, personId) {
  const store = storeById(storeId);
  const item = assessStore(store, db.signals?.[storeId], date, withBeers(db));
  return {
    ...stopFromItem(item),
    personId: personId || null,
    status: "pending",
    arrivedAt: null,
    finishedAt: null,
    visit: null,
  };
}

export function reorderPersonRoute(db, personId, date) {
  const owned = Object.entries(db.owners || {}).filter(([, id]) => id === personId).map(([storeId]) => storeId);
  const ownedSet = new Set(owned);
  if (!owned.length) return { ok: false, text: "За этим человеком магазины не закреплены." };
  const day = db.days?.[date];
  const sortMine = (ids) => ids.slice().sort((a, b) => {
    const ka = urgencyKey(db, a, date);
    const kb = urgencyKey(db, b, date);
    return ka.group - kb.group || kb.qty - ka.qty || ka.left - kb.left || ids.indexOf(a) - ids.indexOf(b);
  });
  if (day && day.status !== "done" && (day.stops || []).some((stop) => ownedSet.has(stop.storeId))) {
    const original = day.stops.slice();
    const mine = original.filter((stop) => ownedSet.has(stop.storeId));
    const have = new Set(mine.map((stop) => stop.storeId));
    for (const storeId of owned) {
      if (have.has(storeId)) continue;
      if (urgencyKey(db, storeId, date).group > 1) continue;
      mine.push(freshStop(db, storeId, date, personId));
    }
    const fixed = mine.filter((stop) => stop.status === "done" || stop.status === "skipped" || stop.arrivedAt);
    const pendingIds = sortMine(mine.filter((stop) => !fixed.includes(stop)).map((stop) => stop.storeId));
    const byId = new Map(mine.map((stop) => [stop.storeId, stop]));
    const sorted = fixed.concat(pendingIds.map((id) => byId.get(id)).filter(Boolean));
    const next = [];
    let cursor = 0;
    for (const stop of original) {
      if (!ownedSet.has(stop.storeId)) {
        next.push(stop);
        continue;
      }
      if (cursor < sorted.length) next.push(sorted[cursor]);
      cursor += 1;
    }
    if (cursor < sorted.length) next.push(...sorted.slice(cursor));
    day.stops = next;
    return { ok: true, count: sorted.length };
  }
  const scoped = {
    ...db,
    settings: { ...(db.settings || {}), door: "merch", personId },
  };
  const proposal = proposeRoute(scoped, date);
  const ids = proposal.stops.map((stop) => stop.storeId);
  for (const storeId of owned) {
    if (!ids.includes(storeId) && urgencyKey(db, storeId, date).group < 2) ids.push(storeId);
  }
  const order = sortMine(ids);
  if (!db.overrides || typeof db.overrides !== "object") db.overrides = {};
  const prev = db.overrides[date] || { pin: [], drop: [], order: [], routes: {} };
  db.overrides[date] = {
    ...prev,
    manual: true,
    owner: prev.owner && prev.owner !== personId ? prev.owner : personId,
    pin: prev.owner === personId || !prev.owner ? order : prev.pin,
    drop: Array.isArray(prev.drop) ? prev.drop : [],
    order: prev.owner === personId || !prev.owner ? order : prev.order,
    routes: { ...(prev.routes || {}), [personId]: order },
  };
  return { ok: true, count: order.length };
}

export function formatMinutes(value) {
  const minutes = Math.max(0, Math.round(Number(value) || 0));
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

export function staysOn(db, date) {
  return (Array.isArray(db?.stays) ? db.stays : []).filter((row) => {
    const from = String(row?.from || "").slice(0, 10);
    const to = String(row?.to || "").slice(0, 10);
    return from === date || to === date;
  });
}

export function shelfLabel(value) {
  if (value === "ok") return "Норма";
  if (value === "low") return "Мало";
  if (value === "empty") return "Раскупили";
  return "Не отмечено";
}

export function orderLabel(value) {
  if (value === "done") return "Заказ сделан";
  if (value === "not_done") return "Заказ не сделан";
  if (value === "not_needed") return "Заказ не нужен";
  return "Заказ не отмечен";
}
