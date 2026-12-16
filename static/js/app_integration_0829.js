'use strict';
/* ============ Uygulama kabuğu: menü, yönlendirme, bakım, hakkında, eşitleme ============ */
const NAV = [
  ['dashboard', 'Genel Bakış'], ['income', 'Gelir'], ['expense', 'Gider'], ['cash', 'Nakit Kasa'], ['parties', 'Cari Hesaplar'], ['accounts', 'Banka / Hesaplar'],
  ['cheques', 'Çek Takip'], ['notes', 'Senet Takip'], ['reminders', 'Hatırlatmalar'], ['personnel', 'Personel'], ['budget', 'Bütçe'], ['reports', 'Raporlar'], ['maintenance', 'Hizmet / Bakım'], ['about', 'Hakkında'],
];

Pages.maintenance = async host => {
  host.append(titlebar('Hizmet / Bakım', 'Program ayarları, Excel işlemleri ve veritabanı bakım araçları.'));
  const info = await App.api('/api/maintenance/info');
  const mb = (info.size / 1048576).toFixed(2);
  const backup = () => { const b = LocalApi.exportBytes(); const a = h('a', { href: URL.createObjectURL(new Blob([b], { type: 'application/octet-stream' })), download: 'kiramen_katibin_yedek_' + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '') + '.db' }); document.body.append(a); a.click(); a.remove(); };
  /* Web sürümü salt okunur: işlem düğmeleri pasif. Yalnızca veritabanını indirme (yedek) çalışır. */
  const btn = (label, { onclick = null, danger = false } = {}) => onclick
    ? h('button', { class: 'btn primary', onclick }, label)
    : h('button', { class: 'btn primary disabled' + (danger ? ' danger' : ''), disabled: true, title: "Web sürümü salt okunurdur; bu işlem masaüstü programında yapılır." }, label);
  const group = (title, buttons) => h('fieldset', { class: 'mgroup' }, h('legend', {}, title), ...buttons);
  host.append(h('div', { class: 'note' }, `Veritabanı: ${info.database} · Boyut: ${mb} MB · Son değişiklik: ${new Date(info.modified).toLocaleString('tr-TR')}`),
    h('div', { class: 'mgrid' },
      group('Görsel', [btn('Logo Seç'), btn('Logo Yanı Yazısı')]),
      group('Veri Aktarma', [btn('Excel Gelir-Gider Verilerini İçe Aktar'), btn('Excel Gelir-Gider Verilerini Dışa Aktar')]),
      group('Veri Yedekleme', [btn('Veri Tabanı Yedekle (.db indir)', { onclick: backup }), btn('Yedekten Geri Yükle')]),
      group("Web'e Gönder (Google Drive)", [btn("Web'e Gönder"), btn('Drive Klasörünü Seç / Değiştir')]),
      group('Veri Silme', [btn('Verileri Sil', { danger: true })]),
      group('Tema Ayarları', [h('div', { class: 'note' }, 'Renkler, yazı tipi ve hazır temalar masaüstü programında ayarlanır.'), btn('Uygula ve Kaydet'), btn('Varsayılan Temaya Dön')])));
};

Pages.about = host => {
  host.append(titlebar('Hakkında'), h('div', { class: 'box', style: { maxWidth: '680px', lineHeight: 1.8 } },
    h('h2', { id: 'about-brand-title', class: 'about-brand-title', style: { display: 'block', visibility: 'visible', opacity: '1', margin: '0 0 10px', fontSize: '16px', lineHeight: '1.3', fontWeight: '800', color: 'var(--head)' } }, 'MEKSoft® Web Entegrasyon'), h('div', {}, 'Kurumsal Kaynak Yönetimi · Karar Destek Sistemleri'), h('div', {}, 'OLAP · OLTP · SQL · ERP'),
    h('p', { style: { margin: '10px 0 6px' } }, 'Bu program, Yönetim Bilişim Sistemleri uzmanı ve Proje Yöneticisi Mehmet Engin KARATAŞ tarafından, OLAP, OLTP disipliniyle ve SQL Lite veri tabanı sorgulama dili kullanılarak Python programlama dilinde yazılmıştır. Web arayüzünde Java dili , biçimlendirme arayüzü olarak Css yapısı kullanılmıştır.'),
    h('p', { style: { margin: '0 0 6px' } }, 'Yapı kurgusunda Google Cloud, Google Drive tabanında sunucusuz olarak başka bir bilgisayar, tablet ya da cep telefonundan ana programa online bağlanmanızı ya da offline olarak gözlem yapmanızı sağlayan mimari alt yapıda tasarlanmıştır. Karar verici mekanizmaların gerçek zamanlı olarak verileri görebilmesi ve karar stratejilerini geliştirebilmesi hedeflenmiştir.'),
    h('p', { style: { margin: '0 0 10px' } }, 'Kurumsal Kaynak Planlaması (ERP) İş Zekâsı vizyonuyla, analitik pivot, çapraz raporlama, gelişmiş grafik betimlemeli veri analizi ve stratejik karar destek sistemleri odaklı olarak üretilmiştir.'),
    
    h('div', { class: 'note', style: { marginTop: '10px' } }, 'Bu sürüm masaüstü programının salt okunur web görünümüdür. Veriler, masaüstü programındaki "Web\'e Gönder" ile Google Drive\'a konan veritabanı dosyasından tarayıcınızda okunur; sunucu yoktur. Kayıt ekleme, düzenleme ve silme masaüstünde yapılır.'),
    h('div', {}, 'Geliştirici: Mehmet Engin Karataş'),
    h('div', {}, h('a', { href: 'https://www.linkedin.com/in/mehmet-engin-karatas', target: '_blank', rel: 'noopener' }, 'LinkedIn')),
    h('div', {}, h('a', { href: 'https://teknostalji.my.canva.site/', target: '_blank', rel: 'noopener' }, 'Web sitesi'))));
};

/* ---- yönlendirme ---- */
async function go(id, push = true) {
  const page = $('#page'); Win.closeAll(); Popup.close(); Menu.close();
  App.current = id; App.setSelection(App.selText(0, 0, 0, 0));
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.id === id));
  $$('#bottombar button[data-id]').forEach(b => b.classList.toggle('active', b.dataset.id === id));
  $('#sidebar').classList.remove('open');
  page.replaceChildren();
  if (push) { try { history.replaceState(null, '', '#' + id); } catch (e) { } }
  try { await Pages[id](page); } catch (e) { console.error(e); page.append(h('div', { class: 'note' }, 'Sayfa yüklenemedi: ' + e.message)); }
  page.scrollTop = 0;
}

/* ---- durum çubuğu (Drive eşitleme göstergesi) ---- */
function fmtStamp(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }); }
function renderStatus(st) {
  const dot = $('#syncdot'), lab = $('#sync-label'); if (!dot) return;
  let cls = 'syncdot', txt = '';
  if (st.checking) { txt = 'Kontrol ediliyor...'; }
  else if (st.error) { txt = st.error.length > 60 ? 'Bağlantı sorunu' : st.error; lab.title = st.error; }
  else if (st.pending) { txt = 'Yeni veri var — Yenile’ye dokunun'; cls += ' warn'; }
  else if (st.needPerm && Source.handle) { txt = 'Dosya erişimi için ⟳ düğmesine basın'; cls += ' warn'; }
  else if (st.mode === 'local' && st.wal) { txt = 'Yerel dosya · canlı veritabanı: son kayıtlar eksik olabilir'; cls += ' warn'; lab.title = 'Masaüstündeki "Web\'e Gönder" ile yazılan kopyayı seçin.'; }
  else if (st.mode === 'local') { txt = 'Yerel dosya: ' + (fmtStamp(st.modified) || '—'); cls += ' on'; lab.title = ''; }
  else if (st.mode === 'file') { txt = 'Cihazdan açılan dosya · ' + fmtStamp(st.modified); }
  else { txt = 'Drive verisi: ' + (fmtStamp(st.modified) || '—'); cls += ' on'; }
  dot.className = cls; lab.textContent = txt;
}
async function afterDataChange() {
  App.cache.clear(); try { App.meta = await App.api('/api/meta'); } catch (e) { }
  const t = parseIso(App.meta.today); $('#today').textContent = `${pad2(t.d)}.${pad2(t.m)}.${t.y}`;
  if (!Win.stack.length && Pages[App.current]) { toast('Veriler güncellendi.'); go(App.current, false); } else toast('Yeni veri var; pencereyi kapatınca güncellenir.');
}
const pad2 = n => String(n).padStart(2, '0');
async function refreshNow() {
  if (Source.handle) { try { const r = await Source.checkLocal({ interactive: true, force: true }); if (r === 'updated') await afterDataChange(); } catch (e) { toast(e.message || 'Yenilenemedi.'); } return; }
  if (Source.state.mode === 'file' || !CFG.CLIENT_ID) { toast('Cihazdan açılan dosya yenilenemez; menüden dosyayı yeniden açın.'); return; }
  try { const r = await Source.check({ interactive: true, force: true }); if (r === 'updated') await afterDataChange(); else toast('Veriler güncel.'); }
  catch (e) { toast(e.message || 'Yenilenemedi.'); }
}
async function pickLocalFile() {
  try {
    const r = await Source.pickLocal(); await afterDataChange();
    toast(r.wal ? "Dikkat: bu canlı veritabanı; son kayıtlar eksik görünebilir. Web'e Gönder ile yazılan kopyayı seçin." : 'Dosya bağlandı; değişince otomatik güncellenir.');
  } catch (e) { if (e && e.name !== 'AbortError') toast(e.message || 'Dosya açılamadı.'); }
}
function openFilePicker() {
  const inp = h('input', { type: 'file', accept: '.db,.sqlite,.sqlite3,application/octet-stream', style: { display: 'none' } });
  inp.onchange = async () => { if (!inp.files[0]) return; try { await Source.loadFile(inp.files[0]); await afterDataChange(); toast('Dosya açıldı.'); } catch (e) { toast(e.message); } };
  document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
}

/* ---- giriş / bağlantı ekranları ---- */
function gateBox() { const g = $('#gate'); g.hidden = false; const box = h('div', { class: 'gate-box' }); g.replaceChildren(box); return box; }
function gateClose() { const g = $('#gate'); g.hidden = true; g.replaceChildren(); }
function chooseDevice() {
  return new Promise(resolve => {
    const box = gateBox(), suggest = Math.min(innerWidth, innerHeight) < 700 || /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'phone' : 'desktop';
    const btn = (id, icon, title, sub) => h('button', { class: 'dev' + (suggest === id ? ' suggested' : ''), onclick: () => { gateClose(); resolve(id); } }, h('span', { class: 'ic' }, icon), h('b', {}, title), h('small', {}, sub));
    box.append(h('h2', {}, 'MEKSoft® Web'), h('p', {}, 'Hangi cihazı kullanıyorsunuz?'),
      h('div', { class: 'devs' }, btn('desktop', '🖥', 'Bilgisayar', 'Geniş ekran görünümü'), btn('phone', '📱', 'Telefon', 'Dokunmatik kart görünümü')),
      h('small', { class: 'muted' }, 'Seçiminiz bu cihazda hatırlanır. Sağ üstteki ⚙ menüsünden değiştirebilirsiniz.'));
  });
}
function connectGate(firstMsg) {
  return new Promise(resolve => {
    const box = gateBox(), msg = h('div', { class: 'note', style: { display: firstMsg ? '' : 'none' } }, firstMsg || '');
    const done = () => { gateClose(); resolve(); };
    const setMsg = t => { msg.style.display = t ? '' : 'none'; msg.textContent = t; };
    const gbtn = h('button', { class: 'btn primary big', onclick: async () => {
      gbtn.disabled = true; setMsg('');
      try { await Source.getToken(true); await Source.check({ interactive: true, force: true }); done(); }
      catch (e) { setMsg(e.message || 'Bağlanılamadı.'); gbtn.disabled = false; }
    } }, 'Google ile bağlan');
    const inp = h('input', { type: 'file', accept: '.db,.sqlite,.sqlite3,application/octet-stream', style: { display: 'none' } });
    inp.onchange = async () => { if (!inp.files[0]) return; try { await Source.loadFile(inp.files[0]); done(); } catch (e) { setMsg(e.message); } };
    const lbtn = h('button', { class: 'btn primary big', onclick: async () => {
      lbtn.disabled = true; setMsg('');
      try { const r = await Source.pickLocal(); if (r.wal) toast("Dikkat: bu canlı veritabanı; son kayıtlar eksik olabilir. Web'e Gönder kopyasını seçin."); done(); }
      catch (e) { if (!e || e.name !== 'AbortError') setMsg(e.message || 'Dosya açılamadı.'); lbtn.disabled = false; }
    } }, 'Veritabanı dosyasını seç (otomatik izlenir)');
    const fbtn = h('button', { class: 'btn big', onclick: () => inp.click() }, 'Dosyadan aç (tek seferlik)');
    box.append(h('h2', {}, 'MEKSoft® Web'), h('p', {}, Source.fsa() ? 'Masaüstü programın "Web\'e Gönder" ile yazdığı kiramen_katibin.db dosyasını bir kez seçin; dosya değiştikçe sayfa kendini günceller.' : (CFG.CLIENT_ID ? 'Verilerinizi görmek için Google hesabınızla bağlanın.' : 'Veritabanı dosyasını cihazdan açabilirsiniz.')),
      msg, Source.fsa() ? lbtn : '', CFG.CLIENT_ID ? gbtn : '', fbtn, inp, h('small', { class: 'muted' }, 'Veri hiçbir yere gönderilmez; tarayıcınızda okunur.'));
  });
}

function openSettings(e) {
  const r = e.currentTarget.getBoundingClientRect(), dev = Source.device();
  Menu.show(Math.max(8, r.right - 260), r.bottom + 4, [
    { label: 'Şimdi yenile', onClick: refreshNow },
    ...(Source.fsa() ? [{ label: 'Yerel dosya seç / değiştir… (otomatik izler)', onClick: pickLocalFile }] : []),
    { label: 'Dosyadan aç… (tek seferlik)', onClick: openFilePicker },
    '-',
    { label: `Görünüm: ${dev === 'phone' ? 'Telefon' : 'Bilgisayar'} → ${dev === 'phone' ? 'Bilgisayara' : 'Telefona'} geç`, onClick: () => { Source.setDevice(dev === 'phone' ? 'desktop' : 'phone'); location.reload(); } },
    { label: `${Source.wifiOnly() ? '✓ ' : ''}Yalnızca Wi-Fi'de otomatik güncelle`, onClick: () => { LS.set('wifi_only', Source.wifiOnly() ? '0' : '1'); toast(Source.wifiOnly() ? "Mobil veride otomatik indirme kapalı." : 'Otomatik güncelleme her bağlantıda açık.'); } },
    '-',
    { label: 'Google bağlantısını kes ve verileri bu cihazdan sil', onClick: async () => { await Source.signOut(); location.reload(); } },
  ]);
}

function buildBottomBar() {
  const bar = $('#bottombar'); bar.replaceChildren();
  const items = [['dashboard', '⌂', 'Genel'], ['income', '＋', 'Gelir'], ['expense', '－', 'Gider'], ['parties', '☰', 'Cari']];
  items.forEach(([id, ic, lb]) => bar.append(h('button', { 'data-id': id, onclick: () => go(id) }, h('span', {}, ic), lb)));
  bar.append(h('button', { onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); Menu.show(r.left - 120, r.top - 12 - NAV.length * 38, NAV.filter(n => !items.some(i => i[0] === n[0])).map(([id, l]) => ({ label: l, onClick: () => go(id) }))); } }, h('span', {}, '⋯'), 'Daha'));
}

(async function boot() {
  const dev = Source.device();
  if (!dev) Source.setDevice(await chooseDevice()); else Source.applyDevice(dev);
  App.meta = { version: '0.8.27', today: new Date().toISOString().slice(0, 10), personnel_target_hours: 225, income_fields: [], expense_fields: [] };
  Source.onStatus = renderStatus; Source.onUpdate = afterDataChange;
  try { await LocalApi.init('vendor/'); } catch (e) { document.body.append(h('div', { class: 'note', style: { margin: '20px' } }, 'SQLite motoru yüklenemedi: ' + e.message)); return; }
  let have = await Source.restoreLocal();
  if (!have) have = await Source.loadCache();
  if (!have && CFG.CLIENT_ID && LS.get('connected') === '1') { try { await Source.check({ interactive: false }); have = LocalApi.loaded; } catch (e) { } }
  if (!LocalApi.loaded) await connectGate(Source.state.error || '');
  try { App.meta = await App.api('/api/meta'); } catch (e) { $('#page').append(h('div', { class: 'note' }, 'Veritabanı okunamadı: ' + e.message)); }
  const t = parseIso(App.meta.today); $('#today').textContent = `${pad2(t.d)}.${pad2(t.m)}.${t.y}`;
  const nav = $('#nav'); NAV.forEach(([id, label]) => nav.append(h('button', { 'data-id': id, onclick: () => go(id) }, label)));
  if (App.isMobile()) buildBottomBar();
  $('#btn-side').onclick = () => { if (App.isMobile()) $('#sidebar').classList.toggle('open'); else $('#sidebar').classList.toggle('collapsed'); };
  $('#btn-filter').onclick = e => { App.filterMode = !App.filterMode; e.currentTarget.classList.toggle('on', App.filterMode); DataTable.refreshHeaders(); toast(App.filterMode ? 'Filtre modu açık: sütun başlığına tıklayın.' : 'Filtre modu kapalı: başlığa tıklayınca sıralanır.'); };
  $('#btn-settings').onclick = openSettings; $('#btn-refresh').onclick = refreshNow;
  document.addEventListener('contextmenu', e => { if (e.target.closest('.dt')) e.preventDefault(); });
  document.addEventListener('click', e => { if (App.isMobile() && $('#sidebar').classList.contains('open') && !e.target.closest('#sidebar') && !e.target.closest('#btn-side')) $('#sidebar').classList.remove('open'); });
  renderStatus(Source.state);
  const start = (location.hash || '').slice(1);
  await go(NAV.some(n => n[0] === start) ? start : 'dashboard');
  if (Source.handle) Source.startPolling();
  else if (CFG.CLIENT_ID && Source.state.mode !== 'file') {
    Source.check().then(r => { if (r === 'updated') afterDataChange(); }).catch(() => { }).finally(() => Source.startPolling());
  }
})();
