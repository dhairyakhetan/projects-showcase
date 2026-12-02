// Keeps /blockgame on the device so it opens and plays offline. The page is one
// self-contained file: it's fetched fresh when there's a connection (so updates
// land at once) and the saved copy is used when there isn't.
const CACHE = "blocks-v2";
const FILES = ["/blockgame", "/blockgame/manifest.webmanifest", "/blockgame/icon-192.png", "/blockgame/icon-512.png", "/blockgame/apple-touch-icon.png", "/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("blocks-") && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

async function networkFirst(request, key) {
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(reject, 4000)),
    ]);
    if (response.ok) (await caches.open(CACHE)).put(key, response.clone());
    return response;
  } catch {
    return (await caches.match(key)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Any /blockgame?… address is the same page.
  if (url.pathname === "/blockgame") event.respondWith(networkFirst(request, "/blockgame"));
  else if (FILES.includes(url.pathname)) event.respondWith(networkFirst(request, url.pathname));
});
