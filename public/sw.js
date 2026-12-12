// Service worker di Magic Alpha: dopo la prima visita il gioco funziona anche senza rete.
// - pagine: prima la rete (così gli aggiornamenti arrivano subito), se offline la copia salvata;
// - file statici (script, stili, icone): copia salvata subito e aggiornamento in sottofondo.
const CACHE = "magic-alpha-v1";

self.addEventListener("install", event => { event.waitUntil(self.skipWaiting()); });

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    return (await cache.match(request)) ?? (await cache.match("./index.html")) ?? (await cache.match("./")) ?? Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request).then(response => { if (response.ok) cache.put(request, response.clone()); return response; }).catch(() => null);
  return cached ?? (await refresh) ?? Response.error();
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(request.mode === "navigate" ? networkFirst(request) : staleWhileRevalidate(request));
});

// La pagina elenca i file che ha caricato: li salviamo subito, così il gioco funziona offline già dopo la prima visita.
self.addEventListener("message", event => {
  if (event.data?.type !== "cache-urls" || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = event.data.urls.filter(url => typeof url === "string" && new URL(url, self.location.href).origin === self.location.origin);
    await Promise.allSettled(urls.map(url => cache.add(url)));
  })());
});
