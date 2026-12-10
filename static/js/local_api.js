'use strict';
/* ============================================================================
   MEKSoft Web v0.8 — yerel API
   app.py'deki (v0.7.0) tüm /api/* uç noktalarının tarayıcıda, sql.js ile
   çalışan birebir portu. SQL ifadeleri değiştirilmeden kullanılır.
   Çağıran taraf App.api('/api/...') kullanmaya devam eder.
   ============================================================================ */
const LocalApi = (() => {
  let SQL = null, DB = null, INFO = { name: 'kiramen_katibin.db', size: 0, modified: null };
  const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const INCOME_FIELDS = [
    ['TARİH', 'date'], ['GELDİĞİ KAYNAK (resmi - şahıs hs)', 'source'], ['TİP (banka, çek, senet, nakit)', 'type'],
    ['Çek-Senet Tahsil Durumu', 'collection_status'], ['İNFAK TÜRÜ', 'infak_type'], ['İlçe / Şahıs / Görev', 'district_person_task'],
    ['Bütçe Kalem Sınıfı', 'budget_class'], ['AD, SOYAD', 'person_name'], ['AÇIKLAMA', 'description'],
    ['TUTAR(TL)', 'amount_tl'], ['TUTAR(USD)', 'amount_usd'], ['TUTAR(EURO)', 'amount_eur']];
  const EXPENSE_FIELDS = [
    ['TARİH', 'date'], ['ÇIKTIĞI KAYNAK (resmi hs.-şahıs hs)', 'source'], ['TİP (banka, çek, senet, nakit)', 'type'],
    ['HARCAMA TİPİ 1', 'expense_type1'], ['HARCAMA TİPİ 2', 'expense_type2'], ['PLAKA', 'plate'], ['Harcamayı Yapan Birim', 'unit'],
    ['İlçe / Şahıs', 'district_person'], ['Bütçe Kalem Sınıfı', 'budget_class'], ['HARCAMAYI / ÖDEMEYİ YAPAN AD, SOYAD', 'person_name'],
    ['AÇIKLAMA', 'description'], ['TUTAR(TL)', 'amount_tl'], ['TUTAR(USD)', 'amount_usd'], ['TUTAR(EURO)', 'amount_eur']];
  const FIELDS_BY_TABLE = { income: INCOME_FIELDS, expense: EXPENSE_FIELDS };
  const AMOUNT_KEYS = ['amount_tl', 'amount_usd', 'amount_eur'];
  const mapFields = a => a.map(([label, key]) => ({ label, key }));

  class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

  /* ---------------- SQLite yardımcıları ---------------- */
  const all = (sql, params = []) => {
    const res = DB.exec(sql, params);
    if (!res.length) return [];
    const { columns, values } = res[0];
    return values.map(v => { const o = {}; columns.forEach((c, i) => { o[c] = v[i]; }); return o; });
  };
  const one = (sql, params = []) => all(sql, params)[0] || null;
  const scalar = (sql, params = []) => { const r = DB.exec(sql, params); return r.length && r[0].values.length ? r[0].values[0][0] : null; };
  const hasTable = n => scalar("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [n]) != null;
  const columns = t => hasTable(t) ? all(`PRAGMA table_info("${t}")`).map(r => r.name) : [];

  /* ---------------- Python eşdeğeri yardımcılar ---------------- */
  const pyStr = v => (v == null ? '' : String(v));
  const FLOAT_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function pyFloat(s) { s = String(s).trim(); return FLOAT_RE.test(s) ? parseFloat(s) : NaN; }
  function safeNum(value) {
    if (value == null) return 0;
    let s = String(value).trim().replace(/₺/g, '').replace(/\$/g, '').replace(/€/g, '').replace(/ /g, '');
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (s.includes(',')) s = s.replace(/,/g, '.');
    else if (s.includes('.')) { if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); }
    const f = pyFloat(s); return isNaN(f) ? 0 : f;
  }
  const num = safeNum;
  const stripMarks = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const filterKey = v => stripMarks(pyStr(v).toLowerCase());
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const validYmd = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y >= 1 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
  function normalizeDate(value) {
    value = pyStr(value).trim(); if (!value) return '';
    let m = /^(\d{1,2})([.\-/])(\d{1,2})\2(\d{4})$/.exec(value);
    if (m && validYmd(+m[4], +m[3], +m[1])) return `${m[4]}-${pad(m[3])}-${pad(m[1])}`;
    m = /^(\d{4})([\-/])(\d{1,2})\2(\d{1,2})$/.exec(value);
    if (m && validYmd(+m[1], +m[3], +m[4])) return `${m[1]}-${pad(m[3])}-${pad(m[4])}`;
    return '';
  }
  const isoOrRaw = v => { v = pyStr(v).trim(); return normalizeDate(v) || v; };
  const budgetCategoryKey = v => stripMarks(pyStr(v).trim().toLowerCase()).replace(/ı/g, 'i').replace(/\s+/g, ' ');
  function budgetAmount(value) {
    let raw = pyStr(value).trim().replace(/ /g, ''); if (!raw) return 0;
    for (const t of ['₺', 'TL', 'tl', '$', '€']) raw = raw.split(t).join('');
    const neg = raw.startsWith('-'); raw = raw.replace(/^[+-]+/, ''); if (!raw) return 0;
    let n;
    if (raw.includes(',') && raw.includes('.')) n = raw.lastIndexOf(',') > raw.lastIndexOf('.') ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '');
    else if (raw.includes(',')) n = raw.replace(/\./g, '').replace(',', '.');
    else if (raw.includes('.')) { const p = raw.split('.'); n = (p.length > 1 && p[0].length >= 1 && p[0].length <= 3 && p.slice(1).every(x => x.length === 3)) ? p.join('') : raw; }
    else n = raw;
    const f = pyFloat(n); return isNaN(f) ? 0 : (neg ? -f : f);
  }
  const reportAmountExpr = c => `CASE WHEN INSTR(COALESCE("${c}",''), ',') > 0
        THEN CAST(REPLACE(REPLACE("${c}",'.',''),',','.') AS REAL)
        ELSE CAST(COALESCE("${c}",'0') AS REAL) END`;
  const CURRENCY_INDEX = { TL: 0, TRY: 0, '₺': 0, USD: 1, '$': 1, EURO: 2, EUR: 2, '€': 2 };
  const currencyIndex = v => { const k = pyStr(v || 'TL').trim().toUpperCase(); return k in CURRENCY_INDEX ? CURRENCY_INDEX[k] : 0; };
  const cleanRow = (row, drop = ['created_at']) => { const o = {}; for (const [k, v] of Object.entries(row)) if (!drop.includes(k)) o[k] = v; return o; };
  const pyRound = x => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : r; };
  const fmt1 = x => { // Python f"{x:.1f}" (yarım değerlerde çifte yuvarlama)
    if (Number.isInteger(x * 4) && Math.abs((x * 10) % 1) === 0.5) { const f = Math.floor(x * 10); return ((f % 2 === 0 ? f : f + 1) / 10).toFixed(1); }
    return x.toFixed(1);
  };
  const fnum = v => { const f = pyFloat(pyStr(v) === '' ? '0' : v); return isNaN(f) ? 0 : f; };
  const num0 = v => (v == null || v === '' ? 0 : (isNaN(Number(v)) ? 0 : Number(v)));
  const today = () => { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate(), iso: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}` }; };
  const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const ciKey = s => pyStr(s).toLowerCase();
  function isoDateStrict(s) { // date.fromisoformat / strptime("%Y-%m-%d")
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s)); if (!m) return null;
    return validYmd(+m[1], +m[2], +m[3]) ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  const isoStr = d => `${pad(d.y, 4)}-${pad(d.m)}-${pad(d.d)}`;

  /* ---------------- gelir / gider ---------------- */
  function loadTransactions(table) {
    if (!hasTable(table)) return [];
    const cols = columns(table);
    const extra = AMOUNT_KEYS.filter(c => cols.includes(c)).map(c => `${reportAmountExpr(c)} AS "r_${c}"`).join(', ');
    const rows = all(`SELECT *${extra ? ', ' + extra : ''} FROM "${table}" ORDER BY date DESC, id DESC`);
    return rows.map(d => {
      const item = {};
      for (const [k, v] of Object.entries(d)) if (k !== 'created_at' && !k.startsWith('r_')) item[k] = v;
      item.date_iso = isoOrRaw(d.date);
      item.tl = num(d.amount_tl); item.usd = num(d.amount_usd); item.eur = num(d.amount_eur);
      item.rtl = Number(d.r_amount_tl || 0); item.rusd = Number(d.r_amount_usd || 0); item.reur = Number(d.r_amount_eur || 0);
      return item;
    });
  }
  function kpiCurrency(value) {
    const v = pyStr(value || 'TL').trim().toLowerCase();
    if (['tl', 'try', '₺', 'turk lirasi', 'türk lirası'].includes(v)) return 'TL';
    if (['usd', '$', 'dolar', 'amerikan doları', 'american dollar'].includes(v)) return 'USD';
    if (['eur', 'euro', '€', 'avro'].includes(v)) return 'EURO';
    return null;
  }

  /* ---------------- uç noktalar ---------------- */
  const H = {};

  H.meta = () => {
    let target = 225;
    if (hasTable('app_settings')) {
      const row = one("SELECT setting_value FROM app_settings WHERE setting_key='personnel_monthly_target_hours'");
      const v = row && pyStr(row.setting_value).trim() ? parseInt(row.setting_value, 10) : 225;
      target = isNaN(v) ? 225 : v;
    }
    return {
      version: '0.8.26', personnel_target_hours: target,
      tables: all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r => r.name),
      income_fields: mapFields(INCOME_FIELDS), expense_fields: mapFields(EXPENSE_FIELDS), today: today().iso,
    };
  };

  H.data = (table) => {
    if (!['income', 'expense'].includes(table)) throw new HttpError(404, 'Bilinmeyen işlem tablosu.');
    const rows = loadTransactions(table);
    return { rows, fields: mapFields(FIELDS_BY_TABLE[table]), total: rows.length };
  };

  H.dashboard = () => {
    const totals = {};
    for (const [cur, col] of [['TL', 'amount_tl'], ['USD', 'amount_usd'], ['EURO', 'amount_eur']]) {
      let inc = 0, exp = 0;
      if (hasTable('income')) inc = Number(scalar(`SELECT COALESCE(SUM(${reportAmountExpr(col)}),0) FROM income`) || 0);
      if (hasTable('expense')) exp = Number(scalar(`SELECT COALESCE(SUM(${reportAmountExpr(col)}),0) FROM expense`) || 0);
      totals[cur] = { income: inc, expense: exp, net: inc - exp };
    }
    let pendingCount = 0; const rt = { TL: 0, USD: 0, EURO: 0 }; let reminders = [];
    if (hasTable('reminders')) {
      for (const r of all("SELECT amount, currency FROM reminders WHERE status='Bekliyor'")) {
        pendingCount++; const k = kpiCurrency(r.currency); if (k) rt[k] += num(r.amount);
      }
      reminders = all(`SELECT id, due_date, direction, party, description, amount, currency, status FROM (
        SELECT id, due_date, direction, party, description, amount, currency, status
        FROM reminders WHERE status='Bekliyor' ORDER BY due_date ASC LIMIT 12) ORDER BY due_date DESC`);
    }
    let recent = [];
    if (hasTable('income') && hasTable('expense')) {
      const pn = t => columns(t).includes('person_name') ? 'person_name' : "''";   // gelir: AD, SOYAD · gider: HARCAMAYI / ÖDEMEYİ YAPAN AD, SOYAD
      recent = all(`SELECT id,date,'Gelir' kind,${pn('income')} AS person_name,description,amount_tl,amount_usd,amount_eur FROM income
        UNION ALL SELECT id,date,'Gider',${pn('expense')},description,amount_tl,amount_usd,amount_eur FROM expense
        ORDER BY date DESC LIMIT 70`);
      for (const r of recent) { r.date_iso = isoOrRaw(r.date); r.tl = num(r.amount_tl); r.usd = num(r.amount_usd); r.eur = num(r.amount_eur); }
    }
    return { totals, pending: { count: pendingCount, totals: rt }, recent, reminders };
  };

  H.cash = () => {
    const entries = [];
    for (const [table, label, sign, order] of [['income', 'Gelir (+)', 1, 0], ['expense', 'Gider (-)', -1, 1]]) {
      for (const r of loadTransactions(table)) {
        if (filterKey(r.type) !== 'nakit') continue;
        entries.push([normalizeDate(r.date) || '9999-12-31', parseInt(r.id, 10), order, table, label, sign, r]);
      }
    }
    entries.sort((a, b) => cmpStr(a[0], b[0]) || (a[1] - b[1]) || (a[2] - b[2]));
    const balance = [0, 0, 0], rows = [], totals = { income: [0, 0, 0], expense: [0, 0, 0] };
    for (const [, rid, , table, label, sign, r] of entries) {
      const amounts = [r.tl, r.usd, r.eur];
      for (let i = 0; i < 3; i++) { balance[i] += sign * amounts[i]; totals[table][i] += amounts[i]; }
      const signed = (key, val) => (!pyStr(r[key]).trim() ? null : (sign < 0 ? -Math.abs(val) : val));
      rows.push({
        rid: `${table}_${rid}`, table, id: rid, date: r.date_iso, transaction: label, sign,
        source: r.source || '', type: r.type || '', collection_status: r.collection_status || '', infak_type: r.infak_type || '',
        expense_type1: r.expense_type1 || '', expense_type2: r.expense_type2 || '', plate: r.plate || '', unit: r.unit || '',
        district_person_task: (table === 'income' ? r.district_person_task : r.district_person) || '',
        budget_class: r.budget_class || '', person_name: r.person_name || '', description: r.description || '',
        amount_tl: signed('amount_tl', r.tl), amount_usd: signed('amount_usd', r.usd), amount_eur: signed('amount_eur', r.eur),
        balance_tl: balance[0], balance_usd: balance[1], balance_eur: balance[2],
      });
    }
    rows.reverse(); const n = rows.length; rows.forEach((r, i) => { r.no = n - i; });
    return { rows, summary: { income: totals.income, expense: totals.expense } };
  };

  H.parties = () => {
    if (!hasTable('parties')) return { rows: [] };
    const pcols = new Set(columns('parties')), bal = {};
    if (hasTable('party_movements')) {
      for (const r of all(`SELECT party_id, COALESCE(SUM(amount_tl),0) tl, COALESCE(SUM(amount_usd),0) usd, COALESCE(SUM(amount_eur),0) eur FROM party_movements GROUP BY party_id`))
        bal[r.party_id] = [Number(r.tl), Number(r.usd), Number(r.eur)];
    }
    const rows = all('SELECT * FROM parties ORDER BY id DESC').map(r => {
      const b = bal[r.id] || [0, 0, 0];
      return { id: r.id, name: r.name || '', kind: r.kind || '',
        aidat: pcols.has('aidat') && pyStr(r.aidat).trim() ? num(r.aidat) : null,
        taahhut: pcols.has('taahhut') && pyStr(r.taahhut).trim() ? num(r.taahhut) : null,
        phone: r.phone || '', email: r.email || '', note: r.note || '', bal_tl: b[0], bal_usd: b[1], bal_eur: b[2] };
    });
    return { rows };
  };

  H.partyLookup = ({ name }) => {
    if (!hasTable('parties')) throw new HttpError(404, 'Cari kart bulunamadı.');
    const target = filterKey(pyStr(name).trim());
    for (const p of all('SELECT id, name FROM parties ORDER BY id')) if (filterKey(pyStr(p.name).trim()) === target) return { id: p.id, name: p.name };
    throw new HttpError(404, `"${name}" adına ait bir cari kart bulunamadı.`);
  };

  H.partyLedger = id => {
    const party = hasTable('parties') ? one('SELECT * FROM parties WHERE id=?', [id]) : null;
    if (!party) throw new HttpError(404, 'Cari kart bulunamadı.');
    const movements = [];
    if (hasTable('party_movements')) {
      for (const [table, kind] of [['income', 'Gelir (+)'], ['expense', 'Gider (-)']]) {
        if (!hasTable(table)) continue;
        const infak = table === 'income' ? "COALESCE(NULLIF(TRIM(t.infak_type),''),'')" : "''";
        const rows = all(`SELECT pm.*, t.date, t.description, t.person_name, t.type AS movement_type, ${infak} AS infak_type FROM party_movements pm JOIN "${table}" t ON t.id=pm.transaction_id WHERE pm.party_id=? AND pm.transaction_table=?`, [id, table]);
        for (const r of rows) movements.push({ date: isoOrRaw(r.date), direction: kind, infak_type: r.infak_type || '', type: r.movement_type || '',
          person_name: r.person_name || '', description: r.description || '', tl: num(r.amount_tl), usd: num(r.amount_usd), eur: num(r.amount_eur),
          transaction_table: table, transaction_id: r.transaction_id });
      }
    }
    movements.sort((a, b) => -cmpStr(pyStr(a.date), pyStr(b.date)));
    return { party: cleanRow(party), rows: movements };
  };

  H.accounts = () => {
    if (!hasTable('accounts')) return { rows: [] };
    const acols = new Set(columns('accounts')), totals = {};
    for (const table of ['income', 'expense']) {
      if (!hasTable(table) || !columns(table).includes('account_id')) continue;
      for (const r of all(`SELECT account_id, COALESCE(SUM(${reportAmountExpr('amount_tl')}),0) tl, COALESCE(SUM(${reportAmountExpr('amount_usd')}),0) usd, COALESCE(SUM(${reportAmountExpr('amount_eur')}),0) eur FROM "${table}" WHERE account_id IS NOT NULL GROUP BY account_id`))
        totals[table + '|' + r.account_id] = [Number(r.tl), Number(r.usd), Number(r.eur)];
    }
    const rows = all('SELECT * FROM accounts ORDER BY id ASC').map(r => {
      const idx = currencyIndex(r.currency);
      const inc = (totals['income|' + r.id] || [0, 0, 0])[idx], exp = (totals['expense|' + r.id] || [0, 0, 0])[idx];
      const opening = fnum(r.opening_balance || 0);
      return { id: r.id, name: r.name || '', kind: r.kind || '', currency: r.currency || '', account_number: (acols.has('account_number') ? r.account_number : '') || '',
        opening_balance: opening, note: r.note || '', current: opening + inc - exp };
    });
    return { rows };
  };

  H.accountLedger = id => {
    const account = hasTable('accounts') ? one('SELECT * FROM accounts WHERE id=?', [id]) : null;
    if (!account) throw new HttpError(404, 'Hesap bulunamadı.');
    const currency = pyStr(account.currency || 'TL').toUpperCase(), keys = AMOUNT_KEYS;
    const incT = [0, 0, 0], expT = [0, 0, 0], entries = [];
    for (const [table, kind, sign, tot] of [['income', 'Gelir (+)', 1, incT], ['expense', 'Gider (-)', -1, expT]]) {
      if (!hasTable(table) || !columns(table).includes('account_id')) continue;
      keys.forEach((k, i) => { tot[i] = Number(scalar(`SELECT COALESCE(SUM(${reportAmountExpr(k)}),0) FROM "${table}" WHERE account_id=?`, [id]) || 0); });
      for (const r of all(`SELECT * FROM "${table}" WHERE account_id=? ORDER BY date DESC,id DESC`, [id]))
        entries.push({ transaction_table: table, transaction_id: r.id, date: isoOrRaw(r.date), direction: kind, description: r.description || '', person_name: r.person_name || '',
          tl: sign * num(r.amount_tl), usd: sign * num(r.amount_usd), eur: sign * num(r.amount_eur) });
    }
    entries.sort((a, b) => -cmpStr(pyStr(a.date), pyStr(b.date)));
    const opening = fnum(account.opening_balance || 0), idx = currencyIndex(currency);
    const balances = [0, 1, 2].map(i => incT[i] - expT[i] + (i === idx ? opening : 0));
    return { account: cleanRow(account), rows: entries, opening, currency, income_totals: incT, expense_totals: expT, balances };
  };

  H.reminders = () => {
    if (!hasTable('reminders')) return { rows: [] };
    const rows = all('SELECT * FROM reminders ORDER BY due_date DESC, id DESC');
    for (const r of rows) { r.due_iso = isoOrRaw(r.due_date); r.amount_num = num(r.amount); }
    return { rows };
  };

  /* ---------------- personel ---------------- */
  const pyFloorDiv = (a, b) => Math.floor(a / b), pyMod = (a, b) => ((a % b) + b) % b;
  const personnelHours = m => { m = Math.trunc(Number(m) || 0); return `${pyFloorDiv(m, 60)}:${pad(pyMod(m, 60))}`; };
  function parseHM(s) { const m = /^(\d{1,2}):(\d{1,2})$/.exec(String(s)); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('hm'); return +m[1] * 60 + +m[2]; }
  function calcWorkedMinutes(entry, exit, brk, isLeave) {
    if (isLeave) return 0;
    const s = parseHM(entry); let e = parseHM(exit);
    if (e <= s) e += 1440;
    const b = parseInt(brk || 0, 10); if (isNaN(b)) throw new Error('brk');
    return e - s - b;
  }
  const toInt = v => { const n = parseInt(v || 0, 10); return isNaN(n) ? 0 : n; };
  function loadAttendance() {
    if (!hasTable('attendance')) return [];
    return all('SELECT * FROM attendance').map(d => {
      d.holiday_overtime = toInt(d.holiday_overtime); d.leave_day = toInt(d.leave_day); d.annual_leave = toInt(d.annual_leave);
      if (d.annual_leave === 1 && d.leave_day === 0 && d.entry_time === '00:00' && d.exit_time === '00:00') { d.entry_time = '10:00'; d.exit_time = '17:30'; d.break_minutes = 0; }
      try { d.worked_minutes = calcWorkedMinutes(d.entry_time, d.exit_time, d.break_minutes, !!d.leave_day); }
      catch (e) { d.worked_minutes = toInt(d.worked_minutes); }
      return d;
    });
  }
  function loadEmployees(att) {
    if (!hasTable('employees')) return [];
    const firstWork = {};
    for (const a of att) if (toInt(a.worked_minutes) > 0) { const cur = firstWork[a.employee_id]; if (cur === undefined || a.work_date < cur) firstWork[a.employee_id] = a.work_date; }
    return all('SELECT * FROM employees').map(e => {
      if (!pyStr(e.hire_date).trim() && e.id in firstWork) e.hire_date = firstWork[e.id];
      return e;
    });
  }
  function personnelTarget(override) {
    if (override && override > 0 && override <= 744) return Math.trunc(override);
    try {
      const row = one("SELECT setting_value FROM app_settings WHERE setting_key='personnel_monthly_target_hours'");
      const v = row && pyStr(row.setting_value).trim() ? parseInt(row.setting_value, 10) : 225;
      if (isNaN(v)) return 225;
      return v > 0 && v <= 744 ? v : 225;
    } catch (e) { return 225; }
  }
  function parsePeriod(period) {
    const m = /^(\d{4})-(\d{1,2})$/.exec(pyStr(period));
    if (m && +m[2] >= 1 && +m[2] <= 12) return [+m[1], +m[2]];
    const t = today(); return [t.y, t.m];
  }
  const sortEmps = (emps, keyFn) => emps.slice().sort((a, b) => { const ka = keyFn(a), kb = keyFn(b); for (let i = 0; i < ka.length; i++) { const c = cmpStr(ka[i], kb[i]); if (c) return c; } return 0; });

  /* Masaüstü _personnel_age_text / _personnel_tenure_text ile aynı hesap */
  const isoParts = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pyStr(v).trim().slice(0, 10)); return m ? [+m[1], +m[2], +m[3]] : null; };
  const utcDay = ([y, m, d]) => Date.UTC(y, m - 1, d) / 86400000;
  function personnelAge(birthIso, todayIso) {
    const b = isoParts(birthIso), t = isoParts(todayIso); if (!b || !t) return '';
    const age = t[0] - b[0] - ((t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) ? 1 : 0);
    return age >= 0 ? String(age) : '';
  }
  function personnelTenure(hireIso, exitIso, todayIso) {
    const hire = isoParts(hireIso); if (!hire) return { text: '', days: 0 };
    const end = isoParts(exitIso) || isoParts(todayIso); if (!end || utcDay(end) < utcDay(hire)) return { text: '', days: 0 };
    let months = (end[0] - hire[0]) * 12 + (end[1] - hire[1]); if (end[2] < hire[2]) months -= 1;
    const mi = hire[1] - 1 + months, year = hire[0] + Math.floor(mi / 12), month = (mi % 12) + 1;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();      // ay sonu taşmalarında gün sınırlanır
    const days = Math.round(utcDay(end) - utcDay([year, month, Math.min(hire[2], lastDay)]));
    return { text: `${Math.floor(months / 12)} Yıl ${months % 12} Ay ${days} Gün`, days: Math.round(utcDay(end) - utcDay(hire)) };
  }
  H.empList = () => {
    const att = loadAttendance(), todayIso = today().iso;
    const emps = sortEmps(loadEmployees(att), e => [ciKey(e.full_name), ciKey(e.employee_no)]);
    return { rows: emps.map(e => {
      const hire_iso = isoOrRaw(e.hire_date), exit_iso = isoOrRaw(e.exit_date), birth_iso = isoOrRaw(e.birth_date);
      const ten = personnelTenure(hire_iso, exit_iso, todayIso);
      return { ...cleanRow(e), hire_iso, exit_iso, birth_iso, age: personnelAge(birth_iso, todayIso), tenure: ten.text, tenure_days: ten.days };
    }) };
  };
  H.attList = () => {
    const att = loadAttendance(), names = {}; for (const e of loadEmployees(att)) names[e.id] = e;
    const rows = att.map(a => { const e = names[a.employee_id] || {};
      return { id: a.id, employee_id: a.employee_id, date: a.work_date, employee: e.full_name || '', entry: a.entry_time, exit: a.exit_time,
        break: toInt(a.break_minutes), minutes: a.worked_minutes, hours: personnelHours(a.worked_minutes), note: a.note || '',
        holiday: a.holiday_overtime, leave: a.leave_day, annual: a.annual_leave }; });
    rows.sort((a, b) => -(cmpStr(pyStr(a.date), pyStr(b.date)) || cmpStr(pyStr(a.entry), pyStr(b.entry))));
    return { rows };
  };

  H.monthly = ({ period, target }) => {
    let [year, month] = parsePeriod(period); period = `${pad(year, 4)}-${pad(month)}`;
    const att = loadAttendance(), emps = sortEmps(loadEmployees(att), e => [ciKey(e.full_name)]);
    const targetH = personnelTarget(target ? parseInt(target, 10) : null), monthlyTarget = targetH * 60, out = [];
    for (const e of emps) {
      const hireDate = pyStr(e.hire_date).trim(); let hire = null;
      if (hireDate) { hire = isoDateStrict(hireDate.slice(0, 10)); if (hire && `${pad(hire.y, 4)}-${pad(hire.m)}` > period) continue; }
      let recs = att.filter(a => a.employee_id === e.id && pyStr(a.work_date).slice(0, 7) === period);
      if (hire && hire.y === year && hire.m === month) recs = recs.filter(a => a.work_date >= isoStr(hire));
      const mins = recs.reduce((s, a) => s + a.worked_minutes, 0), days = new Set(recs.map(a => a.work_date)).size;
      let tgt = monthlyTarget;
      if (hire && hire.y === year && hire.m === month) { const eligible = Math.max(0, 30 - Math.min(hire.d, 30) + 1); tgt = pyRound(monthlyTarget * eligible / 30); }
      const diff = mins - tgt, label = fmt1(tgt / 60).replace('.', ','), active = e.status === 'Aktif';
      const status = active ? (mins < tgt ? `${label} saatin altında` : 'Hedef tamamlandı') : 'Pasif personel';
      out.push({ id: e.id, employee_no: e.employee_no || '', name: e.full_name || '', days, minutes: mins, hours: personnelHours(mins), target: personnelHours(tgt),
        target_minutes: tgt, difference: (diff < 0 ? '-' : '+') + personnelHours(Math.abs(diff)), status, warning: !!(active && mins < tgt) });
    }
    return { period, target_hours: targetH, rows: out };
  };

  H.monthlyDetail = ({ employee_id, period, target }) => {
    const [year, month] = parsePeriod(period); period = `${pad(year, 4)}-${pad(month)}`;
    const att = loadAttendance().filter(a => a.employee_id === parseInt(employee_id, 10) && pyStr(a.work_date).slice(0, 7) === period);
    att.sort((a, b) => cmpStr(pyStr(a.work_date), pyStr(b.work_date)));
    const rows = att.map(a => ({ id: a.id, employee_id: a.employee_id, date: a.work_date, entry: a.entry_time, exit: a.exit_time, break: toInt(a.break_minutes), minutes: a.worked_minutes,
      hours: personnelHours(a.worked_minutes), note: a.note || '', holiday: a.holiday_overtime, leave: a.leave_day, annual: a.annual_leave }));
    return { rows, reference_minutes: personnelTarget(target ? parseInt(target, 10) : null) * 60 };
  };

  H.performance = ({ period, target }) => {
    const [year, selMonth] = parsePeriod(period), t = today();
    let cutoff = (year === t.y && selMonth === t.m) ? selMonth - 1 : selMonth; cutoff = Math.max(0, cutoff);
    const targetH = personnelTarget(target ? parseInt(target, 10) : null), monthlyTarget = targetH * 60;
    const att = loadAttendance(), emps = sortEmps(loadEmployees(att), e => [ciKey(e.department), ciKey(e.full_name)]), rows = [];
    for (const e of emps) {
      let empCutoff = cutoff;
      if (e.exit_date) { const ex = isoDateStrict(e.exit_date); if (ex) { if (ex.y < year) empCutoff = 0; else if (ex.y === year) empCutoff = Math.min(empCutoff, ex.m); } }
      const mm = new Array(12).fill(0);
      for (const a of att) {
        if (a.employee_id !== e.id || pyStr(a.work_date).slice(0, 4) !== String(year)) continue;
        const mi = parseInt(pyStr(a.work_date).slice(5, 7) || 0, 10) || 0;
        if (mi >= 1 && mi <= 12 && mi <= empCutoff) mm[mi - 1] += a.worked_minutes;
      }
      const total = mm.reduce((s, v) => s + v, 0);
      let hireMonth = 1, hire = null;
      if (e.hire_date) { hire = isoDateStrict(e.hire_date); if (hire) { if (hire.y > year) hireMonth = 13; else if (hire.y === year) hireMonth = hire.m; } }
      let required = 0;
      if (empCutoff && hireMonth <= empCutoff) {
        if (hire && hire.y === year) { const eligible = Math.max(0, 30 - Math.min(hire.d, 30) + 1); const first = pyRound(monthlyTarget * eligible / 30); required = first + Math.max(0, empCutoff - hire.m) * monthlyTarget; }
        else required = empCutoff * monthlyTarget;
      }
      const diff = total - required, flags = { holiday: 0, leave: 0, annual: 0 };
      if (cutoff > 0) {
        let endM = cutoff + 1, endY = year; if (endM > 12) { endM = 1; endY = year + 1; }
        const lo = `${pad(year, 4)}-01-01`, hi = `${pad(endY, 4)}-${pad(endM)}-01`;
        for (const a of att) if (a.employee_id === e.id && lo <= a.work_date && a.work_date < hi) { flags.holiday += a.holiday_overtime; flags.leave += a.leave_day; flags.annual += a.annual_leave; }
      }
      let startMonth = 1, endMonth = cutoff;
      if (e.hire_date) { const h = isoDateStrict(e.hire_date); if (h) startMonth = h.y > year ? 13 : (h.y === year ? h.m : 1); }
      if (e.exit_date) { const x = isoDateStrict(e.exit_date); if (x) endMonth = x.y < year ? 0 : (x.y === year ? Math.min(endMonth, x.m) : endMonth); }
      rows.push({ id: e.id, department: e.department || '', name: e.full_name || '',
        months: mm.map((v, i) => (i < empCutoff ? personnelHours(v) : '')), month_minutes: mm.map((v, i) => (i < empCutoff ? v : 0)),
        worked: personnelHours(total), required: personnelHours(required), difference: (diff < 0 ? '-' : '+') + personnelHours(Math.abs(diff)), diff_minutes: diff,
        flags, start_month: startMonth, end_month: endMonth, hire_date: e.hire_date || '' });
    }
    const last = new Date(Date.UTC(year + (selMonth === 12 ? 1 : 0), selMonth % 12, 1) - 86400000);
    const reportDate = `${pad(last.getUTCDate())}.${pad(last.getUTCMonth() + 1)}.${pad(last.getUTCFullYear(), 4)}`;
    return { year, cutoff_month: cutoff, target_hours: targetH, report_date: reportDate, rows };
  };

  H.leave = ({ employee_id, period }) => {
    const att = loadAttendance(), emps = sortEmps(loadEmployees(att), e => [ciKey(e.full_name), ciKey(e.employee_no)]), byId = {};
    emps.forEach(e => { byId[e.id] = e; });
    const labels = emps.map((e, i) => ({ id: e.id, label: `${i + 1} | ${e.full_name}` }));
    let ym = null;
    if (period) {
      let m = /^(\d{1,2})\.(\d{4})$/.exec(period);
      if (m && +m[1] >= 1 && +m[1] <= 12) ym = `${m[2]}-${pad(m[1])}`;
      else { m = /^(\d{4})-(\d{1,2})$/.exec(period); if (m && +m[2] >= 1 && +m[2] <= 12) ym = `${m[1]}-${pad(m[2])}`; else throw new HttpError(400, 'Ay filtresini AA.YYYY biçiminde girin. Örnek: 10.2026'); }
    }
    const eid = employee_id === undefined || employee_id === '' || employee_id === null ? null : parseInt(employee_id, 10);
    const rows = [];
    for (const a of att) {
      if (!(a.holiday_overtime || a.leave_day || a.annual_leave)) continue;
      if (eid !== null && a.employee_id !== eid) continue;
      if (ym && pyStr(a.work_date).slice(0, 7) !== ym) continue;
      const e = byId[a.employee_id] || {};
      rows.push({ id: a.id, employee_id: a.employee_id, date: a.work_date, no: e.employee_no || '', name: e.full_name || '', department: e.department || '', position: e.position || '',
        holiday: a.holiday_overtime, leave: a.leave_day, annual: a.annual_leave, leave_total: a.leave_day + a.annual_leave });
    }
    rows.sort((a, b) => cmpStr(pyStr(a.date), pyStr(b.date)) || cmpStr(ciKey(a.name), ciKey(b.name)));
    rows.sort((a, b) => -cmpStr(pyStr(a.date), pyStr(b.date)));
    return { employees: labels, rows };
  };

  /* ---------------- bütçe ---------------- */
  function rateLookupFactory(rates, maxBack = 10) {
    const ordered = Object.keys(rates).sort(), memo = {};
    const bisectLeft = x => { let lo = 0, hi = ordered.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ordered[mid] < x) lo = mid + 1; else hi = mid; } return lo; };
    const resolve = d => {
      const exact = rates[d]; if (exact && (exact[0] || exact[1])) return exact;
      const idx = bisectLeft(d) - 1; if (idx < 0) return [0, 0];
      const a = isoDateStrict(d), b = isoDateStrict(ordered[idx]); if (!a || !b) return [0, 0];
      const gap = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);
      return gap > 0 && gap <= maxBack ? rates[ordered[idx]] : [0, 0];
    };
    return d => (d in memo ? memo[d] : (memo[d] = resolve(d)));
  }
  function budgetParsedRows(direction) {
    const parsed = []; if (!hasTable(direction)) return parsed;
    for (const row of all(`SELECT "date","budget_class","amount_tl","amount_usd","amount_eur" FROM "${direction}"`)) {
      const label = pyStr(row.budget_class).trim(), key = budgetCategoryKey(label); if (!key) continue;
      let year = null, month = null; const dateIso = normalizeDate(row.date);
      if (dateIso) { year = +dateIso.slice(0, 4); month = +dateIso.slice(5, 7); if (month < 1 || month > 12) year = month = null; }
      parsed.push([key, label, year, month, dateIso, budgetAmount(row.amount_tl), budgetAmount(row.amount_usd), budgetAmount(row.amount_eur)]);
    }
    return parsed;
  }
  function budgetRowsFor(direction, year, includeFx, lookup) {
    const parsed = budgetParsedRows(direction), actual = {}, labels = {}, quarters = { 1: {}, 2: {}, 3: {}, 4: {} }; let missing = 0;
    for (let [key, label, ry, month, dateIso, tl, usd, eur] of parsed) {
      if (ry !== year) continue;
      if (!(key in labels)) labels[key] = label;
      if (includeFx && (usd || eur)) {
        const [uRate, eRate] = lookup(dateIso);
        if (usd && !uRate) missing++; if (eur && !eRate) missing++;
        tl = tl + usd * uRate + eur * eRate;
      }
      actual[key] = (actual[key] || 0) + tl;
      if (month !== null) { const b = quarters[Math.floor((month - 1) / 3) + 1]; b[key] = (b[key] || 0) + tl; }
    }
    return { actual, labels, quarters, missing };
  }
  const sumVals = o => Object.values(o).reduce((s, v) => s + v, 0);
  H.budget = ({ year, fx }) => {
    year = parseInt(year || 0, 10) || today().y;
    const rates = {};
    if (hasTable('budget_exchange_rates')) for (const r of all('SELECT rate_date, usd_try, eur_try FROM budget_exchange_rates')) rates[pyStr(r.rate_date)] = [fnum(r.usd_try || 0), fnum(r.eur_try || 0)];
    const lookup = rateLookupFactory(rates), result = {}; let missingTotal = 0;
    for (const direction of ['income', 'expense']) {
      const plan = {}, labels = {}, planLabels = {};
      if (hasTable('budgets')) for (const r of all('SELECT budget_class, planned_amount FROM budgets WHERE budget_year=? AND budget_type=?', [year, direction])) {
        const label = pyStr(r.budget_class).trim(), key = budgetCategoryKey(label);
        if (key) { if (!(key in labels)) labels[key] = label; if (!(key in planLabels)) planLabels[key] = label; plan[key] = (plan[key] || 0) + fnum(r.planned_amount || 0); }
      }
      if (hasTable('budget_classes')) for (const r of all('SELECT category FROM budget_classes WHERE budget_type=?', [direction])) {
        const label = pyStr(r.category).trim(), key = budgetCategoryKey(label); if (key && !(key in labels)) labels[key] = label;
      }
      const { actual, labels: tlabels, quarters, missing } = budgetRowsFor(direction, year, !!parseInt(fx || 0, 10), lookup);
      missingTotal += missing;
      for (const [k, v] of Object.entries(tlabels)) if (!(k in labels)) labels[k] = v;
      const keys = [...new Set([...Object.keys(labels), ...Object.keys(plan), ...Object.keys(actual)])].sort((a, b) => cmpStr(pyStr(labels[a] ?? a).toLowerCase(), pyStr(labels[b] ?? b).toLowerCase()));
      const rows = keys.map(k => { const p = plan[k] || 0, a = actual[k] || 0;
        return { category: labels[k] ?? k, planned: p, actual: a, remaining: p - a, ratio: p > 0 ? a / p * 100 : 0, variance: p > 0 ? (a - p) / p * 100 : null }; });
      const qRows = [], qChart = {}, planTotal = sumVals(plan), qLabels = { ...planLabels };
      for (let q = 1; q <= 4; q++) for (const k of Object.keys(quarters[q])) if (!(k in qLabels)) qLabels[k] = tlabels[k] ?? k;
      const qKeys = [...new Set([...Object.keys(qLabels), ...Object.keys(plan)])].sort((a, b) => cmpStr(pyStr(qLabels[a] ?? a).toLowerCase(), pyStr(qLabels[b] ?? b).toLowerCase()));
      for (let q = 1; q <= 4; q++) {
        qChart[q] = { planned: planTotal / 4, actual: sumVals(quarters[q]) };
        for (const k of qKeys) { const qp = (plan[k] || 0) / 4, qa = quarters[q][k] || 0;
          qRows.push({ quarter: q, category: qLabels[k] ?? k, planned: qp, actual: qa, remaining: qp - qa, ratio: qp > 0 ? qa / qp * 100 : 0 }); }
      }
      result[direction] = { rows, planned_total: planTotal, actual_total: sumVals(actual), quarter_rows: qRows, quarter_chart: qChart };
    }
    return { year, fx: !!parseInt(fx || 0, 10), missing_rates: missingTotal, ...result };
  };

  H.classDetail = ({ direction, category }) => {
    if (!['income', 'expense'].includes(direction)) throw new HttpError(404, 'Bilinmeyen bütçe türü.');
    const wanted = budgetCategoryKey(category), rows = [];
    for (const r of loadTransactions(direction)) {
      if (budgetCategoryKey(r.budget_class) !== wanted) continue;
      const person = pyStr(r.person_name).trim(); let first, last;
      if (person.includes(',')) { const i = person.indexOf(','); first = person.slice(0, i).trim(); last = person.slice(i + 1).trim(); }
      else if (person.includes(' ')) { const i = person.lastIndexOf(' '); first = person.slice(0, i); last = person.slice(i + 1); }
      else { first = person; last = ''; }
      r.person_full = (first + ' ' + last).trim(); rows.push(r);
    }
    rows.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
    return { rows };
  };

  /** Masaüstü _budget_categories karşılığı: işlem tablosundaki Bütçe Kalem Sınıfları + özel sınıflar. */
  function budgetCategories(direction) {
    const found = {}, add = v => { const label = pyStr(v).trim(), key = budgetCategoryKey(label); if (key && !(key in found)) found[key] = label; };
    try { for (const r of all(`SELECT DISTINCT "budget_class" AS c FROM "${direction}" WHERE TRIM(COALESCE("budget_class", '')) <> ''`)) add(r.c); } catch (e) { /* tablo yok */ }
    if (hasTable('budget_classes')) for (const r of all('SELECT category FROM budget_classes WHERE budget_type=?', [direction])) add(r.category);
    return Object.values(found).sort((a, b) => cmpStr(a.toLowerCase(), b.toLowerCase()));
  }
  H.budgetEntry = ({ year }) => {
    year = parseInt(year || 0, 10) || today().y;
    return { year,
      categories: { income: budgetCategories('income'), expense: budgetCategories('expense') },
      plans: hasTable('budgets') ? all('SELECT * FROM budgets WHERE budget_year=? ORDER BY budget_type, budget_class', [year]) : [],
      classes: hasTable('budget_classes') ? all('SELECT * FROM budget_classes ORDER BY budget_type, category') : [],
      rates: hasTable('budget_exchange_rates') ? all('SELECT * FROM budget_exchange_rates ORDER BY rate_date DESC') : [] };
  };


  /* ---------------- Net Bakiye penceresi (masaüstü show_net_balance_breakdown / show_net_balance_type_movements) ---------------- */
  const NB_NONE = '(Belirtilmemiş)';
  const nbType = v => pyStr(v).trim() || NB_NONE;
  const nbSelect = (table, prefix) => { const cols = new Set(columns(table)); return AMOUNT_KEYS.map(c => cols.has(c) ? `${reportAmountExpr(c)} AS "${prefix}${c}"` : `0 AS "${prefix}${c}"`).join(', '); };
  H.netBalance = () => {
    const totals = {};
    for (const table of ['income', 'expense']) {
      if (!hasTable(table)) continue;
      for (const r of all(`SELECT ${columns(table).includes('type') ? '"type"' : "''"} AS type_name, ${nbSelect(table, 'a_')} FROM "${table}"`)) {
        const k = nbType(r.type_name), b = totals[k] || (totals[k] = { income: [0, 0, 0], expense: [0, 0, 0] });
        AMOUNT_KEYS.forEach((c, i) => { b[table][i] += Number(r['a_' + c] || 0); });
      }
    }
    return { rows: Object.keys(totals).sort((a, b) => cmpStr(a.toLowerCase(), b.toLowerCase())).map(type => ({ type, income: totals[type].income, expense: totals[type].expense })) };
  };
  /* Net Bakiye kartı (çift tıklama): Net TL dağılımı. Masaüstü _net_tl_distribution karşılığı.
     Her kayıt tek kaleme girer; kalemlerin toplamı karttaki Net TL'ye eşittir. Öncelik:
     TİP çek/senet (Tahsil Durumu "Kasada" ise Çek/Senet, değilse kasada olmayan çek-senet) > kredi kartı (KAYNAK veya TİP) > "Şahıs" ile başlayan KAYNAK/TİP/hesap adı (IBAN aranmaz) > bağlı hesap (IBAN dolu: banka;
     IBAN boş: nakit/kasa ise nakit, değilse diğer). Hesaba bağlanmamış kayıt: IBAN'lı hesap adı > nakit > banka/havale/EFT > diğer. Gider eksi işaretle toplanır. */
  const NB_BUCKETS = [['cek', 'Çek'], ['senet', 'Senet'],
    ['sahis', 'Şahıs Hesaplarında ki Para'], ['kredi', 'Kredi Kartı (provizyon)'], ['banka', 'Bankalardaki para'], ['nakit', 'Nakit'],
    ['kasadisi', 'Kasada olmayan çek-senet (tahsil vb.)'], ['diger', 'Diğer (TİP belirsiz vb.)']];
  const nbFold = s => stripMarks(pyStr(s).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()).replace(/ı/g, 'i');
  const NB_WORD = { cek: /(?:^|[^a-z])cek(?:ler|i|in|e|leri)?(?:$|[^a-z])/, senet: /(?:^|[^a-z])senet(?:ler|i|in|e|leri)?(?:$|[^a-z])/ };
  /** Her kaydı tek kaleme koyar; { kovalar, üyeler } döner (üyeler: kalem -> ["income_5", ...]). */
  function nbClassify() {
    const buckets = {}, members = {}; NB_BUCKETS.forEach(([k]) => { buckets[k] = { amount: 0, count: 0 }; members[k] = []; });
    const fx = { usd: { amount: 0, count: 0 }, eur: { amount: 0, count: 0 } }; members.usd = []; members.eur = [];
    // Banka / Hesaplar: IBAN'ı dolu kayıtlar banka (adı "Şahıs" ile başlayanlar şahıs banka hesabı) sayılır.
    const accounts = new Map(), ibanNames = [];
    if (hasTable('accounts')) for (const a of all('SELECT * FROM accounts')) {
      const name = nbFold(a.name).trim().replace(/\s+/g, ' ');
      const hasIban = /\d/.test(pyStr(a.account_number)), group = name.startsWith('sahis') ? 'sahis' : 'banka';
      accounts.set(Number(a.id), { hasIban, group, text: name + ' ' + nbFold(a.kind) });
      if (hasIban && name.length >= 3) ibanNames.push([new RegExp('(?:^|[^a-z0-9])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z0-9])'), group]);
    }
    for (const [table, sign] of [['income', 1], ['expense', -1]]) {
      if (!hasTable(table)) continue;
      const cols = new Set(columns(table));
      const sel = ['id', cols.has('account_id') ? '"account_id"' : 'NULL AS account_id', cols.has('type') ? '"type"' : "'' AS type", cols.has('source') ? '"source"' : "'' AS source",
        cols.has('collection_status') ? '"collection_status"' : "'' AS collection_status",
        cols.has('amount_tl') ? `${reportAmountExpr('amount_tl')} AS a_tl` : '0 AS a_tl',
        cols.has('amount_usd') ? `${reportAmountExpr('amount_usd')} AS a_usd` : '0 AS a_usd',
        cols.has('amount_eur') ? `${reportAmountExpr('amount_eur')} AS a_eur` : '0 AS a_eur'].join(', ');
      for (const r of all(`SELECT ${sel} FROM "${table}"`)) {
        const type = nbFold(r.type), source = nbFold(r.source);
        const account = r.account_id == null ? null : accounts.get(Number(r.account_id));
        const isCard = s => s.includes('kredi') && s.includes('kart');
        let k;
        const names = [source.trim(), type.trim(), account ? account.text.trim() : ''];
        const isCek = NB_WORD.cek.test(type), isSenet = NB_WORD.senet.test(type);
        if (isCek || isSenet) k = nbFold(r.collection_status).includes('kasada') ? (isCek ? 'cek' : 'senet') : 'kasadisi';
        else if (isCard(source) || isCard(type) || (type.includes('kart') && !type.includes('banka'))) k = 'kredi';
        else if (names.some(n => n.startsWith('sahis'))) k = 'sahis';
        else if (account) {
          if (account.hasIban) k = account.group;
          else if (isCard(account.text)) k = 'kredi';
          else if (type.includes('nakit') || account.text.includes('nakit') || /\bkasa\b/.test(account.text)) k = 'nakit';
          else k = 'diger';
        } else { // hesaba bağlanmamış kayıt
          const matched = ibanNames.filter(([re]) => re.test(source) || re.test(type)).map(m => m[1]);
          if (matched.length) k = matched.includes('sahis') ? 'sahis' : 'banka';
          else if (type.includes('nakit')) k = 'nakit';
          else if (['banka', 'havale', 'eft'].some(w => type.includes(w))) k = 'banka';
          else k = 'diger';
        }
        buckets[k].amount += sign * Number(r.a_tl || 0); buckets[k].count += 1; members[k].push(`${table}_${r.id}`);
        for (const f of ['usd', 'eur']) { const a = sign * Number(r['a_' + f] || 0); if (Math.abs(a) >= 0.005) { fx[f].amount += a; fx[f].count += 1; members[f].push(`${table}_${r.id}`); } }
      }
    }
    return { buckets, members, fx };
  }
  H.netDistribution = () => {
    const { buckets, fx } = nbClassify();
    return { items: NB_BUCKETS.map(([key, label]) => ({ key, label, amount: buckets[key].amount, count: buckets[key].count })),
      fx: [['usd', 'USD (döviz)'], ['eur', 'EURO (döviz)']].map(([key, label]) => ({ key, label, amount: fx[key].amount, count: fx[key].count })) };
  };
  /** Bir kaleme giren kayıtlar: Nakit Kasa ile aynı satır yapısı (tarih sırasıyla kümülatif bakiye dahil). */
  H.netDistributionMovements = ({ key }) => {
    const def = NB_BUCKETS.find(b => b[0] === key) || (key === 'usd' ? ['usd', 'USD (döviz)'] : key === 'eur' ? ['eur', 'EURO (döviz)'] : null); if (!def) throw new HttpError(404, 'Kalem bulunamadı.');
    const wanted = new Set(nbClassify().members[key]), entries = [];
    for (const [table, label, sign, order] of [['income', 'Gelir (+)', 1, 0], ['expense', 'Gider (-)', -1, 1]]) {
      for (const r of loadTransactions(table)) {
        if (!wanted.has(`${table}_${r.id}`)) continue;
        entries.push([normalizeDate(r.date) || '9999-12-31', parseInt(r.id, 10), order, table, label, sign, r]);
      }
    }
    entries.sort((a, b) => cmpStr(a[0], b[0]) || (a[1] - b[1]) || (a[2] - b[2]));
    const balance = [0, 0, 0], rows = [], totals = { income: [0, 0, 0], expense: [0, 0, 0] };
    for (const [, rid, , table, label, sign, r] of entries) {
      const amounts = [r.tl, r.usd, r.eur];
      for (let i = 0; i < 3; i++) { balance[i] += sign * amounts[i]; totals[table][i] += amounts[i]; }
      const signed = (k, val) => (!pyStr(r[k]).trim() ? null : (sign < 0 ? -Math.abs(val) : val));
      rows.push({
        rid: `${table}_${rid}`, table, id: rid, date: r.date_iso, transaction: label, sign,
        source: r.source || '', type: r.type || '', collection_status: r.collection_status || '', infak_type: r.infak_type || '',
        expense_type1: r.expense_type1 || '', expense_type2: r.expense_type2 || '', plate: r.plate || '', unit: r.unit || '',
        district_person_task: (table === 'income' ? r.district_person_task : r.district_person) || '',
        budget_class: r.budget_class || '', person_name: r.person_name || '', description: r.description || '',
        amount_tl: signed('amount_tl', r.tl), amount_usd: signed('amount_usd', r.usd), amount_eur: signed('amount_eur', r.eur),
        balance_tl: balance[0], balance_usd: balance[1], balance_eur: balance[2],
      });
    }
    rows.reverse(); const n = rows.length; rows.forEach((r, i) => { r.no = n - i; });
    return { key, label: def[1], rows, summary: { income: totals.income, expense: totals.expense } };
  };
  const NB_FIELDS = ['source', 'type', 'collection_status', 'infak_type', 'expense_type1', 'expense_type2', 'plate', 'unit', 'district_person_task', 'district_person', 'budget_class', 'person_name', 'description'];
  function displayDate(v) {
    v = pyStr(v).trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
    if (m && validYmd(+m[1], +m[2], +m[3])) return `${m[3]}.${m[2]}.${m[1]}`;
    m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v); if (m && validYmd(+m[3], +m[2], +m[1])) return `${m[1]}.${m[2]}.${m[3]}`;
    return v;
  }
  H.netBalanceType = ({ name }) => {
    const rows = [];
    for (const [table, kind, sign] of [['income', 'Gelir', 1], ['expense', 'Gider', -1]]) {
      if (!hasTable(table)) continue;
      for (const r of all(`SELECT *, ${nbSelect(table, 'calc_')} FROM "${table}"`)) {
        if (nbType(r.type) !== name) continue;
        const o = { id: r.id, table, kind, raw_date: pyStr(r.date), date_disp: displayDate(r.date), date_iso: isoOrRaw(r.date) };
        for (const f of NB_FIELDS) o[f] = r[f] == null ? '' : String(r[f]);
        AMOUNT_KEYS.forEach(c => { const a = Number(r['calc_' + c] || 0); o[c] = a ? sign * a : 0; });
        rows.push(o);
      }
    }
    rows.sort((a, b) => (a.raw_date < b.raw_date ? 1 : a.raw_date > b.raw_date ? -1 : (Number(b.id) - Number(a.id))));
    return { type: name, rows };
  };

  H.maintenance = () => {
    const tables = all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r => ({
      name: r.name, columns: columns(r.name), rows: Number(scalar(`SELECT COUNT(*) FROM "${r.name.replace(/"/g, '""')}"`)) }));
    return { database: INFO.name, size: INFO.size, modified: INFO.modified || new Date().toISOString(), tables };
  };

  /* ---------------- yönlendirme ---------------- */
  function route(url) {
    const u = new URL(url, 'http://local'), p = u.pathname.replace(/\/+$/, ''), q = Object.fromEntries(u.searchParams.entries());
    let m;
    if (p === '/api/meta') return H.meta();
    if ((m = /^\/api\/data\/([^/]+)$/.exec(p))) return H.data(m[1]);
    if (p === '/api/dashboard') return H.dashboard();
    if (p === '/api/cash') return H.cash();
    if (p === '/api/parties') return H.parties();
    if (p === '/api/parties/lookup') return H.partyLookup(q);
    if ((m = /^\/api\/parties\/(\d+)\/movements$/.exec(p))) return H.partyLedger(+m[1]);
    if (p === '/api/accounts') return H.accounts();
    if ((m = /^\/api\/accounts\/(\d+)\/movements$/.exec(p))) return H.accountLedger(+m[1]);
    if (p === '/api/reminders') return H.reminders();
    if (p === '/api/personnel/employees') return H.empList();
    if (p === '/api/personnel/attendance') return H.attList();
    if (p === '/api/personnel/monthly') return H.monthly(q);
    if (p === '/api/personnel/monthly-detail') return H.monthlyDetail(q);
    if (p === '/api/personnel/performance') return H.performance(q);
    if (p === '/api/personnel/leave') return H.leave(q);
    if (p === '/api/budget') return H.budget(q);
    if (p === '/api/budget/class-detail') return H.classDetail(q);
    if (p === '/api/budget/entry') return H.budgetEntry(q);
    if (p === '/api/net-balance') return H.netBalance();
    if (p === '/api/net-balance/distribution') return H.netDistribution();
    if (p === '/api/net-balance/distribution/movements') return H.netDistributionMovements(q);
    if (p === '/api/net-balance/type') return H.netBalanceType(q);
    if (p === '/api/maintenance/info') return H.maintenance();
    if (p === '/api/sync/status') return { enabled: true, last_sync_utc: INFO.modified, source: INFO.source || '' };
    throw new HttpError(404, 'Bilinmeyen uç nokta: ' + p);
  }

  /* ---------------- yükleme ---------------- */
  async function init(wasmDir) {
    if (SQL) return;
    SQL = await initSqlJs({ locateFile: f => wasmDir + f });
  }
  /** Ham .db baytlarını doğrular ve etkin veritabanı yapar. */
  function load(bytes, info = {}) {
    if (!SQL) throw new Error('SQLite motoru henüz yüklenmedi.');
    let next;
    try { next = new SQL.Database(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); }
    catch (e) { throw new Error('Dosya geçerli bir SQLite veritabanı değil.'); }
    try {
      const qc = next.exec('PRAGMA quick_check'); if (!qc.length || qc[0].values[0][0] !== 'ok') throw new Error('SQLite bütünlük kontrolü başarısız.');
      const names = new Set(next.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values.map(v => v[0]) || []);
      if (!names.has('income') || !names.has('expense')) throw new Error('MEKSoft veritabanında income ve expense tabloları bulunamadı.');
    } catch (e) { next.close(); throw e; }
    if (DB) DB.close();
    DB = next;
    INFO = { name: info.name || 'kiramen_katibin.db', size: (bytes.byteLength ?? bytes.length), modified: info.modified || new Date().toISOString(), source: info.source || '' };
    // Yazma katmanı (MEKSOFTDATA): bekleyen web değişiklikleri yeni veritabanının üzerine yeniden uygulanır.
    if (afterLoad) { try { afterLoad(); } catch (e) { console.error('afterLoad', e); } }
    return INFO;
  }
  let afterLoad = null;
  /** Yazma katmanının kullandığı düşük seviye erişim (yalnızca Writer çağırır). */
  const raw = {
    all, one, scalar, hasTable, columns,
    run: (sql, params = []) => { if (!DB) throw new Error('Veritabanı henüz yüklenmedi.'); DB.run(sql, params); },
    tableInfo: t => hasTable(t) ? all(`PRAGMA table_info("${t}")`) : [],
  };
  const api = async url => {
    if (!DB) throw new Error('Veritabanı henüz yüklenmedi.');
    try { return route(url); }
    catch (e) { if (e instanceof HttpError) throw new Error(e.message); throw e; }
  };
  return { init, load, api, raw, set afterLoad(f) { afterLoad = f; }, get loaded() { return !!DB; }, get info() { return INFO; }, exportBytes: () => DB.export() };
})();
