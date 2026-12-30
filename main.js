import { mount } from './app.js';
import { localStore } from './store.js';
import { watchUpdates } from './pwa.js';

const root = document.getElementById('app');
// Açılışta hata olursa sayfa "açılıyor" yazısında takılı kalmasın. Kayıtlara dokunulmaz.
mount(root, { store: localStore }).catch(e => {
  console.error(e);
  root.innerHTML = '<p class="boot">Uygulama açılamadı. Kayıtların bu cihazda duruyor, silinmedi. Sayfayı yenile, sürerse tarayıcını güncelle.</p>';
});
watchUpdates(document.getElementById('update'));
