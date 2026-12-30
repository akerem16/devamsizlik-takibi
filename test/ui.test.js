// Arayüz akışları. test/index.html içinde çalışır, bellekte depolar, gerçek kayda dokunmaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import { mount } from '../app.js';
import { sampleState } from './fixture.js';

const root = document.getElementById('root');
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const q = s => root.querySelector(s);
const press = async sel => { q(sel).click(); await wait(); };
const say = async text => { const b = [...root.querySelectorAll('button')].filter(x => x.textContent.trim() === text).at(-1); assert.ok(b, `düğme yok: ${text}`); b.click(); await wait(); };
const send = async sel => { q(sel).requestSubmit(); await wait(); };
const title = () => q('dialog').open ? q('#dv-title').textContent : '';

/** Her akış kendi belleğiyle açılır ve sonunda sökülür. */
const flow = (name, start, fn, date = '2026-12-24', push = null) => test(name, async () => {
  const mem = { state: start && C.clean(start), saves: 0, push: null };
  const store = {
    async load() { return mem.state; }, async save(s) { mem.state = s; mem.saves++; return true; },
    watch(f) { mem.push = f; return () => { mem.push = null; }; },
  };
  const app = await mount(root, { store, push, now: () => C.parse(date) });
  try { await fn(mem, store); } finally { app.unmount(); }
  assert.equal(root.children.length, 0); assert.equal(mem.push, null);
});
const T = { id: 'a', day: 3, start: '09:00', hours: 3, type: 'T' }; // Perşembe
const none = () => ({ ...C.emptyState(), ready: true });
const two = () => ({ ...none(), courses: [C.cleanCourse({ id: 'x', name: 'Fizik', slots: [T] }), C.cleanCourse({ id: 'y', name: 'Kimya', slots: [{ ...T, start: '13:00' }] })] });
const add = async name => { await press('[data-v=dersler]'); await press('#dv-new'); q('#dv-name').value = name; await send('#dv-form'); };
const openForm = async id => { await press('[data-v=dersler]'); await press('#dv-c-' + id); await say('Dersi düzenle'); };

flow('art arda eklenen dersler birbirini ezmez', none(), async m => {
  await add('A'); await add('B'); await add('C');
  assert.deepEqual(m.state.courses.map(c => c.name), ['A', 'B', 'C']);
});
flow('dönem ortasında gün değişikliği geçmişi korur', two(), async m => {
  await openForm('x'); q('#dv-sd0').value = '0'; await send('#dv-form');
  assert.equal(title(), 'Program ne zaman değişti?');
  await say('Vazgeç'); assert.equal(q('#dv-sd0').value, '0');
  await send('#dv-form'); await say('Bugünden itibaren böyle');
  assert.equal(title(), ''); assert.equal(m.state.courses[0].slots.length, 2);
  await openForm('x'); assert.equal(root.querySelectorAll('.slot').length, 1);
  q('#dv-name').value = 'Fizik I'; await send('#dv-form');
  assert.equal(m.state.courses[0].name, 'Fizik I'); assert.equal(m.state.courses[0].slots.length, 2);
});
flow('ders silme sorar ve geri alınır', two(), async m => {
  await openForm('x'); await say('Dersi sil'); assert.equal(m.state.courses.length, 2);
  await say('Vazgeç'); assert.equal(title(), 'Dersi düzenle');
  await say('Dersi sil'); await say('Dersi sil'); assert.equal(m.state.courses.length, 1);
  assert.ok(!q('#dv-toast').hidden); await say('Geri al'); assert.equal(m.state.courses.length, 2);
});
flow('aynı program ikinci kez yüklenince sorar', two(), async m => {
  await press('[data-v=donem]');
  q('#dv-imp').value = JSON.stringify({ kind: 'program', courses: [{ name: 'fizik', slots: [T] }, { name: 'Tarih', slots: [T] }] });
  await press('#dv-ib'); assert.equal(title(), 'Bu dersler zaten var'); assert.equal(m.state.courses.length, 2);
  await say('Yalnız yeni 1 dersi ekle'); assert.deepEqual(m.state.courses.map(c => c.name), ['Fizik', 'Kimya', 'Tarih']);
});
flow('yedek yükleme onay ister', two(), async m => {
  await press('[data-v=donem]'); const code = C.exportBackup(sampleState());
  q('#dv-imp').value = code; await press('#dv-ib'); assert.equal(title(), 'Yedek yüklensin mi?');
  await say('Vazgeç'); assert.equal(m.state.courses.length, 2); assert.equal(q('#dv-imp').value, code);
  await press('#dv-ib'); await say('Yedeği yükle'); assert.equal(m.state.courses.length, 5);
});
flow('bozuk kod açıklanır', two(), async () => {
  await press('[data-v=donem]'); q('#dv-imp').value = 'bozuk'; await press('#dv-ib');
  assert.ok(q('#dv-ierr').textContent.startsWith('Kod okunamadı'));
});
flow('bütün gün işaretlenir, sonra tatil eklenince sorar', two(), async m => {
  await press('#dv-all'); assert.equal(m.state.marks.length, 2);
  await press('[data-v=donem]'); q('#dv-bn').value = 'Kar tatili'; q('#dv-bf').value = '2026-12-24';
  q('#dv-ded').click(); await wait(); assert.equal(q('#dv-bn').value, 'Kar tatili');
  await send('#dv-brk'); assert.equal(title(), 'Bu günlerde devamsızlık kaydın var');
  await say('Kayıtları sil, günü ekle');
  assert.equal(m.state.marks.length, 0); assert.equal(m.state.term.breaks.length, 4); assert.equal(q('#dv-bn').value, '');
});
flow('imza imza azaltma ve artırma', two(), async m => {
  await press('#dv-m0'); await press('#dv-l0'); assert.equal(m.state.marks[0].miss, 2);
  await press('#dv-p0'); await press('#dv-p0'); assert.equal(m.state.marks[0].miss, 3);
  await press('#dv-m0'); assert.equal(m.state.marks.length, 0);
});
flow('yeni dönem baharı önerir', { ...two(), marks: [{ c: 'x', s: 'a', d: '2026-12-24', t: 'T', miss: 1 }] }, async m => {
  await press('#dv-ended'); assert.equal(q('#dv-preset').value, 'bahar-2027'); await say('Vazgeç'); assert.equal(m.state.courses.length, 2);
  await press('#dv-ended'); await send('#dv-newterm');
  assert.equal(m.state.term.start, '2027-02-15'); assert.equal(m.state.courses.length, 0); assert.equal(m.state.marks.length, 0);
}, '2027-02-16');
flow('başlangıç: tanıtım, dönem, ders, bitir', null, async m => {
  assert.ok(q('.tabs').hidden); assert.equal(q('#dv-h').textContent, 'Kaç imza hakkın kaldı?'); assert.equal(root.querySelectorAll('.course').length, 0);
  await press('#dv-go'); assert.equal(q('.pickrow[aria-pressed=true]').dataset.t, 'guz-2026');
  await press('#dv-p-bahar-2027'); assert.equal(m.state.term.start, '2027-02-15');
  await press('#dv-go'); assert.ok(!q('#dv-finish'));
  await press('#dv-new'); assert.ok(!q('#dv-dmore').open); q('#dv-name').value = 'Fizik'; await send('#dv-form');
  assert.equal(m.state.ready, false); assert.ok(q('.pickrow').textContent.includes('Fizik'));
  await press('#dv-finish'); assert.equal(m.state.ready, true); assert.ok(!q('.tabs').hidden); assert.ok(q('#dv-main').textContent.includes('Dönem 15 Şubat günü başlıyor'));
});
flow('başlangıçta güz bittiyse yalnız bahar sunulur', null, async () => {
  await press('#dv-go'); assert.equal(root.querySelectorAll('.pickrow').length, 1); assert.equal(q('.pickrow[aria-pressed=true]').dataset.t, 'bahar-2027');
}, '2027-01-20');
flow('başlangıçta program kodu yüklenir', null, async m => {
  await press('#dv-code'); q('#dv-imp').value = 'bozuk'; await press('#dv-ib'); assert.ok(q('#dv-ierr').textContent.startsWith('Kod okunamadı'));
  q('#dv-imp').value = C.exportProgram(sampleState()); await press('#dv-ib');
  assert.equal(title(), ''); assert.equal(root.querySelectorAll('.pickrow').length, 5); await press('#dv-finish'); assert.equal(m.state.ready, true);
});
flow('başlangıçta yedek doğrudan uygulamayı açar', null, async m => {
  await press('#dv-code'); q('#dv-imp').value = C.exportBackup(sampleState()); await press('#dv-ib'); assert.equal(m.state.ready, true); assert.ok(!q('.tabs').hidden);
});
flow('yarıda kalan başlangıç derslerden sürer', { ...two(), ready: false }, async () => assert.equal(root.querySelectorAll('.pickrow').length, 2));
flow('başka sekmedeki kayıt alınır', two(), async m => {
  const s = two(); s.courses[0].name = 'Öteki'; m.push(s); assert.ok(q('#dv-main').textContent.includes('Öteki'));
});
flow('iki kez bağlanınca olaylar bir kez çalışır', two(), async (m, store) => {
  const again = await mount(root, { store, now: () => C.parse('2026-12-24') });
  await press('#dv-m0'); assert.equal(m.saves, 1); again.unmount();
});
flow('ders adı HTML olarak yorumlanmaz', { ...two(), courses: [C.cleanCourse({ id: 'x', name: '<img src=x>', slots: [T] })] }, async () => {
  await press('[data-v=dersler]'); assert.equal(root.querySelectorAll('img').length, 0);
});
flow('üçlü katılım seçimi', two(), async m => {
  assert.equal(q('#dv-g0').getAttribute('aria-pressed'), 'true');
  await press('#dv-o0'); assert.equal(m.state.marks[0].off, true); await press('#dv-m0'); assert.equal(m.state.marks[0].miss, 3); assert.equal(m.state.marks.length, 1);
  await press('#dv-g0'); assert.equal(m.state.marks.length, 0);
});
flow('açık bölüm ayar kaydolunca kapanmaz, hatalı kod bölümü açar', two(), async () => {
  await press('[data-v=donem]'); await press('#dv-ib'); assert.ok(q('#dv-dprog').open);
  q('#dv-ded').click(); await wait(); assert.ok(q('#dv-dprog').open);
});
flow('bugünkü ders sınırı aşıracaksa uyarır', { ...two(), courses: [C.cleanCourse({ id: 'x', name: 'Fizik', slots: [T], priorT: 10 })] }, async () => {
  assert.ok(q('.sess').textContent.includes('Bugünkü dersi kaçırırsan sınırı aşarsın')); assert.ok(q('.sess .tag.low'));
}, '2026-12-31');
flow('bugünkü imza sayısı değişir, eksik imza ona uyar', two(), async m => {
  await press('#dv-m0'); await press('#dv-n0'); assert.equal(title(), 'Kaç imza atılıyor?');
  await press('.pick [data-n="1"]'); assert.equal(title(), ''); assert.equal(m.state.marks[0].miss, 1); assert.equal(m.state.marks[0].n, 1);
  assert.ok(q('#dv-main').textContent.includes('2 ders, 4 imza')); await press('#dv-g0'); assert.equal(m.state.marks[0].n, 1);
});
flow('formda imza ders saatini izler, elle değişirse kalır', none(), async m => {
  const type = (sel, v) => { q(sel).value = v; q(sel).dispatchEvent(new Event('input', { bubbles: true })); };
  await press('[data-v=dersler]'); await press('#dv-new'); q('#dv-name').value = 'Blok';
  type('#dv-sh0', '4'); assert.equal(q('#dv-si0').value, '4'); type('#dv-si0', '1'); type('#dv-sh0', '3'); assert.equal(q('#dv-si0').value, '1');
  await send('#dv-form'); assert.equal(m.state.courses[0].slots[0].hours, 3); assert.equal(m.state.courses[0].slots[0].signs, 1);
  await press('.course'); assert.ok(q('dialog').textContent.includes('Ders saati karşılığı'));
});
const fakePush = (state, o = {}) => { const log = []; return { log, status: async () => ({ state, when: 'before' }), enable: async (w, items) => { log.push(['enable', w, items]); return 'on'; }, sync: async (w, items) => { log.push(['sync', w, items]); }, disable: async () => { log.push(['disable']); }, ...o }; };
const p1 = fakePush('off');
flow('bildirim: önce uyarı, kabul edince açılır, kapatılır', two(), async () => {
  await press('[data-v=donem]'); await press('#dv-pask'); assert.equal(title(), 'Ders bildirimi'); assert.equal(p1.log.length, 0);
  assert.ok(q('.facts').textContent.includes('Gitmeyen')); q('#dv-pwhen0').value = 'start'; await press('#dv-pon');
  assert.equal(p1.log[0][1], 'start'); assert.equal(p1.log[0][2].length, 4); assert.equal(title(), ''); // 24 ve 31 Aralık, ikişer ders
  await press('#dv-poff'); assert.equal(p1.log.at(-1)[0], 'disable'); assert.ok(q('#dv-pask'));
}, '2026-12-24', p1);
const p2 = fakePush('off', { enable: async () => { throw new Error('ağ yok'); } });
flow('bildirim açılamazsa pencere açık kalır', two(), async () => {
  await press('[data-v=donem]'); await press('#dv-pask'); await press('#dv-pon'); assert.ok(q('#dv-perr').textContent.includes('açılamadı')); assert.ok(!q('#dv-pon').disabled);
}, '2026-12-24', p2);
const p3 = fakePush('on');
flow('bildirim açıkken program değişince saatler yenilenir', two(), async () => {
  await wait(); assert.equal(p3.log.length, 1); await press('#dv-m0'); await wait(1600); assert.equal(p3.log.length, 2); assert.equal(p3.log[1][2].length, 3);
}, '2026-12-24', p3);
flow('ders yokken bildirim açılmaz', none(), async () => {
  await press('[data-v=donem]'); await press('#dv-pask'); assert.equal(title(), ''); assert.ok(q('#dv-toast').textContent.includes('Önce derslerini'));
}, '2026-12-24', fakePush('off'));
