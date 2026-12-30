// Ders programını alarmlı takvim dosyasına (.ics) çevirir. DOM yok, sunucu yok.
// Alarmı telefonun kendi takvimi çalar, bu yüzden uygulama kapalıyken de gelir.
import { add, breakOn, findMark, liveSlots, signsOf, slotOn, TYPES } from './core.js';

const CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const text = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const pad = n => String(n).padStart(2, '0');
const at = (date, mins) => { // gece yarısını geçen ders ertesi güne taşar
  const d = mins >= 1440 ? add(date, 1) : date, m = mins % 1440;
  return `${d.replaceAll('-', '')}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`;
};
/** RFC 5545: satır en fazla 75 bayt, devamı boşlukla başlar. */
export function fold(line) {
  const enc = new TextEncoder(), out = []; let cur = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += n;
  }
  return [...out, cur].join('\r\n ');
}

/** when: 'start' | 'before' (10 dk önce) | 'end'. Ders saati 60 dakika sayılır. */
export function calendar(state, today, { when = 'start', url = '', stamp = new Date() } = {}) {
  const utc = stamp.toISOString().replace(/[-:]|\.\d+/g, '');
  const trigger = { start: 'TRIGGER:PT0S', before: 'TRIGGER:-PT10M', end: 'TRIGGER;RELATED=END:PT0S' }[when];
  const { end } = state.term, from = today > state.term.start ? today : state.term.start;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Devamsizlik takibi//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Ders programı',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Istanbul', 'BEGIN:STANDARD', 'DTSTART:20160907T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE'];
  let count = 0;
  for (const c of state.courses) for (const s of liveSlots(c)) {
    const all = [];
    for (let d = from; d <= end; d = add(d, 1)) if (slotOn(s, d)) all.push(d);
    const held = d => !breakOn(state, d, s.start) && !findMark(state, c.id, s.id, d)?.off;
    const first = all.findIndex(held);
    if (first < 0) continue;
    const [h, m] = s.start.split(':').map(Number), begin = h * 60 + m, days = all.slice(first), skip = days.filter(d => !held(d));
    lines.push('BEGIN:VEVENT', `UID:${c.id}-${s.id}@devamsizlik-takibi`, `DTSTAMP:${utc}`, `SEQUENCE:${Math.floor(stamp / 1000) % 1e9}`,
      `DTSTART;TZID=Europe/Istanbul:${at(days[0], begin)}`, `DTEND;TZID=Europe/Istanbul:${at(days[0], begin + s.hours * 60)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${CODES[s.day]};UNTIL=${end.replaceAll('-', '')}T205959Z`,
      ...(skip.length ? [`EXDATE;TZID=Europe/Istanbul:${skip.map(d => at(d, begin)).join(',')}`] : []),
      `SUMMARY:${text(c.name)}`, `DESCRIPTION:${text(`${TYPES[s.type]}, ${signsOf(s)} imza. Gitmediysen işaretle.${url ? ' ' + url : ''}`)}`,
      ...(url ? [`URL:${url}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(when === 'end' ? `${c.name} bitti. Gittin mi?` : when === 'before' ? `${c.name} 10 dakika sonra` : `${c.name} başlıyor`)}`, trigger, 'END:VALARM', 'END:VEVENT');
    count++;
  }
  return { count, ics: [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n' };
}
