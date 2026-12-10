'use strict';
/* ============================================================================
   MEKSoft Web — Kullanıcı adı / parola girişi (masaüstü AuthStore ile uyumlu)
   ----------------------------------------------------------------------------
   Masaüstü program kullanıcıları `kullanici_ayar.json` dosyasında tutar:
     parola = PBKDF2-HMAC-SHA256(parola, tuz, yineleme)  (düz metin yoktur)
   Web sürümü bu dosyayı Google Drive'dan otomatik indirir (masaüstü "Web'e Gönder" veritabanının yanına filtrelenmiş bir
   kopyasını yazar) ya da elle seçilerek okur; aynı doğrulamayı tarayıcıda (WebCrypto) yapar.
   Web salt okunurdur: kullanıcı ekleme/silme, parola değiştirme/sıfırlama, kurtarma kodu ve
   "son giriş tarihi" ayarı masaüstünde yapılır; dosya yenilenince web yeni bilgileri okur.
   Masaüstüyle aynı kurallar: 5 hatalı denemeden sonra 30 sn, 60 sn, 120 sn ... en çok 15 dk bekleme;
   yönetici dışı kullanıcılar için "son giriş tarihi"; 10 dk işlem yapılmazsa oturum kilidi.
   NOT: Bu, istemci tarafı bir erişim kapısıdır (sunucu yoktur); veri tarayıcıda zaten bulunur.
   ============================================================================ */
const Auth = (() => {
  const FREE_ATTEMPTS = 5, MIN_PASSWORD = 6, DEFAULT_ITER = 200000, IDLE_MS = 10 * 60 * 1000;
  const enc = new TextEncoder();
  let data = null;          // { users:{key:{name,role,salt,iterations,hash,created}}, access_until, file, loaded }
  let user = null;          // { key, name, role }
  let inerted = [], locked = false, overlay = null, onAuthed = null, handle = null, idleTimer = null, lastActive = Date.now(), lastSaved = 0;
  const listeners = [];
  let lockWhy = '';
  /** İşlem günlüğüne oturum olayı yazar (audit.js yoksa / hata olursa sessizce geçer). */
  const audit = (event, detail, who) => { try { if (typeof Audit !== 'undefined') Audit.log(event, detail, { user: who }); } catch (e) { } };

  const enabled = () => !(window.MEKSOFT_CONFIG && window.MEKSOFT_CONFIG.REQUIRE_LOGIN === false);

  /* ---------- yardımcılar (masaüstü _tr_fold ile aynı) ---------- */
  const fold = t => String(t == null ? '' : t).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/[çğıöşü]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c]));
  const keyOf = name => fold(String(name || '').trim());
  const hexToBytes = hex => { const b = new Uint8Array(hex.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16); return b; };
  const bytesToHex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
  async function pbkdf2(secret, saltHex, iterations) {
    if (!(window.crypto && crypto.subtle)) throw new Error('Bu tarayıcıda güvenli doğrulama kullanılamıyor. Siteyi https:// veya http://localhost üzerinden açın.');
    const k = await crypto.subtle.importKey('raw', enc.encode(String(secret)), 'PBKDF2', false, ['deriveBits']);
    return bytesToHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex), iterations: Number(iterations) || DEFAULT_ITER }, k, 256));
  }
  const sameHex = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
  const pad = n => String(n).padStart(2, '0');

  /* ---------- depolama ---------- */
  const readJson = (k, d) => { try { const v = LS.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const writeJson = (k, v) => LS.set(k, JSON.stringify(v));
  function loadStored() { const d = readJson('auth_users', null); data = d && d.users ? d : null; }
  const hasUsers = () => !!(data && Object.keys(data.users).length);

  /** kullanici_ayar.json metnini okur; yalnızca gerekli alanları saklar (kurtarma kodu / deneme kayıtları alınmaz). */
  function ingest(text, fileName) {
    let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('Seçilen dosya geçerli bir kullanıcı dosyası (kullanici_ayar.json) değil.'); }
    if (!j || typeof j !== 'object' || typeof j.users !== 'object' || Array.isArray(j.users)) throw new Error('Seçilen dosya geçerli bir kullanıcı dosyası (kullanici_ayar.json) değil.');
    const users = {};
    for (const [k, v] of Object.entries(j.users)) {
      if (!v || typeof v.salt !== 'string' || typeof v.hash !== 'string' || !/^[0-9a-f]+$/i.test(v.salt) || v.salt.length % 2 || !/^[0-9a-f]+$/i.test(v.hash)) continue;
      users[k] = { name: String(v.name || k), role: v.role === 'admin' ? 'admin' : 'user', salt: v.salt, iterations: Number(v.iterations) || DEFAULT_ITER, hash: v.hash, created: String(v.created || '') };
    }
    if (!Object.keys(users).length) throw new Error('Bu dosyada tanımlı kullanıcı yok. Önce masaüstü programı açıp ilk kurulumda yönetici hesabını oluşturun.');
    let access = String(j.user_access_until || '').trim();
    // Web'de MEKSOFTDATA'nın yaptığı, henüz masaüstüne işlenmemiş kullanıcı değişiklikleri dosyanın üzerine uygulanır.
    for (const op of (typeof Writer !== 'undefined' && Writer.userOps ? Writer.userOps() : [])) { if (op.kind === 'user_access_until') access = String(op.value || '').trim(); else applyUserOp(users, op); }
    data = { users, access_until: access, file: fileName || 'kullanici_ayar.json', loaded: new Date().toISOString() };
    writeJson('auth_users', data);
    return data;
  }

  /* ---------- MEKSOFTDATA: kullanıcı işlemleri (ekle / sil / parola) ---------- */
  const SUPER_KEY = 'meksoftdata';
  /** Kullanıcı tablosuna bir günlük işlemini uygular (saf işlev; Writer günlüğündeki user_* işlemleri). */
  function applyUserOp(users, op) {
    const key = keyOf(op.name);
    if (op.kind === 'user_add') users[key] = { name: String(op.name), role: op.role === 'admin' ? 'admin' : 'user', salt: op.salt, iterations: Number(op.iterations) || DEFAULT_ITER, hash: op.hash, created: op.created || '' };
    else if (op.kind === 'user_set_password' && users[key]) Object.assign(users[key], { salt: op.salt, iterations: Number(op.iterations) || DEFAULT_ITER, hash: op.hash });
    else if (op.kind === 'user_delete') delete users[key];
  }
  /** Yeni bir parola için tuz + PBKDF2 özeti üretir (masaüstü AuthStore ile aynı biçim). */
  async function makeCredential(secret) {
    const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    return { salt, iterations: DEFAULT_ITER, hash: await pbkdf2(secret, salt, DEFAULT_ITER) };
  }
  /** Oturumdaki kullanıcının parolasını doğrular. */
  async function verifyCurrent(secret) {
    const rec = user && data && data.users[user.key]; if (!rec) return false;
    return sameHex(await pbkdf2(secret || '', rec.salt, rec.iterations), rec.hash);
  }
  /** İşlemi bu cihazdaki kullanıcı tablosuna da hemen yansıtır (Writer çağırır). */
  function applyLocalUserOp(op) {
    if (!data) return;
    if (op.kind === 'user_access_until') data.access_until = String(op.value || '').trim(); else applyUserOp(data.users, op);
    writeJson('auth_users', data);
  }

  /* ---------- hatalı deneme / bekleme (masaüstüyle aynı) ---------- */
  const attempts = () => readJson('auth_attempts', {});
  const lockRemaining = bucket => { const i = attempts()[bucket]; return i ? Math.max(0, Math.ceil((i.locked_until || 0) - Date.now() / 1000)) : 0; };
  function registerFailure(bucket) {
    const all = attempts(), info = all[bucket] || (all[bucket] = { fails: 0, locked_until: 0 });
    info.fails += 1;
    if (info.fails >= FREE_ATTEMPTS) info.locked_until = Date.now() / 1000 + Math.min(900, 30 * 2 ** (info.fails - FREE_ATTEMPTS));
    writeJson('auth_attempts', all); return info;
  }
  function clearFailures(bucket) { const all = attempts(); delete all[bucket]; writeJson('auth_attempts', all); }

  /** ('ok', kayıt) | ('bad', kalan_hak) | ('locked', kalan_sn) */
  async function login(username, password, retried = false) {
    const k = keyOf(username), rec = data && data.users[k], bucket = rec ? k : '*';
    const wait = lockRemaining(bucket); if (wait > 0) return ['locked', wait];
    const digest = await pbkdf2(password || '', rec ? rec.salt : '00'.repeat(16), rec ? rec.iterations : DEFAULT_ITER);   // kullanıcı yokken de aynı süre harcanır
    if (rec && sameHex(digest, rec.hash)) { clearFailures(bucket); return ['ok', rec, k]; }
    // Parola / kullanıcı masaüstünde değişmiş olabilir: Drive'daki güncel kullanıcı dosyasına bir kez bakıp aynı girişi yeniden dene.
    if (!retried && driveReady() && Date.now() - driveAt > 30000 && (await refreshDrive({ timeout: 8000 })) === 'updated') return login(username, password, true);
    const info = registerFailure(bucket), w2 = lockRemaining(bucket);
    return w2 > 0 ? ['locked', w2] : ['bad', Math.max(0, FREE_ATTEMPTS - info.fails)];
  }

  /* ---------- son giriş tarihi (yönetici dışı kullanıcılar) ---------- */
  const accessUntil = () => (data && data.access_until) || '';
  function parseAccessDate(text) { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text || '').trim()); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]); return d.getFullYear() === +m[3] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null; }
  function accessExpired(role, name) {
    const limit = accessUntil(); if (role === 'admin' || String(name || '').trim().toLowerCase() === 'meksoftdata' || !limit) return false;
    const last = parseAccessDate(limit); if (!last) return true;          // bozuk kayıt: güvenli tarafta kal
    const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) > last;
  }

  /* ---------- oturum ---------- */
  const readSession = () => { try { return JSON.parse(sessionStorage.getItem('meksoft_auth_session') || 'null'); } catch (e) { return null; } };
  const writeSession = k => { try { if (k) sessionStorage.setItem('meksoft_auth_session', JSON.stringify({ key: k, t: Date.now() })); else sessionStorage.removeItem('meksoft_auth_session'); } catch (e) { } };
  function setUser(key) {
    const rec = data.users[key]; user = { key, name: rec.name, role: rec.role }; writeSession(key); lastActive = Date.now();
    listeners.forEach(f => { try { f(user); } catch (e) { } });
  }

  /* ---------- kullanıcı dosyası seçme / yenileme ---------- */
  async function pickFile() {
    if (typeof window.showOpenFilePicker === 'function') {
      const [hd] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'MEKSoft kullanıcı dosyası', accept: { 'application/json': ['.json'] } }] });
      ingest(await (await hd.getFile()).text(), hd.name); handle = hd; await IDB.set('auth_handle', hd); return data;
    }
    return new Promise((resolve, reject) => {
      const inp = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
      inp.onchange = async () => { try { if (!inp.files[0]) return reject(Object.assign(new Error('iptal'), { name: 'AbortError' })); resolve(ingest(await inp.files[0].text(), inp.files[0].name)); } catch (e) { reject(e); } finally { inp.remove(); } };
      document.body.append(inp); inp.click();
    });
  }
  /* ---------- Google Drive'dan otomatik alma ----------
     Masaüstü "Web'e Gönder", veritabanının yanına filtrelenmiş kullanici_ayar.json dosyasını da yazar
     (kurtarma kodu özeti ve deneme kayıtları içermez). Web aynı Drive klasöründen indirir; elle dosya seçmek gerekmez. */
  let driveErr = '', driveAt = 0, driveBusy = null;
  const driveOn = () => !!(CFG.CLIENT_ID && typeof Source !== 'undefined' && Source.fetchAuthText);
  const driveReady = () => driveOn() && LS.get('connected') === '1';      // daha önce Google ile bağlanılmış (sessiz yenileme mümkün)
  const withTimeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('Zaman aşımı (Google yanıt vermedi).')), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  /** Döner: 'updated' (yeni bilgi alındı) | 'same' (Drive'daki dosya zaten yüklü) | 'fail' (nedeni driveError()). */
  function refreshDrive({ interactive = false, timeout = 0 } = {}) {
    if (!driveOn()) return Promise.resolve('fail');
    if (!interactive && !driveReady()) return Promise.resolve('fail');
    if (driveBusy) return driveBusy;
    driveBusy = (async () => {
      driveErr = ''; driveAt = Date.now();
      try {
        const sigOf = m => String(m.md5Checksum || m.modifiedTime || '');
        const job = Source.fetchAuthText(interactive, m => hasUsers() && !!data.drive_sig && data.drive_sig === sigOf(m));
        const { text, meta } = timeout ? await withTimeout(job, timeout) : await job;
        const sig = sigOf(meta);
        if (text === null) return 'same';
        ingest(text, 'Google Drive · ' + (meta.name || 'kullanici_ayar.json'));
        data.drive_sig = sig; writeJson('auth_users', data);
        if (user && !data.users[user.key]) lock('Kullanıcı hesabı artık tanımlı değil. Yeniden giriş yapın.');   // masaüstünde silinmişse
        return 'updated';
      } catch (e) {
        driveErr = e && e.auth ? 'Google oturumu gerekli. “Google ile bağlan” adımını tamamlayın.' : ((e && e.message) || 'Kullanıcı dosyası Google Drive\'dan alınamadı.');
        return 'fail';
      } finally { driveBusy = null; }
    })();
    return driveBusy;
  }

  /** Kullanıcı dosyasını yeniler: önce Google Drive (otomatik), olmazsa kayıtlı yerel dosya tanıtıcısı. true: bir kaynaktan okundu. */
  async function refresh({ interactive = false, drive = true } = {}) {
    if (drive && driveOn() && (await refreshDrive({ interactive })) !== 'fail') return true;
    return refreshHandle({ interactive });
  }
  /** Kayıtlı dosya tanıtıcısından (izin varsa sessizce, interactive ise izin isteyerek) yeniden okur. */
  async function refreshHandle({ interactive = false } = {}) {
    try {
      if (!handle) handle = await IDB.get('auth_handle'); if (!handle) return false;
      let perm = await handle.queryPermission({ mode: 'read' });
      if (perm !== 'granted' && interactive) perm = await handle.requestPermission({ mode: 'read' });
      if (perm !== 'granted') return false;
      const before = data && data.loaded; ingest(await (await handle.getFile()).text(), handle.name);
      if (user && !data.users[user.key]) lock('Kullanıcı hesabı artık tanımlı değil. Yeniden giriş yapın.');   // masaüstünde silinmişse
      return before !== (data && data.loaded);
    } catch (e) { return false; }
  }

  /* ---------- arayüz ---------- */
  function mount() {
    if (overlay) return overlay;
    overlay = h('div', { class: 'authgate', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Güvenli erişim' });
    inerted = [...document.body.children].filter(e => !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName) && !e.hasAttribute('inert'));
    inerted.forEach(e => e.setAttribute('inert', ''));          // kilitliyken arkadaki içeriğe odak / klavye erişimi olmaz
    document.body.append(overlay); document.body.classList.add('auth-locked'); return overlay;
  }
  function unmount() { if (overlay) { overlay.remove(); overlay = null; } inerted.forEach(e => e.removeAttribute('inert')); inerted = []; document.body.classList.remove('auth-locked'); }
  function card(...kids) {
    const c = h('div', { class: 'auth-card' },
      h('div', { class: 'auth-brand' }, h('span', { class: 'auth-mark' }, 'M'), h('b', {}, 'MEKSoft®'), h('small', {}, 'GÜVENLİ ERİŞİM')),
      h('div', { class: 'auth-sep' }), ...kids);
    mount().replaceChildren(c); return c;
  }
  const abortOk = e => e && e.name === 'AbortError';

  function showSetup(msg = '') {
    const m = h('div', { class: 'auth-msg', style: { display: msg ? '' : 'none' } }, msg);
    const setMsg = t => { m.textContent = t; m.style.display = t ? '' : 'none'; };
    const pick = h('button', { class: 'auth-btn', onclick: async () => {
      pick.disabled = true; setMsg('');
      try { await pickFile(); if (hasUsers()) showLogin(); } catch (e) { if (!abortOk(e)) setMsg(e.message || 'Dosya okunamadı.'); } finally { pick.disabled = false; }
    } }, 'Kullanıcı dosyasını seç (kullanici_ayar.json)');
    const viaDrive = driveOn() ? h('button', { class: 'auth-btn', onclick: async () => {
      viaDrive.disabled = true; setMsg('Google Drive\'dan alınıyor...');
      try { const r = await refreshDrive({ interactive: true }); if (r !== 'fail' && hasUsers()) showLogin(); else setMsg(driveErr || 'Kullanıcı dosyası Google Drive\'dan alınamadı.'); }
      finally { viaDrive.disabled = false; }
    } }, 'Google Drive\'dan al (otomatik)') : null;
    if (viaDrive) pick.classList.add('alt');
    card(h('h2', { class: 'auth-title' }, 'Kullanıcı bilgileri gerekli'),
      h('p', { class: 'auth-sub' }, viaDrive
        ? ['Kullanıcı adı ve parolalar masaüstü programda tanımlıdır. Masaüstünde ', h('b', {}, 'Web\'e Gönder'), ' yapıldığında kullanıcı dosyası da Google Drive\'a gönderilir; aşağıdaki düğmeyle otomatik alın. Parolalar yalnızca özetlenmiş (şifreli) biçimde bulunur.']
        : ['Kullanıcı adı ve parolalar masaüstü programda tanımlıdır. Masaüstü programın klasöründeki ', h('b', {}, 'kullanici_ayar.json'), ' dosyasını bir kez seçin; parolalar bu dosyada yalnızca özetlenmiş (şifreli) biçimde bulunur ve cihazınızdan dışarı gönderilmez.']),
      m, ...(viaDrive ? [viaDrive] : []), pick,
      h('small', { class: 'auth-hint' }, viaDrive
        ? 'Drive\'da dosya yoksa masaüstü programı güncelleyip “Web\'e Gönder”e basın; ya da kullanici_ayar.json dosyasını elle seçin.'
        : 'Kullanıcı eklemek, parola değiştirmek veya sıfırlamak masaüstü programda yapılır; sonra bu dosyayı yeniden seçmeniz yeterlidir.'));
  }

  function showLogin(initialMsg = '', initialMsgClass = '') {
    const last = LS.get('auth_last_user', '') || '';
    const userIn = h('input', { type: 'text', class: 'auth-input', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', value: last });
    const pwIn = h('input', { type: 'password', class: 'auth-input', autocomplete: 'current-password' });
    const showCb = h('input', { type: 'checkbox', onchange: () => { pwIn.type = showCb.checked ? 'text' : 'password'; } });
    const msg = h('div', { class: 'auth-msg ' + initialMsgClass, style: { display: initialMsg ? '' : 'none' } }, initialMsg);
    const setMsg = (t, cls = '') => { msg.className = 'auth-msg ' + cls; msg.style.display = t ? '' : 'none'; msg.textContent = t; };
    const btn = h('button', { class: 'auth-btn', type: 'button' }, 'Giriş Yap');
    let timer = null;
    const countdown = s => {
      clearTimeout(timer);
      if (s <= 0) { btn.disabled = false; setMsg(''); return; }
      btn.disabled = true; setMsg(`Çok fazla hatalı deneme. ${s} sn sonra tekrar deneyin.`);
      timer = setTimeout(() => countdown(s - 1), 1000);
    };
    const submit = async () => {
      if (btn.disabled) return;
      const name = userIn.value.trim();
      if (!name || !pwIn.value) { setMsg('Kullanıcı adı ve parolayı girin.'); return; }
      btn.disabled = true; setMsg('');
      let res; try { res = await login(name, pwIn.value); } catch (e) { btn.disabled = false; setMsg(e.message || 'Doğrulama yapılamadı.'); return; }
      const [status, info, k] = res;
      if (status === 'ok') {
        if (accessExpired(info.role, info.name)) { audit('GİRİŞ BAŞARISIZ', 'Kullanım süresi sona ermiş', name); pwIn.value = ''; btn.disabled = false; setMsg('Programın kullanım süresi sona erdi !\nLütfen yöneticinize başvurun.', 'center'); return; }
        LS.set('auth_last_user', info.name); audit(locked ? 'OTURUM AÇILDI' : 'GİRİŞ', locked ? 'Kilit ekranından giriş yapıldı' : 'Web sürümüne giriş yapıldı', info.name); locked = false; setUser(k); unmount(); startIdle();
        const cb = onAuthed; onAuthed = null; cb && cb(user); return;
      }
      pwIn.value = ''; btn.disabled = false;
      if (status === 'locked') { audit('GİRİŞ BAŞARISIZ', 'Çok fazla hatalı deneme: geçici kilit', name); countdown(info); } else { audit('GİRİŞ BAŞARISIZ', 'Kullanıcı adı veya parola hatalı', name); setMsg(`Kullanıcı adı veya parola hatalı. Kalan deneme hakkı: ${info}`); pwIn.focus(); }
    };
    btn.onclick = submit;
    [userIn, pwIn].forEach(e => e.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } }));
    const forgot = h('a', { href: '#', class: 'auth-link', onclick: ev => { ev.preventDefault(); clearTimeout(timer); showForgot(); } }, 'Parolamı Unuttum');
    const refreshLink = h('a', { href: '#', class: 'auth-link small', onclick: async ev => {
      ev.preventDefault();
      try {
        if (!(await refresh({ interactive: true }))) { if (driveErr) setMsg(driveErr + '\nDosyayı elle seçebilirsiniz.'); await pickFile(); }
        setMsg('Kullanıcı bilgileri yenilendi.', 'ok');
      } catch (e) { if (!abortOk(e)) setMsg(e.message || 'Dosya okunamadı.'); }
    } }, driveOn() ? 'Kullanıcı bilgilerini yenile (Google Drive)' : 'Kullanıcı dosyasını yenile / değiştir');
    const exit = h('button', { class: 'auth-btn exit', type: 'button', onclick: () => { clearTimeout(timer); showSignedOut(); } }, 'Çıkış');
    card(h('label', { class: 'auth-lbl' }, 'Kullanıcı adı'), userIn,
      h('label', { class: 'auth-lbl' }, 'Parola'), pwIn,
      h('label', { class: 'auth-show' }, showCb, 'Parolayı göster'), msg, btn,
      h('div', { class: 'auth-links' }, forgot, refreshLink), exit);
    const wait = lockRemaining(keyOf(last)); if (last && wait > 0) countdown(wait);
    setTimeout(() => (last ? pwIn : userIn).focus(), 60);
  }

  function showForgot() {
    card(h('h2', { class: 'auth-title' }, 'Parolamı unuttum'),
      h('p', { class: 'auth-sub' }, 'Parola sıfırlama kurtarma kodu gerektirir ve masaüstü programda yapılır: giriş ekranında ', h('b', {}, 'Parolamı Unuttum'), ' bağlantısına tıklayın, kurtarma kodunu ve yeni parolanızı girin.'),
      h('p', { class: 'auth-sub' }, 'Ardından buraya dönüp ', h('b', {}, '“Kullanıcı dosyasını yenile / değiştir”'), ' bağlantısıyla güncel kullanici_ayar.json dosyasını seçin.'),
      h('button', { class: 'auth-btn', onclick: () => showLogin() }, 'Giriş ekranına dön'));
  }

  function showSignedOut() {
    audit('ÇIKIŞ', 'Giriş ekranından çıkış yapıldı', (user && user.name) || '');
    try { window.close(); } catch (e) { }
    card(h('h2', { class: 'auth-title' }, 'Oturum kapatıldı'),
      h('p', { class: 'auth-sub' }, 'Bu sekmeyi kapatabilirsiniz. Verileriniz görüntülenmiyor.'),
      h('button', { class: 'auth-btn', onclick: () => showLogin() }, 'Yeniden giriş yap'));
  }

  /* ---------- kilit / boşta kilidi ---------- */
  function lock(reason = '') {
    if (!enabled() || locked || !hasUsers()) return;
    audit('OTURUM KİLİDİ', lockWhy || reason || 'Oturum kullanıcı tarafından kilitlendi'); lockWhy = '';
    locked = true; writeSession(null);
    try { document.activeElement && document.activeElement.blur(); } catch (e) { }
    onAuthed = () => { };
    showLogin(reason);
  }
  function startIdle() {
    clearInterval(idleTimer);
    if (!startIdle.bound) {
      startIdle.bound = true;
      const touch = () => { lastActive = Date.now(); if (user && !locked && lastActive - lastSaved > 15000) { lastSaved = lastActive; writeSession(user.key); } };
      for (const ev of ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel', 'scroll', 'pointerdown']) document.addEventListener(ev, touch, { passive: true, capture: true });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      // Masaüstünde eklenen / silinen kullanıcılar ve değişen parolalar, 5 dakikada bir Drive'dan sessizce alınır
      // (yalnızca Google belirteci geçerliyse; açılır pencere tetiklemez).
      setInterval(() => { if (enabled() && driveReady() && !document.hidden && Source.token && Date.now() < Source.tokenExp) refreshDrive(); }, 5 * 60 * 1000);
    }
    idleTimer = setInterval(check, 5000);
  }
  function check() { if (enabled() && user && !locked && Date.now() - lastActive >= IDLE_MS) { lockWhy = 'Hareketsizlik nedeniyle oturum otomatik kilitlendi'; lock(); } }

  /* ---------- açılış ---------- */
  async function ensure() {
    if (!enabled()) { user = { key: '', name: '', role: 'admin' }; return user; }
    loadStored(); await refresh({ drive: false });
    // Drive'dan güncel kullanıcı dosyası: kayıtlı kullanıcı varsa arka planda (giriş ekranı beklemez), yoksa kısa süre beklenir.
    if (hasUsers()) refreshDrive({ timeout: 15000 }); else if (driveReady()) await refreshDrive({ timeout: 8000 });
    const s = readSession();
    if (s && data && data.users[s.key] && Date.now() - s.t < IDLE_MS && !accessExpired(data.users[s.key].role, data.users[s.key].name)) { setUser(s.key); startIdle(); return user; }
    return new Promise(resolve => { onAuthed = resolve; hasUsers() ? showLogin() : showSetup(); });
  }
  async function forget() { data = null; user = null; handle = null; ['auth_users', 'auth_attempts', 'auth_last_user'].forEach(k => LS.del(k)); await IDB.del('auth_handle'); writeSession(null); }

  return {
    enabled, ensure, lock, refresh, refreshDrive, driveError: () => driveErr, pickFile, forget, MIN_PASSWORD,
    onUser(f) { listeners.push(f); if (user) f(user); },
    get user() { return user; },
    isSuper: () => !!(user && user.key === SUPER_KEY),          // MEKSOFTDATA: yönetici yetkilerinin üstünde, web'de kayıt yazabilen tek kullanıcı
    isAdmin: () => !!(user && (user.role === 'admin' || user.key === SUPER_KEY)),
    keyOf, makeCredential, verifyCurrent, applyLocalUserOp,
    isMainAdmin: () => !!(user && user.role === 'admin' && String(user.name || '').trim().toLowerCase() === 'admin'),
    users: () => data ? Object.entries(data.users).sort(([a], [b]) => a < b ? -1 : 1).map(([key, v]) => ({ key, name: v.name, role: v.role, created: v.created })) : [],
    accessUntil, parseAccessDate, fileInfo: () => data ? { file: data.file, loaded: data.loaded } : null,
    _test: { fold, keyOf, pbkdf2, ingest, login },
  };
})();
