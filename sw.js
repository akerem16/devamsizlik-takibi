// Yeni sürüm yayınlarken CACHE adını artır.
const CACHE = 'devamsizlik-4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'calendar.js', 'store.js', 'pwa.js', 'manifest.json', 'fonts/sg-latin.woff2', 'fonts/sg-latin-ext.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
// Yeni sürüm kullanıcı "Yenile" deyince devreye girer, açık sayfa yarı eski yarı yeni kalmaz.
self.addEventListener('message', e => { if (e.data === 'gec') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('devamsizlik-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
