'use strict';
/* ============================================================================
   MEKSoft Web — Gerçek Excel (.xlsx) üretici. Harici kütüphane gerektirmez.
   - OOXML (SpreadsheetML) + ZIP; mümkünse DEFLATE (CompressionStream), değilse STORE.
   - Başlık satırı biçimli, ilk satır sabit, otomatik filtre, sütun genişlikleri,
     sayılar gerçek sayı, tarihler gerçek tarih (GG.AA.YYYY), toplam satırı kalın.
   Kullanım:  await Xlsx.download('Dosya.xlsx', { sheet:'Tablo', headers:[...], rows:[[cell,...]], totals:[[cell,...]] })
   cell:  string | number | { v:number, f:'int'|'dec2'|'dec' } | { d:'YYYY-MM-DD' } | null
   ============================================================================ */
const Xlsx = (() => {
  const enc = new TextEncoder();

  /* ---------- CRC32 ---------- */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  /* ---------- DEFLATE (tarayıcı destekliyorsa) ---------- */
  async function deflateRaw(bytes) {
    if (typeof CompressionStream !== 'function') return null;
    try {
      const cs = new CompressionStream('deflate-raw');
      const w = cs.writable.getWriter(); w.write(bytes); w.close();
      return new Uint8Array(await new Response(cs.readable).arrayBuffer());
    } catch (e) { return null; }
  }

  /* ---------- ZIP ---------- */
  async function zip(files) { // files: [{name, data:Uint8Array}]
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [], central = []; let offset = 0;
    const u16 = (v, n) => { v.push(n & 255, (n >>> 8) & 255); };
    const u32 = (v, n) => { v.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255); };
    for (const f of files) {
      const name = enc.encode(f.name), raw = f.data, crc = crc32(raw);
      let data = raw, method = 0;
      if (raw.length > 256) { const d = await deflateRaw(raw); if (d && d.length < raw.length) { data = d; method = 8; } }
      const lh = []; u32(lh, 0x04034B50); u16(lh, 20); u16(lh, 0x0800); u16(lh, method); u16(lh, dosTime); u16(lh, dosDate);
      u32(lh, crc); u32(lh, data.length); u32(lh, raw.length); u16(lh, name.length); u16(lh, 0);
      parts.push(new Uint8Array(lh), name, data);
      const ch = []; u32(ch, 0x02014B50); u16(ch, 20); u16(ch, 20); u16(ch, 0x0800); u16(ch, method); u16(ch, dosTime); u16(ch, dosDate);
      u32(ch, crc); u32(ch, data.length); u32(ch, raw.length); u16(ch, name.length); u16(ch, 0); u16(ch, 0); u16(ch, 0); u16(ch, 0); u32(ch, 0); u32(ch, offset);
      central.push(new Uint8Array(ch), name);
      offset += lh.length + name.length + data.length;
    }
    let csize = 0; for (const c of central) csize += c.length;
    const end = []; u32(end, 0x06054B50); u16(end, 0); u16(end, 0); u16(end, files.length); u16(end, files.length); u32(end, csize); u32(end, offset); u16(end, 0);
    return new Blob([...parts, ...central, new Uint8Array(end)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /* ---------- XML yardımcıları ---------- */
  const xmlEsc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function dateSerial(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return null;
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]); if (isNaN(ms)) return null;
    return Math.round(ms / 86400000) + 25569;
  }

  /* ---------- Stil kaydı ---------- */
  // Her (tür, hizalama, toplam) birleşimi için hücre biçimi (xf) üretilir.
  function makeStyles() {
    const api = { tone: '' };
    const xfs = [], map = new Map();
    const numFmts = { dec2: 164, date: 165, dec: 166 };   // 164: #,##0.00  165: dd.mm.yyyy  166: #,##0.####
    const builtin = { int: 3, text: 0, general: 0 };     // 3: #,##0
    function xf(kind, align, total) {
      const tone = kind === 'head' ? '' : api.tone;
      const key = kind + '|' + align + '|' + (total ? 1 : 0) + '|' + tone;
      if (map.has(key)) return map.get(key);
      const numFmtId = kind === 'head' ? 0 : (numFmts[kind] ?? builtin[kind] ?? 0);
      const fontId = kind === 'head' ? 1 : tone ? { r: 3, g: 4, b: 5, rb: 6, gb: 7 }[tone] : (total ? 2 : 0);
      const fillId = kind === 'head' ? 2 : (total ? 3 : 0);
      const al = kind === 'head' ? '<alignment horizontal="center" vertical="center" wrapText="1"/>'
        : `<alignment horizontal="${align === 'r' ? 'right' : align === 'c' ? 'center' : (kind === 'text' ? 'left' : 'right')}" vertical="center"/>`;
      xfs.push(`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="1" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ''} applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`);
      map.set(key, xfs.length - 1); return xfs.length - 1;
    }
    xf('text', 'l', false);                 // 0 = varsayılan
    const xml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="166" formatCode="#,##0.####"/></numFmts>
<fonts count="8"><font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF172033"/><name val="Calibri"/><family val="2"/></font>${[['DC2626', 0], ['15803D', 0], ['1E293B', 1], ['DC2626', 1], ['15803D', 1]].map(([c, b]) => `<font>${b ? '<b/>' : ''}<sz val="11"/><color rgb="FF${c}"/><name val="Calibri"/><family val="2"/></font>`).join('')}</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF1F6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
    return Object.assign(api, { xf, xml });
  }

  function safeSheetName(n) { n = String(n || 'Tablo').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, ''); return (n || 'Tablo').slice(0, 31); }

  /* ---------- Çalışma kitabı ---------- */
  async function build({ sheet = 'Tablo', headers = [], rows = [], totals = [], aligns = [], styles = [], totalStyles = [] }) {
    const st = makeStyles(), nCols = headers.length;
    const widths = headers.map(l => Math.min(36, Math.max(12, String(l ?? '').length + 4)));
    const cellXml = (cell, r, c, total) => {
      const ref = colName(c) + r, al = aligns[c] || 'l';
      if (cell == null || cell === '') return `<c r="${ref}" s="${st.xf('text', al, total)}"/>`;
      if (typeof cell === 'number' && isFinite(cell)) { widths[c] = Math.max(widths[c], Math.min(36, String(cell).length + 3)); return `<c r="${ref}" s="${st.xf('dec2', al, total)}"><v>${cell}</v></c>`; }
      if (typeof cell === 'object' && cell.d !== undefined) {
        const s = dateSerial(cell.d); if (s != null) { widths[c] = Math.max(widths[c], 12); return `<c r="${ref}" s="${st.xf('date', 'c', total)}"><v>${s}</v></c>`; }
        cell = String(cell.d);
      } else if (typeof cell === 'object' && cell.v !== undefined) {
        const kind = cell.f === 'int' ? 'int' : cell.f === 'dec' ? 'dec' : 'dec2';
        widths[c] = Math.max(widths[c], Math.min(36, String(cell.v.toFixed ? cell.v.toFixed(2) : cell.v).length + 4));
        return `<c r="${ref}" s="${st.xf(kind, al, total)}"><v>${cell.v}</v></c>`;
      }
      const t = String(cell); widths[c] = Math.max(widths[c], Math.min(36, t.split(/\r?\n/).reduce((m, x) => Math.max(m, x.length), 0) + 2));
      return `<c r="${ref}" s="${st.xf('text', al, total)}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(t)}</t></is></c>`;
    };
    const out = [];
    out.push(`<row r="1" ht="22" customHeight="1">${headers.map((l, i) => `<c r="${colName(i)}1" s="${st.xf('head', 'c', false)}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(l ?? '')}</t></is></c>`).join('')}</row>`);
    let r = 2;
    for (const row of rows) { out.push(`<row r="${r}">${Array.from({ length: nCols }, (_, c) => (st.tone = (styles[r - 2] || [])[c] || '', cellXml(row[c], r, c, false))).join('')}</row>`); r++; }
    const lastData = r - 1;
    for (const row of totals) { out.push(`<row r="${r}">${Array.from({ length: nCols }, (_, c) => (st.tone = totalStyles[c] || '', cellXml(row[c], r, c, true))).join('')}</row>`); r++; }
    st.tone = '';
    const lastCell = colName(Math.max(0, nCols - 1)) + Math.max(1, r - 1);
    const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(2)}" customWidth="1"/>`).join('')}</cols>`;
    const filter = nCols && lastData >= 1 ? `<autoFilter ref="A1:${colName(nCols - 1)}${Math.max(1, lastData)}"/>` : '';
    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${lastCell}"/><sheetViews><sheetView workbookViewId="0" showGridLines="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${out.join('')}</sheetData>${filter}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;
    const name = safeSheetName(sheet), stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
      ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>MEKSoft Web</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`],
      ['docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>MEKSoft Web</Application></Properties>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${xmlEsc(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', st.xml()],
      ['xl/worksheets/sheet1.xml', sheetXml],
    ];
    return zip(files.map(([n, x]) => ({ name: n, data: enc.encode(x) })));
  }

  /** Dosyayı indirir. name .xlsx ile bitmezse uzantı düzeltilir. */
  async function download(name, spec) {
    name = String(name || 'tablo.xlsx').replace(/\.(csv|xlsx?|txt)$/i, '') + '.xlsx';
    if (!spec.sheet) spec.sheet = name.replace(/\.xlsx$/i, '').replace(/_/g, ' ');
    const blob = await build(spec);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return blob;
  }
  return { build, download, dateSerial };
})();
