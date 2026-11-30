"""Общая база merch и прокси к OpenRouter. Ключ только в server/.env, не в телефоне и не в git."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import datetime
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(ROOT)
DATA = os.path.join(ROOT, "data", "state.json")
ACCOUNTS = os.path.join(ROOT, "data", "accounts.json")
ENV = os.path.join(ROOT, ".env")
SESSIONS = os.path.join(ROOT, "data", "sessions.json")
LOCK = threading.Lock()
SESSION_LOCK = threading.Lock()
MAX_BODY = 8 * 1024 * 1024
# Поля общей базы, которые меняет только руководитель. Мерч их прислать может, сервер оставит старые.
LEAD_ONLY_FIELDS = ("people", "owners", "ownersUpdatedAt", "deliveries", "deliveryQty", "beers", "maxStops", "lowStock", "wipedAt", "dayResets", "stores")
# Живые обновления (/api/events): номер последней записи базы и сигнал для открытых соединений.
EVENTS = threading.Condition()
EVENT_STATE = {"rev": 0}
EVENT_HEARTBEAT = 25
EVENT_MAX_SECONDS = 30 * 60
# Инструменты I.R.I.S., которые сервер не отдаёт модели в чате мерчендайзера.
LEAD_ONLY_TOOLS = {
    "add_person", "assign_store", "assign_all", "release_store", "set_beer", "remove_beer",
    "set_deliveries", "remove_delivery", "set_low_stock", "set_max_stops", "reset_all_days", "reset_day",
    "add_store",
}
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".webmanifest": "application/manifest+json",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".ico": "image/x-icon",
}


def load_env():
    if not os.path.exists(ENV):
        return
    with open(ENV, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"'))


def env_flag(name, default=False):
    raw = str(os.environ.get(name, "")).strip().lower()
    if not raw:
        return default
    return raw in ("1", "true", "yes", "on", "да")


def env_int(name, default):
    try:
        return int(str(os.environ.get(name, "")).strip() or default)
    except ValueError:
        return default


def allowed_origins():
    raw = os.environ.get("MERCH_ALLOWED_ORIGINS", "")
    return {item.strip().rstrip("/") for item in raw.split(",") if item.strip()}


def chat_models():
    """Модель выбирает сервер. Клиент модель не задаёт."""
    first = (os.environ.get("MERCH_MODEL") or "deepseek/deepseek-chat").strip()
    extra = [item.strip() for item in (os.environ.get("MERCH_MODEL_FALLBACKS") or "google/gemini-2.5-flash").split(",") if item.strip()]
    out = []
    for model in [first, *extra]:
        if model and model not in out:
            out.append(model)
    return out


# ---------- Сессии: токен выдаётся при входе, на диске лежит только его хэш ----------

def token_hash(token):
    return hashlib.sha256(str(token or "").encode("utf-8")).hexdigest()


def read_sessions():
    if not os.path.exists(SESSIONS):
        return {}
    try:
        with open(SESSIONS, encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def write_sessions(book):
    os.makedirs(os.path.dirname(SESSIONS), exist_ok=True)
    tmp = SESSIONS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(book, handle, ensure_ascii=False)
    os.replace(tmp, SESSIONS)


def issue_session(person):
    token = secrets.token_urlsafe(32)
    days = max(1, env_int("MERCH_SESSION_DAYS", 30))
    now = time.time()
    with SESSION_LOCK:
        book = {key: row for key, row in read_sessions().items() if float(row.get("exp") or 0) > now}
        book[token_hash(token)] = {
            "id": person["id"],
            "name": person["name"],
            "role": person["role"],
            "exp": now + days * 86400,
        }
        write_sessions(book)
    return token


def session_for(token):
    if not token:
        return None
    with SESSION_LOCK:
        row = read_sessions().get(token_hash(token))
    if not row or float(row.get("exp") or 0) < time.time():
        return None
    return row


def drop_session(token):
    with SESSION_LOCK:
        book = read_sessions()
        if book.pop(token_hash(token), None) is not None:
            write_sessions(book)


def drop_all_sessions():
    with SESSION_LOCK:
        write_sessions({})


def read_state():
    if not os.path.exists(DATA):
        return {"rev": 0, "shared": {}}
    with open(DATA, encoding="utf-8") as handle:
        return json.load(handle)


def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("ascii"), 120_000).hex()
    return f"{salt}${digest}"


def password_ok(password, stored):
    try:
        salt, digest = str(stored).split("$", 1)
    except ValueError:
        return False
    test = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("ascii"), 120_000).hex()
    return hmac.compare_digest(test, digest)


def read_accounts():
    if not os.path.exists(ACCOUNTS):
        return None
    with open(ACCOUNTS, encoding="utf-8") as handle:
        return json.load(handle)


def write_accounts(payload):
    os.makedirs(os.path.dirname(ACCOUNTS), exist_ok=True)
    tmp = ACCOUNTS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
    os.replace(tmp, ACCOUNTS)


def public_person(row, role):
    return {"id": row["id"], "name": row["name"], "login": row.get("login") or "", "role": role}


def same_name(left, right):
    return str(left or "").strip().lower().replace("ё", "е") == str(right or "").strip().lower().replace("ё", "е")


def find_merch(book, login):
    query = str(login or "").strip().lower().replace("ё", "е")
    if not query:
        return None
    for row in book.get("merches") or []:
        if str(row.get("login") or "").lower() == query or same_name(row.get("name"), query):
            return row
    return None


def from_this_computer(handler):
    """Сброс паролей только с самого компьютера. Запрос через прокси (Caddy, nginx) локальным не считается."""
    if not env_flag("MERCH_ALLOW_RESET", True):
        return False
    for header in ("X-Forwarded-For", "X-Real-IP", "Forwarded", "X-Forwarded-Host", "CF-Connecting-IP", "CF-Ray", "CDN-Loop"):
        if handler.headers.get(header):
            return False
    if env_flag("MERCH_TRUST_PROXY"):
        return False
    host = str(handler.client_address[0])
    return host in ("127.0.0.1", "::1") or host == "::ffff:127.0.0.1"


def reset_defaults():
    out = {}
    for part in str(os.environ.get("MERCH_RESET_PASSWORDS") or "").split(","):
        if "=" not in part:
            continue
        login, secret = part.split("=", 1)
        if login.strip() and secret.strip():
            out[login.strip()] = secret.strip()
    return out


def random_password():
    return "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(8))


def reset_passwords():
    """Новые пароли только по кнопке с этого компьютера. Старый хэш забытый пароль не откроет."""
    book = read_accounts()
    if not book:
        return None
    # Пароли после сброса задаются в server/.env (MERCH_RESET_PASSWORDS=svetlana=...,логин=...), не в коде:
    # код лежит в открытом репозитории. Кого нет в списке — получает случайный пароль, его покажет экран сброса.
    fresh = reset_defaults()
    fresh["svetlana"] = fresh.get("svetlana") or random_password()
    book["svetlana"]["password"] = hash_password(fresh["svetlana"])
    issued = []
    for row in book.get("merches") or []:
        secret = fresh.get(row.get("login")) or random_password()
        row["password"] = hash_password(secret)
        issued.append({"name": row["name"], "login": row["login"], "password": secret})
    write_accounts(book)
    return {"svetlana": fresh["svetlana"], "merches": issued}


def stop_rank(stop):
    if not isinstance(stop, dict):
        return 0
    if stop.get("status") == "done" or stop.get("visit"):
        return 3
    if stop.get("arrivedAt"):
        return 2
    if stop.get("status") == "skipped":
        return 1
    return 0


def merge_field(old, new):
    """Общее слияние плюс новые точки Светланы: их список только растёт, старый телефон его не сотрёт."""
    merged = merge_field_core(old, new)
    old_stores = old.get("stores") if isinstance(old, dict) else None
    new_stores = new.get("stores") if isinstance(new, dict) else None
    stores = merge_stores(old_stores, new_stores)
    if stores or "stores" in merged:
        merged["stores"] = stores
    return merged


def clean_store(row):
    if not isinstance(row, dict):
        return None
    store_id = str(row.get("id") or "").strip()[:60]
    chain = str(row.get("chain") or "").strip()[:40]
    address = str(row.get("address") or "").strip()[:80]
    try:
        lat = float(row.get("lat"))
        lon = float(row.get("lon"))
    except (TypeError, ValueError):
        return None
    if not store_id or not chain or not address or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    out = {"id": store_id, "chain": chain, "address": address, "place": str(row.get("place") or "").strip()[:60],
           "maps": str(row.get("maps") or "").strip()[:160], "lat": lat, "lon": lon}
    for key in ("hint", "addedAt", "addedBy"):
        if row.get(key):
            out[key] = str(row.get(key))[:160]
    return out


def merge_stores(old, new):
    """Точки, добавленные Светланой: объединение по id, первая запись не перезаписывается."""
    out = {}
    for row in list(old if isinstance(old, list) else []) + list(new if isinstance(new, list) else []):
        clean = clean_store(row)
        if clean and clean["id"] not in out:
            out[clean["id"]] = clean
    return list(out.values())[:500]


def merge_field_core(old, new):
    """Старый телефон не должен стереть «я на точке» и привязку дня к человеку."""
    old = old if isinstance(old, dict) else {}
    new = new if isinstance(new, dict) else {}
    old_wipe = str(old.get("wipedAt") or "")
    new_wipe = str(new.get("wipedAt") or "")
    if old_wipe and old_wipe > new_wipe:
        merged = dict(new)
        for key in ("days", "chats", "signals", "presence", "overrides", "deliveries", "deliveryQty"):
            merged[key] = old.get(key) if isinstance(old.get(key), dict) else {}
        merged["stays"] = old.get("stays") if isinstance(old.get("stays"), list) else []
        merged["wipedAt"] = old_wipe
        owners, stamp = choose_owners(old, new)
        merged["owners"] = owners
        merged["ownersUpdatedAt"] = stamp
        if not merged.get("people"):
            merged["people"] = old.get("people") or []
        if not merged.get("beers"):
            merged["beers"] = old.get("beers") or []
        return merged
    if new_wipe and new_wipe > old_wipe:
        merged = dict(new)
        owners, stamp = choose_owners(old, new)
        merged["owners"] = owners
        merged["ownersUpdatedAt"] = stamp
        if not merged.get("people"):
            merged["people"] = old.get("people") or []
        if not merged.get("beers"):
            merged["beers"] = old.get("beers") or []
        return merged
    merged = dict(new)
    old_days = old.get("days") if isinstance(old.get("days"), dict) else {}
    new_days = dict(merged.get("days") if isinstance(merged.get("days"), dict) else {})
    for date, prev in old_days.items():
        if not isinstance(prev, dict):
            continue
        nxt = new_days.get(date)
        if not isinstance(nxt, dict):
            new_days[date] = prev
            continue
        day = dict(prev)
        for key, value in nxt.items():
            if key == "stops" or value in (None, "", [], {}):
                continue
            if key == "status" and prev.get("status") == "done":
                continue
            day[key] = value
        if prev.get("personId") and not day.get("personId"):
            day["personId"] = prev["personId"]
        old_stops = {item.get("storeId"): item for item in prev.get("stops") or [] if isinstance(item, dict)}
        stops = []
        seen_ids = set()
        # Раньше здесь перебирались старые точки (day = копия prev), и новые точки, визиты и
        # маршруты от телефонов на уже существующий день молча терялись. Берём то, что прислали.
        for item in nxt.get("stops") or []:
            if not isinstance(item, dict):
                continue
            prev_stop = old_stops.get(item.get("storeId"))
            if not prev_stop:
                stops.append(item)
                seen_ids.add(item.get("storeId"))
                continue
            if stop_rank(prev_stop) > stop_rank(item):
                stop = dict(prev_stop)
            else:
                stop = dict(item)
                if prev_stop.get("personId") and not stop.get("personId"):
                    stop["personId"] = prev_stop["personId"]
                if prev_stop.get("arrivedAt") and not stop.get("arrivedAt"):
                    stop["arrivedAt"] = prev_stop["arrivedAt"]
                if prev_stop.get("visit") and not stop.get("visit"):
                    stop["visit"] = prev_stop["visit"]
            stops.append(stop)
            seen_ids.add(stop.get("storeId"))
        for store_id, prev_stop in old_stops.items():
            if store_id in seen_ids:
                continue
            if stop_rank(prev_stop) == 0:
                continue
            stops.append(prev_stop)
        day["stops"] = stops
        new_days[date] = day
    merged["days"] = new_days
    old_presence = old.get("presence") if isinstance(old.get("presence"), dict) else {}
    new_presence = dict(merged.get("presence") if isinstance(merged.get("presence"), dict) else {})
    for person_id, row in old_presence.items():
        current = new_presence.get(person_id)
        if not isinstance(row, dict):
            continue
        if not isinstance(current, dict) or str(row.get("at") or "") > str(current.get("at") or ""):
            new_presence[person_id] = row
    merged["presence"] = new_presence
    old_stays = old.get("stays") if isinstance(old.get("stays"), list) else []
    new_stays = list(merged.get("stays") if isinstance(merged.get("stays"), list) else [])
    by_id = {}
    for row in new_stays + old_stays:
        if isinstance(row, dict) and row.get("id"):
            prev = by_id.get(row["id"])
            if not prev or (row.get("to") and not prev.get("to")) or (bool(row.get("to")) == bool(prev.get("to")) and int(row.get("minutes") or 0) >= int(prev.get("minutes") or 0)):
                by_id[row["id"]] = row
    merged["stays"] = list(by_id.values())[-500:]
    if "beers" not in merged and isinstance(old.get("beers"), list):
        merged["beers"] = old["beers"]
    elif isinstance(old.get("beers"), list) and old.get("beers") and not merged.get("beers"):
        merged["beers"] = old["beers"]
    old_people = old.get("people") if isinstance(old.get("people"), list) else []
    if old_people and not merged.get("people"):
        merged["people"] = old_people
    old_signals = old.get("signals") if isinstance(old.get("signals"), dict) else {}
    new_signals = dict(merged.get("signals") if isinstance(merged.get("signals"), dict) else {})
    for store_id, prev in old_signals.items():
        if not isinstance(prev, dict):
            continue
        nxt = new_signals.get(store_id)
        if not isinstance(nxt, dict) or str(prev.get("lastVisitDate") or "") > str(nxt.get("lastVisitDate") or ""):
            new_signals[store_id] = prev
            continue
        row = dict(prev)
        for key, value in nxt.items():
            if value not in (None, "", [], {}):
                row[key] = value
        new_signals[store_id] = row
    merged["signals"] = new_signals
    old_deliveries = old.get("deliveries") if isinstance(old.get("deliveries"), dict) else {}
    new_deliveries = dict(merged.get("deliveries") if isinstance(merged.get("deliveries"), dict) else {})
    for date, ids in old_deliveries.items():
        if date not in new_deliveries:
            new_deliveries[date] = ids
    merged["deliveries"] = new_deliveries
    old_qty = old.get("deliveryQty") if isinstance(old.get("deliveryQty"), dict) else {}
    new_qty = dict(merged.get("deliveryQty") if isinstance(merged.get("deliveryQty"), dict) else {})
    for date, book in old_qty.items():
        if date not in new_qty and isinstance(book, dict):
            new_qty[date] = book
    merged["deliveryQty"] = new_qty
    merged["overrides"] = merge_overrides(old.get("overrides"), merged.get("overrides"))
    apply_day_resets(old, merged)
    owners, stamp = choose_owners(old, new if isinstance(new, dict) else {})
    merged["owners"] = owners
    merged["ownersUpdatedAt"] = stamp
    return merged


def apply_day_resets(old, merged):
    """Сброс одного дня: без отметки сервер вернул бы старый день из своей копии."""
    old_resets = old.get("dayResets") if isinstance(old.get("dayResets"), dict) else {}
    new_resets = merged.get("dayResets") if isinstance(merged.get("dayResets"), dict) else {}
    resets = dict(old_resets)
    for date, at in new_resets.items():
        if not at or str(at) <= str(resets.get(date) or ""):
            continue
        resets[date] = str(at)
        day = (merged.get("days") or {}).get(date)
        if isinstance(day, dict) and str(day.get("startedAt") or "") > str(at):
            continue
        for key in ("days", "overrides", "deliveries", "deliveryQty"):
            book = merged.get(key)
            if isinstance(book, dict) and date in book:
                book = dict(book)
                book.pop(date, None)
                merged[key] = book
    merged["dayResets"] = resets


def merge_overrides(old, new):
    """Ручной маршрут на дату: побеждает более свежая правка (поле at). Без отметки — как раньше, присланное."""
    old = old if isinstance(old, dict) else {}
    new = new if isinstance(new, dict) else {}
    out = dict(new)
    for date, prev in old.items():
        nxt = out.get(date)
        if not isinstance(prev, dict):
            continue
        if not isinstance(nxt, dict):
            continue
        if str(prev.get("at") or "") > str(nxt.get("at") or ""):
            out[date] = prev
    return out


def restrict_for_merch(old, merged, person_id):
    """Мерч меняет только своё: свои точки, свою отметку «я на точке», свой чат и визиты.
    Люди, закрепления, поставки, сорта и настройки остаются как были на сервере."""
    old = old if isinstance(old, dict) else {}
    out = dict(merged)
    for key in LEAD_ONLY_FIELDS:
        if key in old:
            out[key] = old[key]
        else:
            out.pop(key, None)
    old_chats = old.get("chats") if isinstance(old.get("chats"), dict) else {}
    new_chats = merged.get("chats") if isinstance(merged.get("chats"), dict) else {}
    chats = dict(old_chats)
    if person_id in new_chats:
        chats[person_id] = new_chats[person_id]
    out["chats"] = chats
    old_presence = old.get("presence") if isinstance(old.get("presence"), dict) else {}
    new_presence = merged.get("presence") if isinstance(merged.get("presence"), dict) else {}
    presence = dict(old_presence)
    if person_id in new_presence:
        presence[person_id] = new_presence[person_id]
    out["presence"] = presence
    old_stays = [row for row in (old.get("stays") or []) if isinstance(row, dict)]
    mine = [row for row in (merged.get("stays") or []) if isinstance(row, dict) and row.get("personId") == person_id]
    by_id = {row.get("id"): row for row in old_stays if row.get("id")}
    for row in mine:
        if row.get("id"):
            by_id[row["id"]] = row
    out["stays"] = list(by_id.values())[-500:]
    old_days = old.get("days") if isinstance(old.get("days"), dict) else {}
    days = dict(merged.get("days") if isinstance(merged.get("days"), dict) else {})
    for date, day in list(days.items()):
        if not isinstance(day, dict):
            continue
        prev = old_days.get(date) if isinstance(old_days.get(date), dict) else {}
        prev_stops = [stop for stop in prev.get("stops") or [] if isinstance(stop, dict)]
        prev_by_id = {stop.get("storeId"): stop for stop in prev_stops}
        stops = []
        seen = set()
        for stop in day.get("stops") or []:
            if not isinstance(stop, dict):
                continue
            owner = stop.get("personId")
            if owner and owner != person_id:
                kept = prev_by_id.get(stop.get("storeId"))
                if kept:
                    stops.append(kept)
                    seen.add(kept.get("storeId"))
                continue
            stops.append(stop)
            seen.add(stop.get("storeId"))
        for stop in prev_stops:
            owner = stop.get("personId")
            if owner and owner != person_id and stop.get("storeId") not in seen:
                stops.append(stop)
        fresh = dict(day)
        fresh["stops"] = stops
        days[date] = fresh
    for date, prev in old_days.items():
        if date not in days:
            days[date] = prev
    out["days"] = days
    old_over = old.get("overrides") if isinstance(old.get("overrides"), dict) else {}
    overrides = dict(merged.get("overrides") if isinstance(merged.get("overrides"), dict) else {})
    for date, item in list(overrides.items()):
        if not isinstance(item, dict):
            continue
        prev = old_over.get(date) if isinstance(old_over.get(date), dict) else {}
        routes = dict(prev.get("routes") if isinstance(prev.get("routes"), dict) else {})
        new_routes = item.get("routes") if isinstance(item.get("routes"), dict) else {}
        if person_id in new_routes:
            routes[person_id] = new_routes[person_id]
        fresh = dict(item)
        fresh["routes"] = routes
        overrides[date] = fresh
    for date, prev in old_over.items():
        if date not in overrides:
            overrides[date] = prev
    out["overrides"] = overrides
    return out


def choose_owners(old, new, publish=False):
    """Пустая или более старая копия не затирает закрепления. Смена — только кнопкой Светланы."""
    old_owners = old.get("owners") if isinstance(old.get("owners"), dict) else {}
    new_owners = new.get("owners") if isinstance(new.get("owners"), dict) else {}
    old_clean = {str(key): str(value) for key, value in old_owners.items() if key and value}
    new_clean = {str(key): str(value) for key, value in new_owners.items() if key and value}
    old_at = str(old.get("ownersUpdatedAt") or "")
    new_at = str(new.get("ownersUpdatedAt") or "")
    if publish and new_at and new_at >= old_at:
        return new_clean, new_at
    if new_at and new_at > old_at and new_clean and len(new_clean) >= len(old_clean):
        merged = dict(old_clean)
        merged.update(new_clean)
        return merged, new_at
    return old_clean, old_at


def rewrite_routes(shared, date):
    """Новые закрепления встают в сегодняшний маршрут. Пройденные точки и визиты остаются."""
    if not isinstance(shared, dict) or not date:
        return
    owners = shared.get("owners") if isinstance(shared.get("owners"), dict) else {}
    days = dict(shared.get("days") if isinstance(shared.get("days"), dict) else {})
    day = days.get(date)
    if isinstance(day, dict) and day.get("status") != "done":
        kept = []
        seen = set()
        for stop in day.get("stops") or []:
            if not isinstance(stop, dict):
                continue
            store_id = stop.get("storeId")
            historic = stop.get("status") in ("done", "skipped") or stop.get("visit") or stop.get("arrivedAt")
            owner = owners.get(store_id)
            if historic or (owner and stop.get("status") == "pending"):
                row = dict(stop)
                if owner:
                    row["personId"] = owner
                kept.append(row)
                seen.add(store_id)
        for store_id, person_id in owners.items():
            if store_id in seen:
                continue
            kept.append({
                "storeId": store_id,
                "personId": person_id,
                "reasons": ["control"],
                "primary": "control",
                "score": 0,
                "daysSince": None,
                "deliveryOn": None,
                "status": "pending",
                "arrivedAt": None,
                "finishedAt": None,
                "visit": None,
            })
        fresh = dict(day)
        fresh["stops"] = kept
        days[date] = fresh
        shared["days"] = days
    overrides = dict(shared.get("overrides") if isinstance(shared.get("overrides"), dict) else {})
    current = dict(overrides.get(date) if isinstance(overrides.get(date), dict) else {})
    routes = {}
    for store_id, person_id in owners.items():
        routes.setdefault(person_id, []).append(store_id)
    for person in shared.get("people") or []:
        if not isinstance(person, dict) or person.get("role") == "lead":
            continue
        person_id = str(person.get("id") or "")
        if person_id:
            routes.setdefault(person_id, [])
    current["manual"] = True
    current["at"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    current["routes"] = routes
    current["drop"] = [store_id for store_id in (current.get("drop") or []) if store_id not in owners]
    overrides[date] = current
    shared["overrides"] = overrides


def write_state(payload):
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    tmp = DATA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
    os.replace(tmp, DATA)
    announce(payload.get("rev"))


def announce(rev):
    """Сообщить открытым /api/events, что база сохранена с новым номером."""
    try:
        rev = int(rev or 0)
    except (TypeError, ValueError):
        return
    with EVENTS:
        if rev != EVENT_STATE["rev"]:
            EVENT_STATE["rev"] = rev
            EVENTS.notify_all()


def public_state_for(payload, session):
    """Мерчу не отдаём чужие переписки с I.R.I.S."""
    if not session or session.get("role") == "lead":
        return payload
    shared = payload.get("shared") if isinstance(payload.get("shared"), dict) else {}
    chats = shared.get("chats") if isinstance(shared.get("chats"), dict) else {}
    mine = {key: value for key, value in chats.items() if key == session.get("id")}
    out = dict(payload)
    out["shared"] = {**shared, "chats": mine}
    return out


class Handler(BaseHTTPRequestHandler):
    server_version = "merch"
    sys_version = ""

    def log_message(self, fmt, *args):
        line = fmt % args
        if "token=" in line:
            # Токен входа из адреса /api/events в лог не пишем.
            line = re.sub(r"token=[^&\s\"]+", "token=***", line)
        print(line, flush=True)

    # ---------- общие заголовки ----------

    def is_https(self):
        if env_flag("MERCH_TRUST_PROXY") and str(self.headers.get("X-Forwarded-Proto") or "").lower() == "https":
            return True
        return False

    def cors_origin(self):
        origin = str(self.headers.get("Origin") or "").rstrip("/")
        if origin and origin in allowed_origins():
            return origin
        return ""

    def common_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        if self.is_https() and env_flag("MERCH_HSTS"):
            self.send_header("Strict-Transport-Security", "max-age=31536000")
        origin = self.cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS")

    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.common_headers()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204 if self.cors_origin() else 403)
        self.common_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def serve_file(self):
        raw = self.path.split("?", 1)[0]
        rel = raw.lstrip("/") or "index.html"
        if rel.endswith("/"):
            rel += "index.html"
        parts = rel.replace("\\", "/").split("/")
        # Ни server/, ни скрытые файлы (.git, .env) наружу не отдаём.
        if any(part in ("", ".", "..") or part.startswith(".") for part in parts) or parts[0] in ("server", "Dockerfile", "docker-compose.yml", "Caddyfile"):
            self.send_json(404, {"error": "нет такого адреса"})
            return
        full = os.path.normpath(os.path.join(WEB, *parts))
        web = os.path.normpath(WEB)
        if full != web and not full.startswith(web + os.sep):
            self.send_json(404, {"error": "нет такого адреса"})
            return
        if not os.path.isfile(full):
            self.send_json(404, {"error": "нет такого адреса"})
            return
        with open(full, "rb") as handle:
            body = handle.read()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(os.path.splitext(full)[1].lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.common_headers()
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > MAX_BODY:
            raise ValueError("too-big")
        raw = self.rfile.read(length).decode("utf-8")
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}

    # ---------- вход ----------

    def bearer(self):
        raw = str(self.headers.get("Authorization") or "")
        if raw.lower().startswith("bearer "):
            return raw[7:].strip()
        return ""

    def require_session(self):
        session = session_for(self.bearer())
        if not session:
            self.send_json(401, {"error": "Нужно войти заново", "needsLogin": True})
            return None
        return session

    def route(self, method):
        path = self.path.split("?", 1)[0]
        try:
            if method == "GET":
                if path == "/api/health":
                    self.send_json(200, {
                        "ok": True,
                        "model": bool(os.environ.get("OPENROUTER_API_KEY")),
                        "needsSetup": not os.path.exists(ACCOUNTS),
                    })
                    return
                if path == "/api/roster":
                    book = read_accounts()
                    if not book:
                        self.send_json(200, {"needsSetup": True, "merches": []})
                        return
                    self.send_json(200, {
                        "merches": [{"name": row["name"], "login": row["login"]} for row in book.get("merches") or []],
                    })
                    return
                if path == "/api/session":
                    session = self.require_session()
                    if session:
                        self.send_json(200, {"ok": True, "person": {"id": session["id"], "name": session["name"], "role": session["role"]}})
                    return
                if path == "/api/events":
                    self.handle_events()
                    return
                if path == "/api/state":
                    session = self.require_session()
                    if not session:
                        return
                    with LOCK:
                        state = read_state()
                    self.send_json(200, public_state_for(state, session))
                    return
                if path.startswith("/api/"):
                    self.send_json(404, {"error": "нет такого адреса"})
                    return
                self.serve_file()
                return
            if method == "PUT":
                if path != "/api/state":
                    self.send_json(404, {"error": "нет такого адреса"})
                    return
                session = self.require_session()
                if session:
                    self.handle_put_state(session)
                return
            if method == "POST":
                if path == "/api/setup":
                    self.handle_setup()
                    return
                if path == "/api/login":
                    self.handle_login()
                    return
                if path == "/api/logout":
                    token = self.bearer()
                    if token:
                        drop_session(token)
                    self.send_json(200, {"ok": True})
                    return
                if path == "/api/reset-access":
                    self.handle_reset()
                    return
                if path == "/api/chat":
                    session = self.require_session()
                    if session:
                        self.handle_chat(session)
                    return
                if path == "/api/geocode":
                    session = self.require_session()
                    if session:
                        self.handle_geocode(session)
                    return
                self.send_json(404, {"error": "нет такого адреса"})
                return
        except ValueError as error:
            if str(error) == "too-big":
                self.send_json(413, {"error": "Слишком большой запрос"})
            else:
                self.send_json(400, {"error": "Запрос не прочитался"})
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return

    def do_GET(self):
        self.route("GET")

    def do_PUT(self):
        self.route("PUT")

    def do_POST(self):
        self.route("POST")

    def handle_reset(self):
        if not from_this_computer(self):
            self.send_json(403, {"error": "Пароли сбрасываются только на компьютере, где запущен сервер: откройте 127.0.0.1:8787"})
            return
        with LOCK:
            issued = reset_passwords()
        if not issued:
            self.send_json(409, {"error": "Сначала задайте вход", "needsSetup": True})
            return
        drop_all_sessions()
        self.send_json(200, {"ok": True, **issued})

    def handle_events(self):
        """Server-Sent Events: на каждую запись базы шлём новый номер, телефон сам забирает базу.
        EventSource не умеет заголовки, поэтому токен можно передать в адресе (?token=), в лог он не попадает."""
        query = urllib.parse.parse_qs(self.path.split("?", 1)[1] if "?" in self.path else "")
        token = self.bearer() or str((query.get("token") or [""])[0])
        session = session_for(token)
        if not session:
            self.send_json(401, {"error": "Нужно войти заново", "needsLogin": True})
            return
        with LOCK:
            rev = int(read_state().get("rev") or 0)
            with EVENTS:
                # Первый слушатель после запуска сервера: номер берём из файла базы.
                if EVENT_STATE["rev"] == 0:
                    EVENT_STATE["rev"] = rev
                rev = EVENT_STATE["rev"]
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.common_headers()
        self.end_headers()

        def send(text):
            self.wfile.write(text.encode("utf-8"))
            self.wfile.flush()

        send("retry: 3000\n" + "event: rev\ndata: " + json.dumps({"rev": rev}) + "\n\n")
        seen = rev
        started = time.time()
        while time.time() - started < EVENT_MAX_SECONDS:
            with EVENTS:
                EVENTS.wait_for(lambda: EVENT_STATE["rev"] != seen, timeout=EVENT_HEARTBEAT)
                now = EVENT_STATE["rev"]
            if now != seen:
                seen = now
                send("event: rev\ndata: " + json.dumps({"rev": now}) + "\n\n")
                continue
            if not session_for(token):
                send("event: logout\ndata: {}\n\n")
                return
            send(": ping\n\n")

    def handle_put_state(self, session):
        incoming = self.read_body()
        lead = session.get("role") == "lead"
        with LOCK:
            current = read_state()
            if int(incoming.get("rev") or 0) != int(current.get("rev") or 0):
                self.send_json(409, public_state_for(current, session))
                return
            old_shared = current.get("shared") if isinstance(current.get("shared"), dict) else {}
            new_shared = incoming.get("shared") if isinstance(incoming.get("shared"), dict) else {}
            shared = merge_field(old_shared, new_shared)
            if not lead:
                shared = restrict_for_merch(old_shared, shared, session.get("id"))
            if incoming.get("publishOwners") and lead:
                owners, stamp = choose_owners(old_shared, new_shared, publish=True)
                shared["owners"] = owners
                shared["ownersUpdatedAt"] = stamp
                rewrite_routes(shared, str(incoming.get("publishDate") or "")[:10])
            saved = {
                "rev": int(current.get("rev") or 0) + 1,
                "updatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
                "shared": shared,
            }
            write_state(saved)
        self.send_json(200, public_state_for(saved, session))

    def handle_setup(self):
        with LOCK:
            if read_accounts():
                self.send_json(409, {"error": "Вход уже задан"})
                return
            body = self.read_body()
            password = str(body.get("svetlanaPassword") or "")
            rows = body.get("merches") if isinstance(body.get("merches"), list) else []
            clean = []
            seen = set()
            for row in rows:
                if not isinstance(row, dict):
                    continue
                login = str(row.get("login") or "").strip().lower()
                name = str(row.get("name") or "").strip()
                secret = str(row.get("password") or "")
                if not login and not name and not secret:
                    continue
                if len(login) < 2 or len(name) < 2 or len(secret) < 4 or login in seen:
                    self.send_json(400, {"error": "У каждого мерча логин, имя и пароль от 4 знаков. Логины разные."})
                    return
                seen.add(login)
                clean.append({
                    "id": "m-" + login,
                    "login": login,
                    "name": name[:40],
                    "password": hash_password(secret),
                })
            if len(password) < 4 or not (2 <= len(clean) <= 3):
                self.send_json(400, {"error": "Нужен пароль Светланы и два или три мерчендайзера."})
                return
            write_accounts({
                "svetlana": {"id": "svetlana", "name": "Светлана", "password": hash_password(password)},
                "merches": clean,
            })
        self.send_json(200, {"ok": True})

    def handle_login(self):
        body = self.read_body()
        kind = body.get("kind")
        password = str(body.get("password") or "")
        with LOCK:
            book = read_accounts()
        if not book:
            self.send_json(409, {"error": "Сначала задайте пароли", "needsSetup": True})
            return
        password = password.strip()
        if kind == "svetlana":
            if password_ok(password, book["svetlana"]["password"]):
                person = public_person(book["svetlana"], "lead")
                roster = [person] + [public_person(row, "merch") for row in book["merches"]]
                self.send_json(200, {"ok": True, "person": person, "roster": roster, "token": issue_session(person)})
                return
            self.send_json(403, {"error": "Неверный пароль Светланы"})
            return
        if kind == "merch":
            found = find_merch(book, body.get("login"))
            names = ", ".join(f"{row['name']} — логин {row['login']}" for row in book.get("merches") or [])
            if not found:
                self.send_json(403, {"error": f"Такого человека нет. {names}"})
                return
            if password_ok(password, found["password"]):
                person = public_person(found, "merch")
                self.send_json(200, {"ok": True, "person": person, "token": issue_session(person)})
                return
            self.send_json(403, {"error": f"Неверный пароль. Логин {found['name']}: {found['login']}"})
            return
        self.send_json(400, {"error": "Выберите, кто входит"})

    def handle_geocode(self, session):
        """Адрес новой точки → координаты (OpenStreetMap Nominatim). Только для руководителя."""
        if session.get("role") != "lead":
            self.send_json(403, {"error": "Точки добавляет только руководитель"})
            return
        body = self.read_body()
        query = str(body.get("query") or "").strip()[:200]
        if len(query) < 3:
            self.send_json(400, {"error": "Нужен адрес"})
            return
        base = os.environ.get("MERCH_GEOCODE_URL") or "https://nominatim.openstreetmap.org/search"
        url = base + "?" + urllib.parse.urlencode({
            "q": query, "format": "jsonv2", "limit": "5", "countrycodes": "by", "accept-language": "ru",
        })
        req = urllib.request.Request(url, headers={"User-Agent": "merch-biver/1.0 (store geocoding)"})
        try:
            with urllib.request.urlopen(req, timeout=12) as res:
                rows = json.loads(res.read().decode("utf-8"))
        except (urllib.error.URLError, OSError, ValueError) as error:
            self.send_json(502, {"error": "Карта не ответила", "detail": str(error)[:200]})
            return
        results = []
        for row in rows if isinstance(rows, list) else []:
            try:
                results.append({"lat": float(row.get("lat")), "lon": float(row.get("lon")), "name": str(row.get("display_name") or "")[:200]})
            except (TypeError, ValueError, AttributeError):
                continue
        self.send_json(200, {"results": results})

    def handle_chat(self, session):
        key = os.environ.get("OPENROUTER_API_KEY", "")
        if not key:
            self.send_json(503, {"error": {"message": "На сервере нет ключа OpenRouter. Впишите OPENROUTER_API_KEY в server/.env и перезапустите сервер."}})
            return
        payload = self.read_body()
        clean = clean_chat_payload(payload, session)
        if not clean["messages"]:
            self.send_json(400, {"error": {"message": "Пустой запрос к I.R.I.S."}})
            return
        status, data = openrouter_chat(clean, key)
        self.send_json(status, data)


def clean_chat_payload(payload, session):
    """Сервер сам решает модель и отбрасывает лишнее. Мерчу не отдаём инструменты руководителя."""
    messages = []
    for row in (payload.get("messages") or [])[-60:]:
        if not isinstance(row, dict) or row.get("role") not in ("system", "user", "assistant", "tool"):
            continue
        item = {"role": row["role"], "content": str(row.get("content") or "")[:24000]}
        if row["role"] == "assistant" and isinstance(row.get("tool_calls"), list):
            item["tool_calls"] = row["tool_calls"][:12]
        if row["role"] == "tool":
            item["tool_call_id"] = str(row.get("tool_call_id") or "")
        messages.append(item)
    tools = []
    lead = session.get("role") == "lead"
    for tool in (payload.get("tools") or [])[:80]:
        if not isinstance(tool, dict):
            continue
        name = str((tool.get("function") or {}).get("name") or "")
        if not name or (not lead and name in LEAD_ONLY_TOOLS):
            continue
        tools.append(tool)
    try:
        temperature = float(payload.get("temperature", 0.3))
    except (TypeError, ValueError):
        temperature = 0.3
    out = {"messages": messages, "temperature": max(0.0, min(1.0, temperature))}
    if tools:
        out["tools"] = tools
    return out


TRANSIENT = (408, 425, 429, 500, 502, 503, 504, 520, 522, 524, 529)


def openrouter_chat(payload, key):
    """Несколько попыток с паузой на временных сбоях, потом запасная модель. Ответ — всегда понятный текст ошибки."""
    timeout = max(10, env_int("MERCH_CHAT_TIMEOUT", 45))
    deadline = time.time() + max(timeout, env_int("MERCH_CHAT_DEADLINE", 110))
    last = "OpenRouter не ответил"
    busy = False
    for model in chat_models():
        for attempt in range(3):
            if time.time() > deadline:
                break
            body = dict(payload)
            body["model"] = model
            request = urllib.request.Request(
                os.environ.get("MERCH_OPENROUTER_URL") or "https://openrouter.ai/api/v1/chat/completions",
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "https://github.com/NexusMinsk/merch",
                    "X-Title": "merch",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    data = json.loads(response.read().decode("utf-8"))
                if isinstance(data, dict) and data.get("choices"):
                    data["model"] = model
                    return 200, data
                err = (data or {}).get("error") if isinstance(data, dict) else None
                last = (err or {}).get("message") if isinstance(err, dict) else "Модель вернула пустой ответ"
                busy = True
            except urllib.error.HTTPError as error:
                raw = error.read().decode("utf-8", "ignore")
                if error.code in (401, 403):
                    return 502, {"error": {"message": "OpenRouter не принял ключ сервера. Проверьте OPENROUTER_API_KEY в server/.env."}}
                if error.code == 402:
                    return 502, {"error": {"message": "На счёте OpenRouter закончились средства."}}
                last = raw[:300] or f"OpenRouter: ошибка {error.code}"
                if error.code in TRANSIENT or "rate-limited" in raw:
                    busy = True
                    time.sleep(min(4, 0.8 * (attempt + 1) ** 2))
                    continue
                break  # 400/404: эта модель не подходит, пробуем следующую
            except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
                last = str(error)[:300] or last
                busy = True
                time.sleep(min(4, 0.8 * (attempt + 1) ** 2))
                continue
            time.sleep(0.6)
    if busy:
        return 503, {"error": {"message": "I.R.I.S. сейчас перегружена или нет связи с OpenRouter. Повторите через минуту.", "detail": last[:300]}}
    return 502, {"error": {"message": "I.R.I.S. не смогла ответить.", "detail": last[:300]}}


if __name__ == "__main__":
    import sys

    load_env()
    if "--reset-passwords" in sys.argv:
        # Для сервера без браузера рядом: docker compose exec merch python server/merch_server.py --reset-passwords
        with LOCK:
            issued = reset_passwords()
        if not issued:
            print("Вход ещё не задан: откройте сайт и заполните первую настройку.")
            sys.exit(1)
        drop_all_sessions()
        print("Пароли сброшены (MERCH_RESET_PASSWORDS из server/.env или случайные). Все входы на телефонах закрыты.")
        print("Светлана: " + issued["svetlana"] + "; " + "; ".join(row["login"] + ": " + row["password"] for row in issued["merches"]))
        sys.exit(0)
    host = os.environ.get("MERCH_HOST") or "0.0.0.0"
    port = env_int("MERCH_PORT", 8787)
    print(f"merch server http://127.0.0.1:{port}", flush=True)
    print("На телефонах в той же Wi-Fi откройте http://<адрес этого компьютера>:" + str(port), flush=True)
    httpd = ThreadingHTTPServer((host, port), Handler)
    httpd.daemon_threads = True
    httpd.serve_forever()
