'use strict';
/* Taahhüt Takip — masaüstü commit_build_rows ile aynı hesap (görüntüleme). */
(() => {
  const START = 2026, EPS = 0.005, CURS = ['TL', 'USD', 'EURO'];
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const fold = s => String(s || '').trim().replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/[çğıöşü]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c]));
  const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  const add = a => r2(a.reduce((s, v) => s + v, 0));
  const q = (sql, p = []) => { try { return LocalApi.raw.all(sql, p); } catch (e) { if (/no such (table|column)/.test(e.message)) return []; throw e; } };
  const json = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
  const ymd = v => { const s = String(v || ''); let m = /^(\d{4})[-/](\d{1,2})/.exec(s); if (m) return [+m[1], +m[2]]; m = /^\d{1,2}[./-](\d{1,2})[./-](\d{4})/.exec(s); return m ? [+m[2], +m[1]] : null; };
  const isIlce = n => fold(String(n || '').trim().split(/\s+/).pop().replace(/^[.,;:\-()[\]]+|[.,;:\-()[\]]+$/g, '')) === 'ilce';

  function items() {
    const list = q('SELECT id,name,item_key,infak_types,sort_order FROM commitment_items ORDER BY sort_order,id').map(r => ({ id: r.id, name: r.name, key: r.item_key || '', rules: json(r.infak_types, []) }));
    if (!list.some(i => i.key === 'genel')) list.unshift({ id: -2, name: 'Genel Taahhüt', key: 'genel', rules: ['*'] });
    if (!list.some(i => i.key === 'aidat')) list.unshift({ id: -1, name: 'Aidat', key: 'aidat', rules: ['~aidat'] });
    return list;
  }
  const matches = (rules, text) => { const t = fold(text); return rules.some(x => x === '*' || (String(x)[0] === '~' ? t.includes(fold(String(x).slice(1))) : fold(x) === t)); };
  function allocate(dues, pays) {
    const ap = Array(12).fill(0); let credit = 0;
    for (let m = 0; m < 12; m++) {
      const due = Math.max(dues[m], 0), own = Math.min(pays[m], due); ap[m] += own; let extra = pays[m] - own;
      const need = due - ap[m]; if (need > EPS && credit > EPS) { const u = Math.min(credit, need); ap[m] += u; credit -= u; }
      for (let j = 0; j < m && extra > EPS; j++) { const open = Math.max(dues[j], 0) - ap[j]; if (open > EPS) { const u = Math.min(open, extra); ap[j] += u; extra -= u; } }
      if (extra > EPS) credit += extra;
    }
    return [ap.map(r2), r2(credit)];
  }
  function build(year) {
    const list = items(), parties = q('SELECT * FROM parties ORDER BY id'), plans = new Map(), card = new Map(), first = new Map(), paid = new Map(), now = new Date();
    q('SELECT * FROM party_commitment_plans WHERE plan_year=?', [year]).forEach(p => plans.set(p.party_id + ':' + p.item_id, p));
    q('SELECT party_id,item_id,amount FROM party_item_amounts').forEach(a => card.set(a.party_id + ':' + a.item_id, num(a.amount)));
    parties.forEach(p => { const k = fold(p.name); if (!first.has(k)) first.set(k, p.id); });
    q('SELECT * FROM income').forEach(r => {
      const id = first.get(fold(r.person_name)), d = ymd(r.date), st = fold(r.collection_status);
      if (id == null || !d || d[0] !== year || st.includes('iptal') || st.includes('karsilik')) return;
      if (!paid.has(id)) paid.set(id, []); paid.get(id).push({ m: d[1] - 1, infak: r.infak_type, TL: num(r.amount_tl), USD: num(r.amount_usd), EURO: num(r.amount_eur) });
    });
    const rows = [];
    parties.forEach(p => {
      const group = isIlce(p.name) ? 'ilce' : 'kisi', before = rows.length;
      list.forEach(it => {
        const key = p.id + ':' + it.id, plan = plans.get(key);
        if (!plan && year < START) return;   // cari karttaki tutarlar 2026'dan itibaren geçerli
        const base = it.key === 'aidat' ? num(p.aidat) : it.key === 'genel' ? num(p.taahhut) : ((plan && num(plan.amount)) || card.get(key) || 0);
        const mode = plan && /^(monthly|yearly)$/.test(plan.mode) ? plan.mode : (it.key === 'aidat' ? 'monthly' : 'yearly');
        const cur = plan && CURS.includes(String(plan.currency).toUpperCase()) ? String(plan.currency).toUpperCase() : 'TL';
        const part = r2(base / 12), dues = mode === 'monthly' ? Array(12).fill(r2(base)) : [...Array(11).fill(part), r2(base - part * 11)];
        Object.entries(plan ? json(plan.month_amounts, {}) : {}).forEach(([m, v]) => { if (+m >= 1 && +m <= 12) dues[m - 1] = r2(num(v)); });
        if (dues.reduce((s, v) => s + Math.abs(v), 0) <= EPS) return;
        const pays = Array(12).fill(0); (paid.get(p.id) || []).forEach(x => { if (matches(it.rules, x.infak)) pays[x.m] += x[cur]; });
        const [applied, credit] = allocate(dues, pays.map(r2)), rem = dues.map((v, m) => r2(Math.max(v - applied[m], 0)));
        const status = dues.map((v, m) => {
          if (v <= EPS) return '—'; if (rem[m] <= EPS) return 'Ödendi';
          const diff = year * 12 + m - (now.getFullYear() * 12 + now.getMonth());
          if (diff < 0) return `Gecikmiş (${Math.max(0, Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(year, m + 1, 0)) / 864e5))} gün)`;
          return diff === 0 ? (rem[m] < v - EPS ? 'Kısmi ödendi' : 'Bu ay açık') : 'Vadesi gelmedi';
        });
        const late = status.map((s, m) => s.startsWith('Gecikmiş') ? rem[m] : 0), omonths = late.filter(v => v > 0).length, due = add(dues), remaining = add(rem);
        rows.push({ id: key, group, name: p.name, item: it.name, cur, mode: mode === 'monthly' ? 'Aylık' : 'Yıllık/12', due, paid: add(pays), remaining, overdue: add(late), omonths, credit,
          state: omonths ? 'Gecikmiş' : remaining <= EPS && due > EPS ? 'Tamamlandı' : 'Güncel', months: MONTHS.map((n, m) => ({ id: m, month: n, due: dues[m], pay: r2(pays[m]), applied: applied[m], remaining: rem[m], state: status[m] })) });
      });
      if (group === 'ilce' && rows.length === before) rows.push({ id: p.id + ':0', group, name: p.name, item: '(taahhüt tanımlı değil)', cur: 'TL', mode: '', due: 0, paid: 0, remaining: 0, overdue: 0, omonths: 0, credit: 0, state: '', months: [] });
    });
    return rows;
  }

  // Farklı para birimleri toplanmaz; her biri ayrı yazılır.
  const total = (v, get) => { const used = CURS.filter(c => v.some(r => r.cur === c)); return used.map(c => fmt(add(v.filter(r => r.cur === c).map(get))) + (used.length > 1 ? ' ' + c : '')).join(' · '); };
  const money = (key, label, width = 120) => ({ key, label, width, type: 'num', align: 'r', fmt: r => r[key] ? fmt(r[key]) : '' });
  Pages.commit = host => {
    host.append(titlebar('Taahhüt Takip', 'Cari kartlardaki taahhütlerin aylık vade, ödeme ve gecikme takibi.'));
    const now = new Date().getFullYear();
    let year = now, group = 'kisi', rows = [];
    const search = h('input', { type: 'text', class: 'ainp', placeholder: 'Ara…' });
    const lateOnly = h('input', { type: 'checkbox' });
    const years = sel(Array.from({ length: 21 }, (_, i) => [String(2020 + i), String(2020 + i)]), String(now), v => { year = +v; load(); });
    const itemSel = sel([['', 'Tüm Kalemler'], ...items().map(i => [i.name, i.name])], '', () => show());
    const summary = h('div', { class: 'note' }), title = h('b', {}, 'Aylık döküm için bir kayıt seçin.');
    const detail = new DataTable({ rows: [], rowId: r => r.id, showTotal: () => false,
      columns: [{ key: 'month', label: 'AY', width: 90, get: r => r.id, fmt: r => r.month }, money('due', 'VADE TUTARI'), money('pay', 'O AY ÖDEME'), money('applied', 'KAPANAN'), money('remaining', 'KALAN'), { key: 'state', label: 'DURUM', width: 160 }] });
    const table = new DataTable({ rows: [], rowId: r => r.id, rowClass: r => r.state === 'Gecikmiş' ? 'c-late' : r.state === 'Tamamlandı' ? 'c-done' : '', defaultSort: { key: 'name', dir: 1 }, showTotal: () => true, onView: t => summarize(t),
      totalRow: v => ({ name: 'GENEL TOPLAM', ...Object.fromEntries(['due', 'paid', 'remaining', 'overdue'].map(k => [k, total(v, r => r[k])])), omonths: String(v.reduce((s, r) => s + r.omonths, 0)) }),
      onSelect: s => { const r = s[0]; title.textContent = r ? `${r.name} — ${r.item} (${year}, ${r.cur})` + (r.credit ? ` · Fazla ödeme: ${fmt(r.credit)}` : '') : 'Aylık döküm için bir kayıt seçin.'; detail.setRows(r ? r.months : []); },
      columns: [{ key: 'name', label: 'AD / CARİ KART', width: 220 }, { key: 'item', label: 'KALEM', width: 140 }, { key: 'cur', label: 'BİRİM', width: 60, align: 'c' }, { key: 'mode', label: 'HESAP', width: 90, align: 'c' },
        money('due', 'YILLIK TAAHHÜT'), money('paid', 'ÖDENEN'), money('remaining', 'KALAN'), money('overdue', 'GECİKEN TUTAR'), { key: 'omonths', label: 'GECİKEN AY', width: 90, align: 'c' }, { key: 'state', label: 'DURUM', width: 110 }] });
    function show() {
      const needle = fold(search.value);
      const list = rows.filter(r => r.group === group && (!itemSel.value || r.item === itemSel.value) && (!needle || fold(r.name).includes(needle)) && (!lateOnly.checked || r.omonths));
      table.setRows(list); summarize(); detail.setRows([]); title.textContent = 'Aylık döküm için bir kayıt seçin.';
    }
    function summarize(t = table) {
      const list = t.view;
      const totals = CURS.map(c => { const p = list.filter(r => r.cur === c); const t = k => fmt(add(p.map(r => r[k]))); return p.length ? `${c}: Taahhüt ${t('due')} · Ödenen ${t('paid')} · Kalan ${t('remaining')} · Geciken ${t('overdue')}` : ''; }).filter(Boolean);
      summary.textContent = `${list.length} satır` + (totals.length ? ' | ' + totals.join(' | ') : ' | Bu görünümde taahhüt kaydı yok.');
    }
    function load() { rows = build(year); show(); }
    const gbtn = [['kisi', 'Kişiler'], ['ilce', 'İlçeler']].map(([k, l]) => h('button', { class: 'btn' + (k === group ? ' primary' : ''), onclick: () => { group = k; gbtn.forEach((b, i) => b.classList.toggle('primary', i === (k === 'kisi' ? 0 : 1))); show(); } }, l));
    function icmal() {
      const list = table.view;
      // Farklı para birimleri toplanmaz; her biri ayrı yazılır.
      const t = new DataTable({ rows: list, rowId: r => r.id, showTotal: () => true,
        totalRow: v => ({ name: 'GENEL TOPLAM', ...Object.fromEntries(MONTHS.map((_, m) => ['m' + m, total(v, r => r.months[m] ? r.months[m].remaining : 0)])), remaining: total(v, r => r.remaining) }), columns: [{ key: 'name', label: 'AD / CARİ KART', width: 200 }, { key: 'item', label: 'KALEM', width: 130 }, { key: 'cur', label: 'BİRİM', width: 60 },
        ...MONTHS.map((n, m) => ({ key: 'm' + m, label: n.toLocaleUpperCase('tr'), width: 95, type: 'num', align: 'r', get: r => r.months[m] ? r.months[m].remaining : 0, fmt: r => r.months[m] && r.months[m].remaining ? fmt(r.months[m].remaining) : '' })), { ...money('remaining', 'TOPLAM KALAN', 150), cls: r => r.remaining > 0 ? 'c-kalan c-red' : 'c-kalan', totalCls: 'c-red' }] });
      const w = Win.open({ title: `Taahhüt İcmali (aylık kalan) - ${year}`, width: 1200, height: 640, body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, t.host),
        foot: [h('button', { class: 'btn', onclick: () => t.exportExcel(`Taahhut_Icmali_${year}.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(`Taahhüt İcmali ${year}`, '') }, 'PDF'), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
    }
    search.oninput = show; lateOnly.onchange = show;
    const bar = (...c) => h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '0 0 8px' } }, ...c);
    const box = t => h('div', { style: { display: 'flex', flexDirection: 'column', height: '46vh', minHeight: '260px', marginBottom: '10px' } }, t.host);
    host.append(bar(...gbtn, 'Yıl:', years, search, itemSel, h('label', {}, lateOnly, ' Yalnızca gecikenler'),
      h('button', { class: 'btn', onclick: icmal }, 'İcmal Tablosu'), h('button', { class: 'btn', onclick: () => table.exportExcel(`Taahhut_Takip_${year}.xlsx`) }, 'Excel'), h('button', { class: 'btn dark', onclick: () => table.print(`Taahhüt Takip ${year}`, '') }, 'PDF')),
      summary, box(table), title, box(detail));
    load();
    // ADMIN düğmeleri görür fakat kullanamaz (pasif); düzenleme yalnızca MEKSOFTDATA'dadır.
    const locked = !Writer.canPlan();
    if (locked && !(typeof Auth !== 'undefined' && Auth.user && Auth.user.key === 'admin')) return;
    const refresh = () => { const i = itemSel.value; itemSel.replaceChildren(...[['', 'Tüm Kalemler'], ...items().map(x => [x.name, x.name])].map(([v, l]) => h('option', { value: v }, l))); itemSel.value = i; load(); };
    const selected = () => table.getSelected()[0];
    const btn = (l, fn) => { const b = h('button', { class: 'btn primary', onclick: Edit.guard(fn) }, l); if (locked) { b.disabled = true; b.title = 'Yalnızca MEKSOFTDATA kullanabilir.'; } return b; };
    host.insertBefore(bar(btn('Taahhüt Ekle / Düzenle', () => pickPlan(selected(), () => year, refresh)),
      btn('Planı Kaldır', async () => {
        const r = selected(); if (!r) return toast('Önce bir kayıt seçin.');
        const [p, i] = r.id.split(':').map(Number);
        const found = q('SELECT id FROM party_commitment_plans WHERE party_id=? AND item_id=? AND plan_year=?', [p, i, year])[0];
        if (!found) return toast('Bu kayıt için bu yıla ait plan yok.');
        if (await Edit.confirmBox({ title: 'Planı Kaldır', text: `${r.name} — ${r.item} (${year}) planı silinsin mi?`, okLabel: 'Sil', danger: true })) { Writer.planOp({ kind: 'delete', table: 'party_commitment_plans', ref: { match: { party_id: p, item_id: Writer.tokenFor('commitment_items', i), plan_year: year } } }); refresh(); }
      }),
      btn('Kalemleri Yönet', () => manageItems(refresh)),
      btn("Web'e Gönder", async () => { const r = await Writer.send({ interactive: true }); toast(r.status === 'uploaded' ? `${r.count} değişiklik gönderildi.` : r.status === 'empty' ? 'Gönderilecek değişiklik yok.' : 'Gönderilemedi: ' + r.error, 3500); })), summary);
  };

  function pickPlan(row, getYear, done) {
    const parties = q('SELECT * FROM parties ORDER BY name COLLATE NOCASE'), list = items().filter(i => i.id > 0);
    if (!parties.length || !list.length) return toast('Cari kart veya kalem yok. Masaüstü programı bir kez açıp "Web\'e Gönder"e basın.', 4500);
    const [pid, iid] = row ? row.id.split(':').map(Number) : [];
    Edit.openForm({ title: 'Taahhüt Planı', width: 560, saveLabel: 'Devam',
      fields: [{ key: 'p', label: 'Cari Kart', type: 'select', wide: true, options: parties.map(p => [p.id, p.name]) }, { key: 'i', label: 'Kalem', type: 'select', options: list.map(i => [i.id, i.name]) },
        { key: 'y', label: 'Yıl', type: 'select', options: Array.from({ length: 15 }, (_, k) => START + k) }],
      values: { p: pid || parties[0].id, i: iid > 0 ? iid : list[0].id, y: Math.max(getYear(), START) },
      onSave: (v, w) => { w.close(); editPlan(parties.find(p => p.id === +v.p), list.find(i => i.id === +v.i), +v.y, done); } });
  }
  function editPlan(party, item, year, done) {
    const old = q('SELECT * FROM party_commitment_plans WHERE party_id=? AND item_id=? AND plan_year=?', [party.id, item.id, year])[0];
    const builtin = item.key === 'aidat' || item.key === 'genel';
    const cardAmt = builtin ? num(item.key === 'aidat' ? party.aidat : party.taahhut) : num((q('SELECT amount FROM party_item_amounts WHERE party_id=? AND item_id=?', [party.id, item.id])[0] || {}).amount);
    const over = old ? json(old.month_amounts, {}) : {};
    const values = { mode: (old && old.mode) || (item.key === 'aidat' ? 'monthly' : 'yearly'), cur: (old && old.currency) || 'TL', amount: (old && old.amount) || (cardAmt || '') };
    Object.entries(over).forEach(([m, v]) => { values['m' + m] = v; });
    Edit.openForm({ title: `${party.name} — ${item.name} (${year})`, width: 700,
      note: (builtin ? `Tutar cari karttan alınır: ${fmt(cardAmt)}. ` : '') + 'Ay kutusu boşsa otomatik hesaplanır.',
      fields: [{ key: 'mode', label: 'Hesaplama', type: 'select', options: [['monthly', 'Aylık tutar'], ['yearly', 'Yıllık toplam / 12']] }, { key: 'cur', label: 'Para birimi', type: 'select', options: CURS },
        ...(builtin ? [] : [{ key: 'amount', label: 'Tutar', type: 'num' }]), ...MONTHS.map((n, m) => ({ key: 'm' + (m + 1), label: n, type: 'num' }))],
      values,
      onSave: (v, w) => {
        const months = {};
        MONTHS.forEach((_, m) => { const t = String(v['m' + (m + 1)] ?? '').trim(); if (t) months[m + 1] = num(t); });
        const amount = !builtin && num(v.amount) !== cardAmt ? String(num(v.amount) || '') : '';
        if (!builtin && !amount && !cardAmt && !Object.keys(months).length) throw new Error('Tutar veya en az bir ay girin.');
        Writer.planOp({ kind: 'upsert', table: 'party_commitment_plans', match: { party_id: party.id, item_id: Writer.tokenFor('commitment_items', item.id), plan_year: year },
          values: { amount, mode: v.mode, currency: v.cur, month_amounts: Object.keys(months).length ? JSON.stringify(months) : '' } });
        w.close(); done(); toast('Plan kaydedildi.');
      } });
  }
  function manageItems(done) {
    const rows = () => items().filter(i => i.id > 0).map(i => ({ ...i, types: i.rules.join(', '), kind: i.key ? 'Sabit' : 'Ek kalem' }));
    const t = new DataTable({ rows: rows(), rowId: r => r.id, multi: false, showTotal: () => false, columns: [{ key: 'name', label: 'KALEM', width: 180 }, { key: 'types', label: 'İNFAK TÜRLERİ', width: 260 }, { key: 'kind', label: 'TÜR', width: 90 }] });
    const again = () => { t.setRows(rows()); done(); };
    const edit = it => Edit.openForm({ title: it ? 'Kalemi Düzenle' : 'Yeni Kalem', width: 520, saveLabel: 'Kaydet',
      fields: [{ key: 'name', label: 'Kalem adı', req: true, wide: true }, { key: 'types', label: 'İnfak türleri (virgülle ayırın)', wide: true }], values: it ? { name: it.name, types: it.types } : {},
      onSave: (v, w) => {
        const name = String(v.name).trim();
        if (!name || items().some(x => fold(x.name) === fold(name) && (!it || x.id !== it.id))) throw new Error('Kalem adı boş veya kullanımda.');
        const values = { name, infak_types: JSON.stringify(String(v.types || '').split(',').map(s => s.trim()).filter(Boolean)) };
        if (it) Writer.planOp({ kind: 'update', table: 'commitment_items', ref: { match: { id: Writer.tokenFor('commitment_items', it.id) } }, values });
        else Writer.planOp({ kind: 'insert', table: 'commitment_items', values: { ...values, item_key: '', sort_order: items().length } });
        w.close(); again();
      } });
    const cur = () => { const r = t.getSelected()[0]; if (!r) toast('Önce bir kalem seçin.'); else if (r.key) toast('Aidat ve Genel Taahhüt sabit kalemlerdir.'); else return r; };
    const b = (l, fn) => h('button', { class: 'btn', onclick: Edit.guard(fn) }, l);
    const w = Win.open({ title: 'Kalemleri Yönet', width: 640, height: 460, body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, t.host),
      foot: [b('Ekle', () => { if (items().filter(i => !i.key).length >= 6) return toast('En çok 6 ek kalem eklenebilir.'); edit(); }), b('Düzenle', () => { const r = cur(); if (r) edit(r); }),
        b('Sil', async () => { const r = cur(); if (!r) return; if (!(await Edit.confirmBox({ title: 'Kalemi Sil', text: `"${r.name}" ve bu kaleme ait tüm planlar silinecek.`, okLabel: 'Sil', danger: true }))) return;
          Writer.planOp({ kind: 'delete', table: 'commitment_items', id: r.id, cascade: [{ table: 'party_commitment_plans', match: { item_id: { $id: true } } }, { table: 'party_item_amounts', match: { item_id: { $id: true } } }] }); again(); }),
        h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }
  Pages.commit.build = build;
})();
