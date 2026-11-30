/* Снимок сырого localStorage до запуска приложения: выгрузка данных берёт его, а не то, что приложение пересохранит. Только чтение. */
(function () {
  var snap = { at: new Date().toISOString(), localStorage: {}, otherKeys: [] };
  try {
    for (var i = 0; i < localStorage.length; i += 1) {
      var key = localStorage.key(i);
      if (/^(merch|obhod)/.test(key)) snap.localStorage[key] = localStorage.getItem(key);
      else snap.otherKeys.push(key);
    }
  } catch (error) {
    snap.error = String(error);
  }
  window.__merchRawSnapshot = snap;
})();
