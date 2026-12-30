import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import { calendar, fold } from '../calendar.js';

const stamp = new Date('2026-10-01T08:00:00Z');
const mk = (slot = {}) => { const s = C.emptyState(); s.courses = [C.cleanCourse({ id: 'x', name: 'Fizik; I, A', slots: [{ id: 'a', day: 3, start: '13:30', hours: 3, type: 'T', ...slot }] })]; return s; };
const plain = s => s.replace(/\r\n /g, '');

test('takvim: haftalık ders, alarm ve tatiller', () => {
  const r = calendar(mk(), '2026-10-01', { stamp }), t = plain(r.ics);
  assert.equal(r.count, 1);
  assert.ok(t.includes('DTSTART;TZID=Europe/Istanbul:20261001T133000')); assert.ok(t.includes('DTEND;TZID=Europe/Istanbul:20261001T163000'));
  assert.ok(t.includes('RRULE:FREQ=WEEKLY;BYDAY=TH;UNTIL=20270103T205959Z'));
  assert.ok(t.includes('EXDATE;TZID=Europe/Istanbul:20261029T133000,20261112T133000\r\n')); // bayram ve ara sınav
  assert.ok(t.includes('SUMMARY:Fizik\\; I\\, A')); assert.ok(t.includes('TRIGGER:PT0S'));
});
test('takvim: ilk gün tatilse sonraki haftadan başlar, yapılmayan gün atlanır', () => {
  let s = mk(); const [c] = s.courses; s = C.setMark(s, c, c.slots[0], '2026-11-19', { off: true });
  const t = plain(calendar(s, '2026-11-08', { stamp, when: 'end' }).ics);
  assert.ok(t.includes(':20261126T133000')); assert.ok(!t.includes('EXDATE')); assert.ok(t.includes('TRIGGER;RELATED=END:PT0S'));
});
test('takvim: dönem bittiyse ya da ders yoksa boş', () => {
  assert.equal(calendar(mk(), '2027-01-05', { stamp }).count, 0); assert.equal(calendar(C.emptyState(), '2026-10-01', { stamp }).count, 0);
});
test('takvim: gece yarısını geçen ders ve satır uzunluğu', () => {
  const s = mk({ start: '23:00', hours: 2 }); s.courses[0].name = 'Çğşöü'.repeat(16);
  const r = calendar(s, '2026-10-01', { stamp }).ics; assert.ok(r.includes('20261002T010000'));
  for (const l of r.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75);
  assert.equal(fold('ş'.repeat(90)).replace(/\r\n /g, ''), 'ş'.repeat(90));
});
