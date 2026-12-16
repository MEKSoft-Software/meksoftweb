'use strict';
/* ============ Sayfalar: Genel Bakış, Gelir, Gider, Nakit Kasa, Cari, Banka, Hatırlatmalar ============ */
const Pages = {};
const READONLY = "(web'de salt okunur)";
function titlebar(title, sub, ...ctrl) {
  return h('div', { class: 'titlebar' }, h('h1', {}, title), sub ? h('span', { class: 'sub' }, sub) : '', h('span', { class: 'grow' }), ...ctrl);
}
function roMenu(items) { return items.map(l => ({ label: `${l} ${READONLY}`, disabled: true })); }
function selSummaryOf(rows, ft = 'tl', fu = 'usd', fe = 'eur') {
  return App.selText(rows.length, sum(rows, r => r[ft]), sum(rows, r => r[fu]), sum(rows, r => r[fe]));
}
const sgn = v => (v < 0 ? 'neg' : '');

/* ---- Gelir / Gider kayıt alanları -> sütunlar ---- */
function txColumns(fields) {
  const W = { date: 96, source: 110, type: 100, collection_status: 120, infak_type: 130, expense_type1: 130, expense_type2: 130, plate: 90, unit: 130, district_person_task: 150, budget_class: 140, person_name: 170, description: 300 };
  return fields.map(f => {
    if (f.key === 'date') return { key: 'date', label: f.label, type: 'date', width: 100, get: r => r.date_iso, fmt: r => dd(r.date_iso) };
    const m = /^amount_(tl|usd|eur)$/.exec(f.key);
    if (m) return { key: f.key, label: f.label, type: 'num', align: 'r', width: 118, get: r => r[m[1]], fmt: r => (String(r[f.key] ?? '').trim() ? fmt(r[m[1]]) : '') };
    return { key: f.key, label: f.label, width: W[f.key] || 130 };
  });
}
function openTxDetail(kind, row, fields) {
  const pairs = fields.map(f => {
    const m = /^amount_(tl|usd|eur)$/.exec(f.key);
    return [f.label, f.key === 'date' ? dd(row.date_iso) : m ? fmtOpt(row[m[1]]) : row[f.key]];
  });
  let w;
  const foot = row.id == null || !Edit.on() ? [] : [h('button', { class: 'btn', onclick: () => { w.close(); Edit.editTxById(kind, row.id); } }, 'Düzenle'), h('button', { class: 'btn danger', onclick: () => { w.close(); Edit.guard(() => Edit.deleteTx(kind, Edit.rawRow(kind, row.id)))(); } }, 'Sil')];
  w = openRecordWindow(`${kind === 'income' ? 'Gelir' : 'Gider'} Kaydı - Detay${row.id ? ' #' + row.id : ''}`, pairs, foot);
  return w;
}
function txPage(host, kind) {
  const isInc = kind === 'income', label = isInc ? 'Gelirler' : 'Giderler';
  const info = h('span', { class: 'summary' }, ''), q = h('div');
  const bar = h('div', { class: 'titlebar ' + (isInc ? 'income-bar' : 'expense-bar') });
  host.append(bar);
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } });
  host.append(body);
  body.append(h('div', { class: 'muted' }, 'Yükleniyor...'));
  App.data(kind).then(d => {
    const fields = d.fields, cols = txColumns(fields); let all = d.rows, query = '';
    const keys = fields.map(f => f.key).filter(k => !k.startsWith('amount_'));
    const t = new DataTable({
      columns: cols, numbering: true, theme: isInc ? 'income' : 'exp', rowId: r => r.id, rows: all,
      defaultSort: { key: 'date', dir: -1 },
      totalRow: rows => ({ date: 'GENEL TOPLAM', amount_tl: fmt(sum(rows, r => r.tl)), amount_usd: fmt(sum(rows, r => r.usd)), amount_eur: fmt(sum(rows, r => r.eur)) }),
      showTotal: tb => tb.isFiltered() || !!query,
      onSelect: (rows, tb) => { App.setSelection(rows.length ? selSummaryOf(rows) : selSummaryOf(tb.getView().length && (tb.isFiltered() || query) ? tb.getView() : [])); },
      onView: tb => { info.textContent = `${tb.getView().length} kayıt | TL: ${fmt(sum(tb.getView(), r => r.tl))} | USD: ${fmt(sum(tb.getView(), r => r.usd))} | EURO: ${fmt(sum(tb.getView(), r => r.eur))}`; },
      onDblClick: r => openTxDetail(kind, r, fields),
      onContext: (rows, e, r) => [{ label: 'Detay / Görüntüle (çift tık)', onClick: () => openTxDetail(kind, r, fields) }, '-', ...Edit.txMenu(kind, r, rows, { bulk: true })],
    });
    const s = searchBox(v => { query = v; t.setRows(v ? all.filter(r => rowMatches(r, v, keys)) : all); });
    const colBox = h('div', { class: 'hidden', style: { padding: '6px 8px', background: '#fff', border: '1px solid var(--line)', borderRadius: '6px' } }, colChecks(t));
    const tog = h('button', { class: 'btn light', onclick: () => colBox.classList.toggle('hidden') }, 'Sütunlar');
    const csvB = h('button', { class: 'btn', onclick: () => t.exportExcel(`${label}.xlsx`) }, 'Excel');
    const pdfB = h('button', { class: 'btn dark', onclick: () => t.print(label, `${t.getView().length} kayıt`) }, 'PDF Yazdır');
    const clr = h('button', { class: 'btn ghost', onclick: () => { s.value = ''; query = ''; t.clearFilters(); t.setRows(all); } }, 'Filtreleri Temizle');
    const one = () => t.getSelected()[0] || null;
    const ro = [Edit.toolBtn(kind === 'income' ? 'Tüm Gelirleri İlişkilendir' : 'Tüm Giderleri İlişkilendir', () => Edit.bulkLinkAccounts(kind)),
      Edit.toolBtn('Yeni Kayıt', () => Edit.editTx(kind, null), { cls: 'save' }),
      Edit.toolBtn('Düzenle', r => Edit.editTxById(kind, r.id), { needsSel: one }),
      Edit.toolBtn('Sil', r => Edit.deleteTx(kind, Edit.rawRow(kind, r.id)), { cls: 'danger', needsSel: one })];
    bar.replaceChildren(h('h1', {}, label), info, s, tog, csvB, pdfB, clr, ...ro);
    body.replaceChildren(colBox, t.host);
    App.setSelection(selSummaryOf([]));
  }).catch(e => body.replaceChildren(h('div', { class: 'note' }, e.message)));
}
Pages.income = host => txPage(host, 'income');
Pages.expense = host => txPage(host, 'expense');

/* ---- Genel Bakış ---- */
Pages.dashboard = async host => {
  host.append(titlebar('Genel Bakış', 'Gelir, gider ve bekleyen hatırlatmalar'));
  const d = await App.api('/api/dashboard');
  const mk = (title, color, gl, lines, pageId) => h('div', { class: 'card dashboard-nav-card', title: typeof pageId === 'function' ? 'Net Bakiye ayrıntısı için çift tıklayın' : 'İlgili bölüme gitmek için çift tıklayın', ondblclick: () => (typeof pageId === 'function' ? pageId() : go(pageId)) }, h('div', { class: 'bar', style: { background: color } }), h('div', { class: 'in' }, h('div', { class: 'ch' }, h('span', { class: 'gl', style: { background: color + '22', color } }, gl), title), h('div', { class: 'val', style: { color } }, lines.join('\n'))));
  const L = (o, f) => [`TL    : ${fmt(f(o.TL))}`, `USD   : ${fmt(f(o.USD))}`, `EURO  : ${fmt(f(o.EURO))}`];
  const T = d.totals, P = d.pending.totals;
  host.append(h('div', { class: 'cards' },
    mk('TOPLAM GELİR', '#15803d', '+', L(T, x => x.income), 'income'),
    mk('TOPLAM GİDER', '#be123c', '−', L(T, x => x.expense), 'expense'),
    mk('NET BAKİYE', '#2563eb', '=', L(T, x => x.net), () => openNetDistribution()),
    mk('BEKLEYEN HATIRLATMALAR', '#ea580c', '!', [`Adet : ${d.pending.count}`, `TL   : ${fmt(P.TL)}`, `USD  : ${fmt(P.USD)} / EURO: ${fmt(P.EURO)}`], 'reminders')));
  const split = h('div', { class: 'split' });
  const rt = new DataTable({
    rows: d.recent, rowId: r => r.kind + (r.id ?? '') + r.__i, hideFoot: false,
    rowClass: r => r.kind === 'Gelir' ? 'inc' : 'exp',   // "+" satırı yeşil, "-" satırı kırmızı yazı
    columns: [
      { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date_iso, fmt: r => dd(r.date_iso) },
      { key: 'kind', label: '+ -', width: 56, align: 'c', fmt: r => r.kind === 'Gelir' ? '+' : '-', cls: r => r.kind === 'Gelir' ? 'inc' : 'exp' },
      { key: 'person_name', label: 'AD, SOYAD', width: 160 },
      { key: 'description', label: 'AÇIKLAMA', width: 240 },
      { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 100, fmt: r => fmtOpt(r.tl) },
      { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 90, fmt: r => fmtOpt(r.usd) },
      { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 90, fmt: r => fmtOpt(r.eur) }],
    onSelect: rows => App.setSelection(selSummaryOf(rows)),
    onDblClick: r => openRecordWindow('Hareket Detayı', [['Tarih', dd(r.date_iso)], ['Tür', r.kind], ['Ad, Soyad', r.person_name || ''], ['Açıklama', r.description], ['TL', fmtOpt(r.tl)], ['USD', fmtOpt(r.usd)], ['EURO', fmtOpt(r.eur)]], r.id == null || !Edit.on() ? [] : [h('button', { class: 'btn', onclick: () => Edit.editTxById(r.kind === 'Gelir' ? 'income' : 'expense', r.id) }, 'Düzenle')]),
    onContext: (rows, e, r) => Edit.txMenu(null, r),
  });
  rt.host.classList.add('dashboard-recent');
  const rem = new DataTable({
    rows: d.reminders, rowId: r => r.id,
    columns: [
      { key: 'due_date', label: 'VADE', type: 'date', width: 96, align: 'c', get: r => r.due_date, fmt: r => dd(r.due_date), cls: r => remClass(r) },
      { key: 'direction', label: 'YÖN', width: 90, align: 'c' }, { key: 'party', label: 'CARİ', width: 160, align: 'c' }, { key: 'description', label: 'AÇIKLAMA', width: 220 },
      { key: 'amount', label: 'TUTAR', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.amount) }, { key: 'currency', label: 'PB', width: 60 }],
    onSelect: rows => App.setSelection(rows.length ? App.selText(rows.length, ...['TL', 'USD', 'EURO'].map(c => sum(rows, r => r.currency === c ? r.amount : 0))) : App.selText(0, 0, 0, 0)),
    onDblClick: r => openReminder(r), onContext: (rows, e, r) => Edit.menus.reminder(r, rows),
  });
  rem.host.classList.add('dashboard-reminders');
  split.append(h('div', { class: 'box dashboard-recent-box' }, h('h3', {}, 'Son Hareketler'), rt.host), h('div', { class: 'box dashboard-reminders-box' }, h('h3', {}, 'Yaklaşan Hatırlatmalar'), rem.host));
  host.append(split);
};

/* ---- Net Bakiye kartı (çift tıklama): Net TL dağılımı. Masaüstü show_net_balance_distribution karşılığı.
   "Hareket Dağılımı" düğmesi eski Net Bakiye penceresini (openNetBalance) açar. Bir satıra çift tıklayınca o kaleme giren
   kayıtlar "TİP Hareketleri (Gelir ve Gider) - <kalem>" penceresinde listelenir (masaüstü show_net_balance_type_movements). ---- */
let netDistWin = null;
async function openNetDistribution() {
  if (netDistWin && Win.stack.includes(netDistWin)) { if (netDistWin._refresh) netDistWin._refresh(); return; }
  const title = 'Net Bakiye - Net TL Dağılımı';
  const st = { items: [], fx: [], net: 0 };
  const z = v => (Math.abs(v) < 0.005 ? 0 : v);
  const load = async () => {
    const d = await App.api('/api/net-balance/distribution');
    st.items = d.items.map(i => ({ ...i, amount: z(i.amount) })); st.fx = (d.fx || []).map(i => ({ ...i, amount: z(i.amount) }));
    st.net = st.items.reduce((a, i) => a + i.amount, 0);
  };
  try { await load(); } catch (e) { toast(e.message); return; }
  const cls = v => (v === 0 ? 'nbd-zero' : v > 0 ? 'nbd-pos' : 'nbd-neg');
  const share = v => (Math.abs(st.net) < 0.005 ? '' : '%' + ((v / st.net) * 100).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const selected = new Set(); let focusKey = '', anchorKey = '';
  const netEl = h('div', { class: 'nbd-net' }), sumEl = h('span', { class: 'nbd-selsum' }), tbody = h('tbody');
  const tbl = h('table', { class: 'nbd-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Kalem'), h('th', { class: 'c' }, 'Kayıt'), h('th', { class: 'r' }, 'Tutar (TL)'), h('th', { class: 'r' }, 'Net payı'))), tbody);
  const scroll = h('div', { class: 'nbd-scroll', tabindex: '0' }, tbl);
  const orderKeys = () => [...st.items, ...st.fx].map(i => i.key);
  const updateSum = () => {
    const keys = st.items.filter(i => selected.has(i.key));
    if (!keys.length) { sumEl.textContent = ''; return; }
    const total = z(keys.reduce((a, i) => a + i.amount, 0));
    sumEl.textContent = `Seçili ${keys.length} satır toplamı: ${fmt(total)} TL`; sumEl.className = 'nbd-selsum ' + cls(total);
  };
  const paintSel = () => { tbody.querySelectorAll('tr[data-k]').forEach(tr => tr.classList.toggle('nbd-sel', selected.has(tr.dataset.k))); updateSum(); };
  const pick = (key, e) => {
    const keys = orderKeys();
    if (e.shiftKey && anchorKey && keys.includes(anchorKey)) {
      const a = keys.indexOf(anchorKey), b = keys.indexOf(key); selected.clear(); keys.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(k => selected.add(k));
    } else if (e.ctrlKey || e.metaKey) { selected.has(key) ? selected.delete(key) : selected.add(key); anchorKey = key; }
    else { selected.clear(); selected.add(key); anchorKey = key; }
    focusKey = key; paintSel();
  };
  const mkRow = (i, fxCur) => h('tr', { class: cls(i.amount) + ' nbd-row', 'data-k': i.key, title: 'TİP hareketleri için çift tıklayın',
    onclick: e => pick(i.key, e), ondblclick: () => openRow(i.key) },
    h('td', {}, i.label), h('td', { class: 'c' }, String(i.count)), h('td', { class: 'r' }, fmt(i.amount)), h('td', { class: 'r' }, fxCur ? '' : share(i.amount)));
  const draw = () => {
    netEl.textContent = `Elde bulunan Net TL: ${fmt(st.net)} TL`; netEl.className = 'nbd-net ' + (st.net >= 0 ? 'nbd-pos' : 'nbd-neg');
    const cnt = st.items.reduce((a, i) => a + i.count, 0);
    tbody.replaceChildren(...st.items.map(i => mkRow(i, false)),
      h('tr', { class: 'nbd-total' }, h('td', {}, 'NET TL (TOPLAM)'), h('td', { class: 'c' }, String(cnt)), h('td', { class: 'r' }, fmt(st.net)), h('td', { class: 'r' }, Math.abs(st.net) < 0.005 ? '' : '%100,0')),
      h('tr', { class: 'nbd-fxhead' }, h('td', { colspan: '4' }, 'DÖVİZ BAKİYELERİ')),
      ...st.fx.map(i => mkRow(i, true)));
    for (const k of [...selected]) if (!orderKeys().includes(k)) selected.delete(k);
    paintSel();
  };
  const refresh = async () => { try { await load(); draw(); } catch (e) { /* eski görünüm korunur */ } };
  async function openRow(key) {
    await refresh();   // güncel veriyle yeniden hesapla (durum değişmiş olabilir)
    const it = [...st.items, ...st.fx].find(i => i.key === key); if (!it) return;
    // Masaüstü open_selected_movements: Şahıs ve Bankalar da ki Para kalemleri önce hesap dağılımı penceresini açar;
    // "Cari Hareketler" düğmesi o kaleme giren kayıtları (TİP Hareketleri) açar.
    if (key === 'sahis') openSahisBalances(it.label, key);
    else if (key === 'banka') openBankMoneyDistribution(it.label, key);
    else openNetBalanceType(it.label, { dist: key });
  }
  scroll.addEventListener('keydown', e => {
    const keys = orderKeys(); if (!keys.length) return; const cur = keys.indexOf(focusKey);
    if (e.key === 'Enter') { e.preventDefault(); if (focusKey) openRow(focusKey); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const nk = keys[Math.max(0, Math.min(keys.length - 1, (cur < 0 ? 0 : cur + (e.key === 'ArrowDown' ? 1 : -1))))]; pick(nk, e); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); keys.forEach(k => selected.add(k)); paintSel(); }
  });
  draw();
  const body = h('div', { class: 'nbdwin' }, h('div', { class: 'nb-title' }, title), netEl, scroll);
  netDistWin = Win.open({ title, width: 645, height: 610, body,
    foot: [h('button', { class: 'btn primary', onclick: () => openNetBalance() }, 'Hareket Dağılımı'), sumEl, h('button', { class: 'btn', onclick: () => netDistWin.close() }, 'Kapat')] });
  netDistWin._refresh = refresh;
  setTimeout(() => scroll.focus({ preventScroll: true }), 0);
}

/* ---- Şahıs Banka Hs. - Hesapların Dağılımı: adı "Şahıs" ile başlayan hesapların kalan bakiyeleri (masaüstü show_sahis_account_balances) ---- */
async function openSahisBalances(movTitle, distKey) {
  const title = 'Şahıs Banka Hs. - Hesapların Dağılımı';
  let d; try { d = await App.api('/api/net-balance/sahis-accounts'); } catch (e) { toast(e.message); return; }
  const z = v => (Math.abs(v) < 0.005 ? 0 : v), cls = v => (v === 0 ? 'nbd-zero' : v > 0 ? 'nbd-pos' : 'nbd-neg');
  const sums = new Map(); d.rows.forEach(r => sums.set(r.currency, (sums.get(r.currency) || 0) + z(r.balance)));
  const rows = d.rows.map(r => h('tr', { class: cls(z(r.balance)) }, h('td', {}, r.name), h('td', {}, r.number), h('td', { class: 'c' }, r.currency), h('td', { class: 'r' }, fmt(z(r.balance)))));
  if (!d.rows.length) rows.push(h('tr', {}, h('td', { colspan: '4' }, 'Şahıs hesabı bulunamadı')));
  else sums.forEach((t, cur) => rows.push(h('tr', { class: 'nbd-sahis-total' }, h('td', {}, sums.size === 1 ? `TOPLAM (${d.rows.length} hesap)` : 'TOPLAM'), h('td', {}, ''), h('td', { class: 'c' }, cur), h('td', { class: 'r' }, fmt(z(t))))));
  const tbl = h('table', { class: 'nbd-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Hesap adı'), h('th', {}, 'Hesap No / IBAN'), h('th', { class: 'c' }, 'Para birimi'), h('th', { class: 'r' }, 'Kalan bakiye'))), h('tbody', {}, ...rows));
  let w;
  w = Win.open({ title, width: 640, height: 440, body: h('div', { class: 'nbdwin' }, h('div', { class: 'nb-title' }, 'Şahıs Hesaplarında Kalan Bakiyeler'), h('div', { class: 'nbd-scroll' }, tbl)),
    foot: [...(distKey ? [h('button', { class: 'btn primary', onclick: () => openNetBalanceType(movTitle, { dist: distKey }) }, 'Cari Hareketler')] : []), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

/* ---- Bankalar da ki Para - Hesapların Dağılımı: kalemin Tutar (TL) bilgisini hesaplara göre dağıtır (masaüstü show_bank_money_distribution) ---- */
async function openBankMoneyDistribution(movTitle, distKey) {
  const title = 'Bankalar da ki Para - Hesapların Dağılımı';
  let d; try { d = await App.api('/api/net-balance/bank-accounts'); } catch (e) { toast(e.message); return; }
  const z = v => (Math.abs(v) < 0.005 ? 0 : v), cls = v => (v === 0 ? 'nbd-zero' : v > 0 ? 'nbd-pos' : 'nbd-neg');
  const grand = z(d.rows.reduce((a, r) => a + r.amount, 0)), cnt = d.rows.reduce((a, r) => a + r.count, 0);
  const share = v => (Math.abs(grand) < 0.005 ? '' : '%' + ((v / grand) * 100).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const rows = d.rows.map(r => h('tr', { class: cls(z(r.amount)) }, h('td', {}, r.name), h('td', {}, r.number), h('td', { class: 'c' }, String(r.count)), h('td', { class: 'r' }, fmt(z(r.amount))), h('td', { class: 'r' }, share(z(r.amount)))));
  if (!d.rows.length) rows.push(h('tr', {}, h('td', { colspan: '5' }, 'Kayıt bulunamadı')));
  else rows.push(h('tr', { class: 'nbd-sahis-total' }, h('td', {}, 'TOPLAM'), h('td', {}, ''), h('td', { class: 'c' }, String(cnt)), h('td', { class: 'r' }, fmt(grand)), h('td', { class: 'r' }, Math.abs(grand) < 0.005 ? '' : '%100,0')));
  const tbl = h('table', { class: 'nbd-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Hesap adı'), h('th', {}, 'Hesap No / IBAN'), h('th', { class: 'c' }, 'Kayıt'), h('th', { class: 'r' }, 'Tutar (TL)'), h('th', { class: 'r' }, 'Payı'))), h('tbody', {}, ...rows));
  let w;
  w = Win.open({ title, width: 700, height: 440, body: h('div', { class: 'nbdwin' }, h('div', { class: 'nb-title' }, 'Bankalar da ki Para - Tutar (TL) Dağılımı'), h('div', { class: 'nbd-scroll' }, tbl)),
    foot: [h('button', { class: 'btn primary', onclick: () => openNetBalanceType(movTitle, { dist: distKey }) }, 'Cari Hareketler'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

/* ---- Net Bakiye penceresi: masaüstü show_net_balance_breakdown + show_net_balance_type_movements karşılığı ---- */
const NB_COLORS = { inc: '#e4f4e8', exp: '#fbe7e7', net: '#e5efff' };
const r2 = v => Number((Number(v) || 0).toFixed(2));

async function openNetBalance() {
  const title = 'Net Bakiye - Gelir ve Giderlerin Kaynak Dağılımı';
  let d; try { d = await App.api('/api/net-balance'); } catch (e) { toast(e.message); return; }
  const CUR = [['tl', 'TL'], ['usd', 'USD'], ['eur', 'EURO']];
  const rows = d.rows.map(r => { const o = { type: r.type }; CUR.forEach(([k], i) => { o['inc_' + k] = r.income[i]; o['exp_' + k] = r.expense[i]; o['net_' + k] = r.income[i] - r.expense[i]; }); return o; });
  let activeCol = 0, t;
  const cols = [{ key: 'type', label: 'TİP', width: 190 }];
  CUR.forEach(([k, lbl]) => [['inc', 'Gelir'], ['exp', 'Gider'], ['net', 'Net']].forEach(([p, nm]) => {
    const key = p + '_' + k, idx = cols.length;
    cols.push({ key, label: `${nm} ${lbl}`, type: 'num', align: 'r', width: 125, fmt: r => fmt(r[key]),
      cls: r => ((p === 'inc' ? 'nb-inc' : p === 'exp' ? 'nb-exp' : (k === 'tl' ? 'nb-net' : '')) + (t && t.sel.has(t.rid(r)) && activeCol === idx ? ' activecell' : '')) });
  }));
  cols[0].cls = r => (t && t.sel.has(t.rid(r)) && activeCol === 0 ? 'activecell' : '');
  const count = h('span', { style: { fontWeight: 700 } });
  t = new DataTable({
    rows, rowId: r => r.type, columns: cols, wide: true, multi: false, stripe: true,
    totalRow: view => {
      const o = { type: 'GENEL TOPLAM' };
      CUR.forEach(([k]) => { const i = sum(view, r => r2(r['inc_' + k])), e = sum(view, r => r2(r['exp_' + k])); o['inc_' + k] = fmt(i); o['exp_' + k] = fmt(e); o['net_' + k] = fmt(i - e); });
      return o;
    },
    onView: tb => { count.textContent = `Toplam Hareket Kaynağı : ${tb.getView().length}`; },
    onDblClick: r => openNetBalanceType(r.type),
  });
  t.host.classList.add('nb-table');
  /* Hücre vurgusu: tıklanan hücre koyu mavi, satırın geri kalanı açık mavi; ← → ↑ ↓ Home End PgUp PgDn ile gezinme */
  const markCell = () => { t.tbody.querySelectorAll('td.activecell').forEach(td => td.classList.remove('activecell')); const tr_ = t.tbody.querySelector('tr.sel'); if (tr_ && tr_.children[activeCol]) tr_.children[activeCol].classList.add('activecell'); };
  t.tbody.addEventListener('click', e => { const td = e.target.closest('td'); if (!td || !td.closest('tr[data-i]')) return; activeCol = td.cellIndex; markCell(); });
  const goto = i => {
    const n = t.view.length; if (!n) return; i = Math.max(0, Math.min(n - 1, i));
    t.sel.clear(); t.sel.add(t.rid(t.view[i])); t.anchor = i; t.cursor = i;
    const H_ = t.o.rowH, top = i * H_ + 32, bot = top + H_;
    if (top < t.scroll.scrollTop + 32) t.scroll.scrollTop = i * H_; else if (bot > t.scroll.scrollTop + t.scroll.clientHeight) t.scroll.scrollTop = bot - t.scroll.clientHeight;
    t.render(); t.fireSel();
  };
  t.scroll.addEventListener('keydown', e => {
    const n = t.view.length; if (!n) return;
    const cur = t.cursor < 0 ? null : t.cursor, page = Math.max(1, Math.floor(t.scroll.clientHeight / t.o.rowH) - 1);
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); if (cur == null) { goto(0); return; } activeCol = Math.max(0, Math.min(cols.length - 1, activeCol + (k === 'ArrowRight' ? 1 : -1))); t.render(); return; }
    if (['Home', 'End', 'PageUp', 'PageDown'].includes(k)) { e.preventDefault(); goto(k === 'Home' ? 0 : k === 'End' ? n - 1 : (cur == null ? 0 : cur + (k === 'PageDown' ? page : -page))); return; }
    if ((k === 'ArrowUp' || k === 'ArrowDown') && cur == null) { e.preventDefault(); goto(0); }
  }, true);
  const printNb = () => t.print(title, '', { colBg: { 1: NB_COLORS.inc, 2: NB_COLORS.exp, 3: NB_COLORS.net, 4: NB_COLORS.inc, 5: NB_COLORS.exp, 7: NB_COLORS.inc, 8: NB_COLORS.exp }, zebra: ['#ffffff', '#f6f8fb'] });
  let w;
  const body = h('div', { class: 'nbwin', style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, h('div', { class: 'nb-title' }, title), t.host);
  w = Win.open({ title, width: 1120, height: 500, body,
    foot: [count, h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => t.clearFilters() }, 'Filtreleri Temizle'), h('button', { class: 'btn primary', onclick: printNb }, 'PDF Yazdır'), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  setTimeout(() => t.scroll.focus({ preventScroll: true }), 0);
}

async function openNetBalanceType(type, opts = {}) {
  const title = 'TİP Hareketleri (Gelir ve Gider) - ' + type;
  let d; try { d = await App.api('/api/net-balance/type?name=' + encodeURIComponent(type) + (opts.dist ? '&dist=' + encodeURIComponent(opts.dist) : '')); } catch (e) { toast(e.message); return; }
  const AM = ['amount_tl', 'amount_usd', 'amount_eur'];
  const info = [['date', 'TARİH'], ['kind', 'GELİR / GİDER'], ['source', 'GELDİĞİ / ÇIKTIĞI KAYNAK'], ['type', 'TİP (banka, çek, senet, nakit)'], ['collection_status', 'Çek-Senet Tahsil Durumu'], ['infak_type', 'İNFAK TÜRÜ'],
    ['expense_type1', 'HARCAMA TİPİ 1'], ['expense_type2', 'HARCAMA TİPİ 2'], ['plate', 'PLAKA'], ['unit', 'Harcamayı Yapan Birim'], ['district_person_task', 'İlçe / Şahıs / Görev'], ['district_person', 'İlçe / Şahıs'],
    ['budget_class', 'Bütçe Kalem Sınıfı'], ['person_name', 'AD, SOYAD'], ['description', 'AÇIKLAMA'], ['amount_tl', 'TUTAR(TL)'], ['amount_usd', 'TUTAR(USD)'], ['amount_eur', 'TUTAR(EURO)']];
  const rows = d.rows.map(r => ({ ...r, pos: AM.some(a => r2(r[a]) > 0) }));
  const columns = info.map(([key, label]) => {
    const c = { key, label, width: ['source', 'type', 'description'].includes(key) ? 210 : 150, align: ['date', 'kind'].includes(key) ? 'c' : AM.includes(key) ? 'r' : 'l' };
    if (key === 'date') { c.type = 'date'; c.get = r => r.date_iso; c.fmt = r => r.date_disp; }
    if (AM.includes(key)) { c.type = 'num'; c.fmt = r => fmt(r[key]); }
    return c;
  });
  const sumsOf = view => { const s = { Gelir: [0, 0, 0], Gider: [0, 0, 0] }, n = { Gelir: 0, Gider: 0 }; view.forEach(r => { n[r.kind]++; AM.forEach((a, i) => { s[r.kind][i] += r.kind === 'Gelir' ? r2(r[a]) : -r2(r[a]); }); }); return { s, n }; };
  const totals = h('div', { style: { fontWeight: 700, fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden' } });
  const cInc = h('span', { style: { fontWeight: 700 } }), cExp = h('span', { style: { fontWeight: 700 } }), cTot = h('span', { style: { fontWeight: 700 } });
  cInc.style.color = '#15803d'; cExp.style.color = '#be123c';
  const sep = () => h('span', { style: { fontWeight: 700 } }, '   |   ');
  const refresh = tb => {
    const { s, n } = sumsOf(tb.getView());
    totals.replaceChildren(...['TL', 'USD', 'EURO'].flatMap((cur, i) => [
      h('span', {}, (i ? '     |     ' : '') + cur + ': '), h('span', { style: { color: '#15803d' } }, 'Gelir ' + fmt(s.Gelir[i])),
      h('span', { style: { color: '#be123c' } }, '   Gider ' + fmt(s.Gider[i])), h('span', {}, '   Net ' + fmt(s.Gelir[i] - s.Gider[i]))]));
    cInc.textContent = `Gelir Kaydı: ${n.Gelir}`; cExp.textContent = `Gider Kaydı: ${n.Gider}`; cTot.textContent = `Toplam Hareket: ${n.Gelir + n.Gider}`;
  };
  let t;
  t = new DataTable({
    rows, rowId: r => r.table + '-' + r.id, columns, wide: true, multi: false,
    rowClass: r => (r.pos ? 'inc' : r.table === 'expense' ? 'exp' : ''),
    totalRow: view => {
      const o = {}, vis = t ? t.vcols() : columns, label = vis.find(c => !AM.includes(c.key)), { s } = sumsOf(view);
      if (label) o[label.key] = 'GENEL TOPLAM';
      AM.forEach((a, i) => { o[a] = fmt(s.Gelir[i] - s.Gider[i]); });
      return o;
    },
    onView: refresh,
  });
  const checks = colChecks(t, null, () => {
    if (!t.vcols().length) { t.hidden.delete(info[0][0]); const cb = checks.querySelector('input'); if (cb) cb.checked = true; t.renderHead(); t.render(); }
    refresh(t);
  });
  const filt = h('fieldset', { class: 'lframe', style: { margin: '0 0 8px' } }, h('legend', {}, 'Gösterilecek sütunlar'), checks);
  const head = h('div', { style: { flex: 'none', marginBottom: '8px' } },
    h('div', { style: { fontSize: '17px', fontWeight: 700 } }, 'TİP Hareketleri (Gelir ve Gider) - ', h('span', { style: { color: '#000080' } }, type)), h('div', { style: { marginTop: '6px' } }, totals));
  refresh(t);
  let w;
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, head, filt, t.host);
  w = Win.open({ title, width: 1280, height: 640, body,
    foot: [h('span', { class: 'mid' }), cInc, sep(), cExp, sep(), cTot, h('span', { class: 'mid' }),
      h('button', { class: 'btn', onclick: () => t.clearFilters() }, 'Filtreleri Temizle'),
      h('button', { class: 'btn primary', onclick: () => { if (!t.getView().length) { toast('Yazdırılacak kayıt bulunamadı.'); return; } t.print(title, ''); } }, 'PDF Yazdır'),
      h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

/* ---- Hatırlatmalar ---- */
function remDays(r) { const p = parseIso(r.due_iso || r.due_date); if (!p) return null; const t = parseIso(App.meta.today); return Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(t.y, t.m - 1, t.d)) / 864e5); }
function remClass(r) {
  if (r.status === 'Tamamlandı') return 'rem-done';
  const d = remDays(r); if (d == null) return 'rem-open';
  return d < 0 ? 'rem-past' : d === 0 ? 'rem-today' : d <= 5 ? 'rem-soon' : 'rem-open';
}
function openReminder(r) {
  const d = remDays(r);
  openRecordWindow('Hatırlatma - Detay', [['Vade', dd(r.due_iso || r.due_date)], ['Kalan gün', d == null ? '' : d], ['Yön', r.direction], ['Cari', r.party], ['Açıklama', r.description], ['Tutar', `${fmt(r.amount_num ?? r.amount)} ${r.currency}`], ['Durum', r.status]], r.id == null || !Edit.on() ? [] : [h('button', { class: 'btn', onclick: () => Edit.editReminder(r.id) }, 'Düzenle')]);
}
Pages.reminders = async host => {
  host.append(titlebar('Hatırlatmalar', 'Vade renkleri: gecikmiş bordo · bugün kırmızı · 1-5 gün turuncu · tamamlanan yeşil'));
  const d = await App.api('/api/reminders');
  const cur = r => r.currency;
  const t = new DataTable({
    rows: d.rows, rowId: r => r.id, numbering: true, defaultSort: { key: 'due_date', dir: 1 },
    columns: [
      { key: 'due_date', label: 'VADE', type: 'date', width: 100, get: r => r.due_iso, fmt: r => dd(r.due_iso), cls: remClass },
      { key: 'direction', label: 'YÖN', width: 100 }, { key: 'party', label: 'CARİ / KİŞİ', width: 200 }, { key: 'description', label: 'AÇIKLAMA', width: 320 },
      { key: 'amount', label: 'TUTAR', type: 'num', align: 'r', width: 120, get: r => r.amount_num, fmt: r => fmt(r.amount_num) },
      { key: 'currency', label: 'PARA BİRİMİ', width: 100 }, { key: 'status', label: 'DURUM', width: 110, cls: r => r.status === 'Tamamlandı' ? 'rem-done' : 'rem-open' }],
    totalRow: rows => ({ due_date: 'GENEL TOPLAM', description: `${rows.length} kayıt`, amount: ['TL', 'USD', 'EURO'].map(c => `${c}: ${fmt(sum(rows, r => cur(r) === c ? r.amount_num : 0))}`).join('  ') }),
    showTotal: tb => tb.isFiltered(),
    onSelect: rows => App.setSelection(App.selText(rows.length, ...['TL', 'USD', 'EURO'].map(c => sum(rows, r => r.currency === c ? r.amount_num : 0)))),
    onDblClick: openReminder,
    onContext: (rows, e, r) => [{ label: 'Detay (çift tık)', onClick: () => openReminder(r) }, '-', ...Edit.menus.reminder(r, rows)],
  });
  host.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['party', 'description', 'direction', 'status', 'currency'])) : d.rows)),
    h('button', { class: 'btn', onclick: () => t.exportExcel('Hatirlatmalar.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Hatırlatmalar', '') }, 'PDF Yazdır'),
    Edit.toolBtn('Yeni Hatırlatma', () => Edit.editReminder(), { cls: 'save' }),
    Edit.toolBtn('Düzenle', r => Edit.editReminder(r.id), { needsSel: () => t.getSelected()[0] || null }),
    Edit.toolBtn('Sil', r => Edit.deleteReminder(r.id), { cls: 'danger', needsSel: () => t.getSelected()[0] || null })), t.host);
};

/* ---- Nakit Kasa ---- */
Pages.cash = async host => {
  host.append(titlebar('Nakit Kasa', 'Nakit gelir/gider hareketleri ve kümülatif bakiye'));
  const d = await App.api('/api/cash'); let cu = 'TL';
  const ci = { TL: 'tl', USD: 'usd', EURO: 'eur' };
  const cols = () => [
    { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date, fmt: r => dd(r.date) },
    { key: 'transaction', label: 'İŞLEM', width: 90, cls: r => r.sign > 0 ? 'inc' : 'exp' },
    { key: 'source', label: 'KAYNAK', width: 110 }, { key: 'infak_type', label: 'İNFAK TÜRÜ', width: 120 }, { key: 'expense_type1', label: 'GİDER TÜRÜ 1', width: 120 }, { key: 'expense_type2', label: 'GİDER TÜRÜ 2', width: 120 },
    { key: 'unit', label: 'BİRİM', width: 120 }, { key: 'district_person_task', label: 'İLÇE/KİŞİ/GÖREV', width: 140 }, { key: 'budget_class', label: 'BÜTÇE SINIFI', width: 120 },
    { key: 'person_name', label: 'KİŞİ', width: 150 }, { key: 'description', label: 'AÇIKLAMA', width: 260 },
    { key: 'amount', label: `TUTAR (${cu})`, type: 'num', align: 'r', width: 120, get: r => r['amount_' + ci[cu]], fmt: r => fmtOpt(r['amount_' + ci[cu]]), cls: r => sgn(r['amount_' + ci[cu]]) },
    { key: 'balance', label: `BAKİYE (${cu})`, type: 'num', align: 'r', width: 130, get: r => r['balance_' + ci[cu]], fmt: r => fmt(r['balance_' + ci[cu]]), cls: r => sgn(r['balance_' + ci[cu]]) + ' strong' }];
  const mkTable = () => new DataTable({
    columns: cols(), rows: d.rows, rowId: r => r.rid, numbering: true, defaultSort: { key: 'date', dir: -1 },
    rowClass: r => r.sign > 0 ? '' : '',
    totalRow: rows => ({ date: 'GENEL TOPLAM', amount: fmt(sum(rows, r => r['amount_' + ci[cu]])), balance: '' }), showTotal: tb => tb.isFiltered(),
    onSelect: rows => App.setSelection(App.selText(rows.length, sum(rows, r => r.amount_tl), sum(rows, r => r.amount_usd), sum(rows, r => r.amount_eur))),
    onDblClick: r => { const kind = r.table; App.data(kind).then(dt => { const row = dt.rows.find(x => x.id === r.id); if (row) openTxDetail(kind, row, dt.fields); }); },
    onContext: (rows, e, r) => Edit.txMenu(r.table, r),
  });
  let t = mkTable();
  const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } });
  const sumLine = h('div', { class: 'summary' });
  const upd = () => { const s = d.summary; const i = ['TL', 'USD', 'EURO'].indexOf(cu); sumLine.textContent = `Nakit Gelir: ${fmt(s.income[i])} ${cu}   |   Nakit Gider: ${fmt(s.expense[i])} ${cu}   |   Kasa Bakiyesi: ${fmt(s.income[i] - s.expense[i])} ${cu}`; };
  const rebuild = () => { const old = t.host; t = mkTable(); old.replaceWith(t.host); colBox.replaceChildren(colChecks(t)); upd(); };
  const curSel = sel(['TL', 'USD', 'EURO'], 'TL', v => { cu = v; rebuild(); });
  const colBox = h('div', { class: 'hidden', style: { padding: '6px 8px', background: '#fff', border: '1px solid var(--line)', borderRadius: '6px' } }, colChecks(t));
  const pdf = () => {
    // Masaüstü export_cash_pdf: Tüm kayıtlar / Belirli tarih aralığı / Filtrelenmiş Tablo (varsayılan).
    const f = h('input', { type: 'date', value: App.meta.today.slice(0, 8) + '01', disabled: true }), g = h('input', { type: 'date', value: App.meta.today, disabled: true });
    const radio = (val, text, checked) => h('label', { class: 'chk', style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('input', { type: 'radio', name: 'cashpdfmode', value: val, checked, onchange: () => { f.disabled = g.disabled = val !== 'range'; } }), h('span', {}, text));
    const modeOf = () => (document.querySelector('input[name="cashpdfmode"]:checked') || {}).value || 'filtered';
    const w = Win.open({ title: 'Nakit Kasa PDF tarih aralığı', width: 480, height: 330,
      body: h('div', { style: { display: 'grid', gap: '8px', padding: '6px' } }, h('div', { style: { fontWeight: 700, color: '#102a56', fontSize: '14px', marginBottom: '4px' } }, 'PDF çıktısına alınacak tarih aralığını seçin.'),
        radio('all', 'Tüm kayıtlar', false), radio('range', 'Belirli tarih aralığı', false), radio('filtered', 'Filtrelenmiş Tablo', true), field('Başlangıç', f), field('Bitiş', g)),
      foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Vazgeç'), h('button', { class: 'btn dark', onclick: () => {
        const mode = modeOf(); let rows, sub;
        if (mode === 'range') {
          if (!f.value || !g.value) { toast('Başlangıç ve bitiş tarihini seçin.'); return; }
          if (f.value > g.value) { toast('Başlangıç tarihi bitiş tarihinden sonra olamaz.'); return; }
          rows = d.rows.filter(r => r.date >= f.value && r.date <= g.value); sub = `${cu} · ${dd(f.value)} - ${dd(g.value)}`;
        } else if (mode === 'all') { rows = d.rows; sub = `${cu} · Tüm kayıtlar`; }
        else { rows = t.getView(); sub = `${cu} · Filtrelenmiş tablo`; }
        if (!rows.length) { toast('Seçilen aralıkta yazdırılacak kayıt bulunamadı.'); return; }
        const m = t.matrix(rows); Print.table('Nakit Kasa Raporu', sub, m.headers.map((l, i) => ({ label: l, align: m.aligns[i] })), m.rows); w.close(); } }, 'PDF oluştur')] });
  };
  upd();
  host.append(h('div', { class: 'titlebar' }, field('Para birimi', curSel), h('button', { class: 'btn light', onclick: () => colBox.classList.toggle('hidden') }, 'Sütunlar'), sumLine,
    searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['source', 'infak_type', 'description', 'person_name', 'unit', 'budget_class', 'transaction', 'expense_type1', 'expense_type2'])) : d.rows)),
    h('button', { class: 'btn', onclick: () => t.exportExcel('NakitKasa.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: pdf }, 'PDF')));
  wrap.append(colBox, t.host); host.append(wrap);
};

/* ---- Cari Hesaplar ---- */
async function openPartyMovements(id, name) {
  const d = await App.api(`/api/parties/${id}/movements`);
  const t = new DataTable({
    rows: d.rows, numbering: true, defaultSort: { key: 'date', dir: -1 },
    columns: [
      { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date, fmt: r => dd(r.date) },
      { key: 'direction', label: 'YÖN', width: 100, cls: r => /\+/.test(r.direction) ? 'inc' : 'exp' }, { key: 'infak_type', label: 'İNFAK TÜRÜ', width: 130 }, { key: 'type', label: 'TÜR', width: 90 },
      { key: 'person_name', label: 'KİŞİ', width: 150 }, { key: 'description', label: 'AÇIKLAMA', width: 280 },
      { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 110, fmt: r => fmtOpt(r.tl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 95, fmt: r => fmtOpt(r.usd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 95, fmt: r => fmtOpt(r.eur) }],
    totalRow: rows => ({ date: 'TOPLAM', tl: fmt(sum(rows, r => r.tl)), usd: fmt(sum(rows, r => r.usd)), eur: fmt(sum(rows, r => r.eur)) }), showTotal: () => true,
    onSelect: rows => App.setSelection(selSummaryOf(rows)),
    onDblClick: r => { App.data(r.transaction_table).then(dt => { const row = dt.rows.find(x => x.id === r.transaction_id); if (row) openTxDetail(r.transaction_table, row, dt.fields); }); },
    onContext: (rows, e, r) => Edit.txMenu(r.transaction_table, r),
  });
  const w = Win.open({ title: `Cari Hareketleri - ${name}`, width: 1150, height: 640, body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } }, h('div', { class: 'summary', style: { textAlign: 'left' } }, `${d.party.kind || ''} · ${d.rows.length} hareket`), t.host),
    foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`${name}_hareketler.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Cari Hareketleri - ${name}`, '') }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}
Pages.parties = async host => {
  host.append(titlebar('Cari Hesaplar', 'Çift tık: cari hareketleri'));
  const d = await App.api('/api/parties');
  const bal = k => ({ type: 'num', align: 'r', width: 120, get: r => r[k], fmt: r => fmt(r[k]), cls: r => sgn(r[k]) });
  const t = new DataTable({
    rows: d.rows, rowId: r => r.id, numbering: true, defaultSort: { key: 'name', dir: 1 },
    columns: [{ key: 'name', label: 'CARİ ADI', width: 220 }, { key: 'kind', label: 'TÜR', width: 110 }, { key: 'aidat', label: 'AİDAT', width: 90, align: 'r' }, { key: 'taahhut', label: 'TAAHHÜT', width: 90, align: 'r' }, { key: 'phone', label: 'TELEFON', width: 120 }, { key: 'email', label: 'E-POSTA', width: 170 }, { key: 'note', label: 'NOT', width: 200 },
      { key: 'bal_tl', label: 'BAKİYE TL', ...bal('bal_tl') }, { key: 'bal_usd', label: 'BAKİYE USD', ...bal('bal_usd') }, { key: 'bal_eur', label: 'BAKİYE EURO', ...bal('bal_eur') }],
    totalRow: rows => ({ name: 'GENEL TOPLAM', bal_tl: fmt(sum(rows, r => r.bal_tl)), bal_usd: fmt(sum(rows, r => r.bal_usd)), bal_eur: fmt(sum(rows, r => r.bal_eur)) }), showTotal: tb => tb.isFiltered(),
    onSelect: rows => App.setSelection(selSummaryOf(rows, 'bal_tl', 'bal_usd', 'bal_eur')),
    onDblClick: r => openPartyMovements(r.id, r.name),
    onContext: (rows, e, r) => [{ label: 'Cari hareketlerini göster (çift tık)', onClick: () => openPartyMovements(r.id, r.name) }, '-', ...Edit.menus.partyNew(), ...Edit.menus.party(r)],
  });
  host.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['name', 'kind', 'phone', 'email', 'note'])) : d.rows)), h('button', { class: 'btn', onclick: () => t.exportExcel('Cari.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Cari Hesaplar', '') }, 'PDF Yazdır'),
    Edit.toolBtn('Yeni Cari', () => Edit.editParty(), { cls: 'save' }),
    Edit.toolBtn('Düzenle', r => Edit.editParty(r.id), { needsSel: () => t.getSelected()[0] || null }),
    Edit.toolBtn('Sil', r => Edit.deleteParty(r.id), { cls: 'danger', needsSel: () => t.getSelected()[0] || null })), t.host);
};

/* ---- Banka / Hesaplar ---- */
async function openAccountMovements(id, name) {
  const d = await App.api(`/api/accounts/${id}/movements`);
  const t = new DataTable({
    rows: d.rows, numbering: true, defaultSort: { key: 'date', dir: -1 },
    columns: [
      { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date, fmt: r => dd(r.date) },
      { key: 'direction', label: 'YÖN', width: 100, cls: r => /\+/.test(r.direction) ? 'inc' : 'exp' }, { key: 'person_name', label: 'KİŞİ', width: 160 }, { key: 'description', label: 'AÇIKLAMA', width: 320 },
      { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 110, fmt: r => fmtOpt(r.tl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 95, fmt: r => fmtOpt(r.usd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 95, fmt: r => fmtOpt(r.eur) }],
    onSelect: rows => App.setSelection(selSummaryOf(rows)), onContext: (rows, e, r) => Edit.txMenu(r.transaction_table, r),
  });
  const A = d.account, cs = d.currency;
  const sm = (lbl, a) => `${lbl}: TL ${fmt(a[0])} | USD ${fmt(a[1])} | EURO ${fmt(a[2])}`;
  const w = Win.open({ title: `Hesap Hareketleri - ${name}`, width: 1100, height: 640,
    body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } }, h('div', { class: 'summary', style: { textAlign: 'left', lineHeight: 1.7 } }, `${A.kind || ''} · ${cs} · ${A.account_number || ''}`, h('br'), `Açılış bakiyesi: ${fmt(d.opening)} ${cs}`, h('br'), sm('Gelir', d.income_totals), h('br'), sm('Gider', d.expense_totals), h('br'), sm('Bakiye', d.balances)), t.host),
    foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`${name}_hareketler.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Hesap Hareketleri - ${name}`, '') }, 'PDF'),
      // Kredi Kartı hesabında yalnızca Provizyon kayıtları listelenir; bu düğme Gelirler'in "Kredi Kartı" sütununda (Giderler'de TİP'inde) "Kredi Kartı" geçen tüm kayıtları gösterir.
      ...(d.is_card ? [h('button', { class: 'btn', onclick: async () => { try { const c = await App.api('/api/accounts/card-movements'); t.setRows(c.rows); if (!c.rows.length) toast('Kredi Kartı sütununda Kredi Kartı geçen kayıt bulunamadı.'); } catch (e) { toast(e.message); } } }, 'Tüm Kredi Kartı Hareketleri')] : []),
      h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}
Pages.accounts = async host => {
  host.append(titlebar('Banka / Hesaplar', 'Özet kartlar · Kartlara tıklayarak hesapları filtreleyin · Çift tık: hesap hareketleri'));
  const d = await App.api('/api/accounts');
  const allRows = Array.isArray(d.rows) ? d.rows : [];
  const currencyOf = r => {
    const c = String(r.currency || 'TL').trim().toLocaleUpperCase('tr-TR');
    return c === 'EURO' || c === 'EUR' || c === '€' ? 'EURO' : c === 'USD' || c === '$' ? 'USD' : 'TL';
  };
  const balanceOf = r => Number(r.current ?? r.opening_balance ?? 0) || 0;
  const currencyTotal = (rows, currency) => sum(rows.filter(r => currencyOf(r) === currency), balanceOf);
  const allCurrencyText = rows => `TL ${fmt(currencyTotal(rows, 'TL'))} · USD ${fmt(currencyTotal(rows, 'USD'))} · EURO ${fmt(currencyTotal(rows, 'EURO'))}`;

  const t = new DataTable({
    rows: allRows, rowId: r => r.id, numbering: true, defaultSort: { key: 'name', dir: 1 },
    columns: [{ key: 'name', label: 'HESAP ADI', width: 220 }, { key: 'kind', label: 'TÜR', width: 110 }, { key: 'currency', label: 'PARA BİRİMİ', width: 100 }, { key: 'account_number', label: 'HESAP NO / IBAN', width: 260 },
      { key: 'opening_balance', label: 'AÇILIŞ BAKİYESİ', type: 'num', align: 'r', width: 140, fmt: r => fmt(r.opening_balance) }, { key: 'current', label: 'GÜNCEL BAKİYE', type: 'num', align: 'r', width: 140, fmt: r => fmt(r.current), cls: r => sgn(r.current) + ' strong' }, { key: 'note', label: 'NOT', width: 220 }],
    totalRow: rows => {
      const o = { name: 'GENEL TOPLAM' };
      ['TL', 'USD', 'EURO'].forEach(c => { o.current = (o.current ? o.current + '  ' : '') + `${c}: ${fmt(currencyTotal(rows, c))}`; });
      return o;
    }, showTotal: () => true,
    onSelect: rows => App.setSelection(App.selText(rows.length, ...['TL', 'USD', 'EURO'].map(c => currencyTotal(rows, c)))),
    onDblClick: r => openAccountMovements(r.id, r.name),
    onContext: (rows, e, r) => [{ label: 'Hesap hareketlerini göster (çift tık)', onClick: () => openAccountMovements(r.id, r.name) }, '-', ...Edit.menus.accountNew(), ...Edit.menus.account(r)],
  });

  // Çek/Senet sekmelerindeki kartlarla aynı altı kart, aynı DOM sınıfları ve aynı .tracking CSS kapsamı.
  // Kartlar, toolbar ve tablo aynı sonuç alanına eklenir; ayrı bir görünüm modu yoktur.
  const specs = [
    { key: 'all', label: 'Toplam Hesap', rows: () => allRows, amount: rows => allCurrencyText(rows), color: '#4338ca' },
    { key: 'tl', label: 'TL Hesapları', rows: () => allRows.filter(r => currencyOf(r) === 'TL'), amount: rows => `TL ${fmt(currencyTotal(rows, 'TL'))}`, color: '#be123c' },
    { key: 'usd', label: 'USD Hesapları', rows: () => allRows.filter(r => currencyOf(r) === 'USD'), amount: rows => `USD ${fmt(currencyTotal(rows, 'USD'))}`, color: '#d97706' },
    { key: 'euro', label: 'EURO Hesapları', rows: () => allRows.filter(r => currencyOf(r) === 'EURO'), amount: rows => `EURO ${fmt(currencyTotal(rows, 'EURO'))}`, color: '#15803d' },
    { key: 'positive', label: 'Pozitif Bakiyeli', rows: () => allRows.filter(r => balanceOf(r) > 0), amount: rows => allCurrencyText(rows), color: '#64748b' },
    { key: 'negative', label: 'Negatif Bakiyeli', rows: () => allRows.filter(r => balanceOf(r) < 0), amount: rows => allCurrencyText(rows), color: '#0e7490' },
  ];
  const cardEls = [], cardFilter = { value: '' };
  const cardRow = h('div', { class: 'cards instrument-summary-cards accounts-summary-cards' });
  specs.forEach((spec, i) => {
    const c = h('button', { class: 'card instrument-summary-card', type: 'button',
      onclick: () => { cardFilter.value = cardFilter.value === spec.key ? '' : spec.key; draw(); },
      style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start',
        gap: '5px', boxSizing: 'border-box', width: '100%', height: '106px', minWidth: 0,
        padding: '10px', border: '1px solid #dbe3ed', borderTop: `4px solid ${spec.color}`,
        borderRadius: '0', background: '#fff', color: '#24364b', textAlign: 'left', overflow: 'hidden', cursor: 'pointer' }
    },
      h('small', {}, spec.label),
      h('b', { style: { color: spec.color } }, '0'),
      h('span', {}, '0,00 TL'));
    cardEls.push({ key: spec.key, spec, el: c, count: c.children[1], amount: c.children[2] });
    cardRow.append(c);
  });

  const summary = h('div', { class: 'summary', style: { textAlign: 'left', flex: '0 0 auto', height: 'auto', minHeight: 0 } });
  let searchTerm = '';
  const search = searchBox(q => { searchTerm = q; draw(); }, 'Hesap adı, türü, IBAN veya not ara...');
  const clear = h('button', { class: 'btn', onclick: () => { cardFilter.value = ''; search.value = ''; searchTerm = ''; draw(); } }, 'Temizle');
  const toolbar = h('div', { class: 'titlebar account-summary-toolbar' },
    search, clear,
    h('button', { class: 'btn', onclick: () => t.exportExcel('Hesaplar.xlsx') }, 'Excel'),
    h('button', { class: 'btn dark', onclick: () => t.print('Banka / Hesaplar', summary.textContent) }, 'PDF Yazdır'),
    Edit.toolBtn('Yeni Hesap', () => Edit.editAccount(), { cls: 'save' }),
    Edit.toolBtn('Düzenle', r => Edit.editAccount(r.id), { needsSel: () => t.getSelected()[0] || null }),
    Edit.toolBtn('Sil', r => Edit.deleteAccount(r.id), { cls: 'danger', needsSel: () => t.getSelected()[0] || null }));

  function draw() {
    cardEls.forEach(c => {
      const rows = c.spec.rows();
      c.count.textContent = String(rows.length);
      c.amount.textContent = c.spec.amount(rows);
      c.el.classList.toggle('selected', cardFilter.value === c.key);
      c.el.setAttribute('aria-pressed', String(cardFilter.value === c.key));
    });
    const selectedSpec = specs.find(s => s.key === cardFilter.value);
    let view = selectedSpec ? selectedSpec.rows() : allRows;
    if (searchTerm) view = view.filter(r => rowMatches(r, searchTerm, ['name', 'kind', 'currency', 'account_number', 'note']));
    t.setRows(view);
    summary.textContent = `Listelenen: ${view.length} / ${allRows.length} hesap · ${allCurrencyText(view)} · Satıra çift tıklayın: hesap hareketleri`;
  }

  const content = h('div', { class: 'account-results', style: {
    display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, minWidth: 0, gap: '4px'
  } }, cardRow, toolbar, summary, t.host);
  // Çek/Senet'teki tracking > results iskeletinin aynısı: .tracking seçicileri kartları doğrudan stiller.
  host.append(h('div', { class: 'tracking accounts-tracking' }, h('div', { class: 'results' }, content)));
  draw();
};
