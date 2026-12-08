'use strict';
/* ============================================================================
   MEKSoft Web — küçük .xlsx okuyucu (içe aktarma için)
   ZIP + DEFLATE (tarayıcının DecompressionStream'i) + SpreadsheetML. Yalnızca ilk sayfayı / istenen sayfayı okur.
   Hücre değeri: sayı | metin | { date:'YYYY-MM-DD' } (tarih biçimli sayısal hücreler)
   Kullanım:  const wb = await XlsxRead.read(arrayBuffer);  wb.sheets[0].rows  // [[hücre, ...], ...]
   ============================================================================ */
const XlsxRead = (() => {
  const dec = new TextDecoder('utf-8');
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'function') throw new Error('Bu tarayıcı .xlsx sıkıştırmasını açamıyor. Güncel Chrome / Edge / Safari kullanın.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function unzip(buf) {
    const b = new Uint8Array(buf); let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Geçerli bir .xlsx dosyası değil.');
    const n = u16(b, e + 10); let p = u32(b, e + 16); const files = {};
    for (let k = 0; k < n; k++) {
      if (u32(b, p) !== 0x02014b50) break;
      const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32), lho = u32(b, p + 42);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
      const start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      files[name] = { method, data: b.subarray(start, start + csize) };
      p += 46 + nlen + xlen + clen;
    }
    return files;
  }
  async function textOf(files, name) {
    const f = files[name]; if (!f) return null;
    if (f.method !== 0 && f.method !== 8) throw new Error('Desteklenmeyen .xlsx sıkıştırma yöntemi.');
    return dec.decode(f.method === 0 ? f.data : await inflateRaw(f.data));
  }
  const xml = t => new DOMParser().parseFromString(t, 'application/xml');
  const kids = (el, tag) => [...el.getElementsByTagName(tag)];
  const colIndex = ref => { const m = /^([A-Z]+)/.exec(ref || ''); let n = 0; for (const ch of (m ? m[1] : 'A')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  function isDateFormat(code) { const c = String(code || '').replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, ''); return /[ymdhs]/i.test(c) && !/^(general|0|#)/i.test(c.trim()); }
  const serialToIso = n => { const d = new Date(Math.round((Math.floor(n) - 25569) * 86400000)); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };

  async function read(buf) {
    const files = unzip(buf);
    const wbXml = await textOf(files, 'xl/workbook.xml'); if (!wbXml) throw new Error('Geçerli bir .xlsx dosyası değil (workbook yok).');
    const relsXml = await textOf(files, 'xl/_rels/workbook.xml.rels');
    const rels = {}; if (relsXml) kids(xml(relsXml), 'Relationship').forEach(r => { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    // paylaşılan metinler
    const shared = []; const ssXml = await textOf(files, 'xl/sharedStrings.xml');
    if (ssXml) kids(xml(ssXml), 'si').forEach(si => { shared.push(kids(si, 't').filter(t => !t.closest || !t.closest('rPh')).map(t => t.textContent).join('')); });
    // tarih biçimli stiller
    const dateXf = new Set(); const stXml = await textOf(files, 'xl/styles.xml');
    if (stXml) {
      const sd = xml(stXml), custom = {};
      kids(sd, 'numFmt').forEach(n => { custom[n.getAttribute('numFmtId')] = n.getAttribute('formatCode'); });
      const cx = sd.getElementsByTagName('cellXfs')[0];
      if (cx) [...cx.children].forEach((xf, i) => { const id = xf.getAttribute('numFmtId'); if (BUILTIN_DATE.has(+id) || (custom[id] && isDateFormat(custom[id]))) dateXf.add(i); });
    }
    const sheets = [];
    for (const s of kids(xml(wbXml), 'sheet')) {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let target = rels[rid] || ''; target = target.replace(/^\//, ''); if (!target.startsWith('xl/')) target = 'xl/' + target;
      const sx = await textOf(files, target); if (!sx) continue;
      const rows = [];
      kids(xml(sx), 'row').forEach(row => {
        const out = [];
        [...row.children].filter(c => c.tagName === 'c').forEach((c, i) => {
          const idx = c.getAttribute('r') ? colIndex(c.getAttribute('r')) : i, t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], style = +(c.getAttribute('s') || 0);
          let val = '';
          if (t === 's') val = v ? (shared[+v.textContent] ?? '') : '';
          else if (t === 'inlineStr') val = kids(c, 't').map(x => x.textContent).join('');
          else if (t === 'str') val = v ? v.textContent : '';
          else if (t === 'b') val = v ? (v.textContent === '1' ? 'TRUE' : 'FALSE') : '';
          else if (v && v.textContent !== '') { const n = Number(v.textContent); val = Number.isFinite(n) ? (dateXf.has(style) ? { date: serialToIso(n) } : n) : v.textContent; }
          out[idx] = val;
        });
        const rn = +(row.getAttribute('r') || rows.length + 1);
        while (rows.length < rn - 1) rows.push([]);
        rows[rn - 1] = Array.from(out, x => (x === undefined ? '' : x));
      });
      sheets.push({ name: s.getAttribute('name') || ('Sayfa' + (sheets.length + 1)), rows });
    }
    if (!sheets.length) throw new Error('Dosyada okunabilir sayfa bulunamadı.');
    return { sheets };
  }
  return { read };
})();
