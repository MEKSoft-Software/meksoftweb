'use strict';
/* ============================================================================
   Veri kaynağı: Google Drive (OAuth, salt okunur) + yerel önbellek (IndexedDB)
   + "Dosyadan aç" yedeği + cihaz seçimi. Sunucu yoktur; veritabanı tarayıcıda açılır.
   ============================================================================ */
const CFG = Object.assign({ CLIENT_ID: '', EMAIL: '', FILE_NAME: 'kiramen_katibin.db', AUTH_FILE_NAME: 'kullanici_ayar.json', POLL_SECONDS: 30,
  // MEKSOFTDATA değişiklik dosyası (masaüstüne giden günlük): ad öneki ve Drive yazma izni.
  CHANGE_FILE_PREFIX: 'meksoft_web_degisiklik_', WRITE_SCOPE: 'https://www.googleapis.com/auth/drive' }, window.MEKSOFT_CONFIG || {});
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem('meksoft_' + k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('meksoft_' + k, v); } catch (e) { } },
  del(k) { try { localStorage.removeItem('meksoft_' + k); } catch (e) { } },
};
const IDB = {
  open() { return new Promise((res, rej) => { try { const r = indexedDB.open('meksoft', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); },
  async get(k) { try { const db = await this.open(); return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch (e) { return undefined; } },
  async set(k, v) { try { const db = await this.open(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) { } },
  async del(k) { try { const db = await this.open(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); } catch (e) { } },
};

const Source = {
  state: { mode: '', modified: null, md5: null, fileId: null, error: '', checking: false, pending: false },
  token: null, tokenExp: 0, tokenClient: null, timer: null, onUpdate: null, onStatus: null,

  /* ---------- cihaz ---------- */
  device() { return LS.get('device'); },
  applyDevice(d) { document.body.classList.toggle('mobile', d === 'phone'); document.body.classList.toggle('desktop', d !== 'phone'); },
  setDevice(d) { LS.set('device', d); this.applyDevice(d); },
  wifiOnly() { return LS.get('wifi_only') === '1'; },
  onCellular() { const c = navigator.connection; return !!(c && (c.type === 'cellular' || c.saveData)); },

  /* ---------- Google kimlik ---------- */
  loadGis() {
    return new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Google giriş kitaplığı yüklenemedi. İnternet bağlantınızı kontrol edin.'));
      document.head.append(s);
    });
  },
  async requestToken(prompt) {
    await this.loadGis();
    return new Promise((res, rej) => {
      if (!this.tokenClient) {
        this.tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: CFG.CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.readonly', callback: () => { }, error_callback: () => { },
        });
      }
      this.tokenClient.callback = r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        this.token = r.access_token; this.tokenExp = Date.now() + (Number(r.expires_in || 3600) - 90) * 1000; LS.set('connected', '1'); res(this.token);
      };
      this.tokenClient.error_callback = e => rej(new Error((e && (e.message || e.type)) || 'Google girişi tamamlanamadı.'));
      const o = { prompt: prompt === '' ? 'select_account' : prompt }; if (CFG.EMAIL) o.hint = CFG.EMAIL; this.tokenClient.requestAccessToken(o);
    });
  },
  async getToken(interactive = false) {
    const valid = () => this.token && Date.now() < this.tokenExp;
    if (valid()) return this.token;
    // Aynı anda birden fazla belirteç isteği (veritabanı + kullanıcı dosyası) birbirinin geri çağrısını ezmesin diye sıraya girer.
    while (this._tokP) { try { await this._tokP; } catch (e) { } if (valid()) return this.token; }
    this._tokP = (async () => {
      try { return await this.requestToken('none'); }
      catch (e) { if (!interactive) { const err = new Error('AUTH'); err.auth = true; throw err; } return this.requestToken(''); }
    })();
    try { return await this._tokP; } finally { this._tokP = null; }
  },
  async gfetch(url, interactive = false) {
    const go = async () => fetch(url, { headers: { Authorization: 'Bearer ' + await this.getToken(interactive) } });
    let r = await go();
    if (r.status === 401) { this.token = null; r = await go(); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) { } throw new Error(`Google Drive hatası (${r.status}) ${m}`); }
    return r;
  },

  /* ---------- Drive dosyası ---------- */
  async findFile(interactive) {
    const id = LS.get('file_id');
    const fields = 'id,name,modifiedTime,md5Checksum,size,parents';
    if (id) { try { return await (await this.gfetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=${fields}&supportsAllDrives=true`, interactive)).json(); } catch (e) { if (e.auth) throw e; LS.del('file_id'); } }
    const q = encodeURIComponent(`name='${CFG.FILE_NAME.replace(/'/g, "\\'")}' and trashed=false`);
    const j = await (await this.gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=10&fields=files(${fields})&supportsAllDrives=true&includeItemsFromAllDrives=true`, interactive)).json();
    if (!j.files || !j.files.length) throw new Error(`Google Drive'da "${CFG.FILE_NAME}" dosyası bulunamadı. Masaüstü programında "Web'e Gönder" ile dosyayı Drive klasörüne gönderin ve Drive eşitlemesinin bitmesini bekleyin.`);
    LS.set('file_id', j.files[0].id); return j.files[0];
  },
  /** Masaüstündeki "Web'e Gönder"in veritabanının YANINA yazdığı kullanici_ayar.json'u (aynı Drive klasörü) bulup metin olarak indirir.
   *  Döner: { text, meta } (unchanged(meta) doğruysa text: null). Dosya yoksa / erişilemezse hata fırlatır (e.auth: Google oturumu gerekli). */
  async fetchAuthText(interactive, unchanged) {
    const name = CFG.AUTH_FILE_NAME, db = await this.findFile(interactive);
    const parent = db.parents && db.parents[0];
    const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and trashed=false` + (parent ? ` and '${parent}' in parents` : ''));
    const j = await (await this.gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime,md5Checksum)&supportsAllDrives=true&includeItemsFromAllDrives=true`, interactive)).json();
    if (!j.files || !j.files.length) throw new Error(`Google Drive'da "${name}" dosyası bulunamadı. Masaüstü programı güncel sürümle çalışırken "Web'e Gönder"e basın ve Drive eşitlemesinin bitmesini bekleyin.`);
    const meta = j.files[0];
    if (unchanged && unchanged(meta)) return { meta, text: null };   // aynı sürüm zaten yüklü: yeniden indirme
    return { meta, text: await (await this.gfetch(`https://www.googleapis.com/drive/v3/files/${meta.id}?alt=media&supportsAllDrives=true`, interactive)).text() };
  },
  /* ---------- Drive'a yazma (yalnızca MEKSOFTDATA "Web'e Gönder") ----------
     Okuma belirteci (drive.readonly) ile yazma belirteci ayrıdır: yazma izni yalnızca değişiklik gönderilirken istenir. */
  wToken: null, wTokenExp: 0, wClient: null,
  async getWriteToken(interactive = false) {
    const valid = () => this.wToken && Date.now() < this.wTokenExp;
    if (valid()) return this.wToken;
    await this.loadGis();
    const ask = prompt => new Promise((res, rej) => {
      if (!this.wClient) this.wClient = google.accounts.oauth2.initTokenClient({ client_id: CFG.CLIENT_ID, scope: CFG.WRITE_SCOPE, callback: () => { }, error_callback: () => { } });
      this.wClient.callback = r => { if (r.error) return rej(new Error(r.error_description || r.error)); this.wToken = r.access_token; this.wTokenExp = Date.now() + (Number(r.expires_in || 3600) - 90) * 1000; LS.set('wconnected', '1'); res(this.wToken); };
      this.wClient.error_callback = e => rej(new Error((e && (e.message || e.type)) || 'Google yazma izni alınamadı.'));
      const o = { prompt }; if (CFG.EMAIL) o.hint = CFG.EMAIL; this.wClient.requestAccessToken(o);
    });
    if (LS.get('wconnected') === '1') { try { return await ask('none'); } catch (e) { if (!interactive) { const err = new Error('AUTH'); err.auth = true; throw err; } } }
    else if (!interactive) { const err = new Error('AUTH'); err.auth = true; throw err; }
    return ask('');
  },
  async driveError(r) { let m = ''; try { m = (await r.json()).error.message; } catch (e) { } const err = new Error(`Google Drive hatası (${r.status}) ${m}`.trim()); err.status = r.status; return err; },
  /** Klasör bağlantısından / kimliğinden klasörü doğrular. Döner: { id, name }. */
  async folderInfo(input, interactive = false) {
    const t = String(input || '').trim();
    const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(t) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(t) || /^([A-Za-z0-9_-]{10,})$/.exec(t);
    if (!m) throw new Error('Klasör bağlantısı ya da kimliği anlaşılamadı. Drive\'da klasörü açıp adres çubuğundaki bağlantıyı yapıştırın.');
    const j = await (await this.gfetch(`https://www.googleapis.com/drive/v3/files/${m[1]}?fields=id,name,mimeType&supportsAllDrives=true`, interactive)).json();
    if (j.mimeType !== 'application/vnd.google-apps.folder') throw new Error('Bu bağlantı bir klasöre ait değil.');
    return { id: j.id, name: j.name };
  },
  /** Değişiklik dosyasını Drive klasörüne yazar (varsa aynı dosyayı günceller). Döner: { id, folderId, name, created }. */
  async uploadFile({ name, text, folderId, fileId, interactive = true }) {
    if (!CFG.CLIENT_ID) throw new Error('Google Drive ayarlı değil (config.js içinde CLIENT_ID boş).');
    await this.getWriteToken(interactive);                                   // izin penceresi kullanıcı tıklamasının hemen ardından açılsın
    let folder = folderId;
    if (!folder) { const db = await this.findFile(interactive); folder = db.parents && db.parents[0]; }
    if (!folder) throw new Error('Veritabanı dosyasının klasörü belirlenemedi. "Drive Klasörünü Seç / Değiştir" ile klasör girin.');
    const wf = async (url, opt) => {
      const go = async () => fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + await this.getWriteToken(interactive) } });
      let r = await go(); if (r.status === 401) { this.wToken = null; r = await go(); } return r;
    };
    const fields = 'id,name,parents,modifiedTime';
    const patch = async id => wf(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&supportsAllDrives=true&fields=${fields}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: text });
    let id = fileId || null;
    if (!id) {                                                               // klasörde aynı adlı dosya var mı?
      try {
        const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and '${folder}' in parents and trashed=false`);
        const j = await (await this.gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`, interactive)).json();
        if (j.files && j.files.length) id = j.files[0].id;
      } catch (e) { /* aramak şart değil; oluşturmayı dene */ }
    }
    if (id) { const r = await patch(id); if (r.ok) { const j = await r.json(); return { id: j.id, folderId: folder, name, created: false }; } if (r.status !== 404) throw await this.driveError(r); }
    const b = 'meksoft' + Math.random().toString(16).slice(2);
    const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder], mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${b}--`;
    const r = await wf(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=${fields}`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
    if (!r.ok) throw await this.driveError(r);
    const j = await r.json(); return { id: j.id, folderId: folder, name, created: true };
  },
  async download(meta, interactive) {
    const r = await this.gfetch(`https://www.googleapis.com/drive/v3/files/${meta.id}?alt=media&supportsAllDrives=true`, interactive);
    const bytes = new Uint8Array(await r.arrayBuffer());
    const info = LocalApi.load(bytes, { name: meta.name, modified: meta.modifiedTime, source: 'Google Drive' });
    this.state.modified = meta.modifiedTime; this.state.md5 = meta.md5Checksum || null; this.state.fileId = meta.id;
    await IDB.set('db', { bytes, md5: meta.md5Checksum || null, modified: meta.modifiedTime, name: meta.name, fileId: meta.id });
    return info;
  },
  /** Drive'ı kontrol eder; değişmişse indirir. Döner: 'updated' | 'same' | 'deferred' */
  async check({ interactive = false, force = false } = {}) {
    if (this.state.checking) return 'same';
    this.state.checking = true; this.state.error = ''; this.emit();
    try {
      const meta = await this.findFile(interactive);
      const changed = force || !this.state.md5 || meta.md5Checksum !== this.state.md5 || meta.modifiedTime !== this.state.modified;
      if (!changed) { this.state.pending = false; return 'same'; }
      if (!force && !interactive && this.wifiOnly() && this.onCellular() && LocalApi.loaded) { this.state.pending = true; this.state.remote = meta; return 'deferred'; }
      await this.download(meta, interactive); this.state.pending = false; this.state.mode = 'drive';
      return 'updated';
    } catch (e) {
      this.state.error = e.auth ? 'Oturum yenilenmeli (Google ile yeniden bağlanın).' : e.message; if (e.auth) this.state.needAuth = true; throw e;
    } finally { this.state.checking = false; this.emit(); }
  },
  startPolling() {
    clearInterval(this.timer);
    this.tick = async () => {
      if (document.hidden) return;
      try {
        let r;
        if (this.handle) r = await this.checkLocal();
        else if (CFG.CLIENT_ID && this.state.mode !== 'file') r = await this.check();
        if (r === 'updated' && this.onUpdate) this.onUpdate();
      } catch (e) { }
    };
    this.timer = setInterval(this.tick, this.handle ? 5000 : Math.max(10, CFG.POLL_SECONDS) * 1000);
    if (!this.visBound) { this.visBound = true; document.addEventListener('visibilitychange', () => { if (!document.hidden && this.tick) this.tick(); }); }
  },

  /* ---------- yerel dosya (File System Access API): Chrome / Edge, bilgisayar ---------- */
  handle: null, localKey: null,
  fsa() { return typeof window.showOpenFilePicker === 'function'; },
  async pickLocal() {
    const [handle] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'SQLite veritabanı', accept: { 'application/octet-stream': ['.db', '.sqlite', '.sqlite3'] } }] });
    const r = await this.loadLocal(handle); await IDB.set('handle', handle); this.startPolling(); return r;
  },
  async loadLocal(handle) {
    const f = await handle.getFile(); const bytes = new Uint8Array(await f.arrayBuffer());
    const wal = bytes.length > 20 && bytes[18] === 2 && bytes[19] === 2;   // canlı (WAL) veritabanı mı?
    const iso = new Date(f.lastModified).toISOString();
    LocalApi.load(bytes, { name: f.name, modified: iso, source: 'Yerel dosya' });
    this.handle = handle; this.localKey = f.lastModified + ':' + f.size;
    Object.assign(this.state, { mode: 'local', modified: iso, md5: null, needPerm: false, wal, error: '', pending: false });
    await IDB.set('db', { bytes, md5: null, modified: iso, name: f.name, fileId: null });
    this.emit(); return { wal };
  },
  /** Kayıtlı dosya tanıtıcısını açılışta dener. İzin gerekiyorsa önbellekle başlar, ⟳ ile izin istenir. */
  async restoreLocal() {
    const handle = await IDB.get('handle'); if (!handle || !this.fsa()) return false;
    this.handle = handle;
    try { if ((await handle.queryPermission({ mode: 'read' })) === 'granted') { await this.loadLocal(handle); return true; } } catch (e) { }
    this.state.needPerm = true; return false;
  },
  async checkLocal({ interactive = false, force = false } = {}) {
    const h = this.handle; if (!h) return 'same';
    try {
      let perm = await h.queryPermission({ mode: 'read' });
      if (perm !== 'granted') {
        if (!interactive) { this.state.needPerm = true; this.emit(); return 'same'; }
        perm = await h.requestPermission({ mode: 'read' });
        if (perm !== 'granted') throw new Error('Dosya erişimi verilmedi.');
      }
      const f = await h.getFile();
      if (!force && this.state.mode === 'local' && this.localKey === f.lastModified + ':' + f.size) return 'same';
      await this.loadLocal(h); return 'updated';
    } catch (e) { if (interactive) { this.state.error = e.message; this.emit(); } throw e; }
  },
  async forgetLocal() { this.handle = null; this.localKey = null; await IDB.del('handle'); },
  emit() { if (this.onStatus) this.onStatus(this.state); },

  /* ---------- önbellek ve dosyadan açma ---------- */
  async loadCache() {
    const c = await IDB.get('db'); if (!c || !c.bytes) return false;
    try { LocalApi.load(c.bytes, { name: c.name, modified: c.modified, source: 'Önbellek' }); } catch (e) { await IDB.del('db'); return false; }
    this.state.modified = c.modified; this.state.md5 = c.md5; this.state.fileId = c.fileId; this.state.mode = 'cache'; return true;
  },
  async loadFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await this.forgetLocal();
    LocalApi.load(bytes, { name: file.name, modified: new Date(file.lastModified || Date.now()).toISOString(), source: 'Cihazdan açılan dosya' });
    this.state.mode = 'file'; this.state.modified = new Date(file.lastModified || Date.now()).toISOString(); this.state.md5 = null; this.emit();
  },
  async signOut() {
    try { if (this.token && window.google) google.accounts.oauth2.revoke(this.token, () => { }); } catch (e) { }
    this.token = null; this.wToken = null; LS.del('connected'); LS.del('wconnected'); LS.del('file_id'); await this.forgetLocal(); await IDB.del('db'); clearInterval(this.timer);
  },
};
