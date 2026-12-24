/* Monigotes disparando — service worker offline.
   IMPORTANTE: sube CACHE_VERSION en cada release o los visitantes
   seguirán viendo la versión cacheada anterior. */
const CACHE_VERSION = "monigotes-v1.6.4";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./game.js",
  "./sim.js",
  "./net.js",
  "./manifest.webmanifest",
  "./icon.svg",
];
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE_VERSION).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })
        .then(cached => cached || caches.match("./index.html")))
  );
});
