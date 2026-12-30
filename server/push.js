// Bildirim sunucusunun mantığı. Cloudflare'e özgü kısım worker.js'te, burası tarayıcıda da test edilir.
// Yalnız bildirim adresi ve hatırlatma dakikaları tutulur. Bildirim içeriksiz gider, metni telefon kendi yazar.
const HOSTS = /^(fcm\.googleapis\.com|jmt17\.google\.com|[\w-]+(\.[\w-]+)*\.(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;
const MAX_TIMES = 600, MAX_ROWS = 20000, MAX_BODY = 20000;
const BATCH = 40;  // ücretsiz planda tek çalışmada en fazla 50 dış istek var
const LATE = 20;   // bu kadar dakika geciken hatırlatma artık gönderilmez
const RETRY = 5;   // geçici hatada bu süre boyunca dakikada bir yeniden denenir

const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = o => b64(new TextEncoder().encode(JSON.stringify(o)));
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

export const okEndpoint = s => {
  if (typeof s !== 'string' || s.length > 1000) return false;
  try { const u = new URL(s); return u.protocol === 'https:' && !u.port && !u.username && HOSTS.test(u.hostname); } catch { return false; }
};

/** SQLite deposu. Durable Object içindeki ctx.storage.sql ile çalışır, çağrılar eşzamanlıdır. */
export function sqlStore(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS sub (endpoint TEXT PRIMARY KEY, times TEXT NOT NULL, next INTEGER NOT NULL)');
  sql.exec('CREATE INDEX IF NOT EXISTS sub_next ON sub (next)');
  sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  const row = r => r && { endpoint: r.endpoint, times: JSON.parse(r.times), next: r.next };
  return {
    get: e => row(sql.exec('SELECT * FROM sub WHERE endpoint = ?', e).toArray()[0]),
    put: (e, times, next) => { sql.exec('INSERT INTO sub (endpoint, times, next) VALUES (?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET times = excluded.times, next = excluded.next', e, JSON.stringify(times), next); },
    setNext: (e, next) => { sql.exec('UPDATE sub SET next = ? WHERE endpoint = ?', next, e); },
    del: e => { sql.exec('DELETE FROM sub WHERE endpoint = ?', e); },
    due: (now, n) => sql.exec('SELECT * FROM sub WHERE next <= ? ORDER BY next LIMIT ?', now, n).toArray().map(row),
    first: () => sql.exec('SELECT MIN(next) AS n FROM sub').toArray()[0].n,
    count: () => sql.exec('SELECT COUNT(*) AS n FROM sub').toArray()[0].n,
    meta: k => sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v,
    setMeta: (k, v) => { sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, v); },
  };
}

/** alarm(ms | null): bir sonraki uyanma anını kurar. now() milisaniye döndürür. */
export function hub({ store, alarm, send = (...a) => fetch(...a), now = () => Date.now(), site }) {
  const minute = () => Math.floor(now() / 60000);
  let keys;
  // İmza anahtarı ilk istekte üretilir ve yalnız bu depoda durur, elle girilecek gizli değer yoktur.
  const getKeys = () => keys ??= (async () => {
    let saved = store.meta('vapid');
    if (!saved) {
      const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
      saved = JSON.stringify({ jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) });
      store.setMeta('vapid', saved);
    }
    const { jwk, pub } = JSON.parse(saved);
    return { pub, key: await crypto.subtle.importKey('jwk', jwk, EC, false, ['sign']) };
  })().catch(e => { keys = undefined; throw e; });

  async function auth(origin) {
    const { key, pub } = await getKeys();
    const body = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: origin, exp: Math.floor(now() / 1000) + 12 * 3600, sub: site })}`;
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
    return `vapid t=${body}.${b64(sig)}, k=${pub}`;
  }
  /** 'ok' | 'gone' (abonelik ölmüş) | 'retry' (geçici) | 'bad' */
  async function deliver(endpoint, tokens = new Map()) {
    try {
      const { origin } = new URL(endpoint);
      if (!tokens.has(origin)) tokens.set(origin, auth(origin));
      const r = await send(endpoint, { method: 'POST', redirect: 'manual', headers: { Authorization: await tokens.get(origin), TTL: String(LATE * 60), Urgency: 'high' } });
      await r.body?.cancel();
      return r.ok ? 'ok' : r.status === 404 || r.status === 410 ? 'gone' : r.status === 429 || r.status >= 500 ? 'retry' : 'bad';
    } catch { return 'retry'; }
  }
  const plan = () => { const n = store.first(); return alarm(n == null ? null : Math.max(n * 60000, now())); };

  async function tick() {
    const t = minute(), tokens = new Map();
    await Promise.all(store.due(t, BATCH).map(async ({ endpoint, times }) => {
      const real = times.filter(x => x <= t).at(-1), next = times.find(x => x > t);
      // Önce ilerlet: yarıda kesilirse aynı hatırlatma iki kez gitmesin.
      if (next) store.setNext(endpoint, next); else store.del(endpoint);
      if (real === undefined || t - real > LATE) return;
      const r = await deliver(endpoint, tokens);
      if (r === 'gone') store.del(endpoint);
      if (r === 'retry' && t - real < RETRY) {
        const cur = store.get(endpoint);
        if (cur) store.setNext(endpoint, Math.min(cur.next, t + 1)); else if (!next) store.put(endpoint, times, t + 1);
      }
    }));
    await plan();
  }

  const reply = (data, status = 200) => new Response(data && JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  async function handle(request) {
    if (request.method === 'GET') return reply({ key: (await getKeys()).pub });
    if (request.method !== 'POST' && request.method !== 'DELETE') return reply({ error: 'method' }, 405);
    if (request.headers.get('Origin') !== site) return reply({ error: 'origin' }, 403);
    const raw = await request.text(); if (raw.length > MAX_BODY) return reply({ error: 'size' }, 413);
    let o; try { o = JSON.parse(raw); } catch { return reply({ error: 'json' }, 400); }
    if (!okEndpoint(o?.endpoint)) return reply({ error: 'endpoint' }, 400);
    if (request.method === 'DELETE') { store.del(o.endpoint); await plan(); return reply({ ok: true }); }
    const t = minute();
    if (!Array.isArray(o.times) || o.times.length > MAX_TIMES || !o.times.every(x => Number.isInteger(x) && x < t + 600000)) return reply({ error: 'times' }, 400);
    const times = [...new Set(o.times)].filter(x => x > t).sort((a, b) => a - b);
    if (!times.length) store.del(o.endpoint);
    else if (!store.get(o.endpoint) && store.count() >= MAX_ROWS) return reply({ error: 'full' }, 503);
    else store.put(o.endpoint, times, times[0]);
    if (okEndpoint(o.old) && o.old !== o.endpoint) store.del(o.old);
    await plan();
    const sent = o.hello === true ? await deliver(o.endpoint) : undefined;
    if (sent === 'gone') store.del(o.endpoint);
    return reply({ ok: true, sent });
  }
  return { handle, tick };
}
