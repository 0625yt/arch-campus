// Cache only the public offline notice, its icons and the pal pictures (the opening screen needs one at once). Account pages, RSC and APIs stay on the network.
const CACHE_PREFIX = "arch-public-offline-";
const CACHE_NAME = `${CACHE_PREFIX}v1`;
// Raise the version when the pictures in /pal change: they are kept until then.
const PAL_PREFIX = "arch-pal-";
const PAL_CACHE = `${PAL_PREFIX}v1`;
const PUBLIC_ASSETS = ["/offline.html", "/pwa/icon-192.png", "/pwa/icon-512.png", "/pwa/apple-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(PUBLIC_ASSETS.map((path) => new Request(path, { credentials: "omit", cache: "reload" })));
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = (name) =>
        (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) ||
        (name.startsWith(PAL_PREFIX) && name !== PAL_CACHE);
      await Promise.all(names.filter(old).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match("/offline.html")) ?? Response.error();
      }),
    );
    return;
  }

  if (/^\/pal\/[a-z-]+\.webp$/.test(url.pathname) && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAL_CACHE);
        const kept = await cache.match(request);
        if (kept) return kept;
        const fresh = await fetch(request);
        if (fresh.ok) event.waitUntil(cache.put(request, fresh.clone()).catch(() => {}));
        return fresh;
      })(),
    );
    return;
  }

  if (PUBLIC_ASSETS.includes(url.pathname) && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) ?? fetch(request);
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (!data || typeof data.body !== "string") return;
  event.waitUntil(self.registration.showNotification("arch-campus", {
    body: data.body,
    icon: "/pwa/icon-192.png",
    badge: "/pwa/icon-192.png",
    tag: typeof data.tag === "string" ? data.tag : "arch-reminder",
    data: { url: data.url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const candidate = event.notification.data?.url;
    const path = typeof candidate === "string" &&
      (candidate === "/dashboard" || /^\/dashboard\/tools\/assignment\?project=[0-9a-f-]{36}$/i.test(candidate))
      ? candidate
      : "/dashboard/calendar";
    const url = new URL(path, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(url);
      await existing.focus();
    } else {
      await self.clients.openWindow(url);
    }
  })());
});
