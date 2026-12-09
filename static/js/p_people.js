'use strict';
/* ============ Personel modülü ============ */
const flagText = r => [r.holiday ? 'Tatil Mesaisi' : '', r.leave ? 'İzin' : '', r.annual ? 'Yıllık İzin' : ''].filter(Boolean).join(', ');
const hm = min => { const m = Math.round(Math.abs(min)); return (min < 0 ? '-' : '') + Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
function monthNow() { const t = parseIso(App.meta.today); return `${t.y}-${String(t.m).padStart(2, '0')}`; }
function ymToDot(v) { const [y, m] = v.split('-'); return `${m}.${y}`; }

// 30 günlük sabit ay hesabı: işe giriş günü de hedef hesabına dahildir.
// Örnek: 225 saat hedef ve ayın 1'inde işe giriş -> 225 * 30 / 30 = 225 saat.
function personnelHireStartMonth(hireDate, year) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(hireDate || '').slice(0, 10));
  if (!m) return 1;
  const hireYear = Number(m[1]), hireMonth = Number(m[2]);
  if (hireYear > Number(year)) return 13;
  return hireYear === Number(year) ? hireMonth : 1;
}
function personnelMonthlyTargetHours(monthlyTarget, hireDate, year, month) {
  const baseMinutes = Number(monthlyTarget || 225) * 60;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(hireDate || '').slice(0, 10));
  if (!m || Number(m[1]) !== Number(year) || Number(m[2]) !== Number(month)) return baseMinutes / 60;
  const hireDay = Number(m[3]);
  // İşe giriş günü dahil: ayın 1'i için 30 gün, ayın 10'u için 21 gün.
  const eligibleDays = Math.max(0, 30 - Math.min(hireDay, 30) + 1);
  return Math.round(baseMinutes * eligibleDays / 30) / 60;
}

function attendanceCols() {
  return [
    { key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date, fmt: r => dd(r.date) },
    { key: 'entry', label: 'GİRİŞ', width: 70, align: 'c' }, { key: 'exit', label: 'ÇIKIŞ', width: 70, align: 'c' },
    { key: 'break', label: 'MOLA (dk)', width: 80, align: 'r', type: 'num' }, { key: 'hours', label: 'ÇALIŞMA', width: 80, align: 'c' },
    { key: 'flags', label: 'DURUM', width: 140, get: flagText, fmt: flagText }, { key: 'note', label: 'NOT', width: 220 }];
}
function openEmployeeDetail(e) {
  // Alan adları ve sırası masaüstündeki Personel Kartı penceresiyle aynıdır; Maaş Dökümü düğmesi burada durur.
  return openRecordWindow(`Personel Kartı - ${e.full_name}`, [['Sicil No', e.employee_no], ['Ad Soyad', e.full_name], ['Birim', e.department], ['Görev / Ünvan', e.position], ['Telefon', e.phone], ['E-posta', e.email], ['Doğum Tarihi', dd(e.birth_iso)], ['Yaş', e.age], ['İşe Giriş Tarihi', dd(e.hire_iso)], ['İşten Çıkış Tarihi', dd(e.exit_iso)], ['Çalışma Süresi', e.tenure], ['Durum', e.status], ['Not', e.note]],
    [h('button', { class: 'btn dark', onclick: () => openSalaryStatement(e.full_name) }, 'Maaş Dökümü'), ...(Edit.on() && e.id != null ? [h('button', { class: 'btn', onclick: () => Edit.editEmployee(e.id) }, 'Düzenle')] : [])]);
}

/** Masaüstündeki Personel Kartı > Maaş Dökümü işlevinin salt okunur web karşılığı. */
async function openSalaryStatement(employeeName) {
  const name = String(employeeName || '').trim();
  if (!name) { toast('Maaş dökümü için personel adı bulunamadı.'); return; }
  try {
    const d = await App.data('expense');
    const wanted = fk(name.trim());
    // Tam kişi adı + Maaş kategorisi eşleşmesi: başka personelin satırı döküme girmez.
    const rows = d.rows.filter(r => fk(String(r.person_name || '').trim()) === wanted && fk(String(r.expense_type1 || '').trim()) === fk('Maaş'));
    // Masaüstü maaş dökümündeki aynı alanlar ve tarih sırası kullanılır.
    const salaryKeys = new Set(['date', 'source', 'type', 'expense_type1', 'expense_type2', 'unit', 'person_name', 'description', 'amount_tl', 'amount_usd', 'amount_eur']);
    const salaryFields = d.fields.filter(f => salaryKeys.has(f.key));
    const t = new DataTable({
      rows, columns: txColumns(salaryFields), numbering: true, rowId: r => r.id, theme: 'exp',
      defaultSort: { key: 'date', dir: 1 },
      totalRow: view => ({ date: 'GENEL TOPLAM', amount_tl: fmt(sum(view, r => r.tl)), amount_usd: fmt(sum(view, r => r.usd)), amount_eur: fmt(sum(view, r => r.eur)) }),
      showTotal: () => true,
      onSelect: selected => App.setSelection(selSummaryOf(selected)),
      onDblClick: r => openTxDetail('expense', r, d.fields),
      onContext: (rows, e, r) => Edit.txMenu('expense', r),
    });
    const body = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '8px' } },
      h('div', { class: 'summary', style: { textAlign: 'left' } }, `${name} · Maaş kategorisindeki ${rows.length} gider kaydı`),
      ...(rows.length ? [] : [h('div', { class: 'note' }, 'Bu personel adına Maaş kategorisinde gider kaydı bulunamadı.')]),
      t.host);
    let w;
    w = Win.open({ title: `Maaş Dökümü - ${name}`, width: 1200, height: 640, body,
      foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`${name}_Maas_Dokumu.xlsx`) }, 'Excel'),
        h('button', { class: 'btn dark', onclick: () => t.print('Maaş Dökümü', name) }, 'PDF Yazdır'),
        h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  } catch (e) { toast(e.message || 'Maaş dökümü yüklenemedi.'); }
}
async function openMonthlyDetail(emp, period, target) {
  const d = await App.api(`/api/personnel/monthly-detail?employee_id=${emp.id}&period=${period}&target=${target || ''}`);
  const t = new DataTable({
    rows: d.rows, columns: attendanceCols(), numbering: true, defaultSort: { key: 'date', dir: 1 },
    rowClass: r => r.holiday || r.leave || r.annual ? 'okrow' : '',
    totalRow: rows => ({ date: 'TOPLAM', hours: hm(sum(rows, r => r.minutes)) }), showTotal: () => true,
    onContext: (rows, e, r) => Edit.menus.attendance(r),
  });
  const w = Win.open({ title: `Aylık Detay - ${emp.name || emp.full_name} - ${ymToDot(period)}`, width: 900, height: 620, body: t.host,
    foot: [h('button', { class: 'btn dark', onclick: () => t.print(`Aylık Detay - ${emp.name || emp.full_name}`, ymToDot(period)) }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}
async function openLeaveDetail(empId, name) {
  const d = await App.api(`/api/personnel/leave?employee_id=${empId}`);
  const t = new DataTable({
    rows: d.rows, numbering: true, defaultSort: { key: 'date', dir: -1 },
    columns: [{ key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date, fmt: r => dd(r.date) }, { key: 'holiday', label: 'TATİL', width: 70, align: 'c', fmt: r => r.holiday ? 'X' : '' }, { key: 'leave', label: 'İZİN', width: 70, align: 'c', fmt: r => r.leave ? 'X' : '' }, { key: 'annual', label: 'YILLIK İZİN', width: 90, align: 'c', fmt: r => r.annual ? 'X' : '' }],
    totalRow: rows => ({ date: 'TOPLAM', holiday: sum(rows, r => r.holiday), leave: sum(rows, r => r.leave), annual: sum(rows, r => r.annual) }), showTotal: () => true,
  });
  const w = Win.open({ title: `İzin Detayı - ${name}`, width: 640, height: 560, body: t.host, foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}

/** Masaüstündeki "Tüm Personellerin Performansı" penceresi: çubuk <-> çizgi (çift tık), ay filtreleri, sınır çizgisi, yazdır */
/** Masaüstündeki "Tüm Personellerin Performansı" penceresinin web karşılığı. */
function openGeneralPerformanceChart(data) {
  if (!data.rows.length) { toast('Grafik oluşturmak için personel kaydı bulunamadı.'); return; }
  const st = { mode: 'bar', months: new Array(12).fill(true) };
  const area = h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto', background: '#f4f6fa', border: 'none', borderRadius: '0', cursor: 'pointer', userSelect: 'none' }, title: 'Çubuk / çizgi görünümü için çift tıklayın' });
  const summary = h('div', { style: { textAlign: 'center', fontWeight: 700, fontSize: '13px', color: '#315a70', padding: '4px' } }, 'Seçili ayların personel bazında toplamı hesaplanıyor…');
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px', flex: 1, minHeight: 0, background: '#f4f6fa' } },
    h('div', { style: { textAlign: 'center', padding: '2px 0' } },
      h('div', { style: { fontSize: '21px', fontWeight: 700, color: '#172b45' } }, `TÜM PERSONELLERİN ÇALIŞMA PERFORMANSI - ${data.year}`),
      h('div', { class: 'muted' }, `Birim/personel bazında çalışma süresi • Tamamlanan ay: ${data.cutoff_month} • Hedefler işe giriş tarihine göre kişiselleştirilir`)),
    summary, area);
  const fmtHours = v => Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const svg = (W, H) => {
    const selected = st.months.map((on, i) => on && i < data.cutoff_month ? i : -1).filter(i => i >= 0);
    const visible = data.rows.map(r => {
      const idx = selected.filter(i => Number(r.start_month || 1) <= i + 1 && i + 1 <= Number(r.end_month || 0));
      if (!idx.length) return null;
      const values = (r.month_minutes || []).map(m => Number(m || 0) / 60);
      const actual = idx.reduce((total, i) => total + values[i], 0);
      const target = idx.reduce((total, i) => total + personnelMonthlyTargetHours(data.target_hours, r.hire_date, data.year, i + 1), 0);
      return { r, idx, values, actual, target };
    }).filter(Boolean);

    if (!selected.length || !visible.length) {
      summary.textContent = 'Seçili aylarda çalışma dönemi bulunan personel yok.';
      return Ch.empty(W, H, 'Seçilen aylarda çalışma dönemi bulunan personel yok.');
    }

    const actualTotal = visible.reduce((total, item) => total + item.actual, 0);
    const targetTotal = visible.reduce((total, item) => total + item.target, 0);
    const completion = targetTotal > 0 ? actualTotal / targetTotal * 100 : 0;
    summary.textContent = `GERÇEKLEŞEN ${fmtHours(actualTotal)} saat  •  KİŞİSEL HEDEF ${fmtHours(targetTotal)} saat  •  GENEL TAMAMLANMA %${completion.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;

    if (st.mode === 'bar') {
      // Her personelin hedefi kendi satırında ölçeklenir; toplam hedef x eksenini büyütmez.
      return Ch.perfBars(visible.map(item => ({
        name: item.r.name, sub: item.r.department, value: item.actual, target: item.target,
      })), { w: W, h: H });
    }
    return Ch.perfLanes(visible.map(item => ({
      name: item.r.name, sub: item.r.department, values: item.values, idx: item.idx,
    })), selected, MONTHS, { w: W, h: H });
  };
  const draw = () => { area.innerHTML = svg(Math.max(1000, area.clientWidth - 4), Math.max(300, area.clientHeight - 4)); };
  area.addEventListener('dblclick', () => { st.mode = st.mode === 'bar' ? 'line' : 'bar'; draw(); });
  const allCb = h('input', { type: 'checkbox', checked: true });
  const mcbs = MONTHS.map((m, i) => { const c = h('input', { type: 'checkbox', checked: true }); c.onchange = () => { st.months[i] = c.checked; allCb.checked = st.months.every(Boolean); draw(); }; return [m, c]; });
  allCb.onchange = () => { st.months.fill(allCb.checked); mcbs.forEach(([, c]) => { c.checked = allCb.checked; }); draw(); };
  const lab = (t, c) => h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap', fontSize: '13px' } }, c, t);
  const monthGrid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '5px 8px', padding: '6px 2px' } }, ...mcbs.map(([m, c]) => lab(m, c)));
  const monthFilters = h('details', { style: { flex: '0 0 auto', padding: '2px 6px', border: '1px solid var(--line)', borderRadius: '6px', background: 'var(--panel, #fff)' } },
    h('summary', { style: { cursor: 'pointer', fontWeight: 600, fontSize: '13px', padding: '3px 0' } }, 'Ay filtreleri · Aç/Kapat'),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } }, lab('Tümünü Seç', allCb), monthGrid));
  body.append(monthFilters);
  const w = Win.open({ title: `Tüm Personellerin Performansı - ${data.year}`, maximized: true, body,
    foot: [h('button', { class: 'btn dark', onclick: () => Print.chart(`Tüm Personellerin Performansı - ${data.year}`, svg(1500, 760)) }, 'Yazdır'),
      h('button', { class: 'btn', onclick: () => w.close() }, 'Pencereyi Kapat')] });
  draw(); new ResizeObserver(draw).observe(area);
  return w;
}

Pages.personnel = async host => {
  host.append(titlebar('Personel', 'Personel kartları, aylık icmal, performans, izin ve giriş/çıkış'));
  const box = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }); host.append(box);
  const defTarget = App.meta.personnel_target_hours;
  tabs(box, [
    { label: 'Personel Kartları', noscroll: true, build: async p => {
      const d = await App.api('/api/personnel/employees');
      let t;
      t = new DataTable({
        rows: d.rows, rowId: r => r.id, numbering: true, defaultSort: { key: 'full_name', dir: 1 },
        columns: [
          // Masaüstü Personel Kartları tablosu: Sicil No, Ad Soyad, Birim, Görev / Ünvan, Telefon, Yaş, İşe Giriş, İşten Çıkış Tarihi, Çalışma Süresi, Durum
          { key: 'employee_no', label: 'SİCİL NO', width: 90 }, { key: 'full_name', label: 'AD SOYAD', width: 190 }, { key: 'department', label: 'BİRİM', width: 150 },
          { key: 'position', label: 'GÖREV / ÜNVAN', width: 150 }, { key: 'phone', label: 'TELEFON', width: 120 },
          { key: 'age', label: 'YAŞ', type: 'num', align: 'c', width: 60, get: r => (r.age === '' ? '' : Number(r.age)), fmt: r => r.age },
          { key: 'hire_iso', label: 'İŞE GİRİŞ', type: 'date', align: 'c', width: 100, fmt: r => dd(r.hire_iso) },
          { key: 'exit_iso', label: 'İŞTEN ÇIKIŞ TARİHİ', type: 'date', align: 'c', width: 130, fmt: r => dd(r.exit_iso) },
          { key: 'tenure', label: 'ÇALIŞMA SÜRESİ', type: 'num', align: 'c', width: 140, get: r => r.tenure_days, fmt: r => r.tenure },
          { key: 'status', label: 'DURUM', align: 'c', width: 80 }],
        rowClass: r => r.status && r.status !== 'Aktif' ? 'warnrow' : '',
        onSelect: rows => App.setSelection(App.selText(rows.length, 0, 0, 0)),
        // Maaş Dökümü yalnızca personel satırına çift tıklanınca açılan kart penceresindedir.
        onDblClick: openEmployeeDetail,
        onContext: (rows, e, r) => [{ label: 'Kartı göster (çift tık)', onClick: () => openEmployeeDetail(r) }, '-', ...Edit.menus.employeeNew(), ...Edit.menus.employee(r)],
      });
      p.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['employee_no', 'full_name', 'department', 'position', 'status'])) : d.rows)), h('button', { class: 'btn', onclick: () => t.exportExcel('Personel.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Personel Kartları', '') }, 'PDF'),
        Edit.toolBtn('Yeni Personel', () => Edit.editEmployee(), { cls: 'save' }),
        Edit.toolBtn('Düzenle', r => Edit.editEmployee(r.id), { needsSel: () => t.getSelected()[0] || null }),
        Edit.toolBtn('Sil', r => Edit.deleteEmployee(r.id), { cls: 'danger', needsSel: () => t.getSelected()[0] || null })), t.host);
    } },
    { label: 'Aylık Personel İcmali', noscroll: true, build: async p => {
      const per = h('input', { type: 'month', value: monthNow() }), tg = h('input', { type: 'number', value: defTarget, style: { width: '80px' }, min: 0 });
      const t = new DataTable({
        rows: [], rowId: r => r.id, numbering: true,
        columns: [{ key: 'employee_no', label: 'SİCİL', width: 80 }, { key: 'name', label: 'AD SOYAD', width: 200 }, { key: 'days', label: 'GÜN', type: 'num', align: 'r', width: 70 }, { key: 'hours', label: 'ÇALIŞILAN', width: 100, align: 'c', get: r => r.minutes, type: 'num', fmt: r => r.hours }, { key: 'target', label: 'HEDEF', width: 100, align: 'c', get: r => r.target_minutes, type: 'num', fmt: r => r.target }, { key: 'difference', label: 'FARK', width: 100, align: 'c' }, { key: 'status', label: 'DURUM', width: 240 }],
        rowClass: r => r.warning ? 'warnrow' : 'okrow',
        onSelect: rows => App.setSelection(App.selText(rows.length, 0, 0, 0)),
        onDblClick: r => openMonthlyDetail(r, per.value, tg.value), onContext: (rows, e, r) => [{ label: 'Aylık detay (çift tık)', onClick: () => openMonthlyDetail(r, per.value, tg.value) }],
      });
      const load = async () => { try { const d = await App.api(`/api/personnel/monthly?period=${per.value}&target=${tg.value}`); t.setRows(d.rows); } catch (e) { toast(e.message); } };
      per.onchange = load; tg.onchange = load;
      p.append(h('div', { class: 'titlebar' }, field('Dönem', per), field('Aylık hedef saat', tg), h('button', { class: 'btn', onclick: () => t.exportExcel('AylikIcmal.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Aylık Personel İcmali', ymToDot(per.value)) }, 'PDF')), t.host);
      load();
    } },
    { label: 'Personel Performans', noscroll: true, build: async p => {
      const per = h('input', { type: 'month', value: monthNow() }), tg = h('input', { type: 'number', value: defTarget, style: { width: '80px' } }); let data = null;
      const mcols = MON3.map((m, i) => ({ key: 'm' + i, label: m.toUpperCase(), width: 62, align: 'c', get: r => r.month_minutes[i], type: 'num', fmt: r => r.months[i] }));
      const t = new DataTable({
        rows: [], wide: true, rowId: r => r.id, numbering: true,
        columns: [{ key: 'department', label: 'BİRİM', width: 120 }, { key: 'name', label: 'AD SOYAD', width: 170 }, ...mcols, { key: 'worked', label: 'ÇALIŞILAN', width: 90, align: 'c' }, { key: 'required', label: 'HEDEF', width: 90, align: 'c' }, { key: 'difference', label: 'FARK', width: 90, align: 'c', get: r => r.diff_minutes, type: 'num', fmt: r => r.difference, cls: r => r.diff_minutes < 0 ? 'neg' : 'pos' },
          { key: 'holiday', label: 'TATİL MESAİSİ', width: 110, align: 'c', get: r => r.flags.holiday, type: 'num' }, { key: 'leave', label: 'İZİN', width: 60, align: 'c', get: r => r.flags.leave, type: 'num' }, { key: 'annual', label: 'Y.İZİN', width: 60, align: 'c', get: r => r.flags.annual, type: 'num' }],
        onSelect: rows => App.setSelection(App.selText(rows.length, 0, 0, 0)),
        onDblClick: r => singleChart(r), onContext: (rows, e, r) => [{ label: 'Personel grafiği (çift tık)', onClick: () => singleChart(r) }, { label: 'Genel Performans Grafiği', onClick: generalChart }],
      });
      const singleChart = r => {
        // Masaüstündeki _personnel_show_performance_chart() ile aynı başlangıç ayı:
        // yıl içindeki işe giriş ayından önceki aylar grafikte yer almaz.
        const hireStartMonth = personnelHireStartMonth(r.hire_date, data.year);
        const monthIndexes = [];
        for (let i = Math.max(0, hireStartMonth - 1); i < Math.max(0, Number(data.cutoff_month || 0)); i++) monthIndexes.push(i);
        const labels = monthIndexes.map(i => MONTHS[i]);
        const actualHours = monthIndexes.map(i => Number(r.month_minutes && r.month_minutes[i] || 0) / 60);
        const targetHours = monthIndexes.map(i => personnelMonthlyTargetHours(data.target_hours, r.hire_date, data.year, i + 1));
        return openChartWindow(`${r.name} - Aylık Çalışma (saat)`, (w, hh, mode) => {
          if (!labels.length) return Ch.empty(w, hh, 'Bu personel için gösterilecek tamamlanmış çalışma ayı bulunmuyor.');
          if (mode === 'line') {
            return Ch.line(labels, [
              { name: 'Gerçekleşen çalışma saati', color: '#2878b5', values: actualHours },
              { name: 'Aylık hedef', color: '#f28c28', values: targetHours },
            ], { w, h: hh, title: `${r.name} - ${data.year}`, valueLabels: [0] });
          }
          return Ch.cols(labels, [
            { name: 'Gerçekleşen çalışma saati', color: '#2563eb', values: actualHours },
            { name: 'Aylık hedef', color: '#f59e0b', values: targetHours },
          ], { w, h: hh, title: `${r.name} - ${data.year}` });
        }, null, { modes: ['bar', 'line'] });
      };
      const generalChart = () => data && openGeneralPerformanceChart(data);
      const load = async () => { try { data = await App.api(`/api/personnel/performance?period=${per.value}&target=${tg.value}`); t.setRows(data.rows); info.textContent = `Rapor tarihi: ${data.report_date} · Dönem sonu: ${MONTHS[data.cutoff_month - 1] || ''} · Hedef: ${data.target_hours} saat/ay`; } catch (e) { toast(e.message); } };
      const info = h('span', { class: 'muted' });
      per.onchange = load; tg.onchange = load;
      p.append(h('div', { class: 'titlebar' }, field('Dönem', per), field('Aylık hedef saat', tg), h('button', { class: 'btn donut', onclick: generalChart }, 'Genel Performans Grafiği'), h('button', { class: 'btn', onclick: () => t.exportExcel('Performans.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Personel Performans', info.textContent) }, 'PDF'), info), t.host);
      load();
    } },
    { label: 'Mesai / İzin Takip', noscroll: true, build: async p => {
      let d = await App.api('/api/personnel/leave');
      const emp = sel([['', 'Tüm personel'], ...d.employees.map(e => [e.id, e.label])], '');
      const per = h('input', { type: 'month' });
      const t = new DataTable({
        rows: d.rows, rowId: r => r.id, numbering: true, defaultSort: { key: 'date', dir: -1 },
        columns: [{ key: 'date', label: 'TARİH', type: 'date', width: 96, align: 'c', get: r => r.date, fmt: r => dd(r.date) }, { key: 'no', label: 'SİCİL', width: 80 }, { key: 'name', label: 'AD SOYAD', width: 180 }, { key: 'department', label: 'BİRİM', width: 130 }, { key: 'position', label: 'GÖREV / ÜNVAN', width: 140 }, { key: 'holiday', label: 'TATİL MESAİSİ', width: 110, align: 'c', fmt: r => r.holiday ? 'X' : '' }, { key: 'leave', label: 'İZİN', width: 70, align: 'c', fmt: r => r.leave ? 'X' : '' }, { key: 'annual', label: 'Y.İZİN', width: 70, align: 'c', fmt: r => r.annual ? 'X' : '' }],
        totalRow: rows => ({ date: 'TOPLAM', holiday: sum(rows, r => r.holiday), leave: sum(rows, r => r.leave), annual: sum(rows, r => r.annual) }), showTotal: () => true,
        onSelect: rows => App.setSelection(App.selText(rows.length, 0, 0, 0)),
        onDblClick: r => openLeaveDetail(r.employee_id, r.name), onContext: (rows, e, r) => [{ label: 'Kişinin izin detayları (çift tık)', onClick: () => openLeaveDetail(r.employee_id, r.name) }],
      });
      const load = async () => { const q = []; if (emp.value) q.push('employee_id=' + emp.value); if (per.value) q.push('period=' + ymToDot(per.value)); try { t.setRows((await App.api('/api/personnel/leave?' + q.join('&'))).rows); } catch (e) { toast(e.message); } };
      emp.onchange = load; per.onchange = load;
      p.append(h('div', { class: 'titlebar' }, field('Personel', emp), field('Dönem', per), h('button', { class: 'btn ghost', onclick: () => { per.value = ''; emp.value = ''; load(); } }, 'Temizle'), h('button', { class: 'btn', onclick: () => t.exportExcel('IzinTakip.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Mesai / İzin Takip', '') }, 'PDF')), t.host);
    } },
    { label: 'Günlük Giriş / Çıkış', noscroll: true, build: async p => {
      const d = await App.api('/api/personnel/attendance');
      const cols = [{ key: 'employee', label: 'PERSONEL', width: 180 }, ...attendanceCols().map(c => (c.key === 'flags' || c.key === 'note') ? { ...c, hAlign: 'c' } : c)];
      const t = new DataTable({
        rows: d.rows, rowId: r => r.id, numbering: true, defaultSort: { key: 'date', dir: -1 }, columns: cols,
        rowClass: r => r.holiday || r.leave || r.annual ? 'okrow' : '',
        totalRow: rows => ({ employee: 'TOPLAM', hours: hm(sum(rows, r => r.minutes)) }), showTotal: tb => tb.isFiltered(),
        onSelect: rows => App.setSelection(App.selText(rows.length, 0, 0, 0)),
        onDblClick: r => openRecordWindow('Giriş / Çıkış Kaydı', [['Personel', r.employee], ['Tarih', dd(r.date)], ['Giriş', r.entry], ['Çıkış', r.exit], ['Mola (dk)', r.break], ['Çalışma', r.hours], ['Durum', flagText(r)], ['Not', r.note]]),
        onContext: (rows, e, r) => [...Edit.menus.attendanceNew(), ...(r ? Edit.menus.attendance(r) : [])],
      });
      p.append(h('div', { class: 'titlebar' }, searchBox(v => t.setRows(v ? d.rows.filter(r => rowMatches(r, v, ['employee', 'date', 'note'])) : d.rows)), h('button', { class: 'btn', onclick: () => t.exportExcel('GirisCikis.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Günlük Giriş / Çıkış', '') }, 'PDF'),
        Edit.toolBtn('Yeni Kayıt', () => Edit.editAttendance(null), { cls: 'save' }),
        Edit.toolBtn('Düzenle', r => Edit.editAttendance(r.id), { needsSel: () => t.getSelected()[0] || null }),
        Edit.toolBtn('Sil', r => Edit.deleteAttendance(r.id), { cls: 'danger', needsSel: () => t.getSelected()[0] || null })), t.host);
    } },
  ]);
};
