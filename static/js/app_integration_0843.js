'use strict';
/* ============ Uygulama kabuğu: menü, yönlendirme, bakım, hakkında, eşitleme ============ */
const NAV = [
  ['dashboard', 'Genel Bakış'], ['income', 'Gelir'], ['expense', 'Gider'], ['cash', 'Nakit Kasa'], ['parties', 'Cari Hesaplar'], ['accounts', 'Banka / Hesaplar'],
  ['cheques', 'Çek Takip'], ['notes', 'Senet Takip'], ['commit', 'Taahhüt Takip'], ['reminders', 'Hatırlatmalar'], ['personnel', 'Personel'], ['budget', 'Bütçe'], ['reports', 'Raporlar'], ['maintenance', 'Hizmet / Bakım'], ['about', 'Hakkında'],
];

Pages.maintenance = async host => {
  host.append(titlebar('Hizmet / Bakım', 'Program ayarları, Excel işlemleri ve veritabanı bakım araçları.'));
  const info = await App.api('/api/maintenance/info');
  const mb = (info.size / 1048576).toFixed(2);
  const SU = Writer.isSuper();
  /* MEKSOFTDATA: tüm düğmeler etkin. Diğer kullanıcılar (yönetici dahil): eskisi gibi pasif. */
  const run = fn => () => Promise.resolve().then(fn).catch(e => toast((e && e.message) || String(e)));
  const btn = (label, { onclick = null, danger = false, su = null } = {}) => {
    const fn = SU && su ? run(su) : onclick;
    return fn ? h('button', { class: 'btn primary' + (danger && SU ? ' danger' : ''), onclick: fn }, label)
      : h('button', { class: 'btn primary disabled' + (danger ? ' danger' : ''), disabled: true, title: "Web sürümü salt okunurdur; bu işlem masaüstü programında yapılır." }, label);
  };
  const group = (title, buttons) => h('fieldset', { class: 'mgroup' }, h('legend', {}, title), ...buttons);
  const pend = SU ? [Maint.pendingPanel()] : [];
  host.append(h('div', { class: 'note' }, `Veritabanı: ${info.database} · Boyut: ${mb} MB · Son değişiklik: ${new Date(info.modified).toLocaleString('tr-TR')}`),
    SU ? h('div', { class: 'note', style: { borderColor: '#ff8c00' } }, 'MEKSOFTDATA yetkisi: tüm işlemler etkin. Yaptığınız değişiklikler önce bu cihazdaki veriye işlenir, ardından "Web\'e Gönder" ile Google Drive üzerinden masaüstü programa iletilir.') : '',
    h('div', { class: 'mgrid' },
      group('Görsel', [btn('Logo Seç', { su: Maint.logoDialog }), btn('Logo Yanı Yazısı', { su: Maint.logoTextDialog })]),
      group('Veri Aktarma', [btn('Excel Gelir-Gider Verilerini İçe Aktar', { su: Maint.excelImport }), btn('Excel Gelir-Gider Verilerini Dışa Aktar', { su: Maint.excelExport })]),
      group('Veri Yedekleme', [btn('Veri Tabanı Yedekle (.db indir)', { su: Maint.backup }), btn('Yedekten Geri Yükle', { su: Maint.restore })]),
      group("Web'e Gönder (Google Drive)", [...pend, btn("Web'e Gönder", { su: Maint.send }), btn('Drive Klasörünü Seç / Değiştir', { su: Maint.folderDialog })]),
      ...(Auth.enabled() ? [group('Kullanıcı / Güvenlik', [
        h('div', { class: 'note', style: { margin: 0 } }, 'Aktif Kullanıcı: ', h('b', { style: { color: '#ff8c00' } }, (Auth.user && Auth.user.name) || '-')),
        btn('Parolamı Değiştir', { su: Maint.changePassword }), btn('Kullanıcı Yönetimi', { onclick: SU ? run(Maint.userManagement) : openUserManagement }), btn('Oturumu Kilitle', { onclick: () => Auth.lock() }), auditButton()])] : []),
      group('Veri Silme', [btn('Verileri Sil', { danger: true, su: Maint.wipe })]),
      group('Tema Ayarları', SU ? Maint.themePanel() : [h('div', { class: 'note' }, 'Renkler, yazı tipi ve hazır temalar masaüstü programında ayarlanır.'), btn('Uygula ve Kaydet'), btn('Varsayılan Temaya Dön')])));
};

/** Hizmet / Bakım → İşlem Günlüğü düğmesi: yalnızca ADMIN ve MEKSOFTDATA için etkin, diğer kullanıcılar için pasif görünür. */
function auditButton() {
  const ok = typeof Audit !== 'undefined' && Audit.canView();
  return ok ? h('button', { class: 'btn primary', onclick: () => { try { Audit.open(); } catch (e) { toast((e && e.message) || String(e)); } } }, 'İşlem Günlüğü')
    : h('button', { class: 'btn primary disabled', disabled: true, title: 'İşlem günlüğünü yalnızca ADMIN ve MEKSOFTDATA kullanıcıları görebilir.' }, 'İşlem Günlüğü');
}

/** Masaüstü "Kullanıcı Yönetimi" penceresinin salt okunur karşılığı (yönetici yetkisi gerekir). */
function openUserManagement() {
  if (!Auth.isAdmin()) { toast('Bu işlem için yönetici yetkisi gerekir.'); return; }
  const created = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : '-'; };
  const rows = Auth.users().filter(u => u.key !== 'meksoftdata' || (Auth.user && Auth.user.key === 'meksoftdata')).map(u => ({ key: u.key, name: u.name, role: u.role === 'admin' ? 'Yönetici' : 'Kullanıcı', created: created(u.created) }));
  const t = new DataTable({
    rows, rowId: r => r.key, defaultSort: { key: 'name', dir: 1 }, showTotal: () => false,
    columns: [{ key: 'name', label: 'KULLANICI ADI', width: 240 }, { key: 'role', label: 'YETKİ', width: 120, align: 'c' }, { key: 'created', label: 'OLUŞTURMA TARİHİ', width: 160, align: 'c' }],
  });
  const info = Auth.fileInfo();
  const ro = (label, color) => h('button', { class: 'btn ucolor', disabled: true, style: { background: color }, title: 'Web sürümü salt okunurdur; bu işlem masaüstü programında yapılır.' }, label);
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } },
    h('div', { class: 'note', style: { margin: 0 } }, `Kullanıcı dosyası: ${info ? info.file : '-'}${info ? ' · Son okuma: ' + fmtStamp(info.loaded) : ''}`), t.host,
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' } }, ro('Kullanıcı Ekle', '#15803d'), ro('Parolayı Sıfırla', '#ea580c'), ro('Sil', '#dc2626')),
    h('div', { style: { display: 'grid' } }, ro('Yeni Kurtarma Kodu', '#2c8d50')));
  let w; w = Win.open({ title: 'Kullanıcı Yönetimi', width: 680, height: 470, body, foot: [h('span', { class: 'mid muted' }, 'Ekleme, silme ve parola işlemleri masaüstünde yapılır.'), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

/** Hakkında başlık bandındaki kod parçacığı animasyonu (masaüstü _animate_about_code karşılığı).
 *  Python / SQL / Java kod parçaları bandın ortasından sağa, sola ve çaprazlara fırlar; yalnızca Hakkında sayfası açıkken çalışır. */
function startAboutFx(hero, canvas) {
  const ctx = canvas.getContext('2d'); if (!ctx) return () => { };
  const COLORS = ['#86efac', '#7dd3fc', '#c4b5fd', '#fcd34d', '#a5f3fc'];
  const SAMPLES = ['import sqlite3', 'SELECT * FROM ledger', 'class ERPManager', 'def analyze()', 'JOIN accounts', 'public class MEKSoft', 'for row in cursor', 'UPDATE ledger', "print('OLAP')", 'CREATE INDEX', 'db.commit()', 'INSERT INTO db'];
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const hex = c => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.trim()); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [15, 23, 42]; };
  const blend = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
  const heroColor = getComputedStyle(document.documentElement).getPropertyValue('--sb').trim() || '#0f172a';
  const TICK = 45;                                      // masaüstündeki 45 ms'lik adım
  let W = 0, H = 0, particles = [], tick = 0, acc = 0, last = 0, raf = 0, alive = true;
  const resize = () => {
    const r = hero.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height; canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr)); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); particles = [];
  };
  const bounds = () => ({ xMin: W * 0.23, yMin: 16, xMax: W - Math.max(96, W * 0.085), yMax: H - 20, launchY: H * 0.52, launchX: W * 0.63 });
  function spawn(b) {
    const color = pick(COLORS), pickDir = Math.random();
    const vx = pickDir < 0.34 ? -rnd(5.8, 8.8) : pickDir < 0.49 ? rnd(-1.2, 1.8) : rnd(6.2, 10.4), vy = rnd(-7.2, 7.2);
    const angle = Math.max(-34, Math.min(34, Math.atan2(vy, Math.max(0.8, Math.abs(vx))) * 180 / Math.PI));
    particles.push({ x: b.launchX + rnd(-135, 102), y: b.launchY + rnd(-55, 55), vx, vy, age: 0, life: Math.floor(rnd(54, 87)), text: pick(SAMPLES), color, trail: blend(heroColor, color, 0.48), angle, size: pick([8, 9, 10]) + 1.5 });
  }
  function step() {
    const b = bounds(); if (b.xMax - b.xMin < 115 || b.yMax - b.yMin < 55) return;
    tick++; if (tick % 3 === 1 && particles.length < 18) spawn(b);
    particles = particles.filter(p => { p.age++; p.x += p.vx; p.y += p.vy; return !(p.age >= p.life || p.x < b.xMin || p.x > b.xMax || p.y < b.yMin || p.y > b.yMax); });
  }
  function draw(alpha) {
    ctx.clearRect(0, 0, W, H);
    for (const p of particles) {
      const x = p.x + p.vx * alpha, y = p.y + p.vy * alpha;
      ctx.strokeStyle = p.trail; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - p.vx * 3.5, y - p.vy * 3.5); ctx.lineTo(x - p.vx * 0.8, y - p.vy * 0.8); ctx.stroke();
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(x, y); ctx.rotate(-p.angle * Math.PI / 180);   // Tk "angle": saat yönünün tersi
      ctx.font = `700 ${p.size}px Consolas, "Cascadia Mono", Menlo, "DejaVu Sans Mono", monospace`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(p.text, 0, 0); ctx.restore();
    }
  }
  function frame(ts) {
    if (!alive) return;
    if (!hero.isConnected) { stop(); return; }
    if (!last) last = ts; acc += Math.min(200, ts - last); last = ts;
    while (acc >= TICK) { step(); acc -= TICK; }
    draw(acc / TICK); raf = requestAnimationFrame(frame);
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  const onVis = () => { last = 0; };
  function stop() { alive = false; cancelAnimationFrame(raf); ro && ro.disconnect(); document.removeEventListener('visibilitychange', onVis); particles = []; }
  resize(); ro && ro.observe(hero); document.addEventListener('visibilitychange', onVis); raf = requestAnimationFrame(frame);
  return stop;
}

/** MEKSOFTDATA: diğer kullanıcılar için son giriş tarihi (kullanici_ayar.json içindeki user_access_until) — günlük işlemi olarak masaüstüne gider. */
function editAccessDate() {
  const cur = Auth.accessUntil(), iso = Edit.toIso(cur);
  Edit.openForm({ title: 'Diğer Kullanıcılar İçin Son Giriş Tarihi', width: 520, height: 280, saveLabel: 'Kaydet',
    note: 'Bu tarihten sonra yönetici olmayan kullanıcılar giriş yapamaz. Tarihi boş bırakıp kaydederseniz süre sınırı kalkar. MEKSOFTDATA ve yönetici kullanıcılar etkilenmez.',
    fields: [{ key: 'until', label: 'Son giriş tarihi (bu gün dahil)', type: 'date', wide: true }], values: { until: iso },
    onSave: (v, w) => { const d = v.until ? Edit.toIso(v.until).split('-').reverse().join('.') : ''; Writer.userOp('user_access_until', { value: d }); w.close(); toast(d ? 'Son giriş tarihi güncellendi.' : 'Süre sınırı kaldırıldı.'); go('about', false); } });
}

Pages.about = host => {
  const hero = h('div', { class: 'about-hero' });
  const fx = h('canvas', { class: 'about-fx' });
  hero.append(fx, h('i', { class: 'about-stripe' }),
    h('div', { class: 'about-htext' },
      h('div', { class: 'about-over' }, 'MEKSOFT  /  KURUMSAL YAZILIM ÇÖZÜMLERİ'),
      h('h1', { class: 'about-h1' }, 'Program Hakkında'),
      h('div', { class: 'about-sub' }, 'Kurumsal Kaynak Yönetimi  •  Finansal Takip  •  Veri Analizi'),
      h('div', { class: 'about-sub' }, 'İş Zekâsı  •  Karar Destek Sistemleri')),
    h('span', { class: 'about-badge b1', title: 'Python' }, h('img', { src: 'static/img/badge-python.png', alt: 'Python' })),
    h('span', { class: 'about-badge b2', title: 'SQL' }, h('img', { src: 'static/img/badge-sql.png', alt: 'SQL' })));
  const cv = (el, vars) => { for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v); return el; };   // CSS değişkenleri
  const tile = (label, value, color) => cv(h('div', { class: 'about-tile' }, h('b', {}, label), h('span', {}, value)), { '--ta': color });
  const pill = (label, url, fill, fg) => cv(h('a', { class: 'about-pill', href: url, target: '_blank', rel: 'noopener' }, label), { '--pf': fill, '--pc': fg });
  const lim = Auth.accessUntil(), box = Auth.enabled() && Writer.isSuper()
    ? h('div', { class: 'accessbox' }, h('b', {}, 'Diğer kullanıcılar için son giriş tarihi:'), h('span', { class: 'acc-date' }, lim || '—'),
      lim ? h('span', { class: 'acc-state ok' }, `Kayıtlı: ${lim} (bu gün dahil giriş serbest)`) : h('span', { class: 'acc-state none' }, 'Süre sınırı yok.'),
      Writer.isSuper() ? h('button', { class: 'btn primary', style: { marginLeft: '8px' }, onclick: editAccessDate }, 'Tarihi Değiştir') : h('span', { class: 'muted' }, '· Değiştirmek için masaüstü programı kullanın.')) : null;
  host.append(h('div', { class: 'about-wrap' },
    h('div', { class: 'about-card' }, hero,
      h('div', { class: 'about-body' },
        h('h2', { id: 'about-brand-title', class: 'about-brand-title', style: { display: 'block', visibility: 'visible', opacity: '1', margin: '0 0 10px', fontSize: '16px', lineHeight: '1.3', fontWeight: '800', color: '#172554' } }, 'MEKSoft® Web Entegrasyon'),
        h('p', {}, 'Bu program, Yönetim Bilişim Sistemleri uzmanı ve Proje Yöneticisi Mehmet Engin KARATAŞ tarafından, OLAP, OLTP disipliniyle ve SQLite veri tabanı sorgulama dili kullanılarak Python programlama dilinde yazılmıştır. Web arayüzünde Java dili , biçimlendirme arayüzü olarak Css yapısı kullanılmıştır.'),
        h('p', {}, 'Yapı kurgusunda Google Cloud, Google Drive tabanında sunucusuz olarak başka bir bilgisayar, tablet ya da cep telefonundan ana programa online bağlanmanızı ya da offline olarak gözlem yapmanızı sağlayan mimari alt yapıda tasarlanmıştır. Karar verici mekanizmaların gerçek zamanlı olarak verileri görebilmesi ve karar stratejilerini geliştirebilmesi hedeflenmiştir.'),
        h('p', {}, 'Kurumsal Kaynak Planlaması (ERP) İş Zekâsı vizyonuyla, analitik pivot, çapraz raporlama, gelişmiş grafik betimlemeli veri analizi ve stratejik karar destek sistemleri odaklı olarak üretilmiştir.')),
      h('div', { class: 'about-tiles' }, tile('TEKNOLOJİ', 'Python  •  SQLite  •  Java  •  CSS  •  OLAP / OLTP', '#0f766e'), tile('ÇALIŞMA ODAĞI', 'ERP  •  Analitik Pivot  •  Çapraz Raporlama  •  Karar Destek Sistemi', '#4f46e5')),
      h('div', { class: 'about-foot' },
        h('div', { class: 'about-brand' }, 'MEKSoft® Yazılım Geliştirme, İş Zekâsı ve Mühendislik Çözümleri 1997 - 2027', h('small', {}, 'MEKSoft® Software Development, Business Intelligence and Engineering Solutions'), h('small', {}, 'Management Information Systems Specialist Mehmet Engin KARATAŞ')),
        h('div', { class: 'about-pills' }, pill('in  LinkedIn', 'https://www.linkedin.com/in/mehmet-engin-karatas', '#e8f2ff', '#0a66c2'), pill('↗  Web Sitesi', 'https://teknostalji.my.canva.site/', '#e7f8f1', '#0f766e')))),
    box));
  App.cleanups.push(startAboutFx(hero, fx));
};

/* ---- yönlendirme ---- */
async function go(id, push = true, { keepView = false } = {}) {
  const page = $('#page'); Win.closeAll(); Popup.close(); Menu.close();
  const prevScroll = keepView && App.current === id ? page.scrollTop : 0;
  if (!keepView || App.current !== id) TabMemory.map.clear();
  App.cleanups.splice(0).forEach(f => { try { f(); } catch (e) { } });
  App.current = id; App.setSelection(App.selText(0, 0, 0, 0));
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.id === id));
  $$('#bottombar button[data-id]').forEach(b => b.classList.toggle('active', b.dataset.id === id));
  $('#sidebar').classList.remove('open');
  page.replaceChildren();
  if (push) { try { history.replaceState(null, '', '#' + id); } catch (e) { } }
  TabMemory.restore = keepView;
  try { await Pages[id](page); } catch (e) { console.error(e); page.append(h('div', { class: 'note' }, 'Sayfa yüklenemedi: ' + e.message)); }
  finally { TabMemory.restore = false; }
  page.scrollTop = prevScroll;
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
  if (!Win.stack.length && Pages[App.current]) { toast('Veriler güncellendi.'); go(App.current, false, { keepView: true }); } else toast('Yeni veri var; pencereyi kapatınca güncellenir.');
}
const pad2 = n => String(n).padStart(2, '0');
async function refreshNow() {
  if (Auth.enabled()) Auth.refresh();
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
    ...(Auth.enabled() ? [{ label: 'Oturumu kilitle', onClick: () => Auth.lock() },
      { label: 'Kullanıcı bilgilerini yenile (Google Drive / kullanici_ayar.json)', onClick: async () => { try { if (!(await Auth.refresh({ interactive: true }))) await Auth.pickFile(); toast('Kullanıcı bilgileri güncellendi.'); } catch (e) { if (!e || e.name !== 'AbortError') toast(e.message || 'Dosya okunamadı.'); } } }, '-'] : []),
    { label: 'Google bağlantısını kes ve verileri bu cihazdan sil', onClick: async () => { await Source.signOut(); await Auth.forget(); location.reload(); } },
  ]);
}

function buildBottomBar() {
  const bar = $('#bottombar'); bar.replaceChildren();
  const items = [['dashboard', '⌂', 'Genel'], ['income', '＋', 'Gelir'], ['expense', '－', 'Gider'], ['parties', '☰', 'Cari']];
  items.forEach(([id, ic, lb]) => bar.append(h('button', { 'data-id': id, onclick: () => go(id) }, h('span', {}, ic), lb)));
  // "Daha": uzun liste yerine alttan açılan 3 sütunlu menü.
  const sheet = () => { const close = () => back.remove(); const back = h('div', { class: 'msheet', onclick: e => { if (e.target === back) close(); } },
    h('div', {}, ...NAV.filter(n => !items.some(i => i[0] === n[0])).map(([id, l]) => h('button', { class: App.current === id ? 'active' : '', onclick: () => { close(); go(id); } }, l)))); document.body.append(back); };
  bar.append(h('button', { onclick: sheet }, h('span', {}, '⋯'), 'Daha'));
}

/** Başlıkta bekleyen web değişikliği rozeti (yalnızca MEKSOFTDATA) + sessiz otomatik Drive gönderimi. */
function setupPendingBadge() {
  const b = h('button', { id: 'btn-pending', class: 'hbtn pendbadge hidden', title: "Masaüstüne gönderilmeyi bekleyen web değişiklikleri — tıklayın: Web'e Gönder" }, '⬆ 0');
  const ref = $('#btn-refresh'); ref && ref.parentNode.insertBefore(b, ref);
  b.onclick = () => Maint.send().catch(e => toast(e.message || String(e)));
  let timer = 0;
  const upd = () => {
    const su = Writer.isSuper(), n = su ? Writer.pending() : 0, un = su ? Writer.unsent() : 0;
    b.classList.toggle('hidden', !n); b.classList.toggle('warn', un > 0); b.textContent = `⬆ ${n}`;
    b.title = n ? `${n} değişiklik masaüstüne işlenmeyi bekliyor (${un} tanesi Drive'a gönderilmedi). Tıklayın: Web'e Gönder` : '';
    clearTimeout(timer);
    if (su && un && LS.get('wconnected') === '1') timer = setTimeout(async () => { try { const r = await Writer.send({ interactive: false }); if (r.status === 'uploaded') toast(`${r.count} değişiklik Drive'a gönderildi.`, 2600); } catch (e) { } }, 8000);
  };
  Writer.onChange(upd); Auth.onUser(upd); upd();
}

(async function boot() {
  const dev = Source.device();
  if (!dev) Source.setDevice(await chooseDevice()); else Source.applyDevice(dev);
  App.meta = { version: '0.8.43', today: new Date().toISOString().slice(0, 10), personnel_target_hours: 225, income_fields: [], expense_fields: [] };
  Source.onStatus = renderStatus; Source.onUpdate = afterDataChange;
  try { await LocalApi.init('vendor/'); } catch (e) { document.body.append(h('div', { class: 'note', style: { margin: '20px' } }, 'SQLite motoru yüklenemedi: ' + e.message)); return; }
  // Masaüstündeki gibi açılışta kullanıcı adı / parola istenir (config.js içinde REQUIRE_LOGIN:false ile kapatılabilir).
  Auth.onUser(u => { const f = $('.sidefoot'); if (!f || !u.name) return; let el = $('#sideuser'); if (!el) { el = h('div', { id: 'sideuser', class: 'sideuser' }); f.append(el); } el.textContent = 'Kullanıcı: ' + u.name; });
  await Writer.init();
  try { await Audit.init(); } catch (e) { console.warn('İşlem günlüğü başlatılamadı', e); }
  LocalApi.afterLoad = () => { Writer.replay(); Writer.applySettings(); };
  await Auth.ensure();
  // Oturum kilitlenip başka kullanıcıyla girilince açık sayfa (ör. Hizmet / Bakım) yeni kullanıcının yetkisine göre yeniden çizilir;
  // aksi halde önceki kullanıcının (MEKSOFTDATA) etkin düğmeleri ekranda kalırdı.
  let lastUserKey = Auth.user ? Auth.user.key : '';
  Auth.onUser(u => {
    const k = u ? u.key : '';
    if (k === lastUserKey) return;
    lastUserKey = k;
    if (App.current && Pages[App.current]) go(App.current, false);
  });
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
  setupPendingBadge();
  Writer.applySettings();
  const start = (location.hash || '').slice(1);
  await go(NAV.some(n => n[0] === start) ? start : 'dashboard');
  if (Source.handle) Source.startPolling();
  else if (CFG.CLIENT_ID && Source.state.mode !== 'file') {
    Source.check().then(r => { if (r === 'updated') afterDataChange(); }).catch(() => { }).finally(() => Source.startPolling());
  }
})();

/* Metni "Excel" ile başlayan tüm düğmeler (tablo "Excel" düğmeleri ve Hizmet / Bakım'daki Excel işlemleri) yeşil zemin / beyaz yazı alır. */
(() => {
  const tag = root => { const list = root.nodeType === 1 ? [root, ...root.querySelectorAll('button')] : []; for (const b of list) if (b.tagName === 'BUTTON' && !b.classList.contains('xl') && /^Excel/i.test((b.textContent || '').trim())) b.classList.add('xl'); };
  const start = () => { tag(document.body); new MutationObserver(ms => { for (const m of ms) m.addedNodes.forEach(n => n.nodeType === 1 && tag(n)); }).observe(document.body, { childList: true, subtree: true }); };
  document.body ? start() : document.addEventListener('DOMContentLoaded', start);
})();
