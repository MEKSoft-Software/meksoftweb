'use strict';
/* ============ MEKSoft Web SVG grafik kütüphanesi (bağımlılıksız) ============ */
const Ch = {
  pal: ['#2563eb', '#16a34a', '#f59e0b', '#be123c', '#7c3aed', '#0891b2', '#ea580c', '#65a30d', '#db2777', '#475569', '#0d9488', '#a16207'],
  INC: '#15803d', INC_L: '#A9D6B5', EXP: '#be123c', EXP_L: '#D7A0B0', BORDO: '#800020',
  short(v) {
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' Mr';
    if (a >= 1e6) return (v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' Mn';
    if (a >= 1e3) return (v / 1e3).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' B';
    return v.toLocaleString('tr-TR', { maximumFractionDigits: 0 });
  },
  trunc(s, n) { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; },
  empty(w, hgt, msg = 'Gösterilecek veri yok') {
    return `<svg width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}"><text x="${w / 2}" y="${hgt / 2}" text-anchor="middle" fill="#64748b" font-size="14">${esc(msg)}</text></svg>`;
  },
  niceMax(v) {
    if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p;
    return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => f <= x + 1e-9) || 10) * p;
  },
  titleEl(w, title) { return title ? `<text x="${w / 2}" y="22" text-anchor="middle" font-size="15" font-weight="700" fill="#1e293b">${esc(title)}</text>` : ''; },
  /** yatay çubuk: items [{label,value,color?}] */
  barH(items, { w = 700, h: hh = 400, title = '', color = '#2563eb', unit = '' } = {}) {
    items = items.filter(i => i.value != null);
    if (!items.length) return Ch.empty(w, hh);
    const top = title ? 36 : 12, left = Math.min(220, Math.max(100, w * 0.28)), right = 90, rowH = Math.max(18, Math.min(34, (hh - top - 12) / items.length));
    const H = Math.max(hh, top + items.length * rowH + 12);
    const max = Math.max(...items.map(i => Math.abs(i.value)), 1);
    let s = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, title)}`;
    items.forEach((it, i) => {
      const y = top + i * rowH, bw = Math.max(1, (w - left - right) * Math.abs(it.value) / max), c = it.color || color;
      s += `<g><title>${esc(it.label)}: ${fmt(it.value)} ${unit}</title><text x="${left - 8}" y="${y + rowH / 2 + 4}" text-anchor="end" fill="#334155">${esc(Ch.trunc(it.label, Math.floor(left / 6.5)))}</text>` +
        `<rect x="${left}" y="${y + 3}" width="${bw}" height="${rowH - 6}" rx="3" fill="${c}"/><text x="${left + bw + 6}" y="${y + rowH / 2 + 4}" fill="#0f172a" font-weight="600">${esc(Ch.short(it.value))}</text></g>`;
    });
    return s + '</svg>';
  },
  /** ikili sütun: labels[], series [{name,color,values[]}], opsiyonel badge */
  cols(labels, series, { w = 700, h: hh = 400, title = '', badge = '', legend = true, legendItems = null } = {}) {
    if (!labels.length) return Ch.empty(w, hh);
    const top = title ? 40 : 20, bot = 56, left = 64, right = 16, ph = hh - top - bot, pw = w - left - right;
    const max = Ch.niceMax(Math.max(...series.flatMap(s => s.values.map(v => Math.abs(v || 0))), 1));
    const gw = pw / labels.length, bw = Math.min(46, gw * 0.7 / series.length);
    let s = `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, title)}`;
    for (let i = 0; i <= 5; i++) {
      const y = top + ph - ph * i / 5;
      s += `<line x1="${left}" x2="${w - right}" y1="${y}" y2="${y}" stroke="#e2e8f0"/><text x="${left - 6}" y="${y + 4}" text-anchor="end" fill="#64748b">${Ch.short(max * i / 5)}</text>`;
    }
    labels.forEach((lb, i) => {
      const gx = left + i * gw + (gw - bw * series.length) / 2;
      series.forEach((se, j) => {
        const v = se.values[i] || 0, bh = ph * Math.abs(v) / max, x = gx + j * bw, y = top + ph - bh;
        s += `<g><title>${esc(lb)} — ${esc(se.name)}: ${fmt(v)}</title><rect x="${x}" y="${y}" width="${bw - 2}" height="${bh}" rx="3" fill="${(se.colors && se.colors[i]) || se.color || Ch.pal[j]}"/><text x="${x + bw / 2 - 1}" y="${y - 4}" text-anchor="middle" font-size="11" fill="#0f172a">${Ch.short(v)}</text></g>`;
      });
      s += `<text x="${left + i * gw + gw / 2}" y="${top + ph + 18}" text-anchor="middle" fill="#334155">${esc(Ch.trunc(lb, Math.max(6, Math.floor(gw / 7))))}</text>`;
    });
    if (legend && series.length > 1 || (legend && series[0].name)) {
      let lx = left; (legendItems || series).forEach((se, j) => { s += `<rect x="${lx}" y="${hh - 22}" width="12" height="12" rx="2" fill="${se.color || Ch.pal[j]}"/><text x="${lx + 17}" y="${hh - 12}" fill="#334155">${esc(se.name)}</text>`; lx += 30 + se.name.length * 7; });
    }
    if (badge) s += `<rect x="${w - right - 190}" y="${top - 8}" width="190" height="26" rx="13" fill="#fde047" stroke="#ca8a04"/><text x="${w - right - 95}" y="${top + 10}" text-anchor="middle" font-weight="700" fill="#422006">${esc(badge)}</text>`;
    return s + '</svg>';
  },
  /** pasta / simit: items [{label,value}] */
  pie(items, { w = 600, h: hh = 400, title = '', donut = true, center = '' } = {}) {
    items = items.filter(i => i.value > 0);
    const tot = sum(items, i => i.value);
    if (!tot) return Ch.empty(w, hh);
    const top = title ? 36 : 8, legW = Math.min(240, w * 0.4), cx = (w - legW) / 2, cy = top + (hh - top) / 2, R = Math.max(40, Math.min(cx - 10, (hh - top) / 2 - 8)), r = donut ? R * 0.55 : 0;
    let a0 = -Math.PI / 2, s = `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, title)}`;
    const pt = (a, rad) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
    items.forEach((it, i) => {
      const frac = it.value / tot, a1 = a0 + frac * Math.PI * 2, col = it.color || Ch.pal[i % Ch.pal.length];
      const tip = `<title>${esc(it.label)}: ${fmt(it.value)} (%${(frac * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })})</title>`;
      if (frac > 0.9999) s += `<g>${tip}<circle cx="${cx}" cy="${cy}" r="${R}" fill="${col}"/>${donut ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/>` : ''}</g>`;
      else {
        const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R), [x2, y2] = pt(a1, r), [x3, y3] = pt(a0, r), big = frac > 0.5 ? 1 : 0;
        s += `<g>${tip}<path d="M${x0} ${y0} A${R} ${R} 0 ${big} 1 ${x1} ${y1} ${donut ? `L${x2} ${y2} A${r} ${r} 0 ${big} 0 ${x3} ${y3}` : `L${cx} ${cy}`} Z" fill="${col}" stroke="#fff" stroke-width="1.5"/></g>`;
      }
      if (frac > 0.04) { const [lx, ly] = pt((a0 + a1) / 2, (R + r) / 2 + (donut ? 0 : R * 0.2)); s += `<text x="${lx}" y="${ly + 4}" text-anchor="middle" fill="#fff" font-weight="700" font-size="11" pointer-events="none">%${(frac * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</text>`; }
      a0 = a1;
    });
    if (donut && center) s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="12" fill="#64748b">Toplam</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" font-weight="700" font-size="14" fill="#0f172a">${esc(center)}</text>`;
    const lx = w - legW + 6, rows = Math.min(items.length, Math.floor((hh - top - 10) / 20));
    items.slice(0, rows).forEach((it, i) => { const y = top + 8 + i * 20; s += `<rect x="${lx}" y="${y}" width="12" height="12" rx="2" fill="${it.color || Ch.pal[i % Ch.pal.length]}"/><text x="${lx + 18}" y="${y + 11}" fill="#334155">${esc(Ch.trunc(it.label, 26))}</text>`; });
    if (items.length > rows) s += `<text x="${lx}" y="${top + 8 + rows * 20 + 10}" fill="#64748b">+ ${items.length - rows} diğer</text>`;
    return s + '</svg>';
  },
  /** çizgi: labels[], series[{name,color,values[]}] */
  line(labels, series, { w = 700, h: hh = 380, title = '', valueLabels = [] } = {}) {
    if (!labels.length) return Ch.empty(w, hh);
    const top = title ? 40 : 16, bot = 52, left = 64, right = 16, ph = hh - top - bot, pw = w - left - right;
    const all = series.flatMap(s => s.values.map(v => v || 0)), mn = Math.min(0, ...all), mx = Ch.niceMax(Math.max(...all, 1));
    const X = i => left + (labels.length === 1 ? pw / 2 : pw * i / (labels.length - 1)), Y = v => top + ph - ph * ((v - mn) / (mx - mn || 1));
    let s = `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, title)}`;
    for (let i = 0; i <= 5; i++) { const v = mn + (mx - mn) * i / 5, y = Y(v); s += `<line x1="${left}" x2="${w - right}" y1="${y}" y2="${y}" stroke="#e2e8f0"/><text x="${left - 6}" y="${y + 4}" text-anchor="end" fill="#64748b">${Ch.short(v)}</text>`; }
    labels.forEach((l, i) => { if (labels.length <= 14 || i % Math.ceil(labels.length / 14) === 0) s += `<text x="${X(i)}" y="${top + ph + 18}" text-anchor="middle" fill="#334155">${esc(l)}</text>`; });
    series.forEach((se, j) => {
      const c = se.color || Ch.pal[j], pts = se.values.map((v, i) => `${X(i)},${Y(v || 0)}`).join(' ');
      s += `<polyline fill="none" stroke="${c}" stroke-width="2.5" points="${pts}"/>` + se.values.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v || 0)}" r="3.5" fill="${c}"><title>${esc(labels[i])} — ${esc(se.name)}: ${fmt(v)}</title></circle>`).join('');
      if (valueLabels.includes(j)) s += se.values.map((v, i) => `<text x="${X(i)}" y="${Y(v || 0) - 9}" text-anchor="middle" font-size="11" fill="#0f172a">${(v || 0).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</text>`).join('');
      s += `<rect x="${left + j * 130}" y="${hh - 22}" width="12" height="12" rx="2" fill="${c}"/><text x="${left + j * 130 + 17}" y="${hh - 12}" fill="#334155">${esc(se.name)}</text>`;
    });
    return s + '</svg>';
  },
  /* ---- Masaüstü "Tüm Personellerin Performansı" grafikleri ---- */
  perfPal: ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC', '#2F4B7C', '#A05195', '#D45087', '#665191', '#00A6A6', '#8C564B', '#BCBD22', '#17BECF', '#9467BD', '#1F77B4'],
  twoLine(x, yc, name, sub, anchor = 'end') {
    return `<text text-anchor="${anchor}" font-size="12" fill="#334155"><tspan x="${x}" y="${yc - 2}">${esc(Ch.trunc(name, 26))}</tspan><tspan x="${x}" dy="14" fill="#64748b">(${esc(Ch.trunc(sub || '-', 24))})</tspan></text>`;
  },
  /** yatay çubuk (kişi başına ayrı renk) + kesikli sınır çizgisi. items [{name,sub,value}] */
  perfBars(items, { w = 900, h: hh = 400, limit = 0, limitText = '' } = {}) {
    if (!items.length) return Ch.empty(w, hh, 'Seçilen aylarda çalışma dönemi bulunan personel yok.');
    const top = 44, bot = 50, left = Math.min(260, Math.max(150, w * 0.2)), right = 70, rowH = 38;
    const H = Math.max(hh, top + items.length * rowH + bot), pw = w - left - right, ph = items.length * rowH;
    const max = Ch.niceMax(Math.max(limit, ...items.map(i => i.value), 1) * 1.05), X = v => left + pw * v / max;
    let s = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, 'Personel Bazında Çalışma Süresi (Saat)')}`;
    for (let i = 0; i <= 5; i++) { const x = X(max * i / 5); s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${top + ph}" stroke="#e2e8f0"/><text x="${x}" y="${top + ph + 16}" text-anchor="middle" fill="#64748b">${Math.round(max * i / 5).toLocaleString('tr-TR')}</text>`; }
    s += `<text x="${left + pw / 2}" y="${top + ph + 36}" text-anchor="middle" fill="#334155">Çalışılan toplam saat</text>`;
    items.forEach((it, i) => {
      const y = top + i * rowH, bw = Math.max(1, X(it.value) - left), c = Ch.perfPal[i % Ch.perfPal.length];
      s += `<g><title>${esc(it.name)} (${esc(it.sub || '-')}): ${it.value.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} saat</title>${Ch.twoLine(left - 8, y + rowH / 2 + 2, it.name, it.sub)}<rect x="${left}" y="${y + 4}" width="${bw}" height="${rowH - 8}" fill="${c}" stroke="#fff" stroke-width="0.7"/><text x="${left + bw + 5}" y="${y + rowH / 2 + 4}" font-size="11" fill="#0f172a">${it.value.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</text></g>`;
    });
    if (limit > 0) {
      const lx = X(limit);
      s += `<line x1="${lx}" x2="${lx}" y1="${top}" y2="${top + ph}" stroke="#8b1e2d" stroke-width="2" stroke-dasharray="7 5"/>`;
      const bx = w - right - 250, by = top + ph - 30;
      s += `<rect x="${bx}" y="${by}" width="240" height="24" rx="3" fill="#fff" stroke="#cbd5e1"/><line x1="${bx + 8}" x2="${bx + 36}" y1="${by + 12}" y2="${by + 12}" stroke="#8b1e2d" stroke-width="2" stroke-dasharray="7 5"/><text x="${bx + 42}" y="${by + 16}" font-size="11" fill="#334155">${esc(limitText)}</text>`;
    }
    return s + '</svg>';
  },
  /** aylar X ekseninde, her personel kendi şeridinde çizgi. items [{name,sub,values[12],idx[]}], sel = seçili ay indeksleri */
  perfLanes(items, sel, monthNames, { w = 900, h: hh = 400 } = {}) {
    if (!items.length || !sel.length) return Ch.empty(w, hh, 'Seçilen aylarda çalışma dönemi bulunan personel yok.');
    const top = 44, bot = 60, left = Math.min(260, Math.max(150, w * 0.2)), right = 30, laneH = 74;
    const H = Math.max(hh, top + items.length * laneH + bot), pw = w - left - right, ph = items.length * laneH;
    const maxV = Math.max(...items.flatMap(it => it.idx.map(i => it.values[i])), 0), amp = laneH * 0.36, sc = maxV > 0 ? amp / maxV : 0;
    const pos = {}; sel.forEach((m, k) => { pos[m] = k + 1; });
    const X = k => left + pw * (k - 0.5) / sel.length;
    let s = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="Segoe UI,Arial" font-size="12">${Ch.titleEl(w, 'Personel Bazında Çalışma Süresi (Aylık)')}`;
    sel.forEach((m, k) => { const x = X(k + 1); s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${top + ph}" stroke="#e2e8f0"/><text x="${x}" y="${top + ph + 18}" text-anchor="end" fill="#334155" transform="rotate(-30 ${x} ${top + ph + 18})">${esc(monthNames[m])}</text>`; });
    for (let i = 0; i <= items.length; i++) s += `<line x1="${left}" x2="${w - right}" y1="${top + i * laneH}" y2="${top + i * laneH}" stroke="#eef2f7"/>`;
    s += `<text x="${left + pw / 2}" y="${H - 8}" text-anchor="middle" fill="#334155">Ay</text>`;
    items.forEach((it, i) => {
      const cy = top + i * laneH + laneH / 2 + 8, c = Ch.perfPal[i % Ch.perfPal.length];
      s += Ch.twoLine(left - 8, cy, it.name, it.sub);
      const pts = it.idx.map(m => [X(pos[m]), cy - it.values[m] * sc, it.values[m], m]);
      if (pts.length) s += `<polyline fill="none" stroke="${c}" stroke-width="2.2" stroke-linejoin="round" points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}"/>`;
      pts.forEach(p => { s += `<g><title>${esc(it.name)} — ${esc(monthNames[p[3]])}: ${p[2].toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} saat</title><circle cx="${p[0]}" cy="${p[1]}" r="3.6" fill="${c}"/><text x="${p[0]}" y="${p[1] - 8}" text-anchor="middle" font-size="10" fill="#263238">${p[2].toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} saat</text></g>`; });
    });
    return s + '</svg>';
  },
};
