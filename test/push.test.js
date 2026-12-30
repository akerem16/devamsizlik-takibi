// Bildirim sunucusu ve hatırlatma saatleri. Gerçek ağ isteği yok.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import { reminders } from '../reminders.js';
import { hub, okEndpoint, sqlStore } from '../server/push.js';

const memStore = () => {
  const m = new Map(), meta = new Map(), all = () => [...m.values()].sort((a, b) => a.next - b.next);
  return {
    get: e => m.get(e), put: (endpoint, times, next) => { m.set(endpoint, { endpoint, times, next }); }, setNext: (e, next) => { if (m.has(e)) m.set(e, { ...m.get(e), next }); },
    del: e => { m.delete(e); }, due: (t, n) => all().filter(x => x.next <= t).slice(0, n), first: () => all()[0]?.next ?? null, count: () => m.size,
    meta: k => meta.get(k), setMeta: (k, v) => { meta.set(k, v); },
  };
};
// testSql tanımlıysa aynı testler gerçek SQLite üzerinde koşar.
const makeStore = () => globalThis.testSql ? sqlStore(globalThis.testSql()) : memStore();
const SITE = 'https://ornek.test', E = n => 'https://fcm.googleapis.com/fcm/send/' + n, T0 = 29000000;
const setup = (status = 201) => {
  const x = { t: T0 * 60000, sent: [], at: null, status, store: makeStore() };
  x.hub = hub({ store: x.store, site: SITE, now: () => x.t, alarm: a => { x.at = a; }, send: async (url, o) => { x.sent.push([url, o]); return new Response(null, { status: typeof x.status === 'function' ? x.status(url) : x.status }); } });
  x.call = async (method, body, origin = SITE) => { const h = new Headers(); const r = { method, headers: { get: k => k === 'Origin' ? origin : h.get(k) }, text: async () => JSON.stringify(body) }; const p = await x.hub.handle(r); return [p.status, await p.json()]; };
  x.go = async m => { x.t = (T0 + m) * 60000; await x.hub.tick(); };
  return x;
};
test('hatırlatma saatleri: Türkiye saati, tatil ve işaretli gün hariç', () => {
  let s = C.emptyState(); s.courses = [C.cleanCourse({ id: 'x', name: 'Fizik', slots: [{ id: 'a', day: 3, start: '09:00', hours: 3, type: 'T' }] })]; const [c] = s.courses;
  const now = Date.UTC(2026, 9, 21) / 60000, day = x => new Date(x.at * 60000).toISOString().slice(0, 16);
  let r = reminders(s, now); assert.equal(day(r[0]), '2026-10-22T05:50'); assert.equal(day(r[1]), '2026-11-05T05:50'); assert.equal(r[0].name, 'Fizik, 09:00');
  assert.equal(day(reminders(s, now, 'end')[0]), '2026-10-22T09:00');
  s = C.setMark(s, c, c.slots[0], '2026-10-22', { miss: 3 }); assert.equal(day(reminders(s, now)[0]), '2026-11-05T05:50');
});
test('yalnız bilinen bildirim servislerine izin verilir', () => {
  for (const u of [E(1), 'https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=a']) assert.ok(okEndpoint(u), u);
  for (const u of ['http://fcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/', 'https://fcm.googleapis.com:8443/', 'https://a@fcm.googleapis.com/', 'https://push.apple.com.x.net', 'https://localhost/', null]) assert.ok(!okEndpoint(u), String(u));
});
test('sunucu: kayıt, zamanında tek gönderim, bitince silinir', async () => {
  const x = setup(); const [st] = await x.call('POST', { endpoint: E(1), times: [T0 + 30, T0 + 10, T0 + 10, T0 - 5] });
  assert.equal(st, 200); assert.deepEqual(x.store.get(E(1)).times, [T0 + 10, T0 + 30]); assert.equal(x.at, (T0 + 10) * 60000);
  await x.go(9); assert.equal(x.sent.length, 0); await x.go(10); await x.go(10); assert.equal(x.sent.length, 1); assert.equal(x.at, (T0 + 30) * 60000);
  await x.go(30); assert.equal(x.sent.length, 2); assert.equal(x.store.count(), 0); assert.equal(x.at, null);
});
test('sunucu: imza geçerli ve içerik boş', async () => {
  const x = setup(); const [, { key }] = await x.call('GET'); assert.equal((await x.call('GET'))[1].key, key);
  const [, r] = await x.call('POST', { endpoint: E(1), times: [T0 + 5], hello: true }); assert.equal(r.sent, 'ok');
  const [, o] = x.sent[0], [, t, k] = o.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/); assert.equal(k, key); assert.equal(o.body, undefined);
  const raw = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), [a, b, sig] = t.split('.');
  const pub = await crypto.subtle.importKey('raw', raw(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, raw(sig), new TextEncoder().encode(`${a}.${b}`)));
  const claims = JSON.parse(new TextDecoder().decode(raw(b))); assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.equal(claims.sub, SITE); assert.equal(claims.exp, T0 * 60 + 43200);
});
test('sunucu: ölü abonelik silinir, geçici hata yeniden denenir, geç kalan atlanır', async () => {
  const x = setup(410); await x.call('POST', { endpoint: E(1), times: [T0 + 1, T0 + 99] }); await x.go(1); assert.equal(x.store.count(), 0);
  x.status = 503; x.sent = []; await x.call('POST', { endpoint: E(2), times: [T0 + 5] }); await x.go(5); assert.equal(x.store.count(), 1); assert.equal(x.at, (T0 + 6) * 60000);
  x.status = 201; await x.go(6); assert.equal(x.sent.length, 2); assert.equal(x.store.count(), 0);
  x.status = 503; await x.call('POST', { endpoint: E(3), times: [T0 + 10, T0 + 200] }); for (let i = 10; i < 20; i++) await x.go(i); assert.equal(x.sent.length, 8); assert.equal(x.store.get(E(3)).next, T0 + 200);
  x.sent = []; await x.go(230); assert.equal(x.sent.length, 0); assert.equal(x.store.count(), 0);
});
test('sunucu: kalabalık saatte parça parça hepsine gider', async () => {
  const x = setup(); for (let i = 0; i < 95; i++) await x.call('POST', { endpoint: E(i), times: [T0 + 3] });
  await x.go(3); assert.equal(x.sent.length, 40); assert.equal(x.at, x.t); await x.go(3); await x.go(3); assert.equal(new Set(x.sent.map(s => s[0])).size, 95); assert.equal(x.at, null);
});
test('sunucu: geçersiz istek reddedilir, kapatınca kayıt silinir', async () => {
  const x = setup(), ok = { endpoint: E(1), times: [T0 + 1] };
  assert.equal((await x.call('POST', ok, 'https://baska.test'))[0], 403); assert.equal((await x.call('POST', { ...ok, endpoint: 'https://evil.com' }))[0], 400);
  assert.equal((await x.call('POST', { ...ok, times: ['x'] }))[0], 400); assert.equal((await x.call('POST', { ...ok, times: Array(601).fill(T0 + 1) }))[0], 400); assert.equal((await x.call('PUT', ok))[0], 405); assert.equal(x.store.count(), 0);
  await x.call('POST', ok); await x.call('POST', { endpoint: E(2), times: [T0 + 2], old: E(1) }); assert.equal(x.store.count(), 1);
  assert.equal((await x.call('DELETE', { endpoint: E(2) }))[0], 200); assert.equal(x.store.count(), 0); assert.equal(x.at, null);
});
