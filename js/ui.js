import {
  CHAINS,
  STORES,
  addDays,
  beersOf,
  defectBoard,
  defectText,
  explainStop,
  formatMinutes,
  longDate,
  monthCells,
  monthTitle,
  orderLabel,
  planDay,
  plural,
  currentPerson,
  irisNotices,
  personRoute,
  scopeStores,
  prettyDate,
  reasonChips,
  supplyNote,
  shelfLabel,
  staysOn,
  storeById,
  storeLine,
  straightKm,
  whereNow,
  todayISO,
  yandexEmbedUrl,
  yandexPointUrl,
  yandexRouteUrls,
  yandexSearchUrl,
} from "./model.js";
import { chatThread } from "./db.js";

function backLink(action, view, label) {
  const viewAttr = view ? ` data-view="${view}"` : "";
  return `<button class="back" type="button" data-action="${action}"${viewAttr}><span class="back-mark" aria-hidden="true"></span>${esc(label)}</button>`;
}

function icon(name) {
  const paths = {
    pin: `<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.1"/>`,
    go: `<path d="M5 12h12"/><path d="M13 6l6 6-6 6"/>`,
    map: `<path d="M9 18l-5 2V6l5-2 6 2 5-2v14l-5 2-6-2z"/><path d="M9 4v14M15 6v14"/>`,
  };
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function tallyText(stops) {
  const defect = stops.filter((stop) => stop.reasons.includes("defect")).length;
  const delivery = stops.filter((stop) => stop.reasons.includes("delivery")).length;
  const parts = [`${stops.length} ${plural(stops.length, "точка", "точки", "точек")}`];
  if (defect) parts.push(`брак: ${defect}`);
  if (delivery) parts.push(`поставки: ${delivery}`);
  return parts.join(" · ");
}

function chipsHtml(stop, db, date) {
  const noted = supplyNote(stop, db, date);
  return `<div class="chips">${reasonChips(noted).map((chip) => `<span class="chip ${chip.tone}">${esc(chip.label)}</span>`).join("")}</div>`;
}

function stopCard(stop, index, date, { current = false, locked = false, beers = null, db = null } = {}) {
  const catalog = beers || beersOf({});
  const store = storeById(stop.storeId);
  if (!store) return "";
  const cls = ["stop", stop.status, current ? "current" : ""].filter(Boolean).join(" ");
  const canMove = stop.status === "pending";
  const move = canMove
    ? `<div class="row-actions">
        <button class="mini" type="button" data-action="move" data-date="${date}" data-id="${store.id}" data-dir="-1" aria-label="Выше">↑</button>
        <button class="mini" type="button" data-action="move" data-date="${date}" data-id="${store.id}" data-dir="1" aria-label="Ниже">↓</button>
      </div>`
    : "";
  const remove = !locked && stop.status === "pending"
    ? `<button class="mini" type="button" data-action="drop" data-date="${date}" data-id="${store.id}" aria-label="Убрать из маршрута">×</button>`
    : "";
  const statusLine = stop.status === "done"
    ? `<div class="meta">Готово · полка: ${esc(shelfLabel(stop.visit?.shelf))} · склад: ${stop.visit?.warehouseQty ?? "—"} · брак: ${esc(defectText(stop.visit, catalog))}</div>`
    : stop.status === "skipped"
      ? `<div class="meta">Пропуск</div>`
      : stop.arrivedAt
        ? `<div class="meta">Отметки не закончены</div>`
        : chipsHtml(stop, db, date);
  return `<article class="${cls}">
    <div class="num">${index + 1}</div>
    <button class="text-btn" type="button" data-action="open-stop" data-date="${date}" data-id="${store.id}" style="text-align:left">
      <div class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</div>
      <div class="addr">${esc(storeLine(store))}</div>
      ${statusLine}
    </button>
    <div>
      ${move}
      <div class="row-actions">
        <a class="go" href="${yandexPointUrl(store)}" target="_blank" rel="noopener">${icon("go")}Ехать</a>
        ${remove}
      </div>
    </div>
  </article>`;
}

function mapLinks(stops) {
  const links = yandexRouteUrls(stops.filter((stop) => stop.status !== "skipped"));
  if (!links.length) return "";
  return `<div class="map-links">${links.map((link) => `<a href="${link.href}" target="_blank" rel="noopener">${icon("map")}<span>${esc(link.label)}</span></a>`).join("")}</div>`;
}

function schemeBlock(stops) {
  const active = stops.filter((stop) => stop.status !== "skipped");
  if (active.length === 0) return "";
  const url = yandexEmbedUrl(active);
  const extra = active.length > 10 ? " На карте первые 10 точек." : "";
  return `<div class="scheme"><div class="map-slot" data-src="${esc(url)}"></div><p class="km">По прямой примерно ${straightKm(active)} км.${extra} Линия на карте — дорога между точками.</p></div>`;
}

function emptyState(title, text) {
  return `<section class="empty"><strong>${esc(title)}</strong><p>${esc(text)}</p></section>`;
}

function merchName(db) {
  return currentPerson(db)?.name || "Маршрут";
}

function routeList(stops, date, db, options) {
  if (!stops.length) return emptyState("Маршрут пустой", "Добавьте точку или попросите I.R.I.S. собрать день.");
  return `<div class="route-list">${stops.map((stop, index) => stopCard(stop, index, date, { ...options, db, beers: beersOf(db) })).join("")}</div>`;
}

function todayView(state, db, today) {
  const day = db.days[today];
  const plan = day || planDay(today, db);
  const stops = plan.stops || [];
  const done = stops.filter((stop) => stop.status === "done").length;
  const current = stops.find((stop) => stop.status === "pending");
  const currentStore = current ? storeById(current.storeId) : null;
  const name = "Сегодня";
  if (!day) {
    const unassigned = isMerch(db) && scopeStores(db).length === 0;
    if (unassigned) {
      return `${pageHead(longDate(today), name)}
        ${emptyState("Магазинов пока нет", "Светлана закрепит точки. После этого здесь появится сегодняшний маршрут.")}`;
    }
    return `${pageHead(longDate(today), name, `${stops.length} ${plural(stops.length, "точка", "точки", "точек")}`)}
      <button class="btn primary wide" type="button" data-action="start-day" ${stops.length === 0 ? "disabled" : ""}>${icon("pin")}Начать работу</button>
      ${pagesLocal(db) ? `<div class="action-grid" style="margin-top:12px"><button class="btn secondary" type="button" data-action="open-deliveries">Отметить поставку</button></div>` : ""}
      <h2 class="section-title">Маршрут</h2>
      ${deliveryNote(db, today)}
      ${routeList(stops, today, db, { locked: false })}
      <div class="tool-grid">
        <button class="btn secondary" type="button" data-action="build-route" data-date="${today}">Собрать с I.R.I.S.</button>
        <button class="btn ghost" type="button" data-action="order-defects">Очередь по бракам</button>
        ${addPointButton(db, today)}
      </div>
      ${mapLinks(stops)}
      ${schemeBlock(stops)}
      ${irisCard(db, today)}`;
  }

  if (day.status === "done") {
    const skipped = stops.filter((stop) => stop.status === "skipped").length;
    return `${pageHead(longDate(today), "День закрыт", skipped ? `${done} готово · ${skipped} пропуск` : `${done} готово`)}
      ${irisCard(db, today)}
      ${schemeBlock(stops)}
      <h2 class="section-title">Как прошло</h2>
      ${routeList(stops, today, db, { locked: true })}
      ${mapLinks(stops)}
      <button class="btn ghost wide" type="button" data-action="reopen-day">Открыть день снова</button>`;
  }

  const progress = stops.length ? Math.round((done / stops.length) * 100) : 0;
  const why = current ? explainStop(supplyNote(current, db, today), db.signals[current.storeId], today, beersOf(db)) : "Все точки закрыты.";
  const currentBlock = currentStore
    ? `<section class="now-stop">
        <p class="eyebrow">Сейчас · ${stops.indexOf(current) + 1} из ${stops.length}</p>
        <div class="brand" data-chain="${esc(currentStore.chain)}">${esc(currentStore.chain)}</div>
        <h2>${esc(storeLine(currentStore))}</h2>
        <p class="why">${esc(why)}</p>
        ${chipsHtml(current, db, today)}
        <div class="pair">
          <button class="btn primary" type="button" data-action="arrive" data-date="${today}" data-id="${current.storeId}">${current.arrivedAt ? "Продолжить отметки" : "Я на точке"}</button>
          <a class="btn secondary" href="${yandexPointUrl(currentStore)}" target="_blank" rel="noopener">Ехать</a>
        </div>
        <button class="btn ghost wide" type="button" data-action="open-store" data-id="${currentStore.id}">Карточка магазина</button>
      </section>`
    : emptyState("Точки закончились", "Можно закрыть день.");

  return `${pageHead(longDate(today), name)}
    <div class="day-progress"><span>${done} из ${stops.length}</span><div class="progress"><span style="width:${progress}%"></span></div></div>
    ${currentBlock}
    ${pagesLocal(db) ? `<div class="action-grid" style="margin-top:12px"><button class="btn secondary" type="button" data-action="open-deliveries">Отметить поставку</button></div>` : ""}
    <h2 class="section-title">Дальше</h2>
    ${deliveryNote(db, today)}
    <div class="route-list">${stops.map((stop, index) => stopCard(stop, index, today, { current: stop === current, locked: stop.status === "done", db, beers: beersOf(db) })).join("")}</div>
    <button class="btn secondary wide" type="button" data-action="ask-finish">Завершить день</button>
    <div class="tool-grid">
      <button class="btn ghost" type="button" data-action="build-route" data-date="${today}">Пересобрать с I.R.I.S.</button>
      <button class="btn ghost" type="button" data-action="order-defects">Очередь по бракам</button>
      ${addPointButton(db, today)}
    </div>
    ${mapLinks(stops)}
    ${schemeBlock(stops)}
    ${irisCard(db, today)}`;
}

function tomorrowView(db, today) {
  const date = addDays(today, 1);
  const plan = planDay(date, db);
  const stops = plan.stops || [];
  return `${pageHead(longDate(date), "Завтра", `${stops.length} ${plural(stops.length, "точка", "точки", "точек")}`)}
    <h2 class="section-title">Маршрут</h2>
    ${stops.length ? routeList(stops, date, db, { locked: false }) : emptyState("На завтра точек нет", "Поставка сегодня сюда сама не встаёт.")}
    <div class="tool-grid">
      <button class="btn secondary" type="button" data-action="build-route" data-date="${date}">Собрать с I.R.I.S.</button>
      ${addPointButton(db, date)}
    </div>
    ${mapLinks(stops)}
    ${schemeBlock(stops)}`;
}

function varietyEditor(db, draft, kind) {
  const beers = beersOf(db);
  if (!beers.length) return `<p class="hint">Светлана ещё не добавила сорта и сроки. Пока здесь нечего вводить.</p>`;
  const list = kind === "lots" ? (draft.lots || []) : (draft.defects || []);
  return beers.map((beer) => {
    const row = list.find((item) => item.beerId === beer.id) || { qty: 0, until: "" };
    const until = kind === "lots"
      ? `<input type="date" data-lot-until="${esc(beer.id)}" value="${esc(row.until || "")}" aria-label="Годен до, ${esc(beer.name)}">`
      : "";
    const qtyAttr = kind === "lots" ? "data-lot-qty" : "data-defect-qty";
    const field = kind === "lots" ? "lot" : "defect";
    return `<div class="variety-row">
      <div>
        <strong>${esc(beer.name)}</strong>
        <div class="meta">${beer.days} ${plural(beer.days, "день", "дня", "дней")} годности</div>
      </div>
      <div class="stepper">
        <button class="mini" type="button" data-action="step" data-field="${field}" data-beer="${esc(beer.id)}" data-dir="-1" aria-label="Меньше">−</button>
        <input ${qtyAttr}="${esc(beer.id)}" inputmode="numeric" value="${esc(row.qty || 0)}" aria-label="${esc(beer.name)}">
        <button class="mini" type="button" data-action="step" data-field="${field}" data-beer="${esc(beer.id)}" data-dir="1" aria-label="Больше">+</button>
      </div>
      ${until}
    </div>`;
  }).join("");
}

function beerCatalog(db) {
  const beers = beersOf(db);
  const rows = beers.length
    ? beers.map((beer) => `<div class="store-row">
        <div class="split"><strong>${esc(beer.name)}</strong>
          <button class="text-btn" type="button" data-action="beer-drop" data-id="${esc(beer.id)}">Убрать</button>
        </div>
        <div class="stepper">
          <button class="mini" type="button" data-action="beer-step" data-id="${esc(beer.id)}" data-dir="-1" aria-label="Меньше дней">−</button>
          <input data-beer-days="${esc(beer.id)}" inputmode="numeric" value="${beer.days}" aria-label="Срок, дни">
          <button class="mini" type="button" data-action="beer-step" data-id="${esc(beer.id)}" data-dir="1" aria-label="Больше дней">+</button>
        </div>
        <p class="hint">Годен до = день, когда пиво отметили на складе, плюс ${beer.days} ${plural(beer.days, "день", "дня", "дней")}.</p>
      </div>`).join("")
    : `<p class="hint">Пока пусто. Напишите сорт и сколько дней он живёт.</p>`;
  return `<section class="card">
    <h2>Сорта и сроки</h2>
    <p class="hint">Это задаёте вы. I.R.I.S. других сроков не знает: за 5 дней до вычисленной даты ставит магазин вперёд, чтобы склад опустел.</p>
    ${rows}
    <div class="field"><label for="beer-name">Новый сорт</label><input id="beer-name" placeholder="Название"></div>
    <div class="field"><label for="beer-days">Срок, дней</label><input id="beer-days" inputmode="numeric" value="30"></div>
    <button class="btn secondary wide" type="button" data-action="add-beer">Добавить сорт</button>
  </section>`;
}

let visitOrderOpen = false;
if (typeof document !== "undefined") {
  document.addEventListener("toggle", (event) => {
    if (event.target?.matches?.(".visit-order")) visitOrderOpen = event.target.open;
  }, true);
}

let visitTabsLeft = 0;
function revealVisitStep() {
  const row = document.querySelector(".visit-tabs");
  if (!row) return;
  const now = row.querySelector(".visit-tab.is-now");
  row.scrollLeft = visitTabsLeft;
  row.addEventListener("scroll", () => { visitTabsLeft = row.scrollLeft; }, { passive: true });
  if (!now) return;
  const target = Math.max(0, now.offsetLeft - (row.clientWidth - now.offsetWidth) / 2);
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() => row.scrollTo({ left: target, behavior: reduce ? "auto" : "smooth" }));
}

function visitStepSummary(id, draft) {
  if (id === "defects") {
    const sum = (draft.defects || []).reduce((total, row) => total + (Number(row.qty) || 0), 0);
    return sum ? `${sum} шт.` : "";
  }
  if (id === "shelf") return draft.shelf ? shelfLabel(draft.shelf) : "";
  if (id === "warehouse") return typeof draft.warehouseQty === "number" ? `${draft.warehouseQty} шт.` : "";
  if (id === "order") return draft.orderStatus ? orderLabel(draft.orderStatus) : "";
  if (id === "note") return String(draft.note || "").trim() ? "есть" : "";
  return "";
}

function visitView(state, db) {
  const store = storeById(state.storeId);
  const day = db.days[state.date];
  const stop = day?.stops?.find((item) => item.storeId === state.storeId);
  if (!store || !stop) return `<p class="lede">Точка не найдена.</p><button class="btn ghost" type="button" data-action="go" data-view="today">На сегодня</button>`;
  const draft = state.draft;
  const signal = db.signals[store.id];
  const stockout = draft.shelf === "empty" && draft.warehouseQty === 0;
  const previous = signal?.lastVisitDate && signal.lastVisitDate !== state.date
    ? `<section class="visit-prev">
        <p class="visit-prev-title">Прошлый визит · ${esc(prettyDate(signal.lastVisitDate))}</p>
        <div class="visit-prev-chips">
          <span class="chip">Полка: ${esc(shelfLabel(signal.shelf))}</span>
          <span class="chip">Склад: ${signal.warehouseQty ?? "не смотрели"}</span>
          <span class="chip">Брак: ${esc(defectText(signal, beersOf(db)))}</span>
          <span class="chip">${esc(orderLabel(signal.orderStatus))}</span>
        </div>
      </section>`
    : signal?.lastVisitDate
      ? ""
      : `<p class="visit-prev visit-prev-new">На этой точке ещё не были.</p>`;
  const order = state.visitOrder || ["photos", "defects", "shelf", "warehouse", "order", "note"];
  const at = Math.min(state.visitAt || 0, order.length - 1);
  const step = order[at];
  const last = at === order.length - 1;
  const titles = { photos: "Фото", defects: "Брак", shelf: "Полка", warehouse: "Склад", order: "Заказ", note: "Заметка" };
  const asks = {
    photos: "Снимите полку, склад и брак. Нажмите на плитку, чтобы открыть камеру.",
    defects: "Сколько брака по каждому сорту.",
    shelf: "Как товар стоит на полке?",
    warehouse: "Сколько бутылок на складе и до какой даты они годны.",
    order: "Сделали ли заказ у товароведа?",
    note: "Всё, что важно не забыть к следующему визиту.",
  };
  const bodies = {
    photos: `<div class="shot-grid">
        ${[["shelf", "Полка"], ["warehouse", "Склад"], ["defect", "Брак"]].map(([kind, label]) => `<label class="shot">
          <span data-shot="${esc(state.date)}|${esc(store.id)}|${kind}">${label}</span>
          <input type="file" accept="image/*" capture="environment" data-shot-input data-kind="${kind}">
        </label>`).join("")}
      </div>`,
    defects: `${varietyEditor(db, draft, "defects")}
      <p class="visit-total">Итого: <strong>${(draft.defects || []).reduce((sum, row) => sum + (row.qty || 0), 0)} шт.</strong></p>
      <div class="field">
        <label for="defectDate">Когда будет много брака</label>
        <input id="defectDate" type="date" value="${esc(draft.defectDate)}" data-field="defectDate">
        ${draft.defectDate ? `<button class="text-btn visit-link" type="button" data-action="clear-date" data-field="defectDate">Убрать дату брака</button>` : ""}
      </div>`,
    shelf: `<div class="choice choice-big">
        ${[["ok", "Норма"], ["low", "Мало"], ["empty", "Раскупили"]].map(([value, label]) => `<button type="button" data-action="shelf" data-value="${value}" aria-pressed="${draft.shelf === value}">${label}</button>`).join("")}
      </div>`,
    warehouse: `${varietyEditor(db, draft, "lots")}
      <button class="btn ghost wide visit-alt" type="button" data-action="warehouse-clear">Не смотрел склад</button>`,
    order: `${stockout ? `<div class="banner alert"><strong>Нет товара ни на полке, ни на складе.</strong>Отметьте заказ у товароведа.</div>` : ""}
      <div class="choice choice-big">
        ${[["done", "Сделал"], ["not_done", "Не сделал"], ["not_needed", "Не нужен"]].map(([value, label]) => `<button type="button" data-action="order" data-value="${value}" aria-pressed="${draft.orderStatus === value}">${label}</button>`).join("")}
      </div>
      <label class="check visit-check"><input type="checkbox" data-field="putOnShelf" ${draft.putOnShelf ? "checked" : ""}> Выставил товар на полку</label>`,
    note: `<textarea id="note" data-field="note" placeholder="Что важно не забыть">${esc(draft.note)}</textarea>`,
  };
  const tabs = order.map((id, index) => {
    const summary = visitStepSummary(id, draft);
    const cls = [index === at ? "is-now" : "", summary ? "is-filled" : ""].filter(Boolean).join(" ");
    return `<button type="button" class="visit-tab ${cls}" data-action="visit-jump" data-step="${id}" ${index === at ? `aria-current="step"` : ""}>
      <span class="visit-tab-num">${summary && index !== at ? "✓" : index + 1}</span>
      <span class="visit-tab-text"><strong>${esc(titles[id])}</strong>${summary ? `<small>${esc(summary)}</small>` : ""}</span>
    </button>`;
  }).join("");
  const queue = order.map((id, index) => `<li class="${index === at ? "is-now" : ""}">
      <button type="button" data-action="visit-move" data-step="${id}" data-dir="-1" aria-label="Раньше" ${index === 0 ? "disabled" : ""}>↑</button>
      <button type="button" class="visit-pick" data-action="visit-jump" data-step="${id}">${index + 1}. ${esc(titles[id])}</button>
      <button type="button" data-action="visit-move" data-step="${id}" data-dir="1" aria-label="Позже" ${index === order.length - 1 ? "disabled" : ""}>↓</button>
    </li>`).join("");
  const progress = Math.round(((at + 1) / order.length) * 100);
  return `${backLink("go", "today", "К сегодняшнему дню")}
    <p class="visit-storeline"><strong>${esc(store.chain)}</strong> · ${esc(storeLine(store))}</p>
    ${store.hint ? `<p class="visit-hint"><strong>Подсказка</strong>${esc(store.hint)}</p>` : ""}
    ${previous}
    <nav class="visit-tabs" aria-label="Шаги отметки">${tabs}</nav>
    <section class="card visit-now">
      <div class="visit-step-head">
        <p class="eyebrow">Шаг ${at + 1} из ${order.length}</p>
        <div class="visit-bar" aria-hidden="true"><span style="width:${progress}%"></span></div>
      </div>
      <h2>${esc(titles[step])}</h2>
      <p class="visit-ask">${esc(asks[step] || "")}</p>
      ${bodies[step] || ""}
    </section>
    ${state.formError ? `<p class="error">${esc(state.formError)}</p>` : ""}
    <details class="visit-order"${visitOrderOpen ? " open" : ""}>
      <summary>Поменять порядок шагов</summary>
      <ol class="visit-queue">${queue}</ol>
    </details>
    ${stop.status !== "done" || (stop.arrivedAt && stop.status === "pending") ? `<section class="visit-escape">
      <p class="visit-escape-title">Не получается отметить?</p>
      <div class="visit-escape-row">
        ${stop.status !== "done" ? `<button class="btn ghost" type="button" data-action="skip-stop">Пропустить точку</button>` : ""}
        ${stop.arrivedAt && stop.status === "pending" ? `<button class="btn ghost" type="button" data-action="cancel-arrival">Я ещё не на точке</button>` : ""}
      </div>
    </section>` : ""}
    <div class="dock visit-dock${at > 0 ? "" : " is-first"}">
      ${at > 0 ? `<button class="btn secondary visit-prevstep" type="button" data-action="visit-jump" data-step="${order[at - 1]}" aria-label="Назад к шагу «${esc(titles[order[at - 1]])}»">← ${esc(titles[order[at - 1]])}</button>` : ""}
      <button class="btn primary" type="button" data-action="visit-next">${last ? "✓ Точка готова" : `Дальше: ${esc(titles[order[at + 1]])} →`}</button>
    </div>`;
}

function pagesStoreForm(db) {
  if (!pagesLocal(db)) return "";
  const chainOptions = CHAINS.map((chain) => `<option value="${esc(chain)}"></option>`).join("");
  return `<section class="card" style="margin-bottom:16px">
    <h2 class="section-title">Своя точка (только этот браузер)</h2>
    <p class="lede">Добавь сеть, адрес и ссылку на точку в картах — так посчитается маршрут.</p>
    <div class="field"><label for="pages-store-chain">Сеть</label><input id="pages-store-chain" list="pages-store-chains" placeholder="Санта" autocomplete="off"><datalist id="pages-store-chains">${chainOptions}</datalist></div>
    <div class="field"><label for="pages-store-address">Адрес</label><input id="pages-store-address" placeholder="Макаёнка 11" autocomplete="off"></div>
    <div class="field"><label for="pages-store-place">Посёлок / район (если не Минск)</label><input id="pages-store-place" placeholder="опционально" autocomplete="off"></div>
    <div class="field"><label for="pages-store-map">Ссылка на Яндекс или Google Карты</label><input id="pages-store-map" placeholder="https://yandex.ru/maps/..." autocomplete="off"></div>
    <div class="pair">
      <div class="field"><label for="pages-store-lat">Широта</label><input id="pages-store-lat" inputmode="decimal" placeholder="если нет ссылки" autocomplete="off"></div>
      <div class="field"><label for="pages-store-lon">Долгота</label><input id="pages-store-lon" inputmode="decimal" placeholder="если нет ссылки" autocomplete="off"></div>
    </div>
    <button class="btn primary wide" type="button" data-action="pages-add-store">Добавить точку</button>
  </section>`;
}

function storesView(state, db) {
  const query = (state.query || "").trim().toLowerCase();
  const stores = scopeStores(db).filter((store) => {
    if (state.chain !== "all" && store.chain !== state.chain) return false;
    if (!query) return true;
    return `${store.chain} ${store.address} ${store.place}`.toLowerCase().includes(query);
  });
  const filters = ["all", ...CHAINS].map((chain) => {
    const label = chain === "all" ? "Все" : chain;
    return `<button type="button" data-action="chain" data-value="${esc(chain)}" aria-pressed="${state.chain === chain}">${esc(label)}</button>`;
  }).join("");
  const local = pagesLocal(db);
  const groups = [...new Set(stores.map((store) => store.chain))].map((chain) => {
    const rows = stores.filter((store) => store.chain === chain).map((store) => storeButton(store, db.signals[store.id], local, db.rates?.[store.id])).join("");
    return `<section class="chain-block"><h2 class="section-title">${esc(chain)}</h2>${rows}</section>`;
  }).join("");
  return `${pageHead("Магазины", "Точки", String(scopeStores(db).length))}
    ${pagesStoreForm(db)}
    <div class="filter-bar">
      <input type="search" data-search placeholder="Адрес или сеть" value="${esc(state.query || "")}">
      <div class="filters">${filters}</div>
    </div>
    ${groups || emptyState("Ничего не нашлось", "Другая сеть или короче запрос.")}`;
}

function storeBackLabel(state) {
  if (state.returnView === "visit") return "К отметкам";
  if (state.returnView === "today" || state.returnView === "day") return "К сегодняшнему дню";
  if (state.returnView === "tomorrow") return "К завтра";
  if (state.returnView === "history") return "К журналу";
  return "Ко всем точкам";
}

function storeButton(store, signal, canRemove = false, rate) {
  const info = signal || {};
  const bits = [];
  if (!info.lastVisitDate) bits.push("ещё не были");
  else bits.push(prettyDate(info.lastVisitDate));
  if (info.shelf) bits.push(`полка: ${shelfLabel(info.shelf).toLowerCase()}`);
  if (typeof info.warehouseQty === "number") bits.push(`склад ${info.warehouseQty}`);
  if (info.defectDate) bits.push(`брак ${prettyDate(info.defectDate, { weekday: false })}`);
  if (Number.isFinite(Number(rate))) bits.push(`ставка ${Number(rate)}`);
  const remove = canRemove
    ? `<button class="btn ghost" type="button" data-action="pages-remove-store" data-id="${store.id}" style="margin-top:8px">Удалить</button>`
    : "";
  return `<div class="store-card-wrap">
    <button class="store-card" type="button" data-action="open-store" data-id="${store.id}">
      <span class="store-thumb" data-thumb="${store.id}"></span>
      <span class="store-card-text">
        <div class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</div>
        <div>${esc(storeLine(store))}</div>
        <div class="meta">${esc(bits.join(" · "))}<span data-guide-flag="${store.id}"></span></div>
      </span>
    </button>
    ${remove}
  </div>`;
}

function storeView(state, db) {
  const store = storeById(state.storeId);
  if (!store) return `<p>Точка не найдена.</p>`;
  const signal = db.signals[store.id] || {};
  const visits = visitHistory(db, store.id);
  const local = pagesLocal(db);
  const rate = db.rates?.[store.id];
  const rateField = local
    ? `<div class="field">
        <label for="pages-store-rate">Ставка</label>
        <input id="pages-store-rate" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Введите число" value="${Number.isFinite(Number(rate)) ? esc(String(rate)) : ""}" data-pages-rate="${esc(store.id)}">
        <p class="hint">Только для себя в этом браузере на GitHub Pages.</p>
      </div>`
    : "";
  const remove = local
    ? `<button class="btn ghost wide" type="button" data-action="pages-remove-store" data-id="${store.id}" style="margin-top:12px">Удалить точку</button>`
    : "";
  return `${backLink("close-store", "", storeBackLabel(state))}
    ${pageHead("Магазин", store.chain, storeLine(store))}
    ${store.hint ? `<p class="hint">${esc(store.hint)}</p>` : ""}
    ${rateField}
    ${remove}
    <section class="card">
      <h2 class="guide-title">Фото магазина</h2>
      <div class="photo-frame" data-photo-frame="${store.id}">
        <p class="empty-photo">Снимите вход или фасад, чтобы узнавать магазин с улицы.</p>
      </div>
      <div class="stack">
        <label class="btn secondary wide">Сфотографировать<input class="sr-only" type="file" accept="image/*" capture="environment" data-photo-input data-id="${store.id}"></label>
        <label class="btn ghost wide">Из галереи<input class="sr-only" type="file" accept="image/*" data-photo-input data-id="${store.id}"></label>
        <button class="btn ghost wide" type="button" data-action="ask-clear-photo" data-id="${store.id}" data-clear-photo hidden>Убрать фото</button>
      </div>
    </section>
    <div class="field">
      <label for="plan-defect">Много брака в этот день</label>
      <input id="plan-defect" type="date" value="${esc(signal.defectDate || "")}" data-plan="defectDate" data-id="${store.id}">
      <p class="hint">${signal.defectDate ? `${esc(prettyDate(signal.defectDate))} эта точка будет первой.` : "В этот день точка будет первой."}</p>
    </div>
    <div class="pair">
      <a class="btn secondary" href="${yandexPointUrl(store)}" target="_blank" rel="noopener">Ехать</a>
      <a class="btn ghost" href="${yandexSearchUrl(store)}" target="_blank" rel="noopener">Открыть по названию</a>
    </div>
    <h2 class="section-title">Визиты</h2>
    ${visits.length ? visits.map((item) => `<article class="card"><strong>${esc(prettyDate(item.date))}</strong><p class="meta">Полка: ${esc(shelfLabel(item.visit.shelf))} · склад: ${item.visit.warehouseQty ?? "—"} · брак: ${esc(defectText(item.visit, beersOf(db)))} · ${esc(orderLabel(item.visit.orderStatus))}${item.visit.putOnShelf ? " · выставил" : ""}</p>${item.visit.note ? `<p class="meta">${esc(item.visit.note)}</p>` : ""}</article>`).join("") : emptyState("Визитов пока нет", "Они появятся, когда точка будет отмечена готовой.")}`;
}

function visitHistory(db, storeId) {
  const rows = [];
  for (const [date, day] of Object.entries(db.days)) {
    for (const stop of day.stops || []) {
      if (stop.storeId === storeId && stop.visit) rows.push({ date, visit: stop.visit });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

function pageHead(eyebrow, title, lede) {
  return `<header class="page-head">
    <p class="eyebrow">${esc(eyebrow)}</p>
    <h1>${esc(title)}</h1>
    ${lede ? `<p class="lede">${esc(lede)}</p>` : ""}
  </header>`;
}

function publishBar() {
  return `<section class="publish-bar">
    <button class="btn primary wide" type="button" data-action="publish-owners">Обновить точки у мерчендайзеров</button>
    <p class="hint">Новые точки встанут в сегодняшний маршрут. Пройденные визиты, события и предупреждения останутся.</p>
  </section>`;
}

function historyView(state, db) {
  const month = state.month || todayISO().slice(0, 7);
  const cells = monthCells(month);
  const week = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
  const grid = cells.map((iso) => {
    if (!iso) return `<div class="cal-empty"></div>`;
    const day = db.days[iso];
    const mine = day ? (db.settings?.door === "merch"
      ? day.stops.filter((stop) => db.owners?.[stop.storeId] === db.settings.personId || stop.personId === db.settings.personId)
      : day.stops) : [];
    const done = mine.filter((stop) => stop.status === "done").length;
    const defects = mine.reduce((sum, stop) => sum + (Number(stop.visit?.defectQty) || 0), 0);
    const stays = staysOn(db, iso).length;
    const cls = [done ? "has-visit" : "", defects ? "has-defect" : "", iso === todayISO() ? "is-today" : ""].filter(Boolean).join(" ");
    const bits = [];
    if (done) bits.push(String(done));
    if (defects) bits.push("брак");
    if (stays && !done) bits.push("был");
    return `<button class="cal-day ${cls}" type="button" data-action="open-day" data-date="${iso}">
      <span>${Number(iso.slice(-2))}</span>
      <small>${esc(bits.join(" · "))}</small>
    </button>`;
  }).join("");
  return `${pageHead("История", "Журнал", "Точка под числом — закрытый визит. Красная — был брак.")}
    <section class="month">
      <div class="cal-nav">
        <button class="mini" type="button" data-action="cal-shift" data-dir="-1" aria-label="Предыдущий месяц">←</button>
        <strong>${esc(monthTitle(month))}</strong>
        <button class="mini" type="button" data-action="cal-shift" data-dir="1" aria-label="Следующий месяц">→</button>
      </div>
      <div class="cal-week">${week.map((name) => `<span>${name}</span>`).join("")}</div>
      <div class="cal">${grid}</div>
    </section>`;
}

function journalStops(db, day) {
  const stops = day?.stops || [];
  if (db.settings?.door === "merch") {
    const id = db.settings.personId;
    return stops.filter((stop) => stop.personId === id || db.owners?.[stop.storeId] === id);
  }
  return stops.filter((stop) => stop.status === "done");
}

function journalOwner(db, stop) {
  const id = stop.personId || db.owners?.[stop.storeId];
  return personById(db, id)?.name || "не закреплён";
}

function journalDetail(state, db, stop, back, date) {
  const store = storeById(stop.storeId);
  if (!store) return `<p class="lede">Магазин не найден.</p>`;
  const when = date || state.date;
  const visit = stop.visit;
  const stay = staysOn(db, when).find((row) => row.storeId === store.id && row.personId === (stop.personId || db.owners?.[store.id]));
  const shots = ["shelf", "warehouse", "defect"].map((kind) => {
    const label = kind === "shelf" ? "Полка" : kind === "warehouse" ? "Склад" : "Брак";
    return `<span class="shot" data-shot="${esc(when)}|${esc(store.id)}|${kind}">${label}</span>`;
  }).join("");
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const supplyIds = db.deliveries?.[when] || [];
  const supplyQty = Number(db.deliveryQty?.[when]?.[store.id]);
  const supply = supplyIds.includes(store.id)
    ? fact("Поставка", esc(Number.isFinite(supplyQty) ? `${supplyQty} шт` : "количество не указано"))
    : "";
  const rows = visit
    ? `${fact("Полка", esc(shelfLabel(visit.shelf)))}
       ${fact("Склад", esc(String(visit.warehouseQty ?? "—")))}
       ${fact("Брак", esc(defectText(visit, beersOf(db))))}
       ${fact("Заказ", esc(`${orderLabel(visit.orderStatus)}${visit.putOnShelf ? " · выставил на полку" : ""}`))}
       ${visit.defectDate ? fact("К дате", esc(prettyDate(visit.defectDate, { weekday: false }))) : ""}
       ${visit.note ? fact("Заметка", esc(visit.note)) : ""}
       ${supply}`
    : `${fact("Визит", esc(stop.status === "skipped" ? "Точку пропустили." : stop.arrivedAt ? "Был на точке, отметки не закрыты." : "Визита не было."))}${supply}`;
  const who = `${journalOwner(db, stop)}${stay ? ` · ${stay.to ? formatMinutes(stay.minutes) : "ещё там"}` : ""}`;
  return `${backLink(back?.action || "close-journal", "", back?.label || "К списку дня")}
    ${pageHead(prettyDate(when), store.chain, storeLine(store))}
    <section class="card journal-detail">
      <p class="journal-who">${esc(who)}</p>
      <dl class="journal-facts">${rows}</dl>
      <div class="shot-grid">${shots}</div>
    </section>`;
}

function dayView(state, db) {
  const day = db.days[state.date];
  const mine = journalStops(db, day);
  const picked = state.journalId ? mine.find((stop) => stop.storeId === state.journalId) : null;
  if (picked) return journalDetail(state, db, picked);
  const lead = db.settings?.door === "merch";
  const title = lead ? "Мои точки" : "Закрытые точки";
  const empty = lead ? "Ваших точек в этот день нет." : "В этот день никто не закрыл точку.";
  const cards = mine.map((stop) => {
    const store = storeById(stop.storeId);
    if (!store) return "";
    const visit = stop.visit;
    const supplyQty = Number(db.deliveryQty?.[state.date]?.[store.id]);
    const supply = (db.deliveries?.[state.date] || []).includes(store.id)
      ? ` · поставка${Number.isFinite(supplyQty) ? ` ${supplyQty} шт` : ""}`
      : "";
    const line = visit
      ? `Полка: ${shelfLabel(visit.shelf)} · склад ${visit.warehouseQty ?? "—"}${supply}`
      : `${stop.status === "skipped" ? "Пропуск" : "Без отметки"}${supply}`;
    return `<button class="card journal-card" type="button" data-action="open-journal" data-id="${esc(store.id)}">
      <span class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</span>
      <span class="journal-copy">
        <strong>${esc(storeLine(store))}</strong>
        <span class="meta">${esc(journalOwner(db, stop))} · ${esc(line)}</span>
      </span>
    </button>`;
  }).join("");
  return `${backLink("go", "history", "К журналу")}
    ${pageHead(prettyDate(state.date), title)}
    ${cards || `<p class="lede">${empty}</p>`}
    ${lead && day ? `<button class="btn ghost" type="button" data-action="ask-reset-day" data-date="${state.date}">Сбросить этот день</button>` : ""}`;
}

function settingsView(db) {
  const options = [`<option value="">Центр Минска</option>`]
    .concat(STORES.map((store) => `<option value="${store.id}" ${db.settings.startStoreId === store.id ? "selected" : ""}>${esc(store.chain)} · ${esc(storeLine(store))}</option>`))
    .join("");
  const back = db.settings?.door === "svetlana" ? ["sveta", "На главную"] : db.settings?.door === "merch" ? ["today", "К сегодняшнему дню"] : ["gate", "К выбору"];
  const lead = db.settings?.door === "svetlana";
  return `${backLink("go", back[0], back[1])}
    ${pageHead("", "Настройки")}
    ${lead ? `<div class="field">
      <div class="label">Точек в день: ${db.settings.maxStops}</div>
      <div class="stepper">
        <button class="mini" type="button" data-action="setting-step" data-field="maxStops" data-dir="-1">−</button>
        <input readonly value="${db.settings.maxStops}">
        <button class="mini" type="button" data-action="setting-step" data-field="maxStops" data-dir="1">+</button>
      </div>
    </div>
    <div class="field">
      <div class="label">Мало на складе, если меньше ${db.settings.lowStock}</div>
      <div class="stepper">
        <button class="mini" type="button" data-action="setting-step" data-field="lowStock" data-dir="-1">−</button>
        <input readonly value="${db.settings.lowStock}">
        <button class="mini" type="button" data-action="setting-step" data-field="lowStock" data-dir="1">+</button>
      </div>
    </div>
    ${beerCatalog(db)}` : `<div class="field">
      <label for="start">Откуда выезжаю</label>
      <select id="start" data-setting="startStoreId">${options}</select>
    </div>
    <button class="btn ghost wide" type="button" data-action="ask-cancel-day" ${db.days[todayISO()] ? "" : "disabled"}>Отменить начало сегодня</button>`}
    ${db.settings?.signedIn ? doorSwitch() : ""}
    <button class="btn ghost wide" type="button" data-action="export-local">Выгрузить данные</button>`;
}

function isMerch(db) {
  return db.settings?.door === "merch";
}

function pagesLocal(db) {
  return Boolean(db?.settings?.pagesLocal)
    || (typeof location !== "undefined" && /\.github\.io$/i.test(location.hostname));
}

function addPointButton(db, date) {
  if (!isMerch(db)) return "";
  return `<button class="btn ghost" type="button" data-action="open-picker" data-date="${date}">Добавить точку</button>`;
}

function deliveryNote(db, today) {
  if (!isMerch(db)) return "";
  const ids = (db.deliveries?.[today] || []).filter((id) => db.owners?.[id] === db.settings.personId);
  if (!ids.length) return "";
  const names = ids.map((id) => {
    const store = storeById(id);
    if (!store) return "";
    const qty = Number(db.deliveryQty?.[today]?.[id]);
    const amount = Number.isFinite(qty) && qty >= 0 ? ` — ${qty} шт` : "";
    return `${esc(store.chain)}, ${esc(store.address)}${amount}`;
  }).filter(Boolean);
  if (!names.length) return "";
  return `<section class="card delivery-note">
    <strong>Сегодня привезут</strong>
    <p>${names.join("; ")}. В маршрут само не встанет.</p>
  </section>`;
}
function irisCard(db, today) {
  if (!isMerch(db)) return "";
  const notes = irisNotices(db, today);
  const expiring = (notes.expiring || []).map((item) => {
    const store = storeById(item.storeId);
    if (!store) return "";
    const bits = item.lots.map((lot) => `${lot.name} ${lot.qty} шт до ${prettyDate(lot.until, { weekday: false })}`).join("; ");
    return `<p>${esc(store.chain)}, ${esc(store.address)}: ${esc(bits)}. К сроку склад должен быть пуст — точка встанет раньше.</p>`;
  }).join("");
  const reminders = notes.reminders.map((item) => {
    const store = storeById(item.storeId);
    if (!store) return "";
    return `<p>У вас была поставка ${esc(prettyDate(item.date, { weekday: false }))}: ${esc(store.chain)}, ${esc(store.address)}. Нужно расставить пиво.</p>`;
  }).join("");
  if (!expiring && !reminders) return "";
  return `<section class="card">
    <strong>I.R.I.S.</strong>
    ${expiring}
    ${reminders}
  </section>`;
}

function deliveryView(db) {
  const today = todayISO();
  const selected = new Set(db.deliveries?.[today] || []);
  const localNote = pagesLocal(db)
    ? "Локально на GitHub Pages: нажмите магазин, чтобы отметить поставку себе. В маршрут сама не встанет."
    : "Нажмите магазин. Количество бутылок Светлана пишет I.R.I.S. вместе со списком. В маршрут точка сама не встанет.";
  return `${backLink("close-deliveries", "", "К сегодняшнему дню")}
    <h1 style="margin-top:8px">Куда привезут сегодня</h1>
    <p class="lede">${localNote} Сейчас в списке: ${selected.size}.</p>
    ${STORES.map((store) => {
      const on = selected.has(store.id);
      const qty = Number(db.deliveryQty?.[today]?.[store.id]);
      const amount = on && Number.isFinite(qty) ? `${qty} шт` : on ? "В списке" : "";
      return `<button class="store-row" type="button" data-action="toggle-delivery" data-id="${esc(store.id)}" aria-pressed="${on}">
        <div class="split"><div class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</div><strong>${amount}</strong></div>
        <div>${esc(storeLine(store))}</div>
      </button>`;
    }).join("")}
    <div class="dock"><button class="btn primary wide" type="button" data-action="close-deliveries">Готово · ${selected.size}</button></div>`;
}

function resetDates(db) {
  const dates = new Set([
    ...Object.keys(db.days || {}),
    ...Object.entries(db.deliveries || {}).filter(([, ids]) => Array.isArray(ids) && ids.length).map(([date]) => date),
  ]);
  return [...dates].sort((a, b) => b.localeCompare(a));
}

function resetList(db) {
  const dates = resetDates(db);
  if (dates.length === 0) return `<p class="hint">Пока нет дней, которые можно сбросить.</p>`;
  return `${dates.map((date) => {
    const day = db.days[date];
    const deliveries = (db.deliveries?.[date] || []).length;
    const bits = [];
    if (day) bits.push(day.status === "done" ? "день закрыт" : "день в работе");
    else bits.push("маршрут не начинали");
    if (deliveries) bits.push(`поставка: ${deliveries}`);
    const done = day ? day.stops.filter((stop) => stop.status === "done").length : 0;
    if (day) bits.push(`отметки: ${done}`);
    return `<div class="store-row">
      <div class="split"><strong>${esc(prettyDate(date))}</strong>
        <button class="text-btn" type="button" data-action="ask-reset-day" data-date="${date}">Сбросить</button>
      </div>
      <div class="meta">${esc(bits.join(" · "))}</div>
    </div>`;
  }).join("")}
    <button class="btn ghost wide" type="button" data-action="ask-reset-days" style="margin-top:12px">Сбросить все дни</button>`;
}

function doorSwitch() {
  return `<button class="text-btn" type="button" data-action="switch-door" style="margin-top:22px;font-weight:800">Выйти</button>`;
}

function passwordCard(state) {
  if (!state.passwords) return "";
  const rows = [`Светлана — пароль ${state.passwords.svetlana}`]
    .concat((state.passwords.merches || []).map((row) => `${row.name} — логин ${row.login}, пароль ${row.password}`));
  return `<section class="card"><strong>Новые пароли</strong><p class="lede">${rows.map((row) => esc(row)).join("<br>")}</p><p class="hint">Запишите их. Старые больше не подходят.</p></section>`;
}

function rosterHint(state) {
  const rows = state.roster?.merches || [];
  if (!rows.length) return "";
  return `<p class="hint">${rows.map((row) => `${esc(row.name)} — логин ${esc(row.login)}`).join("<br>")}</p>`;
}

function gateView(state) {
  return `<p class="logo">merch beaver</p>
    ${passwordCard(state)}
    <div class="doors">
      <button class="door lead" type="button" data-action="open-login" data-door="svetlana"><strong>Светлана</strong></button>
      <button class="door" type="button" data-action="open-login" data-door="merch"><strong>Мерчендайзер</strong></button>
    </div>
    ${state.loginError ? `<p class="error">${esc(state.loginError)}</p>` : ""}
    <button class="text-btn" type="button" data-action="reset-access">Задать пароли заново</button>
    <button class="btn ghost wide" type="button" data-action="export-local">Выгрузить данные</button>`;
}

function loginView(state) {
  const merch = state.loginKind === "merch";
  return `${backLink("go", "gate", "К выбору")}
    <h1>${merch ? "Мерчендайзер" : "Светлана"}</h1>
    ${passwordCard(state)}
    ${merch ? `<div class="field"><label for="login-user">Логин или имя</label><input id="login-user" autocomplete="username"></div>` : ""}
    <div class="field"><label for="login-password">Пароль</label><input id="login-password" type="password" autocomplete="current-password" autofocus></div>
    ${state.loginError ? `<p class="error">${esc(state.loginError)}</p>` : ""}
    <button class="btn primary wide" type="button" data-action="submit-login">Войти</button>`;
}

function setupView(state) {
  const rows = [0, 1, 2].map((index) => `<div class="card">
      <strong>Мерчендайзер ${index + 1}${index === 2 ? " — можно не заполнять" : ""}</strong>
      <div class="field"><label for="setup-name-${index}">Имя</label><input id="setup-name-${index}" data-setup-name="${index}" autocomplete="off"></div>
      <div class="field"><label for="setup-login-${index}">Логин</label><input id="setup-login-${index}" data-setup-login="${index}" autocomplete="off"></div>
      <div class="field"><label for="setup-password-${index}">Пароль</label><input id="setup-password-${index}" data-setup-password="${index}" type="password" autocomplete="new-password"></div>
    </div>`).join("");
  return `<h1>Первый вход</h1>
    <p class="lede">Один раз задайте пароль Светланы и двух или трёх мерчендайзеров. Пароли сохраняются на этом компьютере и больше не показываются.</p>
    <div class="field"><label for="setup-svetlana">Пароль Светланы</label><input id="setup-svetlana" type="password" autocomplete="new-password"></div>
    ${rows}
    ${state.loginError ? `<p class="error">${esc(state.loginError)}</p>` : ""}
    <button class="btn primary wide" type="button" data-action="submit-setup">Сохранить вход</button>`;
}

function presenceText(row) {
  const place = row.store ? `${row.store.chain}, ${storeLine(row.store)}` : "";
  const spent = row.minutes ? `, ${formatMinutes(row.minutes)}` : "";
  if (row.phase === "here") return place ? `на точке ${place}${spent}` : "на точке";
  if (row.phase === "road") {
    const which = row.index ? `${row.index}-й точке` : "точке";
    return place ? `в дороге к ${which}: ${place}` : `в дороге к ${which}`;
  }
  if (row.phase === "done") return "закончил работу";
  return "ещё не начал";
}

function presenceBlock(db) {
  const today = todayISO();
  const rows = whereNow(db, today).map((row) => {
    const open = (db.stays || []).find((item) => item.personId === row.person.id && !item.to);
    const minutes = open ? Math.max(1, Math.round((Date.now() - new Date(open.from).getTime()) / 60000)) : 0;
    return { ...row, minutes };
  });
  if (!rows.length) {
    return `<section class="card presence-board">
      <h2>Кто где сейчас</h2>
      <p class="hint">Мерчендайзеры появятся после первого входа.</p>
    </section>`;
  }
  const lines = rows.map((row) => `<div class="presence-row">
      <span class="pulse status-${esc(row.phase)}" aria-hidden="true"></span>
      <div>
        <strong>${esc(row.person.name)}</strong>
        <div>${esc(presenceText(row))}</div>
      </div>
    </div>`).join("");
  const doneStays = staysOn(db, today).filter((row) => row.to).slice(-8).map((row) => {
    const person = (db.people || []).find((item) => item.id === row.personId);
    const store = storeById(row.storeId);
    const where = store ? `${store.chain}, ${storeLine(store)}` : "";
    return `<div class="meta">${esc(person?.name || "")} · ${esc(where)} · ${esc(formatMinutes(row.minutes))}</div>`;
  }).join("");
  return `<section class="card presence-board">
    <h2>Кто где сейчас</h2>
    ${lines}
    ${doneStays ? `<h2 class="been">Сегодня уже были</h2>${doneStays}` : ""}
  </section>`;
}

function defectBoardHtml(db) {
  const rows = defectBoard(db, todayISO());
  const head = `<div class="section-row"><h2 class="section-title">Все браки</h2><button class="text-btn" type="button" data-action="order-defects">В очередь маршрутов</button></div>`;
  if (!rows.length) return `${head}<p class="hint">Открытых браков нет.</p>`;
  return `${head}${rows.map((row) => {
    const owner = (db.people || []).find((person) => person.id === row.ownerId);
    return `<article class="card">
      <strong>${esc(row.store.chain)}, ${esc(storeLine(row.store))}</strong>
      <p class="meta">${esc(row.text)}${row.pending && row.defectDate ? ` · с ${esc(prettyDate(row.defectDate, { weekday: false }))}` : ""} · ${esc(owner?.name || "не закреплён")}</p>
    </article>`;
  }).join("")}`;
}

function expiryBoardHtml(db) {
  const notes = irisNotices(db, todayISO());
  if (!(notes.expiring || []).length) return "";
  return `<h2 class="section-title">Срок через 5 дней и меньше</h2>${notes.expiring.map((item) => {
    const store = storeById(item.storeId);
    if (!store) return "";
    const bits = item.lots.map((lot) => `${lot.name}: ${lot.qty} шт до ${prettyDate(lot.until, { weekday: false })}`).join("; ");
    return `<article class="card"><strong>${esc(store.chain)}, ${esc(storeLine(store))}</strong><p class="meta">${esc(bits)}</p></article>`;
  }).join("")}`;
}

function svetaView(db) {
  return `${pageHead("Сегодня", "Главная")}
    <div class="action-grid">
      <button class="btn secondary" type="button" data-action="open-deliveries">Отметить поставку</button>
      <button class="btn secondary" type="button" data-action="order-defects">Очередь по бракам</button>
    </div>
    ${presenceBlock(db)}
    ${defectBoardHtml(db)}
    ${expiryBoardHtml(db)}`;
}

function routeStop(db, storeId, date) {
  const merches = (db.people || []).filter((person) => person.role !== "lead");
  for (const person of merches) {
    const hit = personRoute(db, person.id, date).stops.find((stop) => stop.storeId === storeId);
    if (hit) return hit;
  }
  return (db.days?.[date]?.stops || []).find((stop) => stop.storeId === storeId) || null;
}

function routesView(state, db) {
  const today = todayISO();
  if (state.routePoint) {
    const stop = routeStop(db, state.routePoint, today);
    if (stop) return journalDetail(state, db, stop, { action: "close-route-point", label: "К маршрутам" }, today);
    return `${backLink("close-route-point", "", "К маршрутам")}
      ${pageHead(prettyDate(today), "Точка")}
      <p class="lede">Этой точки в сегодняшнем маршруте нет.</p>`;
  }
  const merches = (db.people || []).filter((person) => person.role !== "lead");
  const cards = merches.length
    ? merches.map((person, index) => {
      const route = personRoute(db, person.id, today);
      const lines = route.stops.map((stop, stopIndex) => {
        const store = storeById(stop.storeId);
        if (!store) return "";
        const mark = stop.status === "done" ? "готово" : stop.status === "skipped" ? "пропуск" : stop.arrivedAt ? "на точке" : "";
        return `<button class="store-row point-hit" type="button" data-action="open-route-point" data-id="${esc(store.id)}" data-person="${esc(person.id)}">
          <div class="split"><strong>${stopIndex + 1}. ${esc(store.chain)}</strong>${mark ? `<span class="meta">${mark}</span>` : ""}</div>
          <div>${esc(storeLine(store))}</div>
          ${chipsHtml(stop, db, today)}
        </button>`;
      }).join("");
      const aside = (db.deliveries?.[today] || []).filter((id) => db.owners?.[id] === person.id && !route.stops.some((stop) => stop.storeId === id)).map((id) => {
        const store = storeById(id);
        if (!store) return "";
        const qty = Number(db.deliveryQty?.[today]?.[id]);
        const amount = Number.isFinite(qty) && qty >= 0 ? `, ${qty} шт` : "";
        return `${store.chain}, ${storeLine(store)}${amount}`;
      }).filter(Boolean);
      const empty = route.owned === 0
        ? `<p class="hint">Магазины не закреплены.</p>`
        : `<p class="hint">На сегодня точек нет.</p>`;
      const open = state.routePerson ? state.routePerson === person.id : index === 0;
      return `<section class="route-fold${open ? " is-open is-shown" : ""}">
        <button type="button" class="chain-sum" data-action="route-toggle" aria-expanded="${open ? "true" : "false"}">
          <strong>${esc(person.name)}</strong>
          <span class="chain-meta"><span>${route.stops.length} ${plural(route.stops.length, "точка", "точки", "точек")}</span><i class="chain-chevron" aria-hidden="true"></i></span>
        </button>
        <div class="route-panel">
          <div class="route-clip">
            <div class="route-split">
              <div>${lines || empty}${aside.length ? `<p class="hint">Поставка сегодня, в маршрут не встала: ${esc(aside.join("; "))}.</p>` : ""}</div>
              ${schemeBlock(route.stops)}
            </div>
          </div>
        </div>
      </section>`;
    }).join("")
    : emptyState("Мерчендайзеров нет", "Появятся после первого входа.");
  return `${pageHead(longDate(today), "Маршруты")}
    ${publishBar()}
    <div class="route-folds">${cards}</div>`;
}

function personById(db, id) {
  return (db.people || []).find((person) => person.id === id) || null;
}

function deskView(db) {
  const people = db.people || [];
  const merches = people.filter((person) => person.role !== "lead");
  const ownerPick = (store) => {
    const selected = db.owners?.[store.id] || "";
    const current = merches.find((person) => person.id === selected);
    const options = [`<button type="button" role="option" data-action="owner-set" data-owner="${esc(store.id)}" data-person="" ${selected ? "" : 'class="is-on"'}>не закреплён</button>`]
      .concat(merches.map((person) => `<button type="button" role="option" data-action="owner-set" data-owner="${esc(store.id)}" data-person="${esc(person.id)}" ${selected === person.id ? 'class="is-on"' : ""}>${esc(person.name)}</button>`))
      .join("");
    return `<div class="owner-pick" data-store="${esc(store.id)}">
      <button type="button" class="owner-face" data-action="owner-open" aria-haspopup="listbox" aria-expanded="false"><span>${esc(current?.name || "не закреплён")}</span></button>
      <div class="owner-menu" data-store="${esc(store.id)}" role="listbox" hidden>${options}</div>
    </div>`;
  };
  const team = merches.length
    ? merches.map((person) => `<span class="person-name">${esc(person.name)}</span>`).join("")
    : `<p class="hint">Имена появятся после первого входа.</p>`;
  const chains = [...new Set(STORES.map((store) => store.chain))];
  const blocks = chains.map((chain) => {
    const rows = STORES.filter((store) => store.chain === chain).map((store) => `<div class="assign">
      <span class="assign-place">
        <strong class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</strong>
        <span class="addr">${esc(storeLine(store))}</span>
      </span>
      ${ownerPick(store)}
    </div>`).join("");
    const count = STORES.filter((store) => store.chain === chain).length;
    return `<section class="chain-fold">
      <button type="button" class="chain-sum" data-action="chain-toggle" aria-expanded="false">
        <strong>${esc(chain)}</strong>
        <span class="chain-meta"><span>${count}</span><i class="chain-chevron" aria-hidden="true"></i></span>
      </button>
      <div class="chain-panel">
        <div class="chain-clip"><div class="assign-list">${rows}</div></div>
      </div>
    </section>`;
  }).join("");
  return `${pageHead("Закрепления", "Люди и магазины")}
    ${publishBar()}
    <h2 class="section-title">Мерчендайзеры</h2>
    <div class="people-row">${team}</div>
    ${blocks}`;
}

function plainTalk(text) {
  return String(text || "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
}

function irisView(state, db) {
  const lines = chatThread(db).map((message) => message.role === "user"
    ? `<div class="gpt-msg user">${esc(message.content)}</div>`
    : `<div class="gpt-msg bot"><span class="who">I.R.I.S.</span><div class="say">${esc(plainTalk(message.content))}</div></div>`).join("");
  const waiting = state.chatBusy ? `<div class="gpt-msg bot"><span class="who">I.R.I.S.</span><div class="say"><span class="tg-dots" aria-label="печатает"><i></i><i></i><i></i></span></div></div>` : "";
  return `<section class="gpt">
    <div class="gpt-log${lines ? "" : " is-empty"}">
      <div class="gpt-thread">
        ${lines || `<p class="gpt-empty">Чем помочь по точкам?</p>`}
        ${waiting}
      </div>
    </div>
    <div class="gpt-compose">
      <textarea data-chat-input placeholder="Сообщение">${esc(state.chatDraft || "")}</textarea>
      <button class="gpt-send" type="button" data-action="send-chat" ${state.chatBusy ? "disabled" : ""}>↑</button>
    </div>
  </section>`;
}

function guideView() {
  return `${pageHead("Как устроено", "Инструкция")}
    <ol class="rules">
      <li>Поставка. Светлана кидает Ирис список магазинов в чат. Ирис сама ставит их на сегодня. В маршрут поставка не обязана встать: это сообщение, кому привезут.</li>
      <li>Точки. «Передай Гиппо на Некрасова Артёму» — Ирис снимает магазин у прежнего и закрепляет за новым. «Сними с Евгения Санта, Макаёнка» — точка остаётся ничьей.</li>
      <li>Сорта. «Добавь Светлое, 30 дней» или «убери сорт». Срок считает только по тому, что назвала Светлана. За 5 дней до конца точка поднимается, чтобы склад опустел.</li>
      <li>День. «В обычный день 8 точек». «Мало на складе, если меньше 4». Брак, срок и «через день» остаются даже сверх лимита.</li>
      <li>Брак. Дата большого брака ставит точку первой. «Перестрой по бракам» — Ирис переставляет очередь, Светлана видит все браки, не только точки внутри маршрута.</li>
      <li>Маршрут. Мерчендайзер просит Ирис собрать свой день. Светлане личный объезд она не строит, только показывает, у кого какой. 9-й км и Партизанский 106 — через день.</li>
      <li>Где человек. «Где Евгений» — на точке, в дороге к какой по счёту и в какой магазин, закончил или ещё не выехал.</li>
      <li>Полка. Пустая полка и ноль на складе поднимают точку. Если на складе пиво есть, а на полке его нет, точка тоже ближе к началу. Дальше — где давно не были.</li>
      <li>Журнал. Фото визита и отметки остаются на этом телефоне и на другой не уходят.</li>
      <li>Чего нет. Заявок по продажам в программе нет. Пятничную нагрузку Ирис не придумывает.</li>
    </ol>`;
}

function chatHtml(state, db) {
  if (!state.chatOpen || state.view === "iris") return "";
  return irisView(state, db);
}

function overlayHtml(state, db) {
  const sheets = pickerHtml(state, db) + confirmHtml(state) + chatHtml(state, db);
  if (!sheets) return "";
  return `<div class="backdrop" data-action="close-overlay"></div>${sheets}`;
}

function pickerHtml(state, db) {
  if (!state.pickerDate) return "";
  const plan = db.days[state.pickerDate] || planDay(state.pickerDate, db);
  const taken = new Set((plan.stops || []).filter((stop) => stop.status !== "skipped").map((stop) => stop.storeId));
  const stores = scopeStores(db).filter((store) => !taken.has(store.id));
  return `<section class="sheet">
    <h2>Добавить точку</h2>
    <div class="picker-list">
      ${stores.map((store) => `<button class="store-row" type="button" data-action="pin" data-date="${state.pickerDate}" data-id="${store.id}"><div class="brand" data-chain="${esc(store.chain)}">${esc(store.chain)}</div><div>${esc(storeLine(store))}</div></button>`).join("")}
    </div>
    <button class="btn ghost wide" style="margin-top:8px" type="button" data-action="close-picker">Закрыть</button>
  </section>`;
}

function confirmHtml(state) {
  if (!state.confirm) return "";
  return `<section class="sheet">
    <h2>${esc(state.confirm.title)}</h2>
    <p class="lede">${esc(state.confirm.text)}</p>
    <div class="dock">
      <button class="btn primary wide" type="button" data-action="${esc(state.confirm.action)}">${esc(state.confirm.confirm)}</button>
      <button class="btn ghost wide" type="button" data-action="close-confirm">Оставить как есть</button>
    </div>
  </section>`;
}

function sideHtml(state, db, today) {
  const date = state.view === "tomorrow" ? addDays(today, 1) : state.date || today;
  const day = db.days[date];
  const plan = day || planDay(date, db);
  if (["today", "tomorrow", "visit", "day"].includes(state.view) && plan.stops?.length) {
    return `<h2>Карта</h2>${schemeBlock(plan.stops)}<ol class="rules"><li>Красный номер — брак, ехать первым.</li><li>Жёлтый — мало товара.</li><li>Зелёный — обычный контроль.</li></ol>`;
  }
  return `<h2>Правила</h2><ol class="rules"><li>Брак в указанный день — первая точка.</li><li>За 5 дней до срока пива точка идёт раньше, чтобы склад опустел.</li><li>Поставка — сообщение I.R.I.S., не обязательный маршрут.</li><li>9-й км и Партизанский 106 — через день.</li><li>Дальше магазины, где давно не были.</li></ol>`;
}

export function render(state, db) {
  const today = todayISO();
  const main = {
    gate: () => gateView(state),
    login: () => loginView(state),
    setup: () => setupView(state),
    sveta: () => svetaView(db),
    routes: () => routesView(state, db),
    today: () => todayView(state, db, today),
    tomorrow: () => tomorrowView(db, today),
    visit: () => visitView(state, db),
    deliveries: () => deliveryView(db),
    stores: () => storesView(state, db),
    store: () => storeView(state, db),
    history: () => historyView(state, db),
    day: () => dayView(state, db),
    iris: () => irisView(state, db),
    guide: () => guideView(),
    desk: () => deskView(db),
    settings: () => settingsView(db),
  }[state.view] || (() => todayView(state, db, today));

  const keptMaps = takeRouteMaps();
  const open = Boolean(db.settings?.signedIn) && !["gate", "login", "setup"].includes(state.view);
  document.getElementById("main").innerHTML = main();
  revealVisitStep();
  const overlay = document.getElementById("overlay");
  if (overlay) overlay.innerHTML = overlayHtml(state, db);
  document.getElementById("side").innerHTML = open ? sideHtml(state, db, today) : "";
  mountRouteMap(keptMaps);
  document.getElementById("rail").innerHTML = open ? rail(state, db) : `<p class="logo">merch beaver</p>`;
  document.getElementById("tabbar").innerHTML = open ? tabs(state, db) : "";
  document.body.dataset.view = state.view;
  document.body.dataset.auth = open ? "in" : "out";
  document.body.dataset.door = db.settings?.door || "";
  const logo = document.querySelector(".brandbar .logo");
  if (logo) logo.textContent = "merch beaver";
}

export function takeRouteMaps() {
  return [...document.querySelectorAll("iframe.route-map")].map((frame) => {
    frame.remove();
    return frame;
  });
}

export function mountRouteMap(kept = []) {
  const pool = Array.isArray(kept) ? kept.slice() : [];
  for (const slot of document.querySelectorAll(".map-slot")) {
    const box = slot.getBoundingClientRect();
    if (box.height < 40 || box.width < 40) continue;
    const url = slot.dataset.src;
    if (!url) continue;
    let frame = slot.querySelector("iframe.route-map");
    if (frame && frame.dataset.src === url) continue;
    const index = pool.findIndex((item) => item.dataset.src === url);
    frame = index >= 0 ? pool.splice(index, 1)[0] : document.createElement("iframe");
    frame.className = "route-map";
    frame.title = "Карта маршрута";
    frame.loading = "eager";
    if (frame.dataset.src !== url) {
      frame.dataset.src = url;
      frame.src = url;
    }
    slot.replaceChildren(frame);
  }
}

function navCurrent(state, db) {
  if (state.view === "deliveries") return db?.settings?.door === "merch" ? "today" : "sveta";
  if (state.view === "desk") return "desk";
  if (state.view === "routes") return "routes";
  if (state.view === "day") return "history";
  if (state.view === "iris") return "iris";
  if (state.view === "guide") return "guide";
  if (state.view === "visit") return "today";
  if (state.view === "store") return state.returnView === "stores" ? "stores" : "today";
  return state.view;
}

function navItems(db) {
  if (db.settings?.door === "svetlana") return [["sveta", "Главная", "Главная"], ["routes", "Маршруты", "Маршруты"], ["desk", "Люди", "Люди и магазины"], ["history", "Журнал", "Журнал"], ["iris", "I.R.I.S.", "I.R.I.S."], ["guide", "Инструкция", "Инструкция"]];
  if (db.settings?.door === "merch") return [["today", "Сегодня", "Сегодня"], ["tomorrow", "Завтра", "Завтра"], ["stores", "Точки", "Точки"], ["history", "Журнал", "Журнал"], ["iris", "I.R.I.S.", "I.R.I.S."], ["guide", "Инструкция", "Инструкция"]];
  return [];
}

function tabs(state, db) {
  const current = navCurrent(state, db);
  return navItems(db).map(([view, short]) => `<button type="button" data-action="go" data-view="${view}" ${current === view ? 'aria-current="page"' : ""}>${short}</button>`).join("");
}

function rail(state, db) {
  const items = navItems(db).concat([["settings", "Настройки"]]);
  const current = navCurrent(state, db);
  const account = db.settings?.door === "svetlana" ? "Светлана" : (currentPerson(db)?.name || "");
  return `<p class="logo">merch beaver</p>${account ? `<p class="rail-account">${esc(account)}</p>` : ""}${items.map(([view, short, label]) => `<button type="button" data-action="go" data-view="${view}" ${current === view ? 'aria-current="page"' : ""}>${label || short}</button>`).join("")}`;
}
