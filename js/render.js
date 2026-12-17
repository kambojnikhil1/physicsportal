// Renders question text from the bank:
//   {{figure}}         -> next image whose placeholder is {{figure}}
//   {{f1}}, {{f2}}     -> image with that placeholder
//   {{tbl:a\x1fb\x1ec\x1fd}} -> table (\x1f between cells, \x1e between rows)
//   \( ... \), \[ ... \] -> KaTeX maths
import { h } from './ui.js';
import { imageUrl } from './supa.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mathToHtml(src, display) {
  if (window.katex) {
    try { return window.katex.renderToString(src, { displayMode: display, throwOnError: false, output: 'html' }); } catch (_) { /* fall back */ }
  }
  return `<code>${esc(src)}</code>`;
}

// Escaped text with maths and line breaks -> HTML string
export function inlineHtml(text) {
  const s = String(text ?? '');
  let out = '';
  const re = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;
  let last = 0; let m;
  while ((m = re.exec(s))) {
    out += esc(s.slice(last, m.index)).replace(/\n/g, '<br>');
    out += m[1] !== undefined ? mathToHtml(m[1], false) : mathToHtml(m[2], true);
    last = re.lastIndex;
  }
  out += esc(s.slice(last)).replace(/\n/g, '<br>');
  return out;
}

function tableNode(spec) {
  const rows = spec.split('\x1e').map((r) => r.split('\x1f'));
  const headIsBlankCorner = rows.length > 1 && rows[0][0] === '';
  return h('div', { class: 'q-table-wrap' }, h('table', { class: 'q-table' },
    rows.map((r, i) => h('tr', r.map((c) => h(i === 0 && headIsBlankCorner ? 'th' : 'td', { html: inlineHtml(c) }))))));
}

function imgNode(img) {
  if (!img) return h('div', { class: 'q-missing' }, '[figure missing]');
  return h('figure', { class: 'q-fig' }, h('img', {
    src: imageUrl(img.path), alt: 'Figure', loading: 'lazy',
    style: img.width ? { maxWidth: `min(100%, ${img.width}px)` } : null,
  }));
}

// {{...}} tokens. Table cells can hold LaTeX with its own braces (e.g.
// {{tbl:a\x1f\(\mathrm{cm}^{3}\)}}), so a token ends at the first "}}" that is
// not inside a {...} group.
export function tokens(s) {
  const out = [];
  let i = 0;
  for (;;) {
    const j = s.indexOf('{{', i);
    if (j < 0) break;
    let k = j + 2; let depth = 0;
    for (; k < s.length; k++) {
      const c = s[k];
      if (c === '{') depth++;
      else if (c === '}') { if (depth === 0) { if (s[k + 1] === '}') break; } else depth--; }
    }
    if (k >= s.length) break;
    out.push({ start: j, end: k + 2, body: s.slice(j + 2, k) });
    i = k + 2;
  }
  return out;
}

// Returns a Node for question text.
export function renderRich(text, images = [], { placeLeftovers = false } = {}) {
  const wrap = h('div', { class: 'rich' });
  const imgs = Array.isArray(images) ? images : [];
  const figures = imgs.filter((i) => i.placeholder === '{{figure}}');
  let figIdx = 0;
  const s = String(text ?? '');
  let last = 0;
  const pushText = (t) => { if (t.replace(/^\n+|\n+$/g, '')) wrap.append(h('span', { html: inlineHtml(t.replace(/^\n+|\n+$/g, '')) })); };
  for (const t of tokens(s)) {
    const tok = t.body;
    if (!(tok === 'figure' || /^f\d+$/.test(tok) || tok.startsWith('tbl:'))) continue;
    pushText(s.slice(last, t.start));
    if (tok === 'figure') wrap.append(imgNode(figures[figIdx++]));
    else if (tok.startsWith('tbl:')) wrap.append(tableNode(tok.slice(4)));
    else wrap.append(imgNode(imgs.find((i) => i.placeholder === `{{${tok}}}`)));
    last = t.end;
  }
  pushText(s.slice(last));
  // Figures not placed in the text (other than the full-question scan) go at the end.
  if (placeLeftovers && !/\{\{figure\}\}/.test(s)) {
    for (const f of figures) wrap.append(imgNode(f));
  }
  return wrap;
}

// ---------- Shuffling answer choices ------------------------------------------------
// Choices are shown in a different order for each attempt, but every choice keeps
// its real letter underneath: the answer saved and marked on the server is always
// the original letter, only the letter shown on screen changes.
//
// Some questions must keep their order. noShuffleReason() says why, or null.
const RANGE_START = /^\s*(between|less than|more than|greater than|fewer than|at least|at most|up to|over|under|below|above)\b|^\s*\\?\(?\s*[A-Za-z]?\s*(<|>|≤|≥|\\lt|\\gt|\\le|\\ge)/i;
const OPT_REFS = /\b(all|none|both|neither) of (the )?(above|these|them|options)\b|\b(both|either|neither) [A-D] (and|or|nor) [A-D]\b|\boptions? [A-D]\b|\b[A-D] and [A-D] only\b/i;
const STEM_LETTERS = /\b[A-D], [A-D],? (and|or) [A-D]\b|\blabelled [A-D]\b|\b[A-D] to [A-D]\b|\b(option|answer) [A-D]\b/;

function labelRowTable(stem, labels) {
  // The {{tbl:..}} whose first column holds every option letter once ("Which row is correct?").
  for (const t of tokens(String(stem || ''))) {
    if (!t.body.startsWith('tbl:')) continue;
    const rows = t.body.slice(4).split('\x1e').map((r) => r.split('\x1f'));
    const firsts = rows.map((r) => (r[0] || '').trim());
    if (labels.every((l) => firsts.filter((f) => f === l).length === 1)) return { token: t, rows };
  }
  return null;
}

// Mentions its own letter as a word, e.g. "Graph C", "Tank B (9 cm)". A leading
// article ("A force acts…") and units (°C, 5 C) are not counted.
function namesOwnLetter(text, label) {
  const s = String(text || '');
  const re = new RegExp(`(^|[^\\w°.\\\\])${label}(?![\\w'’])`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const at = m.index + m[1].length;
    const before = s.slice(0, at).trim();
    if (label === 'A' && at === 0 && /^A\s+[a-z]/.test(s)) continue;   // article
    if (/\d\s*$/.test(before)) continue;                                // unit after a number (5 C)
    return true;
  }
  return false;
}

export function noShuffleReason(q) {
  if (!q || q.type !== 'mcq') return 'not multiple choice';
  const opts = q.options || [];
  if (opts.length < 2) return 'fewer than two choices';
  const labels = opts.map((o) => o.label);
  if (new Set(labels).size !== labels.length) return 'choice letters repeat';
  const texts = opts.map((o) => String(o.text ?? '').trim());
  if (texts.some((t) => !t || t.includes('{{'))) return 'the choices are pictures';
  if (texts.every((t, i) => t === labels[i])) {
    return labelRowTable(q.stem, labels) ? null : 'the letters A–D are drawn in the diagram';
  }
  if (opts.filter((o) => namesOwnLetter(o.text, o.label)).length >= 3) return 'the choices name parts of the diagram (Graph A, Circuit B…)';
  if (texts.filter((t) => RANGE_START.test(t)).length >= 3) return 'the choices are ranges in order';
  if (OPT_REFS.test(texts.join(' | '))) return 'a choice refers to other choices';
  if (STEM_LETTERS.test(String(q.stem || ''))) return 'the question names the choice letters';
  return null;
}

// shuffle_choices on a question: null/undefined = automatic, false = never, true = always
// (unless the order is impossible to change, e.g. picture choices).
export function canShuffle(q) {
  if (!q || q.type !== 'mcq' || q.shuffle_choices === false) return false;
  const why = noShuffleReason(q);
  if (!why) return true;
  if (q.shuffle_choices === true) return !/not multiple|fewer than|repeat|pictures|drawn in the diagram/.test(why);
  return false;
}

function hashSeed(str) {
  let h1 = 0xdeadbeef ^ 0; let h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// The question as one student sees it. seed: attempt / quiz id (same order every
// time that attempt is opened). Returns {q, shown(label) -> letter on screen}.
export function shuffledView(q, seed) {
  const same = { q, shown: (l) => l };
  if (!seed || !canShuffle(q)) return same;
  const opts = q.options;
  const labels = opts.map((o) => o.label);
  const r = rng(hashSeed(`${seed}:${q.id}`));
  const order = labels.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const map = {};
  order.forEach((oi, pos) => { map[labels[oi]] = labels[pos]; });
  const labelOnly = opts.every((o) => String(o.text ?? '').trim() === o.label);
  let stem = q.stem;
  const tbl = labelOnly ? labelRowTable(q.stem, labels) : null;
  if (labelOnly && !tbl) return same;
  if (tbl) {
    const rowOf = Object.fromEntries(tbl.rows.filter((row) => labels.includes((row[0] || '').trim())).map((row) => [row[0].trim(), row]));
    let pos = 0;
    const rows = tbl.rows.map((row) => {
      if (!labels.includes((row[0] || '').trim())) return row;
      const orig = labels[order[pos]];
      const shownL = labels[pos]; pos++;
      return [shownL, ...rowOf[orig].slice(1)];
    });
    const body = `tbl:${rows.map((row) => row.join('\x1f')).join('\x1e')}`;
    stem = q.stem.slice(0, tbl.token.start) + `{{${body}}}` + q.stem.slice(tbl.token.end);
  }
  const options = order.map((oi, pos) => ({ ...opts[oi], shown: labels[pos], text: labelOnly ? labels[pos] : opts[oi].text }));
  return { q: { ...q, stem, options }, shown: (l) => map[l] ?? l };
}

// Letter the student saw for a real answer letter.
export const shownLabel = (q, label, seed) => (label ? shuffledView(q, seed).shown(label) : label);

// Full question block used in previews, tests and reviews.
// opts: {number, answer (student's), showKey, onPick(label), disabled, awarded,
//        seed (attempt/quiz id: shuffles the choices for that attempt),
//        flag (a Node, e.g. flags.flagButton(), shown at the right of the header)}
export function renderQuestion(q, opts = {}) {
  if (opts.seed) q = shuffledView(q, opts.seed).q;
  const box = h('div', { class: 'question', id: `q-${q.id}` });
  box.append(h('div', { class: 'q-head' },
    h('span', { class: 'q-num' }, opts.number ? `Q${opts.number}` : ''),
    h('span', { class: 'q-marks' }, `${q.marks ?? 1} mark${Number(q.marks) === 1 ? '' : 's'}`),
    opts.awarded !== undefined && opts.awarded !== null ? h('span', { class: `q-awarded ${Number(opts.awarded) > 0 ? 'good' : 'bad'}` }, `${opts.awarded} awarded`) : null,
    opts.flag || null));
  box.append(renderRich(q.stem, q.images, { placeLeftovers: true }));

  if (q.type === 'mcq') {
    const list = h('div', { class: 'options', role: opts.onPick ? 'radiogroup' : null });
    for (const o of q.options || []) {
      const picked = opts.answer && opts.answer === o.label;
      const isKey = opts.showKey && q.answer === o.label;
      const cls = ['option', picked ? 'picked' : '', isKey ? 'key' : '', opts.showKey && picked && !isKey ? 'wrong' : ''].join(' ');
      const el = h(opts.onPick ? 'button' : 'div', {
        class: cls, type: opts.onPick ? 'button' : null, disabled: opts.disabled || null,
        role: opts.onPick ? 'radio' : null, 'aria-checked': opts.onPick ? String(!!picked) : null,
        onclick: opts.onPick ? () => opts.onPick(o.label) : null,
      }, h('span', { class: 'opt-label' }, o.shown || o.label), h('span', { class: 'opt-text' }, renderRich(o.text, q.images)));
      list.append(el);
    }
    box.append(list);
  } else if (opts.onType) {
    const ta = h('textarea', { class: 'answer-box', rows: 6, placeholder: 'Type your answer. Show your working.', disabled: opts.disabled || null });
    ta.value = opts.answer || '';
    ta.addEventListener('input', () => opts.onType(ta.value));
    box.append(ta);
  } else if (opts.answer !== undefined) {
    box.append(h('div', { class: 'student-answer' }, h('div', { class: 'muted small' }, 'Answer given'),
      h('div', { class: 'pre' }, opts.answer || '(no answer)')));
  }

  if (opts.showKey && q.type === 'structured' && Array.isArray(q.mark_scheme) && q.mark_scheme.length) {
    box.append(h('details', { class: 'scheme', open: opts.schemeOpen || null }, h('summary', 'Mark scheme'),
      h('table', { class: 'q-table' }, h('tr', h('th', 'Part'), h('th', 'Marks'), h('th', 'Answer')),
        q.mark_scheme.map((r) => h('tr', h('td', r.part || ''), h('td', r.marks || ''), h('td', { html: inlineHtml(r.answer || '') }))))));
  }
  if (opts.showKey && q.explanation) {
    box.append(h('details', { class: 'scheme' }, h('summary', 'Explanation'), renderRich(q.explanation, q.images)));
  }
  return box;
}

// One-line plain-text preview of a question for lists.
export function snippet(stem, len = 220) {
  const s = String(stem || '');
  let out = ''; let last = 0;
  for (const t of tokens(s)) { out += s.slice(last, t.start) + (t.body.startsWith('tbl:') ? ' [table] ' : ' [figure] '); last = t.end; }
  return (out + s.slice(last))
    .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, len);
}
