/* App-shell cache ONLY. Never caches API traffic: cross-origin requests (Home Assistant, the ESP bridge)
 * and anything that is not a same-origin GET are not intercepted at all. Bump CACHE to invalidate. */
const CACHE = "shell-v1";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-maskable.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // Hashed bundle names change per build: read them from the freshly fetched index.html.
    const html = await (await fetch("/index.html", { cache: "reload" })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // API / other origins: browser default
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    // network first so updates arrive, fall back to the cached shell when offline
    event.respondWith(fetch(req).catch(() => caches.match("/index.html", { ignoreVary: true })));
    return;
  }
  // static same-origin files: cache first
  // ignoreVary: servers send `Vary: Origin`, which would make crossorigin module/css requests miss the precached copy
  event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req)));
});
