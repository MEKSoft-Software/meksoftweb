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
  pie(items, { w = 600, h: hh = 400, title = '', donut = true, center = '', values = false, unit = 'TL', plain = false, boldValues = true, bare = false } = {}) {
    items = items.filter(i => i.value > 0);
    const tot = sum(items, i => i.value);
    if (!tot) return Ch.empty(w, hh);
    const top = title ? 36 : 8, legW = bare ? 0 : values ? Math.min(380, w * 0.45) : Math.min(240, w * 0.4), cx = (w - legW) / 2, cy = top + (hh - top) / 2, R = Math.max(40, Math.min(cx - 10, (hh - top) / 2 - 8)), r = donut ? R * 0.55 : 0;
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
    if (donut && center) s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="12" fill="#64748b">Toplam</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" font-weight="700" font-size="${Math.max(8, Math.min(bare || r > 90 ? 22 : 14, r * 3.2 / String(center).length))}" fill="#0f172a">${esc(center)}</text>`;
    if (bare) return s + '</svg>';   // yalnızca simit; liste ayrıca yazılır
    if (values) { // özet listesi: ad + tutar (dar ekranda tutar adın altında)
      const lx = w - legW + 6, two = legW < 300, step = two ? 32 : 20, money = v => `${plain ? String(Math.round(v)) : fmt(v)}${unit ? ' ' + unit : ''}`;
      const fit = Math.max(1, Math.floor((hh - top - 10) / step)), rows = items.length > fit ? Math.max(1, fit - 1) : items.length;
      const chars = Math.max(6, Math.floor((legW - 24 - (two ? 0 : 120)) / 7));
      const amt = (y, v) => two ? `<text x="${lx + 18}" y="${y + 25}" fill="#0f172a"${boldValues ? ' font-weight="700"' : ''}>${money(v)}</text>` : `<text x="${w - 6}" y="${y + 11}" text-anchor="end" fill="#0f172a"${boldValues ? ' font-weight="700"' : ''}>${money(v)}</text>`;
      items.slice(0, rows).forEach((it, i) => { const y = top + 8 + i * step; s += `<rect x="${lx}" y="${y}" width="12" height="12" rx="2" fill="${it.color || Ch.pal[i % Ch.pal.length]}"/><text x="${lx + 18}" y="${y + 11}" fill="#334155">${esc(Ch.trunc(it.label, chars))}</text>${amt(y, it.value)}`; });
      if (items.length > rows) { const y = top + 8 + rows * step; s += `<text x="${lx + 18}" y="${y + 11}" fill="#64748b">+ ${items.length - rows} diğer</text>${amt(y, sum(items.slice(rows), i => i.value))}`; }
    } else {
      const lx = w - legW + 6, rows = Math.min(items.length, Math.floor((hh - top - 10) / 20));
      items.slice(0, rows).forEach((it, i) => { const y = top + 8 + i * 20; s += `<rect x="${lx}" y="${y}" width="12" height="12" rx="2" fill="${it.color || Ch.pal[i % Ch.pal.length]}"/><text x="${lx + 18}" y="${y + 11}" fill="#334155">${esc(Ch.trunc(it.label, 26))}</text>`; });
      if (items.length > rows) s += `<text x="${lx}" y="${top + 8 + rows * 20 + 10}" fill="#64748b">+ ${items.length - rows} diğer</text>`;
    }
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
  /**
   * Masaüstü uygulamasındaki yıllık personel performans yerleşimi:
   * kişisel hedef arka plan çubuğu, gerçekleşen renkli çubuk ve sağdaki bilgi sütunları.
   * items: [{name, sub, value, target}]
   */
  perfBars(items, { w = 1400, h: hh = 700 } = {}) {
    if (!items.length) return Ch.empty(w, hh, 'Seçilen aylarda çalışma dönemi bulunan personel yok.');

    const top = 76, bottom = 58;
    const rowH = Math.max(42, Math.min(78, (hh - top - bottom) / items.length));
    const H = Math.max(hh, top + items.length * rowH + bottom);
    const labelW = Math.min(145, Math.max(110, w * 0.08));
    const infoLeft = Math.round(w * 0.645);
    const plotLeft = labelW;
    const plotRight = infoLeft - 26;
    const plotW = Math.max(150, plotRight - plotLeft);
    const infoRight = w - 12;
    const infoW = Math.max(240, infoRight - infoLeft);

    const maxValue = Math.max(1, ...items.flatMap(it => [Number(it.value) || 0, Number(it.target) || 0]));
    const rawStep = maxValue / 6;
    const power = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const normalizedStep = rawStep / power;
    const stepFactor = [1, 2, 2.5, 5, 10].find(v => normalizedStep <= v) || 10;
    const step = stepFactor * power;
    // Çubuğun sonunda pay bırakılır; eksende 0, 500, 1.000 ... gibi temiz aralıklar korunur.
    const axisMax = Math.max(step, maxValue * 1.06);
    const X = v => plotLeft + plotW * Math.max(0, Number(v) || 0) / axisMax;
    const centers = [0.11, 0.37, 0.64, 0.89].map(p => infoLeft + infoW * p);
    const fontMain = w < 1150 ? 10 : 11;
    const fontInfo = w < 1150 ? 9.5 : 11;
    const fmtHours = v => Number(v || 0).toLocaleString('tr-TR', {
      minimumFractionDigits: Math.abs(Number(v || 0) % 1) > 0.0001 ? 1 : 0,
      maximumFractionDigits: 1,
    });
    const personPalette = [
      '#3977A8', '#E08A3E', '#3F967A', '#8B6BB1', '#C85C68',
      '#6D91B5', '#B18A35', '#4D9AA5', '#A66F52', '#6576B8',
      '#7D9B45', '#B36F9C', '#5685A0', '#D07850', '#6D9B88',
      '#927EAE', '#A65F5F', '#7896A8', '#A18A55', '#6D8C70',
    ];
    const plotBottom = top + items.length * rowH;
    const plotTitleX = (plotLeft + plotRight) / 2;
    let s = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="Segoe UI,Arial" font-size="12">`;
    s += `<rect x="0" y="0" width="${w}" height="${H}" fill="#f4f6fa"/>`;
    s += `<text x="${plotTitleX}" y="31" text-anchor="middle" font-size="15" font-weight="700" fill="#243b53">YILLIK HEDEFE GÖRE ÇALIŞMA DURUMU</text>`;

    // Saat ekseni sadece kişi bazındaki gerçekleşen ve hedef değerlerine göre belirlenir.
    for (let value = 0; value <= axisMax; value += step) {
      const x = X(value);
      s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${plotBottom}" stroke="#d7e0eb" stroke-dasharray="2 2"/>`;
      s += `<text x="${x}" y="${plotBottom + 18}" text-anchor="middle" fill="#64748b" font-size="11">${Math.round(value).toLocaleString('tr-TR')}</text>`;
    }
    s += `<text x="${(plotLeft + plotRight) / 2}" y="${H - 12}" text-anchor="middle" fill="#526273" font-size="12">Toplam gerçekleşen çalışma süresi (saat)</text>`;

    const headers = ['HEDEF SAAT', 'GERÇEKLEŞEN', 'EKSİK / FAZLA', 'TAMAMLANMA'];
    headers.forEach((label, i) => {
      s += `<text x="${centers[i]}" y="${top - 17}" text-anchor="middle" fill="#17365d" font-size="${fontInfo}" font-weight="700">${label}</text>`;
    });

    items.forEach((it, i) => {
      const y = top + i * rowH + rowH / 2;
      const actual = Math.max(0, Number(it.value) || 0);
      const target = Math.max(0, Number(it.target) || 0);
      const difference = actual - target;
      const rate = target > 0 ? actual / target * 100 : 0;
      const color = personPalette[i % personPalette.length];
      const trackH = Math.min(32, rowH * 0.58);
      const barH = Math.min(22, rowH * 0.38);
      const trackY = y - trackH / 2;
      const barY = y - barH / 2;
      const targetX = X(target);
      const targetW = Math.max(0, targetX - plotLeft);
      const actualW = Math.max(0, X(actual) - plotLeft);
      const nameChars = Math.max(17, Math.floor((labelW - 18) / 7));

      s += `<text x="${plotLeft - 9}" y="${y - 2}" text-anchor="end" fill="#263746" font-size="${fontMain}">${esc(Ch.trunc(it.name, nameChars))}</text>`;
      s += `<text x="${plotLeft - 9}" y="${y + 13}" text-anchor="end" fill="#64748b" font-size="${Math.max(9, fontMain - 1)}">(${esc(Ch.trunc(it.sub || '-', nameChars))})</text>`;

      s += `<g><title>${esc(it.name)} (${esc(it.sub || '-')}) — Hedef: ${fmtHours(target)} saat; Gerçekleşen: ${fmtHours(actual)} saat; Fark: ${fmtHours(difference)} saat; Tamamlanma: %${rate.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</title>`;
      s += `<rect x="${plotLeft}" y="${trackY}" width="${targetW}" height="${trackH}" fill="#e8eef4" stroke="#d8e2eb" stroke-width="0.7"/>`;
      s += `<rect x="${plotLeft}" y="${barY}" width="${actualW}" height="${barH}" fill="${color}"/>`;
      s += `<line x1="${targetX}" x2="${targetX}" y1="${y - trackH / 2 - 4}" y2="${y + trackH / 2 + 4}" stroke="#e49b46" stroke-width="2.6"/>`;
      s += `</g>`;

      s += `<text x="${centers[0]}" y="${y + 4}" text-anchor="middle" fill="#40536b" font-size="${fontInfo}">${fmtHours(target)} saat</text>`;
      s += `<text x="${centers[1]}" y="${y + 4}" text-anchor="middle" fill="#40536b" font-size="${fontInfo}">${fmtHours(actual)} saat</text>`;
      const diffColor = difference < 0 ? '#dc2626' : difference > 0 ? '#15803d' : '#40536b';
      s += `<text x="${centers[2]}" y="${y + 4}" text-anchor="middle" fill="${diffColor}" font-size="${fontInfo}">${fmtHours(difference)} saat</text>`;
      const rateColor = rate >= 100 ? '#15803d' : '#dc2626';
      s += `<text x="${centers[3]}" y="${y + 4}" text-anchor="middle" fill="${rateColor}" font-size="${fontInfo}" font-weight="700">%${Math.round(rate)}</text>`;
    });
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
