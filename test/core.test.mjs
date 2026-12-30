import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import { sampleState } from './fixture.js';

const mk = (o = {}, slots = [{ id: 'a', day: 0, start: '09:00', hours: 3, type: 'T' }]) => {
  const s = C.emptyState(); s.courses = [C.cleanCourse({ id: 'x', name: 'Ders', slots, ...o })]; return s;
};
const st = (s, today = '2026-12-23') => C.status(s.courses[0], s, today);

test('güz dönemi vize haftası düşünce 14 hafta', () => {
  const [t] = st(mk()); assert.equal(t.total, 42); assert.equal(t.limit, 12); assert.equal(t.left, 12);
});
test('uygulama ayrı ve yüzde 20 ile hesaplanır', () => {
  const r = st(mk({}, [{ id: 'a', day: 0, start: '09:00', hours: 3, type: 'T' }, { id: 'b', day: 1, start: '09:00', hours: 2, type: 'U' }]));
  assert.equal(r[1].total, 28); assert.equal(r[1].limit, 5);
});
test('tam sınır aşım değildir, bir fazlası aşımdır', () => {
  assert.equal(st(mk({ priorT: 12 }))[0].level, 'zero'); assert.equal(st(mk({ priorT: 13 }))[0].level, 'over');
});
test('kayan nokta tam yüzdeyi bir eksiltmez', () => {
  const s = mk({}, [{ id: 'a', day: 0, start: '09:00', hours: 5, type: 'T' }]); // 70 saat × %30 = 21
  assert.equal(st(s)[0].limit, 21);
});
test('yapılmayan ders toplamdan düşer, ayar kapalıyken düşmez', () => {
  let s = mk(); s = C.setMark(s, s.courses[0], s.courses[0].slots[0], '2026-12-07', { off: true });
  assert.equal(st(s)[0].total, 39); assert.equal(st(s)[0].limit, 11);
  s.term.deduct = false; assert.equal(st(s)[0].total, 45);
});
test('kısmi saat ve işareti kaldırma', () => {
  let s = mk(); const [c] = s.courses, [sl] = c.slots;
  s = C.setMark(s, c, sl, '2026-12-07', { miss: 1 }); assert.equal(st(s)[0].used, 1);
  s = C.setMark(s, c, sl, '2026-12-07', { miss: 3 }); assert.equal(st(s)[0].used, 3); assert.equal(s.marks.length, 1);
  s = C.setMark(s, c, sl, '2026-12-07', null); assert.equal(st(s)[0].used, 0);
});
test('ders saati silinse de eski devamsızlık kaybolmaz', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s.courses[0] = { ...c, slots: [{ id: 'z', day: 1, start: '09:00', hours: 3, type: 'T' }] };
  assert.equal(st(s)[0].used, 3);
});
test('muafiyet yalnız teoriği kapsar', () => {
  const r = st(mk({ exempt: true, priorU: 9 }, [{ id: 'a', day: 0, start: '09:00', hours: 2, type: 'T' }, { id: 'b', day: 1, start: '09:00', hours: 2, type: 'U' }]));
  assert.equal(r[0].level, 'exempt'); assert.equal(r[1].level, 'over');
});
test('kalan ders saati bugünden sonrasını sayar', () => assert.equal(st(mk())[0].ahead, 3)); // yalnız 28 Aralık
test('çakışan dersler bulunur', () => {
  const s = mk(); s.courses.push(C.cleanCourse({ id: 'y', name: 'B', slots: [{ id: 'a', day: 0, start: '11:00', hours: 1, type: 'T' }, { id: 'b', day: 0, start: '12:00', hours: 1, type: 'T' }] }));
  assert.deepEqual(C.daySessions(s, '2026-12-21').map(x => x.clash), [true, true, false]);
});
test('program paylaşımı kişisel veri taşımaz', () => {
  const s = mk({ priorT: 7, exempt: true }); const out = C.exportProgram(s);
  assert.ok(!/prior|exempt|marks/.test(out));
  const r = C.readCode(C.emptyState(), out); assert.equal(r.courses[0].slots[0].hours, 3); assert.equal(r.courses[0].priorT, 0);
});
test('yedek gidiş dönüş ve bozuk veri', () => {
  const s = sampleState(); assert.deepEqual(C.readCode(C.emptyState(), C.exportBackup(s)).state, s);
  assert.throws(() => C.readCode(s, 'x')); assert.throws(() => C.readCode(s, '{}'));
  const bad = C.clean({ term: { start: '2027-02-31', end: 5 }, courses: [{ id: '"><b>', slots: [{ day: 99, hours: -4, start: 'x' }] }, null], marks: [null, { d: 'x' }] });
  assert.equal(bad.term.start, '2026-09-21'); assert.equal(bad.courses[0].slots[0].day, 6); assert.ok(!bad.courses[0].id.includes('<'));
});
test('kimliksiz derslere ayrı kimlik verilir', () => {
  const a = C.cleanCourse({ slots: [{}] }), b = C.cleanCourse({ slots: [{}] });
  assert.ok(a.id !== 'undefined' && a.id !== b.id); assert.ok(a.slots[0].id !== 'undefined');
  assert.ok(C.cleanCourse({ id: null }).id !== 'null');
});
test('dönemde hiç oturumu olmayan ders sınırda sayılmaz', () => {
  const s = mk(); s.term = { ...s.term, start: '2026-09-22', end: '2026-09-25' };
  assert.equal(st(s)[0].level, 'none');
});
test('türü değişen dersin eski kaydı sahte aşım yaratmaz', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s.courses[0] = { ...c, slots: [{ id: 'z', day: 0, start: '09:00', hours: 3, type: 'U' }] };
  assert.deepEqual(st(s).map(x => x.level), ['none', 'ok']);
});
test('dönem ortasında gün değişince geçmiş haftalar korunur', () => {
  let s = mk(); const [c] = s.courses;
  s = C.setMark(s, c, c.slots[0], '2026-10-05', { off: true });
  const next = { ...c, slots: [{ ...c.slots[0], day: 1 }] };
  assert.ok(C.scheduleChanged(c, next)); assert.ok(!C.scheduleChanged(c, { ...c, slots: [{ ...c.slots[0], start: '10:00' }] }));
  const r = C.replaceCourse(s, next, '2026-12-02');
  assert.equal(C.daySessions(r, '2026-11-30').length, 1); assert.equal(C.daySessions(r, '2026-12-01').length, 0);
  assert.equal(C.daySessions(r, '2026-12-07').length, 0); assert.equal(C.daySessions(r, '2026-12-08').length, 1);
  assert.equal(st(r)[0].total, 39); assert.equal(st(r)[0].weekly, 3); // 14 hafta, biri yapılmadı
  assert.deepEqual(C.clean(r), r);
  assert.equal(JSON.parse(C.exportProgram(r)).courses[0].slots.length, 1);
});
test('aynı gün ikinci düzenleme gereksiz geçmiş satırı bırakmaz', () => {
  let s = mk(); const [c] = s.courses;
  s = C.replaceCourse(s, { ...c, slots: [{ ...c.slots[0], day: 1 }] }, '2026-12-02');
  const live = C.liveSlots(s.courses[0]);
  s = C.replaceCourse(s, { ...s.courses[0], slots: [{ ...live[0], day: 2 }] }, '2026-12-02');
  assert.equal(s.courses[0].slots.length, 2); assert.equal(C.liveSlots(s.courses[0])[0].day, 2);
});
test('saati değişen dersin aynı günkü işareti yeni satıra geçer', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s = C.replaceCourse(s, { ...c, slots: [{ ...c.slots[0], hours: 2 }] }, '2026-12-07');
  assert.equal(C.daySessions(s, '2026-12-07')[0].miss, 2); assert.equal(st(s)[0].used, 2);
});
test('baştan düzeltmede kayıt ders saatini aşmaz', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s = C.replaceCourse(s, { ...c, slots: [{ ...c.slots[0], hours: 2 }] });
  assert.equal(st(s)[0].used, 2); assert.equal(st(s)[0].total, 28);
});
test('program kodu aynı adlı dersleri bildirir', () => {
  const s = mk(); const code = JSON.stringify({ kind: 'program', courses: [{ name: ' DERS ', slots: [] }, { name: 'Yeni', slots: [] }] });
  const r = C.readCode(s, code); assert.equal(r.dups.length, 1); assert.equal(C.addCourses(s, r.courses).courses.length, 3);
  assert.throws(() => C.addCourses(s, Array(60).fill(r.courses[0])));
});
test('aralıktaki devamsızlıklar bulunur', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s = C.setMark(s, c, c.slots[0], '2026-12-14', { off: true });
  assert.equal(C.missesIn(s, '2026-12-07', '2026-12-14').length, 1); assert.equal(C.missesIn(s, '2026-12-08', '2026-12-14').length, 0);
});
test('hazır dönemler tutarlı ve tarihe göre seçilir', () => {
  assert.equal(C.termFor('2026-12-24').id, 'guz-2026'); assert.equal(C.termFor('2027-01-04').id, 'bahar-2027'); assert.equal(C.termFor('2030-01-01').id, 'bahar-2027');
  for (const t of C.TERMS) { const s = C.emptyState(t); assert.deepEqual(C.clean(s), s); for (const b of t.breaks) assert.ok(b.from <= b.to && b.from >= t.start && b.to <= t.end); }
  assert.equal(st({ ...mk(), term: C.emptyState(C.TERMS[1]).term })[0].total, 45); // 17 pazartesi, ikisi tatilde
});
test('eski sürümün kaydı aynen açılır', () => {
  const s = mk({ priorT: 2 }); delete s.backup; const r = C.clean(s);
  assert.equal(r.backup, null); assert.deepEqual(r.courses, s.courses); assert.deepEqual(r.term, s.term);
});

const slotS = (day, hours, signs, id = 'a') => ({ id, day, start: '09:00', hours, signs, type: 'T' });
test('blok derste tek imza: hak saat hesabıyla aynı oranda', () => {
  const [t] = st(mk({}, [slotS(0, 3, 1)])); assert.equal(t.total, 14); assert.equal(t.limit, 4); assert.equal(t.weekly, 1); assert.equal(t.hours.limit, 12);
});
test('farklı uzunlukta tek imzalı günlerde düşük hak geçerli', () => {
  let s = mk({}, [slotS(0, 2, 1), slotS(1, 3, 1, 'b')]); const [c] = s.courses;
  assert.equal(st(s)[0].total, 28); assert.equal(st(s)[0].hours.limit, 21); assert.equal(st(s)[0].left, 7); // imzayla 8, saatle 21 / 3
  for (const d of ['2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03']) s = C.setMark(s, c, c.slots[1], d, { miss: 1 });
  assert.equal(st(s)[0].level, 'zero'); assert.equal(st(s)[0].maybe, false);
  s = C.setMark(s, c, c.slots[1], '2026-11-17', { miss: 1 }); assert.equal(st(s)[0].level, 'over');
});
test('kısa dersin imzası sığıyorsa kesin konuşulmaz', () => {
  const s = mk({ pctT: 7 }, [slotS(0, 2, 1), slotS(1, 6, 1, 'b')]); // 112 saatin %7'si 7 saat, 28 imzanın 1'i
  assert.equal(st(s)[0].left, 1); const r = C.setMark(s, s.courses[0], s.courses[0].slots[0], '2026-12-07', { miss: 1 });
  assert.equal(st(r)[0].left, 0); assert.equal(st(r)[0].maybe, false);
  const q = mk({ pctT: 4 }, [slotS(0, 2, 1), slotS(1, 6, 1, 'b')]); assert.equal(st(q)[0].left, 0); assert.equal(st(q)[0].maybe, true);
});
test('o güne özel imza sayısı toplamı ve eksik imzayı değiştirir', () => {
  let s = mk(); const [c] = s.courses, [sl] = c.slots, d = '2026-12-07';
  s = C.setSigns(s, c, sl, d, 1); assert.equal(st(s)[0].total, 40); assert.equal(st(s)[0].used, 0);
  s = C.setMark(s, c, sl, d, { miss: 1 }); assert.equal(s.marks[0].n, 1); assert.equal(st(s)[0].hours.used, 3);
  s = C.setSigns(s, c, sl, d, 2); assert.equal(s.marks[0].miss, 2);
  assert.deepEqual(C.clean(s), s);
  s = C.setMark(s, c, sl, d, null); assert.equal(s.marks[0].n, 2);
  s = C.setSigns(s, c, sl, d, 3); assert.equal(s.marks.length, 0);
});
test('imza sayısı düzeltilince eski eksikler ders satırından yeniden hesaplanır', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 3 });
  s = C.replaceCourse(s, { ...c, slots: [{ ...c.slots[0], signs: 1 }] });
  assert.equal(st(s)[0].used, 1); assert.equal(st(s)[0].hours.used, 3); assert.equal(st(s)[0].left, 3);
});
test('silinen ders satırının eksiği saat karşılığını korur', () => {
  let s = mk({}, [slotS(0, 3, 1)]); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-12-07', { miss: 1 });
  s.courses[0] = { ...c, slots: [slotS(1, 3, 1, 'z')] };
  assert.equal(st(s)[0].used, 1); assert.equal(st(s)[0].hours.used, 3);
});
test('imza sayısı yedekte ve program kodunda taşınır, saatle aynıysa yazılmaz', () => {
  const s = mk({}, [slotS(0, 3, 1), slotS(1, 2, 2, 'b')]); assert.ok(!('signs' in s.courses[0].slots[1]));
  assert.equal(C.readCode(C.emptyState(), C.exportProgram(s)).courses[0].slots[0].signs, 1); assert.deepEqual(C.clean(s), s);
});
test('tek günün az imzası kalan hakkı yalnız o gün kadar etkiler', () => {
  let s = mk(); const [c] = s.courses, [sl] = c.slots, d = '2026-12-28';
  s = C.setSigns(s, c, sl, d, 1); assert.equal(st(s)[0].left, 10); // 12 saat: o gün 3, kalanı 9 imza
  s = C.setMark(s, c, sl, d, { miss: 1 }); assert.equal(st(s)[0].left, 9);
  s = { ...s, courses: [{ ...c, priorT: 12 }] }; assert.equal(st(s)[0].left, -3); assert.equal(st(s)[0].level, 'over');
});
test('eski sürümün örnek dersleri açılışta kaldırılır, gerçek kayıt başlangıcı atlar', () => {
  const old = sampleState(); delete old.ready; const r = C.clean({ ...old, sample: true });
  assert.equal(r.courses.length, 0); assert.equal(r.marks.length, 0); assert.equal(r.ready, false);
  assert.equal(C.clean({ ...old, sample: false }).ready, true);
});
test('arifede yalnız 13.00 ve sonrası düşer', () => {
  const s = mk({}, [{ id: 'a', day: 2, start: '10:00', hours: 2, type: 'T' }, { id: 'b', day: 2, start: '13:00', hours: 2, type: 'T' }]);
  assert.deepEqual(C.daySessions(s, '2026-10-28').map(x => !!x.brk), [false, true]); assert.ok(!C.breakOn(s, '2026-10-28')); assert.ok(C.breakOn(s, '2026-10-29'));
  assert.deepEqual(C.clean(s).term, s.term);
});
test('eski hazır dönem resmi takvime çevrilir, değiştirilmiş olan kalır', () => {
  const old = mk(); old.term = { ...old.term, pctT: 25, end: '2027-01-03', breaks: [['2026-10-29'], ['2026-11-07', '2026-11-15'], ['2027-01-01']].map(([from, to = from], i) => ({ id: 'b' + (i + 1), name: 'x', from, to })) };
  const r = C.clean(old); assert.equal(r.term.end, '2026-12-31'); assert.equal(r.term.pctT, 25); assert.equal(r.term.breaks[0].after, '13:00');
  const own = { ...old, term: { ...old.term, breaks: old.term.breaks.slice(0, 2) } }; assert.equal(C.clean(own).term.end, '2027-01-03');
  const spring = { ...old, term: { ...old.term, start: '2027-02-15', end: '2027-06-13', breaks: ['2027-03-09/2027-03-11', '2027-04-10/2027-04-18', '2027-04-23/2027-04-23', '2027-05-01/2027-05-01', '2027-05-16/2027-05-19'].map((x, i) => ({ id: 'b' + i, name: 'x', from: x.slice(0, 10), to: x.slice(11) })) } };
  assert.equal(C.clean(spring).term.end, '2027-06-11');
});
test('kopyalanan kod düz metin değildir, boşluk girse de okunur', () => {
  const s = sampleState(), code = C.pack(C.exportBackup(s)); assert.ok(/^DV1-[\w-]+$/.test(code));
  assert.deepEqual(C.readCode(C.emptyState(), code.slice(0, 50) + '\n' + code.slice(50)).state, s);
  assert.throws(() => C.readCode(C.emptyState(), code.slice(0, 90)), /Kod okunamadı/);
});
