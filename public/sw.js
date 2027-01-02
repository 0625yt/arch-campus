// Cache only the public offline notice, the offline reader, the opening screen, their icons and the pal pictures. Account pages, RSC and APIs stay on the network.
const CACHE_PREFIX = "arch-public-offline-";
const CACHE_NAME = `${CACHE_PREFIX}v4`;
// Raise the version when the pictures in /pal change: they are kept until then.
const PAL_PREFIX = "arch-pal-";
const PAL_CACHE = `${PAL_PREFIX}v1`;
// Holds one empty entry once the app itself (not a browser tab) has shown a pal here: see
// src/components/pal/opening.tsx.
const OPENING_FLAG = "arch-opening-v1";
// offline-study reads what the student chose to keep on this device (IndexedDB); the page itself
// holds no data.
const PUBLIC_ASSETS = ["/offline.html", "/offline-study.html", "/offline-study.js", "/opening.html", "/pwa/icon-192.png", "/pwa/icon-512.png", "/pwa/apple-icon.png"];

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

const orOffline = (response) =>
  response.catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match("/offline.html")) ?? Response.error();
  });

/**
 * Opening the app used to show white until the server answered. Now the opening screen comes from
 * the device at once, while the home screen is already being fetched. Each opening screen is given
 * a key of its own and asks for /dashboard?opened=<key> as soon as it is drawn. Only that request
 * gets the page held here, so another window or a newer login never sees it.
 */
let held = null;
const HOLD_MS = 15000;

function takeHeld(key) {
  if (held?.key !== key) return null;
  const kept = held;
  held = null;
  return Date.now() - kept.at < HOLD_MS ? kept.response : null;
}

async function openApp(event) {
  const opening = (await caches.has(OPENING_FLAG))
    ? await (await caches.open(CACHE_NAME)).match("/opening.html")
    : null;
  if (!opening) return orOffline(fetch(event.request));
  const key = crypto.randomUUID();
  const page = (await opening.text()).replace("OPENING_KEY", key);
  const response = fetch(event.request);
  held = { key, at: Date.now(), response };
  // Keeps this worker, and the page it holds, alive until the page is asked for.
  event.waitUntil(response.catch(() => {}));
  return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // The offline reader must open with no network at all: from the device first.
    if (url.pathname === "/offline-study.html") {
      event.respondWith(
        (async () => (await (await caches.open(CACHE_NAME)).match("/offline-study.html")) ?? orOffline(fetch(request)))(),
      );
      return;
    }
    if (url.pathname === "/dashboard") {
      const key = url.searchParams.get("opened");
      const kept = key && takeHeld(key);
      if (kept) {
        event.respondWith(orOffline(kept));
        return;
      }
      // Opened from outside: a page of ours names itself as the referrer, and so does a reload.
      if (!url.search && request.referrer === "" && !request.isReloadNavigation) {
        event.respondWith(openApp(event));
        return;
      }
    }
    event.respondWith(orOffline(fetch(request)));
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
