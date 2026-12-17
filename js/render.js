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

// Returns a Node for question text.
export function renderRich(text, images = [], { placeLeftovers = false } = {}) {
  const wrap = h('div', { class: 'rich' });
  const imgs = Array.isArray(images) ? images : [];
  const figures = imgs.filter((i) => i.placeholder === '{{figure}}');
  let figIdx = 0;
  const re = /\{\{(figure|f\d+|tbl:[^}]*)\}\}/g;
  const s = String(text ?? '');
  let last = 0; let m;
  const pushText = (t) => { if (t.replace(/^\n+|\n+$/g, '')) wrap.append(h('span', { html: inlineHtml(t.replace(/^\n+|\n+$/g, '')) })); };
  while ((m = re.exec(s))) {
    pushText(s.slice(last, m.index));
    const tok = m[1];
    if (tok === 'figure') wrap.append(imgNode(figures[figIdx++]));
    else if (tok.startsWith('tbl:')) wrap.append(tableNode(tok.slice(4)));
    else wrap.append(imgNode(imgs.find((i) => i.placeholder === `{{${tok}}}`)));
    last = re.lastIndex;
  }
  pushText(s.slice(last));
  // Figures not placed in the text (other than the full-question scan) go at the end.
  if (placeLeftovers && !/\{\{figure\}\}/.test(s)) {
    for (const f of figures) wrap.append(imgNode(f));
  }
  return wrap;
}

// Full question block used in previews, tests and reviews.
// opts: {number, answer (student's), showKey, onPick(label), disabled, awarded}
export function renderQuestion(q, opts = {}) {
  const box = h('div', { class: 'question', id: `q-${q.id}` });
  box.append(h('div', { class: 'q-head' },
    h('span', { class: 'q-num' }, opts.number ? `Q${opts.number}` : ''),
    h('span', { class: 'q-marks' }, `${q.marks ?? 1} mark${Number(q.marks) === 1 ? '' : 's'}`),
    opts.awarded !== undefined && opts.awarded !== null ? h('span', { class: `q-awarded ${Number(opts.awarded) > 0 ? 'good' : 'bad'}` }, `${opts.awarded} awarded`) : null));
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
      }, h('span', { class: 'opt-label' }, o.label), h('span', { class: 'opt-text' }, renderRich(o.text, q.images)));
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
  return String(stem || '')
    .replace(/\{\{tbl:[^}]*\}\}/g, ' [table] ')
    .replace(/\{\{[^}]*\}\}/g, ' [figure] ')
    .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, len);
}
