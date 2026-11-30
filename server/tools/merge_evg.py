#!/usr/bin/env python3
"""Перенос локальных данных Евгения (экспорт с телефона) в server/data/state.json.

Ничего не перезаписывает у Светланы: только добавляет то, чего на сервере нет.
По умолчанию — сухой прогон (отчёт). Запись — только с --write, в НОВЫЙ файл (--out).
Подменять state.json — при остановленном сервере, с резервной копией.

  python3 merge_evg.py --state state.json --export merch-phone-2026-12-01.json \
      --person m-jay7cvc2 [--local-person p-xxxx] [--before-wipe skip|keep] \
      [--owners report|add-unowned] [--out state.merged.json --write]
"""
import argparse, copy, json, sys
from datetime import datetime, timezone

def load_local(path):
    data = json.load(open(path, encoding="utf-8"))
    if data.get("kind") == "merch-phone-export":
        ls = data.get("localStorage") or {}
        raw = ls.get("merch.v1") or ls.get("obhod.v2") or ls.get("obhod.v1")
        if not raw:
            sys.exit("В экспорте нет merch.v1 / obhod.v2 / obhod.v1")
        return json.loads(raw), data
    if "days" in data and "settings" in data:   # файл «Скачать копию» из приложения
        return data, None
    sys.exit("Не похоже на экспорт merch")

def stop_rank(stop):
    if not isinstance(stop, dict): return 0
    if stop.get("status") == "done" or stop.get("visit"): return 3
    if stop.get("arrivedAt"): return 2
    if stop.get("status") == "skipped": return 1
    return 0

def day_started(day):
    return str((day or {}).get("startedAt") or "")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--export", required=True)
    ap.add_argument("--person", default="m-jay7cvc2")
    ap.add_argument("--local-person", help="id человека в локальной базе (p-…), если отличается; по умолчанию settings.personId")
    ap.add_argument("--before-wipe", choices=["skip", "keep"], default="skip",
                    help="дни, начатые до shared.wipedAt (общий сброс базы): по умолчанию не переносить")
    ap.add_argument("--owners", choices=["report", "add-unowned"], default="report",
                    help="закрепления: только отчёт или добавить магазины, у которых на сервере нет владельца")
    ap.add_argument("--out")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()

    state = json.load(open(a.state, encoding="utf-8"))
    local, meta = load_local(a.export)
    new = copy.deepcopy(state)
    shared = new.setdefault("shared", {})
    report = []
    me = a.person
    local_me = a.local_person or (local.get("settings") or {}).get("personId")
    known_ids = {p.get("id") for p in shared.get("people") or []}
    if meta:
        report.append(f"Экспорт: {meta.get('origin')} {meta.get('exportedAt')} standalone={meta.get('standalone')}")
    report.append(f"Локальный человек: {local_me!r} -> {me}; люди в локальной базе: "
                  + ", ".join(f"{p.get('name')}({p.get('id')})" for p in local.get("people") or []) )

    def mine(pid):
        # что считать «его»: явный его id, его локальный p-id или пусто (старые версии без людей)
        return pid in (None, "", me, local_me)

    wiped = str(shared.get("wipedAt") or "")
    resets = shared.get("dayResets") or {}

    # 1. Дни и визиты
    sdays = shared.setdefault("days", {})
    added_days = added_stops = filled = skipped_wipe = 0
    for date, lday in sorted((local.get("days") or {}).items()):
        if not isinstance(lday, dict): continue
        if not mine(lday.get("personId")):
            report.append(f"  {date}: день другого человека ({lday.get('personId')}) — пропуск"); continue
        started = day_started(lday)
        if wiped and started and started < wiped and a.before_wipe == "skip":
            skipped_wipe += 1; continue
        if resets.get(date) and started and started <= str(resets[date]):
            report.append(f"  {date}: Светлана сбросила этот день после него — пропуск"); continue
        lstops = [dict(s, personId=me) for s in lday.get("stops") or [] if isinstance(s, dict) and mine(s.get("personId"))]
        sday = sdays.get(date)
        if not isinstance(sday, dict):
            d = copy.deepcopy(lday); d["personId"] = me; d["stops"] = lstops; d["importedFrom"] = "phone-local"
            sdays[date] = d; added_days += 1; added_stops += len(lstops)
            report.append(f"  {date}: новый день, точек {len(lstops)}, визитов {sum(1 for s in lstops if s.get('visit'))}")
            continue
        by_id = {s.get("storeId"): s for s in sday.get("stops") or [] if isinstance(s, dict)}
        for ls in lstops:
            ss = by_id.get(ls.get("storeId"))
            if ss is None:
                sday.setdefault("stops", []).append(ls); added_stops += 1
                report.append(f"  {date}: + точка {ls.get('storeId')}")
            elif ss.get("personId") not in (None, "", me):
                report.append(f"  {date}: {ls.get('storeId')} на сервере у {ss.get('personId')} — конфликт, не трогаю")
            elif stop_rank(ls) > stop_rank(ss):
                # дописываем только недостающее (визит/приход/финиш), сервер не затираем
                for key in ("visit", "arrivedAt", "finishedAt"):
                    if ls.get(key) and not ss.get(key): ss[key] = ls[key]
                if ls.get("status") == "done" and ss.get("status") != "done": ss["status"] = "done"
                ss.setdefault("personId", me); filled += 1
                report.append(f"  {date}: {ls.get('storeId')} — дописан визит с телефона")
    report.append(f"Дни: новых {added_days}, точек добавлено {added_stops}, дописано визитов {filled}, "
                  f"пропущено до сброса базы ({wiped or '—'}): {skipped_wipe}")

    # 2. Сигналы магазинов (последний визит): берём телефонный, только если он новее
    ssig = shared.setdefault("signals", {})
    sig_new = 0
    for sid, sig in (local.get("signals") or {}).items():
        if not isinstance(sig, dict): continue
        if wiped and a.before_wipe == "skip" and str(sig.get("updatedAt") or "") and str(sig.get("updatedAt")) < wiped: continue
        cur = ssig.get(sid)
        if not cur or str(sig.get("lastVisitDate") or "") > str(cur.get("lastVisitDate") or ""):
            ssig[sid] = sig; sig_new += 1
    report.append(f"Отметки магазинов (signals): обновлено {sig_new}")

    # 3. Закрепления магазинов: сервер (Светлана) главный
    sown = shared.setdefault("owners", {})
    lown = {k: v for k, v in (local.get("owners") or {}).items() if v in (local_me, me)}
    same = [k for k in lown if sown.get(k) == me]
    other = [k for k in lown if sown.get(k) not in (None, "", me)]
    free = [k for k in lown if not sown.get(k)]
    only_server = [k for k, v in sown.items() if v == me and k not in lown]
    report.append(f"Закрепления: у него на телефоне {len(lown)}, на сервере у него {sum(1 for v in sown.values() if v == me)}; "
                  f"совпадают {len(same)}; на сервере у другого {other}; без владельца {free}; только на сервере {only_server}")
    if a.owners == "add-unowned" and free:
        for k in free: sown[k] = me
        shared["ownersUpdatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        report.append(f"  добавлено закреплений: {free}")

    # 4. Свои точки (stores): только добавляем новые id
    sstores = shared.setdefault("stores", [])
    have = {s.get("id") for s in sstores if isinstance(s, dict)}
    add = [s for s in local.get("stores") or [] if isinstance(s, dict) and s.get("id") and s["id"] not in have]
    sstores.extend(add)
    report.append(f"Новые точки (stores): {len(add)}")

    # 5. Что НЕ переносим: overrides (планы Светланы), deliveries, people, chats
    report.append("Не переносятся: overrides/deliveries/people/chats (это данные Светланы или устаревшие).")
    for k in ("chat",):
        if local.get(k): report.append(f"  на телефоне есть {k}: {len(local[k])} сообщений (не переносим)")

    new["rev"] = int(state.get("rev") or 0) + 1
    new["updatedAt"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    print("\n".join(report))
    if a.write:
        if not a.out or a.out == a.state:
            sys.exit("Пишу только в новый файл: укажите --out, отличный от --state")
        json.dump(new, open(a.out, "w", encoding="utf-8"), ensure_ascii=False)
        print(f"Записано: {a.out} (rev {new['rev']})")
    else:
        print("Сухой прогон: ничего не записано.")

if __name__ == "__main__":
    main()
