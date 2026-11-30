/** Выгрузка данных этого телефона в файл (merch-phone-export). Только чтение: localStorage и IndexedDB не меняются. */

const KEEP = /^(merch|obhod)/;

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function plain(value) {
  if (value instanceof Blob) return { __blob: true, type: value.type, data: await blobToDataUrl(value) };
  if (Array.isArray(value)) return Promise.all(value.map(plain));
  if (value && typeof value === "object") {
    const next = {};
    for (const [key, item] of Object.entries(value)) next[key] = await plain(item);
    return next;
  }
  return value;
}

/** Открыть базу, не создавая её: если базы нет, создание отменяется. */
function readIdb(name, storeName) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: "timeout" }), 8000);
    const done = (value) => { clearTimeout(timer); resolve(value); };
    let req;
    try { req = indexedDB.open(name); } catch (error) { done({ error: String(error) }); return; }
    req.onupgradeneeded = () => { req.transaction.abort(); };
    req.onerror = () => done({ missing: true });
    req.onblocked = () => done({ error: "blocked" });
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(storeName)) { db.close(); done({ rows: [] }); return; }
      try {
        const all = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
        all.onsuccess = async () => { const rows = await plain(all.result || []); db.close(); done({ rows }); };
        all.onerror = () => { db.close(); done({ error: String(all.error) }); };
      } catch (error) {
        db.close();
        done({ error: String(error) });
      }
    };
  });
}

function readStorage() {
  const storage = {};
  const other = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (KEEP.test(key)) storage[key] = localStorage.getItem(key);
      else other.push(key);
    }
  } catch (error) {
    storage.__error = String(error);
  }
  return { storage, other };
}

/** Собрать выгрузку. Если есть снимок до запуска приложения (js/snapshot.js), главным берётся он. */
export async function collectExport() {
  const now = readStorage();
  const snap = typeof window !== "undefined" ? window.__merchRawSnapshot : null;
  const payload = {
    kind: "merch-phone-export",
    exportedAt: new Date().toISOString(),
    origin: location.origin,
    href: location.href,
    userAgent: navigator.userAgent,
    standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
    localStorage: snap ? snap.localStorage : now.storage,
    otherLocalStorageKeys: snap ? snap.otherKeys : now.other,
    indexedDb: {
      guides: await readIdb("merch-guides", "guides"),
      shots: await readIdb("merch-shots", "shots"),
    },
  };
  if (snap) {
    payload.snapshotAt = snap.at;
    payload.localStorageNow = now.storage;
  }
  return payload;
}

export function summarize(payload) {
  const storage = payload.localStorage || {};
  let db = null;
  const raw = storage["merch.v1"] || storage["obhod.v2"] || storage["obhod.v1"];
  try { db = raw ? JSON.parse(raw) : null; } catch { db = null; }
  const days = db?.days ? Object.keys(db.days).sort() : [];
  const visits = days.reduce((sum, date) => sum + ((db.days[date] && db.days[date].stops) || []).filter((s) => s && s.visit).length, 0);
  const person = (db?.people || []).find((p) => p.id === db?.settings?.personId);
  return [
    `Адрес: ${payload.origin}${payload.standalone ? " (приложение с иконки)" : ""}`,
    `Ключи: ${Object.keys(storage).join(", ") || "нет данных merch"}`,
    db ? `Дней: ${days.length}${days.length ? ` (${days[0]} … ${days[days.length - 1]})` : ""}` : "",
    db ? `Визитов с отметками: ${visits}` : "",
    db ? `Отметок по магазинам: ${Object.keys(db.signals || {}).length}` : "",
    db ? `Закреплено магазинов: ${db.owners ? Object.keys(db.owners).length : 0}` : "",
    db ? `Люди: ${(db.people || []).map((p) => `${p.name} (${p.id})`).join(", ") || "—"}` : "",
    db && person ? `Выбран: ${person.name}` : "",
    `Фото входа: ${payload.indexedDb.guides.rows?.length ?? 0}, фото визитов: ${payload.indexedDb.shots.rows?.length ?? 0}`,
  ].filter(Boolean).join("\n");
}

const STYLE = `
.mx-panel { font: 16px/1.45 system-ui, -apple-system, sans-serif; color: #1d1d1b; }
.mx-panel .mx-card { background: #fff; border-radius: 12px; padding: 16px; margin: 12px 0; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.mx-panel pre { white-space: pre-wrap; word-break: break-word; font-size: 13px; margin: 0; }
.mx-panel button { display: block; width: 100%; min-height: 48px; margin: 8px 0; border: 0; border-radius: 10px; font: inherit; background: #1d1d1b; color: #fff; }
.mx-panel button.mx-secondary { background: #e7e3da; color: #1d1d1b; }
.mx-panel .mx-muted { color: #6b675f; font-size: 14px; }
.mx-panel textarea { width: 100%; box-sizing: border-box; font: 12px/1.3 monospace; border: 1px solid #ccc; border-radius: 8px; padding: 8px; }
.mx-modal { position: fixed; inset: 0; z-index: 9999; background: rgba(20,20,18,.55); overflow-y: auto; -webkit-overflow-scrolling: touch;
  padding: calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom)); }
.mx-modal .mx-sheet { max-width: 520px; margin: 0 auto; background: #f6f4ef; border-radius: 16px; padding: 16px; }
.mx-modal h2 { font-size: 20px; margin: 0 0 4px; }
`;

function injectStyle() {
  if (document.getElementById("mx-style")) return;
  const style = document.createElement("style");
  style.id = "mx-style";
  style.textContent = STYLE;
  document.head.appendChild(style);
}

/**
 * Нарисовать панель выгрузки в контейнер: сводка и кнопки «Отправить файл» / «Скачать файл» / «Скопировать» / «Показать текст».
 * Файл готовится заранее, чтобы «Поделиться» вызывалось прямо из нажатия (iPhone иначе его не откроет).
 */
export async function mountExportPanel(container, options = {}) {
  injectStyle();
  const fileName = options.fileName || "merch-phone-export.json";
  container.classList.add("mx-panel");
  container.innerHTML = `
    <div class="mx-card"><pre data-mx="summary">Читаю данные…</pre></div>
    <div class="mx-card">
      <button type="button" data-mx="share" hidden>Отправить файл (Файлы, Telegram, почта)</button>
      <button type="button" data-mx="download" disabled>Скачать файл</button>
      <button type="button" data-mx="copy" class="mx-secondary" disabled>Скопировать текст</button>
      <button type="button" data-mx="show" class="mx-secondary" disabled>Показать текст</button>
      ${options.closable ? `<button type="button" data-mx="close" class="mx-secondary">Закрыть</button>` : ""}
      <p class="mx-muted" data-mx="status" role="status"></p>
    </div>
    <div class="mx-card" data-mx="rawbox" hidden>
      <p class="mx-muted">Нажмите в поле, выберите «Выбрать всё» и «Скопировать», затем вставьте в Telegram или «Заметки» и отправьте.</p>
      <textarea data-mx="raw" readonly rows="10"></textarea>
    </div>`;
  const $ = (name) => container.querySelector(`[data-mx="${name}"]`);
  const say = (msg) => { $("status").textContent = msg; };
  if (options.closable) $("close").onclick = () => options.onClose && options.onClose();

  const payload = await collectExport();
  $("summary").textContent = summarize(payload);
  const text = JSON.stringify(payload);

  // Скачивание как octet-stream: иначе мобильный браузер показывает JSON страницей вместо файла.
  const binary = new Blob([text], { type: "application/octet-stream" });
  const canDownload = "download" in HTMLAnchorElement.prototype;
  // Chrome на Android не делится .json, поэтому запасной вариант — тот же текст как .txt.
  let shareFile = null;
  try {
    if (navigator.canShare) {
      shareFile = [
        new File([text], fileName, { type: "application/json" }),
        new File([text], `${fileName}.txt`, { type: "text/plain" }),
      ].find((file) => navigator.canShare({ files: [file] })) || null;
    }
  } catch { shareFile = null; }

  function showRaw() {
    $("rawbox").hidden = false;
    const raw = $("raw");
    raw.value = text;
    raw.scrollIntoView({ behavior: "smooth", block: "center" });
    raw.focus();
    raw.select();
  }

  async function shareNow() {
    if (!shareFile) return false;
    try {
      await navigator.share({ files: [shareFile], title: fileName });
      say("Готово. Пришлите этот файл Дмитрию.");
      return true;
    } catch (error) {
      if (error && error.name === "AbortError") { say("Отправка отменена."); return true; }
      return false;
    }
  }

  function downloadNow() {
    const url = URL.createObjectURL(binary);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    link.style.display = "none";
    container.appendChild(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(url); link.remove(); }, 60000);
    say(`Файл ${fileName} должен появиться в «Загрузках» (на iPhone — «Файлы» → «Загрузки»). Если его нет — нажмите «Отправить файл» или «Показать текст».`);
  }

  const share = $("share");
  const download = $("download");
  if (shareFile) {
    share.hidden = false;
    download.classList.add("mx-secondary");
    share.onclick = async () => { if (!(await shareNow())) { say("Не отправилось. Скопируйте текст ниже."); showRaw(); } };
  }
  download.disabled = false;
  download.onclick = async () => {
    if (canDownload) {
      try { downloadNow(); return; } catch { /* дальше запасные варианты */ }
    }
    if (await shareNow()) return;
    showRaw();
  };
  const copy = $("copy");
  copy.disabled = false;
  copy.onclick = () => {
    if (!navigator.clipboard) { showRaw(); return; }
    navigator.clipboard.writeText(text).then(() => { copy.textContent = "Скопировано"; say("Скопировано. Вставьте в Telegram и отправьте Дмитрию."); }, () => showRaw());
  };
  const show = $("show");
  show.disabled = false;
  show.onclick = showRaw;
  return payload;
}

/** Окно выгрузки поверх приложения. */
export function openExportModal() {
  injectStyle();
  const existing = document.getElementById("mx-modal");
  if (existing) existing.remove();
  const modal = document.createElement("div");
  modal.id = "mx-modal";
  modal.className = "mx-modal";
  modal.innerHTML = `<div class="mx-sheet mx-panel"><h2>Выгрузить данные</h2>
    <p class="mx-muted">Только чтение: данные на телефоне не меняются. Файл пришлите Дмитрию.</p><div data-mx-body></div></div>`;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  mountExportPanel(modal.querySelector("[data-mx-body]"), { closable: true, onClose: close }).catch(() => {});
  return modal;
}
