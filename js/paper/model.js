// Question papers: the data of a paper, school formats, and what is kept in
// this browser (nothing about a paper is stored in the portal's database).
//
// paper = { id, name, updated, version, info, fmt, items: [item] }
// item  = { k: 'q', q }                question (from the bank, or the teacher's own)
//       | { k: 'section', title, note } | { k: 'text', text } | { k: 'break' }
//
// Question text is plain text that can hold:
//   \( maths \)  \[ maths \]  **bold**  __underline__
//   [3]            at the end of a line: marks for that part
//   {{figure}}     the next picture      {{tbl:...}}  a table
//   {{lines:4}}    four answer lines     {{space:40}} 40 mm of empty space
import { tokens, shuffledView } from '../render.js';

export const FONTS = {
  times: { label: 'Times New Roman', css: '"Times New Roman", "Liberation Serif", Tinos, serif', word: 'Times New Roman' },
  arial: { label: 'Arial', css: 'Arial, "Liberation Sans", Helvetica, sans-serif', word: 'Arial' },
  calibri: { label: 'Calibri', css: 'Calibri, Carlito, "Segoe UI", sans-serif', word: 'Calibri' },
  cambria: { label: 'Cambria', css: 'Cambria, Caladea, Georgia, serif', word: 'Cambria' },
  georgia: { label: 'Georgia', css: 'Georgia, Gelasio, serif', word: 'Georgia' },
  verdana: { label: 'Verdana', css: 'Verdana, "DejaVu Sans", sans-serif', word: 'Verdana' },
};
export const SIZES = { A4: [210, 297], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A5: [148, 210] };

const baseFmt = {
  size: 'A4', landscape: false, mt: 15, mb: 15, ml: 16, mr: 16, cols: 1, colLine: true,
  font: 'times', pt: 11, line: 1.3, gap: 5, border: false, watermark: '',
  head: 'centre',               // centre | left | box | plain
  school: '', tagline: '', logo: '', logoMm: 20,
  fields: ['name', 'class', 'date'], showMeta: true,
  hdr: ['', '', ''], ftr: ['', 'Page {page} of {pages}', ''], hdrLine: false, ftrLine: true, hdrFirst: true,
  num: '1', opt: 'A', optCols: 'auto', marks: '[]', mcqMarks: false, total: true,
  lines: 'ruled', lineMm: 8, linesPer: 1, keep: true, source: false,
  key: false, keyScheme: true, keyWhy: false, bubble: false,
};

// Ready-made school formats. A format holds everything but the questions.
export const PRESETS = [
  { name: 'School exam', note: 'Logo and school name in the centre, instructions, page numbers',
    fmt: {}, info: { title: 'Mid-term examination', time: '1 hour', instr: 'Answer all questions.\nWrite your answers in the spaces provided.\nThe number of marks is given in brackets [ ] at the end of each question or part question.' } },
  { name: 'Exam board style', note: 'Plain sans-serif paper, bold numbers, running header and footer',
    fmt: { head: 'left', font: 'arial', pt: 11, num: '1b', lines: 'dotted', hdr: ['', '{page}', ''], hdrFirst: false, ftr: ['{school}', '{subject}', '{turn}'], fields: ['name', 'centre', 'candidate'], gap: 7 },
    info: { title: 'Paper 2', time: '45 minutes', instr: 'Answer all questions.\nUse a black or dark blue pen. You may use an HB pencil for any diagrams or graphs.\nShow all your working and use appropriate units.\nTake the weight of 1.0 kg to be 9.8 N (acceleration of free fall = 9.8 m/s²).' } },
  { name: 'Boxed school test', note: 'Everything in one box, with roll number and marks obtained',
    fmt: { head: 'box', font: 'calibri', fields: ['name', 'roll', 'class', 'section', 'date', 'obtained'], border: true },
    info: { title: 'Unit test', time: '40 minutes', instr: 'All questions are compulsory.' } },
  { name: 'Class worksheet', note: 'Simple title, room to write, no instructions',
    fmt: { head: 'plain', font: 'calibri', pt: 11.5, fields: ['name', 'date'], showMeta: false, ftr: ['{title}', '', '{page}'], linesPer: 1 },
    info: { title: 'Worksheet', time: '', instr: '' } },
  { name: 'Two-column quiz', note: 'Saves paper: small text in two columns, best for multiple choice',
    fmt: { head: 'plain', font: 'arial', pt: 9, cols: 2, gap: 4, mt: 12, mb: 12, ml: 12, mr: 12, fields: ['name', 'class', 'obtained'], optCols: 'auto', lineMm: 7 },
    info: { title: 'Quick quiz', time: '20 minutes', instr: '' } },
];

export const FIELDS = { name: 'Name', class: 'Class', section: 'Section', roll: 'Roll no.', date: 'Date', centre: 'Centre number', candidate: 'Candidate number', obtained: 'Marks obtained', sign: 'Teacher’s signature' };

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export function newPaper(preset = PRESETS[0], school = {}) {
  return { id: uid(), name: '', updated: Date.now(), version: 'A',
    info: { title: '', subject: 'Physics', cls: '', time: '', date: '', teacher: '', marks: '', instr: '', ...preset.info, ...(school.info || {}) },
    fmt: { ...structuredClone(baseFmt), ...structuredClone(preset.fmt || {}), ...(school.fmt || {}) }, items: [] };
}
// Files made by hand or by an older version: fill the gaps, drop what is not known.
const str = (v, n) => String(v ?? '').slice(0, n);
export function fixPaper(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.items)) throw new Error('This is not a question paper file.');
  const f = { ...structuredClone(baseFmt), ...(p.fmt || {}) };
  for (const [k, v] of Object.entries(baseFmt)) {
    if (Array.isArray(v) ? !Array.isArray(f[k]) : typeof f[k] !== typeof v && k !== 'optCols') f[k] = structuredClone(v);
    if (typeof v === 'number' && !Number.isFinite(f[k])) f[k] = v;
  }
  if (!SIZES[f.size]) f.size = 'A4'; if (!FONTS[f.font]) f.font = 'times';
  if (f.logo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(f.logo)) f.logo = '';
  f.fields = f.fields.filter((x) => FIELDS[x]);
  f.cols = f.cols === 2 ? 2 : 1;
  f.pt = Math.min(20, Math.max(7, f.pt)); f.line = Math.min(2.5, Math.max(1, f.line)); f.lineMm = Math.min(20, Math.max(5, f.lineMm));
  for (const k of ['mt', 'mb', 'ml', 'mr']) f[k] = Math.min(50, Math.max(5, f[k]));
  const info = {}; for (const k of ['title', 'subject', 'cls', 'time', 'date', 'teacher', 'marks', 'instr']) info[k] = str(p.info?.[k], 3000);
  const items = p.items.slice(0, 400).map((it) => {
    if (it?.k === 'section') return { k: 'section', title: str(it.title, 200), note: str(it.note, 1000) };
    if (it?.k === 'text') return { k: 'text', text: str(it.text, 8000) };
    if (it?.k === 'break') return { k: 'break' };
    if (it?.k !== 'q' || !it.q) return null;
    const q = it.q;
    return { k: 'q', q: { ...q, id: str(q.id, 60) || uid(), type: q.type === 'mcq' ? 'mcq' : 'structured', stem: str(q.stem, 30000), marks: Number(q.marks) || 1,
      options: (Array.isArray(q.options) ? q.options : []).slice(0, 8).map((o) => ({ label: str(o?.label, 3), text: str(o?.text, 3000) })),
      images: (Array.isArray(q.images) ? q.images : []).filter((i) => typeof i?.path === 'string'), mark_scheme: Array.isArray(q.mark_scheme) ? q.mark_scheme : [] } };
  }).filter(Boolean);
  return { id: str(p.id, 40) || uid(), name: str(p.name, 120), updated: Number(p.updated) || Date.now(), version: /^[A-D]$/.test(p.version) ? p.version : 'A', seed: str(p.seed, 20), info, fmt: f, items };
}
// A short mark of what is in a paper. `seed` holds it as first opened, so an
// untouched copy of a test is not kept when another paper is opened.
export function mark(p) {
  const f = fixPaper(p); const s = JSON.stringify([f.items, f.info, f.fmt]); let a = 0;
  for (let i = 0; i < s.length; i += 1) a = (a * 31 + s.charCodeAt(i)) | 0;
  return String(a);
}

// ---------- Kept in this browser ------------------------------------------
export function store(userId) {
  const key = (k) => `pp-paper-${k}:${userId || 'me'}`;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(key(k)) || 'null') ?? d; } catch { return d; } };
  const write = (k, v) => {
    try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { throw new Error('This browser has no room left. Delete an old paper, or use “Save as file”.'); }
  };
  return {
    papers: () => read('list', []),
    save(p) { write('list', [{ ...p, updated: Date.now() }, ...read('list', []).filter((x) => x.id !== p.id)]); },
    remove(id) { write('list', read('list', []).filter((x) => x.id !== id)); },
    draft: () => read('draft', null),
    saveDraft(p) { try { write('draft', p); } catch { /* the paper itself is still on screen */ } },
    formats: () => read('formats', []),
    saveFormat(name, p) {
      const f = { name, fmt: p.fmt, info: { subject: p.info.subject, teacher: p.info.teacher, time: p.info.time, instr: p.info.instr, title: p.info.title } };
      write('formats', [f, ...read('formats', []).filter((x) => x.name !== name)]);
    },
    removeFormat(name) { write('formats', read('formats', []).filter((x) => x.name !== name)); },
  };
}

// ---------- Questions ------------------------------------------------------
// The bank keeps a printable layout of written questions ({{ans:gap:480}} = one
// line, {{ans:mk:1}} = marks, {{ans:fill:W =\x1fN\x1f2}} = "W = ____ N [2]").
// Turned into the simple text above, so the teacher can edit all of it.
export function fromBank(q) {
  const c = { ...q, mark_scheme: q.mark_scheme || [], options: q.options || [], images: q.images || [] };
  delete c.answer_layout;
  const src = String(q.answer_layout || '');
  if (q.type === 'mcq' || !/\{\{ans:/.test(src)) return c;
  const out = [];
  for (const line of src.split('\n')) {
    const m = line.match(/^\{\{ans:(\w+):?([\s\S]*)\}\}$/);
    if (!m) { if (/\{\{ans:/.test(line)) return c; out.push(line); continue; }
    if (m[1] === 'gap') out.push(`{{lines:${Math.min(30, Math.max(1, Math.round(Number(m[2]) / 480) || 1))}}}`);
    else if (m[1] === 'mk') {
      let i = out.length - 1; while (i >= 0 && /^\{\{lines:/.test(out[i])) i--;
      if (i >= 0 && !/^\{\{/.test(out[i])) out[i] += ` [${m[2]}]`; else out.push(`[${m[2]}]`);
    } else if (m[1] === 'fill') {
      const [a = '', b = '', n = ''] = m[2].split('\x1f');
      out.push(`${a} ${'.'.repeat(40)} ${b}`.trim() + (n ? ` [${n}]` : ''));
    } else return c;   // something new: use the plain text
  }
  c.stem = out.join('\n');
  return c;
}

const LV_A = /^\s*(\([a-h]\))\s*/; const LV_I = /^\s*(\((?:x|ix|iv|v?i{0,3})\))\s*/;
// Text -> list of blocks: p (text), fig, tbl, lines, space.
// Blocks after "(a)" / "(i)" keep that indent, as on printed papers.
export function parts(text, images = [], { leftovers = false } = {}) {
  const out = []; const s = String(text ?? ''); const imgs = images || [];
  const figs = imgs.filter((i) => i.placeholder === '{{figure}}');
  let fi = 0; let level = 0; let last = 0;
  const para = (raw) => {
    for (const ln of raw.replace(/^\n+|\n+$/g, '').split(/\n(?![^\\]*\\\])/)) {
      if (!ln.trim()) continue;
      const p = { t: 'p', labels: [] };
      let r = ln.trim(); let m;
      if ((m = r.match(LV_A))) { p.labels.push([1, m[1]]); r = r.slice(m[0].length); level = 1; }
      if ((m = r.match(LV_I)) && m[1] !== '()') { p.labels.push([2, m[1]]); r = r.slice(m[0].length); level = 2; }
      if ((m = r.match(/\s*\[(\d{1,2})\]\s*$/))) { p.marks = Number(m[1]); r = r.slice(0, m.index); }
      p.s = r; p.lv = level; out.push(p);
    }
  };
  for (const t of tokens(s)) {
    const b = t.body; let m; let blk = null;
    if (b === 'figure') blk = { t: 'fig', img: figs[fi++] };
    else if (/^f\d+$/.test(b)) blk = { t: 'fig', img: imgs.find((i) => i.placeholder === `{{${b}}}`) };
    else if (b.startsWith('tbl:')) blk = { t: 'tbl', rows: b.slice(4).split('\x1e').map((r) => r.split('\x1f')) };
    else if ((m = b.match(/^lines:(\d{1,2})$/))) blk = { t: 'lines', n: Number(m[1]) };
    else if ((m = b.match(/^space:(\d{1,3})$/))) blk = { t: 'space', mm: Number(m[1]) };
    if (!blk) continue;
    para(s.slice(last, t.start)); last = t.end;
    if (blk.t !== 'fig' || blk.img) out.push({ ...blk, lv: level });
  }
  para(s.slice(last));
  if (leftovers && !/\{\{figure\}\}/.test(s)) for (const f of figs) out.push({ t: 'fig', img: f, lv: 0 });
  return out;
}

// Written question: blocks with answer lines. Lines given in the text are used;
// otherwise they follow the marks (from [n] at the ends of lines, or the total).
export function writtenParts(q, fmt) {
  const ps = parts(q.stem, q.images, { leftovers: true });
  if (fmt.lines === 'none') return ps.filter((p) => p.t !== 'lines' && p.t !== 'space');
  const scale = (n) => Math.max(1, Math.round(n * fmt.linesPer));
  if (ps.some((p) => p.t === 'lines' || p.t === 'space')) return ps.map((p) => (p.t === 'lines' ? { ...p, n: scale(p.n) } : p));
  const out = [];
  const any = ps.some((p) => p.marks);
  ps.forEach((p) => { out.push(p); if (p.marks) out.push({ t: 'lines', n: scale(p.marks === 1 ? 1 : p.marks + 1), lv: p.lv }); });
  if (!any) out.push({ t: 'lines', n: scale(Math.max(2, Math.round((q.marks || 2) * 1.5))), lv: 0 });
  return out;
}
export const partMarks = (q) => parts(q.stem).reduce((s, p) => s + (p.marks || 0), 0);

// Text with maths, **bold**, __underline__ -> runs [{ s, b, u, math, display }]
export function runs(text) {
  const out = []; const s = String(text ?? '');
  const plain = (t) => {
    const re = /\*\*([\s\S]+?)\*\*|__([^_]+?)__/g; let l = 0; let m;
    while ((m = re.exec(t))) { if (m.index > l) out.push({ s: t.slice(l, m.index) }); out.push(m[1] !== undefined ? { s: m[1], b: true } : { s: m[2], u: true }); l = re.lastIndex; }
    if (l < t.length) out.push({ s: t.slice(l) });
  };
  const re = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g; let last = 0; let m;
  while ((m = re.exec(s))) { plain(s.slice(last, m.index)); out.push({ s: m[1] ?? m[2], math: true, display: m[2] !== undefined }); last = re.lastIndex; }
  plain(s.slice(last));
  return out;
}

// ---------- Numbers, labels, versions ----------------------------------------
export const numText = (fmt, n) => ({ 1: `${n}.`, '1b': `${n}`, Q: `Q${n}`, 'Q.': `Q${n}.`, ')': `${n})` }[fmt.num] || `${n}.`);
export const optText = (fmt, l) => ({ A: l, 'A.': `${l}.`, '(a)': `(${l.toLowerCase()})`, 'a)': `${l.toLowerCase()})` }[fmt.opt] || l);
export const markText = (fmt, n) => (fmt.marks === 'none' ? '' : fmt.marks === '()' ? `(${n})` : fmt.marks === 'word' ? `${n} mark${n === 1 ? '' : 's'}` : `[${n}]`);
export const questions = (p) => p.items.filter((i) => i.k === 'q').map((i) => i.q);
export const total = (p) => questions(p).reduce((s, q) => s + (Number(q.marks) || 0), 0);

// Letters only ("A", "B"...): the choices are in the picture or table above.
export const letterOnly = (q) => (q.options || []).length > 0 && q.options.every((o) => String(o.text ?? '').trim() === o.label || !String(o.text ?? '').trim());

// Version B, C, D: the same paper with multiple choice questions in another
// order (inside each section) and the choices shuffled where that is safe.
export function versioned(p) {
  if (p.version === 'A') return p;
  const seed = `${p.id}:${p.version}`;
  let r = [...seed].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => { r = (Math.imul(r ^ (r >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return r / 4294967296; };
  const items = p.items.slice(); let slots = [];
  const mix = () => {
    const pool = slots.map((i) => items[i]);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    slots.forEach((i, k) => { items[i] = pool[k]; }); slots = [];
  };
  items.forEach((it, i) => { if (it.k === 'q' && it.q.type === 'mcq') slots.push(i); else if (it.k !== 'break') mix(); });
  mix();
  return { ...p, items: items.map((it) => {
    if (it.k !== 'q' || it.q.type !== 'mcq') return it;
    const v = shuffledView(it.q, seed);
    if (v.q === it.q) return it;
    // The explanation may name the old letters, so it is left out.
    return { ...it, q: { ...v.q, answer: it.q.answer ? v.shown(it.q.answer) : it.q.answer, explanation: '', options: v.q.options.map((o) => ({ label: o.shown || o.label, text: o.text })) } };
  }) };
}

// {page} {pages} {title}... in the running header and footer.
export function fillTokens(text, p, page, pages) {
  const v = { page, pages, title: p.info.title, school: p.fmt.school, subject: p.info.subject, class: p.info.cls, date: p.info.date, teacher: p.info.teacher, version: p.version,
    turn: page < pages ? '[Turn over' : '' };
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
}
export const headFacts = (p) => [['Subject', p.info.subject], ['Class', p.info.cls], ['Time', p.info.time], ['Date', p.info.date], ['Teacher', p.info.teacher],
  ['Maximum marks', p.fmt.total ? p.info.marks || String(total(p) || '') : '']].filter(([, v]) => v);

// Answer key rows for written questions: mark scheme as [{part, answer, marks}].
export const schemeOf = (q) => (q.mark_scheme || []).map((r) => ({ part: String(r.part || ''), answer: String(r.answer || ''), marks: String(r.marks ?? '') })).filter((r) => r.answer || r.part);
export const hasAnswers = (p) => questions(p).some((q) => q.answer || (q.mark_scheme || []).length || q.explanation);
