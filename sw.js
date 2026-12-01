const CACHE = "merch-71";
const FILES = ["./index.html", "./css/app.css", "./js/app.js", "./js/ui.js", "./js/model.js", "./js/db.js", "./js/guides.js", "./js/shots.js", "./js/agent.js", "./js/sync.js", "./js/iris-actions.js", "./js/export.js", "./js/snapshot.js", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Данные и вход не кэшируем: иначе офлайн отдавалась бы чужая или устаревшая база.
  if (url.pathname.includes("/api/")) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
