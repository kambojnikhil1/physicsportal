// Full-screen slides for the classroom: course pages and question papers.
// present({ title, slides: [Node], onClose })
// Keys: arrows / space / PageUp PageDown, Home, End, B (black), P (pen),
// E (clear the pen), F (full screen), + and - (text size), Esc (close).
import { h, clear } from './ui.js';

let open = null;
export function present({ title = '', slides, start = 0, onClose }) {
  open?.();
  if (!slides.length) return;
  let i = Math.min(start, slides.length - 1); let size = Number(localStorage.getItem('pp-slide-size')) || 1.5; let pen = false; let ink = '#ff3b5c'; const drawn = new Map();
  const stage = h('div', { class: 'ps-stage' }); const cv = h('canvas', { class: 'ps-ink' }); const count = h('span', { class: 'ps-count' }); const fill = h('i');
  const btn = (t, label, fn, cls = '') => h('button', { type: 'button', class: `ps-btn ${cls}`, title: label, 'aria-label': label, onclick: (e) => { fn(e); e.currentTarget?.blur(); } }, t);
  const t0 = Date.now(); const clock = h('span', { class: 'ps-clock', title: 'Time since you started' }, '0:00');
  const tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 1000);
  const penBtn = btn('✏️', 'Pen (P)', () => setPen(!pen));
  const colours = h('span', { class: 'ps-inks', hidden: true }, ['#ff3b5c', '#22c55e', '#3b82f6', '#facc15'].map((c) => h('button', { type: 'button', class: 'ps-ink-c', 'aria-label': 'Pen colour', style: { background: c }, onclick: () => { ink = c; } })), btn('🧽', 'Clear the pen (E)', () => wipe()));
  const jump = h('select', { class: 'ps-jump', 'aria-label': 'Go to slide', onchange: (e) => { show(Number(e.target.value)); e.target.blur(); } }, slides.map((s, k) => h('option', { value: k }, `${k + 1}. ${(s.dataset?.name || s.querySelector?.('h1,h2,h3,h4')?.textContent || s.textContent || '').trim().slice(0, 60)}`)));
  const box = h('div', { class: 'ps', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Slides: ${title}`, tabindex: '-1' },
    h('div', { class: 'ps-bar' }, h('i', { class: 'ps-prog' }, fill)), stage, cv,
    h('div', { class: 'ps-foot' }, h('span', { class: 'ps-name' }, title), clock, h('span', { class: 'grow' }), colours, penBtn, btn('A−', 'Smaller text (−)', () => zoom(-0.1)), btn('A+', 'Bigger text (+)', () => zoom(0.1)), btn('⬛', 'Black screen (B)', () => box.classList.toggle('black')), btn('⛶', 'Full screen (F)', full), jump,
      btn('◀', 'Back', () => show(i - 1), 'big'), count, btn('▶', 'Next', () => show(i + 1), 'big'), btn('✕', 'Close (Esc)', () => close())));

  function zoom(d) { size = Math.min(3, Math.max(0.8, Math.round((size + d) * 10) / 10)); try { localStorage.setItem('pp-slide-size', String(size)); } catch { /* ignore */ } stage.style.setProperty('--ps-size', size); }
  function full() { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else box.requestFullscreen?.().catch(() => {}); }
  function show(k) {
    if (k < 0 || k >= slides.length) return;
    i = k;
    // Slides stay in the page (hidden) so quizzes and simulators keep their state.
    [...stage.children].forEach((s, n) => { s.hidden = n !== i; });
    stage.scrollTop = 0; count.textContent = `${i + 1} / ${slides.length}`; fill.style.width = `${((i + 1) / slides.length) * 100}%`; jump.value = String(i); redraw();
    window.dispatchEvent(new Event('resize'));   // simulators that were hidden find their size
  }
  // Pen: drawings are kept for each slide until the slides are closed.
  const g = cv.getContext('2d'); let last = null;
  const list = () => { if (!drawn.has(i)) drawn.set(i, []); return drawn.get(i); };
  function redraw() {
    const d = devicePixelRatio || 1; const r = cv.getBoundingClientRect(); if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, r.height); g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
    for (const s of drawn.get(i) || []) { g.strokeStyle = s.c; g.beginPath(); s.p.forEach(([x, y], n) => { const yy = y - stage.scrollTop; if (n) g.lineTo(x * r.width, yy); else g.moveTo(x * r.width, yy); }); g.stroke(); }
  }
  const wipe = () => { drawn.delete(i); redraw(); };
  function setPen(on) { pen = on; box.classList.toggle('pen', on); penBtn.classList.toggle('on', on); colours.hidden = !on; }
  const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, e.clientY - r.top + stage.scrollTop]; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); last = { c: ink, p: [at(e)] }; list().push(last); });
  cv.addEventListener('pointermove', (e) => { if (last) { last.p.push(at(e)); redraw(); } });
  ['pointerup', 'pointercancel'].forEach((n) => cv.addEventListener(n, () => { last = null; }));
  cv.addEventListener('wheel', (e) => { stage.scrollTop += e.deltaY; }, { passive: true });
  stage.addEventListener('scroll', redraw);

  const onKey = (e) => {
    if (e.target.matches?.('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.pp-zoom,.pp-player-back')) return;
    const k = e.key; const act = { ArrowRight: () => show(i + 1), PageDown: () => show(i + 1), ArrowLeft: () => show(i - 1), PageUp: () => show(i - 1), Home: () => show(0), End: () => show(slides.length - 1), b: () => box.classList.toggle('black'), B: () => box.classList.toggle('black'), '.': () => box.classList.toggle('black'), p: () => setPen(!pen), P: () => setPen(!pen), e: wipe, E: wipe, f: full, F: full, '+': () => zoom(0.1), '=': () => zoom(0.1), '-': () => zoom(-0.1), Escape: () => (pen ? setPen(false) : close()) }[k]
      || (k === ' ' && !e.target.closest('button,a,summary') ? () => show(i + (e.shiftKey ? -1 : 1)) : null);
    if (act) { e.preventDefault(); e.stopPropagation(); act(); }
  };
  let sx = null; stage.addEventListener('touchstart', (e) => { sx = e.touches.length === 1 && !e.target.closest('input,iframe,canvas') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  stage.addEventListener('touchend', (e) => { if (!sx) return; const dx = e.changedTouches[0].clientX - sx[0]; const dy = e.changedTouches[0].clientY - sx[1]; if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) show(i + (dx < 0 ? 1 : -1)); sx = null; });
  function close() {
    open = null; clearInterval(tick); document.removeEventListener('keydown', onKey, true); window.removeEventListener('hashchange', close); window.removeEventListener('resize', redraw); document.body.classList.remove('presenting');
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    box.remove(); onClose?.();
  }
  open = close;
  clear(stage).append(...slides.map((s) => h('div', { class: 'ps-slide', hidden: true }, s)));
  document.body.append(box); document.body.classList.add('presenting');
  document.addEventListener('keydown', onKey, true); window.addEventListener('hashchange', close); window.addEventListener('resize', redraw);
  zoom(0); show(i); box.focus(); box.requestFullscreen?.().catch(() => {});
}

// Cut a drawn course page (.pp-content) into slides: a new slide at each
// heading, and when a slide gets too long to read. The live nodes are moved,
// so quizzes, flip cards and simulators work on the slides.
export function toSlides(content, title, size = Number(localStorage.getItem('pp-slide-size')) || 1.5) {
  // Look through wrappers that only hold the page together.
  let src = content; while (src.children.length === 1 && src.firstElementChild.children.length > 1 && /^(DIV|SECTION|ARTICLE|MAIN)$/.test(src.firstElementChild.tagName) && !src.firstElementChild.className) src = src.firstElementChild;
  const cap = (innerHeight - 90) / size; const out = []; let cur = null; let used = 0; let head = '';
  const add = (name) => { cur = h('div', { class: 'pp-content ps-content' }); if (name) cur.dataset.name = name; out.push(cur); used = 0; };
  const nodes = [...src.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.nodeValue.trim()));
  // The slide is wider or narrower than the page, so heights are only a guide.
  const heights = nodes.map((n) => (n.nodeType === 1 ? n.getBoundingClientRect().height : 24));
  nodes.forEach((n, k) => {
    const isHead = n.nodeType === 1 && /^H[1-3]$/.test(n.tagName);
    if (isHead) { head = n.textContent.trim(); if (!cur || cur.childNodes.length) add(head); } else if (!cur) add(title); else if (used && used + heights[k] > cap && !(cur.childNodes.length === 1 && /^H[1-3]$/.test(cur.firstElementChild?.tagName))) add(`${head || title} (more)`);
    cur.append(n); used += heights[k];
  });
  return out.filter((s) => s.textContent.trim() || s.querySelector('img,svg,iframe,canvas'));
}
