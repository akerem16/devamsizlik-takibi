// Testler için dolu bir örnek dönem.
import { cleanCourse, emptyState } from '../core.js';

export function sampleState() {
  const s = emptyState();
  const slot = (id, day, start, hours, type = 'T') => ({ id, day, start, hours, type });
  s.ready = true;
  s.courses = [
    { id: 'o1', name: 'Matematik I', slots: [slot('a', 0, '09:00', 2), slot('b', 2, '10:00', 2)] },
    { id: 'o2', name: 'Fizik I', slots: [slot('a', 1, '13:00', 3), slot('b', 2, '13:00', 2, 'U')] },
    { id: 'o3', name: 'Veri Yapıları', slots: [slot('a', 2, '15:00', 3), slot('b', 3, '10:00', 2, 'U')] },
    { id: 'o4', name: 'Lineer Cebir', slots: [slot('a', 4, '10:00', 3)] },
    { id: 'o5', name: 'Diferansiyel Denklemler', exempt: true, slots: [slot('a', 3, '13:00', 4)] },
  ].map(cleanCourse);
  const m = (c, sl, d, t, miss) => ({ c, s: sl, d, t, miss });
  s.marks = [
    m('o1', 'a', '2026-10-05', 'T', 2), m('o1', 'b', '2026-10-21', 'T', 2), m('o1', 'a', '2026-11-30', 'T', 1),
    m('o2', 'b', '2026-10-07', 'U', 2), m('o2', 'b', '2026-12-02', 'U', 2), m('o2', 'a', '2026-10-13', 'T', 3),
    m('o3', 'a', '2026-10-14', 'T', 3), m('o3', 'b', '2026-11-19', 'U', 2),
    m('o4', 'a', '2026-10-02', 'T', 3), m('o4', 'a', '2026-10-23', 'T', 3), m('o4', 'a', '2026-11-27', 'T', 3), m('o4', 'a', '2026-12-11', 'T', 3),
    { c: 'o1', s: 'b', d: '2026-12-09', t: 'T', off: true },
  ];
  return s;
}
