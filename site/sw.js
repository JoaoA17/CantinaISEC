const CACHE = 'cantina-isec-v7';
const shell = ['./', './index.html', './theme.js', './styles.css?v=7', './app.mjs?v=7', './time.mjs',
  './config.mjs', './menus.json', './manifest.webmanifest', './assets/icon-192.png', './assets/icon-512.png',
  './assets/apple-touch-icon.png', './assets/manrope.woff2', './assets/fraunces.woff2', './assets/hero.webp'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(shell);
    try { await cache.add('./freshness.json'); } catch { /* The warning covers missing status. */ }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('cantina-isec-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const cached = await cache.match(request) ?? (request.mode === 'navigate' ? await cache.match('./') : null);
      if (cached && url.pathname.endsWith('/menus.json')) {
        return new Response(cached.body, {
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Cantina-Cached': '1' },
        });
      }
      if (cached) return cached;
      throw error;
    }
  })());
});
