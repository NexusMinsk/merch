"""Самопроверка сервера на временной копии: вход, токены, роли, CORS, сброс паролей, слияние дней.
Настоящие данные в server/data не трогаются. Запуск: python tests/server_selftest.py"""

import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def call(base, method, path, body=None, token="", headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            raw = res.read()
            return res.status, dict(res.headers), (json.loads(raw) if raw[:1] in (b"{", b"[") else raw)
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            payload = json.loads(raw)
        except ValueError:
            payload = raw
        return error.code, dict(error.headers), payload


class FakeGeocoder(http.server.BaseHTTPRequestHandler):
    """Подмена OpenStreetMap: тест не ходит в интернет."""

    def do_GET(self):
        body = json.dumps([{"lat": "53.9001", "lon": "27.5602", "display_name": "Ленина 5, Минск"}]).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        return


def open_events(port, token):
    """Открыть /api/events сырым сокетом и вернуть функцию «ждать следующее событие rev»."""
    sock = socket.create_connection(("127.0.0.1", port), timeout=10)
    sock.sendall(f"GET /api/events?token={token} HTTP/1.1\r\nHost: x\r\nAccept: text/event-stream\r\n\r\n".encode())
    buf = b""
    state = {"headers": None}

    def next_rev(timeout=5.0):
        nonlocal buf
        deadline = time.time() + timeout
        while time.time() < deadline:
            if state["headers"] is None and b"\r\n\r\n" in buf:
                head, buf = buf.split(b"\r\n\r\n", 1)
                state["headers"] = head.decode("latin-1")
            if state["headers"] is not None:
                while b"\n\n" in buf:
                    block, buf = buf.split(b"\n\n", 1)
                    text = block.decode("utf-8")
                    if "event: rev" in text:
                        data = [line[6:] for line in text.splitlines() if line.startswith("data: ")]
                        return json.loads(data[0])["rev"]
            sock.settimeout(max(0.05, deadline - time.time()))
            try:
                chunk = sock.recv(4096)
            except socket.timeout:
                break
            if not chunk:
                break
            buf += chunk
        return None

    return sock, state, next_rev


def main():
    geo = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FakeGeocoder)
    threading.Thread(target=geo.serve_forever, daemon=True).start()
    tmp = tempfile.mkdtemp(prefix="merch_test_")
    os.makedirs(os.path.join(tmp, "server"))
    for name in ("index.html", "sw.js", "manifest.webmanifest", "icon.svg"):
        shutil.copy(os.path.join(PROJECT, name), tmp)
    shutil.copytree(os.path.join(PROJECT, "js"), os.path.join(tmp, "js"))
    shutil.copy(os.path.join(PROJECT, "server", "merch_server.py"), os.path.join(tmp, "server"))
    os.makedirs(os.path.join(tmp, ".git"))
    with open(os.path.join(tmp, ".git", "config"), "w") as handle:
        handle.write("secret")
    port = free_port()
    env = dict(os.environ, MERCH_PORT=str(port), MERCH_HOST="127.0.0.1", OPENROUTER_API_KEY="", MERCH_ALLOWED_ORIGINS="https://ok.example",
               MERCH_GEOCODE_URL=f"http://127.0.0.1:{geo.server_address[1]}/search")
    proc = subprocess.Popen([sys.executable, os.path.join(tmp, "server", "merch_server.py")], cwd=tmp, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = f"http://127.0.0.1:{port}"
    failed = []

    def check(label, ok, detail=""):
        print(("ok   " if ok else "FAIL ") + label + ("" if ok else f" -> {detail}"))
        if not ok:
            failed.append(label)

    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/api/health", timeout=1)
                break
            except Exception:
                time.sleep(0.1)
        status, headers, _ = call(base, "GET", "/")
        check("GET / 200", status == 200, status)
        check("нет CORS * на статике", headers.get("Access-Control-Allow-Origin") != "*", headers)
        check(".git не отдаётся", call(base, "GET", "/.git/config")[0] == 404)
        check("server/ не отдаётся", call(base, "GET", "/server/merch_server.py")[0] == 404)
        setup = {"svetlanaPassword": "lead1", "merches": [
            {"name": "Евгений", "login": "jay7cvc2", "password": "evg1"},
            {"name": "Артём", "login": "art02", "password": "art1"}]}
        check("setup", call(base, "POST", "/api/setup", setup)[0] == 200)
        status, _, data = call(base, "POST", "/api/reset-access", {})
        check("reset-access с этого компьютера", status == 200 and data.get("ok"), data)
        status, _, _ = call(base, "POST", "/api/reset-access", {}, headers={"X-Forwarded-For": "8.8.8.8"})
        check("reset-access через прокси запрещён", status == 403, status)
        defaults = {"svetlana": data.get("svetlana"), **{row["login"]: row["password"] for row in data.get("merches", [])}}
        status, _, lead = call(base, "POST", "/api/login", {"kind": "svetlana", "password": defaults["svetlana"]})
        check("вход Светланы", status == 200 and lead.get("token"), lead)
        status, _, evg = call(base, "POST", "/api/login", {"kind": "merch", "login": "jay7cvc2", "password": defaults["jay7cvc2"]})
        check("вход мерча", status == 200 and evg.get("token"), evg)
        status, _, art = call(base, "POST", "/api/login", {"kind": "merch", "login": "art02", "password": defaults["art02"]})
        check("неверный пароль -> 403", call(base, "POST", "/api/login", {"kind": "merch", "login": "art02", "password": "x"})[0] == 403)
        lt, et, at = lead["token"], evg["token"], art["token"]
        check("/api/state без токена -> 401", call(base, "GET", "/api/state")[0] == 401)
        check("/api/state с чужим токеном -> 401", call(base, "GET", "/api/state", token="nope")[0] == 401)
        status, _, st = call(base, "GET", "/api/state", token=lt)
        check("/api/state с токеном -> 200", status == 200, status)
        check("/api/chat без токена -> 401", call(base, "POST", "/api/chat", {"messages": [{"role": "user", "content": "hi"}]})[0] == 401)
        status, _, chat = call(base, "POST", "/api/chat", {"messages": [{"role": "user", "content": "hi"}]}, token=et)
        check("/api/chat без ключа -> понятная ошибка", status == 503 and "ключ" in json.dumps(chat, ensure_ascii=False), chat)
        status, headers, _ = call(base, "OPTIONS", "/api/state", headers={"Origin": "https://evil.example"})
        check("CORS: чужой сайт не допущен", status == 403 and "Access-Control-Allow-Origin" not in headers, headers)
        status, headers, _ = call(base, "GET", "/api/health", headers={"Origin": "https://ok.example"})
        check("CORS: сайт из списка допущен", headers.get("Access-Control-Allow-Origin") == "https://ok.example", headers)

        today = "2026-11-30"
        shared = {
            "people": [{"id": "svetlana", "name": "Светлана", "role": "lead"}, {"id": "m-jay7cvc2", "name": "Евгений", "role": "merch"}, {"id": "m-art02", "name": "Артём", "role": "merch"}],
            "owners": {"gippo-nekrasova": "m-jay7cvc2", "santa-makayonka": "m-art02"},
            "ownersUpdatedAt": "2026-11-30T08:00:00Z",
            "deliveries": {today: ["santa-makayonka"]},
            "days": {today: {"status": "active", "personId": "m-jay7cvc2", "stops": [{"storeId": "gippo-nekrasova", "personId": "m-jay7cvc2", "status": "pending"}]}},
            "chats": {"svetlana": [{"role": "user", "content": "секрет", "at": "x"}]},
        }
        status, _, saved = call(base, "PUT", "/api/state", {"rev": st["rev"], "shared": shared}, token=lt)
        check("Светлана пишет базу", status == 200, saved)
        rev = saved["rev"]
        # Корень бага с маршрутом: новые точки на уже существующий день раньше терялись на сервере.
        shared2 = json.loads(json.dumps(saved["shared"]))
        shared2["days"][today]["stops"].append({"storeId": "santa-makayonka", "personId": "m-art02", "status": "pending"})
        status, _, saved = call(base, "PUT", "/api/state", {"rev": rev, "shared": shared2}, token=lt)
        ids = [stop["storeId"] for stop in saved["shared"]["days"][today]["stops"]]
        check("новая точка в начатом дне сохраняется", "santa-makayonka" in ids, ids)
        rev = saved["rev"]
        status, _, merch_view = call(base, "GET", "/api/state", token=et)
        check("мерч не видит чат Светланы", "svetlana" not in merch_view["shared"].get("chats", {}), merch_view["shared"].get("chats"))
        hack = json.loads(json.dumps(merch_view["shared"]))
        hack["owners"] = {"gippo-nekrasova": "m-jay7cvc2", "santa-makayonka": "m-jay7cvc2"}
        hack["ownersUpdatedAt"] = "2099-01-01T00:00:00Z"
        hack["people"] = [{"id": "m-jay7cvc2", "name": "Евгений", "role": "lead"}]
        hack["deliveries"] = {}
        hack["days"][today]["stops"] = [{"storeId": "gippo-nekrasova", "personId": "m-jay7cvc2", "status": "done", "visit": {"shelf": "ok"}}]
        status, _, after = call(base, "PUT", "/api/state", {"rev": rev, "shared": hack, "publishOwners": True, "publishDate": today}, token=et)
        sh = after.get("shared", {})
        check("мерч: PUT принят", status == 200, after)
        check("мерч не меняет закрепления", sh.get("owners", {}).get("santa-makayonka") == "m-art02", sh.get("owners"))
        check("мерч не меняет людей", any(p["id"] == "svetlana" for p in sh.get("people", [])), sh.get("people"))
        check("мерч не трогает поставки", sh.get("deliveries", {}).get(today) == ["santa-makayonka"], sh.get("deliveries"))
        stops = {stop["storeId"]: stop for stop in sh["days"][today]["stops"]}
        check("мерч сохраняет свой визит", stops.get("gippo-nekrasova", {}).get("status") == "done", stops)
        check("мерч не удаляет чужую точку", "santa-makayonka" in stops, stops)
        status, _, lead_state = call(base, "GET", "/api/state", token=lt)
        check("чат Светланы на месте", "svetlana" in lead_state["shared"].get("chats", {}))

        # Живые обновления: /api/events шлёт номер базы сразу после записи Светланы.
        check("/api/events без токена -> 401", call(base, "GET", "/api/events")[0] == 401)
        sock, ev_state, next_rev = open_events(port, et)
        first = next_rev()
        check("/api/events: первый номер базы", first == lead_state["rev"], first)
        check("/api/events: text/event-stream", "text/event-stream" in (ev_state["headers"] or ""), ev_state["headers"])
        shared3 = json.loads(json.dumps(lead_state["shared"]))
        shared3["owners"]["gippo-nekrasova"] = "m-art02"
        shared3["ownersUpdatedAt"] = "2026-11-30T09:00:00Z"
        started = time.time()
        status, _, saved = call(base, "PUT", "/api/state", {"rev": lead_state["rev"], "shared": shared3, "publishOwners": True, "publishDate": today}, token=lt)
        got = next_rev(5)
        delay = time.time() - started
        check(f"/api/events: мерч узнал о правке за {delay * 1000:.0f} мс", status == 200 and got == saved.get("rev") and delay < 2, (status, got, saved.get("rev")))
        sock.close()

        # Новые точки: только Светлана, список не теряется, геокодер только для Светланы.
        new_store = {"id": "s-test1", "chain": "Санта", "address": "Ленина 5", "place": "", "maps": "Санта, Ленина 5, Минск", "lat": 53.9001, "lon": 27.5602}
        shared4 = json.loads(json.dumps(saved["shared"]))
        shared4["stores"] = [new_store]
        status, _, saved = call(base, "PUT", "/api/state", {"rev": saved["rev"], "shared": shared4}, token=lt)
        check("Светлана добавляет точку", status == 200 and [row["id"] for row in saved["shared"].get("stores", [])] == ["s-test1"], saved.get("shared", {}).get("stores"))
        old_phone = json.loads(json.dumps(saved["shared"]))
        old_phone.pop("stores", None)
        status, _, saved = call(base, "PUT", "/api/state", {"rev": saved["rev"], "shared": old_phone}, token=lt)
        check("старый телефон без поля stores точку не стирает", [row["id"] for row in saved["shared"].get("stores", [])] == ["s-test1"], saved["shared"].get("stores"))
        status, _, merch_now = call(base, "GET", "/api/state", token=et)
        sneaky = json.loads(json.dumps(merch_now["shared"]))
        sneaky["stores"] = sneaky.get("stores", []) + [dict(new_store, id="s-merch")]
        status, _, saved = call(base, "PUT", "/api/state", {"rev": merch_now["rev"], "shared": sneaky}, token=et)
        check("мерч не добавляет точку", status == 200 and [row["id"] for row in saved["shared"].get("stores", [])] == ["s-test1"], saved.get("shared", {}).get("stores"))
        check("геокодер: мерчу нельзя", call(base, "POST", "/api/geocode", {"query": "Ленина 5, Минск"}, token=et)[0] == 403)
        status, _, found = call(base, "POST", "/api/geocode", {"query": "Ленина 5, Минск"}, token=lt)
        check("геокодер: Светлане отвечает", status == 200 and found.get("results", [{}])[0].get("lat") == 53.9001, found)
        call(base, "POST", "/api/logout", {}, token=at)
        check("после выхода токен не работает", call(base, "GET", "/api/state", token=at)[0] == 401)
        call(base, "POST", "/api/reset-access", {})
        check("сброс паролей закрывает входы", call(base, "GET", "/api/state", token=lt)[0] == 401)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(tmp, ignore_errors=True)
        geo.shutdown()
    print(f"\n{'Все проверки прошли' if not failed else 'Не прошло: ' + ', '.join(failed)}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
