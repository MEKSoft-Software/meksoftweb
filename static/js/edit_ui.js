'use strict';
/* ============================================================================
   MEKSoft Web v0.8.43 — Kayıt formları (yalnızca MEKSOFTDATA)
   Gelir / Gider, Cari, Hesap, Hatırlatma, Personel, Puantaj, Bütçe, Kur ve Çek/Senet durumu için
   ekle / düzenle / sil. Tüm yazmalar Writer üzerinden geçer (yerel veritabanı + masaüstü günlüğü).
   Normal kullanıcılarda (yönetici dahil) bu kodların hiçbiri etkin değildir: menüler eskisi gibi pasif kalır.
   ============================================================================ */
const Edit = (() => {
  const on = () => Writer.on();
  const R = () => LocalApi.raw;
  const rid = () => Math.random().toString(36).slice(2, 8);
  const tableOk = t => R().hasTable(t);
  const colsOf = t => R().columns(t);

  /* ---------------- ortak yardımcılar ---------------- */
  const distinct = (table, col, limit = 400) => {
    try {
      if (!tableOk(table) || !colsOf(table).includes(col)) return [];
      return R().all(`SELECT DISTINCT TRIM("${col}") v FROM "${table}" WHERE TRIM(COALESCE("${col}",''))<>'' ORDER BY v COLLATE NOCASE LIMIT ${limit}`).map(r => String(r.v));
    } catch (e) { return []; }
  };
  const union = (...lists) => [...new Set(lists.flat())];
  const toIso = v => {
    v = String(v ?? '').trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  };
  /** Tablodaki mevcut kayıtlara bakarak tarih / tutar saklama biçimini öğrenir (masaüstüyle aynı biçimde yazmak için). */
  function dateStyle(table, col) {
    try {
      let iso = 0, dot = 0;
      for (const r of R().all(`SELECT "${col}" v FROM "${table}" WHERE TRIM(COALESCE("${col}",''))<>'' ORDER BY rowid DESC LIMIT 60`)) {
        const v = String(r.v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(v)) iso++; else if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(v)) dot++;
      }
      return dot > iso ? 'dot' : 'iso';
    } catch (e) { return 'iso'; }
  }
  const toDbDate = (table, col, iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return '';
    return dateStyle(table, col) === 'dot' ? `${m[3]}.${m[2]}.${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
  };
  function amountStyle(table, col) {
    const info = R().tableInfo(table).find(c => c.name === col);
    if (info && Writer.db.kindOf(info.type) !== 'text') return 'num';
    try {
      let tr = 0, plain = 0;
      for (const r of R().all(`SELECT "${col}" v FROM "${table}" WHERE TRIM(COALESCE("${col}",''))<>'' ORDER BY rowid DESC LIMIT 80`)) { const v = String(r.v); if (v.includes(',')) tr++; else if (/\d/.test(v)) plain++; }
      return tr > plain ? 'tr' : 'plain';
    } catch (e) { return 'plain'; }
  }
  function toDbAmount(table, col, n) {
    if (n == null || n === '') return '';
    const style = amountStyle(table, col); if (style === 'num') return n;
    const fixed = (Math.round(n * 100) / 100).toFixed(2); if (style === 'plain') return fixed;
    const [i, d] = fixed.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d;
  }
  const inNum = n => (n == null || n === '' ? '' : (Number.isInteger(+n) ? String(+n) : String(Number((+n).toFixed(2))).replace('.', ',')));
  const parseNumField = (txt, label, errs) => { const s = String(txt).trim(); if (!s) return null; const n = num(s); if (!/\d/.test(s) || isNaN(n)) { errs.push(`${label}: geçerli bir sayı girin.`); return null; } return n; };

  /* ---------------- form penceresi ---------------- */
  /** fields: [{key,label,type:'text|date|num|int|select|textarea|check|time',req,list,options,wide,hint,readonly,placeholder}] */
  function openForm({ title, fields, values = {}, width = 760, saveLabel = 'Kaydet', onSave, note = '', height }) {
    const ctl = {}, grid = h('div', { class: 'eform' }), dls = [];
    for (const f of fields) {
      const v = values[f.key], type = f.type || 'text'; let el;
      if (type === 'select') {
        el = h('select'); const opts = (f.options || []).map(o => (Array.isArray(o) ? o : [o, o]));
        const cur = v == null ? '' : String(v); if (cur !== '' && !opts.some(o => String(o[0]) === cur)) opts.push([cur, cur]);
        opts.forEach(([val, text]) => el.append(h('option', { value: val }, text)));
        el.value = v == null ? (opts[0] ? String(opts[0][0]) : '') : cur;
      } else if (type === 'textarea') el = h('textarea', { rows: 3 }, v == null ? '' : String(v));
      else if (type === 'check') { el = h('input', { type: 'checkbox' }); el.checked = !!Number(v) || v === true; }
      else {
        el = h('input', { type: type === 'date' ? 'date' : 'text', value: v == null ? '' : String(v), placeholder: f.placeholder || (type === 'time' ? 'SS:DD' : '') });
        if (type === 'num' || type === 'int') el.setAttribute('inputmode', 'decimal');
      }
      if (f.list && f.list.length) { const id = 'dl_' + f.key + '_' + rid(); dls.push(h('datalist', { id }, ...f.list.map(x => h('option', { value: x })))); el.setAttribute('list', id); el.setAttribute('autocomplete', 'off'); }
      if (f.readonly) el.disabled = true;
      ctl[f.key] = el;
      grid.append(h('label', { class: 'ef' + (f.wide || type === 'textarea' ? ' wide' : '') + (type === 'check' ? ' chk' : '') }, type === 'check' ? [el, h('span', {}, f.label)] : [h('span', {}, f.label + (f.req ? ' *' : '')), el], f.hint ? h('small', {}, f.hint) : ''));
    }
    const err = h('div', { class: 'eform-err' });
    const collect = () => {
      const out = {}, errs = [];
      for (const f of fields) {
        const el = ctl[f.key], type = f.type || 'text'; let v;
        if (type === 'check') v = el.checked ? 1 : 0;
        else if (type === 'num') v = parseNumField(el.value, f.label, errs);
        else if (type === 'int') { v = parseNumField(el.value, f.label, errs); if (v != null) v = Math.trunc(v); }
        else if (type === 'time') {
          const s = el.value.trim(); const m = /^(\d{1,2}):(\d{2})$/.exec(s);
          if (!s) v = ''; else if (!m || +m[1] > 23 || +m[2] > 59) { errs.push(`${f.label}: SS:DD biçiminde girin (örn. 09:30).`); v = s; } else v = `${m[1].padStart(2, '0')}:${m[2]}`;
        } else if (type === 'date') v = el.value || '';
        else v = el.value.trim();
        if (f.req && (v === '' || v == null)) errs.push(`${f.label} zorunludur.`);
        out[f.key] = v;
      }
      for (const f of fields) if (f.validate) { const m = f.validate(out); if (m) errs.push(m); }
      return { out, errs };
    };
    let w; const saveBtn = h('button', { class: 'btn save', onclick: async () => {
      const { out, errs } = collect(); if (errs.length) { err.textContent = errs.join('\n'); return; }
      err.textContent = ''; saveBtn.disabled = true;
      try { await onSave(out, w); } catch (e) { err.textContent = (e && e.message) || String(e); saveBtn.disabled = false; }
    } }, saveLabel);
    w = Win.open({ title, width, height: height || Math.min(720, 190 + Math.ceil(fields.filter(f => (f.type || 'text') !== 'textarea').length / 2) * 66 + fields.filter(f => f.type === 'textarea').length * 90),
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, note ? h('div', { class: 'note', style: { margin: 0 } }, note) : '', grid, err, ...dls),
      foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Vazgeç'), saveBtn] });
    setTimeout(() => { const first = grid.querySelector('input:not([disabled]),select,textarea'); first && first.focus(); }, 50);
    return w;
  }
  function confirmBox({ title = 'Onay', text, okLabel = 'Evet', danger = false, extra = null, height = 230 }) {
    return new Promise(resolve => {
      let done = false, w; const fin = v => { if (done) return; done = true; w.close(); resolve(v); };
      w = Win.open({ title, width: 540, height, onClose: () => fin(false),
        body: h('div', { style: { lineHeight: 1.6, whiteSpace: 'pre-wrap', display: 'flex', flexDirection: 'column', gap: '8px' } }, text, extra || ''),
        foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => fin(false) }, 'Vazgeç'), h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => fin(true) }, okLabel)] });
    });
  }
  /** Değişiklikten sonra ekranı tazeler (açık pencereler kapanır). */
  function refresh(msg) { App.cache.clear(); if (msg) toast(msg); Writer.emit(); go(App.current, false); }
  const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast((e && e.message) || String(e)); } };

  /* ---------------- Gelir / Gider ---------------- */
  const rawRow = (table, id) => (tableOk(table) ? R().one(`SELECT * FROM "${table}" WHERE id=?`, [id]) : null);
  const budgetCats = kind => union(distinct(kind, 'budget_class'),
    tableOk('budget_classes') ? R().all('SELECT category FROM budget_classes WHERE budget_type=?', [kind]).map(r => String(r.category || '').trim()).filter(Boolean) : []).sort((a, b) => a.localeCompare(b, 'tr'));
  /** Cari hareket kaydındaki işaret kuralı (gider negatif mi?) mevcut kayıtlardan öğrenilir; örnek yoksa gelir +, gider −. */
  function pmSign(kind) {
    try {
      for (const col of ['amount_tl', 'amount_usd', 'amount_eur']) {
        const r = R().one(`SELECT pm.${col} a, t.${col} b FROM party_movements pm JOIN "${kind}" t ON t.id=pm.transaction_id WHERE pm.transaction_table=? AND pm.${col}<>0 LIMIT 1`, [kind]);
        if (r) { const b = num(r.b); if (b && Number(r.a)) return Math.sign(Number(r.a)) === Math.sign(b) ? 1 : -1; }
      }
    } catch (e) { }
    return kind === 'income' ? 1 : -1;
  }
  function editTx(kind, row, { copy = false } = {}) {
    const table = kind, isInc = kind === 'income', cols = colsOf(table);
    const meta = (isInc ? App.meta.income_fields : App.meta.expense_fields).filter(f => cols.includes(f.key));
    const hasPm = tableOk('party_movements') && tableOk('parties');
    const accounts = tableOk('accounts') && cols.includes('account_id') ? R().all('SELECT id, name, currency FROM accounts ORDER BY name COLLATE NOCASE') : [];
    const parties = hasPm ? R().all('SELECT id, name FROM parties ORDER BY name COLLATE NOCASE') : [];
    const link = row && !copy && hasPm ? R().one('SELECT id, party_id FROM party_movements WHERE transaction_table=? AND transaction_id=? ORDER BY id LIMIT 1', [kind, row.id]) : null;
    const amtOf = key => { if (!row) return ''; const raw = row[key]; return raw == null || String(raw).trim() === '' ? '' : inNum(num(raw)); };
    const fields = [];
    for (const f of meta) {
      if (f.key === 'date') fields.push({ key: 'date', label: f.label, type: 'date', req: true });
      else if (/^amount_/.test(f.key) || f.key === 'description') continue;
      else fields.push({ key: f.key, label: f.label, type: 'text', list: f.key === 'budget_class' ? budgetCats(kind) : distinct(table, f.key) });
    }
    if (accounts.length) fields.push({ key: 'account_id', label: 'Banka / Hesap', type: 'select', options: [['', '(Hesap yok)'], ...accounts.map(a => [a.id, `${a.name} · ${a.currency || 'TL'}`])] });
    if (parties.length) fields.push({ key: '__party', label: 'Cari Hesap', type: 'select', options: [['', '(Cari yok)'], ...parties.map(p => [p.id, p.name])] });
    const desc = meta.find(f => f.key === 'description'); if (desc) fields.push({ key: 'description', label: desc.label, type: 'textarea' });
    for (const f of meta) if (/^amount_/.test(f.key)) fields.push({ key: f.key, label: f.label, type: 'num' });
    fields.push({ key: '__amount_check', label: '', type: 'text', readonly: true, wide: true, hint: '' });
    fields.pop();
    const values = {};
    for (const f of meta) { if (f.key === 'date') values.date = row ? toIso(row.date) : ''; else if (/^amount_/.test(f.key)) values[f.key] = amtOf(f.key); else values[f.key] = row ? (row[f.key] ?? '') : ''; }
    if (!row) values.date = (App.meta && App.meta.today) || '';
    values.account_id = row && row.account_id != null ? row.account_id : ''; values.__party = link ? link.party_id : '';
    const title = `${isInc ? 'Gelir' : 'Gider'} Kaydı - ${row && !copy ? 'Düzenle #' + row.id : (copy ? 'Çoğalt' : 'Yeni Kayıt')}`;
    return openForm({ title, fields, values, width: 820,
      note: 'Değişiklik bu cihazdaki veriye hemen işlenir; masaüstüne "Hizmet / Bakım → Web\'e Gönder" ile iletilir.',
      onSave: (v, w) => {
        if (!['amount_tl', 'amount_usd', 'amount_eur'].some(k => v[k])) throw new Error('En az bir tutar (TL, USD veya EURO) girin.');
        const vals = {};
        for (const f of meta) { if (f.key === 'date') vals.date = toDbDate(table, 'date', v.date); else if (/^amount_/.test(f.key)) vals[f.key] = toDbAmount(table, f.key, v[f.key]); else vals[f.key] = v[f.key]; }
        if (cols.includes('account_id')) vals.account_id = v.account_id ? Number(v.account_id) : null;
        const sign = pmSign(kind), pmVals = tok => ({ party_id: Number(v.__party), transaction_table: kind, transaction_id: tok, amount_tl: sign * (v.amount_tl || 0), amount_usd: sign * (v.amount_usd || 0), amount_eur: sign * (v.amount_eur || 0) });
        Writer.batch(() => {
          let tok, id;
          if (row && !copy) { Writer.update(table, row.id, vals); id = row.id; tok = Writer.tokenFor(table, id); }
          else { const r = Writer.insert(table, vals); id = r.id; tok = { $uid: r.uid }; }
          if (!hasPm) return;
          const links = row && !copy ? R().all('SELECT id FROM party_movements WHERE transaction_table=? AND transaction_id=? ORDER BY id', [kind, id]) : [];
          if (v.__party) {
            if (links.length) { Writer.update('party_movements', links[0].id, pmVals(tok)); links.slice(1).forEach(l => Writer.remove('party_movements', l.id)); }
            else Writer.insert('party_movements', pmVals(tok));
          } else links.forEach(l => Writer.remove('party_movements', l.id));
        });
        w.close(); refresh(row && !copy ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
      } });
  }
  async function deleteTx(kind, row) {
    const desc = `${dd(toIso(row.date))} · ${String(row.description || '').slice(0, 60)}`;
    if (!(await confirmBox({ title: 'Kayıt Sil', text: `${kind === 'income' ? 'Gelir' : 'Gider'} kaydı silinecek:\n${desc}\n\nBu kayda bağlı cari hareket bağlantısı da kaldırılır. Emin misiniz?`, okLabel: 'Sil', danger: true }))) return;
    Writer.remove(kind, row.id, [{ table: 'party_movements', match: { transaction_table: kind, transaction_id: { $id: true } } }]);
    refresh('Kayıt silindi.');
  }
  const kindOfRow = r => (r && (r.table || r.transaction_table)) || (r && r.kind === 'Gelir' ? 'income' : r && r.kind === 'Gider' ? 'expense' : '');
  /** Gelir/gider satırı bağlam menüsü: yetkisiz kullanıcıda eski pasif menü. */
  function txMenu(kind, r) {
    if (!on()) return roMenu(['Düzenle', 'Sil', 'Çoğalt']);
    const k = kind || kindOfRow(r), id = r && (r.transaction_id ?? r.id), row = k && id != null ? rawRow(k, id) : null;
    if (!row) return roMenu(['Düzenle', 'Sil']);
    return [{ label: 'Düzenle', onClick: guard(() => editTx(k, row)) }, { label: 'Çoğalt', onClick: guard(() => editTx(k, row, { copy: true })) }, { label: 'Sil', onClick: guard(() => deleteTx(k, row)) }];
  }
  const editTxById = (kind, id) => { const row = rawRow(kind, id); if (!row) return toast('Kayıt bulunamadı.'); return editTx(kind, row); };

  /* ---------------- genel satır formu (cari, hesap, hatırlatma, personel, puantaj, kur) ---------------- */
  function rowForm({ table, title, fields, row, defaults = {}, width = 720, normalize, note, after }) {
    const cols = colsOf(table), use = fields.filter(f => f.virtual || cols.includes(f.key));
    const values = { ...defaults }; if (row) for (const f of use) values[f.key] = row[f.key] ?? '';
    return openForm({ title, fields: use, values, width, note, onSave: (v, w) => {
      const out = {}; for (const f of use) if (!f.virtual) out[f.key] = v[f.key];
      if (normalize) normalize(out, v);
      Writer.batch(() => { if (row) Writer.update(table, row.id, out); else Writer.insert(table, out); if (after) after(out, v, row); });
      w.close(); refresh(row ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
    } });
  }
  async function removeRow({ table, id, label, cascade = [], extraText = '' }) {
    if (!(await confirmBox({ title: 'Kayıt Sil', text: `${label} silinecek.${extraText ? '\n\n' + extraText : ''}\n\nEmin misiniz?`, okLabel: 'Sil', danger: true, height: 260 }))) return false;
    Writer.remove(table, id, cascade); refresh('Kayıt silindi.'); return true;
  }

  /* ---- cari ---- */
  const partyFields = () => [
    { key: 'name', label: 'Cari Adı', req: true, wide: true }, { key: 'kind', label: 'Tür', list: distinct('parties', 'kind') },
    { key: 'phone', label: 'Telefon' }, { key: 'email', label: 'E-posta' }, { key: 'aidat', label: 'Aidat', type: 'num' }, { key: 'taahhut', label: 'Taahhüt', type: 'num' },
    { key: 'note', label: 'Not', type: 'textarea' }];
  const editParty = id => rowForm({ table: 'parties', title: id ? 'Cari Kartı - Düzenle' : 'Cari Kartı - Yeni', fields: partyFields(), row: id ? rawRow('parties', id) : null });
  async function deleteParty(id) {
    const row = rawRow('parties', id); if (!row) return;
    const n = tableOk('party_movements') ? Number(R().scalar('SELECT COUNT(*) FROM party_movements WHERE party_id=?', [id])) : 0;
    return removeRow({ table: 'parties', id, label: `"${row.name}" cari kartı`, cascade: n ? [{ table: 'party_movements', match: { party_id: { $id: true } } }] : [],
      extraText: n ? `${n} hareket bağlantısı kaldırılır (gelir / gider kayıtlarının kendisi silinmez).` : '' });
  }
  /* ---- hesap ---- */
  const accountFields = () => [
    { key: 'name', label: 'Hesap Adı', req: true, wide: true }, { key: 'kind', label: 'Tür', list: union(distinct('accounts', 'kind'), ['Banka', 'Kasa', 'Kredi Kartı']) },
    { key: 'currency', label: 'Para Birimi', type: 'select', options: union(['TL', 'USD', 'EURO'], distinct('accounts', 'currency')) },
    { key: 'account_number', label: 'Hesap No / IBAN', wide: true }, { key: 'opening_balance', label: 'Açılış Bakiyesi', type: 'num' }, { key: 'note', label: 'Not', type: 'textarea' }];
  const editAccount = id => rowForm({ table: 'accounts', title: id ? 'Hesap - Düzenle' : 'Hesap - Yeni', fields: accountFields(), row: id ? rawRow('accounts', id) : null, defaults: { currency: 'TL', opening_balance: '0' } });
  async function deleteAccount(id) {
    const row = rawRow('accounts', id); if (!row) return;
    let n = 0; for (const t of ['income', 'expense']) if (tableOk(t) && colsOf(t).includes('account_id')) n += Number(R().scalar(`SELECT COUNT(*) FROM "${t}" WHERE account_id=?`, [id]));
    if (n) { toast(`Bu hesaba bağlı ${n} gelir / gider kaydı var; önce o kayıtların hesabını değiştirin.`, 4200); return; }
    return removeRow({ table: 'accounts', id, label: `"${row.name}" hesabı` });
  }
  /* ---- hatırlatma ---- */
  const remFields = () => [
    { key: 'due_date', label: 'Vade', type: 'date', req: true },
    { key: 'direction', label: 'Yön', type: 'select', options: union(['Ödeme', 'Tahsilat'], distinct('reminders', 'direction')) },
    { key: 'party', label: 'Cari / Kişi', list: tableOk('parties') ? R().all('SELECT name FROM parties ORDER BY name COLLATE NOCASE').map(r => r.name) : [], wide: true },
    { key: 'description', label: 'Açıklama', type: 'textarea' }, { key: 'amount', label: 'Tutar', type: 'num', req: true },
    { key: 'currency', label: 'Para Birimi', type: 'select', options: union(['TL', 'USD', 'EURO'], distinct('reminders', 'currency')) },
    { key: 'status', label: 'Durum', type: 'select', options: ['Bekliyor', 'Tamamlandı'] }];
  const editReminder = (id, defaults) => {
    const row = id ? rawRow('reminders', id) : null; if (row) row.due_date = toIso(row.due_date) || row.due_date;
    if (row) row.amount = inNum(num(row.amount));
    return rowForm({ table: 'reminders', title: id ? 'Hatırlatma - Düzenle' : 'Hatırlatma - Yeni', fields: remFields(), row, defaults: { status: 'Bekliyor', currency: 'TL', due_date: App.meta.today, ...(defaults || {}) } });
  };
  const setReminderStatus = (id, status) => { Writer.update('reminders', id, { status }); refresh(status === 'Tamamlandı' ? 'Hatırlatma tamamlandı yapıldı.' : 'Hatırlatma yeniden açıldı.'); };
  const deleteReminder = id => removeRow({ table: 'reminders', id, label: 'Hatırlatma' });
  /* ---- personel ---- */
  const empFields = () => [
    { key: 'employee_no', label: 'Sicil No' }, { key: 'full_name', label: 'Ad Soyad', req: true },
    { key: 'department', label: 'Birim', list: distinct('employees', 'department') }, { key: 'position', label: 'Görev / Ünvan', list: distinct('employees', 'position') },
    { key: 'phone', label: 'Telefon' }, { key: 'email', label: 'E-posta' },
    { key: 'birth_date', label: 'Doğum Tarihi', type: 'date' }, { key: 'hire_date', label: 'İşe Giriş Tarihi', type: 'date' }, { key: 'exit_date', label: 'İşten Çıkış Tarihi', type: 'date' },
    { key: 'status', label: 'Durum', type: 'select', options: union(['Aktif', 'Pasif'], distinct('employees', 'status')) }, { key: 'note', label: 'Not', type: 'textarea' }];
  const editEmployee = id => {
    const row = id ? rawRow('employees', id) : null;
    if (row) for (const k of ['birth_date', 'hire_date', 'exit_date']) row[k] = toIso(row[k]);
    return rowForm({ table: 'employees', title: id ? 'Personel Kartı - Düzenle' : 'Personel Kartı - Yeni', fields: empFields(), row, defaults: { status: 'Aktif' } });
  };
  async function deleteEmployee(id) {
    const row = rawRow('employees', id); if (!row) return;
    const n = tableOk('attendance') ? Number(R().scalar('SELECT COUNT(*) FROM attendance WHERE employee_id=?', [id])) : 0;
    return removeRow({ table: 'employees', id, label: `"${row.full_name}" personel kartı`, cascade: n ? [{ table: 'attendance', match: { employee_id: { $id: true } } }] : [],
      extraText: n ? `${n} giriş / çıkış (puantaj) kaydı da silinir.` : '' });
  }
  /* ---- puantaj ---- */
  const hmToMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s)); return m ? +m[1] * 60 + +m[2] : 0; };
  function workedMinutes({ entry, exit, brk, leave, annual }) {
    if (leave) return 0;
    if (annual) return 450;                                                    // masaüstü kuralı: yıllık izin 10:00 - 17:30
    const s = hmToMin(entry); let e = hmToMin(exit); if (e <= s) e += 1440; return e - s - (brk || 0);
  }
  const editAttendance = (id, defaults) => {
    const emps = R().all('SELECT id, full_name, employee_no FROM employees ORDER BY full_name COLLATE NOCASE');
    if (!emps.length) { toast('Önce personel kartı ekleyin.'); return; }
    const row = id ? rawRow('attendance', id) : null; if (row) { row.work_date = toIso(row.work_date); row.employee_id = String(row.employee_id); }
    const fields = [
      { key: 'employee_id', label: 'Personel', type: 'select', req: true, options: emps.map(e => [e.id, `${e.full_name}${e.employee_no ? ' · ' + e.employee_no : ''}`]), wide: true },
      { key: 'work_date', label: 'Tarih', type: 'date', req: true }, { key: 'break_minutes', label: 'Mola (dk)', type: 'int' },
      { key: 'entry_time', label: 'Giriş', type: 'time' }, { key: 'exit_time', label: 'Çıkış', type: 'time' },
      { key: 'holiday_overtime', label: 'Tatil mesaisi', type: 'check' }, { key: 'leave_day', label: 'İzin günü', type: 'check' }, { key: 'annual_leave', label: 'Yıllık izin', type: 'check' },
      { key: 'note', label: 'Not', type: 'textarea' }];
    fields.find(f => f.key === 'entry_time').validate = v => (!v.leave_day && !v.annual_leave && (!v.entry_time || !v.exit_time) ? 'İzin değilse giriş ve çıkış saatini girin.' : '');
    const cols = colsOf('attendance');
    return openForm({ title: id ? 'Giriş / Çıkış - Düzenle' : 'Giriş / Çıkış - Yeni Kayıt', fields: fields.filter(f => cols.includes(f.key)), width: 760,
      values: row ? row : { work_date: App.meta.today, entry_time: '09:00', exit_time: '18:00', break_minutes: 0, ...(defaults || {}) },
      onSave: (v, w) => {
        const leave = v.leave_day ? 1 : 0, annual = v.annual_leave ? 1 : 0, special = leave || annual;
        const out = { employee_id: Number(v.employee_id), work_date: v.work_date, entry_time: special ? '00:00' : v.entry_time, exit_time: special ? '00:00' : v.exit_time,
          break_minutes: special ? 0 : (v.break_minutes || 0), holiday_overtime: v.holiday_overtime ? 1 : 0, leave_day: leave, annual_leave: annual, note: v.note };
        out.worked_minutes = workedMinutes({ entry: out.entry_time, exit: out.exit_time, brk: out.break_minutes, leave, annual });
        Writer.batch(() => { if (row) Writer.update('attendance', row.id, out); else Writer.insert('attendance', out); });
        w.close(); refresh(row ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
      } });
  };
  const deleteAttendance = id => { const r = rawRow('attendance', id); return removeRow({ table: 'attendance', id, label: `${dd(toIso(r && r.work_date))} tarihli giriş / çıkış kaydı` }); };

  /* ---------------- bağlam menüsü yardımcıları (sayfalar çağırır) ---------------- */
  const mk = (label, fn) => ({ label, onClick: guard(fn) });
  const menus = {
    party: r => on() && r ? [mk('Düzenle', () => editParty(r.id)), mk('Sil', () => deleteParty(r.id))] : roMenu(['Düzenle', 'Sil']),
    partyNew: () => on() ? [mk('Yeni Cari', () => editParty())] : roMenu(['Yeni Cari']),
    account: r => on() && r ? [mk('Düzenle', () => editAccount(r.id)), mk('Sil', () => deleteAccount(r.id))] : roMenu(['Düzenle', 'Sil']),
    accountNew: () => on() ? [mk('Yeni Hesap', () => editAccount())] : roMenu(['Yeni Hesap']),
    reminder: r => on() && r ? [mk('Düzenle', () => editReminder(r.id)), mk(r.status === 'Tamamlandı' ? 'Yeniden Aç (Bekliyor yap)' : 'Tamamlandı Yap', () => setReminderStatus(r.id, r.status === 'Tamamlandı' ? 'Bekliyor' : 'Tamamlandı')), mk('Sil', () => deleteReminder(r.id))] : roMenu(['Düzenle', 'Tamamlandı Yap', 'Sil']),
    reminderNew: () => on() ? [mk('Yeni Hatırlatma', () => editReminder())] : [],
    employee: r => on() && r ? [mk('Düzenle', () => editEmployee(r.id)), mk('Sil', () => deleteEmployee(r.id))] : roMenu(['Düzenle', 'Sil']),
    employeeNew: () => on() ? [mk('Yeni Personel', () => editEmployee())] : roMenu(['Yeni Personel']),
    attendance: r => on() && r && r.id != null ? [mk('Düzenle', () => editAttendance(r.id)), mk('Sil', () => deleteAttendance(r.id))] : roMenu(['Düzenle', 'Sil']),
    attendanceNew: (defaults) => on() ? [mk('Yeni Kayıt', () => editAttendance(null, defaults))] : roMenu(['Yeni Kayıt']),
  };
  /** Araç çubuğu düğmesi: yetkili kullanıcıda etkin, diğerlerinde eskisi gibi pasif. */
  const toolBtn = (label, fn, { cls = '', needsSel = null } = {}) => on()
    ? h('button', { class: 'btn ' + cls, onclick: guard(() => { if (needsSel) { const s = needsSel(); if (!s) return toast('Önce tablodan bir satır seçin.'); return fn(s); } return fn(); }) }, label)
    : h('button', { class: 'btn disabled', disabled: true, title: 'Web sürümü salt okunurdur' }, label);

  /* ---------------- bütçe ---------------- */
  const budgetKey = (year, type, cls) => ({ budget_year: year, budget_type: type, budget_class: cls });
  function budgetSave({ year, type, cls, amount }) {
    if (!cls) throw new Error('Önce bir bütçe kalem sınıfı seçin.');
    const n = parseNumField(amount, 'Yıllık Bütçe', []); if (n == null) throw new Error('Yıllık bütçe tutarını girin.');
    if (!tableOk('budgets')) throw new Error('Veritabanında bütçe tablosu yok.');
    Writer.upsert('budgets', budgetKey(year, type, cls), { planned_amount: n });
  }
  async function budgetDelete({ year, type, cls }) {
    if (!cls) throw new Error('Silinecek kalem sınıfını seçin.');
    if (!(await confirmBox({ title: 'Bütçe Kalemi Sil', text: `${year} yılı "${cls}" bütçe planı silinecek. (Gelir / gider kayıtlarına dokunulmaz.)\n\nEmin misiniz?`, okLabel: 'Sil', danger: true }))) return false;
    Writer.batch(() => {
      Writer.removeWhere('budgets', budgetKey(year, type, cls));
      const used = tableOk(type) ? Number(R().scalar(`SELECT COUNT(*) FROM "${type}" WHERE TRIM(COALESCE(budget_class,''))=?`, [cls])) : 0;
      if (!used && tableOk('budget_classes')) Writer.removeWhere('budget_classes', { budget_type: type, category: cls });
    });
    return true;
  }
  function budgetAddClass(type, done) {
    openForm({ title: 'Bütçe Kalem Sınıfı Ekle', width: 520, fields: [{ key: 'category', label: 'Kalem sınıfı adı', req: true, wide: true }], values: {},
      note: type === 'income' ? 'Gelir bütçesi için yeni bir kalem sınıfı.' : 'Gider bütçesi için yeni bir kalem sınıfı.',
      onSave: (v, w) => {
        if (!tableOk('budget_classes')) throw new Error('Veritabanında bütçe sınıfı tablosu yok.');
        if (budgetCats(type).some(c => fk(c) === fk(v.category))) throw new Error('Bu sınıf zaten var.');
        Writer.upsert('budget_classes', { budget_type: type, category: v.category }, {}); w.close(); done && done(v.category);
      } });
  }
  /* ---- kur tablosu ---- */
  function ratesDialog(year, done) {
    if (!tableOk('budget_exchange_rates')) { toast('Veritabanında kur tablosu yok.'); return; }
    const load = () => R().all('SELECT * FROM budget_exchange_rates ORDER BY rate_date DESC').map(r => ({ ...r, iso: toIso(r.rate_date) || String(r.rate_date) }));
    const t = new DataTable({
      rows: load(), rowId: r => r.iso, numbering: true, defaultSort: { key: 'rate_date', dir: -1 },
      columns: [{ key: 'rate_date', label: 'TARİH', type: 'date', width: 110, get: r => r.iso, fmt: r => dd(r.iso) }, { key: 'usd_try', label: 'USD / TL', type: 'num', align: 'r', width: 110, fmt: r => fmt(r.usd_try) }, { key: 'eur_try', label: 'EURO / TL', type: 'num', align: 'r', width: 110, fmt: r => fmt(r.eur_try) }],
    });
    let w; const rowForIso = iso => R().one('SELECT * FROM budget_exchange_rates WHERE rate_date=?', [iso]);
    const edit = row => openForm({ title: row ? 'Kur - Düzenle' : 'Kur - Yeni', width: 520, values: row ? { rate_date: toIso(row.rate_date), usd_try: inNum(row.usd_try), eur_try: inNum(row.eur_try) } : { rate_date: App.meta.today },
      fields: [{ key: 'rate_date', label: 'Tarih', type: 'date', req: true, readonly: !!row }, { key: 'usd_try', label: 'USD / TL (Döviz Alış)', type: 'num' }, { key: 'eur_try', label: 'EURO / TL (Döviz Alış)', type: 'num' }],
      onSave: (v, f) => { if (v.usd_try == null && v.eur_try == null) throw new Error('En az bir kur girin.'); Writer.upsert('budget_exchange_rates', { rate_date: v.rate_date }, { usd_try: v.usd_try ?? 0, eur_try: v.eur_try ?? 0 }); f.close(); t.setRows(load()); } });
    w = Win.open({ title: 'İşlem Tarihine Göre Döviz Kurları', width: 640, height: 560, body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } }, h('div', { class: 'note', style: { margin: 0 } }, 'Kurlar TL karşılığıdır. "Dövizleri TL\'ye çevir" seçiliyken bütçe hesaplarında kullanılır.'), t.host),
      onClose: () => done && done(),
      foot: [h('button', { class: 'btn save', onclick: () => edit(null) }, 'Yeni Kur'), h('button', { class: 'btn', onclick: () => { const s = t.getSelected()[0]; if (!s) return toast('Önce bir satır seçin.'); edit(rowForIso(s.rate_date)); } }, 'Düzenle'),
        h('button', { class: 'btn danger', onclick: async () => { const s = t.getSelected()[0]; if (!s) return toast('Önce bir satır seçin.'); if (await confirmBox({ title: 'Kur Sil', text: `${dd(s.iso)} tarihli kur silinecek. Emin misiniz?`, okLabel: 'Sil', danger: true })) { Writer.removeWhere('budget_exchange_rates', { rate_date: s.rate_date }); t.setRows(load()); } } }, 'Sil'),
        h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }
  /** TCMB döviz alış kurlarını tarayıcıdan almayı dener (TCMB tarayıcı erişimine izin vermiyorsa açıklayıcı hata verir). */
  /** TCMB sunucusu CORS başlığı göndermez; tarayıcı doğrudan okumayı engeller. Önce doğrudan, olmazsa config.js'deki CORS aracıları denenir.
      Döner: XML metni | null (o gün kur yayınlanmamış: tatil/hafta sonu). Hiçbir yol çalışmazsa hata fırlatır. */
  let tcmbRoute = -1;                       // son çalışan yol (-1: doğrudan)
  async function tcmbFetch(url) {
    const proxies = (window.MEKSOFT_CONFIG && window.MEKSOFT_CONFIG.TCMB_PROXIES) || [];
    const routes = [u => u, ...proxies.map(t => u => t.replace('{url}', encodeURIComponent(u)))];
    let sawResponse = false;
    for (const i of (tcmbRoute >= 0 ? [tcmbRoute, ...routes.keys()] : [...routes.keys()]).filter((v, k, a) => a.indexOf(v) === k)) {
      try {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
        const r = await fetch(routes[i](url), { cache: 'no-store', signal: ctl.signal }); clearTimeout(t);
        const text = await r.text(); sawResponse = true;
        if (/<Tarih_Date/i.test(text)) { tcmbRoute = i; return text; }
        if (r.status === 404 || /<html|not found|404/i.test(text.slice(0, 400))) { tcmbRoute = i; return null; }   // erişildi ama o gün için dosya yok
      } catch (e) { /* sıradaki yolu dene */ }
    }
    if (sawResponse) return null;
    throw new Error('TCMB kurları okunamadı: doğrudan erişim tarayıcı güvenlik kuralı (CORS) nedeniyle engelleniyor ve yedek yollara da ulaşılamadı. İnternet bağlantınızı kontrol edin; olmazsa kurları "Kur Tablosu" ile elle girin.');
  }
  async function tcmbImport(startTxt, endTxt, status) {
    const p = s => { const iso = toIso(s); return iso ? new Date(iso + 'T00:00:00') : null; };
    const a = p(startTxt), b = p(endTxt); if (!a || !b || a > b) throw new Error('Başlangıç / bitiş tarihini GG.AA.YYYY biçiminde girin.');
    if (!tableOk('budget_exchange_rates')) throw new Error('Veritabanında kur tablosu yok.');
    const have = new Set(R().all('SELECT rate_date FROM budget_exchange_rates').map(r => toIso(r.rate_date)));
    const days = []; for (let d = new Date(a); d <= b && days.length < 400; d.setDate(d.getDate() + 1)) { const wd = d.getDay(); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (wd && wd !== 6 && !have.has(iso)) days.push(iso); }
    let added = 0, missing = 0;
    for (let i = 0; i < days.length; i++) {
      const iso = days[i], [y, m, d] = iso.split('-'); status.textContent = `TCMB okunuyor… ${i + 1}/${days.length}`;
      const xml = await tcmbFetch(`https://www.tcmb.gov.tr/kurlar/${y}${m}/${d}${m}${y}.xml`);
      if (xml == null) { missing++; continue; }
      const x = new DOMParser().parseFromString(xml, 'application/xml');
      const buy = code => { const c = [...x.getElementsByTagName('Currency')].find(n => n.getAttribute('CurrencyCode') === code); const v = c && c.getElementsByTagName('ForexBuying')[0]; const n = v ? parseFloat(v.textContent) : NaN; return isFinite(n) ? n : 0; };
      const usd = buy('USD'), eur = buy('EUR'); if (!usd && !eur) { missing++; continue; }
      Writer.upsert('budget_exchange_rates', { rate_date: iso }, { usd_try: usd, eur_try: eur }); added++;
    }
    return { added, missing, total: days.length };
  }

  /* ---------------- Çek / Senet ---------------- */
  const INST_RAW = [['Bekliyor', 'Kasada'], ['Bankada', 'Bankada'], ['Verildi / Tahsil edildi', 'Tahsil edildi'], ['Ödendi', 'Ödendi'], ['Ciro edildi', 'Ciro edildi'], ['İptal', 'İptal'], ['Karşılıksız', 'Karşılıksız'], ['Protestolu', 'Protestolu']];
  function instrumentStatus(r, name) {
    if (!colsOf(r.table).includes('collection_status')) { toast(`${r.table === 'expense' ? 'Gider' : 'Gelir'} tablosunda durum alanı (Çek-Senet Tahsil Durumu) yok.`, 4200); return; }
    const row = rawRow(r.table, r.id); if (!row) return;
    const opts = union(INST_RAW.map(x => x[1]), distinct(r.table, 'collection_status'));
    openForm({ title: `${name} Durumunu Değiştir`, width: 560,
      note: `${r.direction} ${name} · ${r.person || '—'} · TL ${fmt(r.tl)} · şimdiki durum: ${r.status}`,
      fields: [{ key: 'collection_status', label: 'Yeni durum (Çek-Senet Tahsil Durumu)', type: 'select', options: opts.map(o => { const known = INST_RAW.find(x => x[1] === o); return [o, known ? `${known[0]}  (${o})` : o]; }), wide: true }],
      values: { collection_status: row.collection_status || 'Kasada' },
      onSave: (v, w) => { Writer.update(r.table, r.id, { collection_status: v.collection_status }); w.close(); refresh('Durum güncellendi.'); } });
  }
  function instrumentReminder(r, name) {
    editReminder(null, { due_date: r.due_iso || App.meta.today, direction: r.direction === 'Alınan' ? 'Tahsilat' : 'Ödeme', party: r.person || '', amount: inNum(r.tl || r.usd || r.eur), currency: r.tl ? 'TL' : (r.usd ? 'USD' : 'EURO'),
      description: `${name} ${r.number ? 'No ' + r.number + ' ' : ''}vadesi${r.extra ? ' · ' + r.extra : ''}` });
  }

  return {
    on, openForm, confirmBox, refresh, guard, distinct, union, toIso, toDbDate, toDbAmount, inNum, amountStyle, dateStyle,
    editTx, editTxById, deleteTx, txMenu, rawRow,
    editParty, deleteParty, editAccount, deleteAccount, editReminder, setReminderStatus, deleteReminder,
    editEmployee, deleteEmployee, editAttendance, deleteAttendance, menus, toolBtn,
    budgetSave, budgetDelete, budgetAddClass, budgetCats, ratesDialog, tcmbImport, instrumentStatus, instrumentReminder, parseNumField, pmSign,
  };
})();
