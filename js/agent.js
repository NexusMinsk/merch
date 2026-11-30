/** Помощник БИВЕР. Светлана — человек и руководитель. Этот модуль только чат и действия в программе. */

import { chatThread } from "./db.js";
import { ACTION_TOOLS, LEAD_ONLY, MERCH_ONLY, READ_ONLY, pickGeocode, runAction } from "./iris-actions.js";
import { ApiError, apiFetch } from "./sync.js";
import { STORES, addDays, applyProposedRoute, beersOf, defectBoard, defectText, findStores, irisNotices, openLots, personRoute, planDay, prettyDate, reorderPersonRoute, scopeStores, shelfLabel, storeById, storeLine, todayISO, WARN_DAYS, whereNow } from "./model.js";

const TOOLS = [
  {
    type: "function",
    function: {
      name: "brief",
      description: "Полная сводка по базе: магазины, кто закреплён, поставки, визиты, полки, склад, браки, давность и маршруты. Вызывай перед анализом и ответом на вопрос по данным.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_stores",
      description: "Список магазинов, за кем закреплены, и последняя отметка.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_people",
      description: "Люди: руководитель и мерчендайзеры.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "add_person",
      description: "Добавить человека. role=lead только для руководителя, role=merch для мерчендайзера.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          role: { type: "string", enum: ["lead", "merch"] },
        },
        required: ["name", "role"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "assign_store",
      description: "Закрепить один магазин за мерчендайзером или перекинуть его от одного к другому. store — сеть и адрес одной точки, person — имя. Для всех точек сразу используй assign_all, не вызывай это по кругу.",
      parameters: {
        type: "object",
        properties: {
          store: { type: "string" },
          person: { type: "string" },
        },
        required: ["store", "person"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "assign_all",
      description: "Перекинуть сразу все магазины одному мерчендайзеру. Один вызов. person — имя. Когда говорят «все точки», «всё», «перекинь все Жене».",
      parameters: {
        type: "object",
        properties: { person: { type: "string" } },
        required: ["person"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "release_store",
      description: "Снять магазин с мерчендайзера, никому не закреплять. store — сеть и адрес.",
      parameters: {
        type: "object",
        properties: { store: { type: "string" } },
        required: ["store"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_beer",
      description: "Записать сорт пива и срок хранения в днях. Если сорт уже есть, обновить срок. Только когда Светлана сама назвала сорт и число дней.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          days: { type: "number" },
        },
        required: ["name", "days"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remove_beer",
      description: "Убрать сорт из списка сроков.",
      parameters: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_deliveries",
      description: "Записать поставку и количество бутылок из того же сообщения. Список уже полный: не переспрашивай. Число после тире или со словами шт, бут, бутылок — это бутылки, не адрес. date — если назвали день или завтра, иначе сегодня. mode=replace. intoRoute=true в этом же вызове, если просят поставить эти магазины в маршрут. Имена людей — закрепление, не магазины.",
      parameters: {
        type: "object",
        properties: {
          stores: { type: "array", items: { type: "string" } },
          text: { type: "string", description: "Сырой список целиком, как прислали" },
          date: { type: "string", description: "ГГГГ-ММ-ДД. Завтра — следующий день от сегодняшней даты в сводке" },
          mode: { type: "string", enum: ["add", "replace"] },
          intoRoute: { type: "boolean", description: "true, если эти магазины надо сразу поставить в маршруты" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_low_stock",
      description: "Порог «мало на складе»: сколько бутылок и меньше уже мало. Только число, которое назвала Светлана.",
      parameters: {
        type: "object",
        properties: { count: { type: "number" } },
        required: ["count"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_max_stops",
      description: "Сколько точек в обычный день у мерча, от 4 до 12.",
      parameters: {
        type: "object",
        properties: { count: { type: "number" } },
        required: ["count"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "order_by_defects",
      description: "Перестроить очередность маршрута: сначала магазины с браком, потом те, где пиво на складе протухнет в ближайшие 5 дней. Светлане после этого видны все браки, не только точки внутри маршрута. person — имя мерча; пусто значит все мерчендайзеры.",
      parameters: {
        type: "object",
        properties: {
          person: { type: "string" },
          date: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_route",
      description: "Добавить или убрать один магазин в маршруте на конкретный день, остальные точки не трогать. store — адрес, можно с опечаткой. addDate — день, куда поставить (ГГГГ-ММ-ДД). removeDate — день, откуда убрать. delivery=true, если это поставка. Мерчендайзер меняет только свои точки. Не проси его идти к Светлане.",
      parameters: {
        type: "object",
        properties: {
          store: { type: "string" },
          addDate: { type: "string" },
          removeDate: { type: "string" },
          delivery: { type: "boolean" },
        },
        required: ["store"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "build_route",
      description: "Пересобрать маршрут целиком и записать его, даже если день уже открыт. Для одной точки используй edit_route, не пересобирай весь день. includeDeliveries=true только когда просят поставить поставку этой даты в маршрут. person — имя; пусто значит все, а вместе с поставкой — те, у кого она есть. Человеку названия параметров не говори.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string" },
          person: { type: "string" },
          includeDeliveries: { type: "boolean" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plan",
      description: "Показать маршрут, который мерчендайзер уже собрал, или предложение без записи.",
      parameters: {
        type: "object",
        properties: {
          person: { type: "string" },
          date: { type: "string" },
        },
      },
    },
  },
].concat(ACTION_TOOLS);

const TOOL_NAMES = TOOLS.map((tool) => tool.function.name);

function norm(value) {
  return String(value || "").trim().toLowerCase().replaceAll("ё", "е");
}

function people(db) {
  return Array.isArray(db.people) ? db.people : [];
}

function findPeople(db, query) {
  const q = norm(query);
  if (!q) return [];
  return people(db).filter((person) => {
    const name = norm(person.name);
    return name.includes(q) || q.includes(name);
  });
}

function personName(db, id) {
  return people(db).find((person) => person.id === id)?.name || "";
}

function slug(name) {
  const base = norm(name).replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 24);
  return base || "person";
}

function cleanPlace(value) {
  return String(value || "").replace(/^[\s\d.\)\-•–—]+/, "").replace(/[«»"']/g, "").trim();
}

function wordDist(left, right) {
  const rows = Array.from({ length: left.length + 1 }, () => Array(right.length + 1).fill(0));
  for (let i = 0; i <= left.length; i += 1) rows[i][0] = i;
  for (let j = 0; j <= right.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      rows[i][j] = left[i - 1] === right[j - 1]
        ? rows[i - 1][j - 1]
        : 1 + Math.min(rows[i - 1][j], rows[i][j - 1], rows[i - 1][j - 1]);
    }
  }
  return rows[left.length][right.length];
}

function fuzzyStore(text) {
  const exact = findStores(text);
  if (exact.length === 1) return exact[0];
  const skip = new Set(["завтра", "сегодня", "послезавтра", "поставка", "поставку", "маршрут", "маршруте", "внеси", "удали", "убери", "магазин", "точка", "точки", "перекинь", "перенеси", "поставить", "поставь"]);
  const numbers = new Set(norm(text).match(/\d+/g) || []);
  const words = norm(text).split(/[^a-zа-я0-9]+/i).filter((word) => word.length >= 6 && !skip.has(word));
  let best = [];
  let bestDist = 2;
  for (const store of STORES) {
    const hayLine = norm(`${store.address} ${store.place}`);
    const hayNumbers = new Set(hayLine.match(/\d+/g) || []);
    if (numbers.size && ![...numbers].some((num) => hayNumbers.has(num))) continue;
    const hay = hayLine.split(/[^a-zа-я0-9]+/i).filter((word) => word.length >= 6);
    const distance = words.reduce((min, word) => Math.min(min, ...hay.map((part) => wordDist(word, part))), 9);
    if (distance < bestDist) {
      best = [store];
      bestDist = distance;
    } else if (distance === bestDist && distance <= 1) best.push(store);
  }
  return best.length === 1 ? best[0] : null;
}

function routeIds(db, personId, date) {
  if (!db.overrides || typeof db.overrides !== "object") db.overrides = {};
  if (!db.overrides[date]) db.overrides[date] = { pin: [], drop: [], order: [], routes: {}, manual: true, owner: personId };
  const item = db.overrides[date];
  item.manual = true;
  if (!item.routes || typeof item.routes !== "object") item.routes = {};
  if (!Array.isArray(item.routes[personId])) {
    item.routes[personId] = personRoute(db, personId, date).stops.map((stop) => stop.storeId);
  }
  return item;
}

function changeRoute(db, input, today) {
  const store = input.storeId ? storeById(input.storeId) : fuzzyStore(input.store || "");
  if (!store) return "Магазин не узнала. Назовите адрес ещё раз.";
  const personId = db.settings?.door === "merch" ? db.settings.personId : (db.owners?.[store.id] || "");
  if (!personId) return `${store.chain}, ${storeLine(store)} ни за кем не закреплена.`;
  if (db.settings?.door === "merch" && db.owners?.[store.id] && db.owners[store.id] !== personId) {
    return `${store.chain}, ${storeLine(store)} закреплена не за вами.`;
  }
  const addDate = /^\d{4}-\d{2}-\d{2}$/.test(input.addDate || "") ? input.addDate : "";
  const removeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.removeDate || "") ? input.removeDate : "";
  const say = (date) => (date === today ? "сегодня" : date === addDays(today, 1) ? "завтра" : date);
  const bits = [];
  if (removeDate) {
    const day = db.days?.[removeDate];
    const stop = (day?.stops || []).find((item) => item.storeId === store.id);
    if (stop && (stop.status === "done" || stop.visit)) {
      bits.push(`На ${say(removeDate)} визит уже закрыт, из журнала его не стираю.`);
    } else if (stop) {
      day.stops = day.stops.filter((item) => item.storeId !== store.id);
      bits.push(`На ${say(removeDate)} убрала из маршрута.`);
    }
    const item = db.overrides?.[removeDate];
    if (item?.routes?.[personId]?.includes(store.id)) {
      item.routes[personId] = item.routes[personId].filter((id) => id !== store.id);
      if (!bits.length) bits.push(`На ${say(removeDate)} убрала из маршрута.`);
    } else if (!stop) bits.push(`На ${say(removeDate)} в маршруте её не было.`);
    if (item) {
      item.drop = Array.isArray(item.drop) ? item.drop : [];
      if (!item.drop.includes(store.id)) item.drop.push(store.id);
    }
  }
  if (addDate) {
    const item = routeIds(db, personId, addDate);
    if (!item.routes[personId].includes(store.id)) item.routes[personId].push(store.id);
    item.drop = (item.drop || []).filter((id) => id !== store.id);
    const day = db.days?.[addDate];
    if (day && day.status !== "done" && !(day.stops || []).some((stop) => stop.storeId === store.id)) {
      day.stops = day.stops || [];
      day.stops.push({
        storeId: store.id,
        personId,
        reasons: ["delivery"],
        primary: "delivery",
        score: 0,
        daysSince: null,
        status: "pending",
        arrivedAt: null,
        finishedAt: null,
        visit: null,
      });
    }
    // Список поставок общий и его ведёт Светлана: у мерча «там поставка» только ставит точку в маршрут.
    if (input.delivery && db.settings?.door !== "merch") {
      if (!db.deliveries || typeof db.deliveries !== "object") db.deliveries = {};
      const list = Array.isArray(db.deliveries[addDate]) ? db.deliveries[addDate] : [];
      if (!list.includes(store.id)) db.deliveries[addDate] = list.concat(store.id);
      if (Number.isFinite(input.qty)) {
        if (!db.deliveryQty || typeof db.deliveryQty !== "object") db.deliveryQty = {};
        db.deliveryQty[addDate] = { ...(db.deliveryQty[addDate] || {}), [store.id]: input.qty };
      }
      if (removeDate && removeDate !== addDate && Array.isArray(db.deliveries[removeDate])) {
        db.deliveries[removeDate] = db.deliveries[removeDate].filter((id) => id !== store.id);
      }
    }
    const place = item.routes[personId].indexOf(store.id) + 1;
    bits.push(`${store.chain}, ${storeLine(store)} поставила на ${say(addDate)}, в маршруте она ${place}-я.`);
  }
  return bits.join(" ") || "Маршрут не меняла: не сказано, куда поставить или откуда убрать.";
}

function routeIntent(text) {
  const raw = norm(text);
  // Только начало слова: «составь» не должно считаться «ставь».
  const add = /(^|[^а-я])(внес|добав|постав|ставь|перекин|перенес|перемест|кинь)/.test(raw);
  const remove = /(^|[^а-я])(удал|убер|сним)/.test(raw);
  const moving = /(^|[^а-я])(перекин|перенес|перемест)/.test(raw);
  if (!add && !remove && !moving) return null;
  const store = fuzzyStore(text);
  if (!store) return null;
  const today = "";
  return { raw, store, add, remove, moving, today };
}

const BUILD_WORDS = /(^|[^а-я])(собер|собра|состав|постро|созда|сдела|сформир|пересобер|пересобра|спланир)[а-я]*|(^|[^а-я])постав[а-я]*\s+(новый\s+|весь\s+)?маршрут/;

/** Просьба собрать маршрут целиком. Её не перехватывает правка одной точки. */
export function buildIntent(text) {
  const raw = norm(text);
  return /маршр|объезд|план на/.test(raw) && BUILD_WORDS.test(raw);
}

/** Просьба завести новый магазин в программе, а не поставить существующий в маршрут. */
export function newStoreIntent(text) {
  const raw = norm(text);
  if (/маршрут/.test(raw)) return false;
  return /нов(ый|ую|ая|ой|ого) (магазин|точк)|(магазин|точк)\S* в (базу|список|программу|приложение)|(завед|созда)\S* (магазин|точк)/.test(raw);
}

export function routeCommand(db, text, today, earlier = []) {
  const raw = norm(text);
  if (buildIntent(text)) return "";
  // «Добавь новую точку…» — это новый магазин в программе (add_store), а не правка маршрута.
  if (newStoreIntent(text)) return "";
  // «Ну ставь», «давай» — короткое подтверждение к магазину из прошлой фразы. Длинная фраза без адреса — не оно.
  const nudge = !fuzzyStore(text) && raw.length <= 24 && !/маршрут/.test(raw) && /(^|[^а-я])(ставь|поставь|делай|давай|перекинь|ну)([^а-я]|$)/.test(raw);
  if (!nudge && /маршрут/.test(raw) && !fuzzyStore(text)) return "";
  const source = nudge
    ? [...earlier].reverse().find((line) => routeIntent(line)) || ""
    : text;
  const intent = routeIntent(source);
  if (!intent) return "";
  const tomorrow = addDays(today, 1);
  let addDate = "";
  let removeDate = "";
  for (const clause of intent.raw.split(/[,.;]|[—–-]/)) {
    const date = clause.includes("послезавтра") ? addDays(today, 2) : clause.includes("завтра") ? tomorrow : clause.includes("сегодня") ? today : "";
    if (!date) continue;
    if (/удал|убер|сним/.test(clause)) removeDate = date;
    if (/внес|добав|постав|ставь|перекин|перенес|маршрут|поставк/.test(clause)) addDate = date;
  }
  if ((intent.add || intent.moving) && !addDate) addDate = intent.raw.includes("завтра") ? tomorrow : today;
  if (intent.moving && addDate && !removeDate) removeDate = addDate === today ? tomorrow : today;
  if (intent.remove && !removeDate) removeDate = intent.raw.includes("сегодня") ? today : "";
  if (!addDate && !removeDate) return "";
  return changeRoute(db, {
    storeId: intent.store.id,
    addDate,
    removeDate,
    delivery: /поставк/.test(intent.raw),
    qty: /поставк/.test(intent.raw) ? (peelQty(intent.raw).qty ?? undefined) : undefined,
  }, today);
}

function routeNotes(db, date, targets, includeDeliveries) {
  const notes = [];
  for (const person of targets) {
    const proposal = applyProposedRoute(db, date, { personId: person.id, includeDeliveries });
    const lines = proposal.stops.map((stop, index) => {
      const known = storeById(stop.storeId);
      const label = known ? `${known.chain}, ${storeLine(known)}` : stop.storeId;
      const brought = includeDeliveries && (db.deliveries?.[date] || []).includes(stop.storeId) ? " · поставка" : "";
      return `${index + 1}. ${label}${brought}`;
    });
    notes.push(`${person.name}:\n${lines.join("\n") || "Точек не нашлось."}${proposal.note ? `\n${proposal.note}` : ""}`);
  }
  return notes.join("\n\n");
}

function peelQty(line) {
  let qty = null;
  let text = String(line || "");
  const unit = text.match(/(\d{1,4})\s*(бутыл[а-яё]*|бут|шт)(?=\s|$|[,.;])/i);
  if (unit) {
    qty = Number(unit[1]);
    text = `${text.slice(0, unit.index)} ${text.slice(unit.index + unit[0].length)}`;
  } else {
    const dashed = text.match(/[-–—:]\s*(\d{1,4})\s*$/);
    if (dashed) {
      qty = Number(dashed[1]);
      text = text.slice(0, dashed.index);
    }
  }
  return { text: text.replace(/\s+/g, " ").trim(), qty };
}

function deliveryQueries(input) {
  const chunks = [];
  if (input.text) chunks.push(String(input.text));
  for (const item of Array.isArray(input.stores) ? input.stores : []) chunks.push(String(item || ""));
  const queries = [];
  for (const chunk of chunks) {
    for (const raw of chunk.split(/\n+/)) {
      const peeled = peelQty(raw);
      const line = cleanPlace(peeled.text);
      if (line.length < 3) continue;
      const stamp = (part) => (peeled.qty != null ? `${part} — ${peeled.qty}` : part);
      const whole = oneStore(line).store ? [line] : line.split(/[;,]|(?:\s+и\s+)/i).map(cleanPlace).filter((part) => part.length > 2);
      for (const part of (whole.length ? whole : [line])) queries.push(stamp(part));
    }
  }
  return queries;
}

function oneStore(query) {
  const found = findStores(query);
  if (found.length === 1) return { store: found[0] };
  if (found.length === 0) return { error: `Магазин не найден: ${query}` };
  return { error: `Несколько магазинов под «${query}»: ${found.map((store) => storeLine(store)).join(", ")}` };
}

function onePerson(db, query) {
  const found = findPeople(db, query);
  if (found.length === 1) return { person: found[0] };
  if (found.length === 0) return { error: `Человек не найден: ${query}` };
  return { error: `Несколько людей под «${query}»: ${found.map((person) => person.name).join(", ")}` };
}

export function applyTool(db, name, args, today) {
  const input = args && typeof args === "object" ? args : {};
  if (db?.settings?.door === "merch" && ["add_person", "assign_store", "assign_all", "release_store", "set_deliveries", "set_max_stops", "set_low_stock", "set_beer", "remove_beer"].includes(name)) {
    return "Это делает Светлана. Мерчендайзер свой маршрут смотрит и едет по нему.";
  }
  if (name === "brief") return brief(db, today);
  if (name === "list_stores") {
    const lines = scopeStores(db).map((store) => {
      const owner = personName(db, db.owners?.[store.id]);
      const signal = db.signals?.[store.id];
      const visit = signal?.lastVisitDate ? `визит ${signal.lastVisitDate}` : "визитов нет";
      return `${store.chain}, ${storeLine(store)} — ${owner || "не закреплён"}, ${visit}`;
    });
    return lines.join("\n");
  }
  if (name === "list_people") {
    if (!people(db).length) return "Людей пока нет.";
    return people(db).map((person) => `${person.name} — ${person.role === "lead" ? "руководитель" : "мерч"}`).join("\n");
  }
  if (name === "add_person") {
    const personNameRaw = String(input.name || "").trim();
    if (!personNameRaw) return "Нужно имя.";
    const role = input.role === "lead" ? "lead" : "merch";
    const existing = people(db).find((person) => norm(person.name) === norm(personNameRaw));
    if (existing) return `${existing.name} уже есть, роль: ${existing.role === "lead" ? "руководитель" : "мерч"}.`;
    let id = slug(personNameRaw);
    const taken = new Set(people(db).map((person) => person.id));
    while (taken.has(id)) id = `${id}-${taken.size + 1}`;
    db.people = people(db).concat([{ id, name: personNameRaw, role }]);
    return `Добавлен ${personNameRaw}, ${role === "lead" ? "руководитель" : "мерч"}.`;
  }
  if (name === "assign_store") {
    const storeHit = oneStore(input.store);
    if (storeHit.error) return storeHit.error;
    const personHit = onePerson(db, input.person);
    if (personHit.error) return personHit.error;
    if (personHit.person.role === "lead") return "Точки закрепляют за мерчендайзером, не за Светланой.";
    if (!db.owners || typeof db.owners !== "object") db.owners = {};
    const previous = personName(db, db.owners[storeHit.store.id]);
    db.owners[storeHit.store.id] = personHit.person.id;
    db.ownersUpdatedAt = new Date().toISOString();
    const from = previous && previous !== personHit.person.name ? ` Раньше была у ${previous}.` : "";
    const left = people(db).filter((person) => person.role !== "lead" && person.id !== personHit.person.id).map((person) => {
      const count = Object.values(db.owners).filter((id) => id === person.id).length;
      return count ? `${person.name}: ${count}` : "";
    }).filter(Boolean);
    return `${storeHit.store.chain}, ${storeLine(storeHit.store)} теперь у ${personHit.person.name}.${from}${left.length ? ` Ещё не у него: ${left.join(", ")}.` : " У остальных точек нет."}`;
  }
  if (name === "assign_all") {
    const personHit = onePerson(db, input.person);
    if (personHit.error) return personHit.error;
    if (personHit.person.role === "lead") return "Точки закрепляют за мерчендайзером, не за Светланой.";
    if (!db.owners || typeof db.owners !== "object") db.owners = {};
    const before = {};
    for (const store of STORES) {
      const prev = personName(db, db.owners[store.id]) || "ничей";
      before[prev] = (before[prev] || 0) + 1;
      db.owners[store.id] = personHit.person.id;
    }
    db.ownersUpdatedAt = new Date().toISOString();
    const was = Object.entries(before).map(([who, count]) => `${who} ${count}`).join(", ");
    const mine = Object.values(db.owners).filter((id) => id === personHit.person.id).length;
    return `Все ${STORES.length} магазинов теперь у ${personHit.person.name}. Сейчас за ним ${mine}. Раньше: ${was}.`;
  }
  if (name === "release_store") {
    const storeHit = oneStore(input.store);
    if (storeHit.error) return storeHit.error;
    if (!db.owners || typeof db.owners !== "object") db.owners = {};
    const previous = personName(db, db.owners[storeHit.store.id]);
    delete db.owners[storeHit.store.id];
    db.ownersUpdatedAt = new Date().toISOString();
    return previous
      ? `${storeHit.store.chain}, ${storeLine(storeHit.store)} больше не у ${previous}.`
      : `${storeHit.store.chain}, ${storeLine(storeHit.store)} и так ни за кем не закреплён.`;
  }
  if (name === "set_beer") {
    const beerNameRaw = String(input.name || "").trim().slice(0, 40);
    const days = Math.min(180, Math.max(1, Math.round(Number(input.days) || 0)));
    if (!beerNameRaw || !days) return "Нужны название сорта и срок в днях.";
    const beers = beersOf(db).map((beer) => ({ ...beer }));
    const existing = beers.find((beer) => norm(beer.name) === norm(beerNameRaw));
    if (existing) {
      existing.days = days;
      db.beers = beers;
      return `${existing.name}: срок ${days} дн.`;
    }
    let id = `custom:${slug(beerNameRaw)}`;
    const taken = new Set(beers.map((beer) => beer.id));
    while (taken.has(id)) id = `${id}-${taken.size + 1}`;
    db.beers = beers.concat([{ id, name: beerNameRaw, days }]);
    return `Сорт ${beerNameRaw}, срок ${days} дн.`;
  }
  if (name === "remove_beer") {
    const beerNameRaw = String(input.name || "").trim();
    const beers = beersOf(db);
    const existing = beers.find((beer) => norm(beer.name) === norm(beerNameRaw));
    if (!existing) return `Сорта «${beerNameRaw}» нет.`;
    db.beers = beers.filter((beer) => beer.id !== existing.id);
    return `${existing.name} убран из сроков.`;
  }
  if (name === "set_deliveries") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "") ? input.date : today;
    const mode = input.mode === "add" ? "add" : "replace";
    const ids = mode === "replace" ? [] : (Array.isArray(db.deliveries?.[date]) ? db.deliveries[date].slice() : []);
    const notes = [];
    const missed = [];
    const qtyNow = {};
    for (const query of deliveryQueries(input)) {
      const peeled = peelQty(query);
      if (!peeled.text || people(db).some((person) => norm(person.name) === norm(peeled.text))) continue;
      const found = findStores(peeled.text);
      if (found.length > 1 && found.every((store) => norm(store.chain) === norm(peeled.text))) continue;
      const hit = oneStore(peeled.text);
      if (hit.error) {
        missed.push(hit.error);
        continue;
      }
      if (!ids.includes(hit.store.id)) ids.push(hit.store.id);
      if (peeled.qty != null) qtyNow[hit.store.id] = peeled.qty;
      const owner = personName(db, db.owners?.[hit.store.id]);
      const amount = peeled.qty != null ? `, ${peeled.qty} шт` : "";
      notes.push(`${hit.store.chain}, ${storeLine(hit.store)}${amount} — ${owner || "не закреплён"}`);
    }
    if (!notes.length) return `Поставку не записала, магазины не узнала.\n${missed.join("\n")}`;
    if (!db.deliveries || typeof db.deliveries !== "object") db.deliveries = {};
    db.deliveries[date] = ids;
    const prevQty = db.deliveryQty?.[date] || {};
    const nextQty = {};
    for (const id of ids) {
      if (qtyNow[id] != null) nextQty[id] = qtyNow[id];
      else if (prevQty[id] != null) nextQty[id] = prevQty[id];
    }
    if (!db.deliveryQty || typeof db.deliveryQty !== "object") db.deliveryQty = {};
    db.deliveryQty[date] = nextQty;
    const tail = missed.length ? `\nНе узнала:\n${missed.join("\n")}` : "";
    const recorded = `Поставка на ${date} записана, ${notes.length} ${notes.length === 1 ? "магазин" : "магазинов"}.\n${notes.join("\n")}${tail}`;
    if (!input.intoRoute) return recorded;
    const ownerIds = new Set(ids.map((id) => db.owners?.[id]).filter(Boolean));
    const targets = people(db).filter((person) => person.role !== "lead" && ownerIds.has(person.id));
    if (!targets.length) return `${recorded}\nЗакрепить не за кем, в маршрут не поставила.`;
    return `${recorded}\n\nВ маршрутах:\n${routeNotes(db, date, targets, true)}`;
  }
  if (name === "set_low_stock") {
    const count = Math.min(200, Math.max(0, Math.round(Number(input.count) || 0)));
    db.settings.lowStock = count;
    return `Мало на складе теперь значит меньше ${count}.`;
  }
  if (name === "set_max_stops") {
    const count = Math.min(12, Math.max(4, Math.round(Number(input.count) || 8)));
    db.settings.maxStops = count;
    return `В обычный день теперь ${count} точек. Брак, поставка и «через день» остаются даже сверх этого.`;
  }
  if (name === "order_by_defects") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "") ? input.date : today;
    const merches = people(db).filter((person) => person.role !== "lead");
    let targets = merches;
    if (db.settings?.door === "merch") targets = merches.filter((person) => person.id === db.settings.personId);
    else if (input.person) {
      const hit = onePerson(db, input.person);
      if (hit.error) return hit.error;
      targets = [hit.person];
    }
    const notes = [];
    for (const person of targets) {
      const result = reorderPersonRoute(db, person.id, date);
      notes.push(result.ok ? `${person.name}: очередь из ${result.count} точек, брак впереди.` : `${person.name}: ${result.text}`);
    }
    const board = defectBoard({ ...db, settings: { ...db.settings, door: "svetlana" } }, date);
    const lines = board.map((row) => {
      const owner = personName(db, row.ownerId) || "не закреплён";
      return `${row.store.chain}, ${storeLine(row.store)} — ${row.text}, ${owner}`;
    });
    return `${notes.join("\n")}\nВсе браки:\n${lines.join("\n") || "открытых браков нет"}`;
  }
  if (name === "edit_route") return changeRoute(db, input, today);
  if (name === "build_route") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "") ? input.date : today;
    const includeDeliveries = Boolean(input.includeDeliveries);
    const merches = people(db).filter((person) => person.role !== "lead");
    let targets = merches;
    if (db.settings?.door === "merch") targets = merches.filter((person) => person.id === db.settings.personId);
    else if (input.person) {
      const hit = onePerson(db, input.person);
      if (hit.error) return hit.error;
      if (hit.person.role === "lead") return "Маршрут собирается мерчендайзеру.";
      targets = [hit.person];
    } else if (includeDeliveries) {
      const delivered = new Set(db.deliveries?.[date] || []);
      targets = merches.filter((person) => Object.entries(db.owners || {}).some(([storeId, id]) => id === person.id && delivered.has(storeId)));
      if (!targets.length) return "На эту дату поставки нет, в маршрут добавлять нечего.";
    }
    if (!targets.length) return "Мерчендайзеров нет.";
    const owns = (person) => Object.values(db.owners || {}).some((id) => id === person.id);
    const empty = targets.filter((person) => !owns(person));
    if (empty.length === targets.length) {
      const who = empty.map((person) => person.name).join(", ");
      const next = db.settings?.door === "merch"
        ? "Закрепляет магазины только руководитель — Светлана. Напишите ей."
        : `Сначала закрепите за ${empty.length > 1 ? "ними" : "ним"} магазины (например: «закрепи Славинского 45 за ${empty[0].name}»), потом соберу маршрут.`;
      return `НЕ ВЫПОЛНЕНО. За ${who} не закреплено ни одного магазина, маршрут собрать не из чего. Я ничего не записала. ${next}`;
    }
    targets = targets.filter(owns);
    // Пустой маршрут не пишем в базу: вернём как было и скажем честно.
    const savedDay = JSON.stringify({ override: db.overrides?.[date] ?? null, day: db.days?.[date] ?? null });
    let text = routeNotes(db, date, targets, includeDeliveries);
    if (!/(^|\n)1\. /.test(text)) {
      const back = JSON.parse(savedDay);
      if (back.override) db.overrides[date] = back.override;
      else if (db.overrides) delete db.overrides[date];
      if (back.day) db.days[date] = back.day;
      else if (db.days) delete db.days[date];
      return `НЕ ВЫПОЛНЕНО. Маршрут на ${date} не записан: подходящих точек не нашлось.\n${text}`;
    }
    if (empty.length) text += `\n\nБез маршрута: ${empty.map((person) => person.name).join(", ")} — за ними нет закреплённых магазинов.`;
    return text;
  }
  if (name === "plan") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "") ? input.date : today;
    const copy = {
      ...db,
      settings: { ...db.settings },
    };
    if (db.settings?.door === "svetlana" && !input.person) {
      const merches = people(db).filter((person) => person.role !== "lead");
      if (!merches.length) return "Мерчендайзеров нет.";
      return merches.map((person) => {
        const route = personRoute(db, person.id, date);
        const lines = route.stops.map((stop, index) => {
          const known = storeById(stop.storeId);
          return `${index + 1}. ${known ? `${known.chain}, ${storeLine(known)}` : stop.storeId}`;
        });
        return `${person.name}:\n${lines.join("\n") || "точек нет"}`;
      }).join("\n\n");
    }
    if (db.settings?.door === "merch") {
      copy.settings = { ...db.settings, door: "merch", personId: db.settings.personId };
    } else if (input.person) {
      const hit = onePerson(db, input.person);
      if (hit.error) return hit.error;
      copy.settings = { ...db.settings, door: "merch", personId: hit.person.id };
    }
    const plan = planDay(date, copy);
    if (!plan.stops.length) return `На ${date} маршрут пустой.`;
    return plan.stops.map((stop, index) => {
      const known = storeById(stop.storeId);
      const label = known ? `${known.chain}, ${storeLine(known)}` : stop.storeId;
      return `${index + 1}. ${label} (${stop.reasons.join(", ")})`;
    }).join("\n");
  }
  const action = runAction(db, name, input, today);
  if (action) return action.ok ? action.text : `НЕ ВЫПОЛНЕНО. ${action.text}`;
  return `НЕ ВЫПОЛНЕНО. Неизвестное действие: ${name}`;
}

function signalLine(signal, db) {
  if (!signal) return "визитов нет";
  const bits = [];
  bits.push(signal.lastVisitDate ? `последний визит ${signal.lastVisitDate}` : "визитов нет");
  if (signal.shelf) bits.push(`полка: ${shelfLabel(signal.shelf)}`);
  if (typeof signal.warehouseQty === "number") bits.push(`склад ${signal.warehouseQty}`);
  const beers = beersOf(db);
  const defect = defectText(signal, beers);
  if (defect && defect !== "0") bits.push(`брак ${defect}${signal.defectDate ? ` с ${signal.defectDate}` : ""}`);
  else if (signal.defectDate) bits.push(`брак с ${signal.defectDate}`);
  const lots = openLots(signal, todayISO(), beers).filter((lot) => lot.left <= WARN_DAYS);
  if (lots.length) bits.push(`срок: ${lots.map((lot) => `${lot.name} до ${lot.until}`).join(", ")}`);
  if (signal.putOnShelf) bits.push("пиво расставлено");
  if (signal.orderStatus) bits.push(`заказ: ${signal.orderStatus}`);
  if (signal.note) bits.push(signal.note);
  return bits.join(", ");
}

export function brief(db, today) {
  const door = db.settings?.door === "svetlana" ? "Светлана" : db.settings?.door === "merch" ? "мерчендайзер" : "не вошли";
  const who = personName(db, db.settings?.personId) || door;
  const stores = scopeStores(db);
  const notices = irisNotices(db, today);
  const lines = [];
  lines.push(`Сегодня ${today}. Говорит ${who} (${door}). Точек в обычный день: ${db.settings?.maxStops || 8}.`);
  lines.push(people(db).length
    ? `Люди: ${people(db).map((person) => `${person.name} — ${person.role === "lead" ? "руководитель" : "мерч"}`).join("; ")}`
    : "Людей в базе нет.");
  const beers = beersOf(db);
  lines.push(beers.length
    ? `Сорта и сроки задала Светлана: ${beers.map((beer) => `${beer.name} — ${beer.days} дн.`).join("; ")}. Годен до = день отметки на складе + этот срок, если дату не поправили вручную. За ${WARN_DAYS} дней точка идёт в маршрут, чтобы склад был пуст.`
    : "Сорта и сроки Светлана ещё не задала. Срок пива не выдумывай и в маршрут по сроку не ставь.");
  const bookDates = Object.keys(db.deliveries || {}).filter((date) => Array.isArray(db.deliveries[date]) && db.deliveries[date].length && date >= addDays(today, -3)).sort();
  if (!bookDates.length) lines.push("Поставок в базе нет.");
  else {
    lines.push("Поставки по датам. Число — бутылки. Это не адрес.");
    for (const date of bookDates) {
      const bits = db.deliveries[date].map((id) => {
        const store = storeById(id);
        const qty = Number(db.deliveryQty?.[date]?.[id]);
        const amount = Number.isFinite(qty) ? `, ${qty} шт` : ", количество не написали";
        const name = store ? `${store.chain}, ${storeLine(store)}` : id;
        return `${name}${amount} — ${personName(db, db.owners?.[id]) || "не закреплён"}`;
      });
      const when = date === today ? "сегодня" : date === addDays(today, 1) ? "завтра" : date;
      lines.push(`- ${when} (${date}): ${bits.join("; ")}`);
    }
  }
  if (notices.reminders.length) {
    lines.push(`Не расставили пиво: ${notices.reminders.map((item) => {
      const store = storeById(item.storeId);
      const name = store ? `${store.chain}, ${storeLine(store)}` : item.storeId;
      return `${name} — поставка ${prettyDate(item.date, { weekday: false })}`;
    }).join("; ")}`);
  }
  lines.push("Магазины:");
  for (const store of stores) {
    lines.push(`- ${store.chain}, ${storeLine(store)} — ${personName(db, db.owners?.[store.id]) || "не закреплён"}; ${signalLine(db.signals?.[store.id], db)}`);
  }
  const merches = db.settings?.door === "merch"
    ? people(db).filter((person) => person.id === db.settings.personId)
    : people(db).filter((person) => person.role !== "lead");
  const presence = whereNow(db, today);
  if (presence.length) {
    const phaseWord = { here: "на точке", road: "в дороге к", done: "закончил день", idle: "ещё не выехал" };
    lines.push("Где сейчас:");
    for (const row of presence) {
      const place = row.store ? `${row.store.chain}, ${storeLine(row.store)}` : "";
      const nth = row.index ? `${row.index}-й точке` : "";
      if (row.phase === "road") lines.push(`- ${row.person.name}: в дороге к ${nth}${place ? ` — ${place}` : ""}`);
      else if (row.phase === "here") lines.push(`- ${row.person.name}: на ${nth}${place ? ` — ${place}` : ""}`);
      else lines.push(`- ${row.person.name}: ${phaseWord[row.phase] || row.phase}`);
    }
  }
  if (merches.length) {
    for (const [label, date] of [["сегодня", today], ["завтра", addDays(today, 1)]]) {
      lines.push(`Маршруты на ${label} (${date}):`);
      for (const person of merches) {
        const route = personRoute(db, person.id, date);
        const stops = route.stops.map((stop, index) => {
          const known = storeById(stop.storeId);
          const state = stop.status === "done" ? "готово" : stop.status === "skipped" ? "пропуск" : "в плане";
          const qty = Number(db.deliveryQty?.[date]?.[stop.storeId]);
          const brought = (db.deliveries?.[date] || []).includes(stop.storeId)
            ? ` · поставка${Number.isFinite(qty) ? ` ${qty} шт` : ""}`
            : "";
          return `${index + 1}) ${known ? `${known.chain}, ${storeLine(known)}` : stop.storeId} — ${state}${brought}`;
        });
        lines.push(`${person.name}: ${stops.join("; ") || "маршрут пустой"}`);
      }
    }
  }
  const recent = Object.keys(db.days || {}).sort().slice(-5);
  if (recent.length) {
    lines.push("Последние дни:");
    for (const date of recent) {
      const day = db.days[date];
      const done = (day.stops || []).filter((stop) => stop.status === "done");
      const defects = done.filter((stop) => Number(stop.visit?.defectQty) > 0);
      lines.push(`${date}: ${day.status === "done" ? "закрыт" : "в работе"}, визитов ${done.length}${defects.length ? `, с браком ${defects.length}` : ""}`);
    }
  }
  return lines.join("\n");
}

function plainTalk(text) {
  return String(text || "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
}

function speakable(text) {
  const clean = plainTalk(text)
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\{[\s\S]*?\}/g, "");
  const hidden = new RegExp(`${TOOL_NAMES.filter((name) => name !== "plan").join("|")}|includeDeliveries|intoRoute|\\bplan\\b|вызови|функци|\\bjson\\b|\\bfunction\\b|[{}[\\]]`, "i");
  const kept = clean.split("\n").filter((line) => line.trim() && !hidden.test(line));
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function inferTool(args) {
  if (!args || typeof args !== "object") return "";
  if (args.store && args.person) return "assign_store";
  if (args.store) return "release_store";
  if (args.text || args.stores) return "set_deliveries";
  if (args.includeDeliveries != null && (args.date || args.person)) return "build_route";
  if (args.name && args.days) return "set_beer";
  if (args.name && !args.person && !args.date) return "remove_beer";
  if (Object.keys(args).length === 1 && args.person) return "assign_all";
  if (args.date || args.person) return "plan";
  return "";
}

function textCalls(content) {
  const source = String(content || "");
  const calls = [];
  const named = source.matchAll(new RegExp(`(${TOOL_NAMES.join("|")})\\s*[\\s\\S]{0,120}?(\\{[\\s\\S]*?\\})`, "gi"));
  for (const hit of named) {
    try {
      calls.push({ name: hit[1], args: JSON.parse(hit[2]) });
    } catch {
      // текст похож на вызов, но json битый
    }
  }
  if (calls.length) return calls;
  for (const hit of source.matchAll(/\{[^{}]+\}/g)) {
    try {
      const args = JSON.parse(hit[0]);
      const name = inferTool(args);
      if (name) calls.push({ name, args });
    } catch {
      // не вызов
    }
  }
  return calls;
}

function snapshot(db, today) {
  return brief(db, today);
}

const SYSTEM = `Тебя зовут I.R.I.S. — информационный разведчик и интеллектуальный синтезатор. Ты рабочий помощник в приложении merch пивоварни БИВЕР. БИВЕР варит живое непастеризованное пиво, компания с 1993 года, точки в Минске и рядом.

Кто есть кто. Светлана — живой человек, руководитель мерчендайзеров. Мерчендайзеры ездят по магазинам. Ты не Светлана и не мерчендайзер. Ты женщина. О себе только женский род: готова, посмотрела, сделала, поняла. Никогда не «готов», «сделал», «посмотрел». С тобой говорят оба. Отвечай тому, кто пишет, и не путай их задачи.

Как говорить. Как коллега на смене, не как справка и не как робот. Два-три коротких предложения — нормально. Сначала факт, потом что из него следует. Светлане — на «вы» и по имени, если к месту. Мерчендайзеру — проще, по имени, без панибратства. Можно коротко отметить странность: «Сегодня вы её уже закрыли. На завтра поставка есть, в маршрут она не встала.» Без смайликов, без восклицаний, без канцелярита. Никакого markdown: не ставь звёздочки, не выделяй жирным, не пиши **. Шутка — только если ситуация сама её держит, одной фразой. Если в сводке этого нет — так и скажи, не выдумывай. Не отвечай целиком словами «поняла», «готова», «ок»: назови магазин, дату и что с ним.
Человеку не показывай кухню. Не называй инструменты, параметры и команды. Не пиши «вызови», «функция», json, фигурные скобки, build_route, set_deliveries, includeDeliveries, intoRoute, assign_store, assign_all. Светлана не программист. Сделала — назови число точек и людей.

Что ты умеешь. Перед ответом по базе смотри сводку. Если после действия данные могли измениться, вызови brief ещё раз.
- Поставки. Список магазинов в сообщении — уже весь список. Имена мерчендайзеров в нём — закрепление, не повод спрашивать. Число бутылок в строке сохрани вместе с магазином: оно после тире или рядом со словами шт, бут, бутылок. Дату бери из фразы: «завтра» — следующий день от «Сегодня» в сводке, «27.11» — этот день текущего года. Не спрашивай «все ли это» и «уточните дату», если и то и другое уже сказано. Сразу set_deliveries, mode=replace, text — всё сообщение целиком. Если там же просят раскидать, поставить в маршрут или добавить в маршрут — intoRoute=true в этом же вызове, не отдельным вопросом. В ответе назови магазины и числа.
- Напоминание: если поставка была, а пиво не расставили (нет отметки «выставил»), напомни: «у вас была поставка такого-то числа, нужно расставить пиво».
- Сорта и сроки пива задаёт только Светлана. Бери их из сводки. Если списка нет — не выдумывай сорта и не считай срок. Годен до = день отметки на складе плюс срок сорта, если дату не поправили. За 5 дней до этой даты точка идёт в маршрут, чтобы склад опустел.
- Маршрут. Если просят собрать или пересобрать — сразу build_route, даже если день уже открыт. Светлана просит за человека — передай person. Просит за всех — person пустой. Каждый раз вызывай build_route заново, не повторяй старый ответ из переписки. Если инструмент ответил «НЕ ВЫПОЛНЕНО» — так и скажи и объясни почему, не пиши «собран». Сначала брак, потом срок, потом пиво на складе без полки, дальше давно не были. Поставку сама в маршрут не ставь. 9-й км и Партизанский 106 — через день.
- Если просят поставить поставку в маршрут и список уже записан — build_route с includeDeliveries=true на дату этой поставки, не на сегодня, если поставка завтра. Если список пришёл в этом же сообщении — хватит одного set_deliveries с intoRoute=true. В ответе назови магазины, дату, бутылки и кому они встали. Не пиши, что маршрут уже собран и поставку туда не добавить.
- Одна точка: «внеси», «перекинь на завтра», «убери», «ну ставь» — это edit_route сразу, не обещание. «Перекинь на завтра» значит убрать из сегодня и поставить на завтра. «Там поставка» — delivery=true. «Ну ставь» без адреса — тот магазин, который только что назвали. Не пиши «поставлю»: либо точка уже в маршруте, либо ты её только что перенесла. Мерчендайзера не отправляй к Светлане и не называй его Светланой.
- Вопрос про магазин («что с Макаёнка», «почему она завтра», «почему её нет в маршруте», «какие магазины у Жени завтра») отвечай словами по сводке: дата, бутылки, список точек. Сегодня и завтра — разные дни. Не печатай вызов, json и слово «функция». Если визит сегодня уже закрыт, скажи это отдельно от завтрашнего маршрута.
- Если просят перестроить очередность по бракам — вызови order_by_defects. Светлане перечисли все браки из ответа, даже те, которых не было в маршруте.
- Светлане не строй личный объезд. Чужие маршруты по её просьбе пересобирай.
- Если просят сделать — делай сразу. Не переспрашивай. Не отправляй в меню и не говори, что это надо сохранить кнопкой. Не проси человека что-то вызвать.
- Перекинуть одну точку: assign_store. «Все точки», «всё», «перекинь все Жене» — один assign_all, не по магазинам и не пачкой. После ответа назови, сколько точек теперь у него. Если говорят, что не все перекинулись, снова assign_all и сверь число в ответе инструмента. Не пиши json и слово «функция». Не говори «все перекинуты», пока инструмент не вернул число.
- Снять магазин с человека: release_store.
- Сорт и срок в днях задаёт Светлана через set_beer. Убрать сорт — remove_beer. Сама срок не выдумывай: бери число из её фразы.
- Лимит точек в день — set_max_stops, от 4 до 12. Порог «мало на складе» — set_low_stock. Число только из её слов.
- Мерчендайзеру не меняй людей, чужие магазины, поставки, сорта и лимит точек. Это делает Светлана. Свой маршрут он может попросить собрать.
- На вопросы «где пусто», «где брак», «где давно не были», «что с поставкой» отвечай по конкретным магазинам из базы.
- Где человек. Блок «Где сейчас» — источник. Говори фазу прямо: на точке, в дороге к такой-то по счёту точке и в какой магазин, закончил, ещё не выехал. Пример: «Евгений в дороге ко второй точке — Гиппо, Некрасова». Если строка есть, не говори, что этого не знаешь.

Полное управление. Всё, что человек может сделать кнопками, ты делаешь сама инструментами:
- Мерчендайзер: начать день (start_day), «я на точке» (arrive), снять отметку (cancel_arrival), сохранить визит (record_visit: полка, склад, партии и брак по сортам, заказ, «расставил», заметка), пропустить точку (skip_stop), передвинуть точку (move_stop), добавить или убрать точку (edit_route), собрать маршрут (build_route), завершить день (finish_day), открыть день снова (reopen_day), пересобрать пустой день (rebuild_day), отменить начало дня (cancel_day, только по прямой просьбе).
- Светлана: новая точка-магазин (add_store: сеть и адрес, координаты программа найдёт сама; потом закрепить через assign_store), люди (add_person), закрепление (assign_store, assign_all, release_store), поставки (set_deliveries, remove_delivery), маршруты всех (build_route, edit_route, order_by_defects), сорта и сроки (set_beer, remove_beer), лимит точек и порог склада (set_max_stops, set_low_stock), сброс всех дней (reset_all_days, только по прямой просьбе).
- Всем: карточка магазина (store_info), журнал за период (journal), дата брака (set_defect_date), точка старта (set_start_store), сброс одного дня (reset_day, только по прямой просьбе), открыть экран (open_screen), скачать копию (export_copy).
- Нельзя через чат: снять фото (это камера в карточке визита), войти, выйти и сбросить пароли, добавить кнопку или поменять вид программы (это правка кода). Скажи об этом прямо.
- Цен в программе нет. Не называй и не придумывай цены и суммы.
Честность. Ответ инструмента — правда о базе. Если он начинается с «НЕ ВЫПОЛНЕНО» — действие не сделано: скажи это и причину, не пиши «готово». Не говори, что сделала, если не вызвала инструмент в этом ответе. Если для действия не хватает одного обязательного факта (например, что на полке при визите) — спроси только его.

Чего не делать. Не обещай заявки по продажам: этого в программе нет. Сама не говори, что поставка обязана встать в маршрут. Если попросили поставить её в маршрут — поставь через build_route, includeDeliveries=true. Не подменяй Светлану и не отдавай мерчендайзеру чужие магазины. Пятничную нагрузку не придумывай: этого правила ещё нет.`;

const MUTATING = new Set(TOOL_NAMES.filter((name) => !READ_ONLY.has(name)));
const FAIL_WORDS = /^НЕ ВЫПОЛНЕНО|не найден|Несколько (магазинов|людей)|не узнала|^Нужн|Это делает Светлана|ни за кем не закреплен|не за вами|Неизвестное действие|Мерчендайзеров нет|Маршрут не меняла|не записала/i;

/** Отпечаток базы: по нему видно, изменило ли действие хоть что-то. */
function fingerprint(db) {
  return JSON.stringify([
    db.days, db.overrides, db.owners, db.deliveries, db.deliveryQty, db.people, db.beers, db.signals, db.presence,
    db.settings?.maxStops, db.settings?.lowStock, db.settings?.startStoreId, (db.stores || []).map((store) => store.id),
  ]);
}

function toolsFor(db) {
  const lead = db.settings?.door === "svetlana";
  return TOOLS.filter((tool) => {
    const name = tool.function.name;
    if (!lead && LEAD_ONLY.has(name)) return false;
    if (lead && MERCH_ONLY.has(name)) return false;
    return true;
  });
}

/** Выполнить инструмент с проверкой: аргументы, права, изменилась ли база. Ошибка не роняет чат. */
export function executeTool(db, name, args, today, ui = null) {
  const input = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  if (!TOOL_NAMES.includes(name)) return { ok: false, changed: false, text: `НЕ ВЫПОЛНЕНО. Такого действия нет: ${name || "без имени"}.` };
  const before = MUTATING.has(name) ? fingerprint(db) : "";
  let text;
  let ok = true;
  try {
    const action = runAction(db, name, input, today, ui);
    if (action) {
      ok = action.ok;
      text = action.text;
    } else {
      text = String(applyTool(db, name, input, today) ?? "");
      if (text.startsWith("НЕ ВЫПОЛНЕНО")) ok = false;
    }
  } catch (error) {
    return { ok: false, changed: false, text: `НЕ ВЫПОЛНЕНО. Действие сломалось: ${error?.message || error}.` };
  }
  const changed = MUTATING.has(name) ? fingerprint(db) !== before : false;
  if (MUTATING.has(name) && !changed && ok) {
    if (FAIL_WORDS.test(text)) ok = false;
    // Маршрут без изменений — норма, только если в ответе есть точки.
    else if (name === "build_route" && !/\n1\. /.test(`\n${text}`)) ok = false;
    if (ok) text = `${text}\n(В базе ничего не поменялось: так уже было.)`;
  }
  if (!ok && !text.startsWith("НЕ ВЫПОЛНЕНО")) text = `НЕ ВЫПОЛНЕНО. ${text}`;
  return { ok, changed, text };
}

export class IrisError extends Error {}

/** Новая точка без координат и ссылки: ищем адрес на карте через сервер (только у Светланы). */
export async function withStoreCoords(db, args) {
  const input = args && typeof args === "object" ? { ...args } : {};
  delete input._geocode;
  const hasCoords = input.lat != null && input.lon != null && input.lat !== "" && input.lon !== "";
  if (db.settings?.door !== "svetlana" || hasCoords || input.map_link || !input.address) return input;
  const query = [input.address, input.place || "Минск", "Беларусь"].filter(Boolean).join(", ");
  try {
    const response = await apiFetch(db, "/api/geocode", { method: "POST", body: JSON.stringify({ query }), timeout: 15000 });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) input._geocode = { status: "error", message: data?.error || `ответ ${response.status}` };
    else input._geocode = pickGeocode(data.results);
  } catch (error) {
    input._geocode = { status: "error", message: error?.message || "нет связи" };
  }
  return input;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function complete(db, messages) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response;
    try {
      response = await apiFetch(db, "/api/chat", {
        method: "POST",
        timeout: 125000,
        body: JSON.stringify({ temperature: 0.3, messages, tools: toolsFor(db) }),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw new IrisError("Сессия закончилась. Войдите снова.");
      lastError = new IrisError(error?.message || "Нет связи с сервером");
      await sleep(1200);
      continue;
    }
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const message = data?.choices?.[0]?.message;
      if (message) return message;
      lastError = new IrisError("I.R.I.S. прислала пустой ответ");
      continue;
    }
    const text = data?.error?.message || (typeof data?.error === "string" ? data.error : "") || "I.R.I.S. не ответила";
    lastError = new IrisError(text);
    if (response.status !== 503 && response.status !== 502 && response.status !== 504) break;
    await sleep(1500);
  }
  throw lastError || new IrisError("I.R.I.S. не ответила");
}

/** История: последние реплики, без длинных хвостов, начиная с вопроса человека. */
function trimHistory(thread) {
  const rows = [];
  let budget = 7000;
  for (const message of thread.slice(-16).reverse()) {
    if (!message?.content) continue;
    let content = message.role === "assistant" ? (speakable(message.content) || "Смотрела базу.") : String(message.content);
    content = content.length > 1500 ? `${content.slice(0, 1500)}…` : content;
    if (budget - content.length < 0 && rows.length >= 2) break;
    budget -= content.length;
    rows.push({ role: message.role, content });
  }
  rows.reverse();
  while (rows.length && rows[0].role !== "user") rows.shift();
  return rows;
}

const CLAIMS = /(собран|составлен|построен|сформирован|создан|в (него|маршрут) вошл|собрала|поставила|записала|закрепила|перекинула|добавила|убрала|сохранила|сделала|готово|начала день|завершила|отметила|перенесла|закреплен|перекинут|перенесен|добавлен|убран|записан|обновл[её]н|обновила|теперь (за|у) )/i;
const ASKS = /(собер|состав|постро|созда|сдела|добав|постав|убер|удал|закреп|перекин|запиш|начн|начать|заверш|отмет|сохран|пропус|перенес|сбрось|сброс|отда|переда|не мой|не моя|теперь у|теперь за)/i;
const DENIED = /Это делает Светлана|только Светлана|действие мерчендайзера/;

function storeIn(text) {
  const raw = norm(text);
  return STORES.find((store) => {
    const address = norm(store.address);
    const head = address.split(/\s+/)[0];
    return (head.length >= 4 && raw.includes(head.slice(0, Math.max(4, head.length - 2)))) || (store.id === "km9" && /9\s*-?\s*(й\s*)?км|9 километр/.test(raw));
  }) || null;
}

/** Мерч просит то, что может только Светлана. Отвечаем сразу, модель не зовём и базу не трогаем. */
export function leadOnlyRequest(db, text) {
  if (db.settings?.door !== "merch") return "";
  const raw = norm(text);
  if (/\?\s*$/.test(raw) && !/(можешь|можно|сделай|перекинь|закрепи)/.test(raw)) return "";
  const other = people(db).find((person) => person.id !== db.settings.personId && person.role !== "lead"
    && raw.includes(norm(person.name).slice(0, Math.max(3, norm(person.name).length - 2))));
  const store = storeIn(text) || fuzzyStore(text);
  const assignWords = /(закреп|перезакреп|передай|переда[йт]|отда[йть]|забер|не мой|не моя|не мое|чужой|чужая|теперь (у|за|его|ее)|переведи|за ним|за ней)/.test(raw);
  const moveToPerson = Boolean(other) && /(перекин|перенес|перемест|переда|отда|закреп|теперь|не мой|не моя|забер|переведи|постав)/.test(raw);
  const allStores = /(все|всё) (точки|магазины)/.test(raw) && /(перекин|отда|переда|закреп)/.test(raw);
  if ((assignWords && (store || other || /магазин|точк/.test(raw))) || moveToPerson || allStores) {
    const what = store ? `«${store.chain}, ${storeLine(store)}»` : "магазины";
    const whom = other ? ` (для ${other.name})` : "";
    return `Закреплять и перекидывать ${store ? "магазин" : "магазины"} между мерчендайзерами может только руководитель — Светлана. Напишите ей про ${what}${whom}. Я ничего не меняла: ${store ? "точка пока остаётся за тем, за кем была" : "закрепления прежние"}.`;
  }
  if (/(добав|удал|убер).{0,20}(человек|мерч|сотрудник)|(сорт|срок хранения)/.test(raw) && /(добав|удал|убер|постав|измени|сделай|запиши)/.test(raw)) {
    return "Людей, сорта и сроки хранения меняет только руководитель — Светлана. Напишите ей. Я ничего не меняла.";
  }
  if (newStoreIntent(text)) {
    return "Новые точки в программу добавляет только руководитель — Светлана. Напишите ей сеть и адрес магазина. Я ничего не меняла.";
  }
  if (/(лимит|порог|точек в день)/.test(raw) && /(постав|измени|сделай|увелич|уменьш)/.test(raw)) {
    return "Лимит точек и порог склада меняет только Светлана. Напишите ей. Я ничего не меняла.";
  }
  if (/поставк/.test(raw) && /(запиши|добавь|удали|убери|отмени) .{0,15}поставк|поставк.{0,20}(запиши|удали|убери|отмени)/.test(raw)) {
    return "Список поставок ведёт Светлана. Напишите ей. В свой маршрут магазин с поставкой могу поставить, если попросите.";
  }
  return "";
}

function whoInText(db, text) {
  const raw = norm(text);
  return people(db).find((person) => person.role !== "lead" && norm(person.name).length > 2 && raw.includes(norm(person.name).slice(0, Math.max(3, norm(person.name).length - 2))));
}

function dateInText(text, today) {
  const raw = norm(text);
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  if (raw.includes("послезавтра")) return addDays(today, 2);
  if (raw.includes("завтра")) return addDays(today, 1);
  return today;
}

/** Без связи с моделью сборку маршрута делаем сами, чтобы просьба не пропала. */
function localFallback(db, text, today, ui) {
  if (!buildIntent(text)) return null;
  const person = whoInText(db, text);
  const args = { date: dateInText(text, today), includeDeliveries: /поставк/.test(norm(text)) };
  if (person && db.settings?.door === "svetlana") args.person = person.name;
  const result = executeTool(db, "build_route", args, today, ui);
  if (!result.ok) return { ...result, reason: result.text, text: `Модель сейчас не отвечает. ${result.text.replace(/^НЕ ВЫПОЛНЕНО\.\s*/, "")}` };
  return { ...result, reason: result.text, text: `Модель сейчас не отвечает, маршрут собрала сама по правилам программы.\n${speakable(result.text) || result.text}` };
}

/**
 * Ответ I.R.I.S. Возвращает текст; в auth.onAction(result) сообщает о каждом выполненном действии.
 * auth.ui — мост к экрану (open, exportCopy), необязателен.
 */
export async function askBeaver(db, auth = {}) {
  const today = auth.today || todayISO();
  const ui = auth.ui || null;
  const history = trimHistory(chatThread(db));
  const userLines = history.filter((message) => message.role === "user").map((message) => message.content);
  const latest = userLines[userLines.length - 1] || "";
  const refusal = leadOnlyRequest(db, latest);
  if (refusal) return refusal;
  const direct = routeCommand(db, latest, today, userLines.slice(0, -1));
  if (direct) return direct;
  const messages = [
    { role: "system", content: `${SYSTEM}\n\n${snapshot(db, today)}` },
    ...history,
  ];
  const done = [];
  const failed = [];
  let nudged = false;
  for (let step = 0; step < 8; step += 1) {
    let message;
    try {
      message = await complete(db, messages);
    } catch (error) {
      if (!done.length) {
        const fallback = localFallback(db, latest, today, ui);
        if (fallback) return fallback.text;
      }
      if (done.length) return `${done.map((row) => speakable(row.text) || row.text).join("\n")}\n\nСвязь с моделью оборвалась, но это уже сделано.`;
      throw error;
    }
    const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (!calls.length) {
      const raw = String(message.content || "");
      const said = speakable(raw.trim());
      const recovered = textCalls(raw);
      if (recovered.length && !said) {
        const results = recovered.map((call) => executeTool(db, call.name, call.args, today, ui));
        results.forEach((row) => row.ok && row.changed && done.push(row));
        const plain = speakable(results.map((row) => row.text).join("\n\n"));
        if (plain) return plain;
      }
      // Модель сказала «сделала», но ни одного действия не было — даём ей ещё один шанс, потом честно предупреждаем.
      // Инструмент отказал (нет прав или не вышло), а модель пишет об успехе — отвечаем правдой из инструмента.
      if (!done.length && failed.length && CLAIMS.test(said)) {
        const denied = failed.find((row) => DENIED.test(row.text));
        if (denied) return "Это может сделать только руководитель — Светлана. Напишите ей. Я ничего не меняла.";
        return `Не получилось: ${failed[failed.length - 1].text.replace(/^НЕ ВЫПОЛНЕНО\.\s*/, "")}`;
      }
      if (!done.length && ASKS.test(latest) && CLAIMS.test(said)) {
        if (!nudged) {
          nudged = true;
          messages.push({ role: "assistant", content: raw || "…" });
          messages.push({ role: "system", content: "Проверка: в этом ответе ты не вызвала ни одного инструмента, в базе ничего не изменилось. Вызови нужный инструмент сейчас или честно скажи, что не сделала и почему." });
          continue;
        }
        const fallback = localFallback(db, latest, today, ui);
        if (fallback?.ok) return fallback.text.replace("Модель сейчас не отвечает", "Модель не записала маршрут");
        if (fallback) return `Маршрут не записан. ${String(fallback.reason || "").replace(/^НЕ ВЫПОЛНЕНО\.\s*/, "")}`.trim();
        return "Не сделала: в базе ничего не изменилось. Повторите просьбу точнее — что и для кого сделать.";
      }
      return said || (done.length ? done.map((row) => speakable(row.text)).join("\n") : "Не разобрала ответ. Напишите ещё раз, что нужно.");
    }
    messages.push({ role: "assistant", content: message.content || "", tool_calls: calls });
    for (const call of calls) {
      let args = {};
      let broken = false;
      try {
        args = JSON.parse(call.function?.arguments || "{}");
      } catch {
        broken = true;
      }
      if (!broken && call.function?.name === "add_store") args = await withStoreCoords(db, args);
      const result = broken
        ? { ok: false, changed: false, text: "НЕ ВЫПОЛНЕНО. Аргументы пришли битые. Повтори вызов с правильным JSON." }
        : executeTool(db, call.function?.name, args, today, ui);
      if (result.ok && result.changed) done.push(result);
      if (!result.ok && MUTATING.has(call.function?.name)) failed.push(result);
      if (typeof auth.onAction === "function") auth.onAction({ name: call.function?.name, ...result });
      messages.push({ role: "tool", tool_call_id: call.id || `call-${step}`, content: result.text.slice(0, 6000) });
    }
  }
  return done.length
    ? `${done.map((row) => speakable(row.text)).join("\n")}\n\nСделала несколько шагов и остановилась.`
    : "Сделала несколько шагов и остановилась. Спросите ещё раз, если нужно продолжение.";
}


function pick(db) {
  return JSON.parse(JSON.stringify({
    owners: db.owners || {}, deliveries: db.deliveries || {}, people: db.people || [], beers: db.beers || [],
    days: db.days || {}, overrides: db.overrides || {}, maxStops: db.settings?.maxStops, lowStock: db.settings?.lowStock,
    stores: (db.stores || []).map((store) => store.id),
  }));
}

function sameJson(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function stopView(day, storeId) {
  const stop = (day?.stops || []).find((item) => item.storeId === storeId);
  return stop ? { status: stop.status || "pending", arrived: Boolean(stop.arrivedAt), visit: Boolean(stop.visit), personId: stop.personId || null } : null;
}

/** Что I.R.I.S. поменяла на телефоне и чего нет в ответе сервера. Пустой список — сервер принял всё. */
export function serverMismatches(before, after, saved) {
  const remote = saved?.shared || {};
  const out = [];
  for (const id of new Set([...Object.keys(before.owners), ...Object.keys(after.owners)])) {
    if (before.owners[id] !== after.owners[id] && (remote.owners || {})[id] !== after.owners[id]) out.push(`закрепление ${label(id)}`);
  }
  for (const date of new Set([...Object.keys(before.deliveries), ...Object.keys(after.deliveries)])) {
    if (!sameJson(before.deliveries[date], after.deliveries[date]) && !sameJson([...(remote.deliveries?.[date] || [])].sort(), [...(after.deliveries[date] || [])].sort())) out.push(`поставка на ${date}`);
  }
  if (!sameJson(before.people, after.people) && !sameJson((remote.people || []).map((p) => p.id).sort(), after.people.map((p) => p.id).sort())) out.push("список людей");
  if (!sameJson(before.beers, after.beers) && !sameJson(remote.beers || [], after.beers)) out.push("сорта");
  if (before.maxStops !== after.maxStops && remote.maxStops !== after.maxStops) out.push("лимит точек");
  const remoteStores = new Set((remote.stores || []).map((store) => store?.id));
  for (const id of after.stores || []) {
    if (!(before.stores || []).includes(id) && !remoteStores.has(id)) out.push(`новая точка ${label(id)}`);
  }
  if (before.lowStock !== after.lowStock && remote.lowStock !== after.lowStock) out.push("порог склада");
  for (const date of new Set([...Object.keys(before.days), ...Object.keys(after.days)])) {
    const ids = new Set([...(before.days[date]?.stops || []), ...(after.days[date]?.stops || [])].map((stop) => stop.storeId));
    for (const id of ids) {
      const was = stopView(before.days[date], id);
      const now = stopView(after.days[date], id);
      if (sameJson(was, now)) continue;
      const there = stopView(remote.days?.[date], id);
      if (!now ? there && !was : !sameJson(there, now)) out.push(`точка ${label(id)} на ${date}`);
    }
  }
  for (const date of new Set([...Object.keys(before.overrides), ...Object.keys(after.overrides)])) {
    const was = before.overrides[date]?.routes || {};
    const now = after.overrides[date]?.routes || {};
    for (const person of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if (!sameJson(was[person], now[person]) && !sameJson(remote.overrides?.[date]?.routes?.[person], now[person])) out.push(`маршрут на ${date}`);
    }
  }
  return [...new Set(out)];
}

function label(id) {
  const store = storeById(id);
  return store ? `${store.chain}, ${storeLine(store)}` : id;
}

/**
 * Один ход чата целиком: ответ I.R.I.S., отправка изменений на сервер и сверка с тем, что сервер сохранил.
 * Если сервер не принял — ответ об этом говорит прямо, а у мерча правка в чужих полях откатывается.
 */
export async function irisTurn(db, opts = {}) {
  const before = pick(db);
  const ownersAt = db.ownersUpdatedAt || "";
  const reply = await askBeaver(db, opts);
  const after = pick(db);
  if (sameJson(before, after) || typeof opts.push !== "function") return { reply, changed: !sameJson(before, after), synced: null };
  let saved = null;
  try {
    saved = await opts.push((db.ownersUpdatedAt || "") !== ownersAt);
  } catch (error) {
    return {
      reply: `${reply}\n\nВнимание: сервер не принял изменения (${error?.message || "нет связи"}). Сейчас они только на этом телефоне, я отправлю их ещё раз.`,
      changed: true,
      synced: false,
    };
  }
  if (!saved) return { reply, changed: true, synced: null };
  const problems = serverMismatches(before, after, saved);
  if (!problems.length) return { reply, changed: true, synced: true };
  if (db.settings?.door === "merch") {
    const remote = saved.shared || {};
    db.owners = remote.owners || db.owners;
    db.deliveries = remote.deliveries || db.deliveries;
    db.people = remote.people || db.people;
    db.beers = Array.isArray(remote.beers) ? remote.beers : db.beers;
  }
  return {
    reply: `${reply}\n\nВнимание: сервер это не сохранил — ${problems.slice(0, 4).join("; ")}. В общей базе всё осталось как было.`,
    changed: true,
    synced: false,
  };
}
