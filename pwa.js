// Service worker kaydı ve "yeni sürüm hazır" bildirimi. Modül olarak gömülürken gerekmez.
export async function watchUpdates(bar) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let reg; try { reg = await sw.register('sw.js'); } catch { return; }
  const show = () => { if (reg.waiting && sw.controller) bar.hidden = false; };
  const track = w => w?.addEventListener('statechange', show);
  let asked = false;
  bar.querySelector('button').onclick = () => { asked = true; reg.waiting?.postMessage('gec'); };
  sw.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  reg.addEventListener('updatefound', () => track(reg.installing));
  track(reg.installing); show();
  // Tarayıcının kendi denetimini bekleme: açılışta ve uygulamaya dönünce sor.
  const check = () => { if (!document.hidden) reg.update().then(show, () => {}); };
  if (sw.controller) check();
  document.addEventListener('visibilitychange', check);
}
