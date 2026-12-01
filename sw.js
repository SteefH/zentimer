// Network-first service worker: always try the network (revalidating, so a
// fresh deploy is picked up right away) and fall back to the cache offline.
// No manual version bump is needed when index.html changes.

const CACHE_NAME = "resource-cache";
const NETWORK_TIMEOUT_MS = 3000;
const PRECACHE_ASSETS = [
  "./", // Alias for index.html
  "./index.html",
  "./manifest.json",
  "./apple-touch-icon.png",
  "./favicon.ico",
];

// Install: pre-cache the app shell, bypassing the HTTP cache so we never
// store a stale copy right after a deploy.
self.addEventListener("install", (event) => {
  self.skipWaiting(); // Activate immediately
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_ASSETS.map((url) =>
          fetch(url, { cache: "reload" }).then((response) => {
            if (!response.ok) throw new Error(url + " " + response.status);
            return cache.put(url, response);
          }),
        ),
      ),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);

// Network first (revalidating), falling back to the cache.
const networkFirst = async (request) => {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await withTimeout(
      fetch(request.url, { cache: "no-cache" }),
      NETWORK_TIMEOUT_MS,
    );
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (request.mode === "navigate" ? await cache.match("./index.html") : null);
    return (
      cached ||
      new Response("Offline and not cached", { status: 503 })
    );
  }
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const sameOrigin = new URL(request.url).origin === self.location.origin;
  if (request.method !== "GET" || !sameOrigin) return;
  event.respondWith(networkFirst(request));
});
