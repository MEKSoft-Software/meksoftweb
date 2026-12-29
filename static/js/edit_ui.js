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
  function openForm({ title, fields, values = {}, width = 760, saveLabel = 'Kaydet', onSave, note = '', height, footLeft = [] }) {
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
      foot: [...footLeft, h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Vazgeç'), saveBtn] });
    const initialSnap = JSON.stringify(collect().out);
    w.isDirty = () => JSON.stringify(collect().out) !== initialSnap;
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
  /* ---- Kredi Kartı kuralları (masaüstü gelir formu save(): Provizyon / Tahsil -> hesap ve banka yönlendirmesi) ---- */
  const CARD_RE = /(?:^|[^a-z])kredi\s*kart/;
  const isCardText = t => CARD_RE.test(foldTr(t));
  const isCollected = t => { const f = foldTr(t); return f.includes('tahsil') && !f.includes('tahsilde') && !f.includes('tahsile'); };
  const CUR_NAMES = { TL: ['TL', 'TRY', '₺'], USD: ['USD', '$'], EURO: ['EURO', 'EUR', '€'] };
  const txCurrency = v => { for (const [k, c] of [['amount_tl', 'TL'], ['amount_usd', 'USD'], ['amount_eur', 'EURO']]) if (v[k] != null && v[k] !== '' && Math.abs(Number(v[k])) > 0) return c; return null; };
  const filterKeyOf = x => foldTr(x);
  /** Aynı bankada / kredi kartında birden fazla hesap varsa kullanıcıya sorar (masaüstü choose_duplicate_account). Vazgeçilirse null. */
  function chooseAccount(options, { title = 'Banka Hesabı ya da Kredi Kartı hesabını seç', heading = '', desc = '', okLabel = 'Seç', cancelLabel = 'Vazgeç' } = {}) {
    return new Promise(resolve => {
      let done = false, w; const fin = val => { if (done) return; done = true; w.close(); resolve(val); };
      const sel = h('select', { style: { width: '100%' } }, ...options.map(o => h('option', { value: o.id }, o.label)));
      w = Win.open({ title, width: 640, height: heading ? 330 : 250, onClose: () => fin(null),
        body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', lineHeight: 1.5 } },
          heading ? h('div', { style: { fontWeight: 700, color: '#4338ca' } }, heading) : '', desc ? h('div', {}, desc) : '',
          'Aynı bankada adında ya da kredi kartı adına birden fazla hesap kaydı var. İşlemin bağlanacağı Hesap / IBAN ya da Kredi Kartını seçin:', sel),
        foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => fin(null) }, cancelLabel), h('button', { class: 'btn primary', onclick: () => fin(Number(sel.value)) }, okLabel)] });
    });
  }
  /** Gelir kaydı kaydedilirken Kredi Kartı kurallarını uygular; vals'i (account_id, bank_account_id, credit_card) günceller.
      Dönüş: Tahsil'de de korunacak, kullanıcının seçtiği Kredi Kartı hesabı kimliği (yoksa null). */
  async function applyCardRules({ isInc, cols, vals, v, accounts, row, isNew }) {
    if (!isInc) return null;
    const hasBank = cols.includes('bank_account_id'), hasAcc = cols.includes('account_id') && accounts.length > 0;
    const accName = id => { const a = accounts.find(x => Number(x.id) === Number(id)); return a ? a.name : ''; };
    const userName = hasAcc && vals.account_id != null ? accName(vals.account_id) : '';
    let keepCardId = null;
    if (hasAcc) {
      const selectedId = vals.account_id != null ? Number(vals.account_id) : null;
      const cardIds = new Set(accounts.filter(a => isCardText(a.name)).map(a => Number(a.id)));
      const statusFold = foldTr(vals.collection_status);
      const isCardType = isCardText(vals.type) || (selectedId != null && cardIds.has(selectedId));
      const priorBank = hasBank && row && row.bank_account_id != null && String(row.bank_account_id) !== '' ? Number(row.bank_account_id) : null;
      const typeBank = () => { const tk = filterKeyOf(vals.type || ''); if (!tk) return null; const b = accounts.find(a => !cardIds.has(Number(a.id)) && filterKeyOf(a.name) && tk.includes(filterKeyOf(a.name))); return b ? Number(b.id) : null; };
      // Yeni kayıtta Banka / Hesap boşsa TİP'teki bankaya göre hesap önerilir (masaüstü suggest_account).
      if (selectedId == null && isNew && !isCardType) {
        const tk = filterKeyOf(vals.type || '');
        if (tk) {
          let cands = accounts.filter(a => { const nk = filterKeyOf(a.name); return nk && (nk.includes(tk) || tk.includes(nk)); });
          const cur = txCurrency(v);
          if (cur) cands = cands.filter(a => CUR_NAMES[cur].includes(String(a.currency || 'TL').toUpperCase()));
          if (cands.length === 1) vals.account_id = Number(cands[0].id);
          else if (cands.length > 1 && cur) { const pick = await chooseAccount(cands.map(a => ({ id: a.id, label: `${a.name} — ${a.currency || 'TL'}` }))); if (pick != null) vals.account_id = pick; }
        }
      }
      const sel = vals.account_id != null ? Number(vals.account_id) : null;
      if (isCardType && statusFold.includes('provizyon')) {
        // Provizyon: seçili bankaya işlenmez; Banka / Hesaplar'daki "Kredi Kartı" hesabına kaydedilir, banka hatırlanır.
        let cardAccounts = accounts.filter(a => cardIds.has(Number(a.id)));
        if (!cardAccounts.length) throw new Error('Çek-Senet Tahsil Durumu "Provizyon" olan Kredi Kartı kaydı, Banka / Hesaplar sekmesindeki "Kredi Kartı" hesabına işlenir.\n\nBu sekmede adında "Kredi Kartı" geçen bir hesap bulunamadı. Önce hesabı oluşturun.');
        const cur = txCurrency(v);
        if (cur) { const same = cardAccounts.filter(a => CUR_NAMES[cur].includes(String(a.currency || 'TL').toUpperCase())); cardAccounts = same.length ? same : cardAccounts; }
        let cardId;
        if (sel != null && cardIds.has(sel) && cardAccounts.some(a => Number(a.id) === sel)) cardId = sel;
        else if (cardAccounts.length === 1) cardId = Number(cardAccounts[0].id);
        else { cardId = await chooseAccount(cardAccounts.map(a => ({ id: a.id, label: `${a.name} — ${a.currency || 'TL'}` }))); if (cardId == null) throw new Error('Kredi Kartı hesabı seçilmedi.'); }
        if (hasBank && sel != null && !cardIds.has(sel)) vals.bank_account_id = sel;
        else if (hasBank) { const tb = typeBank(); if (tb != null) vals.bank_account_id = tb; }
        vals.account_id = cardId;
      } else if (isCardType && hasBank && isCollected(vals.collection_status)) {
        if (sel != null && !cardIds.has(sel)) vals.bank_account_id = sel;                  // seçili banka aynen kalır; gelir o bankaya işlenir
        else if (sel != null && cardIds.has(sel)) {                                          // kart seçimi Tahsil'de de korunur
          keepCardId = sel;
          if (priorBank != null && !cardIds.has(priorBank)) vals.bank_account_id = priorBank;
          else { const tb = typeBank(); if (tb != null) vals.bank_account_id = tb; }
        } else if (priorBank != null) vals.account_id = priorBank;                           // Provizyon'dan Tahsil'e çevrilen kayıt: kayıt anındaki bankaya dön
      }
    }
    // "Banka / Hesap" alanında "Kredi Kartı" geçiyorsa (seçim ya da Provizyon yönlendirmesi) Gelirler'deki "Kredi Kartı" sütunu dolar.
    if (cols.includes('credit_card')) vals.credit_card = (isCardText(userName) || (hasAcc && isCardText(accName(vals.account_id)))) ? 'Kredi Kartı' : '';
    return keepCardId;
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
    // Masaüstü navigate_record: kayıt formunda ◀ Önceki / Sonraki ▶ Kayıt (id sırasına göre). Değişiklik varsa sorulur.
    let formWin = null, footLeft = [];
    if (row && !copy && on()) {
      const ids = R().all(`SELECT id FROM "${table}" ORDER BY id`).map(r => Number(r.id)), pos = ids.indexOf(Number(row.id));
      const go2 = async step => {
        const target = ids[pos + step]; if (target == null) return;
        if (formWin && formWin.isDirty && formWin.isDirty() && !(await confirmBox({ title: 'Kayıt değişiklikleri', text: 'Bu kayıtta kaydedilmemiş değişiklikler var.\n\nKaydetmeden diğer kayda geçilsin mi? (Değişiklikler atılır.)', okLabel: 'Atla ve geç' }))) return;
        formWin.close(); editTx(kind, rawRow(table, target));
      };
      footLeft = [h('button', { class: 'btn', disabled: pos <= 0, onclick: () => go2(-1) }, '◀ Önceki Kayıt'),
        h('span', { class: 'muted', style: { padding: '0 6px', alignSelf: 'center' } }, `No: ${pos + 1} / ${ids.length}`),
        h('button', { class: 'btn', disabled: pos < 0 || pos >= ids.length - 1, onclick: () => go2(1) }, 'Sonraki Kayıt ▶')];
    }
    return formWin = openForm({ title, fields, values, width: 820, footLeft,
      note: 'Değişiklik bu cihazdaki veriye hemen işlenir; masaüstüne "Hizmet / Bakım → Web\'e Gönder" ile iletilir.',
      onSave: async (v, w) => {
        if (!['amount_tl', 'amount_usd', 'amount_eur'].some(k => v[k])) throw new Error('En az bir tutar (TL, USD veya EURO) girin.');
        const vals = {};
        for (const f of meta) { if (f.key === 'date') vals.date = toDbDate(table, 'date', v.date); else if (/^amount_/.test(f.key)) vals[f.key] = toDbAmount(table, f.key, v[f.key]); else vals[f.key] = v[f.key]; }
        if (cols.includes('account_id')) vals.account_id = v.account_id ? Number(v.account_id) : null;
        const keepCardId = await applyCardRules({ isInc, cols, vals, v, accounts, row, isNew: !row || copy });
        const sign = pmSign(kind), pmVals = tok => ({ party_id: Number(v.__party), transaction_table: kind, transaction_id: tok, amount_tl: sign * (v.amount_tl || 0), amount_usd: sign * (v.amount_usd || 0), amount_eur: sign * (v.amount_eur || 0) });
        Writer.batch(() => {
          let tok, id;
          if (row && !copy) { Writer.update(table, row.id, vals); id = row.id; tok = Writer.tokenFor(table, id); }
          else { const r = Writer.insert(table, vals); id = r.id; tok = { $uid: r.uid }; }
          // Masaüstü trg_income_bank_on_tahsil hesabı bankaya çevirmiş olabilir; kullanıcının kart seçimini ayrı bir işlemle geri yaz.
          if (keepCardId != null) Writer.update('income', id, { account_id: keepCardId }, { separate: true });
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
  /* ---- Toplu "Gelirleri / Giderleri İlişkilendir" (masaüstü bulk_link_transaction_accounts) ----
     Hesabı olmayan kayıtlar, TİP'teki banka adına ve para birimine göre Banka / Hesaplar'a bağlanır. */
  async function bulkLinkAccounts(kind) {
    if (!on()) return toast('Düzenleme için Hizmet / Bakım bölümünden yazma modunu açın.');
    const table = kind, title = kind === 'income' ? 'Gelir' : 'Gider', plural = kind === 'income' ? 'gelir' : 'gider';
    if (!tableOk('accounts') || !colsOf(table).includes('account_id')) return toast('Bu veritabanında Banka / Hesaplar bağlantısı yok.');
    const accounts = R().all('SELECT id, name, currency, account_number FROM accounts ORDER BY name COLLATE NOCASE');
    const loadRows = () => R().all(`SELECT * FROM "${table}" WHERE account_id IS NULL ORDER BY date, id`);
    const rows = loadRows();
    if (!rows.length) return toast(`${title}ler tablosunda ilişkilendirilecek kayıt bulunamadı.`);
    if (!accounts.length) { toast('Önce Banka / Hesaplar sekmesinde banka hesaplarını tanımlayın.'); return showUnmatched(kind, rows); }
    const curOf = r => { for (const [k, c] of [['amount_tl', 'TL'], ['amount_usd', 'USD'], ['amount_eur', 'EURO']]) if (Math.abs(num(r[k] || 0)) > 0) return c; return null; };
    const normCur = v => { const k = foldTr(v || 'TL').toUpperCase().replace(/\s+/g, ''); if (['TL', 'TRY', '₺', 'TRL'].includes(k)) return 'TL'; if (['USD', '$', 'US$', 'DOLAR'].includes(k)) return 'USD'; if (['EURO', 'EUR', '€'].includes(k)) return 'EURO'; return k; };
    const hasCC = colsOf(table).includes('credit_card');
    const updates = []; let linked = 0;
    for (const r of rows) {
      const typeText = String(r.type || '').trim(), typeKey = foldTr(typeText), cur = curOf(r);
      const isCardRow = kind === 'income' && hasCC && isCardText(r.credit_card);   // "Kredi Kartı" sütunlu kayıt: Kredi Kartı hesabına bağlanır
      if ((!typeKey && !isCardRow) || !cur) continue;
      const bankAccounts = isCardRow ? accounts.filter(a => isCardText(a.name)) : accounts.filter(a => { const nk = foldTr(a.name); return nk && (typeKey.includes(nk) || nk.includes(typeKey)); });
      const curAccounts = bankAccounts.filter(a => normCur(a.currency) === cur);
      if (!curAccounts.length) continue;
      let chosen = null;
      if (curAccounts.length === 1) chosen = curAccounts[0];
      else {
        const pick = await chooseAccount(curAccounts.map(a => ({ id: a.id, label: isCardText(a.name) ? `${a.name} — ${a.currency || 'TL'}` : `${a.name} — ${a.currency || 'TL'} — IBAN: ${a.account_number || '(IBAN yok)'}` })),
          { title: `${title} kaydı için IBAN seçimi`, heading: `${title} kaydı No: ${r.id}  |  ${typeText}  |  ${cur}`, desc: String(r.description || '').trim(), okLabel: 'Bu hesabı seç', cancelLabel: 'Atla' });
        if (pick == null) continue;
        chosen = curAccounts.find(a => Number(a.id) === pick);
      }
      updates.push([Number(r.id), Number(chosen.id)]); linked++;
    }
    if (updates.length) Writer.batch(() => { for (const [id, acc] of updates) Writer.update(table, id, { account_id: acc }); });
    const left = updates.length ? R().all(`SELECT * FROM "${table}" WHERE account_id IS NULL ORDER BY date, id`).filter(x => !updates.some(u => u[0] === Number(x.id))) : loadRows();
    App.cache.clear(); Writer.emit();
    await confirmBox({ title: 'İlişkilendirme tamamlandı', text: `İlişkilendirilen ${plural} kaydı: ${linked}\nEşleşmeyen kayıt: ${left.length}`, okLabel: 'Tamam', height: 220 });
    if (left.length) showUnmatched(kind, left); else refresh();
  }
  function showUnmatched(kind, rows) {
    const title = kind === 'income' ? 'Gelir' : 'Gider', n = v => (v == null || v === '' ? 0 : num(v));
    const t = new DataTable({ rows, rowId: r => r.id, numbering: false, defaultSort: { key: 'date', dir: 1 },
      columns: [{ key: 'id', label: 'No', width: 60, type: 'num' }, { key: 'date', label: 'Tarih', width: 100, type: 'date', get: r => toIso(r.date), fmt: r => dd(toIso(r.date)) },
        { key: 'type', label: 'TİP', width: 150 }, { key: 'source', label: 'Kaynak', width: 120 }, { key: 'description', label: 'Açıklama', width: 330 },
        { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 110, get: r => n(r.amount_tl), fmt: r => fmt(n(r.amount_tl)) },
        { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 100, get: r => n(r.amount_usd), fmt: r => fmt(n(r.amount_usd)) },
        { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 100, get: r => n(r.amount_eur), fmt: r => fmt(n(r.amount_eur)) }] });
    let w; w = Win.open({ title: `Eşleşmeyen ${title} Kayıtları`, width: 1050, height: 520,
      body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', height: '100%' } }, h('div', { style: { fontWeight: 700 } }, `Eşleşmeyen ${title} Kayıtları (${rows.length})`), t.host),
      foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`Eslesmeyen_${title}.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Eşleşmeyen ${title} Kayıtları`, '') }, 'PDF'),
        h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => { w.close(); refresh(); } }, 'Kapat')] });
  }
  async function deleteTx(kind, row) {
    const desc = `${dd(toIso(row.date))} · ${String(row.description || '').slice(0, 60)}`;
    if (!(await confirmBox({ title: 'Kayıt Sil', text: `${kind === 'income' ? 'Gelir' : 'Gider'} kaydı silinecek:\n${desc}\n\nBu kayda bağlı cari hareket bağlantısı da kaldırılır. Emin misiniz?`, okLabel: 'Sil', danger: true }))) return;
    Writer.remove(kind, row.id, [{ table: 'party_movements', match: { transaction_table: kind, transaction_id: { $id: true } } }]);
    refresh('Kayıt silindi.');
  }
  const kindOfRow = r => (r && (r.table || r.transaction_table)) || (r && r.kind === 'Gelir' ? 'income' : r && r.kind === 'Gider' ? 'expense' : '');
  /* ---- Gelirler / Giderler sağ tık menüsünün ek komutları (masaüstü: _show_duplicate_transaction_menu) ---- */
  const foldTr = v => String(v == null ? '' : v).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  const CEK_SENET = /(?:^|[^a-z])(?:cek|senet)(?:ler|i|leri)?(?:$|[^a-z])/;
  const isCekSenet = type => CEK_SENET.test(foldTr(type));
  /** Seçili kayıtları, yalnızca tarihi bugüne çevirerek birebir kopyalar (masaüstü duplicate_selected_transactions). */
  async function duplicateToday(kind, rows) {
    const ids = [...new Set((rows || []).map(r => (r.transaction_id ?? r.id)).filter(id => id != null))];
    if (!ids.length) return toast('Önce çoğaltılacak bir veya daha fazla kayıt seçin.');
    if (!(await confirmBox({ title: 'Kayıtları çoğalt', text: `Seçili ${ids.length} kayıt, bugünün tarihiyle birebir kopyalansın mı?`, okLabel: 'Çoğalt' }))) return;
    const table = kind, cols = colsOf(table);
    const meta = (kind === 'income' ? App.meta.income_fields : App.meta.expense_fields).filter(f => cols.includes(f.key)).map(f => f.key);
    if (cols.includes('account_id')) meta.push('account_id');
    if (kind === 'income' && cols.includes('credit_card')) meta.push('credit_card');
    const today = toDbDate(table, 'date', App.meta.today), hasPm = tableOk('party_movements'), sign = hasPm ? pmSign(kind) : 1; let n = 0;
    Writer.batch(() => {
      for (const id of ids) {
        const row = rawRow(table, id); if (!row) continue;
        const vals = {}; for (const c of meta) vals[c] = c === 'date' ? today : row[c];
        const ins = Writer.insert(table, vals); n++;
        // Cari bağlantısı: asıl kaydın carisine aynı tutarlarla bağlanır (masaüstü kendi cari kuralını uygular).
        const link = hasPm ? R().one('SELECT party_id FROM party_movements WHERE transaction_table=? AND transaction_id=? ORDER BY id LIMIT 1', [kind, id]) : null;
        if (link) Writer.insert('party_movements', { party_id: Number(link.party_id), transaction_table: kind, transaction_id: { $uid: ins.uid }, amount_tl: sign * num(row.amount_tl), amount_usd: sign * num(row.amount_usd), amount_eur: sign * num(row.amount_eur) });
      }
    });
    refresh(`${n} kayıt bugünün tarihiyle çoğaltıldı.`);
  }
  /** Çek/Senet gelirini nakit tahsil edilmiş sayar; evrak türü korunur, kayıt Nakit Kasa'ya tahsil tarihiyle işlenir (masaüstü collect_income_in_cash). */
  async function collectInCash(row) {
    const cols = colsOf('income');
    if (!isCekSenet(row.type)) return toast('Bu işlem yalnızca Çek veya Senet türündeki gelir kayıtlarında kullanılabilir.', 4200);
    if (!(await confirmBox({ title: 'Nakit tahsilat', height: 270,
      text: "Seçilen çek/senet nakit olarak tahsil edildi ve Nakit Kasa'ya işlensin mi?\n\nÇek/Senet türü korunacak; Çek Takip geçmişinde 'Tahsil edildi' olarak görünecek.", okLabel: 'Evet' }))) return;
    const vals = {};
    if (cols.includes('cash_collected')) vals.cash_collected = 1;
    if (cols.includes('cash_original_type')) vals.cash_original_type = foldTr(row.type).includes('cek') ? 'Çek' : 'Senet';
    if (cols.includes('collection_status')) vals.collection_status = 'Tahsil';
    if (cols.includes('collection_date')) vals.collection_date = App.meta.today;
    if (!Object.keys(vals).length) throw new Error('Nakit tahsilat geçmişi için gerekli alanlar bulunamadı.');
    Writer.batch(() => {
      Writer.update('income', row.id, vals);
      // Kayıt daha önce "Nakit Kasa'dan sil" ile gizlenmişse Nakit Kasa'da yeniden görünsün (yalnızca bu cihazda; masaüstünde o kayıt kendi tablosundan yeniden görünür kılınır).
      if (tableOk('cash_excluded_records')) R().run("DELETE FROM cash_excluded_records WHERE transaction_table='income' AND transaction_id=?", [row.id]);
    });
    refresh("Çek/Senet kaydı türü korunarak tahsil edildi. Nakit Kasa'da tahsil tarihiyle gösterilecek; Çek Takip geçmişinde de 'Tahsil edildi' olarak yer alacaktır.");
  }
  /** Gelir/gider satırı bağlam menüsü: yetkisiz kullanıcıda eski pasif menü.
      rows + { bulk: true } verilirse (Gelirler / Giderler sekmeleri) masaüstündeki ek komutlar da gelir. */
  function txMenu(kind, r, rows, opts = {}) {
    const bulk = !!opts.bulk, k0 = kind || kindOfRow(r), sel = rows && rows.length ? rows : (r ? [r] : []);
    const cekRow = bulk && k0 === 'income' && sel.length === 1 && isCekSenet(sel[0].type);
    if (!on()) return roMenu(['Düzenle', 'Sil', 'Çoğalt', ...(bulk ? ['Seçili kaydı bugünün tarihiyle çoğalt'] : []), ...(cekRow ? ['Nakit olarak tahsil edildi. Nakit Kasaya İşle.'] : [])]);
    const k = k0, id = r && (r.transaction_id ?? r.id), row = k && id != null ? rawRow(k, id) : null;
    if (!row) return roMenu(['Düzenle', 'Sil']);
    const items = [{ label: 'Düzenle', onClick: guard(() => editTx(k, row)) }, { label: 'Çoğalt', onClick: guard(() => editTx(k, row, { copy: true })) }, { label: 'Sil', onClick: guard(() => deleteTx(k, row)) }];
    if (bulk) {
      items.push('-', { label: `Seçili ${sel.length} kaydı bugünün tarihiyle çoğalt`, onClick: guard(() => duplicateToday(k, sel)) });
      if (cekRow) items.push('-', { label: 'Nakit olarak tahsil edildi. Nakit Kasaya İşle.', onClick: guard(() => collectInCash(rawRow('income', sel[0].id) || row)) });
    }
    return items;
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
  /** Seçili hatırlatmaların birebir kopyasını bugünün vade tarihiyle oluşturur (masaüstü copy_selected_reminders). */
  function copyReminders(rows) {
    const ids = [...new Set((rows || []).map(r => r && r.id).filter(id => id != null))];
    if (!ids.length) return toast('Önce kopyalanacak bir hatırlatma seçin.');
    const cols = colsOf('reminders'); let n = 0;
    Writer.batch(() => {
      for (const id of ids) {
        const src = rawRow('reminders', id); if (!src) continue;
        const vals = {}; for (const c of ['due_date', 'direction', 'party', 'description', 'amount', 'currency', 'status']) if (cols.includes(c)) vals[c] = c === 'due_date' ? App.meta.today : src[c];
        Writer.insert('reminders', vals); n++;
      }
    });
    refresh(`${n} hatırlatma kopyalandı.`);
  }
  /* ---- personel ---- */
  const empFields = () => [
    { key: 'employee_no', label: 'Sicil No' }, { key: 'full_name', label: 'Ad Soyad', req: true },
    { key: 'department', label: 'Birim', list: distinct('employees', 'department') }, { key: 'position', label: 'Görev / Ünvan', list: distinct('employees', 'position') },
    { key: 'phone', label: 'Telefon' }, { key: 'address', label: 'Adres' }, { key: 'email', label: 'E-posta' }, { key: 'education', label: 'Mezuniyet' },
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
    reminder: (r, rows) => on() && r ? [mk('Düzenle', () => editReminder(r.id)), mk('Hatırlatmayı kopyala', () => copyReminders(rows && rows.length ? rows : [r])), mk(r.status === 'Tamamlandı' ? 'Yeniden Aç (Bekliyor yap)' : 'Tamamlandı Yap', () => setReminderStatus(r.id, r.status === 'Tamamlandı' ? 'Bekliyor' : 'Tamamlandı')), mk('Sil', () => deleteReminder(r.id))] : roMenu(['Düzenle', 'Hatırlatmayı kopyala', 'Tamamlandı Yap', 'Sil']),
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
      onSave: (v, w) => {
        const vals = { collection_status: v.collection_status }, cols = colsOf(r.table), f = foldTr(v.collection_status);
        const collected = f.includes('tahsil') && !f.includes('tahsilde') && !f.includes('tahsile');
        // Tahsilden geri alınan (Kasada vb.) çek/senet artık Nakit Kasa hareketi değildir (masaüstü set_status).
        if (!collected && cols.includes('cash_collected')) vals.cash_collected = 0;
        // Tahsil tarihi: Tahsil'e dönünce boşsa bugün, tahsil dışına alınınca silinir (masaüstü veritabanı tetikleyicileriyle aynı kural).
        if (cols.includes('collection_date')) { if (!collected) vals.collection_date = ''; else if (!String(row.collection_date || '').trim()) vals.collection_date = App.meta.today; }
        // Kredi Kartı geliri Tahsil olunca kayıt anında seçilen bankanın hesabına geçer (masaüstü trg_income_bank_on_tahsil).
        if (r.table === 'income' && collected && !isCollected(row.collection_status) && cols.includes('bank_account_id') && cols.includes('account_id')
            && row.bank_account_id != null && String(row.bank_account_id) !== '' && Number(row.account_id || 0) !== Number(row.bank_account_id)) vals.account_id = Number(row.bank_account_id);
        Writer.update(r.table, r.id, vals); w.close(); refresh('Durum güncellendi.');
      } });
  }
  function instrumentReminder(r, name) {
    editReminder(null, { due_date: r.due_iso || App.meta.today, direction: r.direction === 'Alınan' ? 'Tahsilat' : 'Ödeme', party: r.person || '', amount: inNum(r.tl || r.usd || r.eur), currency: r.tl ? 'TL' : (r.usd ? 'USD' : 'EURO'),
      description: `${name} ${r.number ? 'No ' + r.number + ' ' : ''}vadesi${r.extra ? ' · ' + r.extra : ''}` });
  }

  return {
    on, openForm, confirmBox, refresh, guard, distinct, union, toIso, toDbDate, toDbAmount, inNum, amountStyle, dateStyle,
    editTx, editTxById, deleteTx, txMenu, rawRow, bulkLinkAccounts,
    editParty, deleteParty, editAccount, deleteAccount, editReminder, setReminderStatus, deleteReminder,
    editEmployee, deleteEmployee, editAttendance, deleteAttendance, menus, toolBtn,
    budgetSave, budgetDelete, budgetAddClass, budgetCats, ratesDialog, tcmbImport, instrumentStatus, instrumentReminder, parseNumField, pmSign,
  };
})();
