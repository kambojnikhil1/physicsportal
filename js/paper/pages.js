// Question paper -> real pages on screen (the same pages are printed).
// The paper is cut into small blocks; blocks are placed one by one and a new
// column or page starts when the current one is full. So page numbers, headers
// and footers are right in every browser, and the preview is what prints.
import { h } from '../ui.js';
import { imageUrl } from '../supa.js';
import { inlineHtml } from '../render.js';
import { FONTS, SIZES, FIELDS, parts, writtenParts, partMarks, runs, numText, optText, markText, letterOnly, versioned, fillTokens, headFacts, schemeOf, total } from './model.js';

const esc = (s) => inlineHtml(s);
const mathHtml = (r) => inlineHtml(r.display ? `\\[${r.s}\\]` : `\\(${r.s}\\)`);
export const richHtml = (s) => runs(s).map((r) => (r.math ? mathHtml(r) : r.b ? `<b>${esc(r.s)}</b>` : r.u ? `<u>${esc(r.s)}</u>` : esc(r.s))).join('');
const rich = (tag, cls, s) => h(tag, { class: cls, html: richHtml(s) });

function fig(img) {
  return h('div', { class: 'pm-fig' }, h('img', { src: imageUrl(img.path), alt: 'Figure', style: { width: img.width ? `${Math.round(img.width * 0.75)}pt` : null } }));
}
function tbl(rows) {
  return h('table', { class: 'pm-tbl' }, rows.map((r) => h('tr', r.map((c) => rich('td', '', c)))));
}
const cls = (...a) => a.filter(Boolean).join(' ');

// One parsed block of question text -> small DOM blocks.
function partNodes(p, fmt) {
  const lv = p.lv ? `lv${p.lv}` : '';
  if (p.t === 'fig') return [h('div', { class: cls('pm-b', lv) }, fig(p.img))];
  if (p.t === 'tbl') return [h('div', { class: cls('pm-b', lv) }, tbl(p.rows))];
  if (p.t === 'space') return [h('div', { class: 'pm-b', style: { height: `${p.mm}mm` } })];
  if (p.t === 'lines') {
    if (fmt.lines === 'box') return [h('div', { class: cls('pm-b', 'pm-box', lv), style: { height: `${p.n * fmt.lineMm}mm` } })];
    return Array.from({ length: p.n }, () => h('div', { class: cls('pm-b', 'pm-line', fmt.lines, lv), style: { height: `${fmt.lineMm}mm` } }));
  }
  return [h('div', { class: cls('pm-b', 'pm-p', lv) },
    p.labels.map(([l, t]) => h('span', { class: `pm-lab l${l}` }, t)),
    h('span', { html: richHtml(p.s) }), p.marks ? h('span', { class: 'pm-m' }, markText(fmt, p.marks)) : null)];
}

// Options: how many in a row, from the longest one.
export function optColumns(q, fmt) {
  if (fmt.optCols !== 'auto') return Number(fmt.optCols) || 1;
  const len = (s) => String(s || '').replace(/\\times/g, 'xxx').replace(/\\[a-zA-Z]+|[{}\\ ()^_]/g, '').length;
  if (q.options.some((o) => /\{\{f/.test(o.text))) return 2;
  const m = Math.max(0, ...q.options.map((o) => len(o.text)));
  const w = fmt.cols === 2 ? 0.5 : 1;
  return m <= 14 * w ? 4 : m <= 38 * w ? 2 : 1;
}

function questionNodes(q, n, p) {
  const { fmt } = p; const out = [];
  if (q.type === 'mcq') {
    parts(q.stem, q.images, { leftovers: true }).forEach((x) => out.push(...partNodes({ ...x, lv: 0, labels: x.labels || [] }, fmt)));
    if (!letterOnly(q)) {
      const cols = optColumns(q, fmt);
      const cell = (o) => h('div', { class: 'pm-opt' }, h('b', optText(fmt, o.label)), h('div', parts(o.text, q.images).map((x) => (x.t === 'p' ? h('span', { html: richHtml([...x.labels.map((l) => l[1]), x.s, x.marks ? `[${x.marks}]` : ''].filter(Boolean).join(' ')) }) : partNodes(x, fmt)))));
      const cells = q.options.map(cell);
      for (let i = 0; i < cells.length; i += cols) out.push(h('div', { class: 'pm-b pm-opts', style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } }, cells.slice(i, i + cols)));
    }
    if (fmt.mcqMarks) out[out.length - 1]?.append(h('span', { class: 'pm-m own' }, markText(fmt, q.marks)));
  } else {
    writtenParts(q, fmt).forEach((x) => out.push(...partNodes(x, fmt)));
    const inText = partMarks(q);
    if (fmt.marks !== 'none' && (!inText || (fmt.total && inText !== undefined && parts(q.stem).filter((x) => x.marks).length > 1))) {
      out.push(h('div', { class: 'pm-b pm-tot' }, inText ? `[Total: ${q.marks}]` : markText(fmt, q.marks)));
    }
  }
  if (!out.length) out.push(h('div', { class: 'pm-b pm-p' }, ''));
  out[0].prepend(h('span', { class: cls('pm-n', fmt.num === '1b' && 'bold') }, numText(fmt, n)));
  if (fmt.source && q.paper) out[out.length - 1].append(h('div', { class: 'pm-src' }, `${q.paper}${q.question_number ? ` Q${q.question_number}` : ''}`));
  out[out.length - 1].classList.add('end');
  out.forEach((x) => { x.classList.add('q'); });
  return out;
}

export function headNode(p) {
  const { fmt, info } = p;
  const logo = fmt.logo ? h('img', { class: 'pm-logo', src: fmt.logo, alt: '', style: { height: `${fmt.logoMm}mm` } }) : null;
  const school = fmt.school ? h('div', { class: 'pm-school' }, fmt.school) : null;
  const tag = fmt.tagline ? h('div', { class: 'pm-tag' }, fmt.tagline) : null;
  const title = h('div', { class: 'pm-title' }, info.title || 'Question paper', p.version !== 'A' ? ` (Version ${p.version})` : '');
  const facts = fmt.showMeta ? headFacts(p) : [];
  const field = (f) => h('span', { class: `pm-field f-${f}` }, `${FIELDS[f]}: `, h('i'), f === 'obtained' && fmt.total ? ` / ${info.marks || total(p)}` : null);
  const fields = fmt.fields.length ? h('div', { class: 'pm-fields' }, fmt.fields.map(field)) : null;
  const factRow = facts.length ? h('div', { class: 'pm-facts' }, facts.map(([k, v]) => h('span', h('b', `${k}: `), v))) : null;
  if (fmt.head === 'box') {
    return h('div', { class: 'pm-head box' }, h('div', { class: 'pm-hrow' }, logo, h('div', { class: 'pm-hmid' }, school, tag, title)), factRow, fields);
  }
  if (fmt.head === 'left') return h('div', { class: 'pm-head left' }, h('div', { class: 'pm-hrow' }, logo, h('div', { class: 'pm-hmid' }, school, tag), h('div', { class: 'pm-hright' }, title)), factRow, fields);
  if (fmt.head === 'plain') return h('div', { class: 'pm-head plain' }, logo || school ? h('div', { class: 'pm-hrow' }, logo, school) : null, title, factRow, fields);
  return h('div', { class: 'pm-head centre' }, logo, school, tag, title, factRow, fields);
}

// The whole paper as groups of blocks. part: 'paper' | 'key'
function groups(p, part) {
  const { fmt, info } = p; const out = []; let n = 0;
  const add = (nodes, o = {}) => out.push({ nodes: nodes.filter(Boolean), ...o });
  if (part === 'paper') {
    add([headNode(p)], { wide: true, id: 'head' });
    if (info.instr.trim()) add([h('div', { class: 'pm-b pm-instr' }, h('b', 'Instructions'), h('ul', info.instr.split('\n').filter((x) => x.trim()).map((x) => rich('li', '', x))))], { id: 'instr' });
    p.items.forEach((it, i) => {
      if (it.k === 'break') out.push({ brk: true, i });
      else if (it.k === 'section') add([h('div', { class: 'pm-b pm-sec' }, h('b', { html: richHtml(it.title) }), it.note ? rich('div', 'pm-note', it.note) : null)], { i, stick: true });
      else if (it.k === 'text') add(it.text.split('\n').map((s) => rich('div', 'pm-b pm-txt', s || ' ')), { i });
      else { n += 1; add(questionNodes(it.q, n, p), { i, q: it.q, n, keep: fmt.keep || it.q.type === 'mcq' }); }
    });
    if (fmt.bubble) {
      const mc = []; let k = 0;
      p.items.forEach((it) => { if (it.k === 'q') { k += 1; if (it.q.type === 'mcq') mc.push([k, it.q]); } });
      if (mc.length) {
        out.push({ brk: true });
        add([h('div', { class: 'pm-b pm-sec' }, h('b', 'Answer sheet'), h('div', { class: 'pm-note' }, 'Fill in one circle for each question.')),
          h('div', { class: 'pm-b pm-fields' }, fmt.fields.map((f) => h('span', { class: `pm-field f-${f}` }, `${FIELDS[f]}: `, h('i'))))]);
        const per = fmt.cols === 2 ? 2 : 4; const rows = Math.ceil(mc.length / per);
        for (let r = 0; r < rows; r++) {
          add([h('div', { class: 'pm-b pm-bub', style: { gridTemplateColumns: `repeat(${per}, 1fr)` } }, Array.from({ length: per }, (_, c) => mc[c * rows + r]).map((x) => (x
            ? h('div', h('b', String(x[0])), x[1].options.map((o) => h('span', optText(fmt, o.label).replace(/[().]/g, '')))) : h('div'))))]);
        }
      }
    }
    return out;
  }
  // Answer key
  add([h('div', { class: 'pm-head plain' }, h('div', { class: 'pm-title' }, `${info.title || 'Question paper'}: answers${p.version !== 'A' ? ` (Version ${p.version})` : ''}`),
    h('div', { class: 'pm-facts' }, h('span', [fmt.school, info.subject, info.cls].filter(Boolean).join(' · '))))], { wide: true });
  const all = []; p.items.forEach((it) => { if (it.k === 'q') { n += 1; all.push([n, it.q]); } });
  const mcq = all.filter(([, q]) => q.type === 'mcq');
  const per = fmt.cols === 2 ? 5 : 10;
  for (let i = 0; i < mcq.length; i += per) {
    add([h('div', { class: 'pm-b pm-keys', style: { gridTemplateColumns: `repeat(${per}, 1fr)` } }, mcq.slice(i, i + per).map(([k, q]) => h('div', h('b', String(k)), h('span', q.answer ? optText(fmt, q.answer) : '?'))))]);
  }
  all.forEach(([k, q]) => {
    const rows = q.type !== 'mcq' && fmt.keyScheme ? schemeOf(q) : [];
    const nodes = rows.map((r) => h('div', { class: 'pm-b pm-ms' }, h('span', { class: 'p' }, r.part), rich('div', '', r.answer), h('span', { class: 'm' }, r.marks)));
    if (q.type !== 'mcq' && fmt.keyScheme && !rows.length && !(fmt.keyWhy && q.explanation)) nodes.push(h('div', { class: 'pm-b pm-ms' }, h('span', { class: 'p' }), h('i', 'No answer is stored for this question.'), h('span', { class: 'm' })));
    if (fmt.keyWhy && q.explanation) nodes.push(...String(q.explanation).split('\n').filter((x) => x.trim()).map((x) => rich('div', 'pm-b pm-why', x)));
    if (nodes.length) add([h('div', { class: 'pm-b pm-kh' }, h('b', `${numText({ num: '1' }, k)} `), q.type === 'mcq' ? `Answer ${optText(fmt, q.answer || '?')}` : markText({ marks: 'word' }, q.marks)), ...nodes], { keep: true });
  });
  return out;
}

function waitImages(root) {
  return Promise.race([Promise.all([...root.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); })))),
    new Promise((r) => setTimeout(r, 12000))]);
}

export function pageMm(fmt) { const [w, l] = SIZES[fmt.size]; return fmt.landscape ? [l, w] : [w, l]; }

// Build the pages. decorate(node group) lets the editor add its buttons.
// Returns { el, count, long: [question numbers that do not fit on one page] }.
export async function buildPages(paper, { part = 'paper', onGroup } = {}) {
  const p = versioned(paper); const { fmt } = p; const [W, H] = pageMm(fmt);
  const root = h('div', { class: 'pm-doc', style: { fontFamily: FONTS[fmt.font].css, fontSize: `${fmt.pt}pt`, lineHeight: String(fmt.line) } });
  root.style.setProperty('--pm-gap', `${fmt.gap}mm`);
  const host = h('div', { class: 'pm-measure', 'aria-hidden': 'true' }, root); document.body.append(host);
  try {
    const gs = groups(p, part);
    // Load every picture first, so heights are right.
    const pre = h('div', { class: 'pm-col', style: { width: `${W - fmt.ml - fmt.mr}mm` } }, gs.flatMap((g) => g.nodes || [])); root.append(pre);
    await waitImages(pre); try { await document.fonts?.ready; } catch { /* ignore */ }
    pre.remove();
    const pages = []; let col = null; let colNo = 0; let page = null;
    const newPage = () => {
      page = h('section', { class: cls('pm-page', fmt.border && 'framed'), style: { width: `${W}mm`, height: `${H}mm`, padding: `${fmt.mt}mm ${fmt.mr}mm ${fmt.mb}mm ${fmt.ml}mm` } },
        fmt.watermark ? h('div', { class: 'pm-wm' }, fmt.watermark) : null, h('div', { class: 'pm-run top' }), h('div', { class: 'pm-wide' }),
        h('div', { class: cls('pm-cols', fmt.cols === 2 && 'two', fmt.colLine && 'rule') }, Array.from({ length: fmt.cols }, () => h('div', { class: 'pm-col' }))), h('div', { class: 'pm-run bot' }));
      const run = (sel, vals, line) => { const el = page.querySelector(sel); const has = vals.some((x) => x.trim()); el.hidden = !has; if (has) { el.classList.toggle('line', line); el.append(...vals.map(() => h('span', ' '))); } };
      run('.pm-run.top', fmt.hdr, fmt.hdrLine); run('.pm-run.bot', fmt.ftr, fmt.ftrLine);
      if (!pages.length && !fmt.hdrFirst) page.querySelector('.pm-run.top').hidden = true;
      pages.push(page); root.append(page); colNo = 0; col = page.querySelectorAll('.pm-col')[0];
    };
    const next = () => { colNo += 1; if (colNo < fmt.cols) col = page.querySelectorAll('.pm-col')[colNo]; else newPage(); };
    const over = () => col.scrollHeight > col.clientHeight + 1;
    newPage();
    const long = [];
    // The last blocks that must stay with what follows (section headings).
    let sticky = [];
    for (const g of gs) {
      if (g.brk) { if (col.childElementCount || colNo || page.querySelector('.pm-wide').childElementCount) newPage(); sticky = []; continue; }
      if (g.wide) { page.querySelector('.pm-wide').append(...g.nodes); g.nodes.forEach((x) => onGroup?.(g, x)); continue; }
      onGroup?.(g, g.nodes[0]);
      const fresh = () => col.childElementCount === sticky.length;
      const moveSticky = () => { const s = sticky; next(); col.append(...s); };
      col.append(...g.nodes);
      if (over()) {
        let placed = false;
        if (g.keep || g.stick || g.nodes.length < 3) {
          if (!fresh()) { g.nodes.forEach((x) => x.remove()); moveSticky(); col.append(...g.nodes); placed = !over(); }
          // A page that opens with the big heading has less room: try a full one.
          if (!placed && pages.length === 1 && page.querySelector('.pm-wide').childElementCount && colNo === 0 && !fresh()) { g.nodes.forEach((x) => x.remove()); moveSticky(); col.append(...g.nodes); placed = !over(); }
          if (!placed && g.q) long.push(g.n);
        }
        if (!placed) {
          g.nodes.forEach((x) => x.remove());
          g.nodes.forEach((x, i) => {
            col.append(x);
            if (!over()) return;
            const prev = g.nodes[i - 1];
            // Do not leave a lone first line, or text apart from its first answer line.
            const back = prev && prev.parentElement === col && (i === 1 || (x.classList.contains('pm-line') && prev.classList.contains('pm-p'))) && col.childElementCount > 2 ? [prev, x] : [x];
            if (col.childElementCount <= back.length) return;   // taller than a page: leave it
            back.forEach((b) => b.remove());
            if (i === 0 || back.length === 2 && i === 1) moveSticky(); else next();
            col.append(...back);
          });
        }
      }
      sticky = g.stick ? [...sticky, ...g.nodes].filter((x) => x.parentElement === col) : [];
    }
    while (pages.length > 1 && !page.querySelector('.pm-b, .pm-head')) { pages.pop().remove(); page = pages[pages.length - 1]; }
    pages.forEach((pg, i) => {
      const put = (sel, vals) => pg.querySelectorAll(`${sel} span`).forEach((s, k) => { s.textContent = fillTokens(vals[k], p, i + 1, pages.length); });
      put('.pm-run.top', fmt.hdr); put('.pm-run.bot', fmt.ftr);
    });
    return { el: root, count: pages.length, long };
  } finally { host.remove(); }
}

// Print pages as they are (no browser margins; the paper has its own).
export async function printPages(paper, docs, name) {
  document.getElementById('print-root')?.remove();
  const [W, H] = pageMm(paper.fmt);
  const css = h('style', `@media print{@page{size:${W}mm ${H}mm;margin:0}}`);
  const root = h('div', { id: 'print-root', class: 'pm-print' }, docs);
  document.head.append(css); document.body.append(root);
  const old = document.title; document.title = name; document.body.classList.add('printing');
  await waitImages(root);
  const done = () => { root.remove(); css.remove(); document.body.classList.remove('printing'); document.title = old; };
  window.addEventListener('afterprint', done, { once: true });
  window.addEventListener('hashchange', done, { once: true });
  setTimeout(() => window.print(), 60);
}
