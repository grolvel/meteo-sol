// Red primero y copia local si no hay cobertura. La API no pasa por aquí.
const CACHE = 'meteo-sol-3';
const FICHEROS = ['./', 'index.html', 'styles.css', 'app.js', 'api.js', 'sol.js', 'graficos.js', 'vitamina.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHEROS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('meteo-sol-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) ?? Response.error();
    }
  })());
});

self.addEventListener('push', (e) => {
  const { titulo, texto } = e.data.json();
  e.waitUntil(self.registration.showNotification(titulo, { body: texto, icon: 'icon-512.png', lang: 'es', tag: 'sol' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([abierta]) => (abierta ? abierta.focus() : self.clients.openWindow('./'))));
});
