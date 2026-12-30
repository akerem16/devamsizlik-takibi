const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
const show = v => JSON.stringify(sort(v));
const fail = m => { throw new Error(m); };
export default {
  ok(v, m) { if (!v) fail(m || 'doğru bekleniyordu'); },
  equal(a, b, m) { if (!Object.is(a, b)) fail(m || `${show(a)} ≠ ${show(b)}`); },
  deepEqual(a, b) { if (show(a) !== show(b)) fail(`${show(a)} ≠ ${show(b)}`); },
  throws(f) { try { f(); } catch { return; } fail('hata bekleniyordu'); },
};
