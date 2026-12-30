// Uygulama bildirimi. Ders adları sunucuya gitmez: adlar bu cihazın önbelleğinde durur, metni sw.js yazar.
// Uygulama bu nesneyi mount'a verir, verilmezse bildirim bölümü görünmez.
const KEY = 'devamsizlik.bildirim', API = 'api/push';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const same = (a, b) => a?.length === b?.length && a.every((x, i) => x === b[i]);
const minute = () => Math.floor(Date.now() / 60000);
const call = async (method, body) => {
  const r = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('Sunucu yanıtı: ' + r.status);
  return r.json();
};
const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(no, 10000, new Error('Uygulama henüz hazır değil')))]);
const keep = async plan => (await caches.open('dv-bildirim')).put('bildirim-plani', new Response(JSON.stringify(plan)));
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export const webPush = {
  /** state: 'on' | 'off' | 'denied' | 'install' (iPhone, ana ekranda değil) | 'none' */
  async status() {
    const { on, when = 'before' } = read();
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return { state: isIos() ? 'install' : 'none', when };
    if (Notification.permission === 'denied') return { state: 'denied', when };
    if (!on || Notification.permission !== 'granted') return { state: 'off', when };
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    return { state: sub ? 'on' : 'off', when };
  },
  /** Düğmeye basınca çağrılmalı, izin penceresi başka türlü açılmaz. 'on' | 'denied' | 'off' döndürür. */
  async enable(when, items) {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
    const { pushManager } = await ready(), { key } = await call('GET'), applicationServerKey = bytes(key);
    const make = () => pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    let sub; try { sub = await make(); } catch (e) {
      const old = await pushManager.getSubscription(); if (!old) throw e;
      await old.unsubscribe(); sub = await make(); // sunucu anahtarı değişmiş
    }
    const { endpoint } = sub, times = items.map(x => x.at);
    await keep({ when, items, hello: Date.now() });
    const { sent } = await call('POST', { endpoint, times, hello: true });
    if (sent === 'gone' || sent === 'bad') { await sub.unsubscribe(); throw new Error('Bildirim servisi kabul etmedi'); }
    write({ on: true, when, endpoint, times });
    return 'on';
  },
  /** Program değiştiyse saatleri yeniler. Değişmediyse sunucuya istek gitmez. */
  async sync(when, items) {
    const last = read(); if (!last.on) return;
    const sub = await (await ready()).pushManager.getSubscription(); if (!sub) return;
    await keep({ when, items });
    const { endpoint } = sub, times = items.map(x => x.at), t = minute();
    if (last.endpoint === endpoint && same(last.times?.filter(x => x > t), times)) return write({ ...last, when });
    await call('POST', { endpoint, times, ...(last.endpoint && last.endpoint !== endpoint && { old: last.endpoint }) });
    write({ on: true, when, endpoint, times });
  },
  async disable() {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(), endpoint = sub?.endpoint || read().endpoint;
    write({ when: read().when });
    await caches.delete('dv-bildirim');
    // Önce abonelik biter: sunucuya ulaşılamasa da bildirim gelmez, sunucu ilk denemede kaydı siler.
    await sub?.unsubscribe();
    if (endpoint) await call('DELETE', { endpoint });
  },
};
