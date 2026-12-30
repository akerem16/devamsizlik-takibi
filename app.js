import * as C from './core.js';
import { reminders } from './reminders.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (s, o = { day: 'numeric', month: 'long' }) => C.parse(s).toLocaleDateString('tr-TR', o);
const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
const FULL = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

const icon = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${d}"/></svg>`;
const TABS = [
  ['bugun', 'Bugün', icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4')],
  ['dersler', 'Dersler', icon('M4 6h16M4 12h16M4 18h10')],
  ['donem', 'Ayarlar', icon('M4 7h9M17 7h3M13 4v6h4V4zM4 17h3M11 17h9M7 14v6h4v-6z')],
];
const TAG = { over: 'Sınır aşıldı', zero: 'Hakkın bitti', low: 'Dikkat' };

const mounted = new WeakMap();

/**
 * root: herhangi bir kapsayıcı · store: { load(), save(state), watch?(fn), persist?() } · now: test için tarih üretici
 * push: isteğe bağlı bildirim, push.js'teki webPush ile aynı arayüz
 * { unmount } döndürür. Aynı kapsayıcıya ikinci kez bağlanırsa öncekini kaldırır.
 */
export async function mount(root, { store, push = null, now = () => new Date() }) {
  mounted.get(root)?.();
  const life = new AbortController(), on = { signal: life.signal };
  let unwatch = null;
  const unmount = () => {
    if (life.signal.aborted) return;
    life.abort(); clearTimeout(timer); clearTimeout(syncT); unwatch?.(); mounted.delete(root);
    root.replaceChildren(); root.classList.remove('dv');
  };
  mounted.set(root, unmount);

  const today = () => C.iso(now());
  let view = 'bugun', day = today(), undo = null, draft = null, openId = null, answers = [], step = 1, timer, syncT, P = null;
  const saved = await store.load();
  if (life.signal.aborted) return { unmount };
  let S = saved ? C.clean(saved) : C.emptyState(C.termFor(today()));
  if (S.courses.length) step = 3; // başlangıç yarıda kaldıysa derslerden sürer

  root.classList.add('dv');
  root.innerHTML = `<div class="shell"><header class="top"><h1>Devamsızlık takibi</h1><nav class="tabs" aria-label="Bölümler"></nav><span id="dv-week"></span></header><div id="dv-main"></div></div>
    <dialog id="dv-dlg" aria-labelledby="dv-title"></dialog><div class="toast" id="dv-toast" role="status" hidden></div>`;
  const $ = q => root.querySelector(q);
  const dlg = $('#dv-dlg'), toastEl = $('#dv-toast');

  async function commit(next, msg) {
    const prev = S; S = next; render();
    const ok = await store.save(S);
    if (ok === false) return toast('Bu tarayıcı kayda izin vermiyor. Veriler sayfa kapanınca silinir.');
    if (S.courses.length) store.persist?.();
    syncSoon();
    if (msg) toast(msg, prev); else toastEl.hidden = true;
  }
  // ---- bildirim
  const WHEN = { before: 'Dersten 10 dakika önce', start: 'Ders başlarken', end: 'Ders bitince, işaretlemek için' };
  const plan = () => reminders(S, Math.floor(now() / 60000), P.when);
  // Değişiklikler toplu gitsin. Ulaşılamazsa sonraki açılışta ya da değişiklikte yeniden denenir.
  const syncSoon = (ms = 1500) => { clearTimeout(syncT); if (P?.state === 'on') syncT = setTimeout(() => push.sync(P.when, plan()).catch(() => {}), ms); };
  const whenBox = id => `<label class="f" for="${id}"><span class="lab">Ne zaman hatırlatsın</span><select id="${id}">${Object.entries(WHEN).map(([k, l]) => `<option value="${k}" ${k === P?.when ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  function pushBox() {
    if (P.state === 'install') return '<p class="hint">iPhone\'da bildirim için uygulamayı ana ekrana ekle: Safari\'de Paylaş, sonra Ana Ekrana Ekle. Ardından uygulamayı ana ekrandan açıp buraya dön.</p>';
    if (P.state === 'none') return '<p class="hint">Bu tarayıcı bildirimi desteklemiyor. Uygulamayı Chrome, Edge, Firefox ya da Safari ile aç.</p>';
    if (P.state === 'denied') return '<p class="hint">Bildirim izni kapalı. Telefonunun ya da tarayıcının ayarlarından bu site için bildirime izin ver, sonra uygulamayı yeniden aç.</p>';
    if (P.state === 'on') return `<p class="hint gap"><b>Açık.</b> Ders saatlerinde bu cihaza bildirim gelir.</p>${whenBox('dv-pwhen')}<p class="gap"><button class="btn ghost" data-a="pushoff" id="dv-poff">Bildirimleri kapat</button></p>`;
    return '<p class="hint gap">Ders saatinde bu cihaza bildirim gelir, uygulama kapalıyken de.</p><button class="btn" data-a="pushask" id="dv-pask">Bildirimleri aç</button>';
  }

  function toast(msg, prev = null) {
    undo = prev; clearTimeout(timer);
    toastEl.innerHTML = `<span>${esc(msg)}</span>${prev ? '<button class="link" data-a="undo">Geri al</button>' : ''}`;
    (dlg.open ? dlg : root).append(toastEl);
    toastEl.hidden = false; timer = setTimeout(() => { toastEl.hidden = true; }, 8000);
  }

  // ---- parçalar
  const blocks = (x, big = '') => `<span class="blocks ${big}" aria-hidden="true">${Array.from({ length: Math.max(x.limit, 1) }, (_, i) => `<i class="${i < x.used || !x.limit ? 'u' : ''}"></i>`).join('')}</span>`;
  const leftText = x => x.level === 'none' ? '<b>Sınır hesaplanamıyor</b>' : x.level === 'over' ? `<b>Sınırı ${-x.left} imza aştın</b>` : x.level === 'zero' ? '<b>Hakkın bitti</b>' : `<b>${x.left} imza hakkın kaldı</b>`;
  const num = n => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  function advice(x) {
    if (x.level === 'none') return `Bu dönemde sayılan ders yok${x.used ? `, ${x.used} eksik imza kayıtlı` : ''}.`;
    if (x.level === 'over') return `Hakkın ${x.limit} imzaydı, ${x.used} imzan eksik. Hocanla görüş.`;
    if (x.level === 'zero' && x.now + x.ahead) return x.maybe ? 'Bir imza daha kaçırırsan sınırı aşabilirsin.' : 'Bir imza daha kaçırırsan devamsızlıktan kalırsın.';
    if (x.now > x.left) return 'Bugünkü dersi kaçırırsan sınırı aşarsın.';
    if (!x.ahead) return 'Bugünden sonra ders kalmadı.';
    if (x.ahead <= x.left) return `Bugünden sonra ${x.ahead} imza var, hepsini kaçırsan da sınırı aşmazsın.`;
    if (x.level === 'low') return `Bir hafta (${x.weekly} imza) kaçırırsan sınırı aşarsın.`;
    const w = Math.floor(x.left / x.weekly);
    return x.weekly ? `En fazla ${w} hafta daha kaçırabilirsin.` : '';
  }

  /** Kalan derslerin hepsi kaçırılsa bile sınır aşılmıyorsa uyarı gösterilmez. */
  const risky = x => !!x && C.RANK[x.level] < C.RANK.ok && !(x.level === 'low' && x.now + x.ahead <= x.left);
  const tag = x => risky(x) ? `<span class="tag ${x.level}">${TAG[x.level]}</span>` : '';

  function dayView() {
    const mon = C.monday(day), list = C.daySessions(S, day), brk = C.breakOn(S, day), t = today();
    const strip = C.DAYS.map((n, i) => {
      const d = C.add(mon, i), s = C.daySessions(S, d);
      const cls = [s.some(x => x.miss) ? 'hit' : s.some(x => !x.brk) ? 'has' : '', d === t ? 'today' : ''].join(' ');
      return `<button id="dv-d${i}" class="${cls}" data-a="day" data-d="${d}" aria-pressed="${d === day}" aria-label="${esc(fmt(d, LONG))}${s.length ? `, ${s.length} ders` : ''}">${n}<b>${C.parse(d).getDate()}</b><i></i></button>`;
    }).join('');
    const body = !S.courses.length
      ? `<p class="sub">Haftalık programını bir kez gir, sonra yalnız gitmediğin dersleri işaretle.</p><p style="margin-top:18px"><button class="btn red" id="dv-first" data-a="new">İlk dersini ekle</button></p>`
      : day < S.term.start ? `<p class="sub">Dönem ${esc(fmt(S.term.start))} günü başlıyor. O zamana kadar yapman gereken bir şey yok.</p><p style="margin-top:14px"><button class="btn ghost" id="dv-first-week" data-a="day" data-d="${S.term.start}">İlk haftaya bak</button></p>`
      : !C.inTerm(S, day) ? '<p class="sub">Bu gün dönemin dışında kalıyor. Tarihleri Ayarlar bölümünden değiştirebilirsin.</p>'
      : brk ? `<p class="sub">${esc(brk.name)}. ${S.term.deduct ? 'Bu günün dersleri hesaba katılmıyor.' : 'Bu gün ders yok.'}${C.missesIn(S, day, day).length ? ' Bu güne ait devamsızlık kaydın sayılmaya devam ediyor, ders sayfasından silebilirsin.' : ''}</p>`
      : !list.length ? '<p class="sub">Bu gün için programında ders yok.</p>'
      : `<p class="sub">${list.length} ders, ${list.reduce((n, x) => n + (x.off || x.brk ? 0 : x.signs), 0)} imza. İşaretlemediğin derse gitmiş sayılırsın.</p><div class="cards">${list.map(sessRow).join('')}</div>`
        + (list.length > 1 && list.some(x => !x.off && !x.miss && !x.brk) ? '<button class="btn ghost wide" id="dv-all" data-a="allmiss">Bu gün hiçbir derse gitmedim</button>' : '');
    return `<section class="view"><div class="week"><button class="nav" id="dv-prev" data-a="day" data-d="${C.add(day, -7)}" aria-label="Önceki hafta">‹</button>${strip}<button class="nav" id="dv-next" data-a="day" data-d="${C.add(day, 7)}" aria-label="Sonraki hafta">›</button></div>
      <div class="head"><h2>${esc(fmt(day, LONG))}</h2>${day !== t ? `<button class="link" id="dv-today" data-a="day" data-d="${t}">Bugüne dön</button>` : ''}</div>${body}</section>`;
  }
  function sessRow(x, i) {
    const s = C.status(x.course, S, today()).find(y => y.type === x.slot.type), h = x.signs;
    const k = `data-c="${esc(x.course.id)}" data-s="${esc(x.slot.id)}"`;
    if (x.brk && !x.miss) return `<article class="card sess dim"><div class="line"><time>${x.slot.start}</time><div class="grow"><h3>${esc(x.course.name)}</h3><p class="meta">${esc(x.brk.name)}. Bu ders yapılmıyor.</p></div></div></article>`;
    const went = !x.miss && !x.off && x.date <= today();
    const seg = (id, a, on, label, cls = '') => `<button class="${cls}" id="dv-${id}${i}" data-a="${a}" ${k} aria-pressed="${on}">${label}</button>`;
    return `<article class="card sess ${x.off ? 'dim' : ''}"><div class="line"><time>${x.slot.start}</time><div class="grow"><h3>${esc(x.course.name)}</h3><p class="meta">${C.TYPES[x.slot.type]}${x.clash ? '. <b>Başka dersle çakışıyor</b>' : ''}</p>${tag(s)}</div>${x.off ? '' : `<button class="link signs" id="dv-n${i}" data-a="signs" ${k} aria-label="${esc(x.course.name)}, ${h} imza, değiştir">${h} imza</button>`}</div>
      <div class="seg" role="group" aria-label="${esc(x.course.name)} katılım">${seg('g', 'went', went, 'Gittim')}${seg('m', 'miss', x.miss > 0, 'Gitmedim', 'bad')}${seg('o', 'off', x.off, 'Yapılmadı')}</div>
      ${x.miss && h > 1 ? `<div class="step"><span>Eksik imza</span><button id="dv-l${i}" data-a="less" ${k} aria-label="Bir imza azalt">−</button><b>${x.miss} / ${h}</b><button id="dv-p${i}" data-a="more" ${k} aria-label="Bir imza artır" ${x.miss >= h ? 'disabled' : ''}>+</button></div>` : ''}
      ${s.level === 'exempt' ? '<p class="meta">Bu derste devam zorunluluğun yok.</p>' : `<div class="bar">${s.level === 'none' ? '' : blocks(s)}<p>${leftText(s)}${risky(s) || s.level === 'none' ? `. ${advice(s)}` : ''}</p></div>`}</article>`;
  }

  function partRow(x, many) {
    if (x.level === 'exempt') return many ? '<span class="part"><span class="kind">Teorik</span><span class="txt">Zorunluluk yok</span></span>' : '';
    if (x.level === 'none') return '';
    return `<span class="part">${many ? `<span class="kind">${C.TYPES[x.type]}</span>` : ''}${blocks(x)}<span class="cnt">${x.used} / ${x.limit}</span></span>`;
  }
  function listView() {
    const rows = S.courses.map(c => { const st = C.status(c, S, today()); return { c, st, w: C.worst(st) }; })
      .sort((a, b) => risky(b.w) - risky(a.w) || (C.RANK[a.w?.level] ?? 9) - (C.RANK[b.w?.level] ?? 9) || (a.w?.left ?? 0) - (b.w?.left ?? 0) || a.c.name.localeCompare(b.c.name, 'tr'));
    const risk = rows.filter(r => risky(r.w)).length;
    return `<section class="view"><div class="head"><h2>Dersler</h2><button class="btn small ${S.courses.length ? '' : 'red'}" id="dv-new" data-a="new">Ders ekle</button></div><p class="sub">${!rows.length ? 'Henüz ders eklemedin.' : risk ? `${rows.length} dersin ${risk} tanesi dikkat istiyor.` : 'Hiçbir derste sınıra yaklaşmadın.'}</p>
      <div class="cards">${rows.map(({ c, st, w }) => {
        const lv = w?.level || 'none', no = lv === 'none', ex = lv === 'exempt';
        return `<button class="card course ${risky(w) ? lv : ''}" id="dv-c-${esc(c.id)}" data-a="open" data-c="${esc(c.id)}"><span class="line"><span class="grow"><span class="name">${esc(c.name)}</span>${tag(w)}</span><span class="num">${no ? '–' : ex ? 'Muaf' : Math.abs(w.left)}${no || ex ? '' : `<small>${lv === 'over' ? 'imza aşım' : 'imza hakkı'}</small>`}</span></span>
        ${st.map(x => partRow(x, st.length > 1)).join('')}<span class="txt">${ex ? 'Devam zorunluluğun yok.' : w ? advice(w) : 'Haftalık ders eklenmemiş.'}</span></button>`;
      }).join('')}</div></section>`;
  }

  const pasteBox = () => `<div class="f"><label for="dv-imp">Program ya da yedek kodu yapıştır</label><textarea id="dv-imp" spellcheck="false"></textarea></div><p class="err" id="dv-ierr" role="alert"></p><p style="margin-top:12px"><button class="btn ghost" data-a="import" id="dv-ib">Yükle</button></p>`;
  const codeBox = () => `<p class="ask">Arkadaşının gönderdiği program kodunu ya da kendi yedeğini yükle.</p>${pasteBox()}<div class="sec"><button class="btn ghost" data-a="pick">Yedek dosyası seç</button><input type="file" id="dv-file" accept=".json,application/json,text/plain" hidden></div>`;

  // ---- başlangıç: tanıtım, dönem, dersler
  function startView() {
    const bar = `<div class="blocks steps" role="img" aria-label="Adım ${step} / 3">${[1, 2, 3].map(n => `<i class="${n <= step ? 'u' : ''}"></i>`).join('')}</div>`;
    const page = (title, text, html, foot) => `<section class="view start">${bar}<h2 id="dv-h" tabindex="-1">${title}</h2><p class="sub">${text}</p>${html}<div class="stack foot">${foot}</div></section>`;
    const back = n => `<button class="btn ghost" id="dv-back" data-a="step" data-n="${n}">Geri</button>`;
    if (step === 1) return page('Kaç imza hakkın kaldı?', 'Derslerini bir kez gir, kalan devamsızlık hakkını hep gör.',
      `<ol class="how3">${[['Derslerini ekle', 'Gününü, saatini ve kaç imza atıldığını yaz.'], ['Gitmediğini işaretle', 'Tek dokunuş yeter. Gittiklerini işaretlemene gerek yok.'], ['Hakkını takip et', 'Sınıra yaklaşınca uygulama seni uyarır.']].map(([t, d], i) => `<li><b class="no">${i + 1}</b><span><b>${t}</b><br><span class="hint">${d}</span></span></li>`).join('')}</ol><p class="hint">Üyelik yok. Kayıtların yalnız bu cihazda durur.</p>`,
      '<button class="btn red" id="dv-go" data-a="step" data-n="2">Başla</button><button class="btn ghost" id="dv-code" data-a="code">Program kodum ya da yedeğim var</button>');
    if (step === 2) {
      const open = C.TERMS.filter(t => t.end >= today()), list = open.length ? open : C.TERMS.slice(-1);
      return page('Hangi dönem?', 'Tarihler ve tatiller NÖHÜ akademik takviminden. Lisansüstündeysen bitiş tarihini sonra Ayarlar bölümünden değiştir.',
        `<div class="cards">${list.map(t => `<button class="card pickrow" id="dv-p-${t.id}" data-a="preset" data-t="${t.id}" aria-pressed="${S.term.start === t.start}"><b>${esc(t.name)}</b><span class="hint">${esc(fmt(t.start))} – ${esc(fmt(t.end))}</span></button>`).join('')}</div>`,
        `<button class="btn red" id="dv-go" data-a="step" data-n="3">Devam</button>${back(1)}`);
    }
    const n = S.courses.length;
    return page('Derslerini ekle', n ? 'Eksik varsa eklemeye devam et. Sonra da ekleyebilirsin.' : 'İlk dersinle başla.',
      `<div class="cards">${S.courses.map(c => `<button class="card pickrow" id="dv-e-${esc(c.id)}" data-a="editc" data-c="${esc(c.id)}"><b>${esc(c.name)}</b><span class="hint">${C.liveSlots(c).map(s => `${C.DAYS[s.day]} ${s.start}, ${C.signsOf(s)} imza`).join('<br>') || 'Ders günü yok'}</span></button>`).join('')}</div>`,
      `<button class="btn ${n ? 'ghost' : 'red'}" id="dv-new" data-a="new">${n ? 'Bir ders daha ekle' : 'Ders ekle'}</button>${n ? '<button class="btn red" id="dv-finish" data-a="finish">Bitir</button>' : ''}${back(2)}`);
  }

  function termView() {
    const t = S.term;
    const box = (title, html) => `<div class="card sec"><h3>${title}</h3>${html}</div>`;
    const fold = (id, title, html) => `<details class="card sec" id="${id}"><summary>${title}</summary>${html}</details>`;
    return `<section class="view"><div class="head"><h2>Ayarlar</h2></div><div class="panels"><div>
      ${box('Dönem', `<p class="hint gap">Hazır tarihler ön lisans ve lisans için. Lisansüstünde dersler güzde 3 Ocak, baharda 13 Haziran günü bitiyor.</p><form id="dv-term" novalidate><div class="two f"><label>Dersler başlıyor<input type="date" id="dv-start" value="${t.start}"></label><label>Dersler bitiyor<input type="date" id="dv-end" value="${t.end}"></label>
      <label>Teorik hak (%)<input type="number" inputmode="numeric" id="dv-pt" min="0" max="100" value="${t.pctT}"></label><label>Uygulama hak (%)<input type="number" inputmode="numeric" id="dv-pu" min="0" max="100" value="${t.pctU}"></label></div>
      <label class="check"><input type="checkbox" id="dv-ded" ${t.deduct ? 'checked' : ''}><span>Tatil ve yapılmayan dersleri toplamdan düş<br><span class="hint">Açıkken hakkın daha az çıkar, yani temkinli taraf budur.</span></span></label>
      <p class="err" id="dv-terr" role="alert"></p></form>`)}
      ${box('Ders yapılmayan günler', `<div>${[...t.breaks].sort((a, b) => a.from.localeCompare(b.from)).map(b => `<div class="item"><span>${esc(b.name)}<br><span class="hint">${esc(fmt(b.from))}${b.to !== b.from ? ' – ' + esc(fmt(b.to)) : ''}${b.after ? `, saat ${esc(b.after)} sonrası` : ''}</span></span><button class="link" data-a="delbrk" data-b="${esc(b.id)}" aria-label="${esc(b.name)} sil">Sil</button></div>`).join('') || '<p class="hint">Eklenmiş gün yok.</p>'}</div><details class="more" id="dv-dbrk"><summary>Gün ekle</summary><form id="dv-brk" novalidate><div class="f"><label for="dv-bn">Adı</label><input id="dv-bn" maxlength="60" autocomplete="off"></div><div class="two f"><label>İlk gün<input type="date" id="dv-bf"></label><label>Son gün<input type="date" id="dv-bt"></label></div><p class="err" id="dv-berr" role="alert"></p><p style="margin-top:14px"><button class="btn ghost">Gün ekle</button></p></form></details>`)}
      ${box('Yeni dönem', `<p class="hint gap">Yeni dönemin tarihlerini seçer, eski dersleri ve kayıtları kaldırırsın.</p><button class="btn ghost" data-a="newterm" id="dv-nt">Yeni döneme geç</button>`)}
      </div><div>
      ${P ? box('Ders bildirimi', pushBox()) : ''}
      ${box('Yedek', `<p class="hint gap">Ders ve devamsızlık kayıtların yalnız bu cihazda durur. Tarayıcı verisi silinirse geri getirmenin tek yolu yedektir. ${S.backup ? `Son yedek: ${esc(fmt(S.backup, { day: 'numeric', month: 'long', year: 'numeric' }))}.` : 'Henüz yedek almadın.'}</p>
      <div class="row"><button class="btn" data-a="download" id="dv-dl">Yedeği indir</button><button class="btn ghost" data-a="copyback" id="dv-cb">Yedeği kopyala</button><button class="btn ghost" data-a="pick" id="dv-pick">Dosyadan yükle</button><input type="file" id="dv-file" accept=".json,application/json,text/plain" hidden></div>`)}
      ${fold('dv-dprog', 'Program paylaş', `<p class="hint gap">Aynı şubedeki arkadaşın program kodunu yapıştırıp dersleri tek seferde ekleyebilir. Program kodunda devamsızlığın yer almaz.</p>
      <div class="row"><button class="btn ghost" data-a="copyprog" id="dv-cp">Program kodunu kopyala</button></div>
      ${pasteBox()}`)}
      ${fold('dv-dhow', 'Hesap nasıl yapılıyor', `<div class="how hint"><p>Dönemdeki imzalar toplanır, yüzdesi alınır ve aşağı yuvarlanır. Teorik ve uygulama ayrı hesaplanır.</p><p>Yönetmelik ders saatine baktığı için aynı hesap ders saatiyle de yapılır. İkisi farklı çıkarsa düşük olan hak gösterilir.</p><p>NÖHÜ yönetmeliğinin 17. maddesine göre teorikte %30, uygulamada %20 geçilirse genel sınava girilemez. Sağlık raporu devam hesabında dikkate alınmaz, yani raporlu günü de gitmediğin gün olarak işaretle. Yönetmelik değişebilir, güncel metne öğrenci işlerinden bak.</p><p>Tekrar aldığın derste devamı daha önce sağladıysan teorikte zorunluluk yoktur, uygulamada devam eder.</p><p>Burası kendi takibin içindir. Bağlayıcı olan hocanın yoklama kaydıdır. Üniversitenin resmi uygulaması değildir.</p></div>`)}
      </div></div></section>`;
  }

  // ---- pencereler
  function openDlg(title, html) {
    dlg.innerHTML = `<div class="dlg"><header><h2 id="dv-title" tabindex="-1">${esc(title)}</h2><button class="link" data-a="close">Kapat</button></header>${html}</div>`;
    if (!toastEl.hidden) dlg.append(toastEl);
    if (!dlg.open) dlg.showModal(); else $('#dv-title').focus();
  }
  /** Onay penceresi. buttons: [etiket, işlev, sınıf]. Vazgeç her zaman vardır. */
  function ask(title, text, buttons, cancel = () => dlg.close()) {
    answers = [...buttons, ['Vazgeç', cancel, 'ghost']];
    openDlg(title, `<p class="ask">${esc(text)}</p><div class="foot stack">${answers.map(([l, , k = ''], i) => `<button class="btn ${k}" data-a="answer" data-i="${i}">${esc(l)}</button>`).join('')}</div>`);
  }
  function newTerm() {
    const next = C.termFor(C.add(S.term.end, 1)).id;
    openDlg('Yeni döneme geç', `<form id="dv-newterm" novalidate><div class="f"><label for="dv-preset">Dönem</label><select id="dv-preset">${C.TERMS.map(t => `<option value="${t.id}" ${t.id === next ? 'selected' : ''}>NÖHÜ ${esc(t.name)}</option>`).join('')}<option value="">Şimdiki tarihler kalsın</option></select></div>
      <p class="ask">${S.courses.length ? `${S.courses.length} ders ve ${S.marks.length} kayıt silinecek. Saklamak istersen önce yedeği indir.` : 'Dönem tarihleri ve tatiller değişecek.'}</p>
      <div class="foot stack">${S.courses.length ? '<button type="button" class="btn" data-a="download">Yedeği indir</button>' : ''}<button class="btn red">${S.courses.length ? 'Sil ve yeni döneme geç' : 'Yeni döneme geç'}</button><button type="button" class="btn ghost" data-a="close">Vazgeç</button></div></form>`);
  }
  function detail() {
    const c = S.courses.find(x => x.id === openId); if (!c) return dlg.close();
    const ms = S.marks.filter(m => m.c === c.id).sort((a, b) => b.d.localeCompare(a.d));
    openDlg(c.name, `${C.status(c, S, today()).map(x => `<div class="part bar">${x.level === 'exempt' ? '<p><b>Teorik:</b> devam zorunluluğun yok.</p>' : `<p style="margin:0 0 8px"><b>${C.TYPES[x.type]}:</b> ${x.total} imzadan ${x.limit} hak (%${x.pct})</p>${x.level === 'none' ? '' : blocks(x, 'big')}<p>${x.used} imzan eksik. ${leftText(x)}. ${advice(x)}</p>${x.level !== 'none' && (x.hours.total !== x.total || x.hours.used !== x.used) ? `<p>Ders saati karşılığı: ${num(x.hours.used)} / ${x.hours.limit} saat. İki hesaptan düşük olan geçerli.</p>` : ''}`}</div>`).join('')}
      <div class="sec"><h3>Kayıtlar</h3>${c.priorT + c.priorU ? `<p class="hint">Uygulamadan önce: ${c.priorT + c.priorU} imza</p>` : ''}${ms.map(m => `<div class="item"><span>${esc(fmt(m.d, LONG))}<br><span class="hint">${m.off ? 'Ders yapılmadı' : [m.miss ? `${m.miss} imza eksik` : 'Gittin', C.TYPES[m.t].toLocaleLowerCase('tr'), m.n && `o gün ${m.n} imza`].filter(Boolean).join(', ')}</span></span><button class="link" data-a="delmark" data-s="${esc(m.s)}" data-d="${m.d}">Sil</button></div>`).join('') || '<p class="hint">İşaretlenmiş gün yok.</p>'}</div>
      <div class="foot row"><button class="btn" data-a="edit">Dersi düzenle</button></div>`);
  }
  function form(err = '') {
    const c = draft, isNew = !S.courses.some(x => x.id === c.id);
    const more = $('#dv-dmore')?.open || +c.priorT || +c.priorU || c.exempt || (c.pctT ?? '') !== '' || (c.pctU ?? '') !== '';
    openDlg(isNew ? 'Ders ekle' : 'Dersi düzenle', `<form id="dv-form" novalidate><div class="f"><label for="dv-name">Ders adı</label><input id="dv-name" maxlength="80" autocomplete="off" value="${esc(c.name)}"></div>
      <div class="f"><span class="lab">Haftalık dersler</span><span class="hint">Üç saatlik derste tek imza atılıyorsa imzaya 1 yaz.</span>${c.slots.map((s, i) => `<div class="slot"><label>Gün<select id="dv-sd${i}">${FULL.map((d, n) => `<option value="${n}" ${n === s.day ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label>Başlangıç<input type="time" id="dv-st${i}" value="${s.start}"></label>
        <label>Kaç ders saati<input type="number" inputmode="numeric" min="1" max="12" id="dv-sh${i}" data-i="${i}" data-prev="${s.hours}" value="${s.hours}"></label><label>Kaç imza atılıyor<input type="number" inputmode="numeric" min="1" max="12" id="dv-si${i}" value="${s.signs ?? s.hours}"></label><label class="full">Tür<select id="dv-sy${i}">${Object.entries(C.TYPES).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        ${c.slots.length > 1 ? `<button type="button" class="link" data-a="delslot" data-i="${i}">Bu günü kaldır</button>` : ''}</div>`).join('')}${c.slots.length < 20 ? '<div><button type="button" class="btn ghost" id="dv-addslot" data-a="addslot">Ders günü ekle</button></div>' : ''}</div>
      <details class="more" id="dv-dmore" ${more ? 'open' : ''}><summary>Ek ayarlar</summary><p class="hint">Dönem ortasında başlıyorsan, dersi tekrar alıyorsan ya da sınırı farklıysa.</p>
      <div class="f"><span class="lab">Şimdiye kadar eksik imzan</span><span class="hint">Dönem ortasında başlıyorsan bildiğin toplamı yaz.</span><div class="two"><label>Teorik<input type="number" inputmode="numeric" min="0" id="dv-prt" value="${c.priorT}"></label><label>Uygulama<input type="number" inputmode="numeric" min="0" id="dv-pru" value="${c.priorU}"></label></div></div>
      <label class="check"><input type="checkbox" id="dv-ex" ${c.exempt ? 'checked' : ''}><span>Teorikte devam zorunluluğum yok<br><span class="hint">Dersi tekrar alıyorsan ve devamı daha önce sağladıysan.</span></span></label>
      <div class="f"><span class="lab">Bu derse özel sınır (%)</span><span class="hint">Boş bırakırsan dönem ayarı geçerli olur.</span><div class="two"><label>Teorik<input type="number" inputmode="numeric" min="0" max="100" id="dv-ct" value="${c.pctT ?? ''}"></label><label>Uygulama<input type="number" inputmode="numeric" min="0" max="100" id="dv-cu" value="${c.pctU ?? ''}"></label></div></div></details>
      <p class="err" role="alert">${esc(err)}</p><div class="foot row"><button class="btn red">Kaydet</button>${isNew ? '' : '<button type="button" class="btn ghost" data-a="delcourse">Dersi sil</button>'}</div></form>`);
  }
  function readForm() {
    const v = i => dlg.querySelector('#dv-' + i).value;
    draft = { ...draft, name: v('name'), exempt: dlg.querySelector('#dv-ex').checked, priorT: v('prt'), priorU: v('pru'), pctT: v('ct'), pctU: v('cu'),
      slots: draft.slots.map((s, i) => ({ ...s, day: +v('sd' + i), start: v('st' + i), hours: v('sh' + i), signs: v('si' + i), type: v('sy' + i) })) };
  }
  const newSlot = () => ({ id: C.uid(), day: C.dow(day) > 4 ? 0 : C.dow(day), start: '09:00', hours: 2, type: 'T' });

  // ---- çizim
  const KEEP = ['dv-bn', 'dv-bf', 'dv-bt', 'dv-imp']; // yarım kalan girişler yeniden çizimde korunur
  function render() {
    const f = root.contains(document.activeElement) && document.activeElement.id;
    const typed = KEEP.map(k => [k, $('#' + k)?.value]).filter(x => x[1]);
    const opened = [...root.querySelectorAll('details[open]')].map(d => d.id);
    root.querySelector('.tabs').innerHTML = TABS.map(([k, n, svg]) => `<button id="dv-t-${k}" data-a="view" data-v="${k}" ${k === view ? 'aria-current="page"' : ''}>${svg}<span>${n}</span></button>`).join('');
    $('.tabs').hidden = $('#dv-week').hidden = !S.ready;
    const w = C.weekNo(S, today());
    $('#dv-week').textContent = C.inTerm(S, today()) ? `${w}. hafta` : 'Dönem dışı';
    const wide = matchMedia('(min-width:900px)').matches;
    $('#dv-main').innerHTML = !S.ready ? startView() : (today() > S.term.end ? '<div class="note"><span>Bu dönem bitti.</span><button class="btn small" id="dv-ended" data-a="newterm">Yeni döneme geç</button></div>' : '') +
      (view === 'donem' ? termView() : wide ? `<div class="duo">${dayView()}${listView()}</div>` : view === 'bugun' ? dayView() : listView());
    for (const [k, v] of typed) { const el = $('#' + k); if (el) el.value = v; }
    for (const id of opened) { const d = $('#' + id); if (d) d.open = true; }
    if (f) $('#' + CSS.escape(f))?.focus({ preventScroll: true });
  }

  const copy = async (txt, msg) => {
    try { await navigator.clipboard.writeText(txt); toast(msg); }
    catch { const t = $('#dv-imp'); if (!t) return toast('Kopyalanamadı'); $('#dv-dprog').open = true; t.value = txt; t.focus(); t.select(); toast('Kod aşağıdaki kutuda seçili, elle kopyala'); }
  };
  const hasData = () => S.courses.length > 0;
  const codeError = msg => { const d = $('#dv-dprog'); if (d) d.open = true; $('#dv-ierr').textContent = msg; };
  /** Dosyayı indirtir. Ana ekrana kurulu uygulamada da çalışması için gerçek bir bağlantı kullanılır. */
  const saveFile = (name, type, data) => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type }));
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  function loadCode(str) {
    let r; try { r = C.readCode(S, str.trim()); } catch (x) { codeError(x.message); return; }
    const put = (next, msg) => { dlg.close(); const t = $('#dv-imp'); if (t) t.value = ''; view = 'dersler'; step = 3; commit(next, msg); };
    if (r.kind === 'backup') {
      const go = () => put(r.state, 'Yedek yüklendi');
      if (!hasData()) return go();
      return ask('Yedek yüklensin mi?', `Yedekte ${r.state.courses.length} ders ve ${r.state.marks.length} kayıt var. Şu anki ${S.courses.length} dersin ve ${S.marks.length} kaydın yerine geçecek.`, [['Yedeği yükle', go, 'red']]);
    }
    const plus = list => () => { try { put(C.addCourses(S, list), `${list.length} ders eklendi`); } catch (x) { if (S.ready) dlg.close(); codeError(x.message); } };
    if (!r.dups.length) return plus(r.courses)();
    const fresh = r.courses.filter(c => !r.dups.includes(c));
    ask('Bu dersler zaten var', `${r.dups.map(c => c.name).join(', ')} programında kayıtlı.`, [...(fresh.length ? [[`Yalnız yeni ${fresh.length} dersi ekle`, plus(fresh), 'red']] : []), ['Hepsini yine de ekle', plus(r.courses), 'ghost']]);
  }
  const target = e => { const c = S.courses.find(x => x.id === e.dataset.c); return [c, c?.slots.find(s => s.id === e.dataset.s)]; };

  const act = {
    view(e) { view = e.dataset.v; render(); scrollTo(0, 0); },
    day(e) { day = e.dataset.d; render(); },
    miss(e) { const [c, s] = target(e), on = C.findMark(S, c.id, s.id, day)?.miss; commit(C.setMark(S, c, s, day, on ? null : { miss: C.signsOn(S, c, s, day) }), on ? 'İşaret kaldırıldı' : `${c.name}: ${C.signsOn(S, c, s, day)} imza eksik`); },
    went(e) { const [c, s] = target(e); const m = C.findMark(S, c.id, s.id, day); if (m?.miss || m?.off) commit(C.setMark(S, c, s, day, null), 'İşaret kaldırıldı'); },
    less(e) { const [c, s] = target(e), n = C.findMark(S, c.id, s.id, day).miss - 1; commit(C.setMark(S, c, s, day, n ? { miss: n } : null)); },
    more(e) { const [c, s] = target(e), n = Math.min(C.signsOn(S, c, s, day), C.findMark(S, c.id, s.id, day).miss + 1); commit(C.setMark(S, c, s, day, { miss: n })); },
    off(e) { const [c, s] = target(e), on = C.findMark(S, c.id, s.id, day)?.off; commit(C.setMark(S, c, s, day, on ? null : { off: true }), on ? 'İşaret kaldırıldı' : 'Ders yapılmadı olarak işlendi'); },
    undo() { if (undo) { const u = undo; undo = null; toastEl.hidden = true; commit(u); if (dlg.open && openId) detail(); } },
    open(e) { openId = e.dataset.c; detail(); },
    close() { dlg.close(); },
    new() { openId = null; draft = C.cleanCourse({ slots: [newSlot()] }); draft.name = ''; form(); },
    edit() { draft = structuredClone(S.courses.find(x => x.id === openId)); draft.slots = C.liveSlots(draft); openId = null; form(); },
    addslot() { readForm(); draft.slots.push(newSlot()); form(); dlg.querySelector('#dv-sd' + (draft.slots.length - 1)).focus(); },
    delslot(e) { readForm(); draft.slots.splice(+e.dataset.i, 1); form(); },
    delcourse() {
      const { id } = draft, { name } = S.courses.find(c => c.id === id), n = S.marks.filter(m => m.c === id).length;
      readForm();
      ask(`${name} silinsin mi?`, n ? `Ders ve ${n} kaydı silinecek.` : 'Ders programından kaldırılacak.', [['Dersi sil', () => { dlg.close(); commit({ ...S, courses: S.courses.filter(c => c.id !== id), marks: S.marks.filter(m => m.c !== id) }, `${name} silindi`); }, 'red']], () => form());
    },
    allmiss() { commit(C.daySessions(S, day).filter(x => !x.off && !x.brk).reduce((s, x) => C.setMark(s, x.course, x.slot, day, { miss: x.signs }), S), 'Bütün gün işlendi'); },
    signs(e) {
      const [c, s] = target(e), usual = C.signsOf(s), cur = C.signsOn(S, c, s, day);
      openDlg('Kaç imza atılıyor?', `<p class="ask">${esc(c.name)}, ${esc(fmt(day, LONG))}. Yalnız bu gün için değişir, normalde ${usual} imza.</p><div class="pick">${Array.from({ length: Math.max(6, usual, cur) }, (_, i) => `<button data-a="setsigns" data-c="${esc(c.id)}" data-s="${esc(s.id)}" data-n="${i + 1}" aria-pressed="${i + 1 === cur}">${i + 1}</button>`).join('')}</div>`);
    },
    setsigns(e) { const [c, s] = target(e), n = +e.dataset.n, same = n === C.signsOn(S, c, s, day); dlg.close(); if (!same) commit(C.setSigns(S, c, s, day, n), `${c.name}: bu gün ${n} imza`); },
    answer(e) { answers[+e.dataset.i]?.[1](); },
    newterm() { newTerm(); },
    delmark(e) { commit({ ...S, marks: S.marks.filter(m => !(m.c === openId && m.s === e.dataset.s && m.d === e.dataset.d)) }, 'Kayıt silindi'); detail(); },
    delbrk(e) { commit({ ...S, term: { ...S.term, breaks: S.term.breaks.filter(b => b.id !== e.dataset.b) } }, 'Gün silindi'); },
    step(e) { step = +e.dataset.n; render(); $('#dv-h')?.focus({ preventScroll: true }); scrollTo(0, 0); },
    preset(e) { const t = C.TERMS.find(x => x.id === e.dataset.t); if (t) commit({ ...S, term: C.applyTerm(S.term, t) }); },
    editc(e) { openId = e.dataset.c; act.edit(); },
    code() { openDlg('Kod ya da yedek yükle', codeBox()); },
    finish() { view = 'bugun'; day = today(); commit({ ...S, ready: true }); scrollTo(0, 0); },
    copyprog() { copy(C.pack(C.exportProgram(S)), 'Program kodu kopyalandı'); },
    copyback() { copy(C.pack(C.exportBackup(S)), 'Yedek kopyalandı. Kendine mesaj ya da not olarak sakla'); },
    download() {
      saveFile(`devamsizlik-yedek-${today()}.json`, 'application/json', C.exportBackup(S));
      commit({ ...S, backup: today() }).then(() => toast('Yedek indirildi'));
    },
    pushask() {
      if (!hasData()) return toast('Önce derslerini ekle');
      openDlg('Ders bildirimi', `<p class="ask">Uygulama kapalıyken bildirim gönderebilmek için küçük bir sunucu gerekiyor. Açmadan önce bilmen gerekenler:</p>
        <ul class="facts"><li><b>Sunucuya giden</b> Bu cihazın bildirim adresi ve hatırlatma saatlerin.</li><li><b>Gitmeyen</b> Adın, ders adların ve devamsızlık kayıtların.</li><li><b>Nerede durur</b> Cloudflare\'in Avrupa Birliği\'ndeki sunucularında. Bildirimi tarayıcının kendi servisi (Google, Apple, Mozilla ya da Microsoft) iletir.</li><li><b>Ne zaman silinir</b> Bildirimi kapatınca ya da dönemin son hatırlatmasından sonra.</li></ul>
        ${whenBox('dv-pwhen0')}<p class="hint gap">Bildirim gecikebilir ya da gelmeyebilir. Yoklamayı yalnız buna bırakma.</p>
        <p class="err" id="dv-perr" role="alert"></p><div class="foot stack"><button class="btn red" data-a="pushon" id="dv-pon">Kabul ediyorum, aç</button><button class="btn ghost" data-a="close">Vazgeç</button></div>`);
    },
    async pushon(b) {
      if (b.disabled) return;
      b.disabled = true; b.textContent = 'Açılıyor'; P.when = $('#dv-pwhen0').value;
      try {
        P.state = await push.enable(P.when, plan());
        if (life.signal.aborted) return;
        dlg.close(); render(); toast(P.state === 'on' ? 'Bildirimler açıldı. Birazdan bir deneme bildirimi gelecek' : 'Bildirim izni verilmedi');
      } catch (x) {
        console.error(x); if (life.signal.aborted || !b.isConnected) return;
        b.disabled = false; b.textContent = 'Yeniden dene'; $('#dv-perr').textContent = 'Bildirim açılamadı. İnternet bağlantını denetleyip yeniden dene.';
      }
    },
    async pushoff() {
      clearTimeout(syncT); P.state = 'off'; render();
      try { await push.disable(); toast('Bildirimler kapatıldı'); } catch { toast('Bildirimler kapatıldı. Sunucudaki kayıt ilk gönderim denemesinde silinecek'); }
    },
    pick() { $('#dv-file').click(); },
    import() { loadCode($('#dv-imp').value); },
  };
  root.addEventListener('click', e => {
    if (e.target === dlg) return dlg.querySelector('form') ? undefined : dlg.close(); // yarım form boşluğa dokununca kaybolmasın
    const b = e.target.closest('[data-a]'); if (b) act[b.dataset.a](b);
  }, on);
  root.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'dv-form') {
      readForm();
      if (!draft.name.trim()) return form('Ders adını yaz.');
      if (draft.slots.some(s => !s.start || !(+s.hours >= 1 && +s.hours <= 12))) return form('Her satırda başlangıç saati ve 1 ile 12 arasında ders saati olmalı.');
      if (draft.slots.some(s => !(+s.signs >= 1 && +s.signs <= 12))) return form('İmza sayısı 1 ile 12 arasında olmalı.');
      const c = C.cleanCourse(draft), old = S.courses.find(x => x.id === c.id);
      if (old) {
        const put = since => () => { dlg.close(); commit(C.replaceCourse(S, c, since), 'Ders güncellendi'); };
        if (!C.scheduleChanged(old, c) || !C.inTerm(S, today()) || today() === S.term.start) return put(null)();
        return ask('Program ne zaman değişti?', 'Dönem içinde değiştiyse geçmiş haftalar eski programa göre kalır.', [['Bugünden itibaren böyle', put(today()), 'red'], ['Baştan beri böyleydi, düzeltiyorum', put(null), 'ghost']], () => form());
      }
      let next; try { next = C.addCourses(S, [c]); } catch (x) { return form(x.message); }
      dlg.close(); commit(next, `${c.name} eklendi`);
    }
    if (e.target.id === 'dv-newterm') {
      const t = C.TERMS.find(x => x.id === $('#dv-preset').value);
      dlg.close(); view = 'bugun'; day = today();
      commit({ ...S, courses: [], marks: [], term: t ? C.applyTerm(S.term, t) : S.term }, 'Yeni dönem hazır');
    }
    if (e.target.id === 'dv-brk') {
      const from = $('#dv-bf').value, to = $('#dv-bt').value || from;
      if (!from) return void ($('#dv-berr').textContent = 'İlk günü seç.');
      if (to < from) return void ($('#dv-berr').textContent = 'Son gün ilk günden önce olamaz.');
      const name = $('#dv-bn').value.trim() || 'Tatil', hit = C.missesIn(S, from, to);
      const put = marks => () => {
        dlg.close(); for (const k of ['bn', 'bf', 'bt']) $('#dv-' + k).value = '';
        commit({ ...S, marks, term: { ...S.term, breaks: [...S.term.breaks, { id: C.uid(), name, from, to }] } }, 'Gün eklendi');
      };
      if (!hit.length) return put(S.marks)();
      ask('Bu günlerde devamsızlık kaydın var', `${hit.reduce((n, m) => n + m.miss, 0)} imza eksik olarak işaretli. Ders yapılmadıysa bu kayıtlar silinmeli.`, [['Kayıtları sil, günü ekle', put(S.marks.filter(m => !hit.includes(m))), 'red'], ['Kayıtlar kalsın, günü ekle', put(S.marks), 'ghost']]);
    }
  }, on);
  root.addEventListener('input', e => { // imza sayısı elle değiştirilmediyse ders saatini izler
    if (!/^dv-sh\d+$/.test(e.target.id)) return;
    const el = $('#dv-si' + e.target.dataset.i);
    if (el.value === e.target.dataset.prev) el.value = e.target.value;
    e.target.dataset.prev = e.target.value;
  }, on);
  root.addEventListener('change', async e => {
    if (e.target.id === 'dv-pwhen') { P.when = e.target.value; syncSoon(0); return toast('Hatırlatma zamanı değişti'); }
    if (e.target.id === 'dv-file') {
      const f = e.target.files[0]; e.target.value = '';
      if (f) loadCode(f.size > 2e6 ? '' : await f.text());
      return;
    }
    if (!e.target.closest('#dv-term')) return;
    const start = $('#dv-start').value, end = $('#dv-end').value, pt = $('#dv-pt').value, pu = $('#dv-pu').value;
    const bad = v => v === '' || +v < 0 || +v > 100;
    const err = !start || !end || end < start ? 'Bitiş, başlangıçtan sonra olmalı.' : C.diff(start, end) > 400 ? 'Dönem bir yıldan uzun olamaz.' : bad(pt) || bad(pu) ? 'Yüzde 0 ile 100 arasında olmalı.' : '';
    if (err) return void ($('#dv-terr').textContent = err);
    commit({ ...S, term: { ...S.term, start, end, pctT: Math.round(+pt), pctU: Math.round(+pu), deduct: $('#dv-ded').checked } }, 'Dönem ayarı kaydedildi');
  }, on);
  dlg.addEventListener('close', () => { if (dlg.open) return; openId = null; root.append(toastEl); }, on);
  matchMedia('(min-width:900px)').addEventListener('change', render, on);
  // Gece yarısını geçen açık sayfa eski günde kalmasın.
  let seen = today();
  document.addEventListener('visibilitychange', () => { const t = today(); if (!document.hidden && t !== seen) { if (day === seen) day = t; seen = t; render(); } }, on);
  // Başka sekmede kaydedileni al, yoksa buradaki ilk işlem onu ezer.
  unwatch = store.watch?.(raw => { S = C.clean(raw); undo = null; toastEl.hidden = true; render(); if (dlg.open && openId) detail(); });
  render();
  if (push) push.status().then(p => { if (life.signal.aborted) return; P = p; if (view === 'donem') render(); syncSoon(0); }, () => {});
  return { unmount };
}
