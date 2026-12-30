# Devam dokümanı

Son güncelleme: 30 Aralık 2026. Sürüm: 0.6.0.

Projenin bugünkü halini, kuralların nereden geldiğini ve bundan sonra ne yapılacağını anlatır. Kodla bu doküman çelişirse kod geçerlidir, dokümanı düzelt.

İçindekiler: [1 Amaç](#1-amaç-ve-kapsam) · [2 Durum](#2-bugünkü-durum) · [3 İş kuralları](#3-iş-kuralları) · [4 Veri modeli](#4-veri-modeli) · [5 Mimari](#5-mimari) · [6 Tasarım](#6-tasarım) · [7 Bilinen eksikler](#7-bilinen-eksikler) · [8 Yol haritası](#8-yol-haritası) · [9 Kulüp uygulaması](#9-kulüp-uygulaması) · [10 Açık kararlar](#10-açık-kararlar)

---

## 1. Amaç ve kapsam

Öğrenci şu soruya birkaç saniyede cevap alır: "Bu dersten kaç imza daha kaçırabilirim?"

**Kapsamda:** öğrencinin kendi kaydı, kalan hak hesabı, sınır uyarısı, program paylaşımı.

**Kapsam dışında:** hocanın yoklama alması, QR ile yoklama, okul sistemine (OBS) giriş ya da oradan veri çekme. Hocanın yoklama sistemi baştan ayrı bir proje sayıldı. OBS'ye bağlanmak kullanıcının okul şifresini istemek demektir, yapılmayacak.

**Uzun vade:** NÖHÜ Siber Güvenlik Kulübü uygulamasının ilk modülü olması. Uygulamayı kulüp üyeleri kullanacak, sonradan etkinlik gibi modüller eklenecek (bölüm 9).

## 2. Bugünkü durum

Çalışan özellikler:

- Hafta şeridi ve gün görünümü, "Gitmedim" (imza imza ayarlanır), o günkü imza sayısını değiştirme ve "Ders yapılmadı" işaretleri
- Ders başına kalan hak, blok göstergesi, duruma göre uyarı cümlesi, riskli dersin üstte sıralanması
- Teorik ve uygulama saatlerinin ayrı hesabı
- Derse özel sınır, teorik muafiyeti, uygulamadan önce kaçırılan saat girişi
- Dönem tarihleri, yüzdeler, ders yapılmayan günler
- Program kodu (devamsızlık içermez, metin) ve tam yedek (dosya ya da metin), son yedek tarihi
- Kalıcı silme ve üzerine yazma işlemlerinde onay, ayrıca son işlemi geri alma
- Dönem ortasında program değişikliği: geçmiş haftalar eski programa göre kalır
- Bütün günü tek dokunuşla "gitmedim" işaretleme
- Hazır güz ve bahar tarihleri, "Yeni döneme geç" akışı
- Ders hatırlatması: programı alarmlı takvim dosyası (`.ics`) olarak verir
- İlk açılışta üç adımlı başlangıç: tanıtım, dönem, dersler. Örnek veri yok
- Çakışan ders uyarısı, açık sekmeler arası eşitleme
- PWA: kurulabilir, çevrimdışı açılır, yeni sürümü haber verir

Henüz yapılmayanlar: `devamsizlik.nohusiber.com` adresinde yayın, gerçek telefonda kurulum denemesi, gerçek kullanıcı denemesi. Kod: [akerem16/devamsizlik-takibi](https://github.com/akerem16/devamsizlik-takibi).

Testler: `test/core.test.mjs` 31 hesap testi, `test/calendar.test.mjs` 4 takvim testi, `test/ui.test.js` 19 arayüz akışı. Hepsi bir sunucu üzerinden `test/index.html` açılarak çalışır, Node gerekmez. Arayüz dışındakiler Node varsa `npm test` ile de çalışır.

## 3. İş kuralları

### 3.1 Yönetmelik

Dayanak: NÖHÜ Ön Lisans ve Lisans Eğitim-Öğretim ve Sınav Yönetmeliği, Öğrenci İşleri sitesindeki [2017 birleştirilmiş metin](https://static.ohu.edu.tr/uniweb/media/portallar/oidb/sayfalar/2957/nrxd5csy.doc).

| Kural | Madde | Koddaki karşılığı |
| --- | --- | --- |
| Teorikte %30 geçilirse öğrenci devamsız sayılır | 17 | `term.pctT = 30` |
| Uygulamada %20 geçilirse öğrenci devamsız sayılır | 17 | `term.pctU = 20` |
| Tekrar alınan teorik derste, devam daha önce sağlandıysa zorunluluk yok | 17 | `course.exempt`, yalnız teoriği kapsar |
| Tekrar alınan uygulamada devam zorunlu | 17 | Muaf derste uygulama hesabı sürer |
| Sağlık raporu devam hesabında dikkate alınmaz | 17 | Ayrı "raporlu" işareti yok, metinle açıklanıyor |
| Devamsız öğrenci genel sınava giremez, notu NA olur | 17, 30 | Uyarı metni |

> 26 Şubat 2024 tarihli [değişiklik](https://www.resmigazete.gov.tr/eskiler/2024/02/20240226-8.htm) 24 Aralık 2026'da okundu: yalnız 26. maddenin birinci fıkrasının (h) bendini değiştiriyor, 17. maddeye dokunmuyor. Başka bir değişiklik olup olmadığı taranmadı. Tıp ve Diş Hekimliği fakültelerinin kendi yönetmelikleri var, bu değerler onlar için geçerli kabul edilmemeli.

### 3.2 Hesap

Birim imzadır. Ders saati arka planda aynı hesaptan geçer, çünkü yönetmelik saate bakar, hoca imza sayar.

```
toplam = dönem içindeki imzalar − tatil − yapılmayan dersler
hak    = aşağı yuvarla(toplam × yüzde / 100)
kalan  = hak − (önceden eksik + işaretlenen eksik imzalar)
```

- Aynı işlem ders saatiyle de yapılır, kalan saat kesin sığan imza sayısına çevrilir (en çok saat taşıyan imzadan başlayarak). **İkisinden düşük olan gösterilir.** Her saat bir imzaysa iki hesap aynıdır.
- Örnek: pazartesi 2, salı 3 saat, ikisinde de tek imza. İmzayla 28'den 8, saatle 70'ten 21 saat, 21 / 3 = 7. Gösterilen hak 7.
- `maybe`: saat hesabında kısa bir dersin imzası hâlâ sığabiliyor, bu yüzden cümle "aşabilirsin" der.
- Yönetmelik "geçerse" dediği için tam sınırda olmak kalmak değildir: kalan 0 `zero`, kalan −1 `over`.
- Yuvarlamada `1e-9` payı var. Kayan nokta hatası tam sayı çıkması gereken hakkı bir eksiltmesin diye duruyor, silme.
- Yönetmelik yüzdenin hangi toplam üzerinden alınacağını açıkça yazmıyor. Tatilleri düşmek hakkı azaltır, yani temkinli tercihtir. Kullanıcı Ayarlar bölümünden kapatabilir (`term.deduct`).
- `deduct` kapalıyken ara sınav haftası da toplama girer.

Örnek: haftada 3 saat teorik, pazartesi. 21 Eylül – 3 Ocak arası 15 pazartesi, biri ara sınav haftasında. 14 × 3 = 42 saat, %30'u 12,6, hak 12 saat.

### 3.3 Durum seviyeleri

| `level` | Koşul | Anlamı |
| --- | --- | --- |
| `over` | kalan < 0 | Sınır aşıldı |
| `zero` | kalan = 0 | Bir imza daha kaçırılırsa kalınır |
| `low` | kalan < haftalık imza | Bir hafta kaçırmak sınırı aşırır |
| `ok` | diğer | Rahat |
| `none` | sayılan imza 0 | Sınır hesaplanamaz, uyarı verilmez |
| `exempt` | muaf teorik | Zorunluluk yok |

`ahead`, bugünden sonra kalan imzadır, bugünün dersini içermez. `now`, bugün daha kaçırılabilecek imzadır. `now + ahead <= kalan` ise sınır aşılamaz ve ders "Dikkat" etiketi almaz.

### 3.4 Dönem varsayılanları

`core.js` içindeki `TERMS` listesinde. 2026-2027 güz: 21 Eylül 2026 – 3 Ocak 2027, ara sınavlar 7–15 Kasım, 29 Ekim ve 1 Ocak tatil.

- Başlangıç tarihi [Öğrenci İşleri duyurusundan](https://www.ohu.edu.tr/oidb/manset/47506).
- Ara sınav tarihleri ve finallerin 4 Ocak'ta başlaması [yerel haberden](https://nigdeanadoluhaber.com.tr/nigde-omer-halisdemir-universitesinde-egitim-basladi).
- 3 Ocak bitişi final başlangıcından çıkarıldı.
- 28 Ekim öğleden sonrası ve idari izinler ekli değil, kullanıcı ekler.
- Bahar: 15 Şubat – 13 Haziran 2027, ara sınavlar 10–18 Nisan. Aynı haberden, bitiş final başlangıcından (14 Haziran) çıkarıldı. Resmi takvim: [2026-2027 akademik takvimi](https://static.ohu.edu.tr/uniweb/media/portallar/oidb//sayfalar/2974/3lto31gb.pdf), henüz karşılaştırılmadı.
- Dini bayramlar [haber kaynağından](https://www.cnnturk.com/turkiye/2027-resmi-tatiller-takvimi-dini-bayramlar-resmi-tatil-gunler-ne-zaman-2027-ramazan-ve-kurban-bayrami-tarihleri-3447415): Ramazan 9–11 Mart, Kurban 16–19 Mayıs 2027. Yarım günlük arifeler ekli değil.
- Yeni dönem eklemek için `TERMS` listesine bir satır yeterli.

## 4. Veri modeli

`localStorage` anahtarı: `devamsizlik.v1`

```js
{
  v: 1,
  ready: true,                   // başlangıç adımları bitti mi
  backup: null,                  // son yedeğin tarihi
  term: {
    start: '2026-09-21', end: '2027-01-03',
    pctT: 30, pctU: 20, deduct: true,
    breaks: [{ id, name, from, to }]          // iki uç dahil
  },
  courses: [{
    id, name,
    exempt: false,                            // teorik muafiyeti
    pctT: null, pctU: null,                   // null = dönem ayarı
    priorT: 0, priorU: 0,                     // uygulamadan önce eksik imza
    slots: [{ id, day, start: '09:00', hours: 2, signs: 1, type: 'T', from, to }]
  }],
  marks: [
    { c: courseId, s: slotId, d: '2026-10-05', t: 'T', miss: 1, n: 1, h: 2 },
    { c: courseId, s: slotId, d: '2026-12-09', t: 'T', off: true }
  ]
}
```

- `day`: 0 Pazartesi, 6 Pazar. JavaScript'in `getDay()` değeriyle aynı değil, `dow()` kullan.
- `type`: `T` teorik, `U` uygulama.
- `signs`: o derste atılan imza. Yalnız `hours` değerinden farklıysa yazılır, yoksa her saat bir imza sayılır (`signsOf`). Bu yüzden eski kayıtlar aynen geçerlidir.
- İşarette `miss` eksik imza, `n` o güne özel imza sayısı, `h` eksiğin ders saati karşılığıdır. `h` yalnız `miss` değerinden farklıysa yazılır ve ders satırı silinirse kullanılır.
- `hours`: ders saati, 60 dakika değil. Yalnız çakışma kontrolü bir ders saatini 60 dakika sayar.
- `slot.from` / `slot.to`: isteğe bağlı, iki uç dahil. Yalnız program dönem ortasında değiştiyse bulunur. `to` olan satır geçmiştir: hesaba girer, formda ve program kodunda görünmez (`liveSlots`). Alanlar isteğe bağlı olduğu için `v` 1 kaldı, eski kayıtlar aynen açılır.
- Bir (ders, saat, gün) üçlüsü için en fazla bir işaret bulunur. `miss` ve `off` birlikte olmaz.
- İşaretlenmemiş ders gidilmiş sayılır.
- Haftalık ders satırı (`slot`) silinse de eski `miss` kaydı sayılmaya devam eder. Bu bilerek böyle, veri kaybını önler. İşaretteki `t` alanı bunun için var.

### Program kodu

Kişisel bilgi içermez. İçe alınırken kimlikler yeniden üretilir.

```json
{"kind":"program","courses":[{"name":"Fizik I","pctT":null,"pctU":null,"slots":[{"day":1,"start":"13:00","hours":3,"type":"T"},{"day":2,"start":"13:00","hours":2,"type":"U"}]}]}
```

Ekran görüntüsünden program aktarmak için ayrı özellik yazmadan bugün de işleyen yol: ders programının görüntüsünü bir yapay zeka sohbetine verip aşağıdaki metinle kod istemek ve çıkan kodu Ayarlar bölümüne yapıştırmak. Sonuç gözle kontrol edilmeli.

```
Bu ders programını şu JSON biçimine çevir, yalnız JSON döndür:
{"kind":"program","courses":[{"name":"...","slots":[{"day":0,"start":"09:00","hours":2,"type":"T"}]}]}
day: 0 Pazartesi ... 6 Pazar. hours: art arda gelen ders saati sayısı. Blok derste tek imza atılıyorsa "signs":1 ekle. type: T teorik, U uygulama/laboratuvar.
Okuyamadığın bir hücre varsa uydurma, JSON'dan sonra belirt.
```

Aynı adlı dersler varsa uygulama yalnız yenileri eklemeyi önerir. Yedek `{"kind":"backup", ...durum}` biçimindedir, onaydan sonra mevcut verinin yerine geçer.

## 5. Mimari

```
index.html ─ mount(root, { store })
                │
             app.js ── çizim, olaylar, pencereler
              │   │
        core.js   store.js
   hesap ve model   load / save / watch / persist
```

`pwa.js` service worker kaydını ve "Yeni sürüm hazır" çubuğunu yönetir, yalnız `index.html` kullanır.

- **Çizim:** `render()` görünümü baştan yazar, odak `id` üzerinden geri verilir. Her etkileşimli öğenin sabit bir `id` değeri olmalı.
- **Olaylar:** `root` üzerinde tek dinleyici, `data-a` özniteliği `act` nesnesindeki işlevi seçer.
- **Kayıt:** `commit(yeniDurum, mesaj)` durumu değiştirir, çizer, kaydeder ve geri alma bildirimi gösterir. Mesaj verilmezse bildirim çıkmaz.
- **Geri alma:** önceki durumun tamamı tutulur, yalnız son işlem için.
- **Pencereler:** tek `<dialog>` ders ayrıntısı ve formu arasında paylaşılır. `openId` açık ayrıntıyı, `draft` düzenlenen dersi tutar.
- **Onay:** `ask(başlık, metin, düğmeler)` aynı pencereyi kullanır, tarayıcının `confirm` kutusu kullanılmaz.
- **Sökme:** `mount()` `{ unmount }` döndürür. Bütün dinleyiciler tek `AbortController` ile kalkar.
- **Biçim:** `style.css` kuralları `.dv` altındadır, `mount` bu sınıfı kapsayıcıya ekler.
- **Tarih:** `mount` içine `now` verilerek test edilebilir.
- **Geniş ekran:** 900 px üstünde Bugün ve Dersler yan yana görünür.
- **Hız:** 10 ders için bütün durum hesabı yaklaşık 2 ms. Önbellek eklemeye gerek yok.

Vanilla JS seçilme nedeni: tek ekranlık iş, sıfır kurulum, ücretsiz statik barındırma. Kulüp uygulaması bir çatıyla yazılırsa `core.js` aynen taşınır, `app.js` yeniden yazılabilir.

## 6. Tasarım

Kulübün görsel standardı: siyah zemin, kırmızı `#E30A17`, Space Grotesk. Siyah üstünde kırmızı metin için daha açık `--redtext` (`#FF5A62`) kullanılır, çünkü ana kırmızı küçük metinde zor okunur.

Ana görsel öğe hak bloklarıdır: her blok bir imzalık hak, kırmızı kullanılmış, beyaz kalan. İçerik siyah zemin üstünde ince çerçeveli koyu kartlarda durur. Kırmızı yalnız devamsızlık, sınır uyarısı ve ana eylem içindir, seçili öğe beyazdır. Riskli ders kısa bir etiket (`Dikkat`, `Hakkın bitti`, `Sınır aşıldı`) ve gerekirse sol kırmızı çizgi alır. Yeni ekranlarda da bu dil korunmalı: düz köşe, gölge yok, renk geçişi yok, emoji yok.

Metinler kısa ve doğrudan. Uyarılar ne olacağını söyler ("Bir hafta kaçırırsan sınırı aşarsın"), korkutmaz ve ders kaçırmayı özendirmez.

## 7. Bilinen eksikler

0.2.0'da B1–B12'nin tamamı ve belgede olmayan şu hatalar düzeltildi: elle eklenen ikinci dersin birincinin yerine geçmesi (`id()` tanımsız değeri `"undefined"` kimliği sayıyordu), türü değişen dersin sahte "sınırı aştın" göstermesi, saati azaltılan derste "3 / 2 saat" kalması, 60 dersten fazlasının sessizce silinmesi.

| # | Sorun | Öncelik | Not |
| --- | --- | --- | --- |
| E1 | Gerçek telefonda kurulum denenmedi | Yüksek | Çevrimdışı açılış ve güncelleme masaüstü Edge'de doğrulandı |
| E2 | iOS'ta kurulu uygulamada dosya indirme denenmedi | Orta | Olmazsa "Yedeği kopyala" var |
| E3 | Eklenmiş tatil düzenlenemiyor | Düşük | Silip yeniden eklenir |
| E4 | Takvim dosyası gerçek telefonda denenmedi | Yüksek | Bazı takvimler, özellikle Google Takvim, dosyadaki alarm yerine kendi varsayılan bildirimini kullanabilir |

## 8. Yol haritası

Sıra önemli: yayın ve gerçek kullanım, yeni özellikten önce gelir.

### M0. Yayın

Cloudflare'de `devamsizlik` adlı Worker depoya bağlı. `main` dalına gönderilen her commit kendiliğinden yayınlanır.

- Build command boş, Deploy command `npx wrangler deploy`, Root directory `/`, Production branch `main`.
- `wrangler.jsonc` yayını tanımlar, `name` Worker adıyla aynı kalmalı. `.assetsignore` siteye çıkmayacak dosyaları listeler.
- Derleme "build token has been deleted or rolled" derse: Settings > Builds > API token > Create new token, sonra Retry build.
- Adres: Domains bölümünden `devamsizlik.nohusiber.com` özel alan adı olarak eklenir.
- `*.workers.dev` adresini kimseyle paylaşma, orada girilen kayıt asıl adrese taşınmaz.

Yayından sonra: adres açılıyor mu, `/index.html` ana sayfaya yönleniyor mu, güvenlik başlıkları geliyor mu, Android ve iPhone'da kurulum, uçak modunda açılış, yedek ve takvim dosyası.

**Kabul:** HTTPS adresinden ana ekrana kuruluyor, çevrimdışı açılıyor, uygulama kapanıp açılınca kayıt duruyor.

### M1. Sağlamlaştırma (kod tamam)

Kalan: kendi derslerinle en az bir hafta kullan, takılınan yerleri buraya yaz.

### M2. Bahar dönemi (kod tamam)

Kalan: bahar tarihlerini okulun resmi akademik takviminden teyit et.

### M3. Günlük kullanımı kolaylaştıranlar

- Telafi dersi: haftalık programda olmayan tek seferlik oturum. Toplama eklenir.
- Birden fazla günü tek işlemle işaretleme ("bu hafta yoktum"). Tek gün için var.
- Program kodunu bağlantı olarak paylaşma: `#program-...`. Veri adresin `#` sonrasında kalır, sunucuya gitmez.
- Uygulamanın kendi bildirimi (web push). Takvim dosyası (`calendar.js`) hazır, bölüm 7'deki E4'e bak. Kapalı bir PWA belirli saatte kendi kendine bildirim gösteremez, her dakika çalışan küçük bir sunucu görevi gerekir. Sunucuya yalnız bildirim adresi ve ders saatleri gider, devamsızlık kaydı gitmez. iPhone'da uygulamanın ana ekrana kurulmuş olması şarttır.

### M4. Modül haline getirme

- `unmount()` ve daraltılmış biçim hazır.
- Ayrı bir deneme sayfasında başka biçimli bir uygulamanın içinde çalıştırılır.

**Kabul:** modül iki kez açılıp kapanınca olay kaçağı olmaz, dış sayfanın biçimi değişmez.

### M5. Kulüp uygulaması

Bölüm 9.

## 9. Kulüp uygulaması

Bugün ortada bir kulüp uygulaması yok, bu bölüm öneridir.

### 9.1 Yapı

```
kulup-app/
  shell/           giriş, gezinme, ortak biçim
  modules/
    devamsizlik/   bu proje
    etkinlik/      takvim, kayıt, katılım
    duyuru/
```

Her modül aynı küçük sözleşmeye uyar: `{ id, title, access: 'public' | 'member', mount(root, ctx) }`. `ctx` içinde üye bilgisi, depolama ve gezinme bulunur. Modüller birbirini doğrudan çağırmaz.

### 9.2 Üyelik

- İstemcide yapılan "üye mi" kontrolü atlatılabilir. Gerçek kısıt, sayfayı ya da veriyi veren tarafta uygulanır.
- Üyelik listesi ön yüz koduna ya da depoya konmaz.
- Kendi şifre sistemini yazma. Hazır bir giriş hizmetiyle e-postaya tek kullanımlık bağlantı yeterli. Ücretsiz kotalar seçim sırasında kontrol edilmeli, kulüp yaklaşık 283 üyeli.
- En az iki rol gerekir: üye ve yönetici. Yetki kuralları veritabanında uygulanır, yalnız arayüzde değil.

### 9.3 Kişisel veri

- Devamsızlık kaydı cihazda kalır. Kulübün üyelerin devamsızlığını bilmesi için bir neden yok, sunucuya taşınması ayrı bir karardır.
- Cihazlar arası eşitleme istenirse içerik cihazda şifrelenip gönderilmeli, kulüp okuyamamalı.
- Üyelik için yalnız gerekli alanlar toplanır. Aydınlatma metni, hesap silme yolu ve yönetim devrinde erişimlerin kime geçeceği baştan yazılır. KVKK tarafını danışman hocaya ve okula sor.
- Okul adı ve logosunun kullanımı için onay alınır. Uygulama okulun resmi uygulaması gibi görünmemeli.

### 9.4 Etkinlik modülü, ilk sürüm

Kapsam: etkinlik listesi, ayrıntı, kayıt ol / vazgeç, kontenjan, yöneticinin ekleme ve düzenlemesi. Katılım belgesi, QR ile giriş ve puan sistemi sonraya kalır.

```
members(id, email, name, role, joined_at)
events(id, title, body, starts_at, ends_at, place, capacity, status)
registrations(event_id, member_id, created_at, cancelled_at)   -- (event_id, member_id) tekil
```

Kontenjan kontrolü veritabanında tek işlem içinde yapılır. Aynı anda gelen iki kayıt kontenjanı aşmamalı.

## 10. Açık kararlar

| # | Karar | Seçenekler | Öneri |
| --- | --- | --- | --- |
| K1 | Devamsızlık modülü kimlere açık | Yalnız üyeler / herkese açık, etkinlik ve duyurular üyelere | Herkese açık. İlk düşünce üyelere özeldi, henüz kesinleşmedi |
| K2 | Barındırma | **Karar verildi** | Cloudflare Workers, statik dosya |
| K3 | Adres | **Karar verildi** | `devamsizlik.nohusiber.com` |
| K4 | Depo | **Karar verildi** | Açık, GitHub |
| K5 | Lisans | MIT / GPL / belirtilmemiş | Depo açık olacaksa seçilmeli |
| K6 | Kulüp uygulamasının teknolojisi | Vanilla modüller / bir çatı | M4 bitince, ekipte kim çalışacaksa onun bildiğine göre |
| K7 | Giriş ve veritabanı hizmeti | Seçilmedi | M5'te güncel kotalara bakarak |

K3'ün nedeni: `localStorage` alan adına bağlıdır. Kullanıcılar bir adreste kayıt girdikten sonra adres değişirse herkes yedeğini elle taşımak zorunda kalır.
