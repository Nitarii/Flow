// Cache only the browser shortcut. The mobile app manages its own offline files.
const cacheName = "flow-browser-shortcut-v1";
const home = self.registration.scope;
const script = new URL("offline.js", home).href;
const icon = new URL("../../mobile/assets/icon-192.png", home).href;
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll([home,script,icon]);
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.url === icon) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(icon)).then(hit => hit || fetch(req)));
    return;
  }
  if (!req.url.startsWith(home)) return;
  if (req.mode !== "navigate" && req.url !== script) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const key = req.mode === "navigate" ? home : script;
    try {
      const response = await fetch(req);
      if (response.ok && !response.redirected) await cache.put(key,response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
