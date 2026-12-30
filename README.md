# Devamsızlık takibi

Öğrencinin kendi devamsızlığını imza sayısıyla tuttuğu, çevrimdışı çalışan PWA. Bağımlılık ve derleme adımı yok. Ders ve devamsızlık kayıtları yalnız kullanıcının tarayıcısında durur. Ders bildirimi isteğe bağlıdır: açan kullanıcının bildirim adresi ve hatırlatma saatleri sunucuda tutulur, ders adı gitmez.

## Çalıştırma

```sh
python -m http.server 8000
```

Uygulama `http://localhost:8000`, testler `http://localhost:8000/test/index.html` adresinde. Testler gerçek kayda dokunmaz. Node varsa hesap testleri `npm test` ile de çalışır.

ES modülleri kullandığı için `index.html` dosyasını çift tıklayarak açmak çalışmaz, bir sunucu gerekir.

## Yayınlama

Adres `devamsizlik.nohusiber.com`, Cloudflare Workers `main` dalını derleme adımı olmadan yayınlar (adımlar `DEVAM.md`, M0). `_headers` güvenlik ve önbellek başlıklarını taşır. HTTPS üzerinden açılınca telefonda "Ana ekrana ekle" ile kurulur. Her yeni sürümde `sw.js` içindeki `CACHE` adını artır, yoksa kullanıcılar eski sürümü görmeye devam eder. Ad değişince uygulama "Yeni sürüm hazır" der. Yeni eklenen dosyayı `FILES` listesine de yaz.

## Dosyalar

| Dosya | Görevi |
| --- | --- |
| `core.js` | Hesap, veri modeli, içe ve dışa aktarma. DOM kullanmaz. |
| `reminders.js` | Bildirim saatlerini hesaplar. |
| `store.js` | Depolama arayüzü: `load()`, `save(state)`, isteğe bağlı `watch(fn)` ve `persist()`. |
| `app.js` | Arayüz. `mount(root, { store })` ile herhangi bir kapsayıcıya bağlanır. |
| `main.js` | Sayfayı başlatır. |
| `push.js`, `server/` | Ders bildirimi: cihaz tarafı ve Cloudflare Worker. |
| `pwa.js`, `sw.js`, `manifest.json` | Çevrimdışı çalışma, kurulum, güncelleme bildirimi. |
| `test/` | Hesap ve arayüz testleri. |

## Kulüp uygulamasına ekleme

```js
import { mount } from './devamsizlik/app.js';
import { localStore } from './devamsizlik/store.js';

const app = await mount(document.querySelector('#devamsizlik'), { store: localStore });
// sayfadan ayrılırken: app.unmount()
```

`style.css` kuralları yalnız uygulamanın kapsayıcısını (`.dv`) etkiler.

Üyelik kontrolü istemci tarafında yapılırsa atlatılabilir. Gerçekten üyelere özel olacaksa giriş kontrolü sayfayı sunan tarafta yapılmalı. Devamsızlık verisi cihazda kaldığı sürece kulüp yalnız üyelik bilgisini işler.

## Hesap

Hak = aşağı yuvarla(dönemdeki imza sayısı × yüzde). Aynı hesap ders saatiyle de yapılır, düşük çıkan gösterilir. Teorik ve uygulama ayrı hesaplanır, varsayılan %30 ve %20. Tatiller ve yapılmayan dersler toplamdan düşülür, bu davranış Ayarlar bölümünden kapatılabilir.

Dayanak: NÖHÜ Ön Lisans ve Lisans Eğitim-Öğretim ve Sınav Yönetmeliği, madde 17 (Öğrenci İşleri'ndeki 2017 birleştirilmiş metni). 26 Şubat 2024 değişikliği bu maddeye dokunmuyor.

Yazı tipi: Space Grotesk, SIL Open Font License (`fonts/LICENSE.txt`).
