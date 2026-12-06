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
  return openRecordWindow(`${kind === 'income' ? 'Gelir' : 'Gider'} Kaydı - Detay${row.id ? ' #' + row.id : ''}`, pairs);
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
      onContext: (rows, e, r) => [{ label: 'Detay / Görüntüle (çift tık)', onClick: () => openTxDetail(kind, r, fields) }, '-', ...roMenu(['Düzenle', 'Sil', 'Çoğalt'])],
    });
    const s = searchBox(v => { query = v; t.setRows(v ? all.filter(r => rowMatches(r, v, keys)) : all); });
    const colBox = h('div', { class: 'hidden', style: { padding: '6px 8px', background: '#fff', border: '1px solid var(--line)', borderRadius: '6px' } }, colChecks(t));
    const tog = h('button', { class: 'btn light', onclick: () => colBox.classList.toggle('hidden') }, 'Sütunlar');
    const csvB = h('button', { class: 'btn', onclick: () => t.exportExcel(`${label}.xlsx`) }, 'Excel');
    const pdfB = h('button', { class: 'btn dark', onclick: () => t.print(label, `${t.getView().length} kayıt`) }, 'PDF Yazdır');
    const clr = h('button', { class: 'btn ghost', onclick: () => { s.value = ''; query = ''; t.clearFilters(); t.setRows(all); } }, 'Filtreleri Temizle');
    const ro = ['Yeni Kayıt', 'Düzenle', 'Sil'].map(l => h('button', { class: 'btn disabled', disabled: true, title: 'Web sürümü salt okunurdur' }, l));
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
  const mk = (title, color, gl, lines, pageId) => h('div', { class: 'card dashboard-nav-card', title: 'İlgili bölüme gitmek için çift tıklayın', ondblclick: () => go(pageId) }, h('div', { class: 'bar', style: { background: color } }), h('div', { class: 'in' }, h('div', { class: 'ch' }, h('span', { class: 'gl', style: { background: color + '22', color } }, gl), title), h('div', { class: 'val', style: { color } }, lines.join('\n'))));
  const L = (o, f) => [`TL    : ${fmt(f(o.TL))}`, `USD   : ${fmt(f(o.USD))}`, `EURO  : ${fmt(f(o.EURO))}`];
  const T = d.totals, P = d.pending.totals;
  host.append(h('div', { class: 'cards' },
    mk('TOPLAM GELİR', '#15803d', '+', L(T, x => x.income), 'income'),
    mk('TOPLAM GİDER', '#be123c', '−', L(T, x => x.expense), 'expense'),
    mk('NET NAKİT HAREKET', '#2563eb', '=', L(T, x => x.net), 'cash'),
    mk('BEKLEYEN HATIRLATMALAR', '#ea580c', '!', [`Adet : ${d.pending.count}`, `TL   : ${fmt(P.TL)}`, `USD  : ${fmt(P.USD)} / EURO: ${fmt(P.EURO)}`], 'reminders')));
  const split = h('div', { class: 'split' });
  const rt = new DataTable({
    rows: d.recent, rowId: r => r.kind + (r.id ?? '') + r.__i, hideFoot: false,
    columns: [
      { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date_iso, fmt: r => dd(r.date_iso) },
      { key: 'kind', label: 'TÜR', width: 70, cls: r => r.kind === 'Gelir' ? 'inc' : 'exp' },
      { key: 'description', label: 'AÇIKLAMA', width: 240 },
      { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 100, fmt: r => fmtOpt(r.tl) },
      { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 90, fmt: r => fmtOpt(r.usd) },
      { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 90, fmt: r => fmtOpt(r.eur) }],
    onSelect: rows => App.setSelection(selSummaryOf(rows)),
    onDblClick: r => openRecordWindow('Hareket Detayı', [['Tarih', dd(r.date_iso)], ['Tür', r.kind], ['Açıklama', r.description], ['TL', fmtOpt(r.tl)], ['USD', fmtOpt(r.usd)], ['EURO', fmtOpt(r.eur)]]),
    onContext: () => roMenu(['Düzenle', 'Sil']),
  });
  rt.host.classList.add('dashboard-recent');
  const rem = new DataTable({
    rows: d.reminders, rowId: r => r.id,
    columns: [
      { key: 'due_date', label: 'VADE', type: 'date', width: 96, align: 'c', get: r => r.due_date, fmt: r => dd(r.due_date), cls: r => remClass(r) },
      { key: 'direction', label: 'YÖN', width: 90, align: 'c' }, { key: 'party', label: 'CARİ', width: 160, align: 'c' }, { key: 'description', label: 'AÇIKLAMA', width: 220 },
      { key: 'amount', label: 'TUTAR', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.amount) }, { key: 'currency', label: 'PB', width: 60 }],
    onSelect: rows => App.setSelection(rows.length ? App.selText(rows.length, ...['TL', 'USD', 'EURO'].map(c => sum(rows, r => r.currency === c ? r.amount : 0))) : App.selText(0, 0, 0, 0)),
    onDblClick: r => openReminder(r), onContext: () => roMenu(['Düzenle', 'Tamamlandı Yap', 'Sil']),
  });
  rem.host.classList.add('dashboard-reminders');
  split.append(h('div', { class: 'box dashboard-recent-box' }, h('h3', {}, 'Son Hareketler'), rt.host), h('div', { class: 'box dashboard-reminders-box' }, h('h3', {}, 'Yaklaşan Hatırlatmalar'), rem.host));
  host.append(split);
};

/* ---- Hatırlatmalar ---- */
function remDays(r) { const p = parseIso(r.due_iso || r.due_date); if (!p) return null; const t = parseIso(App.meta.today); return Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(t.y, t.m - 1, t.d)) / 864e5); }
function remClass(r) {
  if (r.status === 'Tamamlandı') return 'rem-done';
  const d = remDays(r); if (d == null) return 'rem-open';
  return d < 0 ? 'rem-past' : d === 0 ? 'rem-today' : d <= 5 ? 'rem-soon' : 'rem-open';
}
function openReminder(r) {
  const d = remDays(r);
  openRecordWindow('Hatırlatma - Detay', [['Vade', dd(r.due_iso || r.due_date)], ['Kalan gün', d == null ? '' : d], ['Yön', r.direction], ['Cari', r.party], ['Açıklama', r.description], ['Tutar', `${fmt(r.amount_num ?? r.amount)} ${r.currency}`], ['Durum', r.status]]);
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
    onContext: (rows, e, r) => [{ label: 'Detay (çift tık)', onClick: () => openReminder(r) }, '-', ...roMenu(['Düzenle', 'Tamamlandı Yap', 'Sil'])],
  });
  host.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['party', 'description', 'direction', 'status', 'currency'])) : d.rows)),
    h('button', { class: 'btn', onclick: () => t.exportExcel('Hatirlatmalar.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Hatırlatmalar', '') }, 'PDF Yazdır')), t.host);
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
    onContext: () => roMenu(['Düzenle', 'Sil']),
  });
  let t = mkTable();
  const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } });
  const sumLine = h('div', { class: 'summary' });
  const upd = () => { const s = d.summary; const i = ['TL', 'USD', 'EURO'].indexOf(cu); sumLine.textContent = `Nakit Gelir: ${fmt(s.income[i])} ${cu}   |   Nakit Gider: ${fmt(s.expense[i])} ${cu}   |   Kasa Bakiyesi: ${fmt(s.income[i] - s.expense[i])} ${cu}`; };
  const rebuild = () => { const old = t.host; t = mkTable(); old.replaceWith(t.host); colBox.replaceChildren(colChecks(t)); upd(); };
  const curSel = sel(['TL', 'USD', 'EURO'], 'TL', v => { cu = v; rebuild(); });
  const colBox = h('div', { class: 'hidden', style: { padding: '6px 8px', background: '#fff', border: '1px solid var(--line)', borderRadius: '6px' } }, colChecks(t));
  const pdf = () => {
    const f = h('input', { type: 'date' }), g = h('input', { type: 'date' });
    const w = Win.open({ title: 'Nakit Kasa - PDF', width: 460, height: 230, body: h('div', { style: { display: 'grid', gap: '10px', padding: '6px' } }, field('Başlangıç', f), field('Bitiş', g), h('div', { class: 'muted' }, 'Boş bırakılırsa tüm hareketler yazdırılır.')), foot: [h('span', { class: 'mid' }), h('button', { class: 'btn dark', onclick: () => { const rows = t.getView().filter(r => (!f.value || r.date >= f.value) && (!g.value || r.date <= g.value)); const m = t.matrix(rows); Print.table('Nakit Kasa Raporu', `${cu} · ${f.value ? dd(f.value) : 'başlangıç'} - ${g.value ? dd(g.value) : 'bitiş'}`, m.headers.map((l, i) => ({ label: l, align: m.aligns[i] })), m.rows); w.close(); } }, 'Yazdır') ] });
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
    onContext: () => roMenu(['Düzenle', 'Sil']),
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
    onContext: (rows, e, r) => [{ label: 'Cari hareketlerini göster (çift tık)', onClick: () => openPartyMovements(r.id, r.name) }, '-', ...roMenu(['Yeni Cari', 'Düzenle', 'Sil'])],
  });
  host.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['name', 'kind', 'phone', 'email', 'note'])) : d.rows)), h('button', { class: 'btn', onclick: () => t.exportExcel('Cari.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Cari Hesaplar', '') }, 'PDF Yazdır')), t.host);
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
    onSelect: rows => App.setSelection(selSummaryOf(rows)), onContext: () => roMenu(['Düzenle', 'Sil']),
  });
  const A = d.account, cs = d.currency;
  const sm = (lbl, a) => `${lbl}: TL ${fmt(a[0])} | USD ${fmt(a[1])} | EURO ${fmt(a[2])}`;
  const w = Win.open({ title: `Hesap Hareketleri - ${name}`, width: 1100, height: 640,
    body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } }, h('div', { class: 'summary', style: { textAlign: 'left', lineHeight: 1.7 } }, `${A.kind || ''} · ${cs} · ${A.account_number || ''}`, h('br'), `Açılış bakiyesi: ${fmt(d.opening)} ${cs}`, h('br'), sm('Gelir', d.income_totals), h('br'), sm('Gider', d.expense_totals), h('br'), sm('Bakiye', d.balances)), t.host),
    foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`${name}_hareketler.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Hesap Hareketleri - ${name}`, '') }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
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
    onContext: (rows, e, r) => [{ label: 'Hesap hareketlerini göster (çift tık)', onClick: () => openAccountMovements(r.id, r.name) }, '-', ...roMenu(['Yeni Hesap', 'Düzenle', 'Sil'])],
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
    h('button', { class: 'btn dark', onclick: () => t.print('Banka / Hesaplar', summary.textContent) }, 'PDF Yazdır'));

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
