const cacheName = "jeyran-v2";
const shell = ["/", "/manifest.webmanifest", "/icon.svg", "/booking-art.webp"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("jeyran-") && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    try {
      const response = await fetch(request);
      if (cache && response.ok && response.status !== 206) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const cached = await cache?.match(request);
      if (cached) return cached;
      if (request.mode === "navigate") {
        const homepage = await cache?.match("/");
        if (homepage) return homepage;
      }
      throw error;
    }
  })());
});
