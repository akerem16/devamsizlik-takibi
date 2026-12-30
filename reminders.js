// Bildirim saatlerini hesaplar. DOM yok, ağ yok.
import { sessions } from './core.js';

/** Kalan derslerin hatırlatma anları: [{ at: dakika (1970'ten beri), name }]. Türkiye saati sabit +03. */
export function reminders(state, now, when = 'before') {
  const map = new Map();
  for (const c of state.courses) for (const x of sessions(c, state)) {
    if (x.brk || x.off || x.miss) continue; // zaten gitmeyeceğini işaretlediyse hatırlatma
    const [y, mo, d] = x.date.split('-').map(Number), [h, m] = x.slot.start.split(':').map(Number);
    const at = Date.UTC(y, mo - 1, d, h, m) / 60000 - 180 + { start: 0, before: -10, end: x.slot.hours * 60 }[when];
    if (at > now) map.set(at, [...(map.get(at) || []), `${c.name}, ${x.slot.start}`]);
  }
  return [...map].sort((a, b) => a[0] - b[0]).slice(0, 600).map(([at, n]) => ({ at, name: n.join(' ve ') }));
}
