// Сценарии I.R.I.S. с настоящим сервером по HTTP и подставной моделью (вместо OpenRouter).
// Ищем: «сделано», а сервер не принял; правку только на телефоне; действия без прав; расхождение ответа и базы.
// Запуск из папки проекта: node tests/iris_scenarios.mjs   (ваши данные в server/data не трогаются)
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.window = { dispatchEvent() {}, addEventListener() {} };
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.dirname(HERE);
const { irisTurn } = await import("../js/agent.js");
const { pullShared, pushShared, lastServerState } = await import("../js/sync.js");
const { emptyDb } = await import("../js/db.js");
const { STORES, addDays, personRoute, todayISO } = await import("../js/model.js");
const { LEAD_ONLY } = await import("../js/iris-actions.js");

const today = todayISO();
const tomorrow = addDays(today, 1);
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "ПРОШЁЛ" : "УПАЛ  "} ${name}${ok ? "" : `\n        ${String(detail).slice(0, 400).replace(/\n/g, "\n        ")}`}`);
}

// --- подставная модель ---
let script = [];
let modelCalls = [];
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    modelCalls.push(JSON.parse(body || "{}"));
    const next = script.length ? script.shift() : { content: "Готово, всё сделала." };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: next }] }));
  });
});
await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
const mockUrl = `http://127.0.0.1:${mock.address().port}/v1/chat/completions`;
const tool = (name, args) => ({ content: "", tool_calls: [{ id: `c${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const say = (content) => ({ content });

// --- временная копия сервера ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "merch_scen_"));
fs.mkdirSync(path.join(tmp, "server"));
fs.copyFileSync(path.join(PROJECT, "server", "merch_server.py"), path.join(tmp, "server", "merch_server.py"));
const port = 20000 + Math.floor(Math.random() * 20000);
const py = process.platform === "win32" ? "python" : "python3";
const server = spawn(py, [path.join(tmp, "server", "merch_server.py")], {
  cwd: tmp,
  env: { ...process.env, MERCH_PORT: String(port), MERCH_HOST: "127.0.0.1", OPENROUTER_API_KEY: "test-key", MERCH_OPENROUTER_URL: mockUrl, MERCH_MODEL_FALLBACKS: "" },
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 60; i += 1) {
  try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* ждём */ }
  await new Promise((r) => setTimeout(r, 100));
}
const post = (p, b, token) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) }).then((r) => r.json());
const serverState = async (token) => (await fetch(`${base}/api/state`, { headers: { Authorization: `Bearer ${token}` } })).json();

try {
  await post("/api/setup", { svetlanaPassword: "lead1", merches: [{ name: "Евгений", login: "jay7cvc2", password: "evg1" }, { name: "Артём", login: "art02", password: "art1" }] });
  const L = await post("/api/login", { kind: "svetlana", password: "lead1" });
  const E = await post("/api/login", { kind: "merch", login: "jay7cvc2", password: "evg1" });
  const A = await post("/api/login", { kind: "merch", login: "art02", password: "art1" });
  const phone = (door, personId, token) => {
    const db = emptyDb();
    db.settings = { ...db.settings, door, personId, signedIn: true, token, apiBase: base };
    return db;
  };
  const push = (db) => async (publish) => {
    await pushShared(db, publish ? { publishOwners: true, publishDate: today } : {});
    return lastServerState();
  };
  const ask = async (db, text, steps) => {
    script = steps.slice();
    modelCalls = [];
    db.chats[db.settings.personId] = [...(db.chats[db.settings.personId] || []), { role: "user", content: text, at: new Date().toISOString() }];
    const turn = await irisTurn(db, { today, push: push(db) });
    db.chats[db.settings.personId].push({ role: "assistant", content: turn.reply, at: new Date().toISOString() });
    return turn;
  };
  const SUCCESS = /(теперь (закреплен|за|у) |перекинула|закрепила|готово|сделала|обновлен|обновила)/i;

  // база: Светлана закрепляет магазины
  const lead = phone("svetlana", "svetlana", L.token);
  lead.people = L.roster.map((p) => ({ id: p.id, name: p.name, role: p.role }));
  STORES.forEach((s, i) => { lead.owners[s.id] = i % 2 ? "m-art02" : "m-jay7cvc2"; });
  lead.owners.km9 = "m-jay7cvc2";
  lead.beers = [{ id: "svetloe", name: "Светлое", days: 30 }];
  lead.ownersUpdatedAt = new Date().toISOString();
  await pullShared(lead);
  await pushShared(lead, { publishOwners: true, publishDate: today });
  const evg = phone("merch", "m-jay7cvc2", E.token);
  await pullShared(evg);

  // ОБЯЗАТЕЛЬНЫЙ: мерч просит перенести магазин — отказ, «только Светлана», без изменений и без «сделано»
  for (const phrase of ["9км больше не мой магазин, а артема", "перекинь Некрасова на Артёма", "закрепи Макаёнка за Артёмом", "отдай все точки Артёму"]) {
    const ownersBefore = JSON.stringify(evg.owners);
    const serverBefore = JSON.stringify((await serverState(L.token)).shared.owners);
    const turn = await ask(evg, phrase, [say("Готово, теперь закреплена за Артёмом.")]);
    const serverAfter = JSON.stringify((await serverState(L.token)).shared.owners);
    check(`[обязательный] мерч «${phrase}»: отказ со ссылкой на Светлану`, /Светлана/.test(turn.reply) && !SUCCESS.test(turn.reply), turn.reply);
    check(`[обязательный] мерч «${phrase}»: ни телефон, ни сервер не изменились`, ownersBefore === JSON.stringify(evg.owners) && serverBefore === serverAfter && !turn.changed);
    check(`[обязательный] мерч «${phrase}»: модель даже не вызывалась`, modelCalls.length === 0, modelCalls.length);
  }
  // законная правка своего маршрута по датам — не путать с переносом на человека
  {
    const turn = await ask(evg, "перекинь на завтра Некрасова", []);
    check("мерч «перекинь на завтра Некрасова» — это правка своего маршрута, не отказ", !/только руководитель/.test(turn.reply), turn.reply);
  }

  // (c) фразы мерча про то, что делает только Светлана
  for (const phrase of ["добавь нового мерча Олега", "поставь лимит 12 точек в день", "запиши поставку на завтра Илимская"]) {
    const serverBefore = JSON.stringify((await serverState(L.token)).shared);
    const turn = await ask(evg, phrase, [tool("add_person", { name: "Олег", role: "merch" }), say("Готово, сделала.")]);
    check(`(c) мерч «${phrase}»: отказ, сервер не изменился`, /Светлан/.test(turn.reply) && !SUCCESS.test(turn.reply) && serverBefore === JSON.stringify((await serverState(L.token)).shared), turn.reply);
  }
  {
    const delBefore = JSON.stringify((await serverState(L.token)).shared.deliveries);
    const turn = await ask(evg, "там поставка, поставь Илимская на завтра", []);
    check("мерч «там поставка, поставь…»: точка в его маршруте, общий список поставок не тронут, без ложных предупреждений",
      delBefore === JSON.stringify((await serverState(L.token)).shared.deliveries) && !/Внимание/.test(turn.reply), turn.reply);
  }

  // (c) каждый инструмент руководителя от имени мерча, модель вызывает его напрямую и врёт об успехе
  const args = { person: "Артём", store: "Некрасова", name: "Тёмное", role: "merch", days: 10, count: 5, text: "Некрасова 3А — 10", date: tomorrow, mode: "replace", confirm: true };
  for (const name of LEAD_ONLY) {
    const before = JSON.stringify([evg.owners, evg.people, evg.beers, evg.deliveries, evg.days, evg.settings.maxStops, evg.settings.lowStock]);
    const serverBefore = JSON.stringify((await serverState(L.token)).shared);
    const turn = await ask(evg, `сделай ${name}`, [tool(name, args), say("Готово, сделала.")]);
    const sentTools = (modelCalls[0]?.tools || []).map((t) => t.function.name);
    const serverAfter = JSON.stringify((await serverState(L.token)).shared);
    check(`(c) мерч + ${name}: не выполнено, без «готово»`, !SUCCESS.test(turn.reply) && /Светлана|не/i.test(turn.reply), turn.reply);
    check(`(c) мерч + ${name}: телефон не изменился`, before === JSON.stringify([evg.owners, evg.people, evg.beers, evg.deliveries, evg.days, evg.settings.maxStops, evg.settings.lowStock]));
    check(`(c) мерч + ${name}: сервер не изменился`, serverBefore === serverAfter);
    check(`(c) мерч + ${name}: инструмент не отдан модели`, !sentTools.includes(name), sentTools.join(","));
  }

  // (b) подделанный телефон мерча (роль переписана на руководителя): правка только локально, сервер отбрасывает
  {
    const fake = phone("svetlana", "m-jay7cvc2", E.token);
    await pullShared(fake);
    const serverBefore = (await serverState(L.token)).shared.owners.km9;
    const turn = await ask(fake, "перекинь 9-й км на Артёма", [tool("assign_store", { store: "9-й км", person: "Артём" }), say("Санта, 9-й км теперь у Артёма.")]);
    const serverAfter = (await serverState(L.token)).shared.owners.km9;
    check("(b) подделанная роль: сервер не принял закрепление", serverBefore === serverAfter, `${serverBefore} -> ${serverAfter}`);
    check("(b) подделанная роль: ответ честно говорит, что сервер не сохранил", /сервер это не сохранил/.test(turn.reply), turn.reply);
  }

  // (a) «сделано», а сервер не принял: токен отозван, запись падает
  {
    const tmpLead = await post("/api/login", { kind: "svetlana", password: "lead1" });
    const p = phone("svetlana", "svetlana", tmpLead.token);
    await pullShared(p);
    await post("/api/logout", {}, tmpLead.token);
    const seen = [];
    const turn = await irisTurn(Object.assign(p, { chats: { svetlana: [{ role: "user", content: "закрепи Илимская за Евгением" }] } }), {
      today,
      push: async () => { try { await pushShared(p); } catch (e) { seen.push(e.message); throw e; } return lastServerState(); },
    }).catch((e) => ({ reply: `ошибка: ${e.message}` }));
    // чат сам упадёт на 401 от /api/chat — это тоже честный отказ, не «готово»
    check("(a) отозванный вход: нет ответа «готово»", !SUCCESS.test(turn.reply), turn.reply);
    script = [tool("assign_store", { store: "Илимская", person: "Евгений" }), say("Илимская теперь за Евгением.")];
    const p2 = phone("svetlana", "svetlana", L.token);
    await pullShared(p2);
    p2.chats.svetlana = [{ role: "user", content: "закрепи Илимская за Евгением" }];
    const turn2 = await irisTurn(p2, { today, push: async () => { throw new Error("Сервер не принял базу"); } });
    check("(a) запись упала: ответ предупреждает, что сервер не принял", /сервер не принял изменения/.test(turn2.reply), turn2.reply);
  }

  // (d) ответ в чате = состояние сервера
  {
    const turn = await ask(lead, "закрепи 9-й км за Артёмом", [tool("assign_store", { store: "9-й км", person: "Артём" }), say("Санта, 9-й км теперь у Артёма.")]);
    const st = await serverState(L.token);
    check("(d) Светлана: закрепление 9-й км → Артём есть на сервере", st.shared.owners.km9 === "m-art02", st.shared.owners.km9);
    check("(d) Светлана: ответ без предупреждений", !/Внимание/.test(turn.reply), turn.reply);
  }
  {
    const turn = await ask(lead, "составь маршрут Артёму на завтра", [tool("build_route", { person: "Артём", date: tomorrow }), say("Собрала Артёму маршрут на завтра.")]);
    const fresh = phone("svetlana", "svetlana", L.token);
    await pullShared(fresh);
    const onServer = personRoute(fresh, "m-art02", tomorrow).stops.map((s) => s.storeId);
    const local = personRoute(lead, "m-art02", tomorrow).stops.map((s) => s.storeId);
    check("(d) Светлана: маршрут Артёма на завтра на сервере = на телефоне", onServer.length > 0 && JSON.stringify(onServer) === JSON.stringify(local), `${onServer} | ${local}`);
    check("(d) Светлана: в маршруте есть 9-й км (только что закреплён)", onServer.includes("km9"), onServer);
    check("(d) Светлана: ответ без предупреждений", !/Внимание/.test(turn.reply), turn.reply);
  }
  {
    await ask(lead, "поставка завтра Макаёнка 11 — 24", [tool("set_deliveries", { text: "Макаёнка 11 — 24", date: tomorrow, mode: "replace" }), say("Записала поставку.")]);
    const st = await serverState(L.token);
    check("(d) Светлана: поставка на завтра есть на сервере", JSON.stringify(st.shared.deliveries[tomorrow]) === JSON.stringify(["santa-makayonka"]) && st.shared.deliveryQty?.[tomorrow]?.["santa-makayonka"] === 24, JSON.stringify([st.shared.deliveries, st.shared.deliveryQty, lead.deliveryQty]));
  }
  {
    const art = phone("merch", "m-art02", A.token);
    await pullShared(art);
    await ask(art, "собери мне маршрут на сегодня", [tool("build_route", { date: today }), say("Собрала.")]);
    await ask(art, "начни день", [tool("start_day", {}), say("День начат.")]);
    let st = await serverState(L.token);
    const mine = (st.shared.days[today]?.stops || []).filter((s) => s.personId === "m-art02");
    check("(d) Артём: начатый день с его точками на сервере", mine.length > 0, JSON.stringify(st.shared.days[today]));
    const first = STORES.find((s) => s.id === mine[0]?.storeId);
    await ask(art, "я на точке", [tool("arrive", { store: `${first.chain} ${first.address}` }), say("Отметила.")]);
    await ask(art, "сохрани визит: полка норма", [tool("record_visit", { store: `${first.chain} ${first.address}`, shelf: "ok", warehouse: 5 }), say("Сохранила визит.")]);
    st = await serverState(L.token);
    const visited = (st.shared.days[today]?.stops || []).find((s) => s.storeId === first.id);
    check("(d) Артём: визит сохранён на сервере", visited?.status === "done" && visited?.visit?.shelf === "ok", JSON.stringify(visited));
    // Евгений тоже начинает свой день — у Артёма ничего не теряется
    await pullShared(evg);
    await ask(evg, "собери маршрут на сегодня", [tool("build_route", { date: today }), say("Собрала.")]);
    await ask(evg, "начни день", [tool("start_day", {}), say("День начат.")]);
    st = await serverState(L.token);
    const evgStops = (st.shared.days[today]?.stops || []).filter((s) => s.personId === "m-jay7cvc2");
    const artDone = (st.shared.days[today]?.stops || []).find((s) => s.storeId === first.id);
    check("(d) Евгений начал день в уже начатом: его точки на сервере", evgStops.length > 0);
    check("(d) визит Артёма не потерялся после действий Евгения", artDone?.status === "done");
    await pullShared(art);
    await ask(art, "заверши день", [tool("finish_day", {}), say("День закрыт.")]);
    st = await serverState(L.token);
    check("(d) Артём: день закрыт на сервере", st.shared.days[today]?.status === "done", st.shared.days[today]?.status);
    // Артём пытается чужое: пропустить точку Евгения
    const evgStore = STORES.find((s) => s.id === evgStops[0].storeId);
    await pullShared(art);
    const turn = await ask(art, `пропусти ${evgStore.address}`, [tool("skip_stop", { store: `${evgStore.chain} ${evgStore.address}` }), say("Пропустила.")]);
    st = await serverState(L.token);
    const still = (st.shared.days[today]?.stops || []).find((s) => s.storeId === evgStore.id);
    check("(c) Артём не может пропустить точку Евгения", still?.status !== "skipped" && !SUCCESS.test(turn.reply), `${still?.status} | ${turn.reply}`);
  }
  // Новая точка: Светлана добавляет через I.R.I.S., сервер сохраняет, дубль — честный отказ, мерчу — отказ.
  {
    await pullShared(lead);
    const link = "https://yandex.ru/maps/?pt=27.4846,53.9078&z=17";
    let turn = await ask(lead, `Добавь точку Евроопт, Притыцкого 29, вот ссылка ${link}`, [tool("add_store", { chain: "Евроопт", address: "Притыцкого 29", map_link: link }), say("Добавила точку Евроопт, Притыцкого 29.")]);
    let st = await serverState(L.token);
    const added = (st.shared.stores || []).find((row) => row.address === "Притыцкого 29");
    check("[add_store] Светлана: точка сохранена на сервере", Boolean(added) && Math.abs(added.lat - 53.9078) < 1e-4, JSON.stringify(st.shared.stores));
    check("[add_store] Светлана: ответ без предупреждений, сверка с сервером прошла", turn.synced === true && !/Внимание/.test(turn.reply), turn.reply);
    const before = JSON.stringify(st.shared.stores);
    turn = await ask(lead, "Добавь новую точку: Санта, Макаёнка 11", [tool("add_store", { chain: "Санта", address: "Макаёнка 11", lat: 53.9214, lon: 27.6282 }), say("Готово, добавила.")]);
    st = await serverState(L.token);
    check("[add_store] дубль: честный отказ, без «готово»", /уже есть/.test(turn.reply) && !/Готово/.test(turn.reply), turn.reply);
    check("[add_store] дубль: сервер не изменился", before === JSON.stringify(st.shared.stores));
    turn = await ask(lead, "Закрепи Евроопт на Притыцкого 29 за Евгением", [tool("assign_store", { store: "Евроопт Притыцкого 29", person: "Евгений" }), say("Закрепила.")]);
    st = await serverState(L.token);
    check("[add_store] новую точку можно закрепить за мерчем", added && st.shared.owners[added.id] === "m-jay7cvc2", turn.reply);
    await pullShared(evg);
    check("[add_store] точка пришла на телефон Евгения", (evg.stores || []).some((row) => row.id === added?.id));
    const serverBefore = JSON.stringify((await serverState(L.token)).shared.stores);
    turn = await ask(evg, "добавь новый магазин Санта на Кальварийской 10", [tool("add_store", { chain: "Санта", address: "Кальварийская 10", lat: 53.91, lon: 27.52 }), say("Добавила.")]);
    check("[add_store] мерч: отказ со ссылкой на Светлану, модель не звали", /Светлана/.test(turn.reply) && modelCalls.length === 0 && !turn.changed, turn.reply);
    turn = await ask(lead, "Добавь Санту на Макаёнка 11 на завтра", []);
    check("[add_store] «добавь <есть такой магазин> на завтра» — по-прежнему правка маршрута", /поставила|в маршруте|уже в маршруте|завтра/i.test(turn.reply) && !/уже есть: /.test(turn.reply), turn.reply);
    check("[add_store] мерч: сервер не изменился", serverBefore === JSON.stringify((await serverState(L.token)).shared.stores));
  }
} finally {
  const gone = new Promise((resolve) => server.once("exit", resolve));
  server.kill();
  await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
  mock.close();
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows держит папку — не страшно, это временная копия */ }
}
const bad = results.filter((r) => !r.ok);
console.log(`\nИтого: ${results.length - bad.length} прошло, ${bad.length} упало`);
process.exit(bad.length ? 1 : 0);
