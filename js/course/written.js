// Written tasks (exam-style questions) on course pages. Needs migration 0014.
//
// Students answer in one of three ways:
//   ⌨️ Type (with a drawing pad, pictures and physics symbols)
//   📷 Photos of answers written on paper (compressed before upload)
//   📄 Handed in on paper in class
// Teachers mark it in #/staff/written/<page>?k=<task>: score, total, comment, status.
//
// Markup placed on a page (blocks.js writtenTask):
//   <div class="pp-task" data-task="key" data-marks="16" data-title="Your answers"></div>
// Pages titled "… Exam-style Questions …" get one automatically at the end.
import { sb, rpc } from '../supa.js';
import { h, toast, errorToast, confirmBox, fmtDate, fmtNum, debounce } from '../ui.js';
import { sanitize, renderMath, EXAM_TITLE } from './content.js';
import { optimizeImage } from './images.js';
import { openSketch } from './sketch.js';

const BUCKET = 'task-uploads';

export const STATUS = {
  draft: { label: 'Draft · not sent yet', short: 'Draft', kind: 'info', icon: '📝' },
  submitted: { label: 'Submitted · waiting for marking', short: 'Submitted', kind: 'warn', icon: '📬' },
  incomplete: { label: 'Incomplete · please finish and resubmit', short: 'Incomplete', kind: 'bad', icon: '⚠️' },
  not_submitted: { label: 'Not submitted', short: 'Not submitted', kind: 'bad', icon: '✖' },
  marked: { label: 'Marked', short: 'Marked', kind: 'good', icon: '✅' },
  none: { label: 'Not started', short: 'Not started', kind: '', icon: '○' },
};
export const MODES = {
  typed: { icon: '⌨️', label: 'Typed' },
  photo: { icon: '📷', label: 'Photos' },
  offline: { icon: '📄', label: 'On paper' },
};
export const statusChip = (s) => { const m = STATUS[s || 'none'] || STATUS.none; return h('span', { class: `badge ${m.kind}` }, `${m.icon} ${m.short}`); };

// ---------- Which pages are written tasks? ----------
export { EXAM_TITLE };

// Total marks written in the questions, e.g. "Total: 16 marks", else the sum of [n] marks.
export function guessMarks(html) {
  const txt = String(html || '').replace(/<[^>]+>/g, ' ');
  const t = txt.match(/total[^0-9]{0,20}(\d{1,3})\s*marks?/i) || txt.match(/\[\s*total\s*:?\s*(\d{1,3})\s*\]/i);
  if (t) return Number(t[1]);
  const parts = [...txt.matchAll(/\[\s*(\d{1,2})\s*(?:marks?)?\s*\]/gi)].map((m) => Number(m[1]));
  const sum = parts.reduce((a, b) => a + b, 0);
  return sum > 0 && sum < 500 ? sum : null;
}

// Tasks found in page HTML: [{ key, marks, title, auto }]
export function findTasks(html, pageTitle = '') {
  const out = [];
  const re = /<div\b[^>]*class="[^"]*\bpp-task\b[^"]*"[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const tag = m[0];
    const attr = (n) => (tag.match(new RegExp(`\\s${n}="([^"]*)"`, 'i')) || [])[1];
    const unq = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    out.push({ key: unq(attr('data-task')) || 'main', marks: Number(attr('data-marks')) || null, title: unq(attr('data-title')) || 'Your answers' });
  }
  if (!out.length && EXAM_TITLE.test(pageTitle || '')) out.push({ key: 'main', marks: guessMarks(html), title: 'Your answers', auto: true });
  return out;
}

// ---------- Files (private bucket, signed links) ----------
const urlCache = new Map(); // path -> { url, until }
export async function fileUrls(paths) {
  const now = Date.now();
  const need = [...new Set(paths.filter((p) => p && !(urlCache.get(p)?.until > now + 60000)))];
  if (need.length) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(need, 3600);
    if (error) throw error;
    (data || []).forEach((d, i) => { if (d.signedUrl) urlCache.set(d.path || need[i], { url: d.signedUrl, until: now + 3500000 }); });
  }
  return Object.fromEntries(paths.map((p) => [p, urlCache.get(p)?.url || '']));
}
export const fileUrl = async (p) => (await fileUrls([p]))[p];

async function userId() { return (await sb.auth.getSession()).data.session?.user?.id; }

export async function uploadTaskFile(blob, pageId, name = 'file') {
  const uid = await userId();
  if (!uid) throw new Error('Please log in again.');
  let body = blob; let type = blob.type || 'application/octet-stream'; let w = null; let hh = null;
  if (/^image\/(png|jpe?g|webp|bmp)$/i.test(type)) {
    const r = await optimizeImage(blob);
    body = r.blob; type = r.type; w = r.width; hh = r.height;
  }
  const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'application/pdf': 'pdf', 'image/heic': 'heic', 'image/heif': 'heif' }[type] || 'bin';
  const path = `${uid}/${pageId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType: type, upsert: false });
  if (error) throw new Error(/bucket not found/i.test(error.message) ? 'Uploads are not set up yet (your teacher needs to run SQL 0014).' : error.message);
  urlCache.set(path, { url: URL.createObjectURL(body), until: Date.now() + 3500000 });
  return { path, name: String(name).slice(0, 120), type, w, h: hh, size: body.size };
}
const removeFiles = (paths) => { if (paths.length) sb.storage.from(BUCKET).remove(paths).catch(() => {}); };

// Show stored answer HTML (typed answer with drawings).
export async function fillImages(root) {
  const imgs = [...root.querySelectorAll('img[data-file]')];
  if (!imgs.length) return;
  try {
    const urls = await fileUrls(imgs.map((i) => i.dataset.file));
    imgs.forEach((i) => { i.src = urls[i.dataset.file] || ''; });
  } catch (e) { console.warn('Answer images:', e.message); }
}

// Picture viewer: zoom, rotate, next/previous.
export function viewer(list, start = 0) {
  let i = start; let rot = 0; let zoom = 1;
  const img = h('img', { class: 'wv-img', alt: '' });
  const cap = h('div', { class: 'wv-cap' });
  const show = () => {
    const f = list[i];
    img.src = f.url; rot = 0; zoom = 1; apply();
    cap.textContent = `${i + 1} / ${list.length}${f.name ? ` · ${f.name}` : ''}`;
  };
  const apply = () => { img.style.transform = `rotate(${rot}deg) scale(${zoom})`; };
  const btn = (t, title, fn) => h('button', { type: 'button', class: 'wv-btn', title, onclick: (e) => { e.stopPropagation(); fn(); } }, t);
  const close = () => { back.remove(); window.removeEventListener('keydown', key, true); };
  const key = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight' && list.length > 1) { i = (i + 1) % list.length; show(); } else if (e.key === 'ArrowLeft' && list.length > 1) { i = (i - 1 + list.length) % list.length; show(); }
  };
  const back = h('div', { class: 'wv-back', onclick: (e) => { if (e.target === back || e.target.classList.contains('wv-stage')) close(); } },
    h('div', { class: 'wv-tools' },
      list.length > 1 ? btn('←', 'Previous', () => { i = (i - 1 + list.length) % list.length; show(); }) : null,
      btn('−', 'Zoom out', () => { zoom = Math.max(0.5, zoom / 1.25); apply(); }),
      btn('＋', 'Zoom in', () => { zoom = Math.min(5, zoom * 1.25); apply(); }),
      btn('⟳', 'Rotate', () => { rot = (rot + 90) % 360; apply(); }),
      h('a', { class: 'wv-btn', title: 'Open in new tab', target: '_blank', rel: 'noopener', onclick: (e) => { e.currentTarget.href = list[i].url; } }, '↗'),
      list.length > 1 ? btn('→', 'Next', () => { i = (i + 1) % list.length; show(); }) : null,
      btn('✕', 'Close', close)),
    h('div', { class: 'wv-stage' }, img), cap);
  img.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(5, Math.max(0.5, zoom * (e.deltaY < 0 ? 1.12 : 0.89))); apply(); }, { passive: false });
  window.addEventListener('keydown', key, true);
  document.body.append(back);
  show();
}

// Read-only view of a submission (used by students after submitting and by teachers).
export function answerView(sub, { empty = 'No typed answer.' } = {}) {
  const box = h('div', { class: 'wt-answer-view' });
  const html = String(sub?.answer_html || '').trim();
  const typed = html && html.replace(/<[^>]+>/g, '').trim() || /<img/i.test(html) ? h('div', { class: 'pp-content wt-typed', html: sanitize(html) }) : null;
  if (typed) {
    box.append(h('div', { class: 'wt-view-label' }, '⌨️ Typed answer'), typed);
    renderMath(typed);
    fillImages(typed);
    typed.addEventListener('click', (e) => {
      const im = e.target.closest('img'); if (!im) return;
      const all = [...typed.querySelectorAll('img')];
      viewer(all.map((x) => ({ url: x.src, name: '' })), all.indexOf(im));
    });
  }
  const files = Array.isArray(sub?.files) ? sub.files : [];
  if (files.length) {
    const grid = h('div', { class: 'wt-thumbs' });
    box.append(h('div', { class: 'wt-view-label' }, `📷 Photos (${files.length})`), grid);
    fileUrls(files.map((f) => f.path)).then((urls) => {
      const list = files.map((f) => ({ ...f, url: urls[f.path] }));
      grid.replaceChildren(...list.map((f, i) => (/pdf/.test(f.type || '') || /\.pdf$/i.test(f.path)
        ? h('a', { class: 'wt-thumb pdf', href: f.url, target: '_blank', rel: 'noopener' }, h('span', '📄'), h('small', f.name || 'PDF'))
        : h('button', { type: 'button', class: 'wt-thumb', title: 'Open', onclick: () => viewer(list.filter((x) => !/pdf/.test(x.type || '')), list.filter((x) => !/pdf/.test(x.type || '')).indexOf(f)) },
          h('img', { src: f.url, alt: f.name || `Photo ${i + 1}`, loading: 'lazy' })))));
    }).catch((e) => grid.append(h('p', { class: 'form-error' }, e.message)));
  }
  if (sub?.mode === 'offline') box.append(h('div', { class: 'wt-offline-note' }, '📄 Handed in on paper in class.'));
  if (!box.childNodes.length) box.append(h('p', { class: 'muted' }, empty));
  return box;
}

// ---------- Rich answer editor ----------
const SYMBOLS = ['Ω', 'μ', 'θ', 'λ', 'Δ', 'π', 'ρ', 'σ', 'α', 'β', 'γ', 'ε', 'φ', 'ω', '°', '±', '×', '÷', '√', '≈', '≠', '≤', '≥', '∝', '→', '⇌', '∞', '²', '³', '⁻¹', '½', '∴'];

export function answerEditor({ html = '', pageId, demo, onChange }) {
  const area = h('div', { class: 'pp-content wt-editor', contenteditable: 'true', spellcheck: 'true', 'data-placeholder': 'Type your answers here. Number them like the questions: 1, 2(a), 2(b)… Use 🎨 Draw for diagrams and graphs.' });
  area.innerHTML = sanitize(html);
  fillImages(area);
  let saved = null;
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && area.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange();
  });
  const restore = () => {
    area.focus({ preventScroll: true });
    const s = getSelection();
    if (saved && area.contains(saved.startContainer)) { s.removeAllRanges(); s.addRange(saved); } else { const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  };
  const exec = (cmd, v = null) => { restore(); document.execCommand(cmd, false, v); onChange(); };
  const insertHtml = (s) => { restore(); document.execCommand('insertHTML', false, s); onChange(); };
  const tb = (label, title, fn, cls = '') => h('button', { type: 'button', class: `tb ${cls}`, title, 'aria-label': title, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);

  async function addImage(blob, name, cls) {
    if (demo) {
      const url = URL.createObjectURL(blob);
      insertHtml(`<figure class="${cls}"><img src="${url}" alt=""></figure><p><br></p>`);
      toast('Teacher preview: pictures are not saved.');
      return;
    }
    const note = h('span', { class: 'wt-busy' }, '⏳ Uploading…'); bar.append(note);
    try {
      const f = await uploadTaskFile(blob, pageId, name);
      insertHtml(`<figure class="${cls}"><img data-file="${f.path}" src="${urlCache.get(f.path).url}" alt=""></figure><p><br></p>`);
    } catch (e) { errorToast(e); } finally { note.remove(); }
  }
  async function draw(existing) {
    const blob = await openSketch({ background: existing ? existing.src : null, title: existing ? 'Edit your drawing' : 'Draw your answer' });
    if (!blob) return;
    if (existing) {
      if (demo) { existing.src = URL.createObjectURL(blob); onChange(); return; }
      try {
        const old = existing.dataset.file;
        const f = await uploadTaskFile(blob, pageId, 'drawing');
        existing.dataset.file = f.path; existing.src = urlCache.get(f.path).url;
        if (old) removeFiles([old]);
        onChange();
      } catch (e) { errorToast(e); }
    } else addImage(blob, 'drawing', 'wt-draw');
  }
  const picIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { [...e.target.files].forEach((f) => addImage(f, f.name, 'wt-pic')); e.target.value = ''; } });
  const symBtn = tb('Ω', 'Physics symbols', () => {
    const open = pop.hidden; pop.hidden = !open;
  });
  const pop = h('div', { class: 'wt-sym-pop', hidden: true }, SYMBOLS.map((s) => h('button', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => { exec('insertText', s); } }, s)));
  const bar = h('div', { class: 'wt-toolbar' },
    tb(h('b', 'B'), 'Bold', () => exec('bold')), tb(h('i', 'I'), 'Italic', () => exec('italic')), tb(h('u', 'U'), 'Underline', () => exec('underline')),
    h('span', { class: 'tb-sep' }),
    tb(h('span', 'x', h('sup', '2')), 'Superscript (powers: m s⁻²)', () => exec('superscript')), tb(h('span', 'x', h('sub', '2')), 'Subscript (v₁, v₂)', () => exec('subscript')),
    tb('•', 'Bullet list', () => exec('insertUnorderedList')), tb('1.', 'Numbered list', () => exec('insertOrderedList')),
    h('span', { class: 'wt-sym' }, symBtn, pop),
    h('span', { class: 'tb-sep' }),
    tb('🎨 Draw', 'Drawing pad: pens, colour pencils, shapes, arrows, graph paper', () => draw(null), 'wt-draw-btn'),
    tb('🖼️ Picture', 'Add a picture', () => picIn.click()), picIn);
  area.addEventListener('input', onChange);
  area.addEventListener('dblclick', (e) => { const im = e.target.closest('figure.wt-draw img, figure.wt-pic img'); if (im) draw(im); });
  area.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); addImage(f, f.name || 'pasted', 'wt-pic'); return; }
    const txt = e.clipboardData?.getData('text/plain');
    if (txt) { e.preventDefault(); document.execCommand('insertText', false, txt); }
  });
  document.addEventListener('mousedown', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== symBtn) pop.hidden = true; });

  function getHtml() {
    const c = area.cloneNode(true);
    c.querySelectorAll('img[data-file]').forEach((i) => i.removeAttribute('src'));
    c.querySelectorAll('img[src^="blob:"]').forEach((i) => i.closest('figure')?.remove() ?? i.remove());
    return c.innerHTML.trim();
  }
  const hasContent = () => !!(area.textContent.trim() || area.querySelector('img'));
  return {
    el: h('div', { class: 'wt-editor-wrap' }, bar, area, h('p', { class: 'muted small' }, 'Double-click a drawing to change it. Paste a screenshot to add it.')),
    getHtml, hasContent,
    files: () => [...area.querySelectorAll('img[data-file]')].map((i) => i.dataset.file),
  };
}

// ---------- Photo uploader ----------
export function photoPanel({ files, pageId, demo, onChange }) {
  const list = files.map((f) => ({ ...f }));
  const grid = h('div', { class: 'wt-thumbs edit' });
  const busy = h('div', { class: 'wt-busy-row' });
  const take = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: (e) => add(e.target.files, e.target) });
  const pick = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, hidden: true, onchange: (e) => add(e.target.files, e.target) });
  async function add(fileList, input) {
    const arr = [...fileList]; input.value = '';
    for (const f of arr) {
      if (list.length >= 30) { toast('30 files at most.', 'err'); break; }
      if (f.size > 25 * 1024 * 1024) { toast(`${f.name} is too big (25 MB max).`, 'err'); continue; }
      if (demo) { list.push({ path: `demo-${Math.random()}`, name: f.name, type: f.type, url: URL.createObjectURL(f) }); continue; }
      busy.textContent = `⏳ Uploading ${f.name}…`;
      try { list.push(await uploadTaskFile(f, pageId, f.name)); } catch (e) { errorToast(e); }
    }
    busy.textContent = '';
    draw(); onChange();
  }
  async function rotate(i) {
    const f = list[i];
    try {
      busy.textContent = '⏳ Rotating…';
      const url = f.url || await fileUrl(f.path);
      const bmp = await createImageBitmap(await (await fetch(url)).blob());
      const c = h('canvas', { width: bmp.height, height: bmp.width });
      const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(bmp, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
      if (demo) { list[i] = { ...f, url: URL.createObjectURL(blob) }; } else {
        const nf = await uploadTaskFile(blob, pageId, f.name);
        removeFiles([f.path]);
        list[i] = nf;
      }
      draw(); onChange();
    } catch (e) { errorToast(e); } finally { busy.textContent = ''; }
  }
  async function draw() {
    const urls = demo ? {} : await fileUrls(list.filter((f) => !f.url).map((f) => f.path)).catch(() => ({}));
    const view = list.map((f) => ({ ...f, url: f.url || urls[f.path] }));
    const pics = view.filter((f) => !/pdf/.test(f.type || ''));
    grid.replaceChildren(...view.map((f, i) => {
      const pdf = /pdf/.test(f.type || '');
      return h('div', { class: 'wt-thumb-card' },
        pdf ? h('a', { class: 'wt-thumb pdf', href: f.url, target: '_blank', rel: 'noopener' }, h('span', '📄'), h('small', f.name || 'PDF'))
          : h('button', { type: 'button', class: 'wt-thumb', title: 'Open', onclick: () => viewer(pics, pics.indexOf(f)) }, h('img', { src: f.url, alt: f.name || `Page ${i + 1}` })),
        h('div', { class: 'wt-thumb-tools' },
          h('span', { class: 'wt-page-no' }, `Page ${i + 1}`),
          i > 0 ? h('button', { type: 'button', title: 'Move earlier', onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); onChange(); } }, '←') : null,
          i < list.length - 1 ? h('button', { type: 'button', title: 'Move later', onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); onChange(); } }, '→') : null,
          pdf ? null : h('button', { type: 'button', title: 'Rotate', onclick: () => rotate(i) }, '⟳'),
          h('button', { type: 'button', title: 'Remove', class: 'danger', onclick: () => { const [x] = list.splice(i, 1); if (!demo) removeFiles([x.path]); draw(); onChange(); } }, '✕')));
    }));
    if (!list.length) grid.append(h('div', { class: 'wt-drop-hint' }, h('div', { class: 'big' }, '📸'), h('div', 'No pages yet. Take a clear photo of each page, in good light, flat on the table.')));
  }
  draw();
  const el = h('div', { class: 'wt-photos' },
    h('div', { class: 'wt-photo-btns' },
      h('button', { type: 'button', class: 'btn', onclick: () => take.click() }, '📷 Take a photo'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => pick.click() }, '🖼️ Choose photos or PDF'), take, pick),
    busy, grid,
    h('p', { class: 'muted small' }, 'Photos are made smaller before upload, so they send quickly. Put pages in order with ← →.'));
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drag'); add(e.dataTransfer.files, { value: '' }); });
  return { el, files: () => list.map(({ url, ...f }) => f), count: () => list.length };
}

// ---------- Result card ----------
function resultCard(sub) {
  const pct = sub.total ? Math.round((Number(sub.score) / Number(sub.total)) * 100) : null;
  const r = 34; const c = 2 * Math.PI * r;
  const ring = h('div', { class: 'wt-ring', html: `<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="${r}" class="trk"/><circle cx="40" cy="40" r="${r}" class="fil" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg><span>${pct === null ? '✓' : `${pct}%`}</span>` });
  requestAnimationFrame(() => setTimeout(() => { const f = ring.querySelector('.fil'); if (f && pct !== null) f.style.strokeDashoffset = String(c * (1 - pct / 100)); }, 60));
  const msg = pct === null ? 'Marked' : pct >= 85 ? '🌟 Outstanding!' : pct >= 70 ? '🚀 Great work!' : pct >= 50 ? '👍 Good effort, keep going' : '💪 Let’s review this one together';
  return h('div', { class: 'wt-result' }, ring,
    h('div', { class: 'wt-result-main' },
      h('div', { class: 'wt-score' }, sub.score !== null && sub.score !== undefined ? `${fmtNum(sub.score)}${sub.total ? ` / ${fmtNum(sub.total)}` : ''}` : 'Marked', h('small', ' marks')),
      h('div', { class: 'wt-msg' }, msg),
      sub.comment ? h('div', { class: 'wt-comment' }, h('strong', '💬 Teacher’s comment'), h('p', sub.comment)) : null,
      h('div', { class: 'muted small' }, `Marked ${fmtDate(sub.marked_at)}`)));
}

// ---------- The block on the page ----------
// opts: { pageId, key, marks, title, preview (staff), auto }
export function mountTask(opts) {
  const root = h('section', { class: 'wt', 'data-task': opts.key });
  root.append(h('div', { class: 'loading' }, 'Loading your answer box…'));
  build(root, opts).catch((e) => {
    root.replaceChildren(h('div', { class: 'wt-head' }, h('span', { class: 'wt-icon' }, '✍️'), h('h3', opts.title || 'Your answers')),
      h('p', { class: 'form-error' }, /task_submissions|save_written_task|schema cache|does not exist/i.test(e.message)
        ? 'Written answers are not switched on yet. Your teacher needs to run SQL 0014 in Supabase.' : e.message));
  });
  return root;
}

async function build(root, { pageId, key = 'main', marks, title = 'Your answers', preview }) {
  const demo = !!preview || !pageId;
  let sub = null;
  if (!demo) {
    const uid = await userId();
    const { data, error } = await sb.from('task_submissions').select('*').eq('page_id', pageId).eq('task_key', key).eq('student_id', uid).maybeSingle();
    if (error) throw error;
    sub = data;
  }
  let mode = sub?.mode || 'typed';
  let editing = !sub || ['draft', 'incomplete', 'not_submitted'].includes(sub.status);
  let dirty = false; let saving = null;

  const head = h('div', { class: 'wt-head' },
    h('span', { class: 'wt-icon' }, '✍️'),
    h('div', { class: 'wt-title' }, h('h3', title), h('div', { class: 'muted small' }, [marks ? `${marks} marks · ` : '', 'Show your working and give units.'])),
    h('span', { class: 'tb-grow' }), h('span', { class: 'wt-status' }));
  const body = h('div', { class: 'wt-body' });
  const savedNote = h('span', { class: 'muted small wt-saved' });
  root.replaceChildren(head, body);
  if (preview && pageId) {
    root.prepend(h('div', { class: 'wt-staff' }, h('span', '👩‍🏫 Teacher view: students answer here. You can try the tools; nothing is saved.'),
      h('a', { class: 'btn small', href: `#/staff/written/${pageId}?k=${encodeURIComponent(key)}` }, '📋 Mark submissions')));
  }

  function setStatus() { head.querySelector('.wt-status').replaceChildren(statusChip(sub?.status)); }

  async function send(action) {
    if (demo) { toast(action === 'submit' ? 'Teacher preview: this would send it to you.' : 'Teacher preview: not saved.'); return null; }
    const files = photos ? photos.files() : sub?.files || [];
    const answer = editor ? editor.getHtml() : sub?.answer_html || '';
    savedNote.textContent = 'Saving…';
    const p = rpc('save_written_task', { p_page: pageId, p_key: key, p_mode: mode, p_answer: answer, p_files: files, p_action: action });
    saving = p;
    try {
      sub = await p; dirty = false;
      savedNote.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      setStatus();
      return sub;
    } catch (e) { savedNote.textContent = 'Not saved'; throw e; } finally { if (saving === p) saving = null; }
  }
  const autosave = debounce(() => { if (dirty && editing && sub?.status !== 'submitted') send('save').catch((e) => errorToast(e)); }, 2500);
  const changed = () => { dirty = true; savedNote.textContent = 'Unsaved changes…'; if (!(sub?.status === 'submitted')) autosave(); };

  let editor = null; let photos = null;
  function draw() {
    setStatus();
    body.replaceChildren();
    editor = null; photos = null;
    if (sub?.status === 'marked') {
      body.append(resultCard(sub), h('details', { class: 'wt-mine' }, h('summary', 'See what I handed in'), answerView(sub)));
      return;
    }
    if (sub?.status === 'incomplete' && sub.comment) body.append(h('div', { class: 'wt-note bad' }, h('strong', '⚠️ Your teacher says: '), sub.comment));
    else if (sub?.status === 'incomplete') body.append(h('div', { class: 'wt-note bad' }, '⚠️ Your teacher marked this incomplete. Finish it and submit again.'));
    if (sub?.status === 'not_submitted') body.append(h('div', { class: 'wt-note bad' }, '✖ Your teacher has this as not submitted. You can still send it now.'));

    if (!editing) {
      body.append(
        h('div', { class: 'wt-note good' }, h('strong', '📬 Sent to your teacher'), ` ${fmtDate(sub.submitted_at)}. You can change it until it is marked.`),
        answerView(sub),
        h('div', { class: 'wt-foot' },
          h('button', { type: 'button', class: 'btn ghost', onclick: async () => {
            if (!await confirmBox('Take your answer back? It goes back to a draft and your teacher will not see it until you submit again.')) return;
            try { await send('unsubmit'); editing = true; draw(); } catch (e) { errorToast(e); }
          } }, '↩ Take back'),
          h('button', { type: 'button', class: 'btn', onclick: () => { editing = true; draw(); } }, '✏️ Change my answer')));
      return;
    }

    const tabs = h('div', { class: 'wt-modes', role: 'tablist' }, Object.entries({
      typed: ['⌨️', 'Type & draw', 'Keyboard, drawing pad, symbols'],
      photo: ['📷', 'Photo of my paper', 'Write on paper, snap each page'],
      offline: ['📄', 'Handed in on paper', 'Gave it to my teacher in class'],
    }).map(([k, [ic, lb, ds]]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: `wt-mode ${mode === k ? 'on' : ''}`, onclick: () => { if (mode !== k) { mode = k; changed(); draw(); } } },
      h('span', { class: 'wt-mode-icon' }, ic), h('strong', lb), h('small', ds))));
    body.append(tabs);
    const panel = h('div', { class: 'wt-panel' });
    if (mode === 'typed') { editor = answerEditor({ html: sub?.answer_html || '', pageId, demo, onChange: changed }); panel.append(editor.el); }
    if (mode === 'photo') { photos = photoPanel({ files: sub?.files || [], pageId, demo, onChange: changed }); panel.append(photos.el); }
    if (mode === 'offline') {
      panel.append(h('div', { class: 'wt-offline' }, h('div', { class: 'big' }, '📄'),
        h('p', 'Did you write your answers on paper and hand them to your teacher in class? Press submit so your teacher knows to mark it.')));
    }
    // Keep the other answer (e.g. typed text when switching to photos) so nothing is lost.
    if (mode !== 'typed' && sub?.answer_html && sub.answer_html.replace(/<[^>]+>/g, '').trim()) panel.append(h('p', { class: 'muted small' }, 'Your typed answer is kept too and will be sent with this.'));
    if (mode !== 'photo' && sub?.files?.length) panel.append(h('p', { class: 'muted small' }, `Your ${sub.files.length} photo(s) are kept too and will be sent with this.`));
    body.append(panel);

    const submitBtn = h('button', { type: 'button', class: 'btn wt-submit', onclick: async (e) => {
      if (mode === 'typed' && editor && !editor.hasContent() && !(sub?.files?.length)) { toast('Write your answer first.', 'err'); return; }
      if (mode === 'photo' && photos && !photos.count() && !(sub?.answer_html)) { toast('Add a photo of your work first.', 'err'); return; }
      if (!await confirmBox(mode === 'offline' ? 'Tell your teacher you handed this in on paper?' : 'Send your answer to your teacher? You can still change it until it is marked.', { okText: '📬 Submit' })) return;
      submitBtn.disabled = true;
      try {
        if (saving) await saving.catch(() => {});
        await send('submit');
        if (!demo) { editing = false; draw(); burst(e); toast('Sent to your teacher! 🎉'); }
      } catch (err) { errorToast(err); } finally { submitBtn.disabled = false; }
    } }, sub?.status === 'submitted' ? '📬 Resubmit' : '📬 Submit to teacher');
    const saveBtn = sub?.status === 'submitted'
      ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { editing = false; draw(); } }, 'Cancel')
      : h('button', { type: 'button', class: 'btn ghost', onclick: () => send('save').then(() => toast('Draft saved.')).catch(errorToast) }, '💾 Save draft');
    body.append(h('div', { class: 'wt-foot' }, savedNote, h('span', { class: 'tb-grow' }), saveBtn, submitBtn));
  }
  draw();
  addEventListener('beforeunload', (e) => { if (dirty && root.isConnected && !demo) { e.preventDefault(); e.returnValue = ''; } });
  addEventListener('hashchange', () => { if (dirty && !demo && sub?.status !== 'submitted') send('save').catch(() => {}); }, { once: true });
}

function burst(e) {
  import('./widgets.js').then((m) => m.confetti(e?.clientX || innerWidth / 2, e?.clientY || innerHeight / 2)).catch(() => {});
}

// Add task blocks to rendered page content. el: the .pp-content element (standard pages)
// or a wrapper below a sandboxed frame.
export function attachTasks(el, { html, title, pageId, preview, sandboxed }) {
  const tasks = findTasks(html, title);
  if (!tasks.length) return;
  const holders = sandboxed ? [] : [...el.querySelectorAll('.pp-task')];
  tasks.forEach((t, i) => {
    const node = mountTask({ ...t, pageId, preview });
    if (holders[i]) holders[i].replaceWith(node); else el.append(node);
  });
}
