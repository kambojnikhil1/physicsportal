// Small DOM helpers. No framework: h('div', {class: 'x', onclick}, 'text', child)
import { LEVELS } from './config.js';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;  // only for trusted, already-escaped markup
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

// Empty an element. Returns a helper whose append() also accepts arrays (nested) and skips null/false.
export function clear(el) {
  el.replaceChildren();
  return { append: (...kids) => { append(el, kids); return el; } };
}

export function toast(msg, kind = 'ok') {
  const t = h('div', { class: `toast ${kind}` }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.classList.add('out'), 3500);
  setTimeout(() => t.remove(), 4000);
}

export function errorToast(e) {
  console.error(e);
  toast(e?.message || String(e), 'err');
}

// Modal dialog. body: Node. Returns {close, el}.
export function modal(title, body, { wide = false, onClose } = {}) {
  const back = h('div', { class: 'modal-back' });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); onClose?.(); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'modal-head' }, h('h2', title), h('button', { class: 'icon-btn', onclick: close, 'aria-label': 'Close' }, '✕')),
    h('div', { class: 'modal-body' }, body));
  back.append(box);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', esc);
  document.body.append(back);
  box.querySelector('input,select,textarea')?.focus();
  return { close, el: box };
}

export function confirmBox(message, { okText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    const m = modal('Please confirm', h('div',
      h('p', message),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : ''}`, onclick: () => finish(true) }, okText))),
    { onClose: () => { if (!done) { done = true; resolve(false); } } });
  });
}

// Form field helpers
export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('small', { class: 'hint' }, hint) : null);
}

export function select(options, value, attrs = {}) {
  const s = h('select', attrs);
  for (const o of options) {
    const opt = typeof o === 'object' ? o : { value: o, label: o };
    s.append(h('option', { value: opt.value, selected: String(opt.value) === String(value ?? '') }, opt.label));
  }
  return s;
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.multiple) out[el.name] = [...el.selectedOptions].map((o) => o.value);
    else out[el.name] = el.value;
  }
  return out;
}

export function levelLabel(v) { return LEVELS.find((l) => l.value === v)?.label || v || '—'; }
export const levelOptions = (blank = '—') => [{ value: '', label: blank }, ...LEVELS];

export const DIFFICULTY = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export function fmtDate(d, withTime = true) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString(undefined, withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

// For <input type="datetime-local">
export function toLocalInput(d) {
  if (!d) return '';
  const dt = new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
export function fromLocalInput(v) { return v ? new Date(v).toISOString() : null; }

export function pct(score, max) {
  if (score === null || score === undefined || !max) return '—';
  return `${Math.round((Number(score) / Number(max)) * 100)}%`;
}

export function scoreText(a) {
  if (!a || a.score === null || a.score === undefined) return '—';
  return `${fmtNum(a.score)} / ${fmtNum(a.max_score)} (${pct(a.score, a.max_score)})`;
}

export function fmtNum(n) { return n === null || n === undefined ? '—' : String(Math.round(Number(n) * 100) / 100); }

export function badge(text, kind = '') { return h('span', { class: `badge ${kind}` }, text); }

// Class groups: BW (school) and General (people who signed up themselves).
export const COHORTS = [{ value: 'bw', label: 'BW' }, { value: 'general', label: 'General' }];
export const cohortLabel = (c) => COHORTS.find((x) => x.value === c)?.label || 'BW';
export function cohortBadge(c) { return h('span', { class: `badge cohort cohort-${c || 'bw'}` }, cohortLabel(c)); }

export const STATUS_KIND = {
  open: 'warn', in_review: 'info', resolved: 'good', declined: 'bad',
  in_progress: 'info', submitted: 'warn', marked: 'good',
};
export const STATUS_LABEL = {
  open: 'Open', in_review: 'In review', resolved: 'Resolved', declined: 'Declined',
  in_progress: 'In progress', submitted: 'Awaiting marking', marked: 'Marked',
};
export const statusBadge = (s) => badge(STATUS_LABEL[s] || s, STATUS_KIND[s] || '');

export const REQUEST_KINDS = [
  { value: 'retest', label: 'Retest request' },
  { value: 'score_review', label: 'Score review' },
  { value: 'question', label: 'Problem with a question' },
  { value: 'paper', label: 'Problem with a question paper' },
  { value: 'marking', label: 'Marking / checking dispute' },
  { value: 'portal', label: 'Portal issue' },
  { value: 'other', label: 'Other' },
];
export const requestKindLabel = (k) => REQUEST_KINDS.find((x) => x.value === k)?.label || k;

// Simple sortable/filterable table
export function table(columns, rows, { empty = 'Nothing here yet.', onRow } = {}) {
  if (!rows.length) return h('div', { class: 'empty' }, empty);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
    h('thead', h('tr', columns.map((c) => h('th', { class: c.class || '' }, c.label)))),
    h('tbody', rows.map((r) => h('tr', { class: onRow ? 'clickable' : '', onclick: onRow ? () => onRow(r) : null },
      columns.map((c) => h('td', { class: c.class || '', 'data-label': c.label }, c.render ? c.render(r) : (r[c.key] ?? '—'))))))));
}

export function card(title, ...kids) {
  return h('section', { class: 'card' }, title ? h('h2', { class: 'card-title' }, title) : null, ...kids);
}

export function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', h('h1', title), sub ? h('p', { class: 'muted' }, sub) : null),
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

export function stat(label, value, href) {
  const inner = [h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label)];
  return href ? h('a', { class: 'stat', href }, inner) : h('div', { class: 'stat' }, inner);
}

export function loading() { return h('div', { class: 'loading' }, 'Loading…'); }

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function randomPassword(len = 10) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = crypto.getRandomValues(new Uint32Array(len));
  return [...arr].map((n) => chars[n % chars.length]).join('');
}

export function downloadText(filename, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Minimal CSV parser (handles quotes)
export function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function toCSV(rows) {
  return rows.map((r) => r.map((c) => {
    let s = String(c ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
}

// Like el.append(), but accepts arrays and skips null/false.
export function add(el, ...kids) { append(el, kids); return el; }
