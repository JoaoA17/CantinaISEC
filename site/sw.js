const CACHE = 'cantina-isec-v1';
const shell = ['./', './index.html', './theme.js', './styles.css', './app.mjs', './time.mjs',
  './config.mjs', './manifest.webmanifest', './assets/icon-192.png', './assets/icon-512.png',
  './assets/apple-touch-icon.png', './assets/manrope.woff2', './assets/fraunces.woff2', './assets/hero.webp'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(shell)));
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
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(request) ?? (request.mode === 'navigate' ? await cache.match('./') : null);
      if (cached) return cached;
      throw error;
    }
  })());
});
