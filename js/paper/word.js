// Word (.docx) files made in the browser, without a library: a docx is a zip of
// XML files. Maths becomes real Word equations, pictures are kept, and page
// headers and footers use Word's own page numbers, so everything can be edited.
import { imageUrl } from '../supa.js';
import { FONTS, parts, writtenParts, partMarks, runs, numText, optText, markText, letterOnly, versioned, headFacts, schemeOf, total, FIELDS } from './model.js';
import { optColumns, pageMm } from './pages.js';

// ---------- Zip (stored, no compression) ------------------------------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(); const body = []; const dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name); const d = typeof data === 'string' ? enc.encode(data) : data; const crc = crc32(d);
    const head = (sig, extra) => { const b = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0; const w2 = (v) => { b.setUint16(o, v, true); o += 2; }; const w4 = (v) => { b.setUint32(o, v, true); o += 4; };
      w4(sig); if (extra) w2(20); w2(20); w2(0x800); w2(0); w2(0); w2(0x5a21); w4(crc); w4(d.length); w4(d.length); w2(n.length); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(at); } return new Uint8Array(b.buffer); };
    const l = head(0x04034b50, false); dir.push(head(0x02014b50, true), n); body.push(l, n, d); at += l.length + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0); const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...body, ...dir, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

// ---------- Small XML helpers -------------------------------------------------
// eslint-disable-next-line no-control-regex
const x = (s) => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mm = (v) => Math.round((v * 1440) / 25.4);   // twips
const run = (s, o = {}) => `<w:r>${o.b || o.i || o.u || o.sz || o.color || o.sup || o.sub ? `<w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${Math.round(o.sz * 2)}"/>` : ''}${o.u ? '<w:u w:val="single"/>' : ''}${o.sup ? '<w:vertAlign w:val="superscript"/>' : o.sub ? '<w:vertAlign w:val="subscript"/>' : ''}</w:rPr>` : ''}${
  String(s).split(/(\t|\n)/).map((t) => (t === '\t' ? '<w:tab/>' : t === '\n' ? '<w:br/>' : t ? `<w:t xml:space="preserve">${x(t)}</w:t>` : '')).join('')}</w:r>`;
const field = (code) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
// o: left, hang (twips), align, before, after (twips), exact (twips), keep (with next), tabs [[pos, kind, leader]], bdr (xml), shade, style
function para(inner, o = {}) {
  const pr = [
    o.style ? `<w:pStyle w:val="${o.style}"/>` : '', o.keep ? '<w:keepNext/>' : '', o.keepLines === false ? '' : '<w:keepLines/>', o.pageBreak ? '<w:pageBreakBefore/>' : '',
    o.num ? `<w:numPr><w:ilvl w:val="${o.lvl || 0}"/><w:numId w:val="${o.num}"/></w:numPr>` : '',
    o.bdr ? `<w:pBdr>${o.bdr}</w:pBdr>` : '', o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : '',
    o.tabs?.length ? `<w:tabs>${o.tabs.slice().sort((a, b) => a[0] - b[0]).map(([p, k = 'left', l]) => `<w:tab w:val="${k}"${l ? ` w:leader="${l}"` : ''} w:pos="${Math.round(p)}"/>`).join('')}</w:tabs>` : '',
    `<w:spacing w:before="${o.before || 0}" w:after="${o.after || 0}"${o.exact ? ` w:line="${o.exact}" w:lineRule="exact"` : ''}/>`,
    o.left || o.hang ? `<w:ind w:left="${Math.round(o.left || 0)}"${o.hang ? ` w:hanging="${Math.round(o.hang)}"` : ''}/>` : '',
    o.align ? `<w:jc w:val="${o.align}"/>` : ''].join('');
  return `<w:p><w:pPr>${pr}</w:pPr>${inner}</w:p>`;
}
const line = (side, sz = 6, c = '000000', sp = 1) => `<w:${side} w:val="single" w:sz="${sz}" w:space="${sp}" w:color="${c}"/>`;
const boxAll = (sz = 4, c = '777777') => ['top', 'left', 'bottom', 'right'].map((s) => line(s, sz, c, 4)).join('');
// rows: [[cell xml (paragraphs)]]; widths in twips; borders: 'all' | 'none' | 'outer'
function table(rows, widths, { borders = 'all', ind = 0, align } = {}) {
  const b = borders === 'none' ? '' : ['top', 'left', 'bottom', 'right', ...(borders === 'all' ? ['insideH', 'insideV'] : [])].map((s) => line(s, borders === 'outer' ? 8 : 4, '000000', 0)).join('');
  const ws = widths.map((w) => Math.round(w));
  return `<w:tbl><w:tblPr><w:tblW w:w="${ws.reduce((a, c) => a + c, 0)}" w:type="dxa"/>${align ? `<w:jc w:val="${align}"/>` : ''}${ind ? `<w:tblInd w:w="${Math.round(ind)}" w:type="dxa"/>` : ''}${b ? `<w:tblBorders>${b}</w:tblBorders>` : ''}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${
    rows.map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${ws[i]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${c || para('')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
}

// ---------- Maths: TeX -> MathML (KaTeX) -> Word equation (OMML) ----------------
const mr = (s, plain) => (s ? `<m:r>${plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${x(s)}</m:t></m:r>` : '');
function omml(n) {
  if (n.nodeType === 3) return '';
  const k = [...n.children]; const all = () => k.map(omml).join(''); const e = (t, c) => `<m:${t}>${c ? omml(c) : ''}</m:${t}>`;
  const tx = n.textContent.replace(/[\u2061-\u2064]/g, '');
  switch (n.localName) {
    case 'mi': return mr(tx, n.getAttribute('mathvariant') === 'normal' || tx.length > 1);
    case 'mn': case 'mtext': return mr(tx.replace(/\u00a0/g, ' '), true);
    case 'mo': return mr(tx, true);
    case 'mspace': { const w = parseFloat(n.getAttribute('width') || '0'); return w > 0.1 ? mr(w > 0.8 ? '\u2003' : ' ', true) : ''; }
    case 'mfrac': return `<m:f>${n.getAttribute('linethickness') === '0px' ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}${e('num', k[0])}${e('den', k[1])}</m:f>`;
    case 'msup': return `<m:sSup>${e('e', k[0])}${e('sup', k[1])}</m:sSup>`;
    case 'msub': return `<m:sSub>${e('e', k[0])}${e('sub', k[1])}</m:sSub>`;
    case 'msubsup': return `<m:sSubSup>${e('e', k[0])}${e('sub', k[1])}${e('sup', k[2])}</m:sSubSup>`;
    case 'msqrt': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${all()}</m:e></m:rad>`;
    case 'mroot': return `<m:rad>${e('deg', k[1])}${e('e', k[0])}</m:rad>`;
    case 'mover': { const a = k[1]?.textContent.trim(); const ch = { '→': '\u20d7', '⃗': '\u20d7', '^': '\u0302', '\u02c6': '\u0302', '˙': '\u0307', '¨': '\u0308', '~': '\u0303' }[a];
      if (ch) return `<m:acc><m:accPr><m:chr m:val="${ch}"/></m:accPr>${e('e', k[0])}</m:acc>`;
      if (/^[‾¯―—_]$/.test(a)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr>${e('e', k[0])}</m:bar>`;
      return `<m:limUpp>${e('e', k[0])}${e('lim', k[1])}</m:limUpp>`; }
    case 'munder': return `<m:limLow>${e('e', k[0])}${e('lim', k[1])}</m:limLow>`;
    case 'munderover': return `<m:limUpp><m:e><m:limLow>${e('e', k[0])}${e('lim', k[1])}</m:limLow></m:e>${e('lim', k[2])}</m:limUpp>`;
    case 'mtable': { const rows = k.map((r) => [...r.children]); const c = Math.max(1, ...rows.map((r) => r.length));
      return `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${c}"/><m:mcJc m:val="left"/></m:mcPr></m:mc></m:mcs></m:mPr>${rows.map((r) => `<m:mr>${Array.from({ length: c }, (_, i) => `<m:e>${r[i] ? omml(r[i]) : ''}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`; }
    case 'semantics': return k[0] ? omml(k[0]) : '';
    case 'annotation': return '';
    default: return all();   // math, mrow, mstyle, mpadded, mtd...
  }
}
export function mathXml(tex) {
  try {
    const d = document.createElement('div');
    d.innerHTML = window.katex.renderToString(tex, { output: 'mathml', throwOnError: true });
    const o = omml(d.querySelector('math'));
    return o ? `<m:oMath>${o}</m:oMath>` : '';
  } catch { return run(tex, { i: true }); }
}
const inline = (s, o = {}) => runs(s).map((r) => (r.math ? mathXml(r.s) : run(r.s, { ...o, b: o.b || r.b, u: r.u }))).join('');

// ---------- Pictures ----------------------------------------------------------
class Media {
  constructor() { this.list = []; this.seen = new Map(); }
  async load(url) {   // -> { rid, w, h } natural size in px, or null
    if (this.seen.has(url)) return this.seen.get(url);
    const job = (async () => {
      try {
        const blob = await (await fetch(url)).blob(); const u = URL.createObjectURL(blob);
        try {
          const im = new Image(); im.src = u; await im.decode();
          const w = im.naturalWidth || 400; const h = im.naturalHeight || 300; let bytes = new Uint8Array(await blob.arrayBuffer()); let ext = { 'image/png': 'png', 'image/jpeg': 'jpeg' }[blob.type];
          if (!ext) {   // svg, webp...: draw as png, sharp enough to print
            const k = Math.min(3, 3000 / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
            const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
            bytes = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); ext = 'png';
          }
          const n = this.list.length + 1; this.list.push({ name: `image${n}.${ext}`, bytes, rid: `rImg${n}` });
          return { rid: `rImg${n}`, n, w, h };
        } finally { URL.revokeObjectURL(u); }
      } catch { return null; }
    })();
    this.seen.set(url, job); return job;
  }
}
let picId = 0;
function picture(im, wPt, maxPt, maxHPt = 270) {   // points
  let w = wPt || im.w * 0.75; w = Math.min(w, maxPt); let hh = (w * im.h) / im.w; if (hh > maxHPt) { w *= maxHPt / hh; hh = maxHPt; }
  const cx = Math.round(w * 12700); const cy = Math.round(hh * 12700); picId += 1;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${picId}" name="Picture ${picId}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${picId}" name="Picture ${picId}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${im.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

// ---------- The package ---------------------------------------------------------
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
// sections: [{ body: xml, cols }]. hdr / ftr: paragraph xml. font, pt, line, page [w, h] mm, margins mm.
function pack({ sections, media, font, pt, lineH = 1.15, page, margins, hdr = '', ftr = '', firstHdr = true, border = false, colLine = false, title = '' }) {
  const [W, H] = page;
  const sect = (s) => `<w:sectPr>${hdr ? '<w:headerReference w:type="default" r:id="rHdr"/>' : ''}${!firstHdr ? '<w:headerReference w:type="first" r:id="rHdr1"/>' : ''}${ftr ? '<w:footerReference w:type="default" r:id="rFtr"/>' : ''}${ftr && !firstHdr ? '<w:footerReference w:type="first" r:id="rFtr"/>' : ''}<w:type w:val="${s.newPage ? 'nextPage' : 'continuous'}"/><w:pgSz w:w="${mm(W)}" w:h="${mm(H)}"${W > H ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${mm(margins[0] + (hdr ? 7 : 0))}" w:right="${mm(margins[1])}" w:bottom="${mm(margins[2] + (ftr ? 7 : 0))}" w:left="${mm(margins[3])}" w:header="${mm(margins[0])}" w:footer="${mm(margins[2])}" w:gutter="0"/>${
    border ? `<w:pgBorders w:offsetFrom="page">${['top', 'left', 'bottom', 'right'].map((b) => line(b, 8, '000000', 20)).join('')}</w:pgBorders>` : ''}<w:cols w:num="${s.cols || 1}" w:space="${mm(9)}"${s.cols === 2 && colLine ? ' w:sep="1"' : ''}/>${!firstHdr && !s.noTitle ? '<w:titlePg/>' : ''}</w:sectPr>`;
  sections.forEach((s) => { if (s.body.endsWith('</w:tbl>')) s.body += para('', { exact: 20 }); });   // Word wants a paragraph last
  const body = sections.map((s, i) => (i === sections.length - 1 ? s.body + sect(s) : `${s.body}<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${sect(s)}</w:pPr></w:p>`)).join('');
  const heads = [1, 2, 3, 4].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${[0, 320, 260, 200, 160][n]}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${Math.round(pt * 2 * [0, 1.7, 1.35, 1.15, 1.05][n])}"/></w:rPr></w:style>`).join('');
  const files = [
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(title)}</dc:title></cp:coreProperties>`],
    ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rSty" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rNum" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rSet" Type="${REL}/settings" Target="settings.xml"/><Relationship Id="rHdr" Type="${REL}/header" Target="header1.xml"/><Relationship Id="rHdr1" Type="${REL}/header" Target="header2.xml"/><Relationship Id="rFtr" Type="${REL}/footer" Target="footer1.xml"/>${media.list.map((i) => `<Relationship Id="${i.rid}" Type="${REL}/image" Target="media/${i.name}"/>`).join('')}</Relationships>`],
    ['word/document.xml', `${XML}<w:document ${NS}><w:body>${body}</w:body></w:document>`],
    ['word/header1.xml', `${XML}<w:hdr ${NS}>${hdr || para('')}</w:hdr>`],
    ['word/header2.xml', `${XML}<w:hdr ${NS}>${typeof firstHdr === 'string' ? firstHdr : para('')}</w:hdr>`],
    ['word/footer1.xml', `${XML}<w:ftr ${NS}>${ftr || para('')}</w:ftr>`],
    ['word/settings.xml', `${XML}<w:settings ${NS}><w:defaultTabStop w:val="360"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
    ['word/numbering.xml', `${XML}<w:numbering ${NS}>${[['bullet', '•'], ['decimal', '%1.']].map(([f, t], n) => `<w:abstractNum w:abstractNumId="${n}"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t.replace('1', l + 1)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (l + 1)}" w:hanging="300"/></w:pPr></w:lvl>`).join('')}</w:abstractNum>`).join('')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: Math.max(1, media.lists || 0) }, (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`],
    ['word/styles.xml', `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${Math.round(pt * 2)}"/><w:szCs w:val="${Math.round(pt * 2)}"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${Math.round(240 * lineH)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heads}</w:styles>`],
    ...media.list.map((i) => [`word/media/${i.name}`, i.bytes]),
  ];
  return zip(files);
}

// ---------- Question paper -> Word ------------------------------------------------
export async function paperDocx(paper, { key = false } = {}) {
  const p = versioned(paper); const { fmt, info } = p; const page = pageMm(fmt); const media = new Media();
  const full = mm(page[0] - fmt.ml - fmt.mr); const col = fmt.cols === 2 ? Math.round((full - mm(9)) / 2) : full;
  const em = fmt.pt * 20; const IN = [2.2 * em, 4.2 * em, 6.2 * em]; const lead = { ruled: 'underscore', dotted: 'dot' }[fmt.lines]; const gap = mm(fmt.gap);
  const urls = p.items.flatMap((i) => (i.k === 'q' ? i.q.images : [])).map((i) => imageUrl(i.path));
  await Promise.all([...urls, ...(fmt.logo ? [fmt.logo] : [])].map((u) => media.load(u)));
  const pic = async (img, max, maxH) => { const im = await media.load(imageUrl(img.path)); return im ? picture(im, img.width ? img.width * 0.75 : 0, max / 20, maxH) : run('[picture missing]', { i: true }); };
  const dataTable = (rows, width, ind) => { const n = Math.max(...rows.map((r) => r.length)); const len = Array.from({ length: n }, (_, c) => Math.max(4, ...rows.map((r) => Math.min(40, String(r[c] || '').replace(/\\[a-zA-Z]+|[{}\\]/g, '').length)))); const sum = len.reduce((a, b) => a + b, 0); const w = Math.min(width, sum * em * 0.62 + n * 200);
    return table(rows.map((r) => Array.from({ length: n }, (_, c) => para(inline(r[c] || ''), { align: 'center', before: 20, after: 20 }))), len.map((l) => (w * l) / sum), { ind, align: ind ? undefined : 'center' }) + para('', { exact: 80 }); };

  async function block(b, num, last) {
    const lv = b.lv || 0; const left = IN[lv]; const n = num ? run(num, { b: fmt.num === '1b' }) : '';
    if (b.t === 'fig') return (num ? para(n, { keep: true }) : '') + para(await pic(b.img, col - left), { left, align: 'center', before: 60, after: 60, keep: !last });
    if (b.t === 'tbl') return (num ? para(n, { keep: true }) : '') + dataTable(b.rows, col - left, left);
    if (b.t === 'space') return para('', { exact: mm(b.mm) });
    if (b.t === 'lines') {
      const h = mm(fmt.lineMm);
      if (fmt.lines === 'box') return table([[para('', { exact: h * b.n })]], [col - left], { ind: left }) + para('', { exact: 80 });
      return Array.from({ length: b.n }, () => para(lead ? run('\t') : '', { left, exact: h, tabs: lead ? [[col, 'right', lead]] : [] })).join('');
    }
    // Number, (a), (i) each at its own tab.
    const labs = b.labels || []; const first = num ? 0 : labs.length ? IN[labs[0][0] - 1] : left; const stops = [];
    let lead0 = n; let at = num ? 0 : first;
    labs.forEach(([l, t], i) => { const pos = IN[l - 1]; if (at !== pos || (num && i === 0)) { lead0 += run('\t'); stops.push([pos]); } lead0 += run(t); at = pos + 1; });
    if (num || labs.length) { lead0 += run('\t'); stops.push([left]); }
    return para(lead0 + inline(b.s) + (b.marks ? run(`\t${markText(fmt, b.marks)}`) : ''), { left, hang: left - first, before: 30, after: 30, keep: !last && !b.marks, tabs: [...stops, [col, 'right']] });
  }
  async function question(q, n) {
    const num = numText(fmt, n); const mcq = q.type === 'mcq'; let out = '';
    const bs = mcq ? parts(q.stem, q.images, { leftovers: true }).map((b) => ({ ...b, lv: 0 })) : writtenParts(q, fmt);
    if (!bs.length) bs.push({ t: 'p', s: '', lv: 0, labels: [] });
    for (const [i, b] of bs.entries()) out += await block(b, i ? '' : num, i === bs.length - 1 && (!mcq || letterOnly(q)));
    if (mcq && !letterOnly(q)) {
      const cols = optColumns(q, fmt); const w = col - IN[0]; const cells = [];
      for (const o of q.options) {
        let c = ''; let first = true;
        for (const b of parts(o.text, q.images)) {
          const l = first ? run(`${optText(fmt, o.label)}\t`, { b: true }) : ''; first = false;
          if (b.t === 'fig') c += para(l + await pic(b.img, w / cols - 700, 140), { left: 400, hang: 400, tabs: [[400]] });
          else if (b.t === 'p') c += para(l + inline([...b.labels.map((z) => z[1]), b.s, b.marks ? `[${b.marks}]` : ''].filter(Boolean).join(' ')), { left: 400, hang: 400, tabs: [[400]], before: 20, after: 20 });
        }
        cells.push(c || para(run(optText(fmt, o.label), { b: true })));
      }
      if (cols === 1) out += cells.map((c) => c.replace(/<w:ind w:left="400"/g, `<w:ind w:left="${Math.round(IN[0]) + 400}"`).replace(/w:pos="400"/g, `w:pos="${Math.round(IN[0]) + 400}"`)).join('');
      else { const rows = []; for (let i = 0; i < cells.length; i += cols) rows.push(Array.from({ length: cols }, (_, k) => cells[i + k] || para(''))); out += table(rows, Array(cols).fill(w / cols), { borders: 'none', ind: IN[0] }); }
      if (fmt.mcqMarks && fmt.marks !== 'none') out += para(run(markText(fmt, q.marks)), { align: 'right' });
    } else if (!mcq && fmt.marks !== 'none') {
      const inText = partMarks(q);
      if (!inText || (fmt.total && parts(q.stem).filter((b) => b.marks).length > 1)) out += para(run(inText ? `[Total: ${q.marks}]` : markText(fmt, q.marks)), { align: 'right' });
    }
    if (fmt.source && q.paper) out += para(run(`${q.paper}${q.question_number ? ` Q${q.question_number}` : ''}`, { sz: 7.5, color: '555555' }), { align: 'right' });
    return out + para('', { exact: Math.max(20, gap) });
  }

  // Heading
  const logo = fmt.logo ? await media.load(fmt.logo) : null; const logoRun = logo ? picture(logo, (fmt.logoMm * 72 / 25.4) * (logo.w / logo.h), 170, fmt.logoMm * 72 / 25.4) : '';
  const rule = line('bottom', 8);
  const titleTxt = (info.title || 'Question paper') + (p.version !== 'A' ? ` (Version ${p.version})` : '');
  const school = (al) => (fmt.school ? para(run(fmt.school, { b: true, sz: fmt.pt * 1.55 }), { align: al }) : '') + (fmt.tagline ? para(run(fmt.tagline, { sz: fmt.pt * 0.92 }), { align: al }) : '');
  const title = (al) => para(run(titleTxt, { b: true, sz: fmt.pt * 1.25 }), { align: al, before: 40, after: 60 });
  const factCells = (w) => { const f = fmt.showMeta ? headFacts(p) : []; if (!f.length) return ''; const per = Math.min(3, f.length); const rows = [];
    for (let i = 0; i < f.length; i += per) rows.push(Array.from({ length: per }, (_, k) => (f[i + k] ? para(run(`${f[i + k][0]}: `, { b: true }) + run(f[i + k][1]), { before: 30, after: 30 }) : para('')))); return table(rows, Array(per).fill(w / per), { borders: 'none' }); };
  const fieldRows = (w) => { const out = []; let rowF = []; const flush = () => { if (!rowF.length) return; const n = rowF.length; out.push(para(rowF.map((f, i) => run(`${i ? '  ' : ''}${FIELDS[f]}: \t${f === 'obtained' && fmt.total ? ` / ${info.marks || total(p)}` : ''}`)).join(''), { before: 100, after: 40, tabs: rowF.map((f, i) => [(w * (i + 1)) / n - (f === 'obtained' && fmt.total ? 600 : i < n - 1 ? 0 : 1), i === n - 1 && f !== 'obtained' ? 'right' : 'left', 'underscore']) })); rowF = []; };
    fmt.fields.forEach((f) => { rowF.push(f); if (rowF.length === 3) flush(); }); flush(); return out.join(''); };
  let head = '';
  if (fmt.head === 'box') {
    const lw = logo ? Math.min(full * 0.25, mm(fmt.logoMm * (logo.w / logo.h)) + 250) : 0;
    const top = logo ? table([[para(logoRun), school('center') + title('center')]], [lw, full - lw - 200], { borders: 'none' }) + para('', { exact: 20 }) : school('center') + title('center');
    const cells = [[top], ...(factCells(full - 200) ? [[factCells(full - 200) + para('', { exact: 20 })]] : []), ...(fmt.fields.length ? [[fieldRows(full - 300)]] : [])];
    head = table(cells, [full]);
  } else if (fmt.head === 'left') {
    const lw = logo ? Math.min(full * 0.25, mm(fmt.logoMm * (logo.w / logo.h)) + 200) : 0; const cells = [school('left') || para(''), title('right')]; const ws = [(full - lw) * 0.58, (full - lw) * 0.42];
    if (logo) { cells.unshift(para(logoRun)); ws.unshift(lw); }
    head = table([cells], ws, { borders: 'none' }) + para('', { exact: 60, bdr: rule }) + factCells(full) + (fmt.showMeta ? para('', { exact: 60, bdr: rule }) : '') + fieldRows(full);
  } else {
    const al = fmt.head === 'plain' ? 'left' : 'center';
    head = (logo ? para(logoRun, { align: al }) : '') + school(al) + title(al) + (fmt.showMeta && headFacts(p).length ? para('', { exact: 40, bdr: rule }) + factCells(full) + para('', { exact: 40, bdr: rule }) : para('', { exact: 40, bdr: rule })) + fieldRows(full);
  }
  head += para('', { exact: 160 });
  const instr = info.instr.trim() ? (() => { const b = boxAll(); const ls = info.instr.split('\n').filter((s) => s.trim()); return para(run('Instructions', { b: true }), { left: 120, bdr: b, keep: true }) + ls.map((s) => para(run('•\t') + inline(s), { left: 420, hang: 300, tabs: [[420]], bdr: b })).join('') + para('', { exact: 200 }); })() : '';

  // Body
  let body = ''; let n = 0; let brk = false;
  const pageBreak = para('<w:r><w:br w:type="page"/></w:r>', { exact: 20 });
  const put = (s) => { body += (brk ? pageBreak : '') + s; brk = false; };
  if (!key) {
    for (const it of p.items) {
      if (it.k === 'break') brk = true;
      else if (it.k === 'section') put(para(inline(it.title, { b: true, sz: fmt.pt * 1.08 }), { align: 'center', before: 120, after: it.note ? 0 : 120, keep: true }) + (it.note ? para(inline(it.note, { i: true }), { align: 'center', after: 120, keep: true }) : ''));
      else if (it.k === 'text') put(it.text.split('\n').map((s) => para(inline(s))).join(''));
      else { n += 1; put(await question(it.q, n)); }
    }
    if (fmt.bubble) {
      const mc = []; let k = 0; p.items.forEach((it) => { if (it.k === 'q') { k += 1; if (it.q.type === 'mcq') mc.push([k, it.q]); } });
      if (mc.length) {
        const per = fmt.cols === 2 ? 2 : 4; const rows = Math.ceil(mc.length / per); const cs = { A: 'Ⓐ', B: 'Ⓑ', C: 'Ⓒ', D: 'Ⓓ', E: 'Ⓔ', F: 'Ⓕ', G: 'Ⓖ', H: 'Ⓗ' };
        brk = true;
        put(para(run('Answer sheet', { b: true, sz: fmt.pt * 1.2 }), { align: 'center' }) + para(run('Fill in one circle for each question.', { i: true }), { align: 'center' }) + fieldRows(col) + para('', { exact: 160 })
          + table(Array.from({ length: rows }, (_, r) => Array.from({ length: per }, (__, c) => { const m = mc[c * rows + r]; return m ? para(run(`${m[0]}\t`, { b: true }) + run(m[1].options.map((o) => cs[o.label] || o.label).join(' '), { sz: fmt.pt * 1.35 }), { tabs: [[450]], before: 30, after: 30 }) : para(''); })), Array(per).fill(col / per), { borders: 'none' }) + para(''));
      }
    }
  } else {
    head = para(run(`${titleTxt}: answers`, { b: true, sz: fmt.pt * 1.25 })) + para(run([fmt.school, info.subject, info.cls].filter(Boolean).join(' · ')), { after: 120, bdr: rule });
    const all = []; p.items.forEach((it) => { if (it.k === 'q') { n += 1; all.push([n, it.q]); } });
    const mcq = all.filter(([, q]) => q.type === 'mcq'); const per = fmt.cols === 2 ? 5 : 10;
    if (mcq.length) { const rows = []; for (let i = 0; i < mcq.length; i += per) rows.push(Array.from({ length: per }, (_, k) => (mcq[i + k] ? para(run(`${mcq[i + k][0]} `, { b: true }) + run(mcq[i + k][1].answer ? optText(fmt, mcq[i + k][1].answer) : '?'), { align: 'center' }) : para('')))); body += table(rows, Array(per).fill(col / per)) + para(''); }
    for (const [k, q] of all) {
      const rows = q.type !== 'mcq' && fmt.keyScheme ? schemeOf(q) : []; const why = fmt.keyWhy && q.explanation ? String(q.explanation).split('\n').filter((s) => s.trim()) : [];
      if (q.type === 'mcq' ? !why.length : !fmt.keyScheme && !why.length) continue;
      body += para(run(`${k}. `, { b: true }) + run(q.type === 'mcq' ? `Answer ${optText(fmt, q.answer || '?')}` : markText({ marks: 'word' }, q.marks)), { before: 140, after: 40, keep: true });
      if (rows.length) body += table(rows.map((r) => [para(run(r.part)), para(inline(r.answer)), para(run(r.marks), { align: 'center' })]), [col * 0.13, col * 0.75, col * 0.12]);
      else if (q.type !== 'mcq' && !why.length) body += para(run('No answer is stored for this question.', { i: true }));
      body += why.map((s) => para(inline(s), { left: 300, before: 20 })).join('');
    }
  }

  // Running header and footer: {page} and {pages} are Word fields.
  const plainTok = (s) => s.replace(/\{(\w+)\}/g, (m, k) => ({ title: info.title, school: fmt.school, subject: info.subject, class: info.cls, date: info.date, teacher: info.teacher, version: p.version, turn: '[Turn over' }[k] ?? m));
  const runLine = (vals, ln, side) => {
    if (!vals.some((v) => v.trim())) return '';
    const one = (v) => plainTok(v).split(/(\{pages?\})/).map((s) => (s === '{page}' ? field('PAGE') : s === '{pages}' ? field('NUMPAGES') : s ? run(s) : '')).join('');
    return para(`${one(vals[0])}${run('\t')}${one(vals[1])}${run('\t')}${one(vals[2])}`, { tabs: [[full / 2, 'center'], [full, 'right']], bdr: ln ? line(side, 6, '000000', 4) : '' });
  };
  const wm = fmt.watermark ? `<w:p><w:r><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/></v:formulas><v:path textpathok="t"/><v:textpath on="t" fitshape="t"/></v:shapetype><v:shape id="wm1" o:spid="_x0000_s2049" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:420pt;height:90pt;rotation:315;z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" fillcolor="#d9d9d9" stroked="f"><v:fill opacity=".5"/><v:textpath style="font-family:&quot;Arial&quot;;font-size:1pt" string="${x(fmt.watermark)}"/></v:shape></w:pict></w:r></w:p>` : '';
  const hdr = wm + runLine(fmt.hdr, fmt.hdrLine, 'bottom'); const ftr = runLine(fmt.ftr, fmt.ftrLine, 'top');
  const sections = fmt.cols === 2 ? [{ body: head, cols: 1 }, { body: (key ? '' : instr) + body, cols: 2, noTitle: true }] : [{ body: head + (key ? '' : instr) + body, cols: 1 }];
  return pack({ sections, media, font: FONTS[fmt.font].word, pt: fmt.pt, lineH: Math.max(1, fmt.line - 0.15), page, margins: [fmt.mt, fmt.mr, fmt.mb, fmt.ml], hdr, ftr, firstHdr: fmt.hdrFirst || !fmt.hdr.some((v) => v.trim()) ? true : wm || para(''), border: fmt.border, colLine: fmt.colLine, title: info.title });
}

// ---------- A course page (already drawn on screen) -> Word --------------------------
// root: the page's .pp-content element. Notes keep headings, text, lists, tables,
// pictures, diagrams and equations; simulators and videos become a short note.
export async function notesDocx({ title, crumbs, root }) {
  const media = new Media(); media.lists = 0; const W = mm(210 - 36); const pt = 11;
  const INLINE = /^(A|ABBR|B|BR|CODE|EM|I|KBD|MARK|S|SMALL|SPAN|STRONG|SUB|SUP|U|LABEL|BUTTON|FONT|TIME|Q|CITE|VAR)$/;
  const skip = (n) => n.matches?.('script,style,.pp-lab-fs,.pp-quiz-again,.katex-html,.flag-btn,.pp-task-below,.wt,input,select,textarea,canvas');
  async function svgPic(svg, max) {
    const c = svg.cloneNode(true); const r = svg.getBoundingClientRect(); const vb = svg.viewBox?.baseVal; const w = r.width || vb?.width || 400; const hh = r.height || vb?.height || 300;
    c.setAttribute('width', w); c.setAttribute('height', hh); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const src = svg.querySelectorAll('*'); c.querySelectorAll('*').forEach((el, i) => { const cs = src[i] && getComputedStyle(src[i]); if (cs) ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-family', 'font-weight', 'text-anchor', 'opacity', 'marker-end', 'marker-start', 'dominant-baseline'].forEach((k) => { const v = cs.getPropertyValue(k); if (v) el.style.setProperty(k, v); }); });
    const im = await media.load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(c))}`);
    return im ? picture(im, w * 0.75, max, 380) : '';
  }
  async function inl(n, o = {}) {
    if (n.nodeType === 3) return n.nodeValue.trim() || n.nodeValue.includes(' ') ? run(n.nodeValue.replace(/\s+/g, ' '), o) : '';
    if (n.nodeType !== 1 || skip(n)) return '';
    if (n.classList.contains('katex') || n.classList.contains('katex-display')) { const t = n.querySelector('annotation')?.textContent; return t ? mathXml(t) : run(n.textContent, o); }
    if (n.tagName === 'BR') return '<w:r><w:br/></w:r>';
    if (n.tagName === 'IMG') { const im = n.src && await media.load(n.src); return im ? picture(im, (n.width || im.w) * 0.75, W / 20 - 10, 380) : ''; }
    if (n.tagName.toLowerCase() === 'svg') return svgPic(n, W / 20 - 10);
    const z = { ...o }; if (/^(B|STRONG)$/.test(n.tagName)) z.b = true; if (/^(I|EM|CITE)$/.test(n.tagName)) z.i = true; if (n.tagName === 'U') z.u = true; if (n.tagName === 'SUB') z.sub = true; if (n.tagName === 'SUP') z.sup = true;
    let s = ''; for (const c of n.childNodes) s += await inl(c, z); return s;
  }
  const isInline = (n) => n.nodeType === 3 || (n.nodeType === 1 && (INLINE.test(n.tagName) || n.tagName === 'IMG' || n.classList.contains('katex')) && !n.querySelector('p,div,ul,ol,table,h1,h2,h3,h4'));
  async function blocks(n, o = {}) {
    let out = ''; let buf = ''; const flush = () => { if (buf.replace(/<w:t xml:space="preserve">\s*<\/w:t>/g, '').replace(/<\/?w:r>/g, '')) out += para(buf, { after: 100, keepLines: false, ...o }); buf = ''; };
    for (const c of n.childNodes) {
      if (c.nodeType === 8) continue;
      if (isInline(c)) { if (c.nodeType === 1 && skip(c)) continue; buf += await inl(c); continue; }
      if (c.nodeType !== 1 || skip(c)) continue;
      flush(); const t = c.tagName;
      if (/^H[1-6]$/.test(t)) out += para(await inl(c), { style: `Heading${Math.min(4, Number(t[1]))}`, keep: true });
      else if (t === 'UL' || t === 'OL') { const num = t === 'OL' ? (media.lists += 1) + 1 : 1; const lvl = o.lvl === undefined ? 0 : Math.min(2, o.lvl + 1);
        for (const li of c.children) { const sub = [...li.children].filter((z) => /^(UL|OL)$/.test(z.tagName)); const cl = li.cloneNode(true); [...cl.children].filter((z) => /^(UL|OL)$/.test(z.tagName)).forEach((z) => z.remove());
          out += para(await inl(cl), { num, lvl, after: 50 }); for (const s of sub) { const d = document.createElement('div'); d.append(s.cloneNode(true)); out += await blocks(d, { lvl }); } } }
      else if (t === 'TABLE') { const rows = [...c.rows].map((r) => [...r.cells]); const k = Math.max(1, ...rows.map((r) => r.length)); const cells = [];
        for (const r of rows) { const l = []; for (let i = 0; i < k; i++) l.push(r[i] ? para(await inl(r[i], r[i].tagName === 'TH' ? { b: true } : {}), { before: 30, after: 30 }) : para('')); cells.push(l); }
        out += table(cells, Array(k).fill((W - 100) / k)) + para('', { exact: 160 }); }
      else if (t === 'HR') out += para('', { bdr: line('bottom', 4, 'AAAAAA'), after: 120 });
      else if (t === 'IFRAME' || c.matches('.pp-embed,video')) { const f = c.matches('iframe') ? c : c.querySelector('iframe'); out += para(run(`▶ Video: ${f?.src?.replace('youtube-nocookie.com/embed/', 'youtube.com/watch?v=').replace(/\?rel=0$/, '') || 'see the portal'}`, { i: true, color: '1D4ED8' }), { after: 120 }); }
      else if (c.matches('.pp-lab')) out += para(run(`🧪 Simulator: ${location.origin}${location.pathname}#/sims/${c.dataset.sim || ''}`, { i: true, color: '1D4ED8' }), { after: 120 });
      else if (t === 'FIGCAPTION') out += para(await inl(c, { i: true, sz: 9.5 }), { align: 'center', after: 120 });
      else if (t.toLowerCase() === 'svg' || c.matches('.katex-display')) out += para(await inl(c), { align: 'center', before: 60, after: 60 });
      else if (c.matches('.pp-callout,.pp-formula,.pp-def,.pp-tip,.pp-example,.pp-summary,.pp-objectives,.pp-exam,.pp-warn,.pp-key,.pp-real')) out += table([[(await blocks(c)) + para('', { exact: 20 })]], [W - 100], { borders: 'all' }) + para('', { exact: 160 });
      else out += await blocks(c, o);
    }
    flush(); return out;
  }
  const body = para(run(crumbs || '', { sz: 9, color: '555555' })) + para(run(title), { style: 'Heading1' }) + await blocks(root);
  const ftr = para(`${run(title, { sz: 9 })}${run('\t')}${field('PAGE')}`, { tabs: [[W, 'right']], bdr: line('top', 4, 'AAAAAA', 4) });
  return pack({ sections: [{ body }], media, font: 'Calibri', pt, lineH: 1.15, page: [210, 297], margins: [18, 18, 15, 18], ftr, title });
}
