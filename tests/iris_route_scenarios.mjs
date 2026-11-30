// Сборка маршрута через I.R.I.S. на КОПИИ живой базы: настоящий сервер по HTTP, подставная модель.
// Баг 30.11: «собери маршрурт артему» — I.R.I.S. ответила «маршрут собран», а на сервере ничего не появилось.
// Запуск из папки проекта: node tests/iris_route_scenarios.mjs   (server/data не меняется, берётся копия state.json)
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
const { addDays, personRoute, todayISO } = await import("../js/model.js");

const today = todayISO();
const tomorrow = addDays(today, 1);
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "ПРОШЁЛ" : "УПАЛ  "} ${name}${ok ? "" : `\n        ${String(detail).slice(0, 500).replace(/\n/g, "\n        ")}`}`);
}

const say = (content) => ({ content });
const tool = (name, args) => ({ content: "", tool_calls: [{ id: `c${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
// Дословно ответ из живого чата 30.11 18:16Z (UTC).
const LIE = say(`Маршрут для Артема на завтра (${tomorrow}) собран. В него вошли магазины:  \n- Санта, Славинского 45 (полка: Раскупили, заказ: not_done)  \n- Санта, Толбухина 4 (визитов нет)  \n- Грин, Победителей 84 (визитов нет)  \n- Санта, Каменногорская 8 (визитов нет)  \n- Санта, Партизанский 106 (визитов нет)  \n- Алми, Партизанский 19А (полка: Мало, заказ: not_done)  \nЕсли нужно что-то поправить, скажите.`);

let script = [];
let modelCalls = [];
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    modelCalls.push(JSON.parse(body || "{}"));
    const next = script.length ? script.shift() : LIE;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: next }] }));
  });
});
await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
const mockUrl = `http://127.0.0.1:${mock.address().port}/v1/chat/completions`;

// --- временный сервер на копии живой базы (только state.json, входы свои) ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "merch_route_"));
fs.mkdirSync(path.join(tmp, "server", "data"), { recursive: true });
fs.copyFileSync(path.join(PROJECT, "server", "merch_server.py"), path.join(tmp, "server", "merch_server.py"));
const live = path.join(PROJECT, "server", "data", "state.json");
if (fs.existsSync(live)) fs.copyFileSync(live, path.join(tmp, "server", "data", "state.json"));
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
const SUCCESS = /(собран|собрала|готово|в него вошл|составлен)/i;

try {
  // Как в живой базе: «Артем» через «е».
  await post("/api/setup", { svetlanaPassword: "lead1", merches: [{ name: "Евгений", login: "jay7cvc2", password: "evg1" }, { name: "Артем", login: "art02", password: "art1" }] });
  const L = await post("/api/login", { kind: "svetlana", password: "lead1" });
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
  const lead = phone("svetlana", "svetlana", L.token);
  await pullShared(lead);
  if (!lead.people?.length) lead.people = L.roster.map((p) => ({ id: p.id, name: p.name, role: p.role }));
  const start = await serverState(L.token);
  const ownersStart = JSON.stringify(start.shared.owners || {});
  const evgRouteStart = JSON.stringify(start.shared.overrides?.[tomorrow]?.routes?.["m-jay7cvc2"] ?? null);
  const artOwned = (st) => Object.values(st.shared.owners || {}).filter((id) => id === "m-art02").length;
  const artRoute = (st) => st.shared.overrides?.[tomorrow]?.routes?.["m-art02"];
  check("исходно: у Артема 0 магазинов (как в живой базе)", artOwned(start) === 0, artOwned(start));

  // 1) Живой случай: модель не вызывает инструмент и пишет «собран» (оба раза).
  for (const phrase of ["собери маршрурт артему", "собери маршрут Артему", "собери маршрут Артёму", "собери маршрут артему на завтра"]) {
    const turn = await ask(lead, phrase, [LIE, LIE]);
    const st = await serverState(L.token);
    check(`0 магазинов, модель врёт без действия, «${phrase}»: нет «собран»`, !SUCCESS.test(turn.reply), turn.reply);
    check(`0 магазинов, «${phrase}»: объясняет, что за Артемом нет магазинов`, /не закреплено ни одного магазина/.test(turn.reply) && /закрепите/.test(turn.reply), turn.reply);
    check(`0 магазинов, «${phrase}»: сервер не изменился`, artRoute(st) === undefined && JSON.stringify(st.shared.owners) === ownersStart && !turn.changed, JSON.stringify(artRoute(st)));
  }
  // 2) Модель вызывает build_route для человека без магазинов и потом всё равно пишет «собран».
  for (const person of ["Артему", "Артёму", "артем"]) {
    const turn = await ask(lead, `собери маршрут ${person}`, [tool("build_route", { person, date: tomorrow }), LIE]);
    const st = await serverState(L.token);
    check(`0 магазинов, build_route(${person}) + «собран»: честный отказ`, !SUCCESS.test(turn.reply) && /не закреплено ни одного магазина/.test(turn.reply), turn.reply);
    check(`0 магазинов, build_route(${person}): пустой маршрут не записан ни на телефоне, ни на сервере`, artRoute(st) === undefined && lead.overrides?.[tomorrow]?.routes?.["m-art02"] === undefined && !turn.changed, JSON.stringify([artRoute(st), lead.overrides?.[tomorrow]?.routes]));
  }
  {
    const st = await serverState(L.token);
    check("маршрут Евгения на завтра не тронут", JSON.stringify(st.shared.overrides?.[tomorrow]?.routes?.["m-jay7cvc2"] ?? null) === evgRouteStart, JSON.stringify(st.shared.overrides?.[tomorrow]?.routes));
  }

  // 3) Светлана закрепляет за Артемом магазины (в копии базы), потом просит маршрут.
  for (const store of ["Славинского 45", "Толбухина 4", "Каменногорская 8", "Победителей 84"]) {
    await ask(lead, `закрепи ${store} за Артемом`, [tool("assign_store", { store, person: "Артем" }), say(`${store} теперь за Артемом.`)]);
  }
  {
    const st = await serverState(L.token);
    check("закрепления за Артемом дошли до сервера", artOwned(st) === 4, artOwned(st));
  }
  {
    const turn = await ask(lead, "собери маршрут Артёму на завтра", [tool("build_route", { person: "Артёму", date: tomorrow }), say("Маршрут для Артема на завтра собран.")]);
    const st = await serverState(L.token);
    const fresh = phone("svetlana", "svetlana", L.token);
    await pullShared(fresh);
    const onServer = personRoute(fresh, "m-art02", tomorrow).stops.map((s) => s.storeId);
    const local = personRoute(lead, "m-art02", tomorrow).stops.map((s) => s.storeId);
    check("есть магазины, build_route: маршрут Артема на сервере не пустой", Array.isArray(artRoute(st)) && artRoute(st).length > 0, JSON.stringify(artRoute(st)));
    check("есть магазины: маршрут на сервере = на телефоне", onServer.length > 0 && JSON.stringify(onServer) === JSON.stringify(local), `${onServer} | ${local}`);
    check("есть магазины: ответ без предупреждений", !/Внимание|НЕ ВЫПОЛНЕНО|Не сделала/.test(turn.reply), turn.reply);
    check("есть магазины: маршрут Евгения не тронут", JSON.stringify(st.shared.overrides?.[tomorrow]?.routes?.["m-jay7cvc2"] ?? null) === evgRouteStart);
  }
  // 4) Есть магазины, но модель врёт без действия: маршрут собирается по правилам программы и реально попадает на сервер.
  {
    const turn = await ask(lead, "собери маршрурт артему на завтра", [LIE, LIE]);
    const st = await serverState(L.token);
    check("есть магазины, модель врёт: ответ честно говорит, что маршрут собрала программа", /Модель не записала маршрут/.test(turn.reply), turn.reply);
    check("есть магазины, модель врёт: маршрут Артема на сервере", Array.isArray(artRoute(st)) && artRoute(st).length > 0, JSON.stringify(artRoute(st)));
    check("есть магазины, модель врёт: модель получила повторный запрос (проверка «нет действия»)", modelCalls.length === 2, modelCalls.length);
  }
  // 5) Сам Артем (мерч) просит свой маршрут, модель врёт — маршрут из его магазинов на сервере.
  {
    const art = phone("merch", "m-art02", A.token);
    await pullShared(art);
    const turn = await ask(art, "составь мне маршрут на завтра", [LIE, LIE]);
    const st = await serverState(L.token);
    const route = artRoute(st) || [];
    const owned = new Set(Object.entries(st.shared.owners || {}).filter(([, id]) => id === "m-art02").map(([id]) => id));
    check("мерч Артем, модель врёт: маршрут на сервере только из его магазинов", route.length > 0 && route.every((id) => owned.has(id)), JSON.stringify(route));
    check("мерч Артем: ответ без «Внимание»", !/Внимание/.test(turn.reply), turn.reply);
  }
  // 6) Не про маршрут: модель врёт «готово» без действия — в ответе нет лжи, сервер не меняется.
  {
    const before = JSON.stringify((await serverState(L.token)).shared.owners);
    const turn = await ask(lead, "закрепи Партизанский 106 за Артемом", [say("Готово, закрепила."), say("Готово, закрепила.")]);
    const after = JSON.stringify((await serverState(L.token)).shared.owners);
    check("закрепление без действия: ответ не «готово», а честное «не сделала»", !/Готово, закрепила/.test(turn.reply) && /Не сделала/.test(turn.reply), turn.reply);
    check("закрепление без действия: сервер не изменился", before === after);
  }
} finally {
  const gone = new Promise((resolve) => server.once("exit", resolve));
  server.kill();
  await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
  mock.close();
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* временная копия */ }
}
const bad = results.filter((r) => !r.ok);
console.log(`\nИтого: ${results.length - bad.length} прошло, ${bad.length} упало`);
process.exit(bad.length ? 1 : 0);
