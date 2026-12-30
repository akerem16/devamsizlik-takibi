// Hesap çekirdeği: DOM yok, depolama yok. Başka bir arayüze olduğu gibi taşınabilir.
export const DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const TYPES = { T: 'Teorik', U: 'Uygulama' };

const pad = n => String(n).padStart(2, '0');
export const uid = () => Math.random().toString(36).slice(2, 10);
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const dow = s => (parse(s).getDay() + 6) % 7; // 0 = Pazartesi
export const monday = s => add(s, -dow(s));
export const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const weekNo = (state, date) => Math.floor(diff(monday(state.term.start), date) / 7) + 1;

// NÖHÜ dönemleri. Hepsi uygulamadan değiştirilebilir, kaynaklar DEVAM.md 3.4'te.
// Tatilde after varsa o gün yalnız o saatten sonra başlayan dersler düşer.
const gun = (name, from, to = from, after) => ({ name, from, to, ...(after && { after }) });
export const TERMS = [
  { id: 'guz-2026', name: '2026-2027 güz', start: '2026-09-21', end: '2026-12-31', breaks: [
    gun('Cumhuriyet Bayramı arifesi', '2026-10-28', '2026-10-28', '13:00'), gun('Cumhuriyet Bayramı', '2026-10-29'),
    gun('Ara sınavlar', '2026-11-07', '2026-11-15')] },
  { id: 'bahar-2027', name: '2026-2027 bahar', start: '2027-02-15', end: '2027-06-11', breaks: [
    gun('Ramazan Bayramı arifesi', '2027-03-08', '2027-03-08', '13:00'), gun('Ramazan Bayramı', '2027-03-09', '2027-03-11'),
    gun('Ara sınavlar', '2027-04-10', '2027-04-18'), gun('Ulusal Egemenlik ve Çocuk Bayramı', '2027-04-23'),
    gun('Emek ve Dayanışma Günü', '2027-05-01'), gun('Kurban Bayramı arifesi', '2027-05-15', '2027-05-15', '13:00'),
    gun('Kurban Bayramı ve 19 Mayıs', '2027-05-16', '2027-05-19')] },
];
// 0.6.0 ve öncesinin hazır değerleri. Hiç değiştirilmemişse açılışta resmi takvime çevrilir.
const OLD = {
  '2026-09-21 2027-01-03 2026-10-29/2026-10-29 2026-11-07/2026-11-15 2027-01-01/2027-01-01': TERMS[0],
  '2027-02-15 2027-06-13 2027-03-09/2027-03-11 2027-04-10/2027-04-18 2027-04-23/2027-04-23 2027-05-01/2027-05-01 2027-05-16/2027-05-19': TERMS[1],
};
const upgrade = state => {
  const { start, end, breaks } = state.term, t = OLD[[start, end, ...breaks.map(b => `${b.from}/${b.to}`)].join(' ')];
  return t && !state.marks.some(m => m.d > t.end) ? { ...state, term: applyTerm(state.term, t) } : state;
};
/** Bugünü kapsayan ya da sıradaki dönem, hepsi geçmişse sonuncusu. */
export const termFor = date => TERMS.find(t => date <= t.end) || TERMS.at(-1);
/** Hazır dönemin tarihlerini uygular, yüzde ve hesap tercihleri kalır. */
export const applyTerm = (term, preset) => ({
  ...term, start: preset.start, end: preset.end, breaks: preset.breaks.map((b, i) => ({ id: `b${i + 1}`, ...b })),
});

export const emptyState = (preset = TERMS[0]) => ({
  v: 1,
  ready: false, // başlangıç adımları bitti mi
  backup: null, // son yedeğin tarihi
  term: applyTerm({ pctT: 30, pctU: 20, deduct: true }, preset),
  courses: [],
  marks: [],
});

/** O günün tatili. start verilmezse yalnız tam gün tatillere bakar. */
export const breakOn = (state, date, start) => state.term.breaks.find(b => date >= b.from && date <= b.to && (!b.after || (start && start >= b.after)));
export const inTerm = (state, date) => date >= state.term.start && date <= state.term.end;
export const findMark = (state, c, s, d) => state.marks.find(m => m.c === c && m.s === s && m.d === d);

/** Ders saati o gün geçerli mi. from/to yalnız program dönem ortasında değiştiyse bulunur. */
export const slotOn = (slot, date) => slot.day === dow(date) && (!slot.from || date >= slot.from) && (!slot.to || date <= slot.to);
/** Güncel program: kapatılmış eski satırlar hariç. */
export const liveSlots = course => course.slots.filter(s => !s.to);

/** Haftalık imza sayısı. Yazılmamışsa her ders saati bir imza sayılır. */
export const signsOf = slot => slot.signs ?? slot.hours;
/** O günkü imza sayısı: hoca farklı sayıda imza aldıysa işaretteki n geçerlidir. */
export const signsOn = (state, course, slot, date) => findMark(state, course.id, slot.id, date)?.n ?? signsOf(slot);

/** Tek oturum. signs ve miss imza sayısıdır, slot.hours ders saatidir. */
const session = (state, course, slot, date) => {
  const mark = findMark(state, course.id, slot.id, date);
  return { course, slot, date, brk: breakOn(state, date, slot.start), off: !!mark?.off, miss: mark?.miss || 0, signs: mark?.n ?? signsOf(slot) };
};

/** Bir dersin dönem boyunca düşen bütün oturumları. */
export function sessions(course, state) {
  const out = [], { start, end } = state.term;
  const n = Math.min(diff(start, end), 400);
  for (let i = 0; i <= n; i++) {
    const date = add(start, i);
    for (const slot of course.slots) if (slotOn(slot, date)) out.push(session(state, course, slot, date));
  }
  return out;
}

export function daySessions(state, date) {
  if (!inTerm(state, date)) return [];
  const list = [];
  for (const course of state.courses) for (const slot of course.slots) {
    if (!slotOn(slot, date)) continue;
    list.push(session(state, course, slot, date));
  }
  list.sort((a, b) => a.slot.start.localeCompare(b.slot.start));
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  for (const a of list) a.clash = list.some(b => b !== a &&
    mins(a.slot.start) < mins(b.slot.start) + b.slot.hours * 60 &&
    mins(b.slot.start) < mins(a.slot.start) + a.slot.hours * 60);
  return list;
}

/** Kalan ders saatine, en çok saat taşıyanlardan başlayarak kesin sığan imza sayısı. */
function signsFor(hours, worth, dear) {
  let n = 0;
  for (const w of dear.sort((a, b) => b - a)) { if (hours < w - 1e-9) return hours < 0 ? Math.floor(hours / worth + 1e-9) : n; hours -= w; n++; }
  return n + Math.floor(hours / worth + 1e-9);
}

/**
 * Teorik ve uygulama ayrı değerlendirilir. Yüzde "geçilirse" devamsız sayıldığı için hak aşağı yuvarlanır.
 * Hak hem imza hem ders saati üzerinden hesaplanır, düşük çıkan geçerlidir: yönetmelik saate bakar, hoca imza sayar.
 * total, limit, used, left, weekly, ahead ve now imza sayısıdır. hours ders saati karşılığını taşır.
 */
export function status(course, state, today) {
  const all = sessions(course, state), E = 1e-9;
  return ['T', 'U'].flatMap(type => {
    const mine = all.filter(x => x.slot.type === type), live = liveSlots(course).filter(s => s.type === type);
    const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
    const weekly = sum(live, signsOf), weeklyHours = sum(live, s => s.hours);
    const slotFor = m => course.slots.find(s => s.id === m.s);
    const marks = state.marks.filter(m => m.c === course.id && m.miss && (slotFor(m)?.type || m.t) === type);
    // Ders satırı silinmişse saat karşılığı işaretin kendisinden okunur.
    const missHours = m => { const s = slotFor(m); return s ? m.miss * s.hours / (m.n ?? signsOf(s)) : m.h ?? m.miss; };
    const prior = type === 'T' ? course.priorT : course.priorU;
    const used = prior + sum(marks, m => m.miss);
    const usedHours = prior * (weekly ? weeklyHours / weekly : 1) + sum(marks, missHours);
    if (!weekly && !used && !mine.length) return [];
    const held = mine.filter(x => !state.term.deduct || (!x.brk && !x.off));
    const total = sum(held, x => x.signs), totalHours = sum(held, x => x.slot.hours);
    const pct = (type === 'T' ? course.pctT ?? state.term.pctT : course.pctU ?? state.term.pctU);
    const limitHours = Math.floor(totalHours * pct / 100 + E);
    const open = mine.filter(x => x.date >= today && !x.brk && !x.off);
    const worth = Math.max(0, ...live.map(s => s.hours / signsOf(s))) || 1;
    // İmzası olağandan pahalı günler (hoca o gün az imza almış) yalnız kendi imzaları kadar hesaba girer.
    const dear = open.flatMap(x => x.slot.hours / x.signs > worth + E ? Array(Math.max(0, x.signs - x.miss)).fill(x.slot.hours / x.signs) : []);
    const bySigns = Math.floor(total * pct / 100 + E) - used, byHours = signsFor(limitHours - usedHours, worth, dear);
    const left = Math.min(bySigns, byHours), limit = Math.max(0, used + left);
    const rest = list => sum(list, x => x.signs - x.miss);
    const ahead = rest(open.filter(x => x.date > today)), now = rest(open.filter(x => x.date === today)); // now: bugün daha kaçırılabilecek
    const exempt = type === 'T' && course.exempt;
    const level = exempt ? 'exempt' : !total ? 'none' : left < 0 ? 'over' : left === 0 ? 'zero' : left < weekly ? 'low' : 'ok';
    // Kısa bir dersin imzası hâlâ sığabiliyorsa kesin konuşma.
    const maybe = left === 0 && bySigns > 0 && limitHours - usedHours > E;
    return [{ type, total, pct, limit, used, left, weekly, ahead, now, level, maybe, hours: { total: totalHours, limit: limitHours, used: usedHours } }];
  });
}

export const RANK = { over: 0, zero: 1, low: 2, ok: 3, none: 4, exempt: 5 };
export const worst = list => list.reduce((a, b) => !a || RANK[b.level] < RANK[a.level] || (b.level === a.level && b.left < a.left) ? b : a, null);

/** Bir oturumu işaretler, yeni durum döndürür. patch: {miss:n} | {off:true} | null (temizle). O güne özel imza sayısı korunur. */
export function setMark(state, course, slot, date, patch) {
  const n = findMark(state, course.id, slot.id, date)?.n;
  return putMark(state, course, slot, date, { ...(patch?.off ? {} : n ? { n } : {}), ...(patch?.off || patch?.miss > 0 ? patch : {}) });
}
/** O günkü imza sayısını değiştirir. Hepsi eksikse yeni sayının hepsi eksik kalır. */
export function setSigns(state, course, slot, date, n) {
  const old = findMark(state, course.id, slot.id, date), before = signsOn(state, course, slot, date);
  const miss = !old?.miss ? 0 : old.miss >= before ? n : Math.min(old.miss, n);
  return putMark(state, course, slot, date, { ...(n !== signsOf(slot) ? { n } : {}), ...(miss ? { miss } : {}) });
}
function putMark(state, course, slot, date, data) {
  const rest = state.marks.filter(m => !(m.c === course.id && m.s === slot.id && m.d === date));
  if (!data.off && !data.miss && !data.n) return { ...state, marks: rest };
  const h = data.miss ? data.miss * slot.hours / (data.n ?? signsOf(slot)) : 0;
  return { ...state, marks: [...rest, { c: course.id, s: slot.id, d: date, t: slot.type, ...data, ...(h && h !== data.miss ? { h } : {}) }] };
}

/** Haftalık programı değiştiren bir düzenleme mi (başlangıç saati hesabı etkilemez). */
export function scheduleChanged(old, next) {
  const key = c => liveSlots(c).map(s => [s.id, s.day, s.hours, signsOf(s), s.type].join()).sort().join('|');
  return key(old) !== key(next);
}
/**
 * Düzenlenen dersi yerine koyar.
 * since verilirse eski program o güne kadar geçerli kalır, yenisi o günden başlar.
 * Verilmezse program baştan beri böyleymiş gibi hesaplanır. Program değişmediyse geçmiş satırlar kalır.
 */
export function replaceCourse(state, next, since = null) {
  const old = state.courses.find(c => c.id === next.id);
  const changed = scheduleChanged(old, next), closed = old.slots.filter(s => s.to);
  let slots = changed ? liveSlots(next).map(({ from, ...s }) => s) : [...closed, ...liveSlots(next)], marks = state.marks;
  if (since && changed) {
    const moved = new Map();
    slots = [...closed];
    for (const o of liveSlots(old)) {
      const n = next.slots.find(s => s.id === o.id);
      const same = n && n.day === o.day && n.hours === o.hours && signsOf(n) === signsOf(o) && n.type === o.type;
      if (same) { slots.push(n); continue; }
      const fresh = o.from && o.from >= since; // bugün eklenmiş satırın geçmişi yok
      if (!fresh) slots.push({ ...o, to: add(since, -1) });
      if (n) { const s = { ...n, id: fresh ? o.id : uid(), from: since }; slots.push(s); if (n.day === o.day) moved.set(o.id, s); }
    }
    for (const n of next.slots) if (!old.slots.some(o => o.id === n.id)) slots.push({ ...n, from: since });
    marks = marks.map(m => m.c === next.id && m.d >= since && moved.has(m.s) ? { ...m, s: moved.get(m.s).id, t: moved.get(m.s).type } : m);
  }
  const max = new Map(slots.map(s => [s.id, signsOf(s)]));
  marks = marks.map(m => m.c === next.id && m.miss > (m.n ?? max.get(m.s)) ? { ...m, miss: m.n ?? max.get(m.s) } : m);
  return { ...state, marks, courses: state.courses.map(c => c.id === next.id ? { ...next, slots } : c) };
}

/** Verilen aralıktaki devamsızlık kayıtları. */
export const missesIn = (state, from, to) => state.marks.filter(m => m.miss && m.d >= from && m.d <= to);

// Dışarıdan gelen veriyi (yedek, paylaşılan program) güvenli biçime sokar.
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const text = (v, max) => String(v ?? '').trim().slice(0, max);
// Tür kontrolü şart: test(undefined) "undefined" metnini geçerli sayar.
const id = v => ['string', 'number'].includes(typeof v) && /^[\w-]{1,24}$/.test(v) ? String(v) : uid();
export const MAX_COURSES = 60;
const arr = v => Array.isArray(v) ? v : [];

// İmza sayısı yalnız ders saatinden farklıysa yazılır, eski kayıtlar değişmeden kalır.
const withSigns = (raw, slot) => { const signs = int(raw ?? null, 1, 12, slot.hours); return signs === slot.hours ? slot : { ...slot, signs }; };

export function cleanCourse(c) {
  return {
    id: id(c?.id), name: text(c?.name, 80) || 'Adsız ders', exempt: !!c?.exempt,
    pctT: int(c?.pctT, 0, 100, null), pctU: int(c?.pctU, 0, 100, null),
    priorT: int(c?.priorT, 0, 500, 0), priorU: int(c?.priorU, 0, 500, 0),
    slots: arr(c?.slots).slice(0, 100).map(s => withSigns(s?.signs, {
      id: id(s?.id), day: int(s?.day, 0, 6, 0),
      start: /^([01]\d|2[0-3]):[0-5]\d$/.test(s?.start) ? s.start : '09:00',
      hours: int(s?.hours, 1, 12, 1), type: s?.type === 'U' ? 'U' : 'T',
      ...(isDate(s?.from) ? { from: s.from } : {}), ...(isDate(s?.to) ? { to: s.to } : {}),
    })),
  };
}
function cleanMiss(m) {
  const n = int(m.n ?? null, 1, 12, null), miss = int(m.miss ?? (n ? 0 : 1), 0, n ?? 12, n ? 0 : 1), h = Number(m.h);
  return { ...(n ? { n } : {}), ...(miss ? { miss } : {}), ...(miss && h > 0 && h <= 144 ? { h } : {}) };
}
export function clean(raw) {
  const def = emptyState(), t = raw?.term || {};
  if (raw?.sample) raw = { ...raw, courses: [], marks: [] }; // eski sürümün örnek dersleri
  const courses = arr(raw?.courses).slice(0, MAX_COURSES).map(cleanCourse);
  const ok = isDate(t.start) && isDate(t.end) && t.start <= t.end && diff(t.start, t.end) <= 400;
  return upgrade({
    v: 1, ready: raw?.ready ?? courses.length > 0, backup: isDate(raw?.backup) ? raw.backup : null,
    term: {
      start: ok ? t.start : def.term.start, end: ok ? t.end : def.term.end,
      pctT: int(t.pctT, 0, 100, 30), pctU: int(t.pctU, 0, 100, 20), deduct: t.deduct !== false,
      breaks: Array.isArray(t.breaks)
        ? t.breaks.filter(b => isDate(b?.from) && isDate(b?.to) && b.from <= b.to).slice(0, 60)
          .map(b => ({ id: id(b.id), name: text(b.name, 60) || 'Tatil', from: b.from, to: b.to, ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(b.after) && { after: b.after }) }))
        : def.term.breaks,
    },
    courses,
    marks: arr(raw?.marks).filter(m => isDate(m?.d)).slice(0, 5000).map(m => ({
      c: String(m.c), s: String(m.s), d: m.d, t: m.t === 'U' ? 'U' : 'T',
      ...(m.off ? { off: true } : cleanMiss(m)),
    })).filter(m => m.off || m.miss || m.n),
  });
}

/** Yalnız ders programı: kişisel devamsızlık bilgisi içermez. */
export const exportProgram = state => JSON.stringify({
  kind: 'program',
  courses: state.courses.map(c => ({ name: c.name, pctT: c.pctT, pctU: c.pctU, slots: liveSlots(c).map(({ day, start, hours, signs, type }) => ({ day, start, hours, signs, type })) })),
});
export const exportBackup = state => JSON.stringify({ kind: 'backup', ...state });

const nameKey = s => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');

/** Yapıştırılan kodu çözer, durumu değiştirmez: { kind, courses, dups } ya da { kind, state } */
/** Kopyalanan kod: tek parça, mesajda bozulmayan metin. Şifreleme değildir. */
export const pack = json => 'DV1-' + btoa(Array.from(new TextEncoder().encode(json), b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = str => {
  const s = String(str).trim(); if (!s.startsWith('DV1-')) return s; // eski kod ve dosya düz JSON
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.slice(4).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
};
export function readCode(state, str) {
  let o; try { o = JSON.parse(unpack(str)); } catch { throw new Error('Kod okunamadı. Kopyalanan metnin tamamını yapıştır.'); }
  if (o?.kind === 'program' && Array.isArray(o.courses)) {
    const courses = o.courses.map(c => cleanCourse({
      ...c, id: uid(), priorT: 0, priorU: 0, exempt: false,
      slots: arr(c?.slots).map(s => ({ day: s?.day, start: s?.start, hours: s?.hours, signs: s?.signs, type: s?.type })),
    }));
    if (!courses.length) throw new Error('Bu program kodunda ders yok.');
    const have = new Set(state.courses.map(c => nameKey(c.name)));
    return { kind: 'program', courses, dups: courses.filter(c => have.has(nameKey(c.name))) };
  }
  if (o?.kind === 'backup' && Array.isArray(o.courses)) return { kind: 'backup', state: clean(o) };
  throw new Error('Bu kod bir yedek ya da ders programı değil.');
}
export function addCourses(state, courses) {
  if (state.courses.length + courses.length > MAX_COURSES) throw new Error(`En fazla ${MAX_COURSES} ders eklenebilir.`);
  return { ...state, courses: [...state.courses, ...courses] };
}
