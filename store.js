// Depolama arayüzü: load() → durum | null, save(durum). watch ve persist isteğe bağlı.
// Kulüp uygulamasında yalnız bu dosyanın yerine başka bir sürüm verilir, gerisi değişmez.
const KEY = 'devamsizlik.v1';
let asked = false;
export const localStore = {
  async load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); return JSON.parse(raw); } catch {
      // Okunamayan kaydın üzerine yazılmasın, kurtarılabilsin.
      try { if (raw) localStorage.setItem(KEY + '.bozuk', raw); } catch {}
      return null;
    }
  },
  async save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; } },
  /** Başka sekmedeki kayıtları bildirir, dinlemeyi bırakan işlevi döndürür. */
  watch(fn) {
    const h = e => { if (e.key !== KEY || !e.newValue) return; try { fn(JSON.parse(e.newValue)); } catch {} };
    addEventListener('storage', h); return () => removeEventListener('storage', h);
  },
  /** Tarayıcıdan veriyi yer açmak için silmemesini ister. */
  persist() { if (asked) return; asked = true; navigator.storage?.persist?.().catch(() => {}); },
};
