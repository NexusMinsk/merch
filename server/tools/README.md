# Перенос локальных данных телефона в server/data/state.json

1. На телефоне, в том же браузере/приложении, где работали со старой версией, открыть
   https://nexusminsk.github.io/merch/export.html и скачать или отправить файл `merch-phone-ГГГГ-ММ-ДД.json`.
   Страница только читает localStorage (`merch.v1`, `obhod.*`) и IndexedDB (`merch-guides`, `merch-shots`), ничего не меняет и никуда не отправляет.
2. На ПК, из папки `merch` (сервер можно не останавливать для сухого прогона):

       python server/tools/merge_evg.py --state server/data/state.json --export путь\к\merch-phone.json --person m-jay7cvc2

   Это сухой прогон: печатает отчёт и ничего не пишет.
3. Если отчёт устраивает: остановить сервер, сделать копию `server/data/state.json`, затем

       python server/tools/merge_evg.py --state server/data/state.json --export путь\к\merch-phone.json --person m-jay7cvc2 --out server/data/state.merged.json --write

   проверить файл, заменить им `state.json`, запустить сервер (номер базы +1, телефоны подтянут изменения).

Скрипт ничего не перезаписывает на сервере: добавляет недостающие дни и точки, дописывает визиты, только если на сервере их нет,
закрепления магазинов (owners), планы Светланы (overrides), людей, поставки и чаты не трогает.
Флаги: `--owners add-unowned` — закрепить за человеком только магазины без владельца; `--before-wipe keep` — взять и дни до общего сброса базы (shared.wipedAt);
`--local-person p-…` — id человека в старой локальной базе, если там не выбран.
