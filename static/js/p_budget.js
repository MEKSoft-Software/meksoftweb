'use strict';
/* ============ Bütçe modülü ============ */
const pctTxt = v => v == null ? '' : '%' + Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ratioCls = v => (v >= 90 ? 'ratio-ok' : 'ratio-bad');

async function openClassDetail(direction, category) {
  const d = await App.api(`/api/budget/class-detail?direction=${direction}&category=${encodeURIComponent(category)}`);
  const fields = direction === 'income' ? App.meta.income_fields : App.meta.expense_fields;
  const t = new DataTable({
    rows: d.rows, rowId: r => r.id, numbering: true, columns: txColumns(fields), theme: direction === 'income' ? 'income' : 'exp', defaultSort: { key: 'date', dir: -1 },
    totalRow: rows => ({ date: 'TOPLAM', amount_tl: fmt(sum(rows, r => r.tl)), amount_usd: fmt(sum(rows, r => r.usd)), amount_eur: fmt(sum(rows, r => r.eur)) }), showTotal: () => true,
    onSelect: rows => App.setSelection(selSummaryOf(rows)),
    onDblClick: r => openTxDetail(direction, r, fields), onContext: () => roMenu(['Düzenle', 'Sil']),
  });
  const w = Win.open({ title: `${direction === 'income' ? 'Gelir' : 'Gider'} Sınıfı Detayı - ${category}`, width: 1200, height: 660, body: t.host,
    foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`${category}.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Bütçe Sınıfı - ${category}`, '') }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

Pages.budget = async host => {
  const year = h('input', { type: 'number', style: { width: '90px' }, value: new Date(App.meta.today).getFullYear() });
  const fxc = h('input', { type: 'checkbox' });
  const warn = h('span', { class: 'note', style: { display: 'none' } });
  host.append(titlebar('Bütçe', 'Plan - gerçekleşme karşılaştırması', field('Yıl', year), h('label', { class: 'chk', title: 'USD/EURO kayıtlarını kur tablosuyla TL\'ye çevirir' }, fxc, 'Dövizleri TL\'ye çevir'), warn));
  const box = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }); host.append(box);
  let D = null, tabApi = null;
  const rebuild = async () => {
    try { D = await App.api(`/api/budget?year=${year.value}&fx=${fxc.checked ? 1 : 0}`); } catch (e) { box.replaceChildren(h('div', { class: 'note' }, e.message)); return; }
    warn.style.display = D.missing_rates ? '' : 'none'; warn.textContent = D.missing_rates ? `${D.missing_rates} kayıt için kur bulunamadı` : '';
    box.replaceChildren(); build();
  };
  year.onchange = rebuild; fxc.onchange = rebuild;

  const dirTab = (dir) => p => {
    const isInc = dir === 'income', S = D[dir], col = isInc ? Ch.INC : Ch.EXP, colL = isInc ? Ch.INC_L : Ch.EXP_L, nm = isInc ? 'Gelir' : 'Gider';
    let cb = null;
    const t = new DataTable({
      rows: S.rows, rowId: r => r.category, numbering: true, theme: isInc ? 'income' : 'exp', defaultSort: { key: 'category', dir: 1 },
      columns: [{ key: 'category', label: 'SINIF', width: 200 }, { key: 'planned', label: 'YILLIK BÜTÇE', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.planned) }, { key: 'actual', label: `GERÇEKLEŞEN ${nm.toUpperCase()}`, type: 'num', align: 'r', width: 150, fmt: r => fmt(r.actual) },
        { key: 'remaining', label: 'KALAN', type: 'num', align: 'r', width: 120, fmt: r => fmt(r.remaining), cls: r => sgn(r.remaining) }, { key: 'ratio', label: 'GERÇEKLEŞME %', type: 'num', align: 'r', width: 120, fmt: r => r.planned ? pctTxt(r.ratio) : '', cls: r => r.planned ? ratioCls(r.ratio) : '' },
        { key: 'variance', label: 'SAPMA %', type: 'num', align: 'r', width: 100, fmt: r => r.variance == null ? '' : pctTxt(r.variance) }],
      totalRow: rows => { const pl = sum(rows, r => r.planned), ac = sum(rows, r => r.actual); return { category: 'GENEL TOPLAM', planned: fmt(pl), actual: fmt(ac), remaining: fmt(pl - ac), ratio: pl ? pctTxt(ac / pl * 100) : '' }; }, showTotal: () => true,
      onSelect: (rows) => { App.setSelection(App.selText(rows.length, sum(rows, r => r.actual), 0, 0)); drawChart(); },
      onDblClick: r => openClassDetail(dir, r.category), onContext: (rows, e, r) => [{ label: 'Sınıf detayı - kaynak hareketler (çift tık)', onClick: () => openClassDetail(dir, r.category) }, '-', ...roMenu(['Plan Ekle / Düzenle'])],
    });
    let style = 'donut', mode = 'plan';
    const chartHost = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } });
    const fn = (w, hh) => {
      const rows = t.getSelected().length ? t.getSelected() : t.getView();
      if (mode === 'cmp') return Ch.cols(rows.map(r => r.category), [{ name: 'Yıllık Bütçe', color: colL, values: rows.map(r => r.planned) }, { name: `Gerçekleşen ${nm}`, color: col, values: rows.map(r => r.actual) }], { w, h: hh, title: `${nm} Bütçesi - Karşılaştırma ${D.year}`, badge: `Gerçekleşme: ${pctTxt(sum(rows, r => r.planned) ? sum(rows, r => r.actual) / sum(rows, r => r.planned) * 100 : 0)}` });
      const key = mode === 'plan' ? 'planned' : 'actual';
      return Ch.pie(rows.map(r => ({ label: r.category, value: r[key] })), { w, h: hh, donut: style === 'donut', title: `${nm} - ${mode === 'plan' ? 'Yıllık Bütçe' : 'Gerçekleşen'} ${D.year}`, center: fmt(sum(rows, r => r[key])) });
    };
    cb = chartBox(fn, `${nm} Bütçesi Grafiği`); chartHost.append(cb);
    function drawChart() { cb && cb.redraw && cb.redraw(); }
    const st = sel([['pie', 'Pasta'], ['donut', 'Simit']], 'donut', v => { style = v; drawChart(); });
    const md = sel([['plan', 'Yıllık Bütçe'], ['act', `Gerçekleşen ${nm}`], ['cmp', 'Karşılaştırma']], 'plan', v => { mode = v; drawChart(); });
    const clr = h('button', { class: 'btn ghost', onclick: () => { t.sel.clear(); t.render(); t.fireSel(); } }, 'Seçimi Kaldır');
    p.append(h('div', { class: 'titlebar' }, field('Grafik', st), field('Gösterim', md), clr, h('button', { class: 'btn', onclick: () => t.exportExcel(`${nm}Butcesi.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`${nm} Bütçesi ${D.year}`, '') }, 'PDF')),
      h('div', { class: 'split', style: { marginTop: 0 } }, h('div', { class: 'box ' + (isInc ? 'income' : 'expense') }, t.host), h('div', { class: 'box' }, chartHost)));
  };

  const generalTab = p => {
    const I = D.income, E = D.expense;
    const rows = [
      { kind: 'GELİR', planned: I.planned_total, actual: I.actual_total }, { kind: 'GİDER', planned: E.planned_total, actual: E.actual_total },
      { kind: 'NET', planned: I.planned_total - E.planned_total, actual: I.actual_total - E.actual_total }];
    rows.forEach(r => { r.remaining = r.planned - r.actual; r.ratio = r.planned ? r.actual / r.planned * 100 : 0; });
    const t = new DataTable({
      rows, wide: true, rowId: r => r.kind, stripe: false, hideFoot: true,
      rowClass: r => r.kind === 'GELİR' ? 'inc' : r.kind === 'GİDER' ? 'exp' : (r.actual < 0 ? 'tot-below' : 'tot-above'),
      columns: [{ key: 'kind', label: 'TÜR', width: 120 }, { key: 'planned', label: 'YILLIK BÜTÇE', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.planned) }, { key: 'actual', label: 'GERÇEKLEŞEN', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.actual) }, { key: 'remaining', label: 'KALAN', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.remaining) }, { key: 'ratio', label: 'GERÇEKLEŞME %', type: 'num', align: 'r', width: 130, fmt: r => r.kind === 'NET' ? '' : pctTxt(r.ratio) }],
      onDblClick: () => openChartWindow('Genel Bütçe', fn),
    });
    const fn = (w, hh) => Ch.cols(['GELİR', 'GİDER'], [{ name: 'Yıllık Bütçe', color: '#94a3b8', values: [I.planned_total, E.planned_total] }, { name: 'Gerçekleşen', color: Ch.INC, colors: [Ch.INC, Ch.BORDO], values: [I.actual_total, E.actual_total] }], { w, h: hh, title: `Genel Bütçe ${D.year}`, legendItems: [{ name: 'Yıllık Bütçe', color: '#94a3b8' }, { name: 'Gerçekleşen Gelir', color: Ch.INC }, { name: 'Gerçekleşen Gider', color: Ch.BORDO }], badge: `Gerçekleşme: ${pctTxt(rows[0].ratio)} / ${pctTxt(rows[1].ratio)}` });
    p.append(h('div', { style: { height: '170px', flex: 'none', display: 'flex' } }, t.host), h('div', { class: 'box', style: { flex: 1, marginTop: '10px' } }, chartBox(fn, `Genel Bütçe ${D.year}`)));
  };

  const overallTab = p => {
    const I = D.income, E = D.expense, ri = I.planned_total ? I.actual_total / I.planned_total * 100 : 0, re = E.planned_total ? E.actual_total / E.planned_total * 100 : 0;
    const fn = (w, hh) => Ch.cols(['GELİR', 'GİDER'], [{ name: 'TAHMİN', color: '#94a3b8', values: [I.planned_total, E.planned_total] }, { name: 'GERÇEKLEŞEN', color: Ch.INC, colors: [Ch.INC, Ch.BORDO], values: [I.actual_total, E.actual_total] }], { w, h: hh, title: 'BÜTÇE GERÇEKLEŞME KÜMÜLATİF DURUM', legendItems: [{ name: 'TAHMİN', color: '#94a3b8' }, { name: 'GERÇEKLEŞEN GELİR', color: Ch.INC }, { name: 'GERÇEKLEŞEN GİDER', color: Ch.BORDO }], badge: `Gelir ${pctTxt(ri)} · Gider ${pctTxt(re)}` });
    p.append(h('div', { class: 'titlebar' }, h('button', { class: 'btn dark', onclick: () => Print.chart('Bütçe Gerçekleşme Kümülatif Durum', fn(1000, 620)) }, 'PDF Yazdır')), h('div', { class: 'box', style: { flex: 1 } }, chartBox(fn, 'BÜTÇE GERÇEKLEŞME KÜMÜLATİF DURUM')));
  };

  const quarterTab = p => {
    let dir = 'income', cb = null; const checks = [1, 2, 3, 4].map(q => { const c = h('input', { type: 'checkbox' }); c.checked = true; c.onchange = () => draw(); return [q, c]; });
    const mkRows = () => D[dir].quarter_rows.map(r => ({ ...r, q: 'Ç' + r.quarter }));
    const t = new DataTable({
      rows: mkRows(), rowId: r => r.q + r.category, numbering: true, hideFoot: true, stripe: false, rowClass: r => (r.quarter % 2 ? 'q1' : ''),
      columns: [{ key: 'q', label: 'ÇEYREK', width: 80, align: 'c' }, { key: 'category', label: 'SINIF', width: 200 }, { key: 'planned', label: 'ÇEYREK PLANI', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.planned) }, { key: 'actual', label: 'GERÇEKLEŞEN', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.actual) }, { key: 'remaining', label: 'KALAN', type: 'num', align: 'r', width: 120, fmt: r => fmt(r.remaining), cls: r => sgn(r.remaining) }, { key: 'ratio', label: 'GERÇEKLEŞME %', type: 'num', align: 'r', width: 120, fmt: r => r.planned ? pctTxt(r.ratio) : '', cls: r => r.planned ? ratioCls(r.ratio) : '' }],
      totalRow: rows => ({ q: 'TOPLAM', planned: fmt(sum(rows, r => r.planned)), actual: fmt(sum(rows, r => r.actual)), remaining: fmt(sum(rows, r => r.remaining)) }), showTotal: () => true,
      onSelect: rows => { App.setSelection(App.selText(rows.length, sum(rows, r => r.actual), 0, 0)); draw(); },
      onDblClick: r => openClassDetail(dir, r.category),
    });
    const chartHost = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } });
    const fn = (w, hh) => {
      const s = t.getSelected();
      if (s.length) { const r = s[0]; return Ch.pie([{ label: 'Gerçekleşen', value: r.actual, color: dir === 'income' ? Ch.INC : Ch.EXP }, { label: 'Kalan', value: Math.max(0, r.remaining), color: '#cbd5e1' }], { w, h: hh, title: `${r.q} - ${r.category}`, center: pctTxt(r.ratio) }); }
      const qs = checks.filter(([, c]) => c.checked).map(([q]) => q), by = {};
      D[dir].quarter_rows.filter(r => qs.includes(r.quarter)).forEach(r => { by[r.category] = (by[r.category] || 0) + r.actual; });
      return Ch.pie(Object.entries(by).map(([label, value]) => ({ label, value })), { w, h: hh, title: `Çeyrek ${qs.join(', ')} - Gerçekleşen`, center: fmt(sum(Object.values(by), x => x)) });
    };
    cb = chartBox(fn, 'Çeyrek Performans'); chartHost.append(cb);
    function draw() { cb && cb.redraw && cb.redraw(); }
    const dsel = sel([['income', 'Gelir'], ['expense', 'Gider']], 'income', v => { dir = v; t.setRows(mkRows()); draw(); });
    p.append(h('div', { class: 'titlebar' }, field('Tür', dsel), ...checks.map(([q, c]) => h('label', { class: 'chk' }, c, 'Ç' + q)), h('button', { class: 'btn ghost', onclick: () => { t.sel.clear(); t.render(); t.fireSel(); draw(); } }, 'Seçimi Kaldır'), h('button', { class: 'btn dark', onclick: () => t.print(`Çeyrek Performans ${D.year}`, '') }, 'PDF')),
      h('div', { class: 'split', style: { marginTop: 0 } }, h('div', { class: 'box' }, t.host), h('div', { class: 'box' }, chartHost)));
  };

  const entryTab = async p => {
    const E = await App.api(`/api/budget/entry?year=${year.value}`);
    p.append(h('div', { class: 'note' }, 'Bütçe girişi web sürümünde salt okunurdur; plan ekleme/düzenleme masaüstü programından yapılır.'));
    const pt = new DataTable({
      rows: E.plans, rowId: r => r.id, numbering: true, defaultSort: { key: 'budget_class', dir: 1 },
      columns: [{ key: 'budget_year', label: 'YIL', width: 70, align: 'c' }, { key: 'budget_type', label: 'TÜR', width: 90, fmt: r => r.budget_type === 'income' ? 'Gelir' : 'Gider', cls: r => r.budget_type === 'income' ? 'inc' : 'exp' }, { key: 'budget_class', label: 'BÜTÇE SINIFI', width: 220 }, { key: 'planned_amount', label: 'PLANLANAN TUTAR', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.planned_amount) }],
      onContext: () => roMenu(['Plan Ekle', 'Düzenle', 'Sil']),
    });
    const rt = new DataTable({
      rows: E.rates, numbering: false, defaultSort: { key: 'rate_date', dir: -1 },
      columns: [{ key: 'rate_date', label: 'KUR TARİHİ', type: 'date', width: 110, fmt: r => dd(r.rate_date) }, { key: 'usd_try', label: 'USD/TRY', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.usd_try) }, { key: 'eur_try', label: 'EUR/TRY', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.eur_try) }],
    });
    p.append(h('div', { class: 'split', style: { marginTop: '8px' } }, h('div', { class: 'box' }, h('h3', {}, 'Yıllık Bütçe Planları'), pt.host), h('div', { class: 'box' }, h('h3', {}, 'Kur Tablosu'), rt.host)));
  };

  function build() {
    tabApi = tabs(box, [
      { label: 'Gelir Bütçesi', noscroll: true, build: dirTab('income') }, { label: 'Gider Bütçesi', noscroll: true, build: dirTab('expense') },
      { label: 'Genel Bütçe', noscroll: true, build: generalTab }, { label: 'Genel Gerçekleşme Grafiği', noscroll: true, build: overallTab },
      { label: 'Çeyrek Performans', noscroll: true, build: quarterTab }, { label: 'Bütçe Girişi', noscroll: true, build: entryTab }]);
  }
  rebuild();
};
