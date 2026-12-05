const cacheName = "jeyran-v3";

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));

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
  const immutable = url.pathname.startsWith("/assets/");
  if (!immutable && request.mode !== "navigate") return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    if (immutable) {
      const cachedAsset = await cache?.match(request);
      if (cachedAsset) return cachedAsset;
    }
    try {
      const response = await fetch(request);
      if (cache && response.ok && response.status !== 206) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const cached = await cache?.match(request);
      if (cached) return cached;
      const homepage = request.mode === "navigate" && await cache?.match("/");
      if (homepage) return homepage;
      throw error;
    }
  })());
});

self.addEventListener("push", event => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Use a generic alert when a message cannot be decoded.
  }
  event.waitUntil(self.registration.showNotification(message.title || "جیران", {
    body: message.body || "یک اعلان جدید دارید.",
    icon: "/icon.svg",
    tag: message.tag,
    data: { url: message.url || "/" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || "/", self.location.origin);
    if (target.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const windowClient = windows.find(client => new URL(client.url).pathname === target.pathname);
    if (windowClient) {
      await windowClient.focus();
      windowClient.postMessage({ type: "open-notification", hash: target.hash });
    } else {
      await self.clients.openWindow(target.href);
    }
  })());
});
