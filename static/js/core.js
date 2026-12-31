'use strict';
/* ============ MEKSoft Web çekirdek: yardımcılar, DataTable, pencere, menü, yazdırma ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MON3 = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function fmt(v) {
  const n = Number(v) || 0;
  return (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtOpt(v) { return v == null || v === '' ? '' : fmt(v); }
function num(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/\s/g, '').replace(/[₺$€]|TL|USD|EURO|EUR/gi, '');
  if (!s) return 0;
  const neg = s.startsWith('-'); s = s.replace(/^[+-]/, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : (neg ? -n : n);
}
function fk(v) { return String(v ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, ''); }
function dd(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(v ?? '');
}
function parseIso(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; }
const sum = (rows, f) => rows.reduce((a, r) => a + (+f(r) || 0), 0);
const tr = s => String(s ?? '').toLocaleLowerCase('tr');
const trCmp = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'tr', { sensitivity: 'base' });
function toast(msg, ms = 2600) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), ms); }

/* ---------- API ve önbellek ---------- */
const App = {
  filterMode: false, cleanups: [], cache: new Map(), meta: null, syncStamp: null, current: null,
  async api(url) { return LocalApi.api(url); },
  isMobile() { return document.body.classList.contains('mobile'); },
  async cached(url) {
    if (!this.cache.has(url)) this.cache.set(url, this.api(url).catch(e => { this.cache.delete(url); throw e; }));
    return this.cache.get(url);
  },
  data(table) { return this.cached(`/api/data/${table}`); },
  setSelection(text) { $('#status-sel').textContent = text; },
  selText(count, t, u, e) {
    return `Seçim: ${count} kayıt    |    TL: ${fmt(t)}    |    USD: ${fmt(u)}    |    EURO: ${fmt(e)}`;
  },
};

/* ---------- Pencere yöneticisi ---------- */
const Win = {
  stack: [],
  open({ title, width = 1100, height = 640, body, foot, onClose, maximized = false }) {
    const overlay = h('div', { class: 'overlay' });
    const w = Math.min(width, window.innerWidth - 20), hh = Math.min(height, window.innerHeight - 20);
    const win = h('div', { class: 'win', style: { width: w + 'px', height: hh + 'px', left: Math.max(0, (window.innerWidth - w) / 2) + 'px', top: Math.max(0, (window.innerHeight - hh) / 2) + 'px' } });
    const titleEl = h('div', { class: 't' }, title);
    const maxBtn = h('button', { title: 'Büyüt / Küçült' }, '▢');
    const closeBtn = h('button', { title: 'Kapat (Esc)' }, '✕');
    const head = h('div', { class: 'win-head' }, titleEl, maxBtn, closeBtn);
    const bodyEl = h('div', { class: 'win-body' });
    if (body) bodyEl.append(body.nodeType ? body : document.createTextNode(body));
    win.append(head, bodyEl);
    let footEl = null;
    if (foot) { footEl = h('div', { class: 'win-foot' }); footEl.append(...[].concat(foot)); win.append(footEl); }
    win.append(h('div', { class: 'win-resize' }));
    overlay.append(win); document.body.append(overlay);
    const api = {
      el: win, body: bodyEl, foot: footEl, overlay,
      setTitle: t => { titleEl.textContent = t; },
      close() { const i = Win.stack.indexOf(api); if (i >= 0) Win.stack.splice(i, 1); overlay.remove(); onClose && onClose(); },
    };
    closeBtn.onclick = () => api.close();
    const toggleMax = () => win.classList.toggle('maxed');
    maxBtn.onclick = toggleMax;
    head.ondblclick = e => { if (e.target === head || e.target === titleEl) toggleMax(); };
    if (maximized) win.classList.add('maxed');
    head.addEventListener('mousedown', e => {
      if (e.target.closest('button') || win.classList.contains('maxed')) return;
      const sx = e.clientX, sy = e.clientY, ox = win.offsetLeft, oy = win.offsetTop;
      const mv = ev => { win.style.left = Math.max(0, ox + ev.clientX - sx) + 'px'; win.style.top = Math.max(0, oy + ev.clientY - sy) + 'px'; };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    });
    $('.win-resize', win).addEventListener('mousedown', e => {
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, ow = win.offsetWidth, oh = win.offsetHeight;
      const mv = ev => { win.style.width = Math.max(420, ow + ev.clientX - sx) + 'px'; win.style.height = Math.max(260, oh + ev.clientY - sy) + 'px'; };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    });
    Win.stack.push(api);
    return api;
  },
  closeAll() { while (Win.stack.length) Win.stack[Win.stack.length - 1].close(); },
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (Popup.current) { Popup.close(); return; }
    const w = Win.stack[Win.stack.length - 1]; if (w) w.close();
  }
});

/* ---------- Açılır pencere (filtre vb.) ve sağ tık menüsü ---------- */
const Popup = {
  current: null,
  show(el, x, y) {
    Popup.close();
    el.classList.add('popup'); document.body.append(el);
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 8)) + 'px';
    el.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 8)) + 'px';
    Popup.current = el;
    setTimeout(() => document.addEventListener('mousedown', Popup._out, true), 0);
  },
  _out(e) { if (Popup.current && !Popup.current.contains(e.target)) Popup.close(); },
  close() { if (Popup.current) Popup.current.remove(); Popup.current = null; document.removeEventListener('mousedown', Popup._out, true); },
};
const Menu = {
  el: null,
  show(x, y, items) {
    Menu.close();
    const m = h('div', { class: 'ctx' });
    for (const it of items) {
      if (it === '-') { m.append(h('hr')); continue; }
      m.append(h('div', { class: it.disabled ? 'dis' : '', title: it.title || '', onclick: () => { if (it.disabled) return; Menu.close(); it.onClick && it.onClick(); } }, document.body.classList.contains('mobile') ? String(it.label).replace(' (çift tık)', ' (dokun)') : it.label));
    }
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
    Menu.el = m;
    setTimeout(() => document.addEventListener('mousedown', Menu._out, true), 0);
  },
  _out(e) { if (Menu.el && !Menu.el.contains(e.target)) Menu.close(); },
  close() { if (Menu.el) Menu.el.remove(); Menu.el = null; document.removeEventListener('mousedown', Menu._out, true); },
};

/* ---------- Yazdırma / PDF (tarayıcı "PDF olarak kaydet") ---------- */
const Print = {
  open(title, inner, landscape = true) {
    const w = window.open('', '_blank');
    if (!w) { toast('Açılır pencere engellendi. Lütfen bu site için izin verin.'); return; }
    w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      @page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:10mm}
      body{font:11px/1.35 "Segoe UI",Arial,sans-serif;color:#111;margin:0}
      h1{font-size:16px;margin:0 0 2px}.sub{color:#555;margin-bottom:8px;font-size:11px}
      table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #bbb;padding:3px 5px}
      th{background:#e5e9f0;text-align:left}td.r{text-align:right}td.c{text-align:center}tr.total td{background:#eef1f6;font-weight:700}
      svg{max-width:100%;height:auto}
      </style></head><body>${inner}<script>window.onload=function(){setTimeout(function(){window.print()},250)}<\/script></body></html>`);
    w.document.close();
  },
  /** headers:[{label,align}], rows:[[...]], totalRows:[[...]] */
  table(title, subtitle, headers, rows, totalRows = [], landscape = true, opts = null) {
    /* opts (isteğe bağlı): { colBg: {sütunİndeksi: renk}, rowColors: [renk], zebra: [çift, tek] } */
    const al = i => headers[i].align === 'r' ? 'r' : headers[i].align === 'c' ? 'c' : '';
    const o = opts || {}, colBg = o.colBg || {};
    const st = (i, ri) => { const bg = colBg[i] || (o.zebra && ri != null ? o.zebra[ri % 2] : ''), fg = ri != null && o.rowColors && o.rowColors[ri]; return bg || fg ? ` style="${bg ? 'background:' + bg + ';' : ''}${fg ? 'color:' + fg + ';' : ''}-webkit-print-color-adjust:exact;print-color-adjust:exact"` : ''; };
    const tc = i_ => { const t = i_ || ''; return (t.includes('r') ? 'color:#dc2626;' : t.includes('g') ? 'color:#15803d;' : '') + (t.includes('b') ? 'font-weight:700;' : ''); };
    const tn = (i, ri) => { const c = tc(ri == null ? (o.totalStyles || [])[i] : ((o.styles || [])[ri] || [])[i]); return c ? ` style="${c}-webkit-print-color-adjust:exact;print-color-adjust:exact"` : st(i, ri); };
    const head = headers.map(c => `<th>${esc(c.label)}</th>`).join('');
    const body = rows.map((r, ri) => `<tr>${r.map((v, i) => `<td class="${al(i)}"${tn(i, ri)}>${esc(v)}</td>`).join('')}</tr>`).join('');
    const tot = totalRows.map(r => `<tr class="total">${r.map((v, i) => `<td class="${al(i)}"${tn(i, null)}>${esc(v)}</td>`).join('')}</tr>`).join('');
    Print.open(title, `<h1>${esc(title)}</h1><div class="sub">${esc(subtitle || '')} — ${new Date().toLocaleString('tr-TR')}</div><table><thead><tr>${head}</tr></thead><tbody>${body}${tot}</tbody></table>`, landscape);
  },
  chart(title, svg) {
    // Her grafik tek sayfaya sığacak boyda basılır; başlığın altı boş kalıp grafik sonraki sayfaya kaymaz.
    const css = '<style>.dstack svg{display:block;margin:0 auto;max-width:100%;height:auto;max-height:160mm;break-inside:avoid}.dstack svg+svg{break-before:page;max-height:180mm}'
      + '.mdonut{text-align:center}.mdonut svg{display:block;margin:0 auto;max-height:120mm}.mrow{display:flex;gap:8px;text-align:left;padding:3px 0;border-top:1px solid #ddd;break-inside:avoid}'
      + '.mrow i{width:10px;height:10px;-webkit-print-color-adjust:exact;print-color-adjust:exact}.mrow span{flex:1}.mrow em{font-style:normal}.mrow small{margin-left:8px}</style>';
    // Çubuk + simit okunaklı kalacak boyda sığıyorsa (toplam ≤ 950 birim) aynı sayfaya, sığmıyorsa iki sayfaya basılır.
    let one = '';
    const hs = String(svg).startsWith('<div class="dstack">') ? [...String(svg).matchAll(/<svg width="[\d.]+" height="([\d.]+)"/g)].map(m => +m[1]) : [];
    const total = hs.reduce((t, v) => t + v, 0);
    if (hs.length === 2 && total <= 950) one = '<style>' + hs.map((v, i) => `.dstack svg:nth-of-type(${i + 1}){height:${(v / total * 170).toFixed(1)}mm;width:100%;max-height:none}`).join('')
      + '.dstack svg+svg{break-before:auto;margin-top:0}</style>';
    Print.open(title, `${css}${one}<h1>${esc(title)}</h1><div class="sub">${new Date().toLocaleString('tr-TR')}</div>${svg}`, true);
  },
};
function downloadText(name, text, mime = 'text/csv;charset=utf-8') {
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + text], { type: mime })), download: name });
  document.body.append(a); a.click(); a.remove();
}
const csvCell = v => { v = String(v ?? ''); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function toCSV(headers, rows) { return [headers, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n'); }

/* ============================ DataTable ============================ */
class DataTable {
  static all = new Set();
  static refreshHeaders() { for (const t of DataTable.all) { if (!t.host.isConnected) { DataTable.all.delete(t); continue; } t.renderHead(); } }
  /**
   * columns: [{key,label,width,align:'l|c|r',type:'text|num|date', get(row)->raw, fmt(row)->text, html(row)->html, cls(row)->class, nofilter}]
   * opts: rows,onDblClick(row),onContext(rows,ev)->items,onSelect(rows),rowClass(row),totalRow(viewRows)->{key:text}|null,
   *       showTotal()->bool, totalLabelKey, numbering, rowId, theme('income'|'exp'), stripe=true, defaultSort:{key,dir}
   */
  constructor(o) {
    this.o = Object.assign({ stripe: true, rowH: 30, numbering: false, multi: true }, o);
    this.cols = o.columns.map(c => Object.assign({ align: 'l', type: 'text', width: 120 }, c));
    if (this.o.numbering && !(App.isMobile() && this.o.wide)) this.cols.unshift({ key: '__no', label: 'NO', width: 56, align: 'c', type: 'num', nofilter: true, nosort: true, virtual: true });
    this.hidden = new Set(o.hidden || []);
    this.rows = []; this.view = []; this.filters = new Map(); this.sort = o.defaultSort || null; this.sel = new Set(); this.anchor = null; this.cursor = -1;
    this.cardMode = App.isMobile() && !this.o.wide && !this.o.noCards;
    this.host = h('div', { class: 'dt' + (o.theme ? ' ' + o.theme + '-theme' : '') + (this.cardMode ? ' cardmode' : '') + (App.isMobile() && this.o.wide ? ' widemode' : '') });
    this.scroll = h('div', { class: 'dt-scroll', tabindex: '0' });
    this.table = h('table'); this.colgroup = h('colgroup'); this.thead = h('thead'); this.tbody = h('tbody');
    this.table.append(this.colgroup, this.thead, this.tbody); this.scroll.append(this.table);
    this.foot = h('div', { class: 'dt-foot' });
    this.host.append(this.scroll, this.foot);
    this._wire();
    DataTable.all.add(this);
    this.renderHead();
    if (o.rows) this.setRows(o.rows);
  }
  vcols() { return this.cols.filter(c => !this.hidden.has(c.key)); }
  cellVal(r, c) { // raw
    if (c.get) return c.get(r);
    return r[c.key];
  }
  cellText(r, c) {
    const cache = r.__d || (r.__d = {});
    if (c.key in cache && !c.virtual) return cache[c.key];
    let t = c.fmt ? c.fmt(r) : (c.type === 'date' ? dd(this.cellVal(r, c)) : this.cellVal(r, c));
    t = t == null ? '' : String(t);
    cache[c.key] = t; return t;
  }
  setColumnsVisible(keys) { this.hidden = new Set(this.cols.filter(c => !keys.includes(c.key) && !c.virtual).map(c => c.key)); this.renderHead(); this.render(); }
  setRows(rows, keepSel = false) {
    this.rows = rows; rows.forEach((r, i) => { r.__i = i; r.__d = null; });
    if (!keepSel) { this.sel.clear(); this.anchor = null; this.cursor = -1; }
    this.recompute(); this.scroll.scrollTop = 0; this.fireSel();
  }
  rid(r) { return this.o.rowId ? this.o.rowId(r) : r.__i; }
  recompute() {
    let v = this.rows;
    if (this.filters.size) {
      v = v.filter(r => { for (const [k, set] of this.filters) { const c = this.cols.find(x => x.key === k); if (c && !set.has(this.cellText(r, c))) return false; } return true; });
    }
    if (this.sort) {
      const c = this.cols.find(x => x.key === this.sort.key);
      if (c) {
        const dir = this.sort.dir, key = r => { const raw = this.cellVal(r, c); if (c.type === 'num') return num(raw); if (c.type === 'date') return String(raw || ''); return fk(this.cellText(r, c)); };
        v = [...v].sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
      }
    }
    this.view = v; this.render(); this.o.onView && this.o.onView(this);
  }
  getView() { return this.view; }
  getSelected() { const s = this.sel; return this.view.filter(r => s.has(this.rid(r))); }
  isFiltered() { return this.filters.size > 0; }
  clearFilters() { this.filters.clear(); this.recompute(); this.renderHead(); }
  selectAll() { this.view.forEach(r => this.sel.add(this.rid(r))); this.render(); this.fireSel(); }
  fireSel() { this.o.onSelect && this.o.onSelect(this.getSelected(), this); }

  renderHead() {
    const vc = this.vcols();
    this.colgroup.replaceChildren(...vc.map(c => h('col', { style: { width: (c.w || c.width) + 'px' } })));
    this.table.style.width = vc.reduce((a, c) => a + (c.w || c.width), 0) + 'px';
    const tr_ = h('tr');
    vc.forEach(c => {
      const ha = c.hAlign || c.align, th = h('th', { class: ha === 'c' ? 'c' : ha === 'r' ? 'r' : '', title: c.label });
      th.append(c.label);
      if (this.sort && this.sort.key === c.key) th.append(h('span', { class: 'si' }, this.sort.dir === 1 ? '▲' : '▼'));
      if (this.filters.has(c.key)) th.append(h('span', { class: 'fi' }, '●'));
      else if (App.filterMode && !c.nofilter) th.append(h('span', { class: 'si' }, '▾'));
      const rz = h('span', { class: 'rz' });
      rz.addEventListener('mousedown', e => {
        e.stopPropagation(); e.preventDefault();
        const sx = e.clientX, ow = c.w || c.width;
        const mv = ev => { c.w = Math.max(40, ow + ev.clientX - sx); this.renderHead(); };
        const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); };
        document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
      });
      rz.addEventListener('click', e => e.stopPropagation());
      th.append(rz);
      th.addEventListener('click', e => {
        if (App.filterMode && !c.nofilter) this.openFilter(c, e.clientX, e.clientY);
        else if (!c.nosort) { this.sort = this.sort && this.sort.key === c.key ? { key: c.key, dir: -this.sort.dir } : { key: c.key, dir: -1 }; this.recompute(); this.renderHead(); }
      });
      th.addEventListener('contextmenu', e => { e.preventDefault(); if (!c.nofilter) this.openFilter(c, e.clientX, e.clientY); });
      tr_.append(th);
    });
    this.thead.replaceChildren(tr_);
  }

  render() {
    if (this.cardMode) return this.renderCards();
    const vc = this.vcols(), H = this.o.rowH, n = this.view.length;
    const st = this.scroll.scrollTop, vh = this.scroll.clientHeight || 600;
    let a = Math.max(0, Math.floor(st / H) - 20), b = Math.min(n, Math.ceil((st + vh) / H) + 20);
    if (n === 0) { a = b = 0; }
    const parts = [];
    parts.push(`<tr class="sp"><td colspan="${vc.length}" style="height:${a * H}px"></td></tr>`);
    for (let i = a; i < b; i++) {
      const r = this.view[i]; const id = this.rid(r);
      let cls = (this.o.stripe && i % 2 ? 'z1 ' : '') + (this.sel.has(id) ? 'sel ' : '') + (i === this.cursor ? 'cur ' : '') + (this.o.rowClass ? (this.o.rowClass(r) || '') : '');
      parts.push(`<tr data-i="${i}" class="${cls}">` + vc.map(c => {
        let inner, extra = '';
        if (c.virtual) inner = i + 1;
        else if (c.html) inner = c.html(r);
        else inner = esc(this.cellText(r, c));
        if (c.cls) extra = ' ' + (c.cls(r) || '');
        const al = c.align === 'c' ? 'c' : c.align === 'r' ? 'r' : '';
        const title = c.html ? '' : ` title="${esc(this.cellText(r, c))}"`;
        return `<td class="${al}${extra}"${title}>${inner}</td>`;
      }).join('') + '</tr>');
    }
    parts.push(`<tr class="sp"><td colspan="${vc.length}" style="height:${(n - b) * H}px"></td></tr>`);
    const showTotal = this.o.totalRow && (this.o.showTotal ? this.o.showTotal(this) : true) && n > 0;
    if (showTotal) {
      const t = this.o.totalRow(this.view) || {};
      let tds = '';
      for (let k = 0; k < vc.length; k++) {
        const c = vc[k], txt = String(t[c.key] ?? ''), al = c.align === 'c' ? 'c' : c.align === 'r' ? 'r' : '';
        let span = 1;
        if (txt && al !== 'r') while (k + span < vc.length && !String(t[vc[k + span].key] ?? '')) span++;
        tds += `<td class="${al}${c.totalCls ? ' ' + c.totalCls : ''}"${span > 1 ? ` colspan="${span}"` : ''}>${esc(txt)}</td>`; k += span - 1;
      }
      parts.push(`<tr class="total">${tds}</tr>`);
    }
    this.tbody.innerHTML = parts.join('');
    if (n === 0) this.tbody.innerHTML = `<tr class="sp"><td colspan="${vc.length}"><div class="dt-empty">${esc(this.o.emptyText || 'Kayıt bulunamadı.')}</div></td></tr>`;
    this.updateFoot();
    if (this.o.hideFoot) this.foot.style.display = 'none';
  }


  /* ---- Telefon: kart görünümü ---- */
  cardParts(r) {
    const vc = this.vcols().filter(c => !c.virtual);
    const txt = c => this.cellText(r, c);
    const dateC = vc.find(c => c.type === 'date');
    const textCols = vc.filter(c => c.type !== 'date' && c.type !== 'num');
    const numCols = vc.filter(c => c.type === 'num');
    const title = textCols.find(c => txt(c)) || null;
    const meta = textCols.filter(c => c !== title && txt(c)).slice(0, 4);
    const nums = numCols.filter(c => txt(c) !== '').slice(0, 6);
    return { dateC, title, meta, nums, txt };
  }
  renderCards(append) {
    if (!this.cards) { this.cards = h('div', { class: 'dt-cards' }); this.scroll.append(this.cards); this.table.style.display = 'none'; this.cardBar(); }
    const n = this.view.length; if (!append) this.cardLimit = this.cardLimit && this.sel.size ? this.cardLimit : 60;
    const shown = this.view.slice(0, this.cardLimit), frag = document.createDocumentFragment();
    const showTotal = this.o.totalRow && (this.o.showTotal ? this.o.showTotal(this) : true) && n > 0;
    if (showTotal) {
      const t = this.o.totalRow(this.view) || {}, vc = this.vcols().filter(c => !c.virtual);
      const line = vc.filter(c => String(t[c.key] ?? '') !== '').map(c => `<span><b>${esc(c.label)}:</b> ${esc(t[c.key])}</span>`).join('');
      frag.append(h('div', { class: 'dcard total', html: line }));
    }
    shown.forEach((r, i) => {
      const p = this.cardParts(r), id = this.rid(r);
      const cls = 'dcard ' + (this.sel.has(id) ? 'sel ' : '') + (this.o.rowClass ? (this.o.rowClass(r) || '') : '');
      const el = h('div', { class: cls, 'data-i': i });
      el.append(h('div', { class: 'dc-top' }, h('b', { class: 'dc-title' }, p.title ? p.txt(p.title) : (p.dateC ? p.txt(p.dateC) : '—')), p.title && p.dateC ? h('span', { class: 'dc-date' }, p.txt(p.dateC)) : ''));
      if (p.meta.length) el.append(h('div', { class: 'dc-meta' }, p.meta.map(c => h('span', {}, h('i', {}, c.label + ': '), p.txt(c)))));
      if (p.nums.length) el.append(h('div', { class: 'dc-nums' }, p.nums.map(c => h('span', { class: 'dcn ' + (c.cls ? (c.cls(r) || '') : '') }, h('i', {}, c.label), p.txt(c)))));
      frag.append(el);
    });
    if (!n) frag.append(h('div', { class: 'dt-empty' }, this.o.emptyText || 'Kayıt bulunamadı.'));
    if (n > shown.length) frag.append(h('button', { class: 'btn light more', onclick: () => { this.cardLimit += 120; this.renderCards(true); } }, `Daha fazla göster (${shown.length}/${n})`));
    this.cards.replaceChildren(frag); this.updateFoot();
    if (this.cardInfo) this.cardInfo.textContent = `${n} kayıt${this.rows.length !== n ? ` / ${this.rows.length}` : ''}`;
  }
  cardBar() {
    const sortable = this.cols.filter(c => !c.virtual && !c.nosort);
    const sel_ = h('select', { class: 'cb-sort' }, h('option', { value: '' }, 'Sırala...'), ...sortable.map(c => h('option', { value: c.key }, c.label)));
    if (this.sort) sel_.value = this.sort.key;
    const dir = h('button', { class: 'btn light cb-dir' }, this.sort && this.sort.dir === 1 ? '▲' : '▼');
    const apply = () => { if (!sel_.value) { this.sort = null; } else this.sort = { key: sel_.value, dir: this.sort && this.sort.key === sel_.value ? this.sort.dir : -1 }; dir.textContent = this.sort && this.sort.dir === 1 ? '▲' : '▼'; this.recompute(); };
    sel_.onchange = apply; dir.onclick = () => { if (!this.sort) return; this.sort = { key: this.sort.key, dir: -this.sort.dir }; dir.textContent = this.sort.dir === 1 ? '▲' : '▼'; this.recompute(); };
    const fb = h('button', { class: 'btn light cb-filter' }, 'Filtre');
    fb.onclick = e => { const r = fb.getBoundingClientRect(); Menu.show(r.left, r.bottom, [...this.cols.filter(c => !c.virtual && !c.nofilter).map(c => ({ label: (this.filters.has(c.key) ? '● ' : '') + c.label, onClick: () => this.openFilter(c, 10, 80) })), ...(this.filters.size ? ['-', { label: 'Tüm filtreleri temizle', onClick: () => this.clearFilters() }] : [])]); };
    this.cardInfo = h('span', { class: 'cb-info' });
    this.cardBarEl = h('div', { class: 'dt-cardbar' }, sel_, dir, fb, this.cardInfo);
    this.host.insertBefore(this.cardBarEl, this.scroll);
  }
  cardEvents() {
    let timer = null, longFired = false, sx = 0, sy = 0;
    const idxOf = e => { const el = e.target.closest('.dcard[data-i]'); return el ? +el.dataset.i : -1; };
    const menuFor = (i, x, y) => { const r = this.view[i]; if (!r) return; this.sel.clear(); this.sel.add(this.rid(r)); this.renderCards(true); this.fireSel(); Menu.show(x, y, this.defaultMenu(this.o.onContext ? this.o.onContext(this.getSelected(), null, r) : [])); };
    this.scroll.addEventListener('touchstart', e => { const i = idxOf(e); if (i < 0) return; longFired = false; const t = e.touches[0]; sx = t.clientX; sy = t.clientY; clearTimeout(timer); timer = setTimeout(() => { longFired = true; if (navigator.vibrate) navigator.vibrate(15); menuFor(i, sx, sy); }, 520); }, { passive: true });
    const cancel = () => clearTimeout(timer);
    this.scroll.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.abs(t.clientX - sx) > 8 || Math.abs(t.clientY - sy) > 8) cancel(); }, { passive: true });
    this.scroll.addEventListener('touchend', cancel); this.scroll.addEventListener('touchcancel', cancel);
    this.scroll.addEventListener('contextmenu', e => { const i = idxOf(e); if (i < 0) return; e.preventDefault(); if (!longFired) menuFor(i, e.clientX, e.clientY); });
    this.scroll.addEventListener('click', e => {
      if (longFired) { longFired = false; return; }
      const i = idxOf(e); if (i < 0) return; const r = this.view[i], id = this.rid(r);
      this.sel.clear(); this.sel.add(id); this.cursor = i; this.fireSel();
      if (this.o.onDblClick) this.o.onDblClick(r, e, this); else this.renderCards(true);
    });
  }
  updateFoot() { const n = this.view.length; this.foot.textContent = `${n} kayıt${this.rows.length !== n ? ` (toplam ${this.rows.length})` : ''}${this.sel.size ? ` · ${this.sel.size} seçili` : ''}`; }
  refreshSel() { // DOM'u yeniden kurmadan seçim sınıflarını günceller (çift tık olayı bozulmasın)
    this.tbody.querySelectorAll('tr[data-i]').forEach(tr_ => { const i = +tr_.dataset.i, r = this.view[i]; if (!r) return; tr_.classList.toggle('sel', this.sel.has(this.rid(r))); tr_.classList.toggle('cur', i === this.cursor); });
    this.updateFoot();
  }
  _wire() {
    if (this.cardMode) this.cardEvents();
    let raf = 0;
    this.scroll.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (this.cardMode) { if (this.cardLimit < this.view.length && this.scroll.scrollTop + this.scroll.clientHeight > this.scroll.scrollHeight - 400) { this.cardLimit += 80; this.renderCards(true); } } else this.render(); }); });
    const rowOf = e => { const tr_ = e.target.closest('tr[data-i]'); return tr_ ? +tr_.dataset.i : -1; };
    this.tbody.addEventListener('click', e => {
      const i = rowOf(e); if (i < 0) return;
      const r = this.view[i], id = this.rid(r);
      if (this.o.multi && e.shiftKey && this.anchor != null) {
        const [lo, hi] = [Math.min(this.anchor, i), Math.max(this.anchor, i)];
        if (!(e.ctrlKey || e.metaKey)) this.sel.clear();
        for (let k = lo; k <= hi; k++) this.sel.add(this.rid(this.view[k]));
      } else if (this.o.multi && (e.ctrlKey || e.metaKey)) {
        this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); this.anchor = i;
      } else { this.sel.clear(); this.sel.add(id); this.anchor = i; }
      this.cursor = i; this.refreshSel(); this.fireSel(); this.scroll.focus({ preventScroll: true });
    });
    this.tbody.addEventListener('dblclick', e => {
      const i = rowOf(e); if (i < 0) return;
      const r = this.view[i]; this.sel.clear(); this.sel.add(this.rid(r)); this.cursor = i; this.refreshSel(); this.fireSel();
      this.o.onDblClick && this.o.onDblClick(r, e, this);
    });
    this.tbody.addEventListener('contextmenu', e => {
      const i = rowOf(e); if (i < 0) return;
      e.preventDefault();
      const r = this.view[i];
      if (!this.sel.has(this.rid(r))) { this.sel.clear(); this.sel.add(this.rid(r)); this.cursor = i; this.refreshSel(); this.fireSel(); }
      const items = this.defaultMenu(this.o.onContext ? this.o.onContext(this.getSelected(), e, r) : []);
      Menu.show(e.clientX, e.clientY, items);
    });
    this.scroll.addEventListener('keydown', e => {
      const n = this.view.length; if (!n) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); this.selectAll(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); this.copySelected(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        let i = this.cursor < 0 ? 0 : this.cursor + (e.key === 'ArrowDown' ? 1 : -1);
        i = Math.max(0, Math.min(n - 1, i)); const id = this.rid(this.view[i]);
        if (e.shiftKey && this.o.multi) this.sel.add(id); else { this.sel.clear(); this.sel.add(id); this.anchor = i; }
        this.cursor = i;
        const H = this.o.rowH, top = i * H + 32, bot = top + H;
        if (top < this.scroll.scrollTop + 32) this.scroll.scrollTop = i * H; else if (bot > this.scroll.scrollTop + this.scroll.clientHeight) this.scroll.scrollTop = bot - this.scroll.clientHeight;
        this.render(); this.fireSel();
      } else if (e.key === 'Enter' && this.cursor >= 0 && this.o.onDblClick) {
        this.o.onDblClick(this.view[this.cursor], e, this);
      }
    });
  }
  defaultMenu(extra) {
    const items = [...(extra || [])];
    if (items.length) items.push('-');
    items.push({ label: 'Seçili satırları panoya kopyala', onClick: () => this.copySelected() });
    items.push({ label: 'Tüm satırları seç (Ctrl+A)', onClick: () => this.selectAll() });
    items.push({ label: 'Tablodaki satırları Excel olarak indir', onClick: () => this.exportExcel() });
    if (this.filters.size) items.push({ label: 'Sütun filtrelerini temizle', onClick: () => this.clearFilters() });
    return items;
  }
  matrix(rows) {
    const vc = this.vcols().filter(c => !c.virtual);
    return { headers: vc.map(c => c.label), aligns: vc.map(c => c.align), rows: rows.map(r => vc.map(c => this.cellText(r, c))), vc };
  }
  copySelected() {
    const sel = this.getSelected(); if (!sel.length) return;
    const m = this.matrix(sel);
    const text = m.rows.map(r => r.join('\t')).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(`${sel.length} satır panoya kopyalandı.`)).catch(() => {
      const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(`${sel.length} satır panoya kopyalandı.`);
    });
  }
  totalCells() { return this.o.totalRow && this.view.length ? this.o.totalRow(this.view) : null; }
  /** Tablodaki (filtrelenmiş/sıralanmış) satırları gerçek Excel (.xlsx) dosyası olarak indirir. */
  exportExcel(name = 'tablo.xlsx') {
    const m = this.matrix(this.view), t = this.totalCells();
    const strictNum = /^[-+]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
    // Sayı sütunu: tür 'num' ise veya sağa hizalı ve tüm dolu hücreler sayı ise (baştaki sıfırlı kodlar metin kalır).
    const isNumCol = (c, i) => c.type === 'num' || (c.align === 'r' && m.rows.some(r => r[i] !== '') && m.rows.every(r => r[i] === '' || (strictNum.test(r[i]) && !/^[-+]?0\d/.test(r[i]))));
    const numCols = m.vc.map(isNumCol);
    const toNum = (txt, i) => {
      const s = String(txt ?? '').trim(); if (s === '') return '';
      if (!numCols[i] || !strictNum.test(s.replace(/\s*(TL|USD|EURO|EUR|₺|\$|€)\s*$/i, ''))) return s;
      const clean = s.replace(/\s*(TL|USD|EURO|EUR|₺|\$|€)\s*$/i, '');
      const dec = (clean.split(',')[1] || '').length, v = num(clean);
      return { v, f: dec === 0 ? 'int' : (dec <= 2 ? 'dec2' : 'dec') };
    };
    const rows = this.view.map((r, ri) => m.vc.map((c, i) => {
      if (c.type === 'date') { const raw = String(this.cellVal(r, c) ?? ''); if (parseIso(raw)) return { d: raw.slice(0, 10) }; }
      return toNum(m.rows[ri][i], i);
    }));
    const tones = this.tones(m.vc, t);
    const totals = t ? [m.vc.map((c, i) => { const v = t[c.key]; if (v == null || v === '') return ''; return numCols[i] ? toNum(String(v), i) : String(v); })] : [];
    return Xlsx.download(name, { headers: m.headers, rows, totals, aligns: m.aligns, ...tones }).catch(e => { console.error(e); toast('Excel dosyası oluşturulamadı: ' + (e.message || e)); });
  }
  /** Ekrandaki renk/kalınlık sınıflarını dışa aktarıma taşır: r=kırmızı, g=yeşil, b=kalın. */
  tones(vc, t) {
    const tone = cls => (/c-late|c-red/.test(cls) ? 'r' : /c-done/.test(cls) ? 'g' : '') + (/c-kalan|c-red/.test(cls) ? 'b' : '');
    return {
      styles: this.view.map(r => vc.map(c => tone(`${this.o.rowClass ? this.o.rowClass(r) || '' : ''} ${c.cls ? c.cls(r) || '' : ''}`))),
      totalStyles: t ? vc.map(c => tone(c.totalCls || '')) : [],
    };
  }
  exportCSV(name = 'tablo.xlsx') { return this.exportExcel(name); }   // eski çağrılar için uyumluluk
  printData() {
    const m = this.matrix(this.view); const t = this.totalCells();
    return { headers: m.headers.map((l, i) => ({ label: l, align: m.aligns[i] })), rows: m.rows, totals: t ? [m.vc.map(c => t[c.key] ?? '')] : [] };
  }
  print(title, subtitle, opts) { const d = this.printData(); Print.table(title, subtitle, d.headers, d.rows, d.totals, true, { ...opts, ...this.tones(this.matrix(this.view).vc, this.totalCells()) }); }

  /* ---- Excel tipi başlık filtresi ---- */
  openFilter(c, x, y) {
    const base = this.rows;
    if (c.type === 'date') {
      const parsed = base.map(r => [r, parseIso(this.cellVal(r, c))]).filter(([, p]) => p);
      if (parsed.length) return this.dateFilter(c, parsed, x, y);
    }
    const vals = [...new Set(base.map(r => this.cellText(r, c)))].sort((a, b) => c.type === 'num' ? num(a) - num(b) : trCmp(a, b));
    const cur = this.filters.get(c.key);
    const chosen = new Set(cur || vals);
    const box = h('div');
    const search = h('input', { type: 'text', placeholder: 'Ara...' });
    const list = h('div', { class: 'plist' });
    const all = h('label', {}, h('input', { type: 'checkbox', checked: true }), h('b', {}, '(Tümünü Seç)'));
    const allCb = all.firstChild;
    const render = () => {
      const q = fk(search.value); list.replaceChildren(all);
      vals.filter(v => !q || fk(v).includes(q)).forEach(v => {
        const cb = h('input', { type: 'checkbox' }); cb.checked = chosen.has(v);
        cb.onchange = () => { cb.checked ? chosen.add(v) : chosen.delete(v); allCb.checked = vals.every(x => chosen.has(x)); };
        list.append(h('label', {}, cb, v === '' ? '(Boş)' : v));
      });
      allCb.checked = vals.every(v => chosen.has(v));
    };
    allCb.onchange = () => { const q = fk(search.value); vals.filter(v => !q || fk(v).includes(q)).forEach(v => allCb.checked ? chosen.add(v) : chosen.delete(v)); render(); };
    search.oninput = render; render();
    const ok = h('button', { class: 'btn primary', onclick: () => { if (vals.every(v => chosen.has(v))) this.filters.delete(c.key); else this.filters.set(c.key, new Set(chosen)); Popup.close(); this.recompute(); this.renderHead(); } }, 'Uygula');
    const clr = h('button', { class: 'btn', onclick: () => { this.filters.delete(c.key); Popup.close(); this.recompute(); this.renderHead(); } }, 'Temizle');
    box.append(h('h4', {}, `${c.label} filtresi`), search, list, h('div', { class: 'pact' }, clr, ok));
    Popup.show(box, x, y); search.focus();
  }
  dateFilter(c, parsed, x, y) {
    const mk = (opts, label) => { const s = h('select'); s.append(h('option', { value: '' }, 'Tümü'), ...opts.map(([v, t]) => h('option', { value: v }, t))); return h('div', {}, h('div', { class: 'muted' }, label), s); };
    const ys = [...new Set(parsed.map(([, p]) => p.y))].sort();
    const yb = mk(ys.map(v => [v, v]), 'Yıl'), mb = mk([], 'Ay'), db = mk([], 'Gün');
    const ys_ = $('select', yb), ms = $('select', mb), ds = $('select', db);
    const refMonths = () => {
      const y = ys_.value; const ms_ = [...new Set(parsed.filter(([, p]) => !y || p.y === +y).map(([, p]) => p.m))].sort((a, b) => a - b);
      const cur = ms.value; ms.replaceChildren(h('option', { value: '' }, 'Tümü'), ...ms_.map(m => h('option', { value: m }, MONTHS[m - 1]))); ms.value = ms_.includes(+cur) ? cur : ''; refDays();
    };
    const refDays = () => {
      const y = ys_.value, m = ms.value; const dl = [...new Set(parsed.filter(([, p]) => (!y || p.y === +y) && (!m || p.m === +m)).map(([, p]) => p.d))].sort((a, b) => a - b);
      const cur = ds.value; ds.replaceChildren(h('option', { value: '' }, 'Tümü'), ...dl.map(d => h('option', { value: d }, String(d).padStart(2, '0')))); ds.value = dl.includes(+cur) ? cur : '';
    };
    ys_.onchange = refMonths; ms.onchange = refDays; refMonths();
    const apply = () => {
      const y = ys_.value, m = ms.value, d = ds.value;
      if (!y && !m && !d) this.filters.delete(c.key);
      else { const set = new Set(parsed.filter(([, p]) => (!y || p.y === +y) && (!m || p.m === +m) && (!d || p.d === +d)).map(([r]) => this.cellText(r, c))); this.filters.set(c.key, set); }
      Popup.close(); this.recompute(); this.renderHead();
    };
    const box = h('div', {}, h('h4', {}, `${c.label} filtresi - Yıl / Ay / Gün`), yb, mb, db,
      h('div', { class: 'pact' }, h('button', { class: 'btn', onclick: () => { this.filters.delete(c.key); Popup.close(); this.recompute(); this.renderHead(); } }, 'Temizle'), h('button', { class: 'btn primary', onclick: apply }, 'Uygula')));
    Popup.show(box, x, y);
  }
}

/* ---------- ortak yardımcılar ---------- */
function searchBox(onInput, ph = 'Tüm sütunlarda ara...') {
  const i = h('input', { type: 'search', placeholder: ph, style: { minWidth: '220px' } });
  let t; i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onInput(fk(i.value.trim())), 140); });
  return i;
}
function rowMatches(row, q, keys) { if (!q) return true; return keys.some(k => fk(row[k]).includes(q)); }
/** Otomatik veri güncellemesinde sayfa yeniden çizilirken açık alt sekmeleri hatırlar (kullanıcı bulunduğu sekmeden atılmaz). */
const TabMemory = { map: new Map(), restore: false, page: null };
function tabs(host, defs, { cls = '', start = 0, onChange } = {}) {
  const bar = h('div', { class: 'tabs ' + cls }), panes = h('div', { style: { display: 'contents' } });
  const built = new Map(); let active = -1;
  const memKey = (App.current || '') + '#' + defs.map(d => d.label).join('|');
  if (TabMemory.restore && TabMemory.map.has(memKey)) { const m = TabMemory.map.get(memKey); if (m >= 0 && m < defs.length) start = m; }
  const sel = i => {
    active = i; TabMemory.map.set(memKey, i); $$('button', bar).forEach((b, j) => b.classList.toggle('active', j === i));
    $$(':scope > .tabpane', panes).forEach(p => p.classList.add('hidden'));
    let p = built.get(i);
    if (!p) { p = h('div', { class: 'tabpane' + (defs[i].noscroll ? ' noscroll' : '') }); built.set(i, p); panes.append(p); defs[i].build(p); }
    p.classList.remove('hidden'); onChange && onChange(i);
    defs[i].onShow && defs[i].onShow(p);
  };
  defs.forEach((d, i) => bar.append(h('button', { onclick: () => sel(i) }, d.label)));
  host.append(bar, panes); sel(start);
  return { select: sel, get active() { return active; } };
}
function field(label, input) { return h('label', { class: 'fld' }, h('span', {}, label), input); }
function sel(options, value, onChange) {
  const s = h('select'); options.forEach(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; s.append(h('option', { value: v }, t)); });
  if (value != null) s.value = value; if (onChange) s.onchange = () => onChange(s.value); return s;
}
function colChecks(table, defs, onChange) {
  const box = h('div', { class: 'colchecks' });
  table.cols.filter(c => !c.virtual).forEach(c => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = !table.hidden.has(c.key);
    cb.onchange = () => { cb.checked ? table.hidden.delete(c.key) : table.hidden.add(c.key); table.renderHead(); table.render(); onChange && onChange(); };
    box.append(h('label', { class: 'chk' }, cb, c.label));
  });
  return box;
}
function openChartWindow(title, svgFn, extra, { modes = null } = {}) {
  /* modes verilirse (örn. ['bar','line']) grafiğe çift tıklayınca görünüm sırayla değişir; svgFn üçüncü parametre olarak modu alır. */
  const st = { mode: modes ? modes[0] : '' };
  const wrap = h('div', { class: 'chartbox', style: { flex: 1 } });
  const draw = () => { wrap.innerHTML = svgFn(Math.max(App.isMobile() ? 280 : 700, wrap.clientWidth - 24), Math.max(App.isMobile() ? 260 : 420, wrap.clientHeight - 24), st.mode); };
  if (modes) {
    wrap.style.cursor = 'pointer'; wrap.style.userSelect = 'none'; wrap.title = 'Görünümü değiştirmek için çift tıklayın';
    wrap.addEventListener('dblclick', () => { st.mode = modes[(modes.indexOf(st.mode) + 1) % modes.length]; draw(); });
  }
  const w = Win.open({ title, width: 1100, height: 720, body: wrap, foot: [h('button', { class: 'btn dark', onclick: () => Print.chart(title, svgFn(1000, 620, st.mode)) }, 'PDF Yazdır'), extra || '', h('span', { class: 'mid muted' }, modes ? 'Çubuk / çizgi görünümü için grafiğe çift tıklayın' : 'Pencereyi büyütüp küçültebilirsiniz'), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')].filter(Boolean) });
  draw(); new ResizeObserver(draw).observe(wrap);
  // Pencere içindeki bağlamsal görünüm düğmeleri mevcut grafiği yeniden çizebilir.
  w.redrawChart = draw;
  return w;
}
function chartBox(svgFn, title, { zoom = true } = {}) {
  const box = h('div', { class: 'chartbox' + (zoom ? ' click' : '') });
  const draw = () => { box.innerHTML = svgFn(Math.max(280, box.clientWidth - 20), Math.max(260, box.clientHeight - 20)); };
  if (zoom) { box.title = 'Büyütmek için çift tıklayın'; box.addEventListener('dblclick', () => openChartWindow(title, svgFn)); }
  box.redraw = draw; setTimeout(draw, 0); new ResizeObserver(() => draw()).observe(box);
  return box;
}
/** Hareket/kayıt detay pencereleri için salt okunur kayıt formu */
function openRecordWindow(title, pairs, extraFoot) {
  const kv = h('div', { class: 'kv' });
  pairs.forEach(([k, v]) => kv.append(h('div', {}, k), h('div', {}, v == null || v === '' ? '—' : String(v))));
  const canEdit = typeof Edit !== 'undefined' && Edit.on();
  const body = h('div', {}, h('div', { class: 'note' }, canEdit ? 'Yönetici (MEKSOFTDATA) yetkisi: kaydı alttaki düğmelerle düzenleyebilir veya silebilirsiniz.' : 'Web sürümü salt okunurdur; kayıt değişiklikleri masaüstü programında yapılır.'), kv);
  const w = Win.open({ title, width: 760, height: Math.min(720, 160 + pairs.length * 38), body, foot: [...[].concat(extraFoot || []), h('span', { class: 'mid' }), h('button', { class: 'btn primary', onclick: () => w.close() }, 'Kapat')].filter(Boolean) });
  return w;
}
