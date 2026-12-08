'use strict';
/* ============================================================================
   MEKSoft Web v0.8.43 — Hizmet / Bakım eylemleri (yalnızca MEKSOFTDATA)
   Logo, Excel içe/dışa aktarma, yedek, geri yükleme, Web'e Gönder, Drive klasörü, parola,
   kullanıcı yönetimi, veri silme ve tema.
   ============================================================================ */
const Maint = (() => {
  const R = () => LocalApi.raw;
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  const saveBlob = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const pickFile = accept => new Promise(res => { const inp = h('input', { type: 'file', accept, style: { display: 'none' } }); inp.onchange = () => { res(inp.files[0] || null); inp.remove(); }; document.body.append(inp); inp.click(); });
  const info = (title, ...kids) => { let w; w = Win.open({ title, width: 600, height: 340, body: h('div', { style: { lineHeight: 1.6, whiteSpace: 'pre-wrap', display: 'flex', flexDirection: 'column', gap: '8px' } }, ...kids), foot: [h('span', { class: 'mid' }), h('button', { class: 'btn primary', onclick: () => w.close() }, 'Tamam')] }); return w; };

  /* ---------------- logo ve logo yanı yazısı ---------------- */
  function logoDialog() {
    const cur = Writer.getSetting('web.logo'), prev = h('div', { class: 'logoprev' }, cur ? h('img', { src: cur }) : h('span', { class: 'muted' }, 'Logo seçilmemiş'));
    let w; w = Win.open({ title: 'Logo Seç', width: 520, height: 330,
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, h('div', { class: 'note', style: { margin: 0 } }, 'PNG / JPG / SVG seçin. Logo küçültülür ve sol menünün üstünde, tüm cihazlarda görünür.'), prev),
      foot: [h('button', { class: 'btn primary', onclick: Edit.guard(async () => {
        const f = await pickFile('image/*'); if (!f) return;
        const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('Dosya okunamadı.')); fr.readAsDataURL(f); });
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Görsel açılamadı.')); i.src = url; });
        const k = Math.min(1, 240 / (img.naturalWidth || 240), 90 / (img.naturalHeight || 90)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round((img.naturalWidth || 240) * k)); cv.height = Math.max(1, Math.round((img.naturalHeight || 90) * k)); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        Writer.setting('web.logo', cv.toDataURL('image/png')); toast('Logo kaydedildi.'); w.close();
      }) }, 'Dosya Seç…'), h('button', { class: 'btn danger', onclick: () => { Writer.setting('web.logo', ''); toast('Logo kaldırıldı.'); w.close(); } }, 'Logoyu Kaldır'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }
  const logoTextDialog = () => Edit.openForm({ title: 'Logo Yanı Yazısı', width: 520, fields: [{ key: 't', label: 'Logonun yanında görünecek yazı', wide: true }], values: { t: Writer.getSetting('web.logo_text') || '' },
    note: 'Boş bırakırsanız yazı kaldırılır.', onSave: (v, w) => { Writer.setting('web.logo_text', v.t.slice(0, 60)); w.close(); toast('Logo yazısı kaydedildi.'); } });

  /* ---------------- Excel dışa / içe aktarma ---------------- */
  const XL = [['kind', 'KAYIT TÜRÜ'], ['date', 'TARİH'], ['source', 'KAYNAK'], ['type', 'TİP (banka, çek, senet, nakit)'], ['collection_status', 'ÇEK-SENET TAHSİL DURUMU'], ['infak_type', 'İNFAK TÜRÜ'],
    ['expense_type1', 'HARCAMA TİPİ 1'], ['expense_type2', 'HARCAMA TİPİ 2'], ['plate', 'PLAKA'], ['unit', 'BİRİM'], ['place', 'İLÇE / ŞAHIS / GÖREV'], ['budget_class', 'BÜTÇE KALEM SINIFI'],
    ['person_name', 'AD, SOYAD'], ['description', 'AÇIKLAMA'], ['amount_tl', 'TUTAR(TL)'], ['amount_usd', 'TUTAR(USD)'], ['amount_eur', 'TUTAR(EURO)']];
  async function excelExport() {
    const [inc, exp] = await Promise.all([App.data('income'), App.data('expense')]), rows = [];
    for (const [kind, label, d] of [['income', 'Gelir', inc], ['expense', 'Gider', exp]]) for (const r of d.rows) {
      rows.push(XL.map(([k]) => {
        if (k === 'kind') return label; if (k === 'date') return r.date_iso ? { d: r.date_iso } : '';
        if (/^amount_/.test(k)) return String(r[k] ?? '').trim() === '' ? '' : { v: r[{ amount_tl: 'tl', amount_usd: 'usd', amount_eur: 'eur' }[k]], f: 'dec2' };
        if (k === 'place') return (kind === 'income' ? r.district_person_task : r.district_person) || '';
        return r[k] ?? '';
      }));
    }
    await Xlsx.download('Gelir_Gider_Verileri.xlsx', { sheet: 'Gelir-Gider', headers: XL.map(x => x[1]), rows, aligns: XL.map(([k]) => (/^amount_/.test(k) ? 'r' : 'l')) });
    toast(`${rows.length} kayıt Excel'e aktarıldı.`);
  }
  const headKey = t => {
    const s = fk(String(t)).replace(/\s+/g, ' ').trim();
    if (/kayit turu|^tur$|gelir.?gider|^islem/.test(s)) return 'kind'; if (/^tarih/.test(s)) return 'date';
    if (/harcama tipi 1/.test(s)) return 'expense_type1'; if (/harcama tipi 2/.test(s)) return 'expense_type2'; if (/tahsil durumu/.test(s)) return 'collection_status';
    if (/butce/.test(s)) return 'budget_class'; if (/kaynak/.test(s)) return 'source'; if (/^tip\b/.test(s)) return 'type'; if (/infak/.test(s)) return 'infak_type';
    if (/plaka/.test(s)) return 'plate'; if (/ilce/.test(s)) return 'place'; if (/yapan birim|^birim/.test(s)) return 'unit'; if (/ad,? ?soyad|^kisi/.test(s)) return 'person_name';
    if (/aciklama/.test(s)) return 'description'; if (/tutar.*tl|^tl$/.test(s)) return 'amount_tl'; if (/tutar.*usd|^usd$/.test(s)) return 'amount_usd'; if (/tutar.*(euro|eur)|^euro$/.test(s)) return 'amount_eur';
    return '';
  };
  const cellText = c => (c && typeof c === 'object' && c.date ? c.date : String(c ?? '').trim());
  const cellDate = c => (c && typeof c === 'object' && c.date ? c.date : Edit.toIso(c));
  const cellNum = c => (typeof c === 'number' ? c : (String(c ?? '').trim() === '' ? null : num(c)));
  async function excelImport() {
    const f = await pickFile('.xlsx'); if (!f) return;
    let wb; try { wb = await XlsxRead.read(await f.arrayBuffer()); } catch (e) { return toast(e.message || 'Excel dosyası okunamadı.'); }
    const sheet = wb.sheets[0], rows = sheet.rows.filter(r => r && r.some(c => cellText(c) !== ''));
    if (rows.length < 2) return toast('Dosyada başlık satırı ve veri bulunamadı.');
    const map = rows[0].map(headKey);
    if (!map.includes('date') || !map.some(k => /^amount_/.test(k))) return info('İçe Aktarma', 'Başlık satırı tanınmadı. "TARİH" ve "TUTAR(TL / USD / EURO)" sütunları gerekli.\nÖnce "Excel Gelir-Gider Verilerini Dışa Aktar" ile örnek bir dosya alıp aynı düzeni kullanabilirsiniz.');
    const hasKind = map.includes('kind'), guessKind = /gider/i.test(sheet.name) ? 'expense' : 'income';
    const kindSel = sel([['income', 'Gelir'], ['expense', 'Gider']], guessKind), skipDup = h('input', { type: 'checkbox', checked: true });
    const parse = defKind => {
      const out = [], errs = [];
      rows.slice(1).forEach((r, i) => {
        const o = {}; map.forEach((k, ci) => { if (k && o[k] === undefined) o[k] = r[ci]; });
        let kind = defKind; if (hasKind) { const t = fk(cellText(o.kind)); kind = /gelir/.test(t) ? 'income' : /gider/.test(t) ? 'expense' : ''; }
        const date = cellDate(o.date), tl = cellNum(o.amount_tl), usd = cellNum(o.amount_usd), eur = cellNum(o.amount_eur);
        if (!kind) return errs.push(`Satır ${i + 2}: Kayıt türü Gelir / Gider değil.`);
        if (!date) return errs.push(`Satır ${i + 2}: Tarih anlaşılamadı.`);
        if (!(tl || usd || eur)) return errs.push(`Satır ${i + 2}: Tutar yok.`);
        out.push({ kind, date, tl, usd, eur, o });
      });
      return { out, errs };
    };
    const summary = h('div', { style: { lineHeight: 1.7 } });
    const redraw = () => { const { out, errs } = parse(kindSel.value); summary.replaceChildren(h('div', {}, `Dosya: ${f.name} · Sayfa: ${sheet.name}`), h('div', {}, `Aktarılacak: ${out.filter(x => x.kind === 'income').length} gelir, ${out.filter(x => x.kind === 'expense').length} gider kaydı`), h('div', { style: { color: errs.length ? '#be123c' : '' } }, `Atlanacak (hatalı) satır: ${errs.length}`), ...errs.slice(0, 8).map(e => h('small', { style: { display: 'block', color: '#be123c' } }, e))); };
    kindSel.onchange = redraw; redraw();
    let w; w = Win.open({ title: 'Excel Gelir-Gider İçe Aktarma', width: 640, height: 470,
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, hasKind ? h('div', { class: 'note', style: { margin: 0 } }, 'Her satırın türü "KAYIT TÜRÜ" sütunundan okunur.') : field('Bu dosyadaki kayıtlar', kindSel),
        summary, h('label', { class: 'chk' }, skipDup, 'Veritabanında zaten bulunan aynı kayıtları atla (tarih + tutar + kişi + açıklama)'), h('div', { class: 'note', style: { margin: 0 } }, 'Kayıtlar önce bu cihazdaki veriye işlenir, sonra "Web\'e Gönder" ile masaüstüne iletilir.')),
      foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Vazgeç'), h('button', { class: 'btn save', onclick: Edit.guard(() => {
        const { out } = parse(kindSel.value); if (!out.length) return toast('Aktarılacak geçerli satır yok.');
        const sig = (kind, date, tl, usd, eur, who, desc) => [kind, date, tl || 0, usd || 0, eur || 0, fk(who), fk(desc)].join('|'), seen = new Set();
        if (skipDup.checked) for (const kind of ['income', 'expense']) for (const r of R().all(`SELECT date, person_name, description, amount_tl, amount_usd, amount_eur FROM "${kind}"`)) seen.add(sig(kind, Edit.toIso(r.date), num(r.amount_tl), num(r.amount_usd), num(r.amount_eur), r.person_name, r.description));
        let added = 0, skipped = 0;
        Writer.batch(() => {
          for (const x of out) {
            const kind = x.kind, cols = R().columns(kind), o = x.o, s = sig(kind, x.date, x.tl, x.usd, x.eur, o.person_name, o.description);
            if (skipDup.checked && seen.has(s)) { skipped++; continue; } seen.add(s);
            const v = { date: Edit.toDbDate(kind, 'date', x.date) };
            for (const k of ['source', 'type', 'collection_status', 'infak_type', 'expense_type1', 'expense_type2', 'plate', 'unit', 'budget_class', 'person_name', 'description']) if (cols.includes(k) && o[k] !== undefined) v[k] = cellText(o[k]);
            const place = cellText(o.place); if (place) { if (kind === 'income' && cols.includes('district_person_task')) v.district_person_task = place; if (kind === 'expense' && cols.includes('district_person')) v.district_person = place; }
            for (const [k, n] of [['amount_tl', x.tl], ['amount_usd', x.usd], ['amount_eur', x.eur]]) if (cols.includes(k)) v[k] = n ? Edit.toDbAmount(kind, k, n) : '';
            Writer.insert(kind, v); added++;
          }
        });
        w.close(); Edit.refresh(`${added} kayıt eklendi${skipped ? `, ${skipped} tekrar atlandı` : ''}.`);
      }) }, 'İçe Aktar')] });
  }

  /* ---------------- yedek / geri yükleme ---------------- */
  function backup() {
    const bytes = LocalApi.exportBytes(), name = `kiramen_katibin_web_yedek_${stamp()}.db`;
    saveBlob(new Blob([bytes], { type: 'application/octet-stream' }), name);
    toast(`Yedek indirildi: ${name}${Writer.pending() ? ' (gönderilmemiş web değişiklikleri dahil)' : ''}`, 4200);
  }
  async function restore() {
    const f = await pickFile('.db,.sqlite,.sqlite3,application/octet-stream'); if (!f) return;
    const ok = await Edit.confirmBox({ title: 'Yedekten Geri Yükle', danger: true, okLabel: 'Geri Yükle', height: 300,
      text: `"${f.name}" dosyası bu cihazdaki veritabanının yerine açılacak.\n\n• ${Writer.pending()} bekleyen web değişikliği atılır.\n• Masaüstündeki veriye dokunulmaz; masaüstüne geri yükleme için aynı dosyayı masaüstü programda "Yedekten Geri Yükle" ile kullanın.\n• Sonraki otomatik Drive güncellemesi bu dosyanın yerine Drive'daki veriyi getirebilir.\n\nDevam edilsin mi?` });
    if (!ok) return;
    try { Writer.discardPending(); await Source.loadFile(f); await afterDataChange(); toast('Yedek bu cihaza yüklendi.', 3600); }
    catch (e) { toast(e.message || 'Yedek yüklenemedi.'); }
  }

  /* ---------------- Web'e Gönder + Drive klasörü ---------------- */
  const opCounts = () => { const c = {}; for (const o of Writer.state.ops) { const k = /^user_/.test(o.kind) ? 'kullanıcı' : o.kind === 'setting' ? 'ayar' : (o.table || o.kind); c[k] = (c[k] || 0) + 1; } return Object.entries(c).map(([k, n]) => `${k}: ${n}`).join(' · '); };
  async function send() {
    if (!Writer.pending()) return toast('Gönderilecek bekleyen değişiklik yok.');
    toast('Değişiklikler Drive\'a yazılıyor…', 2000);
    const r = await Writer.send({ interactive: true });
    if (r.status === 'uploaded') return info('Masaüstüne Gönderildi', `${r.count} değişiklik Google Drive klasörüne yazıldı.\n\nDosya: ${r.name}\n\nMasaüstü programda web değişikliklerini alın (MASAUSTU_ENTEGRASYON.md). İşlenen kayıtlar, masaüstü "Web'e Gönder" yaptığında bu cihazdan otomatik düşer.`);
    let w; w = Win.open({ title: 'Drive\'a yazılamadı', width: 620, height: 340,
      body: h('div', { style: { lineHeight: 1.6, whiteSpace: 'pre-wrap' } }, `${r.error}\n\nDeğişiklikleriniz kaybolmadı; bu cihazda saklı. Dosyayı indirip masaüstü programın Drive klasörüne elle koyabilirsiniz.`),
      foot: [h('button', { class: 'btn primary', onclick: () => { const n = Writer.downloadFile(); toast(`${n} indirildi.`); w.close(); } }, 'Değişiklik Dosyasını İndir'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }
  function folderDialog() {
    const s = Writer.state, shown = h('div', { class: 'note', style: { margin: 0 } }, s.folderId ? `Seçili klasör: ${s.folderName || s.folderId}` : 'Seçili klasör yok: veritabanı dosyasının bulunduğu Drive klasörü kullanılır.');
    let w; w = Edit.openForm({ title: 'Drive Klasörünü Seç / Değiştir', width: 640, height: 330, saveLabel: 'Klasörü Kaydet',
      note: 'Değişiklik dosyası, masaüstü programın "Web\'e Gönder" ile veritabanını yazdığı Drive klasörüne konmalıdır. Klasörü Drive\'da açıp adres çubuğundaki bağlantıyı yapıştırın.',
      fields: [{ key: 'link', label: 'Klasör bağlantısı veya kimliği (boş = varsayılan klasör)', wide: true }], values: { link: '' },
      onSave: async (v, f) => {
        if (!v.link) { Writer.setFolder('', ''); f.close(); return toast('Varsayılan klasör (veritabanının klasörü) kullanılacak.'); }
        const r = await Source.folderInfo(v.link, true); Writer.setFolder(r.id, r.name); f.close(); toast(`Klasör: ${r.name}`);
      } });
    w.body.prepend(shown);
  }
  /** Bekleyen değişiklikler paneli (Hizmet / Bakım üstü). */
  function pendingPanel() {
    const s = Writer.state, box = h('div', { class: 'note pendbox' });
    const n = Writer.pending(), un = Writer.unsent();
    box.append(h('b', {}, n ? `${n} değişiklik masaüstüne işlenmeyi bekliyor` : 'Bekleyen web değişikliği yok'), n ? ` (${un} tanesi Drive\'a henüz gönderilmedi)` : '',
      h('div', {}, `Cihaz: ${Writer.device}${s.lastSent ? ' · Son gönderim: ' + fmtStamp(s.lastSent) : ''}${n ? ' · ' + opCounts() : ''}`));
    const rp = Writer.report; if (rp.failedLocal) box.append(h('div', { style: { color: '#be123c' } }, `${rp.failedLocal} bekleyen işlem yeni veriye uygulanamadı (kayıt masaüstünde silinmiş / değişmiş olabilir).`));
    if (s.failed.length) box.append(h('div', { style: { color: '#be123c' } }, `Masaüstünün uygulayamadığı ${s.failed.length} işlem: `, ...s.failed.slice(0, 5).map(f => h('div', { style: { fontSize: '11px' } }, `• ${f.table || f.kind} (${f.status}) ${f.message}`)),
      h('button', { class: 'btn ghost', style: { marginTop: '4px' }, onclick: () => { Writer.clearFailed(); go('maintenance', false); } }, 'Raporu temizle')));
    return box;
  }

  /* ---------------- parola ve kullanıcı yönetimi ---------------- */
  const PROTECTED = new Set(['admin', 'meksoftdata']);
  function changePassword() {
    Edit.openForm({ title: 'Parolamı Değiştir', width: 520, height: 360, saveLabel: 'Parolayı Değiştir',
      fields: [{ key: 'old', label: 'Mevcut parola', req: true, wide: true }, { key: 'n1', label: `Yeni parola (en az ${Auth.MIN_PASSWORD} karakter)`, req: true, wide: true }, { key: 'n2', label: 'Yeni parola (tekrar)', req: true, wide: true }], values: {},
      onSave: async (v, w) => {
        if (v.n1.length < Auth.MIN_PASSWORD) throw new Error(`Yeni parola en az ${Auth.MIN_PASSWORD} karakter olmalı.`);
        if (v.n1 !== v.n2) throw new Error('Yeni parolalar aynı değil.');
        if (!(await Auth.verifyCurrent(v.old))) throw new Error('Mevcut parola hatalı.');
        Writer.userOp('user_set_password', { name: Auth.user.name, ...(await Auth.makeCredential(v.n1)) }); w.close(); toast('Parola değiştirildi; masaüstüne "Web\'e Gönder" ile iletilir.', 4200);
      } });
    document.querySelectorAll('.eform input:not([type=checkbox])').forEach(i => { i.type = 'password'; i.autocomplete = 'new-password'; });
  }
  const pwFields = () => [{ key: 'p1', label: `Parola (en az ${Auth.MIN_PASSWORD} karakter)`, req: true, wide: true }, { key: 'p2', label: 'Parola (tekrar)', req: true, wide: true }];
  const hidePw = () => document.querySelectorAll('.eform input[data-pw]').forEach(i => { i.type = 'password'; });
  const markPw = () => document.querySelectorAll('.eform input:not([type=checkbox])').forEach(i => { if (/parola|p1|p2/i.test(i.closest('label').textContent)) { i.type = 'password'; i.autocomplete = 'new-password'; } });
  const recoveryCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(16)); const c = [...b].map(x => A[x % A.length]).join(''); return c.match(/.{4}/g).join('-'); };

  function userManagement() {
    if (!Auth.isAdmin()) return toast('Bu işlem için yönetici yetkisi gerekir.');
    const created = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : '-'; };
    const rowsNow = () => Auth.users().map(u => ({ key: u.key, name: u.name, role: u.role === 'admin' ? 'Yönetici' : 'Kullanıcı', created: created(u.created) }));
    const t = new DataTable({ rows: rowsNow(), rowId: r => r.key, multi: false, defaultSort: { key: 'name', dir: 1 }, showTotal: () => false,
      columns: [{ key: 'name', label: 'KULLANICI ADI', width: 240 }, { key: 'role', label: 'YETKİ', width: 120, align: 'c' }, { key: 'created', label: 'OLUŞTURMA TARİHİ', width: 160, align: 'c' }] });
    const again = () => t.setRows(rowsNow()), cur = () => { const s = t.getSelected()[0]; if (!s) toast('Önce listeden bir kullanıcı seçin.'); return s; };
    const btn = (label, color, fn) => h('button', { class: 'btn ucolor', style: { background: color }, onclick: Edit.guard(fn) }, label);
    const add = () => { Edit.openForm({ title: 'Kullanıcı Ekle', width: 540, height: 440, saveLabel: 'Kullanıcıyı Ekle',
      fields: [{ key: 'name', label: 'Kullanıcı adı', req: true, wide: true }, { key: 'role', label: 'Yetki', type: 'select', options: [['user', 'Kullanıcı'], ['admin', 'Yönetici']] }, ...pwFields()], values: { role: 'user' },
      onSave: async (v, w) => {
        if (!/^[^\s].{1,38}$/.test(v.name)) throw new Error('Kullanıcı adı 2-40 karakter olmalı.');
        if (Auth.users().some(u => u.key === Auth.keyOf(v.name))) throw new Error('Bu kullanıcı adı zaten var.');
        if (v.p1.length < Auth.MIN_PASSWORD) throw new Error(`Parola en az ${Auth.MIN_PASSWORD} karakter olmalı.`); if (v.p1 !== v.p2) throw new Error('Parolalar aynı değil.');
        Writer.userOp('user_add', { name: v.name, role: v.role, created: new Date().toISOString().slice(0, 10), ...(await Auth.makeCredential(v.p1)) }); w.close(); again(); toast('Kullanıcı eklendi.');
      } }); markPw(); };
    const reset = () => { const s = cur(); if (!s) return; Edit.openForm({ title: `Parolayı Sıfırla - ${s.name}`, width: 520, height: 330, saveLabel: 'Parolayı Sıfırla', fields: pwFields(), values: {},
      onSave: async (v, w) => { if (v.p1.length < Auth.MIN_PASSWORD) throw new Error(`Parola en az ${Auth.MIN_PASSWORD} karakter olmalı.`); if (v.p1 !== v.p2) throw new Error('Parolalar aynı değil.');
        Writer.userOp('user_set_password', { name: s.name, ...(await Auth.makeCredential(v.p1)) }); w.close(); toast('Parola sıfırlandı.'); } }); markPw(); };
    const del = async () => { const s = cur(); if (!s) return;
      if (PROTECTED.has(s.key) || s.key === Auth.user.key) return toast('Ana yönetici, MEKSOFTDATA ve oturumdaki kullanıcı silinemez.', 3800);
      if (await Edit.confirmBox({ title: 'Kullanıcı Sil', text: `"${s.name}" kullanıcısı silinecek. Emin misiniz?`, okLabel: 'Sil', danger: true })) { Writer.userOp('user_delete', { name: s.name }); again(); toast('Kullanıcı silindi.'); } };
    const recov = async () => { const s = cur(); if (!s) return; const code = recoveryCode();
      if (!(await Edit.confirmBox({ title: 'Yeni Kurtarma Kodu', text: `"${s.name}" için yeni kurtarma kodu üretilecek; eskisi geçersiz olur. Kod yalnızca bir kez gösterilir.`, okLabel: 'Üret' }))) return;
      Writer.userOp('user_set_recovery', { name: s.name, normalized: 'upper-nodash', ...(await Auth.makeCredential(code.replace(/-/g, ''))) });
      info('Yeni Kurtarma Kodu', `${s.name} için kurtarma kodu:`, h('div', { class: 'reccode' }, code), h('div', { class: 'note' }, 'Bu kodu güvenli bir yere not edin; tekrar gösterilmez.'), h('button', { class: 'btn', onclick: () => navigator.clipboard && navigator.clipboard.writeText(code).then(() => toast('Kopyalandı.')) }, 'Kopyala')); };
    const infoRow = Auth.fileInfo();
    const body = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } },
      h('div', { class: 'note', style: { margin: 0 } }, `Kullanıcı dosyası: ${infoRow ? infoRow.file : '-'}${infoRow ? ' · Son okuma: ' + fmtStamp(infoRow.loaded) : ''}`), t.host,
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' } }, btn('Kullanıcı Ekle', '#15803d', add), btn('Parolayı Sıfırla', '#ea580c', reset), btn('Sil', '#dc2626', del)),
      h('div', { style: { display: 'grid' } }, btn('Yeni Kurtarma Kodu', '#2c8d50', recov)));
    let w; w = Win.open({ title: 'Kullanıcı Yönetimi', width: 680, height: 500, body, foot: [h('span', { class: 'mid muted' }, 'Değişiklikler masaüstüne "Web\'e Gönder" ile iletilir.'), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }

  /* ---------------- veri silme ---------------- */
  function wipe() {
    const T = [
      ['income', 'Gelir kayıtları', ['income'], [{ table: 'party_movements', match: { transaction_table: 'income' } }]],
      ['expense', 'Gider kayıtları', ['expense'], [{ table: 'party_movements', match: { transaction_table: 'expense' } }]],
      ['parties', 'Cari kartlar ve hareket bağlantıları', ['parties'], [{ table: 'party_movements', match: {} }]],
      ['accounts', 'Banka / Hesap kartları', ['accounts'], []],
      ['reminders', 'Hatırlatmalar', ['reminders'], []],
      ['staff', 'Personel kartları ve giriş / çıkış kayıtları', ['employees'], [{ table: 'attendance', match: {} }]],
      ['budget', 'Bütçe planları, bütçe sınıfları ve kurlar', ['budgets'], [{ table: 'budget_classes', match: {} }, { table: 'budget_exchange_rates', match: {} }]]].filter(x => R().hasTable(x[2][0]));
    const cbs = T.map(([k, label, tabs]) => { const n = tabs.reduce((s, t) => s + Number(R().scalar(`SELECT COUNT(*) FROM "${t}"`)), 0); const c = h('input', { type: 'checkbox' }); return [k, c, h('label', { class: 'chk' }, c, `${label} (${n})`)]; });
    const word = h('input', { type: 'text', placeholder: 'SİL yazın', style: { width: '120px' } });
    let w; w = Win.open({ title: 'Verileri Sil', width: 620, height: 520,
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, h('div', { style: { color: '#be123c', fontWeight: 700 } }, 'DİKKAT: Seçilen veriler bu cihazdan silinir ve masaüstü programa da silme işlemi olarak iletilir. Geri alınamaz.'),
        h('div', { class: 'note', style: { margin: 0 } }, 'Önce "Veri Tabanı Yedekle" ile yedek almanız önerilir.'), ...cbs.map(x => x[2]), h('div', { class: 'lrow' }, 'Onay için SİL yazın: ', word)),
      foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Vazgeç'), h('button', { class: 'btn danger', onclick: Edit.guard(async () => {
        const chosen = cbs.filter(x => x[1].checked).map(x => x[0]); if (!chosen.length) return toast('Silinecek veri türünü işaretleyin.');
        if (fk(word.value.trim()) !== 'sil') return toast('Onay için kutuya SİL yazın.');
        Writer.batch(() => { for (const [k, , tabs, casc] of T) if (chosen.includes(k)) { tabs.forEach(t => Writer.clear(t, casc)); } });
        w.close(); Edit.refresh('Seçilen veriler silindi.');
      }) }, 'Seçilenleri Sil')] });
  }

  /* ---------------- tema ---------------- */
  function themePanel() {
    let cur = {}; try { cur = JSON.parse(Writer.getSetting('web.theme') || '{}') || {}; } catch (e) { }
    const base = Writer.THEMES.varsayilan, d = { sb: cur.sb || base.sb, accent: cur.accent || base.accent, bg: cur.bg || base.bg };
    const preset = sel([['', 'Hazır tema seçin…'], ...Object.entries(Writer.THEMES).map(([k, v]) => [k, v.name])], '');
    const mkc = (label, key) => { const i = h('input', { type: 'color', value: d[key] }); i.oninput = () => { d[key] = i.value; Writer.applyTheme(d); }; return [field(label, i), i]; };
    const [f1, i1] = mkc('Menü rengi', 'sb'), [f2, i2] = mkc('Vurgu rengi', 'accent'), [f3, i3] = mkc('Arka plan', 'bg');
    preset.onchange = () => { const p = Writer.THEMES[preset.value]; if (!p) return; Object.assign(d, { sb: p.sb, accent: p.accent, bg: p.bg }); i1.value = d.sb; i2.value = d.accent; i3.value = d.bg; Writer.applyTheme(d); };
    return [h('div', { class: 'themebox' }, preset, f1, f2, f3),
      h('button', { class: 'btn primary', onclick: () => { Writer.setting('web.theme', JSON.stringify(d)); toast('Tema kaydedildi (tüm cihazlarda uygulanır).'); } }, 'Uygula ve Kaydet'),
      h('button', { class: 'btn primary', onclick: () => { Writer.setting('web.theme', ''); go('maintenance', false); toast('Varsayılan temaya dönüldü.'); } }, 'Varsayılan Temaya Dön')];
  }

  return { logoDialog, logoTextDialog, excelExport, excelImport, backup, restore, send, folderDialog, pendingPanel, changePassword, userManagement, wipe, themePanel };
})();
