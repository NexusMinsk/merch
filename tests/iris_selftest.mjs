// Самопроверка I.R.I.S.: каждый инструмент на пробной базе, права ролей и сборка маршрута.
// Запуск из папки проекта: node tests/iris_selftest.mjs
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const { executeTool, routeCommand, buildIntent } = await import("../js/agent.js");
const { emptyDb, normalize } = await import("../js/db.js");
const { STORES, addDays, personRoute, todayISO } = await import("../js/model.js");

const today = todayISO();
const tomorrow = addDays(today, 1);
let failed = 0;
let passed = 0;

function check(label, condition, detail = "") {
  if (condition) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL ${label}${detail ? `\n     ${String(detail).split("\n").join("\n     ")}` : ""}`);
  }
}

function sample(door, personId) {
  const db = emptyDb();
  db.settings.door = door;
  db.settings.personId = personId;
  db.settings.signedIn = true;
  db.people = [
    { id: "svetlana", name: "Светлана", role: "lead" },
    { id: "m-jay7cvc2", name: "Евгений", role: "merch" },
    { id: "m-art02", name: "Артём", role: "merch" },
  ];
  STORES.forEach((item, index) => { db.owners[item.id] = index % 2 ? "m-art02" : "m-jay7cvc2"; });
  db.beers = [{ id: "biver-light", name: "Светлое", days: 30 }];
  db.signals[STORES[0].id] = { lastVisitDate: addDays(today, -6), shelf: "low", defectDate: addDays(today, -2), defects: [{ beerId: "biver-light", qty: 2 }], defectQty: 2 };
  return normalize(db);
}

function run(db, name, args, expectOk = true, expectChange = null) {
  const result = executeTool(db, name, args, today);
  check(`${db.settings.door}:${name} ok=${expectOk}`, result.ok === expectOk, result.text);
  if (expectChange != null) check(`${db.settings.door}:${name} changed=${expectChange}`, result.changed === expectChange, result.text);
  return result;
}

// 1. Перехват фраз: «составь маршрут» не должен превращаться в правку одной точки из прошлой фразы.
const lead = sample("svetlana", "svetlana");
const earlier = ["поставь Некрасова на завтра"];
for (const phrase of ["составь маршрут на завтра", "поставь маршрут на завтра Артёму", "собери маршрут Евгению", "создай маршрут Жене на завтра", "давай, делай маршрут"]) {
  check(`routeCommand не перехватывает «${phrase}»`, routeCommand(structuredClone(lead), phrase, today, earlier) === "");
  check(`buildIntent «${phrase}»`, buildIntent(phrase) || phrase.startsWith("давай"));
}
check("«внеси Некрасова на завтра» — правка точки", routeCommand(structuredClone(lead), "внеси Некрасова на завтра", today, []) !== "");

// 2. Светлана: все её действия.
run(lead, "brief", {});
run(lead, "list_stores", {});
run(lead, "list_people", {});
run(lead, "add_person", { name: "Олег", role: "merch" }, true, true);
run(lead, "assign_store", { store: "Некрасова", person: "Артём" }, true, true);
run(lead, "release_store", { store: "Некрасова" }, true, true);
run(lead, "assign_store", { store: "Некрасова", person: "Евгений" }, true, true);
run(lead, "assign_store", { store: "Нет такого 999", person: "Евгений" }, false, false);
run(lead, "set_beer", { name: "Тёмное", days: 20 }, true, true);
run(lead, "remove_beer", { name: "Тёмное" }, true, true);
run(lead, "set_deliveries", { text: "Макаёнка 11 — 24\nТолбухина 4 — 12", date: tomorrow, mode: "replace" }, true, true);
run(lead, "remove_delivery", { store: "Толбухина", date: tomorrow }, true, true);
run(lead, "set_low_stock", { count: 10 }, true, true);
run(lead, "set_max_stops", { count: 6 }, true, true);
const built = run(lead, "build_route", { date: tomorrow, person: "Евгений" }, true, true);
check("маршрут Евгения на завтра записан", personRoute(lead, "m-jay7cvc2", tomorrow).stops.length > 0, built.text);
run(lead, "build_route", { date: tomorrow }, true);
run(lead, "edit_route", { store: "Толбухина 4", addDate: tomorrow }, true);
run(lead, "edit_route", { store: "Толбухина 4", removeDate: tomorrow }, true, true);
run(lead, "order_by_defects", { date: tomorrow }, true);
run(lead, "plan", { date: tomorrow, person: "Евгений" });
run(lead, "store_info", { store: "Некрасова" });
run(lead, "journal", {});
run(lead, "set_defect_date", { store: "Некрасова", date: today }, true, true);
run(lead, "set_start_store", { store: "Макаёнка" }, true, true);
run(lead, "start_day", {}, false, false); // день ведёт мерч
run(lead, "reset_day", { date: tomorrow }, false, false); // без confirm
run(lead, "open_screen", { screen: "routes" }, false); // без экрана в тесте
run(lead, "no_such_tool", {}, false, false);

// 3. Мерч Евгений: свой день целиком.
const merch = sample("merch", "m-jay7cvc2");
for (const name of ["add_person", "assign_store", "assign_all", "set_deliveries", "set_beer", "set_max_stops", "reset_all_days", "remove_delivery"]) {
  run(merch, name, { name: "X", role: "lead", store: "Некрасова", person: "Евгений", count: 5, days: 3, text: "Некрасова", confirm: true }, false, false);
}
run(merch, "start_day", {}, false, false); // маршрута ещё нет
run(merch, "build_route", { date: today }, true, true);
check("маршрут мерча на сегодня есть", personRoute(merch, "m-jay7cvc2", today).stops.length > 0);
run(merch, "start_day", {}, true, true);
const first = merch.days[today].stops[0];
const firstStore = STORES.find((item) => item.id === first.storeId);
const firstName = `${firstStore.chain} ${firstStore.address}`;
run(merch, "arrive", { store: firstName }, true, true);
run(merch, "record_visit", { store: firstName }, false, false); // нет полки
run(merch, "record_visit", { store: firstName, shelf: "low", lots: [{ beer: "Светлое", qty: 6 }], defects: [{ beer: "Светлое", qty: 1 }], orderStatus: "not_needed", note: "проверка" }, true, true);
check("визит записан", merch.days[today].stops[0].status === "done" && merch.signals[first.storeId]?.lastVisitDate === today);
if (merch.days[today].stops.length > 2) {
  const third = STORES.find((item) => item.id === merch.days[today].stops[2].storeId);
  run(merch, "move_stop", { store: `${third.chain} ${third.address}`, position: 2 }, true, true);
  run(merch, "skip_stop", { store: `${third.chain} ${third.address}` }, true, true);
}
run(merch, "edit_route", { store: "Некрасова", addDate: tomorrow }, true);
run(merch, "finish_day", {}, true, true);
run(merch, "reopen_day", {}, true, true);
run(merch, "rebuild_day", {}, false, false); // уже есть визиты
run(merch, "cancel_day", {}, false, false); // без confirm
run(merch, "cancel_day", { confirm: true }, true, true);

// 4. Корень бага: второй мерч собирает маршрут в уже начатом дне — точки должны появиться.
const artem = sample("merch", "m-art02");
artem.days[today] = { status: "active", personId: "m-jay7cvc2", stops: [{ storeId: STORES[0].id, personId: "m-jay7cvc2", status: "pending", reasons: ["control"] }] };
run(artem, "build_route", { date: today }, true, true);
check("Артём: точки добавились в начатый день", artem.days[today].stops.some((stop) => stop.personId === "m-art02"));

// 9. Новая точка (add_store): только Светлана, без дублей, координаты не выдумываются, сервер сверяется.
{
  const { leadOnlyRequest, serverMismatches, withStoreCoords } = await import("../js/agent.js");
  const { coordsFromLink, pickGeocode } = await import("../js/iris-actions.js");
  const { applyShared } = await import("../js/sync.js");
  const boss = sample("svetlana", "svetlana");
  const countBefore = STORES.length;
  const added = run(boss, "add_store", { chain: "Санта", address: "Ленина 5", lat: 53.9001, lon: 27.5602 }, true, true);
  check("add_store: точка в общем списке", STORES.length === countBefore + 1 && boss.stores.length === 1, added.text);
  check("add_store: ответ называет точку", /Добавила точку: Санта, Ленина 5/.test(added.text), added.text);
  const newId = boss.stores[0]?.id;
  run(boss, "add_store", { chain: "санта", address: "ул. Ленина 5", lat: 53.9001, lon: 27.5602 }, false, false);
  const dupBuiltin = run(boss, "add_store", { chain: "Санта", address: "Макаёнка 11", lat: 53.92, lon: 27.62 }, false, false);
  check("add_store: встроенный дубль назван", /уже есть/.test(dupBuiltin.text), dupBuiltin.text);
  const near = run(boss, "add_store", { chain: "Санта", address: "Ленина 5А", lat: 53.90012, lon: 27.56025 }, false, false);
  check("add_store: та же сеть в 50 м — переспросить", /уже есть/.test(near.text), near.text);
  run(boss, "add_store", { chain: "Санта", address: "Ленина" , lat: 53.95, lon: 27.6 }, false, false);
  run(boss, "add_store", { chain: "Санта", address: "Мира 1", lat: 55.75, lon: 37.61 }, false, false);
  const noCoords = run(boss, "add_store", { chain: "Гиппо", address: "Мира 1" }, false, false);
  check("add_store: без координат не выдумывает", /Не нашла|ссылку/.test(noCoords.text), noCoords.text);
  const amb = run(boss, "add_store", { chain: "Гиппо", address: "Мира 1", _geocode: pickGeocode([{ lat: 53.91, lon: 27.55, name: "Мира 1, Минск" }, { lat: 54.05, lon: 27.30, name: "Мира 1, Заславль" }]) }, false, false);
  check("add_store: два места на карте — спросить", /несколько мест/.test(amb.text) && /Заславль/.test(amb.text), amb.text);
  check("pickGeocode: рядом стоящие ответы — одно место", pickGeocode([{ lat: 53.91, lon: 27.55 }, { lat: 53.9105, lon: 27.5505 }]).status === "ok");
  check("pickGeocode: ответ далеко от Минска отброшен", pickGeocode([{ lat: 55.7, lon: 37.6 }]).status === "none");
  const yl = coordsFromLink("https://yandex.ru/maps/?ll=27.561900%2C53.902300&pt=27.5619,53.9023&z=17");
  check("ссылка Яндекс Карт → широта/долгота", yl && Math.abs(yl.lat - 53.9023) < 1e-6 && Math.abs(yl.lon - 27.5619) < 1e-6, JSON.stringify(yl));
  const gl = coordsFromLink("https://www.google.com/maps/place/x/@53.9101,27.5502,17z");
  check("ссылка Google Карт → широта/долгота", gl && Math.abs(gl.lat - 53.9101) < 1e-6, JSON.stringify(gl));
  run(boss, "add_store", { chain: "Евроопт", address: "Притыцкого 29", map_link: "https://yandex.ru/maps/?pt=27.4818,53.9077&z=17" }, true, true);
  // Геокодер через сервер (fetch подменён): одно место → точка добавлена.
  const realFetch = globalThis.fetch;
  boss.settings.apiBase = "http://test.local";
  boss.settings.token = "t";
  let asked = "";
  globalThis.fetch = async (url, opts) => {
    asked = `${url} ${opts?.body || ""}`;
    return new Response(JSON.stringify({ results: [{ lat: "53.8701", lon: "27.6401", name: "Партизанский 150, Минск" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const geoArgs = await withStoreCoords(boss, { chain: "Алми", address: "Партизанский 150" });
  globalThis.fetch = realFetch;
  check("withStoreCoords идёт в /api/geocode", /\/api\/geocode/.test(asked) && /Партизанский 150/.test(asked), asked);
  run(boss, "add_store", geoArgs, true, true);
  // Мерч: инструмент не работает, просьба — честный отказ со ссылкой на Светлану.
  const merchDb = sample("merch", "m-jay7cvc2");
  const refused = run(merchDb, "add_store", { chain: "Санта", address: "Кальварийская 10", lat: 53.91, lon: 27.52 }, false, false);
  check("мерч add_store: отказ про Светлану", /Светлана/.test(refused.text), refused.text);
  check("мерч просит новую точку — отказ", /только руководитель — Светлана/.test(leadOnlyRequest(merchDb, "добавь новый магазин Санта на Кальварийской 10")));
  check("мерч «добавь Некрасова в маршрут» — не про новую точку", !/Новые точки/.test(leadOnlyRequest(merchDb, "добавь Некрасова в маршрут на завтра")));
  // Сверка с сервером: сервер не вернул новую точку — I.R.I.S. обязана сказать.
  const beforeIds = { owners: {}, deliveries: {}, people: [], beers: [], days: {}, overrides: {}, stores: [] };
  const afterIds = { ...beforeIds, stores: [newId] };
  check("serverMismatches: новая точка не сохранена", serverMismatches(beforeIds, afterIds, { shared: { stores: [] } }).some((row) => /новая точка/.test(row)));
  check("serverMismatches: новая точка сохранена", !serverMismatches(beforeIds, afterIds, { shared: { stores: [{ id: newId }] } }).length);
  // Другой телефон получает точку из общей базы.
  const fresh = sample("merch", "m-art02");
  applyShared(fresh, { rev: 999, shared: { stores: boss.stores } });
  check("точка пришла на другой телефон", fresh.stores.length === boss.stores.length && fresh.stores.every((row) => STORES.some((item) => item.id === row.id)));
  check("normalize сохраняет новые точки", normalize(structuredClone(boss)).stores.length === boss.stores.length);
}

console.log(`\n${passed} проверок прошло, ${failed} не прошло`);
process.exit(failed ? 1 : 0);
