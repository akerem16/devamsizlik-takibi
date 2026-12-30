// Yeni sürüm yayınlarken CACHE adını artır.
const CACHE = 'devamsizlik-9';
// index.html listede yok: Cloudflare onu / adresine yönlendirir, yönlendirilmiş yanıt önbellekten sayfa olarak açılmaz.
const FILES = ['./', 'main.js', 'style.css', 'app.js', 'core.js', 'reminders.js', 'store.js', 'pwa.js', 'push.js', 'manifest.json', 'fonts/sg-latin.woff2', 'fonts/sg-latin-ext.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
// Yeni sürüm kullanıcı "Yenile" deyince devreye girer, açık sayfa yarı eski yarı yeni kalmaz.
self.addEventListener('message', e => { if (e.data === 'gec') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('devamsizlik-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).catch(err => {
    if (e.request.mode !== 'navigate') throw err;
    return caches.match('./'); // çevrimdışıyken başka bir adres de uygulamayı açar
  })));
});

// Bildirim içeriksiz gelir. Ders adı bu cihazdaki plandan bulunur, sunucu onu bilmez.
const BODY = { before: 'Dersin 10 dakika sonra başlıyor.', start: 'Dersin başlıyor.', end: 'Dersin bitti. Gitmediysen işaretle.' };
self.addEventListener('push', e => e.waitUntil((async () => {
  let p = null;
  try {
    const c = await caches.open('dv-bildirim'); p = await (await c.match('bildirim-plani'))?.json();
    // Deneme metni bir kez gösterilir, hemen ardından gelen ders bildirimi kendi adıyla çıkar.
    if (p?.hello) await c.put('bildirim-plani', new Response(JSON.stringify({ when: p.when, items: p.items })));
  } catch {}
  const now = Date.now() / 60000, hit = p?.items?.filter(x => x.at <= now + 1 && now - x.at < 25).at(-1);
  const late = hit && now - hit.at > 3; // geciken bildirimde "10 dakika sonra" demek yanlış olur
  const [title, body] = p?.hello && Date.now() - p.hello < 120000 ? ['Bildirimler açık', 'Ders saatlerinde buradan hatırlatacağım.']
    : hit ? [hit.name, late && p.when !== 'end' ? 'Ders saatini kaçırma.' : BODY[p.when]] : ['Ders hatırlatması', 'Programına bakmak için dokun.'];
  await self.registration.showNotification(title, { body, icon: 'icons/icon-192.png', tag: 'ders-' + (hit?.at || 0), lang: 'tr' });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow('./')));
});
