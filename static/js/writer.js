'use strict';
/* ============================================================================
   MEKSoft Web v0.8.43 — Yazma katmanı (yalnızca MEKSOFTDATA)
   ----------------------------------------------------------------------------
   Sunucu yoktur; veritabanı tarayıcıda (sql.js) açılır. MEKSOFTDATA kullanıcısı web'de kayıt
   eklediğinde / değiştirdiğinde / sildiğinde iki şey olur:

     1) DEĞİŞİKLİK bu cihazdaki veritabanına HEMEN uygulanır (ekranlar güncel görünür);
     2) aynı değişiklik bir GÜNLÜĞE (journal) işlem olarak yazılır. Günlük tarayıcıda (IndexedDB)
        saklanır; "Web'e Gönder" ile Google Drive'daki masaüstü klasörüne
        `meksoft_web_degisiklik_<CİHAZ>.json` olarak yazılır. Masaüstü program bu dosyayı okuyup
        işlemleri kendi .db dosyasına uygular ve her işlem için `web_sync_applied` tablosuna onay
        satırı yazar. "Web'e Gönder" ile yeni .db geldiğinde web onaylı işlemleri günlükten düşer.

   Neden "günlük"? Masaüstü .db dosyasının tek sahibi masaüstüdür. Web .db dosyasını doğrudan
   değiştirip yüklerse, masaüstündeki yeni kayıtların üzerine yazılır (veri kaybı). Günlük yöntemi
   iki tarafın da aynı anda kayıt girmesine izin verir; çakışmalar işlem bazında raporlanır.

   Günlük biçimi ve masaüstü kuralları: MASAUSTU_ENTEGRASYON.md
   NOT: Bu, istemci tarafı bir yetki kapısıdır (sunucu yoktur). Kapı Auth.isSuper() ile açılır.
   ============================================================================ */
const Writer = (() => {
  const FORMAT = 'meksoft-web-changes', VERSION = 1, APP = 'MEKSoft Web 0.8.43';
  const listeners = [];
  let st = null;                       // kalıcı günlük durumu
  let uidMap = {}, uidRev = {};        // uid -> yerel satır kimliği ; "tablo:kimlik" -> uid (henüz masaüstüne işlenmemiş web kayıtları)
  let batchDepth = 0, infoCache = new Map(), report = { acked: 0, failedLocal: 0 };

  const isSuper = () => typeof Auth !== 'undefined' && Auth.isSuper();
  const rand = (n = 6) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
  const pad = n => String(n).padStart(2, '0');
  const nowIso = () => new Date().toISOString();
  const nowStamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const R = () => LocalApi.raw;
  const need = () => { if (!isSuper()) throw new Error('Bu işlem için MEKSOFTDATA yetkisi gerekir.'); if (!st) throw new Error('Yazma katmanı hazır değil.'); };

  /* Taahhüt Takip: MEKSOFTDATA ve ADMIN yalnızca bu tablolarda değişiklik yapabilir. */
  const PLAN_TABLES = ['commitment_items', 'party_commitment_plans', 'party_item_amounts'];
  const canPlan = () => isSuper() || !!(typeof Auth !== 'undefined' && Auth.user && Auth.user.key === 'admin');
  function planOp(op) {
    if (!canPlan() || !PLAN_TABLES.includes(op.table)) throw new Error('Bu işlem için MEKSOFTDATA veya ADMIN yetkisi gerekir.');
    if (!st) throw new Error('Yazma katmanı hazır değil.');
    if (op.kind === 'insert') op.uid = 'u' + rand(6);
    if (op.kind === 'delete' && !op.ref) op.ref = refFor(op.table, op.id);
    delete op.id;
    const id = applyLocal(op, uidMap);
    if (op.kind === 'insert') uidRev[op.table + ':' + id] = op.uid;
    record(op);
  }

  /* ---------------- kalıcı durum ---------------- */
  async function init() {
    let s = await IDB.get('journal');
    if (!s || !Array.isArray(s.ops)) s = { device: 'W' + rand(3).toUpperCase(), seq: 0, ops: [], folderId: '', folderName: '', fileId: '', lastSent: '', failed: [] };
    s.failed = Array.isArray(s.failed) ? s.failed : [];
    st = s;
  }
  const persist = () => { if (batchDepth) return; if (st) IDB.set('journal', st); emit(); };
  const emit = () => listeners.forEach(f => { try { f(); } catch (e) { } });
  /** Toplu işlem: içindeki tüm yazmalar tek seferde saklanır (Excel içe aktarma gibi). */
  function batch(fn) { batchDepth++; try { return fn(); } finally { batchDepth--; if (!batchDepth) persist(); } }

  /* ---------------- SQLite yazma yardımcıları ---------------- */
  const tinfo = t => { if (!infoCache.has(t)) infoCache.set(t, R().tableInfo(t)); return infoCache.get(t); };
  const kindOf = type => /INT/i.test(type || '') ? 'int' : /REAL|FLOA|DOUB|NUM|DEC/i.test(type || '') ? 'real' : 'text';
  function coerce(col, v) {
    if (v && typeof v === 'object') v = null;
    if (v === null && !col.notnull && col.name === 'employee_no') return null;   // UNIQUE alan: boş değer NULL kalmalı
    const k = kindOf(col.type);
    if (v === null || v === undefined || v === '') return k === 'text' ? '' : (col.notnull ? 0 : null);
    if (k === 'int') { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; }
    if (k === 'real') { const n = Number(v); return Number.isFinite(n) ? n : null; }
    return String(v);
  }
  const isTok = v => v && typeof v === 'object';
  const resolveValues = (vals, map) => { const o = {}; for (const [k, v] of Object.entries(vals || {})) o[k] = isTok(v) && '$uid' in v ? (map[v.$uid] ?? null) : v; return o; };
  function whereSql(where) {
    const ks = Object.keys(where), params = [];
    if (!ks.length) return { sql: '', params };
    return { sql: ' WHERE ' + ks.map(k => { const v = where[k]; if (v === null || v === undefined) return `"${k}" IS NULL`; params.push(v); return `"${k}"=?`; }).join(' AND '), params };
  }
  /** Masaüstü FinanceApp._budget_category_key ile aynı: NFKD + küçük harf, birleşik işaretleri at, ı→i, boşlukları tekle. */
  const catKey = v => String(v == null ? '' : v).trim().normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/\s+/g, ' ');
  /** Masaüstü şemasına özgü zorunlu/benzersiz alanlar (örn. budget_classes.category_key, employees.employee_no boşsa NULL). */
  function fixValues(table, values) {
    const v = { ...values };
    if (table === 'budget_classes' && v.category != null && v.category_key === undefined) v.category_key = catKey(v.category);
    if (table === 'employees' && 'employee_no' in v && String(v.employee_no == null ? '' : v.employee_no).trim() === '') v.employee_no = null;
    return v;
  }
  function dbInsert(table, values) {
    if (!R().hasTable(table)) throw new Error(`"${table}" tablosu bulunamadı.`);
    values = fixValues(table, values);
    const cols = [], vals = [];
    for (const c of tinfo(table)) {
      let v = values[c.name];
      if (c.pk && (kindOf(c.type) === 'int' || v === undefined)) continue;   // otomatik sayısal kimlik atlanır; metin anahtarı (örn. setting_key) yazılır
      if (v === undefined) {
        if (c.name === 'created_at') v = nowStamp();
        else if (c.notnull && c.dflt_value == null) v = kindOf(c.type) === 'text' ? '' : 0;
        else continue;
      }
      cols.push(`"${c.name}"`); vals.push(coerce(c, v));
    }
    if (!cols.length) throw new Error('Kaydedilecek alan yok.');
    R().run(`INSERT INTO "${table}" (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, vals);
    return Number(R().scalar('SELECT last_insert_rowid()'));
  }
  function dbUpdate(table, where, values) {
    if (!R().hasTable(table)) throw new Error(`"${table}" tablosu bulunamadı.`);
    values = fixValues(table, values);
    const sets = [], vals = [];
    for (const c of tinfo(table)) { if (c.pk || values[c.name] === undefined) continue; sets.push(`"${c.name}"=?`); vals.push(coerce(c, values[c.name])); }
    if (!sets.length) return 0;
    const w = whereSql(where);
    R().run(`UPDATE "${table}" SET ${sets.join(',')}${w.sql}`, [...vals, ...w.params]);
    return Number(R().scalar('SELECT changes()'));
  }
  function dbDelete(table, where) {
    if (!R().hasTable(table)) return 0;
    const w = whereSql(where);
    R().run(`DELETE FROM "${table}"${w.sql}`, w.params);
    return Number(R().scalar('SELECT changes()'));
  }
  const rowIds = (table, where) => { const w = whereSql(where); return R().all(`SELECT id FROM "${table}"${w.sql}`, w.params).map(r => r.id); };
  const targetWhere = (ref, map) => ref.id != null ? { id: ref.id } : ref.uid ? (map[ref.uid] == null ? null : { id: map[ref.uid] }) : ref.match ? resolveValues(ref.match, map) : null;
  const cascadeMatch = (m, id, map) => { const o = {}; for (const [k, v] of Object.entries(m || {})) o[k] = isTok(v) && v.$id ? id : (isTok(v) && '$uid' in v ? (map[v.$uid] ?? null) : v); return o; };
  const ensureSettings = () => { if (!R().hasTable('app_settings')) { R().run('CREATE TABLE IF NOT EXISTS app_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT)'); infoCache.delete('app_settings'); } };

  /** Tek bir günlük işlemini yerel veritabanına uygular. Etkilenen satır sayısını / yeni kimliği döner. */
  function applyLocal(op, map) {
    switch (op.kind) {
      case 'insert': { const id = dbInsert(op.table, resolveValues(op.values, map)); if (op.uid) map[op.uid] = id; return id; }
      case 'update': { const w = targetWhere(op.ref, map); return w ? dbUpdate(op.table, w, resolveValues(op.values, map)) : 0; }
      case 'upsert': {
        const w = resolveValues(op.match, map), v = resolveValues(op.values, map);
        return dbUpdate(op.table, w, v) || dbInsert(op.table, { ...w, ...v });
      }
      case 'delete': {
        const w = targetWhere(op.ref, map); if (!w) return 0;
        const ids = (op.cascade || []).length ? rowIds(op.table, w) : [];
        for (const c of op.cascade || []) for (const id of ids) dbDelete(c.table, cascadeMatch(c.match, id, map));
        return dbDelete(op.table, w);
      }
      case 'clear': { for (const c of op.cascade || []) dbDelete(c.table, c.match || {}); return dbDelete(op.table, op.where || {}); }
      case 'setting': { ensureSettings(); return applyLocal({ kind: 'upsert', table: 'app_settings', match: { setting_key: op.key }, values: { setting_value: op.value } }, map); }
      default: return 0;                                   // user_* işlemleri Auth tarafında uygulanır
    }
  }

  /* ---------------- günlük ---------------- */
  const sameRef = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const dependsOn = (op, uid) => JSON.stringify(op.values || {}).includes(`"$uid":"${uid}"`) || JSON.stringify(op.match || {}).includes(`"$uid":"${uid}"`) || (op.ref && op.ref.uid === uid);
  function dropWithDependents(uid) {
    const kids = st.ops.filter(o => o.uid !== uid && !o.sent && dependsOn(o, uid));
    st.ops = st.ops.filter(o => o.uid !== uid && !(o.ref && o.ref.uid === uid) && !kids.includes(o));
    kids.forEach(k => { if (k.uid) dropWithDependents(k.uid); });
  }
  /** Günlüğe işlem ekler. Henüz gönderilmemiş işlemler birleştirilir (aynı kaydın art arda düzenlemesi tek işlem olur). */
  function record(op) {
    op.id = `${st.device}-${++st.seq}`; op.t = nowIso(); op.user = (Auth.user && Auth.user.name) || ''; op.sent = false;
    if (op.kind === 'update' && op.ref.uid) {
      const ins = st.ops.find(o => o.kind === 'insert' && o.uid === op.ref.uid && !o.sent);
      if (ins) { Object.assign(ins.values, op.values); return persist(); }
    }
    if (op.kind === 'update' && !op.separate) {   // separate: masaüstünde ayrı UPDATE olarak uygulanması gereken işlem (ör. tetikleyici sonrası düzeltme)
      const prev = st.ops.find(o => o.kind === 'update' && !o.sent && o.table === op.table && sameRef(o.ref, op.ref));
      if (prev) { Object.assign(prev.values, op.values); return persist(); }
    }
    if (op.kind === 'setting') {
      const prev = st.ops.find(o => o.kind === 'setting' && !o.sent && o.key === op.key);
      if (prev) { prev.value = op.value; prev.t = op.t; return persist(); }
    }
    if (op.kind === 'delete') {
      if (op.ref.uid) {
        const ins = st.ops.find(o => o.kind === 'insert' && o.uid === op.ref.uid && !o.sent);
        if (ins) { dropWithDependents(op.ref.uid); return persist(); }
      }
      st.ops = st.ops.filter(o => !(o.kind === 'update' && !o.sent && o.table === op.table && sameRef(o.ref, op.ref)));
    }
    st.ops.push(op); persist();
  }
  const refFor = (table, id) => { const uid = uidRev[table + ':' + id]; return uid ? { uid } : { id: Number(id) }; };
  /** Başka bir işlemin değeri olarak kullanılacak kayıt göstergesi: bekleyen web kaydı için {$uid}, değilse sayısal kimlik. */
  const tokenFor = (table, id) => { const uid = uidRev[table + ':' + id]; return uid ? { $uid: uid } : Number(id); };
  const clean = v => { const o = {}; for (const [k, x] of Object.entries(v || {})) if (x !== undefined) o[k] = x; return o; };

  function insert(table, values, { uid = 'u' + rand(6) } = {}) {
    need(); const op = { kind: 'insert', table, uid, values: clean(values) };
    const id = applyLocal(op, uidMap); uidRev[table + ':' + id] = uid; record(op); return { id, uid };
  }
  function update(table, id, values, { separate = false } = {}) {
    need(); const op = { kind: 'update', table, ref: refFor(table, id), values: clean(values) };
    if (separate) op.separate = true;
    if (!applyLocal(op, uidMap) && !R().scalar(`SELECT 1 FROM "${table}" WHERE id=?`, [id])) throw new Error('Kayıt bulunamadı (başka biri silmiş olabilir).');
    record(op);
  }
  function remove(table, id, cascade = []) {
    need(); const op = { kind: 'delete', table, ref: refFor(table, id) };
    if (cascade.length) op.cascade = cascade;
    applyLocal(op, uidMap); delete uidRev[table + ':' + id]; record(op);
  }
  function upsert(table, match, values) { need(); const op = { kind: 'upsert', table, match, values: clean(values) }; applyLocal(op, uidMap); record(op); }
  function removeWhere(table, match) { need(); const op = { kind: 'delete', table, ref: { match } }; applyLocal(op, uidMap); record(op); }
  function clear(table, cascade = []) { need(); const op = { kind: 'clear', table }; if (cascade.length) op.cascade = cascade; applyLocal(op, uidMap); record(op); }
  function setting(key, value) { need(); const op = { kind: 'setting', key, value: value == null ? '' : String(value) }; applyLocal(op, uidMap); record(op); applySettings(); }
  /** Kullanıcı yönetimi işlemleri (kullanici_ayar.json masaüstünde tutulur; günlükle masaüstüne iletilir). */
  function userOp(kind, payload) { need(); const op = { kind, ...payload }; Auth.applyLocalUserOp(op); record(op); }
  const userOps = () => (st ? st.ops.filter(o => /^user_/.test(o.kind)) : []);

  /* ---------------- açılışta / yeni veritabanı geldiğinde: onay ayıkla + yeniden uygula ---------------- */
  function readAcks() {
    const out = new Map();
    try {
      if (!R().hasTable('web_sync_applied')) return out;
      for (const r of R().all('SELECT op_id, uid, row_id, status, message FROM web_sync_applied')) out.set(String(r.op_id), r);
    } catch (e) { }
    return out;
  }
  function replay() {
    infoCache.clear(); uidMap = {}; uidRev = {}; report = { acked: 0, failedLocal: 0 };
    if (!st) return;
    const acks = readAcks();
    for (const a of acks.values()) if (a.uid && a.row_id != null) uidMap[a.uid] = Number(a.row_id);      // masaüstünde oluşan gerçek kimlikler
    if (acks.size) {
      const done = st.ops.filter(o => acks.has(o.id));
      if (done.length) {
        for (const o of done) { const a = acks.get(o.id); if (a.status && a.status !== 'ok') st.failed.unshift({ id: o.id, kind: o.kind, table: o.table || '', status: a.status, message: a.message || '', t: o.t }); }
        st.failed = st.failed.slice(0, 200); st.ops = st.ops.filter(o => !acks.has(o.id)); report.acked = done.length;
        if (!batchDepth) IDB.set('journal', st);
      }
    }
    for (const op of st.ops) {
      try { applyLocal(op, uidMap); if (op.kind === 'insert' && op.uid && uidMap[op.uid] != null) uidRev[op.table + ':' + uidMap[op.uid]] = op.uid; }
      catch (e) { report.failedLocal++; console.warn('Günlük işlemi uygulanamadı', op, e); }
    }
    try { applySettings(); } catch (e) { console.warn(e); }
    emit();
  }

  /* ---------------- gönderme ---------------- */
  const pending = () => (st ? st.ops.length : 0);
  const unsent = () => (st ? st.ops.filter(o => !o.sent).length : 0);
  const fileName = () => CFG.CHANGE_FILE_PREFIX + st.device + '.json';
  function buildPayload() {
    return { format: FORMAT, version: VERSION, app: APP, device: st.device, user: (Auth.user && Auth.user.name) || '', created: nowIso(),
      based_on: { db_modified: (Source.state && Source.state.modified) || null, db_md5: (Source.state && Source.state.md5) || null },
      ops: st.ops.map(({ sent, ...o }) => o) };
  }
  /** Günlüğü Drive klasörüne yazar. Döner: {status:'empty'|'uploaded'|'failed', ...} */
  async function send({ interactive = true } = {}) {
    if (!(canPlan() && st && st.ops.every(o => PLAN_TABLES.includes(o.table)))) need();
    if (!st.ops.length) return { status: 'empty' };
    const text = JSON.stringify(buildPayload(), null, 1), name = fileName();
    try {
      const r = await Source.uploadFile({ name, text, folderId: st.folderId, fileId: st.fileId, interactive });
      st.folderId = r.folderId; st.fileId = r.id; st.ops.forEach(o => { o.sent = true; }); st.lastSent = nowIso(); persist();
      return { status: 'uploaded', name, count: st.ops.length };
    } catch (e) {
      let msg = (e && e.message) || String(e);
      if (e && e.auth) msg = 'Google yazma izni gerekli. Düğmeye yeniden basıp izin penceresini onaylayın.';
      else if (e && (e.status === 403 || e.status === 404) && /File not found|insufficient|scope/i.test(msg)) msg += '\nİpucu: config.js içindeki WRITE_SCOPE değerini ve Google Cloud izin ekranındaki kapsamı kontrol edin (README).';
      return { status: 'failed', error: msg, name, text };
    }
  }
  /** Elle taşıma yedeği: günlüğü .json olarak indirir (masaüstü klasörüne konur). BOM yoktur. */
  function downloadFile() {
    need(); const text = JSON.stringify(buildPayload(), null, 1), name = fileName();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    st.ops.forEach(o => { o.sent = true; }); st.lastSent = nowIso(); persist(); return name;
  }
  function discardPending() { need(); st.ops = []; st.failed = []; persist(); }
  const clearFailed = () => { st.failed = []; persist(); };
  function setFolder(id, name) { st.folderId = id || ''; st.folderName = name || ''; st.fileId = ''; persist(); }

  /* ---------------- ayarlar (logo, logo yazısı, tema) — app_settings üzerinden tüm cihazlara taşınır ---------------- */
  const getSetting = key => { try { if (!R().hasTable('app_settings')) return null; const r = R().one('SELECT setting_value FROM app_settings WHERE setting_key=?', [key]); return r ? r.setting_value : null; } catch (e) { return null; } };
  const THEMES = {
    varsayilan: { name: 'Varsayılan (lacivert)', sb: '#0f172a', accent: '#4338ca', bg: '#f4f6fa' },
    zumrut: { name: 'Zümrüt', sb: '#064e3b', accent: '#0f766e', bg: '#f1f7f5' },
    bordo: { name: 'Bordo', sb: '#4c0519', accent: '#be123c', bg: '#faf4f5' },
    grafit: { name: 'Grafit', sb: '#1f2937', accent: '#475569', bg: '#f3f4f6' },
    okyanus: { name: 'Okyanus', sb: '#0c4a6e', accent: '#0369a1', bg: '#f1f6fa' },
  };
  function applyTheme(t) {
    const root = document.documentElement.style;
    for (const p of ['--sb', '--sb-act', '--accent', '--bg']) root.removeProperty(p);
    if (!t) return;
    if (t.sb) { root.setProperty('--sb', t.sb); root.setProperty('--sb-act', `color-mix(in srgb, #fff 10%, ${t.sb})`); }
    if (t.accent) root.setProperty('--accent', t.accent);
    if (t.bg) root.setProperty('--bg', t.bg);
  }
  function applyBrand(logo, text) {
    const brand = document.querySelector('.brand'); if (!brand) return;
    let box = document.getElementById('brandx');
    if (!logo && !text) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'brandx'; box.className = 'brandx'; brand.insertBefore(box, brand.querySelector('small')); }
    box.replaceChildren();
    if (logo && /^data:image\//.test(logo)) { const img = document.createElement('img'); img.src = logo; img.alt = 'Logo'; box.append(img); }
    if (text) { const s = document.createElement('span'); s.textContent = text; box.append(s); }
  }
  function applySettings() {
    let theme = null; try { const v = getSetting('web.theme'); theme = v ? JSON.parse(v) : null; } catch (e) { }
    applyTheme(theme); applyBrand(getSetting('web.logo'), getSetting('web.logo_text'));
  }

  return {
    init, replay, on: isSuper, isSuper, canPlan, planOp, tokenFor, batch, onChange: f => listeners.push(f), emit,
    insert, update, remove, removeWhere, upsert, clear, setting, userOp, userOps, refFor, tokenFor,
    pending, unsent, send, downloadFile, discardPending, clearFailed, setFolder, applySettings, getSetting, applyTheme, THEMES,
    get state() { return st; }, get report() { return report; }, get device() { return st && st.device; },
    fileName: () => (st ? fileName() : ''), payloadText: () => JSON.stringify(buildPayload(), null, 1),
    db: { tinfo, kindOf }, nowStamp,
  };
})();
