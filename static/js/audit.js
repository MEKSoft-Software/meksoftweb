'use strict';
/* ============================================================================
   MEKSoft Web — İşlem Günlüğü (masaüstü "İşlem Günlüğü" ile aynı kayıtlar)
   ----------------------------------------------------------------------------
   İki parçası vardır:

   1) OLAYLAR (web → masaüstü). Bu cihazdaki oturum olayları (giriş, hatalı giriş, oturum kilidi, çıkış,
      günlüğün görüntülenmesi / dışa aktarılması) tarayıcıda (IndexedDB, anahtar "audit") saklanır ve Drive
      klasörüne `meksoft_web_islem_<CİHAZ>.json` olarak yazılır. Masaüstü program bu dosyayı okuyup olayları
      kendi işlem günlüğüne "<kullanıcı> (Web)" adıyla ekler (aynı olay `id` ile ikinci kez eklenmez).
      Dosya kümülatiftir: son 14 günün olayları her gönderimde yeniden yazılır; masaüstü kapalıysa olaylar kaybolmaz.
      Veri kayıtları (gelir/gider vb.) bu yoldan gitmez: onları MEKSOFTDATA'nın günlüğü (writer.js) taşır ve
      masaüstü uygularken eski/yeni değerleriyle "MEKSOFTDATA (Web)" adına günlüğe yazar.
      Drive yazma izni yoksa olaylar cihazda bekler; izin bir kez verildiğinde (Web'e Gönder) sessizce gönderilir.
      Hiçbir hata uygulamanın çalışmasını etkilemez.

   2) GÖRÜNTÜLEME (masaüstü → web). Masaüstü "Web'e Gönder" ile Drive klasörüne `meksoft_islem_gunlugu.json`
      yazar (son 3 ayın kayıtları). Hizmet / Bakım → "İşlem Günlüğü" bu dosyayı indirir ve süzülebilir bir
      tabloda gösterir. Yalnızca ADMIN ve MEKSOFTDATA kullanıcıları açabilir (diğerleri için düğme pasiftir).
      NOT: Bu, istemci tarafı bir yetki kapısıdır (sunucu yoktur); Drive klasörünü yalnızca güvendiğiniz
      kişilerle paylaşın.
   ============================================================================ */
const Audit = (() => {
  const EVENT_PREFIX = 'meksoft_web_islem_', LOG_FILE = 'meksoft_islem_gunlugu.json';
  const KEEP_MS = 14 * 24 * 3600 * 1000, MAX_EVENTS = 2000, MAX_TEXT = 300;
  const KNOWN = ['GİRİŞ', 'GİRİŞ BAŞARISIZ', 'OTURUM KİLİDİ', 'OTURUM AÇILDI', 'ÇIKIŞ', 'GÜNLÜK GÖRÜNTÜLEME', 'GÜNLÜK DIŞA AKTARMA'];
  let st = null, early = [], flushTimer = 0, retryTimer = 0, flushing = false, openWin = null;
  const pad = n => String(n).padStart(2, '0');
  const rand = (n = 3) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const persist = () => { try { if (st) IDB.set('audit', st); } catch (e) { } };

  /* ---------------- yetki ---------------- */
  /** Yalnızca kullanıcı adı ADMIN veya MEKSOFTDATA olanlar (masaüstüyle aynı kural). */
  const canView = () => { try { const k = (typeof Auth !== 'undefined' && Auth.user && Auth.user.key) || ''; return k === 'admin' || k === 'meksoftdata'; } catch (e) { return false; } };

  /* ---------------- olay kuyruğu ---------------- */
  async function init() {
    let s = await IDB.get('audit');
    if (!s || !Array.isArray(s.events)) s = { device: 'A' + rand(3), seq: 0, events: [], folderId: '', fileId: '', lastSent: '' };
    st = s; prune();
    early.splice(0).forEach(add);
    persist(); schedule();
  }
  function prune() {
    const limit = Date.now() - KEEP_MS;
    st.events = st.events.filter(e => { const t = Date.parse(e.t); return Number.isFinite(t) && t >= limit; }).slice(-MAX_EVENTS);
  }
  function add(e) { e.id = `${st.device}-${++st.seq}`; e.sent = false; st.events.push(e); }
  /** Bir olay kaydeder. Bilinmeyen olay türleri yok sayılır; hata olursa sessizce geçer. */
  function log(event, detail = '', opt = {}) {
    try {
      if (!KNOWN.includes(event)) return;
      const who = opt.user != null ? String(opt.user) : ((typeof Auth !== 'undefined' && Auth.user && Auth.user.name) || '');
      const e = { event, detail: String(detail || '').slice(0, MAX_TEXT), user: who.slice(0, 80), t: new Date().toISOString() };
      if (!st) { if (early.length < 200) early.push(e); return; }
      add(e); prune(); persist(); schedule();
    } catch (err) { }
  }
  const unsent = () => (st ? st.events.filter(e => !e.sent).length : 0);

  /* ---------------- Drive'a gönderme ---------------- */
  /** Gönderim yalnızca bu cihazda Drive yazma izni daha önce verilmişse otomatik denenir (izin penceresi açmaz). */
  function schedule(ms = 4000) {
    clearTimeout(flushTimer);
    if (!st || !unsent() || !(typeof CFG !== 'undefined' && CFG.CLIENT_ID) || LS.get('wconnected') !== '1') return;
    flushTimer = setTimeout(() => { flush({ interactive: false }); }, ms);
  }
  async function flush({ interactive = false } = {}) {
    if (!st || flushing || !unsent()) return { status: 'empty' };
    flushing = true;
    try {
      const payload = { format: 'meksoft-web-audit', version: 1, app: 'MEKSoft Web', device: st.device, created: new Date().toISOString(), events: st.events.map(({ sent, ...e }) => e) };
      const folderId = st.folderId || (typeof Writer !== 'undefined' && Writer.state && Writer.state.folderId) || '';
      const r = await Source.uploadFile({ name: EVENT_PREFIX + st.device + '.json', text: JSON.stringify(payload), folderId, fileId: st.fileId, interactive });
      st.folderId = r.folderId || st.folderId; st.fileId = r.id; st.lastSent = new Date().toISOString();
      st.events.forEach(e => { e.sent = true; }); persist();
      return { status: 'uploaded' };
    } catch (e) {
      clearTimeout(retryTimer); retryTimer = setTimeout(() => schedule(0), 120000);                       // izin / ağ sorunu: iki dakika sonra yeniden dene
      return { status: 'failed', error: (e && e.message) || String(e) };
    } finally { flushing = false; }
  }

  /* ---------------- günlük dosyasını indirme (masaüstü → web) ---------------- */
  async function fetchLog({ interactive = false } = {}) {
    const db = await Source.findFile(interactive), parent = db.parents && db.parents[0];
    const q = encodeURIComponent(`name='${LOG_FILE}' and trashed=false` + (parent ? ` and '${parent}' in parents` : ''));
    const j = await (await Source.gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true`, interactive)).json();
    if (!j.files || !j.files.length) throw new Error(`Google Drive'da "${LOG_FILE}" dosyası bulunamadı. Masaüstü programı güncel sürümle çalışırken "Web'e Gönder"e basın ve Drive eşitlemesinin bitmesini bekleyin.`);
    const meta = j.files[0];
    const text = await (await Source.gfetch(`https://www.googleapis.com/drive/v3/files/${meta.id}?alt=media&supportsAllDrives=true`, interactive)).text();
    let doc; try { doc = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('İşlem günlüğü dosyası okunamadı (bozuk ya da yarım yüklenmiş olabilir). Biraz sonra yeniden deneyin.'); }
    if (!doc || doc.format !== 'meksoft-audit-log' || !Array.isArray(doc.rows)) throw new Error('Bu dosya bir işlem günlüğü dosyası değil.');
    const rows = doc.rows.map(r => ({ ts: String(r.ts || ''), tarih: String(r.tarih || ''), user: String(r.user || ''), event: String(r.event || ''), module: String(r.module || ''),
      record: String(r.record || ''), detail: String(r.detail || ''), old: String(r.old || ''), new: String(r.new || '') }));
    const out = { rows, created: String(doc.created || ''), modified: meta.modifiedTime || '', fetched: new Date().toISOString() };
    IDB.set('audit_view', out);                                     // çevrimdışı görüntüleme için son kopya
    return out;
  }

  /* ---------------- tarih kutusu yardımcıları (masaüstüyle aynı davranış) ---------------- */
  /** 15122026 → 15.12.2026. final=true (kutudan çıkarken): 151226, 5.2.2026, 15/12/2026, 15-12-26 de düzeltilir. */
  function fixDate(raw, final = false) {
    const t = String(raw || '').trim();
    if (/^\d{8}$/.test(t)) return `${t.slice(0, 2)}.${t.slice(2, 4)}.${t.slice(4)}`;
    if (!final || !t) return raw;
    if (/^\d{6}$/.test(t)) return `${t.slice(0, 2)}.${t.slice(2, 4)}.20${t.slice(4)}`;
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(t);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${pad(+m[1])}.${pad(+m[2])}.${y}`; }
    return raw;
  }
  /** "gg.aa.yyyy" → "yyyy-aa-gg" (geçerli bir takvim günü değilse null). */
  function toIso(text) {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text || '').trim()); if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]); if (d.getFullYear() !== +m[3] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[1]) return null;
    return `${m[3]}-${m[2]}-${m[1]}`;
  }
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const isoToText = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };

  /** Tarih kutusu: en çok 10 karakter, 8 rakam yazınca otomatik gg.aa.yyyy, çift tıklayınca takvim (boşsa bugün seçilir). */
  function dateBox() {
    const inp = h('input', { type: 'text', class: 'ainp', maxlength: '10', placeholder: 'gg.aa.yyyy', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false' });
    const wrap = h('span', { class: 'adate' });
    inp.addEventListener('input', () => { const f = fixDate(inp.value, false); if (f !== inp.value) inp.value = f; });
    inp.addEventListener('blur', () => { const f = fixDate(inp.value, true); if (f !== inp.value) inp.value = f; });
    const openCalendar = () => {
      if (!toIso(inp.value)) inp.value = isoToText(todayIso());               // boşsa / geçersizse bugün otomatik seçilir
      wrap.querySelectorAll('.adp').forEach(x => x.remove());
      const dp = h('input', { type: 'date', class: 'adp', tabindex: '-1', 'aria-hidden': 'true' });
      let dead = false; const kill = () => { dead = true; dp.remove(); };
      dp.value = toIso(inp.value) || todayIso();
      dp.addEventListener('change', () => { if (dead) return; if (dp.value) inp.value = isoToText(dp.value); kill(); inp.dispatchEvent(new Event('change')); });
      dp.addEventListener('blur', () => setTimeout(kill, 200));
      inp.addEventListener('input', kill, { once: true });                 // elle yazmaya başlanınca takvim kapanır, değeri ezmez
      wrap.append(dp);
      try { if (dp.showPicker) dp.showPicker(); else dp.click(); } catch (e) { try { dp.focus(); dp.click(); } catch (e2) { } }
    };
    inp.addEventListener('dblclick', openCalendar);
    const cal = h('button', { type: 'button', class: 'acal', title: 'Takvim', tabindex: '-1', onclick: openCalendar }, '📅');
    wrap.append(inp, cal);
    return { el: wrap, input: inp };
  }

  /* ---------------- İşlem Günlüğü penceresi ---------------- */
  function detailWindow(r) {
    const split = v => String(v || '').replace(/ \| /g, '\n');
    const kv = (k, v, mono) => [h('div', { class: 'akey' }, k), h('div', { class: 'aval' + (mono ? ' mono' : '') }, v || '—')];
    let w; w = Win.open({ title: 'Günlük Ayrıntısı', width: 720, height: 520,
      body: h('div', { class: 'adetail' }, ...kv('Tarih / Saat', r.tarih), ...kv('Kullanıcı', r.user), ...kv('Olay', r.event), ...kv('Bölüm', r.module), ...kv('Kayıt No', r.record),
        ...kv('Açıklama', r.detail), ...kv('Eski Değer', split(r.old), true), ...kv('Yeni Değer', split(r.new), true)),
      foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }

  function open() {
    if (!canView()) { toast('İşlem günlüğünü yalnızca ADMIN ve MEKSOFTDATA kullanıcıları görebilir.'); return; }
    if (openWin && Win.stack.includes(openWin)) return;
    log('GÜNLÜK GÖRÜNTÜLEME', 'İşlem günlüğü penceresi açıldı');
    const state = { all: [], shown: [], meta: null };
    const from = dateBox(), to = dateBox();
    const userSel = sel(['Tümü'], 'Tümü'), eventSel = sel(['Tümü'], 'Tümü');
    const q = h('input', { type: 'text', class: 'ainp wide', placeholder: 'açıklama / değer / bölüm', autocomplete: 'off' });
    const info = h('span', { class: 'mid muted ainfo' }, 'Günlük yükleniyor…');
    const lbl = (t, el) => h('label', { class: 'afld' }, h('span', {}, t), el);

    const table = new DataTable({
      rows: [], rowId: r => r.__k, defaultSort: { key: 'tarih', dir: -1 }, showTotal: () => false, stripe: true,
      rowClass: r => (/BAŞARISIZ/.test(r.event) ? 'audit-fail ' : (/^SİL|VERİ SİLME/.test(r.event) ? 'audit-del ' : '')),
      onDblClick: r => r && detailWindow(r),
      columns: [
        { key: 'tarih', label: 'TARİH / SAAT', width: 150, get: r => r.ts, fmt: r => r.tarih },
        { key: 'user', label: 'KULLANICI', width: 140 }, { key: 'event', label: 'OLAY', width: 160 },
        { key: 'module', label: 'BÖLÜM', width: 160, align: 'c' }, { key: 'record', label: 'KAYIT NO', width: 90, align: 'c' },
        { key: 'detail', label: 'AÇIKLAMA', width: 300 }, { key: 'old', label: 'ESKİ DEĞER', width: 280 }, { key: 'new', label: 'YENİ DEĞER', width: 280 },
      ],
    });

    function fillLists() {
      const uniq = k => [...new Set(state.all.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
      const keep = [userSel.value, eventSel.value];
      for (const [s, k, v] of [[userSel, 'user', keep[0]], [eventSel, 'event', keep[1]]]) {
        s.replaceChildren(...['Tümü', ...uniq(k)].map(x => h('option', { value: x }, x)));
        s.value = [...s.options].some(o => o.value === v) ? v : 'Tümü';
      }
    }
    function apply() {
      const f = from.input.value.trim(), t = to.input.value.trim(), fi = f ? toIso(f) : null, ti = t ? toIso(t) : null;
      if ((f && !fi) || (t && !ti)) { toast('Tarihler gg.aa.yyyy biçiminde olmalıdır (örnek: 08.12.2026).'); return; }
      const needle = q.value.trim().toLocaleLowerCase('tr');
      const rows = state.all.filter(r => (!fi || r.ts >= fi + ' 00:00:00') && (!ti || r.ts <= ti + ' 23:59:59') && (userSel.value === 'Tümü' || r.user === userSel.value)
        && (eventSel.value === 'Tümü' || r.event === eventSel.value) && (!needle || r.__hay.includes(needle)));
      state.shown = rows; table.setRows(rows);
      const m = state.meta, un = unsent();
      info.textContent = `${rows.length} kayıt listelendi` + (m && m.created ? ` · Masaüstünden: ${m.created.slice(8, 10)}.${m.created.slice(5, 7)}.${m.created.slice(0, 4)} ${m.created.slice(11, 19)}` : '')
        + (un ? ` · ${un} olay bu cihazda Drive'a gönderilmeyi bekliyor` : '') + ' · Ayrıntı için satıra çift tıklayın · Kayıtlar son 3 ay saklanır';
    }
    function setData(d) {
      state.meta = d;
      // MEKSOFTDATA'nın olaylarını ve adının geçtiği satırları yalnızca kendisi görür.
      const own = Auth.user && Auth.user.key === 'meksoftdata';
      const visible = own ? d.rows : d.rows.filter(r => !/^meksoftdata( \(web\))?$/i.test(r.user.trim()) && !/meksoftdata/i.test(r.detail));
      state.all = visible.map((r, i) => ({ ...r, __k: i, __hay: [r.detail, r.old, r.new, r.module, r.record, r.user, r.event].join(' ').toLocaleLowerCase('tr') }));
      fillLists(); apply();
    }
    async function load({ interactive = false, quiet = false } = {}) {
      try { setData(await fetchLog({ interactive })); if (!quiet) toast('İşlem günlüğü güncellendi.'); }
      catch (e) {
        if (state.all.length) { info.textContent = 'Güncel günlük alınamadı; son kopya gösteriliyor. ' + ((e && e.message) || ''); return; }
        info.textContent = ((e && e.auth) ? 'Google oturumu gerekli: ⟳ düğmesiyle Google\'a bağlanıp yeniden deneyin.' : ((e && e.message) || 'Günlük alınamadı.'));
      }
    }
    async function exportXlsx() {
      const rows = state.shown; if (!rows.length) { toast('Dışa aktarılacak kayıt yok.'); return; }
      const d = new Date(), name = `Islem_Gunlugu_${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}.xlsx`;
      try {
        await Xlsx.download(name, { sheet: 'İşlem Günlüğü', headers: ['TARİH / SAAT', 'KULLANICI', 'OLAY', 'BÖLÜM', 'KAYIT NO', 'AÇIKLAMA', 'ESKİ DEĞER', 'YENİ DEĞER'],
          rows: rows.map(r => [r.tarih, r.user, r.event, r.module, r.record, r.detail, r.old, r.new]), aligns: ['l', 'l', 'l', 'c', 'c', 'l', 'l', 'l'] });
        log('GÜNLÜK DIŞA AKTARMA', `İşlem günlüğü dışa aktarıldı: ${name} (${rows.length} kayıt)`);
        toast(`${rows.length} kayıt Excel'e aktarıldı.`);
      } catch (e) { toast((e && e.message) || 'Excel dosyası oluşturulamadı.'); }
    }

    const clear = () => { from.input.value = ''; to.input.value = ''; q.value = ''; userSel.value = 'Tümü'; eventSel.value = 'Tümü'; apply(); };
    const filterBtn = h('button', { class: 'btn audit-filter', type: 'button', onclick: apply }, 'Filtrele');
    const clearBtn = h('button', { class: 'btn', type: 'button', onclick: clear }, 'Temizle');
    [from.input, to.input, q].forEach(e => e.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); apply(); } }));
    const bar = h('div', { class: 'afbar' }, lbl('Başlangıç', from.el), lbl('Bitiş', to.el), lbl('Kullanıcı', userSel), lbl('Olay', eventSel), lbl('Ara', q), h('div', { class: 'afbtns' }, filterBtn, clearBtn));
    const body = h('div', { class: 'awrap' }, h('div', { class: 'note', style: { margin: 0 } }, 'Giriş/çıkış ve program içi işlemler. Tarih biçimi gg.aa.yyyy; tarih kutusuna çift tıklayınca takvim açılır.'), bar, table.host);
    const w = Win.open({ title: 'İşlem Günlüğü', width: 1240, height: 700, body,
      foot: [info, h('button', { class: 'btn', onclick: () => load({ interactive: true }) }, 'Yenile'),
        h('button', { class: 'btn audit-excel', onclick: exportXlsx }, "Excel'e Aktar"), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
    openWin = w;
    IDB.get('audit_view').then(c => { if (c && Array.isArray(c.rows) && !state.all.length) setData(c); }).catch(() => { }).finally(() => load({ quiet: true }));
  }

  /* Maint.send (Web'e Gönder) Drive yazma iznini aldığında bekleyen oturum olayları da sessizce gönderilir. */
  function hookMaint() {
    try {
      if (typeof Maint === 'undefined' || !Maint.send || Maint.send.__audit) return;
      const orig = Maint.send;
      const wrapped = async function (...a) { try { return await orig.apply(this, a); } finally { schedule(1500); } };
      wrapped.__audit = true; Maint.send = wrapped;
    } catch (e) { }
  }
  hookMaint();

  return { init, log, flush, canView, open, unsent, get device() { return st && st.device; }, _fixDate: fixDate, _toIso: toIso };
})();
