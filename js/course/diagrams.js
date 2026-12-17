// Interactive diagrams for course pages, drawn as live SVG (no image files).
//
// A page only holds a placeholder, so it stays light and works in the
// composer and the universal style:
//   <div class="pp-dia" data-dia="motion-graphs" data-title="…" data-u="0" data-a="2"></div>
// renderDiagrams(root) turns every placeholder into a diagram with sliders.
// Colours come from the theme (accent, accent-2, ink, muted), so diagrams
// follow light / space mode and the student's accent colour.
//
// This module is self-contained (no imports) so sandboxed page frames can
// load it too.

const NS = 'http://www.w3.org/2000/svg';
const fmt = (v, d = 2) => {
  if (!Number.isFinite(v)) return '–';
  const r = Number(v.toFixed(d));
  return (Object.is(r, -0) ? 0 : r).toLocaleString('en-GB', { maximumFractionDigits: d });
};
const rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function el(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (text !== null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
function hel(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (text !== null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

// Arrow-head markers, one per colour class, made once per svg.
function defs(svg) {
  const d = el('defs', {}, svg);
  for (const c of ['a', 'b', 'c', 'ink', 'muted', 'good', 'bad']) {
    const m = el('marker', { id: `${svg.__id}-${c}`, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, d);
    el('path', { d: 'M0,0 L10,5 L0,10 z', class: `pd-fill-${c}` }, m);
  }
  return d;
}
let SEQ = 0;
function svgBox(wrap, w, h) {
  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'pd-svg', role: 'img' }, wrap);
  svg.__id = `pd${++SEQ}`;
  svg.style.maxWidth = `${Math.round(w * 1.45)}px`; svg.style.margin = '0 auto';
  defs(svg);
  return svg;
}
const arrowAttr = (svg, c) => `url(#${svg.__id}-${c})`;
function arrow(svg, g, x1, y1, x2, y2, c = 'a', extra = {}) {
  return el('line', { x1, y1, x2, y2, class: `pd-line pd-${c}`, 'marker-end': Math.hypot(x2 - x1, y2 - y1) > 4 ? arrowAttr(svg, c) : null, ...extra }, g);
}

// A graph area with axes, grid and labels. Returns scale functions.
function axes(svg, { x = 52, y = 14, w = 300, h = 190, xmin = 0, xmax = 10, ymin = 0, ymax = 10, xlabel = '', ylabel = '', xstep, ystep, grid = true } = {}) {
  const g = el('g', {}, svg);
  const X = (v) => x + ((v - xmin) / (xmax - xmin)) * w;
  const Y = (v) => y + h - ((v - ymin) / (ymax - ymin)) * h;
  const nice = (span) => { const p = 10 ** Math.floor(Math.log10(span / 5)); const m = span / 5 / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  xstep = xstep || nice(xmax - xmin); ystep = ystep || nice(ymax - ymin);
  const gg = el('g', { class: 'pd-grid' }, g);
  const dec = (s) => (s < 1 ? Math.min(3, Math.ceil(-Math.log10(s))) : 0);
  for (let v = Math.ceil(xmin / xstep) * xstep; v <= xmax + 1e-9; v += xstep) {
    if (grid) el('line', { x1: X(v), y1: y, x2: X(v), y2: y + h }, gg);
    el('text', { x: X(v), y: y + h + 14, class: 'pd-tick', 'text-anchor': 'middle' }, g, fmt(v, dec(xstep)));
  }
  for (let v = Math.ceil(ymin / ystep) * ystep; v <= ymax + 1e-9; v += ystep) {
    if (grid) el('line', { x1: x, y1: Y(v), x2: x + w, y2: Y(v) }, gg);
    el('text', { x: x - 6, y: Y(v) + 4, class: 'pd-tick', 'text-anchor': 'end' }, g, fmt(v, dec(ystep)));
  }
  const y0 = clamp(Y(0), y, y + h); const x0 = clamp(X(0), x, x + w);
  el('line', { x1: x, y1: y0, x2: x + w + 6, y2: y0, class: 'pd-axis', 'marker-end': arrowAttr(svg, 'muted') }, g);
  el('line', { x1: x0, y1: y + h, x2: x0, y2: y - 6, class: 'pd-axis', 'marker-end': arrowAttr(svg, 'muted') }, g);
  el('text', { x: x + w, y: y + h + 30, class: 'pd-label', 'text-anchor': 'end' }, g, xlabel);
  const lx = Math.max(12, x - 40);
  el('text', { x: lx, y: y + h / 2, class: 'pd-label', 'text-anchor': 'middle', transform: `rotate(-90 ${lx} ${y + h / 2})` }, g, ylabel);
  const clipId = `${svg.__id}-clip${SEQ++}`;
  const cp = el('clipPath', { id: clipId }, svg.querySelector('defs'));
  el('rect', { x, y: y - 2, width: w, height: h + 4 }, cp);
  const plotG = el('g', { 'clip-path': `url(#${clipId})` }, g);
  return { g, plotG, X, Y, x, y, w, h, xmin, xmax, ymin, ymax };
}
function pathOf(fn, a, b, X, Y, n = 120) {
  let d = '';
  for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n; const v = fn(t); d += `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; }
  return d;
}

// ---------- Controls ----------------------------------------------------------
function controls(wrap) { return hel('div', { class: 'pd-ctrls' }, wrap); }
function slider(box, { label, min, max, step = 1, value, unit = '', digits }, onInput) {
  const row = hel('label', { class: 'pd-slider' }, box);
  hel('span', { class: 'pd-sl-name' }, row, label);
  const inp = hel('input', { type: 'range', min, max, step, value }, row);
  const out = hel('output', {}, row);
  const d = digits ?? (String(step).split('.')[1] || '').length;
  const show = () => { out.textContent = `${fmt(Number(inp.value), d)}${unit ? ` ${unit}` : ''}`; };
  inp.addEventListener('input', () => { show(); onInput(Number(inp.value)); });
  show();
  return { input: inp, get value() { return Number(inp.value); }, set(v) { inp.value = v; show(); } };
}
function button(box, label, onClick, cls = '') {
  const b = hel('button', { type: 'button', class: `pd-btn ${cls}` }, box, label);
  b.addEventListener('click', onClick);
  return b;
}
function toggle(box, label, checked, onChange) {
  const row = hel('label', { class: 'pd-toggle' }, box);
  const inp = hel('input', { type: 'checkbox' }, row);
  inp.checked = !!checked;
  hel('span', {}, row, label);
  inp.addEventListener('change', () => onChange(inp.checked));
  return inp;
}
function readout(wrap) {
  const box = hel('div', { class: 'pd-read' }, wrap);
  return (pairs) => {
    clear(box);
    for (const [k, v, c] of pairs) {
      const item = hel('span', { class: `pd-chip ${c ? `pd-chip-${c}` : ''}` }, box);
      hel('b', {}, item, k); item.appendChild(document.createTextNode(` ${v}`));
    }
  };
}
function note(wrap, text) { return hel('p', { class: 'pd-note' }, wrap, text); }
// Drag a point in svg coordinates.
function draggable(svg, handle, onMove) {
  handle.classList.add('pd-handle');
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      onMove(p.x, p.y);
    };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
const num = (wrap, key, def) => { const v = parseFloat(wrap.dataset[key]); return Number.isFinite(v) ? v : def; };
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;


// Run fn(t) every frame while the diagram is on screen (stops when it is removed).
function animate(wrap, fn) {
  let raf = 0; let visible = true; let t0 = performance.now(); let paused = false; let tp = 0;
  const loop = (now) => {
    if (!wrap.isConnected) return;
    if (visible && !paused) fn(Math.max(0, (now - t0) / 1000));
    raf = requestAnimationFrame(loop);
  };
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(wrap);
  if (reduced()) { fn(0); paused = true; }
  raf = requestAnimationFrame(loop);
  return {
    toggle() { paused = !paused; if (paused) tp = performance.now(); else t0 += performance.now() - tp; return paused; },
    get paused() { return paused; },
  };
}

// Small deterministic random numbers (so a set of shots looks the same each visit until "New set").
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
function gauss(r) { let u = 0; let v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---------- Diagrams ------------------------------------------------------------
const D = {};

// 1.3 Precision and accuracy: shots at a target.
D.accuracy = (wrap) => {
  const svg = svgBox(wrap, 440, 250);
  const cx = 125; const cy = 115;
  const g = el('g', {}, svg);
  [100, 75, 50, 25].forEach((r, i) => el('circle', { cx, cy, r, class: i % 2 ? 'pd-ring2' : 'pd-ring' }, g));
  el('circle', { cx, cy, r: 4, class: 'pd-fill-ink' }, g);
  el('text', { x: cx, y: cy + 125, class: 'pd-tick', 'text-anchor': 'middle' }, g, 'centre = true value');
  const dots = el('g', {}, svg);
  const mean = el('g', {}, svg);
  const verdict = el('g', {}, svg);
  let seed = 7;
  const c = controls(wrap);
  const rand = slider(c, { label: 'Random error', min: 2, max: 40, value: num(wrap, 'random', 8) }, draw);
  const sys = slider(c, { label: 'Systematic error', min: 0, max: 60, value: num(wrap, 'systematic', 0) }, draw);
  button(c, '🎯 New set of readings', () => { seed += 11; draw(); });
  function draw() {
    clear(dots); clear(mean); clear(verdict);
    const r = rng(seed); let mx = 0; let my = 0; const n = 12;
    for (let i = 0; i < n; i++) {
      const x = cx + sys.value * 0.8 + gauss(r) * rand.value; const y = cy - sys.value * 0.6 + gauss(r) * rand.value;
      mx += x / n; my += y / n;
      el('circle', { cx: x, cy: y, r: 5, class: 'pd-dot' }, dots);
    }
    el('line', { x1: mx - 9, y1: my, x2: mx + 9, y2: my, class: 'pd-line pd-b' }, mean);
    el('line', { x1: mx, y1: my - 9, x2: mx, y2: my + 9, class: 'pd-line pd-b' }, mean);
    const precise = rand.value <= 14; const accurate = sys.value <= 12;
    const lines = [
      [precise ? '✔ Precise' : '✘ Not precise', precise ? 'good' : 'bad', precise ? 'readings close together' : 'readings spread out'],
      [accurate ? '✔ Accurate' : '✘ Not accurate', accurate ? 'good' : 'bad', accurate ? 'mean close to true value' : 'mean shifted from true value'],
    ];
    lines.forEach(([t, cl, sub], i) => {
      el('text', { x: 255, y: 70 + i * 62, class: `pd-big pd-fill-${cl}` }, verdict, t);
      el('text', { x: 255, y: 88 + i * 62, class: 'pd-tick' }, verdict, sub);
    });
    el('text', { x: 255, y: 200, class: 'pd-tick' }, verdict, '+ = mean of readings');
  }
  note(wrap, 'Random error spreads readings out (poor precision). Systematic error shifts every reading the same way (poor accuracy). Averaging only reduces random error.');
  draw();
};

// 1.3 Combining uncertainties: Q = k · x^p · y^q
D['uncertainty-calc'] = (wrap) => {
  const box = hel('div', { class: 'pd-calc' }, wrap);
  const mk = (label, val) => { const l = hel('label', {}, box); hel('span', {}, l, label); const i = hel('input', { type: 'number', step: 'any', value: val }, l); i.addEventListener('input', draw); return i; };
  const x = mk('x', num(wrap, 'x', 2.50)); const dx = mk('± Δx', num(wrap, 'dx', 0.05));
  const p = mk('power of x', num(wrap, 'p', 2));
  const y = mk('y', num(wrap, 'y', 4.0)); const dy = mk('± Δy', num(wrap, 'dy', 0.2));
  const q = mk('power of y', num(wrap, 'q', -1));
  const out = hel('div', { class: 'pd-calc-out' }, wrap);
  function draw() {
    const X = +x.value; const Y = +y.value; const P = +p.value; const Q = +q.value;
    const fx = Math.abs(+dx.value / X); const fy = Math.abs(+dy.value / Y);
    const val = X ** P * Y ** Q; const frac = Math.abs(P) * fx + Math.abs(Q) * fy;
    clear(out);
    const rows = [
      ['Formula', `Q = x${P === 1 ? '' : sup(P)} × y${Q === 1 ? '' : sup(Q)}`],
      ['% uncertainty in x', `${fmt(fx * 100, 2)} %`], ['% uncertainty in y', `${fmt(fy * 100, 2)} %`],
      ['% uncertainty in Q', `${fmt(Math.abs(P), 2)} × ${fmt(fx * 100, 2)} + ${fmt(Math.abs(Q), 2)} × ${fmt(fy * 100, 2)} = ${fmt(frac * 100, 2)} %`],
      ['Q', `${fmt(val, 4)} ± ${fmt(val * frac, 4)}`],
    ];
    rows.forEach(([k, v], i) => { const r = hel('div', { class: i === rows.length - 1 ? 'pd-calc-final' : '' }, out); hel('span', {}, r, k); hel('b', {}, r, v); });
  }
  function sup(n) { const m = { '-': '⁻', '.': '·', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }; return String(n).split('').map((c) => m[c] ?? c).join(''); }
  note(wrap, 'Multiplying or dividing: add the percentage (fractional) uncertainties. A power multiplies its percentage uncertainty. Try changing the numbers.');
  draw();
};

// 1.3 Vernier calipers: drag the sliding jaw and read the scale.
D.vernier = (wrap) => {
  const svg = svgBox(wrap, 380, 170);
  const S = 18; // px per mm on the main scale
  const ox = 40;
  const main = el('g', {}, svg);
  el('rect', { x: 20, y: 40, width: 350, height: 34, rx: 3, class: 'pd-body' }, main);
  for (let mm = 0; mm <= 18; mm++) {
    const X = ox + mm * S;
    el('line', { x1: X, y1: 74, x2: X, y2: mm % 10 === 0 ? 50 : mm % 5 === 0 ? 56 : 62, class: 'pd-scale' }, main);
    if (mm % 10 === 0) el('text', { x: X, y: 48, class: 'pd-tick', 'text-anchor': 'middle' }, main, `${mm / 10} cm`);
  }
  el('text', { x: 360, y: 34, class: 'pd-tick', 'text-anchor': 'end' }, main, 'main scale (mm)');
  const slideG = el('g', {}, svg);
  let read = num(wrap, 'reading', 3.4); // mm
  const c = controls(wrap);
  const sl = slider(c, { label: 'Move the jaw', min: 0, max: 8, step: 0.1, value: read, unit: 'mm' }, (v) => { read = v; draw(); });
  const showRead = toggle(c, 'Show the answer', false, draw);
  const out = readout(wrap);
  function draw() {
    clear(slideG);
    sl.input.nextElementSibling.style.visibility = showRead.checked ? '' : 'hidden';
    const zero = ox + read * S;
    el('rect', { x: zero - 6, y: 74, width: 10 * 0.9 * S + 12, height: 36, rx: 3, class: 'pd-body2' }, slideG);
    for (let i = 0; i <= 10; i++) {
      const X = zero + i * 0.9 * S;
      el('line', { x1: X, y1: 74, x2: X, y2: i % 5 === 0 ? 92 : 86, class: 'pd-scale pd-b' }, slideG);
      if (i % 5 === 0) el('text', { x: X, y: 104, class: 'pd-tick', 'text-anchor': 'middle' }, slideG, String(i));
    }
    el('text', { x: zero + 5 * 0.9 * S, y: 128, class: 'pd-tick', 'text-anchor': 'middle' }, slideG, 'vernier scale: 10 divisions = 9 mm');
    // coinciding line
    const k = Math.round((read - Math.floor(read + 1e-9)) * 10) % 10;
    if (showRead.checked) {
      const X = zero + k * 0.9 * S;
      el('line', { x1: X, y1: 60, x2: X, y2: 96, class: 'pd-line pd-c' }, slideG);
      el('line', { x1: zero, y1: 140, x2: zero, y2: 74, class: 'pd-line pd-a', 'stroke-dasharray': '3 3' }, slideG);
    }
    out(showRead.checked ? [['Main scale (before vernier 0)', `${Math.floor(read + 1e-9)} mm`], ['Vernier line that lines up', `${k} → 0.${k} mm`, 'c'], ['Reading', `${fmt(Math.floor(read + 1e-9) + k / 10, 1)} mm`, 'a']]
      : [['Your turn', 'read the gap to 0.1 mm, then tick "Show the answer"']]);
  }
  note(wrap, 'Read the main scale just before the vernier zero, then find the vernier line that lines up exactly with a main-scale line. Resolution = 0.1 mm.');
  draw();
};

// 1.4 Adding (or subtracting) two vectors: drag the arrow heads.
D['vector-add'] = (wrap) => {
  const sub = wrap.dataset.mode === 'subtract';
  const svg = svgBox(wrap, 380, 260);
  const O = { x: 60, y: 200 }; const unit = 20; // px per unit
  const gridG = el('g', { class: 'pd-grid' }, svg);
  for (let x = 0; x <= 380; x += unit) el('line', { x1: x, y1: 0, x2: x, y2: 260 }, gridG);
  for (let y = 0; y <= 260; y += unit) el('line', { x1: 0, y1: y, x2: 380, y2: y }, gridG);
  let A = { x: num(wrap, 'ax', 6), y: num(wrap, 'ay', 2) }; let B = { x: num(wrap, 'bx', 2), y: num(wrap, 'by', 5) };
  const g = el('g', {}, svg);
  const hA = el('circle', { r: 9, class: 'pd-grab pd-grab-a' }, svg); const hB = el('circle', { r: 9, class: 'pd-grab pd-grab-b' }, svg);
  const out = readout(wrap);
  const P = (v, o = O) => ({ x: o.x + v.x * unit, y: o.y - v.y * unit });
  function draw() {
    clear(g);
    const a = P(A); const Bv = sub ? { x: -B.x, y: -B.y } : B; const tip = P(Bv, a);
    const R = { x: A.x + Bv.x, y: A.y + Bv.y };
    const b0 = P(B); // B drawn from origin (faint) for dragging
    arrow(svg, g, O.x, O.y, b0.x, b0.y, 'b', { 'stroke-dasharray': sub ? '5 4' : null, opacity: 0.45 });
    arrow(svg, g, O.x, O.y, a.x, a.y, 'a');
    arrow(svg, g, a.x, a.y, tip.x, tip.y, 'b');
    arrow(svg, g, O.x, O.y, tip.x, tip.y, 'c', { class: 'pd-line pd-c pd-thick' });
    el('text', { x: (O.x + a.x) / 2 - 8, y: (O.y + a.y) / 2 + 18, class: 'pd-label pd-fill-a' }, g, 'A');
    el('text', { x: (a.x + tip.x) / 2 + 8, y: (a.y + tip.y) / 2, class: 'pd-label pd-fill-b' }, g, sub ? '−B' : 'B');
    el('text', { x: (O.x + tip.x) / 2 - 22, y: (O.y + tip.y) / 2 - 6, class: 'pd-label pd-fill-c' }, g, sub ? 'A − B' : 'A + B');
    hA.setAttribute('cx', a.x); hA.setAttribute('cy', a.y); hB.setAttribute('cx', b0.x); hB.setAttribute('cy', b0.y);
    const mag = Math.hypot(R.x, R.y); const ang = (Math.atan2(R.y, R.x) * 180) / Math.PI;
    out([['A', `${fmt(Math.hypot(A.x, A.y), 1)} units`, 'a'], ['B', `${fmt(Math.hypot(B.x, B.y), 1)} units`, 'b'], [sub ? '|A − B|' : '|A + B|', `${fmt(mag, 2)} units`, 'c'], ['angle', `${fmt(ang, 1)}° above +x`, 'c']]);
  }
  const snap = (px, py) => ({ x: clamp(Math.round((px - O.x) / unit * 2) / 2, -3, 15), y: clamp(Math.round((O.y - py) / unit * 2) / 2, -2, 9.5) });
  draggable(svg, hA, (x, y) => { A = snap(x, y); draw(); });
  draggable(svg, hB, (x, y) => { B = snap(x, y); draw(); });
  note(wrap, sub ? 'Drag the dots. To subtract B, reverse it (−B) and add it tip-to-tail to A.' : 'Drag the two dots. Vectors add tip-to-tail: the resultant joins the start of A to the end of B.');
  draw();
};

// 1.4 Resolving a vector into two perpendicular components.
D.resolve = (wrap) => {
  const svg = svgBox(wrap, 380, 250);
  const O = { x: 70, y: 210 };
  const g = el('g', {}, svg);
  const c = controls(wrap);
  const F = slider(c, { label: 'Size F', min: 10, max: 100, value: num(wrap, 'f', 60), unit: 'N' }, draw);
  const th = slider(c, { label: 'Angle θ', min: 0, max: 90, value: num(wrap, 'angle', 35), unit: '°' }, draw);
  const out = readout(wrap);
  function draw() {
    clear(g);
    const k = 2.4; const t = rad(th.value);
    const fx = F.value * Math.cos(t); const fy = F.value * Math.sin(t);
    const X = O.x + fx * k; const Y = O.y - fy * k;
    el('line', { x1: 20, y1: O.y, x2: 370, y2: O.y, class: 'pd-axis' }, g);
    el('line', { x1: O.x, y1: 240, x2: O.x, y2: 10, class: 'pd-axis' }, g);
    el('line', { x1: X, y1: Y, x2: X, y2: O.y, class: 'pd-line pd-muted', 'stroke-dasharray': '4 4' }, g);
    el('line', { x1: X, y1: Y, x2: O.x, y2: Y, class: 'pd-line pd-muted', 'stroke-dasharray': '4 4' }, g);
    arrow(svg, g, O.x, O.y, O.x + fx * k, O.y, 'a', { class: 'pd-line pd-a pd-thick' });
    arrow(svg, g, O.x, O.y, O.x, O.y - fy * k, 'b', { class: 'pd-line pd-b pd-thick' });
    arrow(svg, g, O.x, O.y, X, Y, 'c', { class: 'pd-line pd-c pd-thick' });
    const r = 34; el('path', { d: `M${O.x + r},${O.y} A${r},${r} 0 0 0 ${O.x + r * Math.cos(t)},${O.y - r * Math.sin(t)}`, class: 'pd-line pd-ink', fill: 'none' }, g);
    el('text', { x: O.x + 40 * Math.cos(t / 2) + 4, y: O.y - 40 * Math.sin(t / 2) + 4, class: 'pd-label' }, g, 'θ');
    el('text', { x: O.x + fx * k / 2, y: O.y + 20, class: 'pd-label pd-fill-a', 'text-anchor': 'middle' }, g, 'F cos θ');
    el('text', { x: O.x - 8, y: O.y - fy * k / 2, class: 'pd-label pd-fill-b', 'text-anchor': 'end' }, g, 'F sin θ');
    el('text', { x: X + 8, y: Y - 6, class: 'pd-label pd-fill-c' }, g, 'F');
    out([['Horizontal F cos θ', `${fmt(fx, 1)} N`, 'a'], ['Vertical F sin θ', `${fmt(fy, 1)} N`, 'b'], ['Check √(Fx² + Fy²)', `${fmt(Math.hypot(fx, fy), 1)} N`, 'c']]);
  }
  note(wrap, 'The component next to the angle uses cos θ; the component opposite the angle uses sin θ.');
  draw();
};

// 2.1 Displacement–time and velocity–time graphs for uniform acceleration.
D['motion-graphs'] = (wrap) => {
  const T = num(wrap, 'tmax', 10);
  const svg = svgBox(wrap, 720, 250);
  const c = controls(wrap);
  const u = slider(c, { label: 'Initial velocity u', min: -10, max: 10, step: 0.5, value: num(wrap, 'u', 2), unit: 'm s⁻¹' }, draw);
  const a = slider(c, { label: 'Acceleration a', min: -3, max: 3, step: 0.1, value: num(wrap, 'a', 1), unit: 'm s⁻²' }, draw);
  const t = slider(c, { label: 'Time t', min: 0, max: T, step: 0.1, value: num(wrap, 't', 4), unit: 's' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function draw() {
    clear(layer);
    const s = (x) => u.value * x + 0.5 * a.value * x * x; const v = (x) => u.value + a.value * x;
    let smax = 0; let smin = 0; for (let i = 0; i <= 50; i++) { const vv = s((T * i) / 50); smax = Math.max(smax, vv); smin = Math.min(smin, vv); }
    const span = Math.max(10, smax - smin); smax += span * 0.08; smin -= smin < 0 ? span * 0.08 : 0;
    const vmax = Math.max(4, Math.abs(u.value) + Math.abs(a.value) * T);
    const g1 = el('g', {}, layer); const g2 = el('g', { transform: 'translate(360,0)' }, layer);
    const A1 = axes(svgProxy(svg, g1), { xmin: 0, xmax: T, ymin: smin, ymax: smax, xlabel: 't / s', ylabel: 's / m', w: 280 });
    const A2 = axes(svgProxy(svg, g2), { xmin: 0, xmax: T, ymin: -vmax, ymax: vmax, xlabel: 't / s', ylabel: 'v / m s⁻¹', w: 280 });
    // area under v-t from 0 to t
    let d = `M${A2.X(0)},${A2.Y(0)}`; for (let i = 0; i <= 60; i++) { const x = (t.value * i) / 60; d += `L${A2.X(x)},${A2.Y(v(x))}`; } d += `L${A2.X(t.value)},${A2.Y(0)}Z`;
    el('path', { d, class: 'pd-area' }, A2.plotG);
    el('path', { d: pathOf(s, 0, T, A1.X, A1.Y), class: 'pd-curve pd-a' }, A1.plotG);
    el('path', { d: pathOf(v, 0, T, A2.X, A2.Y, 2), class: 'pd-curve pd-b' }, A2.plotG);
    // tangent on s-t at t: gradient = v
    const t0 = t.value; const s0 = s(t0); const g0 = v(t0); const dt = T * 0.18;
    el('line', { x1: A1.X(t0 - dt), y1: A1.Y(s0 - g0 * dt), x2: A1.X(t0 + dt), y2: A1.Y(s0 + g0 * dt), class: 'pd-line pd-c pd-thick' }, A1.plotG);
    el('circle', { cx: A1.X(t0), cy: A1.Y(s0), r: 5, class: 'pd-fill-c' }, A1.plotG);
    el('circle', { cx: A2.X(t0), cy: A2.Y(g0), r: 5, class: 'pd-fill-c' }, A2.plotG);
    el('text', { x: A1.x + 8, y: A1.y + 14, class: 'pd-tick pd-fill-c' }, g1, 'gradient of tangent = velocity');
    el('text', { x: A2.x + 8, y: A2.y + 14, class: 'pd-tick pd-fill-a' }, g2, 'shaded area = displacement');
    out([['velocity v = u + at', `${fmt(g0, 2)} m s⁻¹`, 'c'], ['displacement s = ut + ½at²', `${fmt(s0, 2)} m`, 'a'], ['gradient of v–t = a', `${fmt(a.value, 1)} m s⁻²`, 'b']]);
  }
  note(wrap, 'Move the time slider: the tangent gradient on the s–t graph equals the velocity, and the shaded area under the v–t graph equals the displacement. Area below the time axis counts as negative displacement.');
  draw();
};
// axes() needs the svg (for defs/markers) but should draw into a group.
function svgProxy(svg, g) {
  return new Proxy(svg, {
    get(target, prop) {
      if (prop === 'appendChild') return (n) => g.appendChild(n);
      const v = target[prop];
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

// 2.1 Projectile: uniform horizontal velocity + uniform vertical acceleration.
D.projectile = (wrap) => {
  const W = 720; const H = 300;
  const svg = svgBox(wrap, W, H);
  const gnd = 262; const left = 50; const g = 9.81;
  const c = controls(wrap);
  const sp = slider(c, { label: 'Launch speed', min: 5, max: 30, step: 0.5, value: num(wrap, 'speed', 18), unit: 'm s⁻¹' }, reset);
  const an = slider(c, { label: 'Launch angle', min: 0, max: 90, value: num(wrap, 'angle', 40), unit: '°' }, reset);
  const ht = slider(c, { label: 'Launch height', min: 0, max: 20, step: 0.5, value: num(wrap, 'height', 0), unit: 'm' }, reset);
  const play = button(c, '▶ Launch', () => (running ? stop() : start()), 'pd-primary');
  const showComp = toggle(c, 'Show velocity components', true, () => frame(tNow));
  const out = readout(wrap);
  const scene = el('g', {}, svg); const live = el('g', {}, svg);
  let k = 1; let tf = 0; let tNow = 0; let running = false; let raf = 0; let last = 0;
  function params() {
    const u = sp.value; const th = rad(an.value); const h0 = ht.value;
    const ux = u * Math.cos(th); const uy = u * Math.sin(th);
    tf = (uy + Math.sqrt(uy * uy + 2 * g * h0)) / g;
    return { u, ux, uy, h0, R: ux * tf, Hmax: h0 + (uy * uy) / (2 * g) };
  }
  function reset() { stop(); tNow = 0; drawScene(); frame(0); }
  function drawScene() {
    clear(scene);
    const p = params();
    k = Math.min((W - left - 30) / Math.max(p.R, 10), (gnd - 30) / Math.max(p.Hmax, 5), 22);
    el('line', { x1: 0, y1: gnd, x2: W, y2: gnd, class: 'pd-ground' }, scene);
    for (let m = 0; m * k < W - left; m += k > 12 ? 5 : 10) { el('line', { x1: left + m * k, y1: gnd, x2: left + m * k, y2: gnd + 6, class: 'pd-axis' }, scene); el('text', { x: left + m * k, y: gnd + 20, class: 'pd-tick', 'text-anchor': 'middle' }, scene, `${m} m`); }
    if (p.h0 > 0) el('rect', { x: left - 16, y: gnd - p.h0 * k, width: 16, height: p.h0 * k, class: 'pd-body' }, scene);
    const X = (t) => left + p.ux * t * k; const Y = (t) => gnd - (p.h0 + p.uy * t - 0.5 * g * t * t) * k;
    let d = ''; for (let i = 0; i <= 80; i++) { const t = (tf * i) / 80; d += `${i ? 'L' : 'M'}${X(t)},${Y(t)}`; }
    el('path', { d, class: 'pd-curve pd-muted', 'stroke-dasharray': '5 5' }, scene);
    const tp = p.uy / g;
    if (tp > 0 && tp < tf) { el('line', { x1: X(tp), y1: Y(tp), x2: X(tp), y2: gnd, class: 'pd-line pd-muted', 'stroke-dasharray': '2 4' }, scene); el('text', { x: X(tp) + 6, y: Y(tp) - 8, class: 'pd-tick' }, scene, `max height ${fmt(p.Hmax, 1)} m`); }
    out([['time of flight', `${fmt(tf, 2)} s`], ['range', `${fmt(p.R, 1)} m`, 'a'], ['max height', `${fmt(p.Hmax, 1)} m`, 'b'], ['horizontal velocity (constant)', `${fmt(p.ux, 2)} m s⁻¹`, 'c']]);
  }
  function frame(t) {
    clear(live);
    const p = params();
    const x = p.ux * t; const y = p.h0 + p.uy * t - 0.5 * g * t * t; const vy = p.uy - g * t;
    const X = left + x * k; const Y = gnd - y * k;
    // ghost dots each 0.25 s: equal horizontal spacing
    for (let s = 0; s <= t + 1e-9; s += Math.max(tf / 12, 0.1)) { el('circle', { cx: left + p.ux * s * k, cy: gnd - (p.h0 + p.uy * s - 0.5 * g * s * s) * k, r: 3, class: 'pd-fill-muted' }, live); }
    if (showComp.checked) {
      const vk = 4;
      arrow(svg, live, X, Y, X + p.ux * vk, Y, 'c', { class: 'pd-line pd-c pd-thick' });
      arrow(svg, live, X, Y, X, Y - vy * vk, 'b', { class: 'pd-line pd-b pd-thick' });
    }
    el('circle', { cx: X, cy: Y, r: 8, class: 'pd-ball' }, live);
    el('text', { x: W - 10, y: 22, class: 'pd-tick', 'text-anchor': 'end' }, live, `t = ${fmt(t, 2)} s   vₓ = ${fmt(p.ux, 1)} m s⁻¹   vᵧ = ${fmt(vy, 1)} m s⁻¹`);
  }
  function start() {
    if (tNow >= tf) tNow = 0;
    running = true; play.textContent = '⏸ Pause'; last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      tNow = Math.min(tf, tNow + dt * (reduced() ? 4 : 1));
      frame(tNow);
      if (tNow < tf && running && wrap.isConnected) raf = requestAnimationFrame(step); else stop();
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { running = false; cancelAnimationFrame(raf); play.textContent = tNow > 0 && tNow < tf ? '▶ Resume' : '▶ Launch'; }
  note(wrap, 'The horizontal arrow never changes (no horizontal force, air resistance ignored). The vertical arrow shrinks, reverses and grows: vertical acceleration is g = 9.81 m s⁻² downwards all the time.');
  reset();
};

// 2.1 Measuring g: object falls through two light gates (or from rest, s = ½gt²).
D['free-fall'] = (wrap) => {
  const svg = svgBox(wrap, 720, 280);
  const c = controls(wrap);
  const hS = slider(c, { label: 'Drop height h', min: 0.2, max: 1.6, step: 0.1, value: num(wrap, 'h', 0.8), unit: 'm' }, draw);
  const rt = toggle(c, 'Add 0.02 s reaction delay (stopwatch by hand)', false, draw);
  const out = readout(wrap);
  const pts = []; const g = 9.81;
  const tbl = el('g', {}, svg); const graph = el('g', { transform: 'translate(300,0)' }, svg);
  button(c, '➕ Record this reading', () => { pts.push([tOf(hS.value) ** 2, hS.value]); draw(); });
  button(c, '↺ Clear', () => { pts.length = 0; draw(); });
  const tOf = (h) => Math.sqrt((2 * h) / g) + (rt.checked ? 0.02 : 0);
  function draw() {
    clear(tbl); clear(graph);
    // apparatus
    const top = 30; const scale = 140; const hgt = hS.value * scale;
    el('rect', { x: 40, y: top - 14, width: 90, height: 10, class: 'pd-body' }, tbl);
    el('text', { x: 140, y: top - 6, class: 'pd-tick' }, tbl, 'electromagnet');
    el('circle', { cx: 85, cy: top + 6, r: 9, class: 'pd-ball' }, tbl);
    el('rect', { x: 40, y: top + 18 + hgt, width: 90, height: 8, class: 'pd-body2' }, tbl);
    el('text', { x: 140, y: top + 26 + hgt, class: 'pd-tick' }, tbl, 'trapdoor (stops timer)');
    el('line', { x1: 30, y1: top + 15, x2: 30, y2: top + 18 + hgt, class: 'pd-line pd-a', 'marker-end': arrowAttr(svg, 'a'), 'marker-start': arrowAttr(svg, 'a') }, tbl);
    el('text', { x: 24, y: top + 18 + hgt / 2, class: 'pd-label pd-fill-a', 'text-anchor': 'end' }, tbl, 'h');
    el('text', { x: 140, y: top + 18 + hgt / 2, class: 'pd-tick' }, tbl, `t = ${fmt(tOf(hS.value), 3)} s`);
    const A = axes(svgProxy(svg, graph), { xmin: 0, xmax: 0.4, ymin: 0, ymax: 2, xlabel: 't² / s²', ylabel: 'h / m', w: 350, h: 220, x: 60 });
    pts.forEach(([x, y]) => el('circle', { cx: A.X(x), cy: A.Y(y), r: 5, class: 'pd-fill-a' }, A.plotG));
    let res = [['readings', `${pts.length}`]];
    if (pts.length >= 2) {
      const n = pts.length; const sx = pts.reduce((s, p) => s + p[0], 0); const sy = pts.reduce((s, p) => s + p[1], 0);
      const sxx = pts.reduce((s, p) => s + p[0] * p[0], 0); const sxy = pts.reduce((s, p) => s + p[0] * p[1], 0);
      const m = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1); const b = (sy - m * sx) / n;
      el('line', { x1: A.X(0), y1: A.Y(b), x2: A.X(0.4), y2: A.Y(b + m * 0.4), class: 'pd-line pd-b' }, A.plotG);
      res = [['gradient = g/2', `${fmt(m, 2)} m s⁻²`, 'b'], ['g = 2 × gradient', `${fmt(2 * m, 2)} m s⁻²`, 'a'], ['y-intercept', `${fmt(b, 3)} m`, 'c']];
    }
    out(res);
  }
  note(wrap, 'From rest, h = ½gt², so a graph of h against t² is a straight line through the origin with gradient g/2. Record readings at several heights, then switch on the reaction delay to see a systematic error: the line no longer passes through the origin, but the gradient barely changes.');
  draw();
};


// 3.2 Falling with air resistance: drag = k v², terminal velocity.
D['terminal-velocity'] = (wrap) => {
  const svg = svgBox(wrap, 720, 270);
  const c = controls(wrap);
  const mS = slider(c, { label: 'Mass m', min: 0.5, max: 10, step: 0.5, value: num(wrap, 'm', 2), unit: 'kg' }, draw);
  const kS = slider(c, { label: 'Drag constant k', min: 0.02, max: 0.5, step: 0.01, value: num(wrap, 'k', 0.1), unit: 'kg m⁻¹' }, draw);
  const tS = slider(c, { label: 'Time t', min: 0, max: 10, step: 0.1, value: num(wrap, 't', 1.5), unit: 's' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg); const g = 9.81;
  function draw() {
    clear(layer);
    const m = mS.value; const k = kS.value; const vt = Math.sqrt((m * g) / k);
    const v = (t) => vt * Math.tanh((g * t) / vt);
    const g1 = el('g', {}, layer); const g2 = el('g', { transform: 'translate(430,0)' }, layer);
    const A = axes(svgProxy(svg, g1), { xmin: 0, xmax: 10, ymin: 0, ymax: 50, xlabel: 't / s', ylabel: 'v / m s⁻¹', w: 320, h: 200 });
    el('line', { x1: A.X(0), y1: A.Y(vt), x2: A.X(10), y2: A.Y(vt), class: 'pd-line pd-muted', 'stroke-dasharray': '5 5' }, A.plotG);
    el('path', { d: pathOf((t) => g * t, 0, 10, A.X, A.Y, 2), class: 'pd-line pd-muted', opacity: 0.6 }, A.plotG);
    el('path', { d: pathOf(v, 0, 10, A.X, A.Y), class: 'pd-curve pd-a' }, A.plotG);
    const t0 = tS.value; const v0 = v(t0); const D0 = k * v0 * v0; const W = m * g; const a0 = (W - D0) / m;
    el('circle', { cx: A.X(t0), cy: A.Y(v0), r: 5, class: 'pd-fill-c' }, A.plotG);
    if (vt < 50) el('text', { x: A.X(9.8), y: A.Y(vt) - 6, class: 'pd-tick', 'text-anchor': 'end' }, A.plotG, `terminal velocity ${fmt(vt, 1)} m s⁻¹`);
    el('text', { x: A.X(0.6), y: A.Y(46), class: 'pd-tick' }, A.plotG, 'grey: no air resistance');
    // free-body diagram
    const cx = 140; const cy = 130; const sc = 90 / Math.max(W, 1);
    el('circle', { cx, cy, r: 20, class: 'pd-ball' }, g2);
    arrow(svg, g2, cx, cy + 20, cx, cy + 20 + W * sc, 'b', { class: 'pd-line pd-b pd-thick' });
    if (D0 * sc > 3) arrow(svg, g2, cx, cy - 20, cx, cy - 20 - D0 * sc, 'a', { class: 'pd-line pd-a pd-thick' });
    el('text', { x: cx + 14, y: cy + 30 + W * sc / 2, class: 'pd-label pd-fill-b' }, g2, `weight ${fmt(W, 1)} N`);
    el('text', { x: cx + 14, y: cy - 24 - D0 * sc / 2, class: 'pd-label pd-fill-a' }, g2, `drag ${fmt(D0, 1)} N`);
    out([['velocity', `${fmt(v0, 1)} m s⁻¹`, 'c'], ['resultant force', `${fmt(W - D0, 1)} N`], ['acceleration', `${fmt(a0, 2)} m s⁻²`, 'b'], ['terminal velocity √(mg/k)', `${fmt(vt, 1)} m s⁻¹`, 'a']]);
  }
  note(wrap, 'Drag grows with speed, so the resultant force and the acceleration (the gradient of the v–t graph) fall until drag equals weight. Then the acceleration is zero and the object falls at terminal velocity. A heavier object needs more drag, so its terminal velocity is higher.');
  draw();
};

// 3.3 One-dimensional collision of two trolleys.
D.collision = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 200);
  const c = controls(wrap);
  const m1 = slider(c, { label: 'Mass of A', min: 0.5, max: 5, step: 0.5, value: num(wrap, 'm1', 2), unit: 'kg' }, reset);
  const m2 = slider(c, { label: 'Mass of B', min: 0.5, max: 5, step: 0.5, value: num(wrap, 'm2', 1), unit: 'kg' }, reset);
  const u1 = slider(c, { label: 'Velocity of A', min: -4, max: 4, step: 0.5, value: num(wrap, 'u1', 3), unit: 'm s⁻¹' }, reset);
  const u2 = slider(c, { label: 'Velocity of B', min: -4, max: 4, step: 0.5, value: num(wrap, 'u2', -1), unit: 'm s⁻¹' }, reset);
  const e = slider(c, { label: 'Bounciness (0 = stick, 1 = elastic)', min: 0, max: 1, step: 0.1, value: num(wrap, 'e', 1) }, reset);
  const play = button(c, '▶ Collide', () => (running ? stop() : start()), 'pd-primary');
  const out = readout(wrap);
  const scene = el('g', {}, svg); const live = el('g', {}, svg);
  el('line', { x1: 0, y1: 150, x2: W, y2: 150, class: 'pd-ground' }, scene);
  let x1; let x2; let v1; let v2; let hit; let running = false; let raf = 0; let last = 0; let t = 0;
  const px = 40; // pixels per metre
  const size = (m) => 26 + m * 8;
  function after() {
    const M1 = m1.value; const M2 = m2.value; const a = u1.value; const b = u2.value; const E = e.value;
    const v1f = (M1 * a + M2 * b - M2 * E * (a - b)) / (M1 + M2);
    const v2f = (M1 * a + M2 * b + M1 * E * (a - b)) / (M1 + M2);
    return { v1f, v2f };
  }
  function reset() { stop(); t = 0; x1 = 4; x2 = 12; v1 = u1.value; v2 = u2.value; hit = false; frame(); summary(); }
  function summary() {
    const M1 = m1.value; const M2 = m2.value; const { v1f, v2f } = after();
    const p0 = M1 * u1.value + M2 * u2.value; const pf = M1 * v1f + M2 * v2f;
    const k0 = 0.5 * M1 * u1.value ** 2 + 0.5 * M2 * u2.value ** 2; const kf = 0.5 * M1 * v1f ** 2 + 0.5 * M2 * v2f ** 2;
    const approaching = u1.value > u2.value;
    out(approaching ? [
      ['after: A', `${fmt(v1f, 2)} m s⁻¹`, 'a'], ['B', `${fmt(v2f, 2)} m s⁻¹`, 'b'],
      ['total momentum before → after', `${fmt(p0, 2)} → ${fmt(pf, 2)} kg m s⁻¹`, 'c'],
      ['total KE before → after', `${fmt(k0, 2)} → ${fmt(kf, 2)} J`],
      ['speed of approach → separation', `${fmt(u1.value - u2.value, 2)} → ${fmt(v2f - v1f, 2)} m s⁻¹`],
    ] : [['', 'A must move faster to the right than B for them to collide']]);
  }
  function frame() {
    clear(live);
    const s1 = size(m1.value); const s2 = size(m2.value);
    const X1 = x1 * px; const X2 = x2 * px;
    el('rect', { x: X1 - s1, y: 150 - s1 * 0.7, width: s1, height: s1 * 0.7, rx: 5, class: 'pd-body2', style: 'stroke:var(--pa);fill:color-mix(in srgb,var(--pa) 30%,transparent)' }, live);
    el('rect', { x: X2, y: 150 - s2 * 0.7, width: s2, height: s2 * 0.7, rx: 5, class: 'pd-body2' }, live);
    el('text', { x: X1 - s1 / 2, y: 150 - s1 * 0.35 + 5, class: 'pd-label', 'text-anchor': 'middle' }, live, 'A');
    el('text', { x: X2 + s2 / 2, y: 150 - s2 * 0.35 + 5, class: 'pd-label', 'text-anchor': 'middle' }, live, 'B');
    const ak = 22;
    if (Math.abs(v1) > 0.01) arrow(svg, live, X1 - s1 / 2, 40, X1 - s1 / 2 + v1 * ak, 40, 'a', { class: 'pd-line pd-a pd-thick' });
    if (Math.abs(v2) > 0.01) arrow(svg, live, X2 + s2 / 2, 62, X2 + s2 / 2 + v2 * ak, 62, 'b', { class: 'pd-line pd-b pd-thick' });
    el('text', { x: 10, y: 190, class: 'pd-tick' }, live, `momentum: A ${fmt(m1.value * v1, 2)}  B ${fmt(m2.value * v2, 2)}  total ${fmt(m1.value * v1 + m2.value * v2, 2)} kg m s⁻¹`);
  }
  function start() {
    if (u1.value <= u2.value) return;
    if (t > 0) reset();
    running = true; play.textContent = '⏸ Pause'; last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.04, (now - last) / 1000); last = now; t += dt;
      x1 += v1 * dt; x2 += v2 * dt;
      if (!hit && x1 >= x2) { const { v1f, v2f } = after(); v1 = v1f; v2 = v2f; hit = true; x1 = x2; }
      if (hit && e.value === 0) x1 = x2;
      frame();
      const offscreen = (x2 * px > W + 80 || x2 * px < -80) && (x1 * px > W + 80 || x1 * px < -80);
      if (running && !offscreen && t < 8 && wrap.isConnected) raf = requestAnimationFrame(step); else stop();
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { running = false; cancelAnimationFrame(raf); play.textContent = '▶ Collide'; }
  note(wrap, 'Total momentum is the same before and after every collision. Kinetic energy is only conserved when the collision is perfectly elastic (bounciness 1): then the relative speed of approach equals the relative speed of separation.');
  reset();
};


// 4.1/4.2 Principle of moments: a beam balanced on a central pivot.
D.moments = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 250);
  const c = controls(wrap);
  const m1 = slider(c, { label: 'Left load', min: 1, max: 10, step: 1, value: num(wrap, 'w1', 4), unit: 'N' }, draw);
  const d1 = slider(c, { label: 'Left distance', min: 0.1, max: 1, step: 0.05, value: num(wrap, 'd1', 0.6), unit: 'm' }, draw);
  const m2 = slider(c, { label: 'Right load', min: 1, max: 10, step: 1, value: num(wrap, 'w2', 6), unit: 'N' }, draw);
  const d2 = slider(c, { label: 'Right distance', min: 0.1, max: 1, step: 0.05, value: num(wrap, 'd2', 0.3), unit: 'm' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const cx = W / 2; const py = 150; const L = 300; // px per metre
  function draw() {
    clear(layer);
    const acw = m1.value * d1.value; const cw = m2.value * d2.value; const net = cw - acw;
    const ang = clamp(net * 4, -12, 12);
    el('polygon', { points: `${cx},${py} ${cx - 22},${py + 46} ${cx + 22},${py + 46}`, class: 'pd-body' }, layer);
    el('line', { x1: 40, y1: py + 46, x2: W - 40, y2: py + 46, class: 'pd-ground' }, layer);
    const g = el('g', { transform: `rotate(${fmt(ang, 2).replace(/,/g, '')} ${cx} ${py})`, style: 'transition:transform .4s' }, layer);
    el('rect', { x: cx - L * 1.05, y: py - 8, width: L * 2.1, height: 8, rx: 3, class: 'pd-body2' }, g);
    for (let m = -1; m <= 1.001; m += 0.1) el('line', { x1: cx + m * L, y1: py - 8, x2: cx + m * L, y2: py - (Math.abs(Math.round(m * 10)) % 5 === 0 ? 16 : 12), class: 'pd-scale' }, g);
    const load = (x, w, cls) => {
      const hgt = 14 + w * 3;
      el('rect', { x: x - 13, y: py - 8 - hgt, width: 26, height: hgt, rx: 3, class: 'pd-body', style: `stroke:var(--p${cls})` }, g);
      arrow(svg, g, x, py, x, py + 18 + w * 6, cls, { class: `pd-line pd-${cls} pd-thick` });
      el('text', { x, y: py - 14 - hgt, class: `pd-label pd-fill-${cls}`, 'text-anchor': 'middle' }, g, `${w} N`);
    };
    load(cx - d1.value * L, m1.value, 'a'); load(cx + d2.value * L, m2.value, 'b');
    el('circle', { cx, cy: py, r: 4, class: 'pd-fill-ink' }, layer);
    const verdict = Math.abs(net) < 1e-9 ? 'balanced: moments are equal' : net > 0 ? 'turns clockwise' : 'turns anticlockwise';
    el('text', { x: cx, y: 30, class: `pd-big ${Math.abs(net) < 1e-9 ? 'pd-fill-good' : 'pd-fill-c'}`, 'text-anchor': 'middle' }, layer, verdict);
    out([['anticlockwise moment', `${m1.value} × ${fmt(d1.value, 2)} = ${fmt(acw, 2)} N m`, 'a'], ['clockwise moment', `${m2.value} × ${fmt(d2.value, 2)} = ${fmt(cw, 2)} N m`, 'b'], ['resultant moment', `${fmt(Math.abs(net), 2)} N m`, 'c']]);
  }
  note(wrap, 'Moment = force × perpendicular distance from the pivot. The beam balances when the sum of clockwise moments equals the sum of anticlockwise moments. Try 4 N at 0.6 m against 6 N at 0.4 m.');
  draw();
};

// 4.3 Pressure in a liquid and upthrust on a submerged block.
D.upthrust = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 290);
  const c = controls(wrap);
  const dS = slider(c, { label: 'Depth of top face', min: 0.1, max: 1.2, step: 0.05, value: num(wrap, 'depth', 0.4), unit: 'm' }, draw);
  const rS = slider(c, { label: 'Liquid density', min: 700, max: 1400, step: 50, value: num(wrap, 'rho', 1000), unit: 'kg m⁻³' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const top = 40; const k = 170; const hB = 0.4; const wB = 0.5; const A = wB * wB; const g = 9.81; const x0 = 120;
  function draw() {
    clear(layer);
    const rho = rS.value; const d = dS.value;
    el('rect', { x: 60, y: top, width: 330, height: 1.75 * k, class: 'pd-area', style: `opacity:${0.35 + (rho - 700) / 1600}` }, layer);
    el('line', { x1: 60, y1: top, x2: 390, y2: top, class: 'pd-line pd-a' }, layer);
    el('text', { x: 66, y: top - 8, class: 'pd-tick' }, layer, 'surface');
    const yT = top + d * k; const yB = yT + hB * k; const X = x0 + 40;
    el('rect', { x: X, y: yT, width: wB * k * 1.2, height: hB * k, rx: 4, class: 'pd-body' }, layer);
    const pT = rho * g * d; const pB = rho * g * (d + hB);
    const sc = 0.004;
    for (let i = 0; i < 4; i++) {
      const x = X + 15 + i * (wB * k * 1.2 - 30) / 3;
      arrow(svg, layer, x, yT - pT * sc - 4, x, yT - 2, 'c', { class: 'pd-line pd-c' });
      arrow(svg, layer, x, yB + pB * sc + 4, x, yB + 2, 'b', { class: 'pd-line pd-b' });
    }
    el('line', { x1: 420, y1: top, x2: 420, y2: yT, class: 'pd-line pd-muted', 'stroke-dasharray': '4 4' }, layer);
    el('text', { x: 428, y: (top + yT) / 2 + 4, class: 'pd-tick' }, layer, `h = ${fmt(d, 2)} m`);
    el('text', { x: 480, y: 200, class: 'pd-label pd-fill-c' }, layer, `pressure on top = ρgh = ${fmt(pT, 0)} Pa`);
    el('text', { x: 480, y: 226, class: 'pd-label pd-fill-b' }, layer, `pressure on bottom = ${fmt(pB, 0)} Pa`);
    el('text', { x: 480, y: 140, class: 'pd-tick' }, layer, `block: ${wB} m × ${wB} m face, ${hB} m tall`);
    el('text', { x: 480, y: 162, class: 'pd-tick' }, layer, `volume V = ${fmt(A * hB, 3)} m³`);
    out([['force up − force down', `(${fmt(pB, 0)} − ${fmt(pT, 0)}) × ${A} = ${fmt((pB - pT) * A, 0)} N`, 'b'], ['ρgV', `${rho} × 9.81 × ${fmt(A * hB, 3)} = ${fmt(rho * g * A * hB, 0)} N`, 'a']]);
  }
  note(wrap, 'Pressure grows with depth, so the liquid pushes up on the bottom face harder than it pushes down on the top. The difference is the upthrust, ρgV. Notice that it does not change as the block goes deeper.');
  draw();
};


// 5 Energy transfers on a track: GPE ↔ KE, with optional friction losses.
D['energy-track'] = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 290);
  const c = controls(wrap);
  const mS = slider(c, { label: 'Mass', min: 0.5, max: 5, step: 0.5, value: num(wrap, 'm', 2), unit: 'kg' }, reset);
  const fS = slider(c, { label: 'Friction force', min: 0, max: 4, step: 0.5, value: num(wrap, 'friction', 0), unit: 'N' }, reset);
  const play = button(c, '▶ Release', () => (running ? stop() : start()), 'pd-primary');
  const out = readout(wrap);
  const g = 9.81; const x0 = 30; const x1 = 470; const base = 250; const pxm = 40; // 40 px per metre
  const yOf = (x) => { const u = (x - x0) / (x1 - x0); return 4.6 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2.2)) * (1 - 0.45 * u) + 0.1; }; // height in m
  const trackG = el('g', {}, svg); const live = el('g', {}, svg);
  let d = '';
  for (let i = 0; i <= 200; i++) { const x = x0 + ((x1 - x0) * i) / 200; d += `${i ? 'L' : 'M'}${x},${base - yOf(x) * pxm}`; }
  el('path', { d: `${d}L${x1},${base}L${x0},${base}Z`, class: 'pd-body' }, trackG);
  el('line', { x1: 0, y1: base, x2: x1 + 10, y2: base, class: 'pd-ground' }, trackG);
  // arc length lookup
  const S = [0]; const X = [x0];
  for (let i = 1; i <= 600; i++) { const xa = x0 + ((x1 - x0) * (i - 1)) / 600; const xb = x0 + ((x1 - x0) * i) / 600; S.push(S[i - 1] + Math.hypot((xb - xa) / pxm, yOf(xb) - yOf(xa))); X.push(xb); }
  const xAt = (s) => { let i = S.findIndex((v) => v >= s); if (i <= 0) return i === 0 ? x0 : x1; const f = (s - S[i - 1]) / (S[i] - S[i - 1]); return X[i - 1] + f * (X[i] - X[i - 1]); };
  let s; let v; let heat; let running = false; let raf = 0; let last = 0; let dir = 1;
  const h0 = yOf(x0 + 0.001);
  function reset() { stop(); s = 0; v = 0; heat = 0; dir = 1; frame(); }
  function energies() { const m = mS.value; const h = yOf(xAt(s)); return { gpe: m * g * h, ke: 0.5 * m * v * v, th: heat, tot: m * g * h0 }; }
  function frame() {
    clear(live);
    const x = xAt(s); const y = base - yOf(x) * pxm;
    el('circle', { cx: x, cy: y - 10, r: 10, class: 'pd-ball' }, live);
    const e = energies(); const bx = 530; const bw = 46; const top = 30; const hmax = 210; const sc = hmax / Math.max(e.tot, 1);
    [['GPE', e.gpe, 'b'], ['KE', e.ke, 'a'], ['thermal', e.th, 'c']].forEach(([lab, val, cl], i) => {
      const hh = Math.max(0, val * sc);
      el('rect', { x: bx + i * (bw + 14), y: top + hmax - hh, width: bw, height: hh, rx: 4, class: `pd-fill-${cl}` }, live);
      el('text', { x: bx + i * (bw + 14) + bw / 2, y: top + hmax + 16, class: 'pd-tick', 'text-anchor': 'middle' }, live, lab);
      el('text', { x: bx + i * (bw + 14) + bw / 2, y: top + hmax - hh - 6, class: 'pd-tick', 'text-anchor': 'middle' }, live, `${fmt(val, 0)} J`);
    });
    el('line', { x1: bx - 6, y1: top, x2: bx + 3 * bw + 34, y2: top, class: 'pd-line pd-muted', 'stroke-dasharray': '4 4' }, live);
    el('text', { x: bx - 6, y: top - 8, class: 'pd-tick' }, live, `total ${fmt(e.tot, 0)} J`);
    out([['height', `${fmt(yOf(x), 2)} m`, 'b'], ['speed', `${fmt(Math.abs(v), 2)} m s⁻¹`, 'a'], ['GPE + KE + thermal', `${fmt(e.gpe + e.ke + e.th, 0)} J`, 'c']]);
  }
  function start() {
    if (s > 0 && !running && Math.abs(v) < 1e-6 && heat > 0) reset();
    running = true; play.textContent = '⏸ Pause'; last = performance.now();
    const step = (now) => {
      let dt = Math.min(0.04, (now - last) / 1000); last = now;
      for (let k = 0; k < 8; k++) {
        const h = dt / 8; const m = mS.value;
        const x = xAt(s); const slope = (yOf(x + 0.5) - yOf(x - 0.5)) / (1 / pxm); const sinA = slope / Math.hypot(1, slope);
        let a = -g * sinA;
        if (fS.value > 0) { if (Math.abs(v) > 1e-3) a -= Math.sign(v) * fS.value / m; else if (Math.abs(g * sinA) <= fS.value / m) { v = 0; a = 0; } }
        const vNew = v + a * h; const ds = (v + vNew) / 2 * h;
        heat += fS.value * Math.abs(ds); v = vNew; s = clamp(s + ds, 0, S[S.length - 1]);
        if (s <= 0 || s >= S[S.length - 1]) v = -v * 0.0;
      }
      // keep energy book-keeping exact
      const e = energies(); const keNeeded = e.tot - e.gpe - e.th; const m = mS.value;
      if (keNeeded <= 0) { heat = Math.max(0, e.tot - e.gpe); v = 0; } else v = Math.sign(v || 1) * Math.sqrt((2 * keNeeded) / m);
      frame();
      const stuck = fS.value > 0 && Math.abs(v) < 0.02 && heat > 1;
      if (running && !stuck && wrap.isConnected) raf = requestAnimationFrame(step); else stop();
    };
    raf = requestAnimationFrame(step);
  }
  function stop() { running = false; cancelAnimationFrame(raf); play.textContent = '▶ Release'; }
  note(wrap, 'With no friction, GPE and KE swap back and forth and the total never changes. Add friction: work done against it becomes thermal energy, so the ball never climbs back to its starting height. The total (dashed line) is always the same.');
  reset();
};

// 6 Force–extension graph: Hooke's law region, elastic limit, plastic deformation and work done.
D['force-extension'] = (wrap) => {
  const svg = svgBox(wrap, 720, 270);
  const c = controls(wrap);
  const fS = slider(c, { label: 'Load F', min: 0, max: 60, step: 1, value: num(wrap, 'f', 20), unit: 'N' }, draw);
  const unload = toggle(c, 'Remove the load (unload)', false, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const k = 2000; const FL = 40; // limit of proportionality (N); elastic limit just after
  const ext = (F) => (F <= FL ? F / k : FL / k + ((F - FL) / k) * (1 + ((F - FL) / 6) ** 1.4)); // m
  const Fmax = 60; let maxF = 0;
  function draw() {
    clear(layer);
    const F = fS.value; if (!unload.checked) maxF = F;
    const g1 = el('g', {}, layer);
    const A = axes(svgProxy(svg, g1), { xmin: 0, xmax: ext(Fmax) * 1000 * 1.05, ymin: 0, ymax: 65, xlabel: 'extension x / mm', ylabel: 'F / N', w: 380, h: 210 });
    let d = ''; for (let i = 0; i <= 120; i++) { const f = (Fmax * i) / 120; d += `${i ? 'L' : 'M'}${A.X(ext(f) * 1000)},${A.Y(f)}`; }
    el('path', { d, class: 'pd-curve pd-muted', opacity: 0.5 }, A.plotG);
    el('circle', { cx: A.X(ext(FL) * 1000), cy: A.Y(FL), r: 4, class: 'pd-fill-ink' }, A.plotG);
    el('text', { x: A.X(ext(FL) * 1000) + 10, y: A.Y(FL) + 16, class: 'pd-tick' }, A.plotG, 'limit of proportionality');
    const peak = maxF;
    let area = `M${A.X(0)},${A.Y(0)}`; for (let i = 0; i <= 60; i++) { const f = (peak * i) / 60; area += `L${A.X(ext(f) * 1000)},${A.Y(f)}`; } area += `L${A.X(ext(peak) * 1000)},${A.Y(0)}Z`;
    el('path', { d: area, class: 'pd-area' }, A.plotG);
    el('path', { d: area.replace(/Z$/, ''), class: 'pd-curve pd-a', fill: 'none' }, A.plotG);
    let perm = 0;
    if (unload.checked && peak > FL) {
      perm = ext(peak) - peak / k;
      el('line', { x1: A.X(ext(peak) * 1000), y1: A.Y(peak), x2: A.X(perm * 1000), y2: A.Y(0), class: 'pd-line pd-b pd-thick' }, A.plotG);
      el('text', { x: A.X(perm * 1000), y: A.Y(0) - 8, class: 'pd-tick pd-fill-b', 'text-anchor': 'middle' }, A.plotG, 'permanent extension');
    } else if (unload.checked) {
      el('text', { x: A.X(1), y: A.Y(58), class: 'pd-tick pd-fill-good' }, A.plotG, 'returns to original length: elastic');
    }
    // spring picture
    const sx = 560; const top = 20; const L0 = 90; const len = L0 + (unload.checked ? perm : ext(F)) * 1000 * 4;
    el('line', { x1: sx - 50, y1: top, x2: sx + 50, y2: top, class: 'pd-ground' }, layer);
    let z = `M${sx},${top}`; const n = 14; for (let i = 1; i <= n; i++) z += `L${sx + (i % 2 ? 14 : -14)},${top + (len * i) / (n + 1)}`; z += `L${sx},${top + len}`;
    el('path', { d: z, class: 'pd-line pd-ink' }, layer);
    if (!unload.checked && F > 0) { el('rect', { x: sx - 16, y: top + len, width: 32, height: 12 + F / 3, rx: 3, class: 'pd-body2' }, layer); el('text', { x: sx + 24, y: top + len + 14, class: 'pd-label' }, layer, `${F} N`); }
    const E = unload.checked ? 0 : 0.5 * Math.min(F, FL) * Math.min(ext(F), FL / k);
    out(unload.checked ? [['permanent extension', `${fmt(perm * 1000, 1)} mm`, 'b'], ['', peak > FL ? 'loaded past the elastic limit: plastic deformation' : 'still elastic: no permanent change']] :
      [['extension', `${fmt(ext(F) * 1000, 1)} mm`, 'a'], ['spring constant (straight part)', `${k} N m⁻¹`], F <= FL ? ['elastic potential energy ½Fx', `${fmt(E, 3)} J`, 'c'] : ['beyond the limit of proportionality', 'F ∝ x no longer holds', 'c']]);
  }
  note(wrap, 'Up to the limit of proportionality the graph is straight (Hooke\'s law, F = kx). Load past the elastic limit, then tick "Remove the load": the wire comes back along a line parallel to the loading line and keeps a permanent extension. The shaded area is the work done stretching it.');
  draw();
};


// 7.1/7.2 Progressive wave: transverse or longitudinal, with v = fλ and phase difference.
D.wave = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 250);
  const c = controls(wrap);
  const A = slider(c, { label: 'Amplitude', min: 0.2, max: 1, step: 0.1, value: num(wrap, 'amp', 0.6), unit: 'cm' }, () => {});
  const L = slider(c, { label: 'Wavelength λ', min: 1, max: 6, step: 0.5, value: num(wrap, 'lambda', 3), unit: 'm' }, () => {});
  const F = slider(c, { label: 'Frequency f', min: 0.1, max: 1, step: 0.05, value: num(wrap, 'f', 0.4), unit: 'Hz' }, () => {});
  const P2 = slider(c, { label: 'Second marked point at', min: 0, max: 12, step: 0.25, value: num(wrap, 'x2', 4.5), unit: 'm' }, () => {});
  const lon = toggle(c, 'Longitudinal', wrap.dataset.type === 'longitudinal', () => {});
  const anim = animate(wrap, frame);
  const pb = button(c, '⏸ Pause', () => { pb.textContent = anim.toggle() ? '▶ Play' : '⏸ Pause'; });
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const x0 = 40; const xs = 52; const y0 = 115; const ys = 70; // 52 px per metre, 70 px per cm
  function frame(t) {
    clear(layer);
    const lam = L.value; const f = F.value; const a = A.value; const k = (2 * Math.PI) / lam; const w = 2 * Math.PI * f;
    el('line', { x1: x0, y1: y0, x2: W - 20, y2: y0, class: 'pd-line pd-muted', 'stroke-dasharray': '3 5' }, layer);
    const disp = (x) => a * Math.sin(w * t - k * x);
    if (!lon.checked) {
      let d = ''; for (let i = 0; i <= 240; i++) { const x = (12.5 * i) / 240; d += `${i ? 'L' : 'M'}${x0 + x * xs},${y0 - disp(x) * ys}`; }
      el('path', { d, class: 'pd-curve pd-a' }, layer);
    } else {
      for (let i = 0; i <= 100; i++) { const xe = (12.5 * i) / 100; const X = x0 + (xe + disp(xe) * 0.35) * xs; el('line', { x1: X, y1: y0 - 55, x2: X, y2: y0 + 55, class: 'pd-line pd-a', opacity: 0.8 }, layer); }
    }
    const mark = (xe, cls, label) => {
      const dx = lon.checked ? disp(xe) * 0.35 * xs : 0; const dy = lon.checked ? 0 : -disp(xe) * ys;
      el('circle', { cx: x0 + xe * xs + dx, cy: y0 + dy, r: 7, class: `pd-fill-${cls}` }, layer);
      el('text', { x: x0 + xe * xs, y: y0 + 88, class: `pd-label pd-fill-${cls}`, 'text-anchor': 'middle' }, layer, label);
    };
    mark(1, 'c', 'P'); mark(1 + P2.value, 'b', 'Q');
    // wavelength bracket
    el('line', { x1: x0 + 1 * xs, y1: 22, x2: x0 + (1 + lam) * xs, y2: 22, class: 'pd-line pd-ink', 'marker-end': arrowAttr(svg, 'ink'), 'marker-start': arrowAttr(svg, 'ink') }, layer);
    el('text', { x: x0 + (1 + lam / 2) * xs, y: 16, class: 'pd-label', 'text-anchor': 'middle' }, layer, 'λ');
    const ph = ((P2.value % lam) / lam) * 360;
    out([['wave speed v = fλ', `${fmt(f, 2)} × ${fmt(lam, 1)} = ${fmt(f * lam, 2)} m s⁻¹`, 'a'], ['period T = 1/f', `${fmt(1 / f, 2)} s`], ['phase difference P to Q', `${fmt(ph, 0)}°  (${fmt(ph / 360, 2)} of a cycle)`, 'b']]);
  }
  note(wrap, 'Each particle only oscillates about its own rest position; the wave carries energy, not the medium. Points a whole number of wavelengths apart are in phase (0°); half a wavelength apart they are in antiphase (180°). Tick "Longitudinal" to see compressions and rarefactions.');
};

// 7.3 Doppler effect for a moving sound source.
D.doppler = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 260);
  const c = controls(wrap);
  const vs = slider(c, { label: 'Source speed', min: 0, max: 250, step: 10, value: num(wrap, 'vs', 100), unit: 'm s⁻¹' }, () => { fronts.length = 0; sx = 120; });
  const fS = slider(c, { label: 'Source frequency', min: 200, max: 800, step: 50, value: num(wrap, 'fs', 400), unit: 'Hz' }, () => {});
  const out = readout(wrap);
  const v = 340; const scale = 0.25; // px per metre
  const fronts = []; let sx = 120; let lastEmit = -1; let lastT = 0;
  const layer = el('g', {}, svg);
  animate(wrap, (t) => {
    const dt = Math.min(0.05, t - lastT); lastT = t;
    const slow = 0.5; // half real time
    sx += vs.value * scale * dt * slow;
    if (sx > W - 60) { sx = 120; fronts.length = 0; }
    if (t - lastEmit > 0.18) { fronts.push({ x: sx, t }); lastEmit = t; }
    clear(layer);
    for (let i = fronts.length - 1; i >= 0; i--) {
      const r = (t - fronts[i].t) * v * scale * slow;
      if (r > 700) { fronts.splice(i, 1); continue; }
      el('circle', { cx: fronts[i].x, cy: 130, r, class: 'pd-line pd-a', opacity: Math.max(0.15, 1 - r / 700) }, layer);
    }
    el('circle', { cx: sx, cy: 130, r: 8, class: 'pd-ball' }, layer);
    arrow(svg, layer, sx + 10, 130, sx + 10 + vs.value / 4, 130, 'c', { class: 'pd-line pd-c pd-thick' });
    el('text', { x: W - 20, y: 30, class: 'pd-label pd-fill-good', 'text-anchor': 'end' }, layer, '👂 observer in front');
    el('text', { x: 20, y: 30, class: 'pd-label pd-fill-b' }, layer, '👂 observer behind');
  });
  function draw() {
    const fs = fS.value; const u = vs.value;
    const front = u < v ? (fs * v) / (v - u) : Infinity; const back = (fs * v) / (v + u);
    out([['in front: f v/(v − vₛ)', u < v ? `${fmt(front, 0)} Hz (higher pitch)` : 'sonic boom', 'a'], ['behind: f v/(v + vₛ)', `${fmt(back, 0)} Hz (lower pitch)`, 'b'], ['speed of sound', `${v} m s⁻¹`]]);
  }
  vs.input.addEventListener('input', draw); fS.input.addEventListener('input', draw);
  note(wrap, 'The source catches up with the waves it has already sent forwards, so they bunch up: shorter wavelength, higher observed frequency. Behind the source they are stretched out. The waves themselves still travel at the speed of sound. (Animation slowed down.)');
  draw();
};

// 7.5 Polarisation: Malus's law with a polariser and an analyser.
D.malus = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 240);
  const c = controls(wrap);
  const th = slider(c, { label: 'Angle between polariser and analyser θ', min: 0, max: 180, step: 5, value: num(wrap, 'angle', 30), unit: '°' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function disc(cx, ang, label) {
    el('circle', { cx, cy: 100, r: 46, class: 'pd-ring' }, layer);
    for (let i = -4; i <= 4; i++) {
      const o = i * 9; const ca = Math.cos(rad(ang)); const sa = Math.sin(rad(ang)); const len = Math.sqrt(Math.max(0, 46 * 46 - o * o));
      el('line', { x1: cx + o * ca - len * sa * 0.95, y1: 100 + o * sa + len * ca * 0.95, x2: cx + o * ca + len * sa * 0.95, y2: 100 + o * sa - len * ca * 0.95, class: 'pd-line pd-muted' }, layer);
    }
    el('text', { x: cx, y: 168, class: 'pd-tick', 'text-anchor': 'middle' }, layer, label);
  }
  function draw() {
    clear(layer);
    const t = th.value; const I = Math.cos(rad(t)) ** 2;
    // unpolarised light: arrows in many directions
    for (let i = 0; i < 6; i++) { const a = rad(i * 30); el('line', { x1: 60 - 22 * Math.sin(a), y1: 100 - 22 * Math.cos(a), x2: 60 + 22 * Math.sin(a), y2: 100 + 22 * Math.cos(a), class: 'pd-line pd-c' }, layer); }
    el('text', { x: 60, y: 168, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'unpolarised');
    disc(160, 0, 'polariser');
    el('line', { x1: 230, y1: 72, x2: 230, y2: 128, class: 'pd-line pd-c pd-thick' }, layer);
    el('text', { x: 230, y: 168, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'I₀ (vertical)');
    disc(310, t, `analyser at ${t}°`);
    const len = 28 * Math.abs(Math.cos(rad(t)));
    el('line', { x1: 385 - len * Math.sin(rad(t)), y1: 100 - len * Math.cos(rad(t)) * -1, x2: 385 + len * Math.sin(rad(t)), y2: 100 + len * Math.cos(rad(t)) * -1, class: 'pd-line pd-c pd-thick', opacity: Math.max(0.15, I) }, layer);
    el('text', { x: 385, y: 168, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'I');
    const gG = el('g', { transform: 'translate(400,0)' }, layer);
    const Ax = axes(svgProxy(svg, gG), { xmin: 0, xmax: 180, ymin: 0, ymax: 1.1, xstep: 45, ystep: 0.5, xlabel: 'θ / °', ylabel: 'I / I₀', w: 250, h: 170, x: 50, y: 20 });
    el('path', { d: pathOf((x) => Math.cos(rad(x)) ** 2, 0, 180, Ax.X, Ax.Y), class: 'pd-curve pd-a' }, Ax.plotG);
    el('circle', { cx: Ax.X(t), cy: Ax.Y(I), r: 5, class: 'pd-fill-c' }, Ax.plotG);
    out([['I = I₀ cos²θ', `${fmt(I * 100, 1)} % of I₀`, 'c']]);
  }
  note(wrap, 'The polariser lets through only the vertical component of the oscillations. The analyser passes the component along its own axis, amplitude A₀cos θ, so intensity (∝ amplitude²) is I₀cos²θ. At 90° no light gets through.');
  draw();
};

// 8.1 Stationary waves: two opposite travelling waves, their sum, nodes and antinodes.
D.stationary = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 250);
  const c = controls(wrap);
  const n = slider(c, { label: 'Harmonic n', min: 1, max: 6, step: 1, value: num(wrap, 'n', 3) }, () => {});
  const showParts = toggle(c, 'Show the two travelling waves', true, () => {});
  const anim = animate(wrap, frame);
  const pb = button(c, '⏸ Pause', () => { pb.textContent = anim.toggle() ? '▶ Play' : '⏸ Pause'; });
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const x0 = 50; const Lp = 620; const y0 = 125; const a = 40;
  function frame(t) {
    clear(layer);
    const lam = (2 * Lp) / n.value; const k = (2 * Math.PI) / lam; const w = 2 * Math.PI * 0.35;
    el('line', { x1: x0, y1: 60, x2: x0, y2: 190, class: 'pd-ground' }, layer); el('line', { x1: x0 + Lp, y1: 60, x2: x0 + Lp, y2: 190, class: 'pd-ground' }, layer);
    const path = (fn, cls, extra = {}) => { let d = ''; for (let i = 0; i <= 200; i++) { const x = (Lp * i) / 200; d += `${i ? 'L' : 'M'}${x0 + x},${y0 - fn(x)}`; } el('path', { d, class: `pd-curve ${cls}`, ...extra }, layer); };
    if (showParts.checked) {
      path((x) => a * 0.5 * Math.sin(w * t - k * x), 'pd-c', { opacity: 0.55, 'stroke-width': 2 });
      path((x) => -a * 0.5 * Math.sin(w * t + k * x), 'pd-b', { opacity: 0.55, 'stroke-width': 2 });
    }
    path((x) => a * Math.cos(w * t) * Math.sin(k * x) * -1, 'pd-a');
    for (let i = 0; i <= n.value; i++) { const X = x0 + (i * lam) / 2; el('circle', { cx: X, cy: y0, r: 5, class: 'pd-fill-ink' }, layer); el('text', { x: X, y: y0 + 72, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'N'); }
    for (let i = 0; i < n.value; i++) { const X = x0 + ((i + 0.5) * lam) / 2; el('text', { x: X, y: y0 + 72, class: 'pd-tick pd-fill-a', 'text-anchor': 'middle' }, layer, 'A'); }
    out([['wavelength', `λ = 2L/${n.value} = ${fmt(2 / n.value, 3)} L`, 'a'], ['nodes N', `${n.value + 1}`], ['antinodes A', `${n.value}`], ['frequency', `${n.value} × f₁`]]);
  }
  note(wrap, 'Two waves of the same frequency and amplitude travelling in opposite directions superpose. Nodes (N) never move; antinodes (A) oscillate with the largest amplitude. Node to node is λ/2. All points between two neighbouring nodes move in phase.');
};

// 8.3 Young's double slit: fringe pattern and fringe spacing x = λD/a.
D['double-slit'] = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 230);
  const c = controls(wrap);
  const lam = slider(c, { label: 'Wavelength λ', min: 400, max: 700, step: 10, value: num(wrap, 'lambda', 600), unit: 'nm' }, draw);
  const aS = slider(c, { label: 'Slit separation a', min: 0.2, max: 1, step: 0.05, value: num(wrap, 'a', 0.5), unit: 'mm' }, draw);
  const DS = slider(c, { label: 'Slits to screen D', min: 0.5, max: 3, step: 0.1, value: num(wrap, 'd', 1.5), unit: 'm' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function colour(nm) { // approximate visible colour
    const h = nm < 440 ? 270 : nm < 490 ? 270 - (nm - 440) * 1.8 : nm < 510 ? 180 - (nm - 490) * 2.5 : nm < 580 ? 130 - (nm - 510) * 1.3 : nm < 645 ? 45 - (nm - 580) * 0.6 : 5;
    return `hsl(${h},100%,55%)`;
  }
  function draw() {
    clear(layer);
    const x = (lam.value * 1e-9 * DS.value) / (aS.value * 1e-3); // m
    const pxPerMm = 40; const cx = 360; const col = colour(lam.value);
    el('rect', { x: 20, y: 30, width: 680, height: 70, rx: 6, fill: '#000' }, layer);
    for (let px = 22; px < 698; px += 2) {
      const ymm = (px - cx) / pxPerMm; const I = Math.cos((Math.PI * ymm * 1e-3) / x) ** 2;
      el('rect', { x: px, y: 32, width: 2, height: 66, fill: col, opacity: I.toFixed(3) }, layer);
    }
    // intensity graph
    let d = ''; for (let px = 22; px <= 698; px += 2) { const ymm = (px - cx) / pxPerMm; const I = Math.cos((Math.PI * ymm * 1e-3) / x) ** 2; d += `${px === 22 ? 'M' : 'L'}${px},${200 - I * 80}`; }
    el('path', { d, class: 'pd-curve pd-a' }, layer);
    el('line', { x1: 20, y1: 200, x2: 700, y2: 200, class: 'pd-axis' }, layer);
    const xp = x * 1000 * pxPerMm;
    if (xp > 6 && xp < 330) {
      el('line', { x1: cx, y1: 108, x2: cx + xp, y2: 108, class: 'pd-line pd-c', 'marker-end': arrowAttr(svg, 'c'), 'marker-start': arrowAttr(svg, 'c') }, layer);
      el('text', { x: cx + xp / 2, y: 124, class: 'pd-label pd-fill-c', 'text-anchor': 'middle' }, layer, 'x');
    }
    el('text', { x: cx, y: 22, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'central bright fringe');
    out([['fringe spacing x = λD/a', `${fmt(x * 1000, 2)} mm`, 'c'], ['path difference at 1st bright fringe', `1λ = ${lam.value} nm`], ['at 1st dark fringe', `½λ = ${lam.value / 2} nm`]]);
  }
  note(wrap, 'Bright fringes are where the path difference from the two slits is a whole number of wavelengths (constructive). Dark fringes are where it is a half-odd number of wavelengths (destructive). Longer λ, larger D or closer slits spread the fringes out.');
  draw();
};

// 8.3 Two-source interference: crests from two coherent sources and the lines of maxima and minima.
D['two-source'] = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 300);
  const c = controls(wrap);
  const lam = slider(c, { label: 'Wavelength', min: 14, max: 40, step: 2, value: num(wrap, 'lambda', 24), unit: 'mm' }, () => {});
  const sep = slider(c, { label: 'Source separation', min: 30, max: 120, step: 5, value: num(wrap, 'sep', 70), unit: 'mm' }, () => {});
  const ph = toggle(c, 'Sources in antiphase', false, () => {});
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const sx = 40; const cy = 150; const k = 1.6; // px per mm
  animate(wrap, (t) => {
    clear(layer);
    const L = lam.value * k; const s = sep.value * k; const off = (t * 0.6 * L) % L;
    const S1 = { x: sx, y: cy - s / 2 }; const S2 = { x: sx, y: cy + s / 2 };
    const gC = el('g', {}, layer);
    [S1, S2].forEach((S, i) => {
      const shift = i === 1 && ph.checked ? L / 2 : 0;
      for (let r = (off + shift) % L; r < 760; r += L) el('circle', { cx: S.x, cy: S.y, r, class: i ? 'pd-line pd-b' : 'pd-line pd-a', opacity: 0.55 }, gC);
    });
    [S1, S2].forEach((S) => el('circle', { cx: S.x, cy: S.y, r: 5, class: 'pd-fill-ink' }, layer));
    // antinodal / nodal lines (far-field directions): path difference d sinθ = mλ
    const lines = [];
    for (let m = -6; m <= 6; m++) {
      const pd = ph.checked ? m + 0.5 : m; const sn = (pd * lam.value) / sep.value;
      if (Math.abs(sn) < 1) lines.push(Math.asin(sn));
    }
    lines.forEach((a) => el('line', { x1: sx, y1: cy, x2: sx + 700 * Math.cos(a), y2: cy + 700 * Math.sin(a), class: 'pd-line pd-c', 'stroke-dasharray': '6 5', opacity: 0.85 }, layer));
    out([['dashed lines', ph.checked ? 'maxima (path difference (n + ½)λ, sources in antiphase)' : 'maxima (path difference nλ)', 'c'], ['number of maxima', `${lines.length}`]]);
  });
  note(wrap, 'Where crests from both sources meet (and troughs meet troughs), the waves reinforce: a maximum. Where a crest meets a trough they cancel: a minimum. The sources must be coherent (constant phase difference) for the pattern to stay still.');
};

// 8.4 Diffraction grating: d sinθ = nλ.
D.grating = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 260);
  const c = controls(wrap);
  const N = slider(c, { label: 'Lines per mm', min: 100, max: 800, step: 50, value: num(wrap, 'lines', 300) }, draw);
  const lam = slider(c, { label: 'Wavelength λ', min: 400, max: 700, step: 10, value: num(wrap, 'lambda', 590), unit: 'nm' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function draw() {
    clear(layer);
    const d = 1e-3 / N.value; const l = lam.value * 1e-9; const nmax = Math.floor(d / l);
    const gx = 120; const cy = 130; const R = 100;
    el('line', { x1: 20, y1: cy, x2: gx, y2: cy, class: 'pd-line pd-c pd-thick' }, layer);
    el('rect', { x: gx - 3, y: cy - 70, width: 6, height: 140, class: 'pd-body2' }, layer);
    el('text', { x: gx, y: cy + 88, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'grating');
    el('path', { d: `M${gx + R * Math.cos(rad(-80))},${cy + R * Math.sin(rad(-80))} A${R},${R} 0 0 1 ${gx + R * Math.cos(rad(80))},${cy + R * Math.sin(rad(80))}`, class: 'pd-line pd-muted', 'stroke-dasharray': '3 5' }, layer);
    const rows = [];
    for (let n = -nmax; n <= nmax; n++) {
      const a = Math.asin((n * l) / d);
      el('line', { x1: gx, y1: cy, x2: gx + R * Math.cos(a), y2: cy - R * Math.sin(a), class: 'pd-line pd-c', opacity: n === 0 ? 1 : 0.8 }, layer);
      el('circle', { cx: gx + R * Math.cos(a), cy: cy - R * Math.sin(a), r: 6, class: 'pd-fill-c' }, layer);
      el('text', { x: gx + (R + 22) * Math.cos(a), y: cy - (R + 22) * Math.sin(a) + 4, class: 'pd-label', 'text-anchor': 'middle' }, layer, `n=${n}`);
      if (n > 0) rows.push([`order ${n}`, `θ = ${fmt((a * 180) / Math.PI, 1)}°`]);
    }
    out([['d = 1/N', `${fmt(d * 1e6, 3)} μm`, 'a'], ['highest order: n ≤ d/λ', `${nmax}`, 'c'], ...rows]);
  }
  note(wrap, 'd sin θ = nλ. More lines per mm means a smaller d, so the orders spread to larger angles and fewer orders fit before θ reaches 90°.');
  draw();
};


// Small circuit drawing helpers (schematic symbols on a grid).
function resistorSym(g, x1, y1, x2, y2, label, cls = 'ink') {
  const mx = (x1 + x2) / 2; const my = (y1 + y2) / 2; const horiz = Math.abs(x2 - x1) > Math.abs(y2 - y1);
  const w = horiz ? 44 : 18; const h = horiz ? 18 : 44;
  if (horiz) { el('line', { x1, y1, x2: mx - w / 2, y2: my, class: 'pd-line pd-ink' }, g); el('line', { x1: mx + w / 2, y1: my, x2, y2, class: 'pd-line pd-ink' }, g); }
  else { el('line', { x1, y1, x2: mx, y2: my - h / 2, class: 'pd-line pd-ink' }, g); el('line', { x1: mx, y1: my + h / 2, x2, y2, class: 'pd-line pd-ink' }, g); }
  el('rect', { x: mx - w / 2, y: my - h / 2, width: w, height: h, rx: 2, class: `pd-line pd-${cls}`, fill: 'none' }, g);
  if (label) el('text', { x: horiz ? mx : mx + 16, y: horiz ? my - 16 : my + 4, class: `pd-label pd-fill-${cls === 'ink' ? 'ink' : cls}`, 'text-anchor': horiz ? 'middle' : 'start' }, g, label);
}
function cellSym(g, x, y, label) { // vertical cell centred at x,y (long plate = +, at top)
  el('line', { x1: x - 16, y1: y - 4, x2: x + 16, y2: y - 4, class: 'pd-line pd-ink pd-thick' }, g);
  el('line', { x1: x - 8, y1: y + 4, x2: x + 8, y2: y + 4, class: 'pd-line pd-ink pd-thick' }, g);
  if (label) el('text', { x: x - 22, y: y + 4, class: 'pd-label', 'text-anchor': 'end' }, g, label);
}
function wire(g, pts) { el('polyline', { points: pts.map((p) => p.join(',')).join(' '), class: 'pd-line pd-ink', fill: 'none' }, g); }
function meter(g, x, y, ch, val) {
  el('circle', { cx: x, cy: y, r: 14, class: 'pd-line pd-ink', fill: 'var(--panel-solid,#111836)' }, g);
  el('text', { x, y: y + 5, class: 'pd-label', 'text-anchor': 'middle' }, g, ch);
  if (val) el('text', { x: x + 20, y: y + 5, class: 'pd-label pd-fill-c' }, g, val);
}

// 9.3 I–V characteristics of components.
D['iv-curves'] = (wrap) => {
  const svg = svgBox(wrap, 720, 270);
  const c = controls(wrap);
  const kinds = { resistor: 'Fixed resistor (ohmic)', lamp: 'Filament lamp', diode: 'Semiconductor diode' };
  const pick = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of Object.entries(kinds)) { const o = hel('option', { value: k }, pick, v); if (k === (wrap.dataset.kind || 'lamp')) o.selected = true; }
  const vS = slider(c, { label: 'Voltage V', min: -6, max: 6, step: 0.1, value: num(wrap, 'v', 3), unit: 'V' }, draw);
  pick.addEventListener('change', draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const I = {
    resistor: (v) => v / 20 * 1000 / 1000 * 1,
    lamp: (v) => Math.sign(v) * 0.24 * (1 - Math.exp(-Math.abs(v) / 2.2)) * 1.05,
    diode: (v) => (v < 0 ? -0.000 : Math.max(0, 0.002 * (Math.exp((v - 0.35) / 0.06) - 1))),
  };
  function draw() {
    clear(layer);
    const kd = pick.value; const f = (v) => clamp(I[kd](v), -0.35, 0.35);
    const g1 = el('g', {}, layer);
    const A = axes(svgProxy(svg, g1), { xmin: -6, xmax: 6, ymin: -0.35, ymax: 0.35, xstep: 2, ystep: 0.1, xlabel: 'V / V', ylabel: 'I / A', w: 380, h: 220, x: 60 });
    el('path', { d: pathOf(f, -6, 6, A.X, A.Y, 300), class: 'pd-curve pd-a' }, A.plotG);
    const v = vS.value; const i = f(v);
    el('line', { x1: A.X(0), y1: A.Y(0), x2: A.X(v), y2: A.Y(i), class: 'pd-line pd-c', 'stroke-dasharray': '4 4' }, A.plotG);
    el('circle', { cx: A.X(v), cy: A.Y(i), r: 6, class: 'pd-fill-c' }, A.plotG);
    const R = Math.abs(i) > 1e-4 ? v / i : Infinity;
    const expl = { resistor: 'Straight line through the origin: I ∝ V, so R is constant (at constant temperature).', lamp: 'As current rises the filament heats up, its resistance increases, so the curve flattens. Symmetrical for ±V.', diode: 'Very high resistance in reverse and below about 0.6 V forward; above that the current rises steeply (low resistance).' };
    clear(info); hel('p', {}, info, expl[kd]);
    out([['V', `${fmt(v, 1)} V`], ['I', `${fmt(i * 1000, 1)} mA`, 'a'], ['R = V / I (not the gradient)', Number.isFinite(R) ? `${fmt(R, 1)} Ω` : 'very large', 'c']]);
  }
  const info = hel('div', { class: 'pd-note' }, wrap);
  note(wrap, 'Resistance at a point is V ÷ I for that point (the dashed line from the origin), not the gradient of the curve.');
  draw();
};

// 10.1 e.m.f. and internal resistance: terminal p.d. drops as current rises.
D['internal-resistance'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const E = slider(c, { label: 'e.m.f. E', min: 1.5, max: 12, step: 0.5, value: num(wrap, 'emf', 6), unit: 'V' }, draw);
  const r = slider(c, { label: 'Internal resistance r', min: 0.1, max: 4, step: 0.1, value: num(wrap, 'r', 1), unit: 'Ω' }, draw);
  const R = slider(c, { label: 'Load resistance R', min: 0.5, max: 20, step: 0.5, value: num(wrap, 'load', 5), unit: 'Ω' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function draw() {
    clear(layer);
    const i = E.value / (R.value + r.value); const V = i * R.value;
    // circuit
    const g = el('g', {}, layer);
    el('rect', { x: 62, y: 30, width: 128, height: 60, rx: 8, class: 'pd-line pd-muted', fill: 'none', 'stroke-dasharray': '5 4' }, g);
    el('text', { x: 126, y: 104, class: 'pd-tick', 'text-anchor': 'middle' }, g, 'the cell');
    wire(g, [[40, 60], [76, 60]]);
    el('line', { x1: 76, y1: 44, x2: 76, y2: 76, class: 'pd-line pd-ink pd-thick' }, g); el('line', { x1: 84, y1: 52, x2: 84, y2: 68, class: 'pd-line pd-ink pd-thick' }, g);
    el('text', { x: 80, y: 40, class: 'pd-label', 'text-anchor': 'middle' }, g, 'E');
    wire(g, [[84, 60], [110, 60]]);
    resistorSym(g, 110, 60, 175, 60, 'r', 'b');
    wire(g, [[175, 60], [216, 60]]); meter(g, 230, 60, 'A', ''); el('text', { x: 230, y: 34, class: 'pd-label pd-fill-c', 'text-anchor': 'middle' }, g, `${fmt(i, 2)} A`);
    wire(g, [[244, 60], [300, 60], [300, 100]]);
    resistorSym(g, 300, 100, 300, 160, 'R', 'a');
    wire(g, [[300, 160], [300, 210], [40, 210], [40, 60]]);
    wire(g, [[300, 100], [360, 100], [360, 116]]); wire(g, [[300, 160], [360, 160], [360, 144]]);
    meter(g, 360, 130, 'V', `${fmt(V, 2)} V`);
    // graph V against I
    const g2 = el('g', { transform: 'translate(410,0)' }, layer);
    const imax = E.value / r.value;
    const A = axes(svgProxy(svg, g2), { xmin: 0, xmax: Math.max(imax, 1) * 1.05, ymin: 0, ymax: E.value * 1.15, xlabel: 'I / A', ylabel: 'V / V', w: 240, h: 200, x: 50 });
    el('line', { x1: A.X(0), y1: A.Y(E.value), x2: A.X(imax), y2: A.Y(0), class: 'pd-line pd-a pd-thick' }, A.plotG);
    el('circle', { cx: A.X(i), cy: A.Y(V), r: 6, class: 'pd-fill-c' }, A.plotG);
    el('text', { x: A.X(0) + 6, y: A.Y(E.value) - 6, class: 'pd-tick' }, A.plotG, 'intercept = E');
    el('text', { x: A.X(imax * 0.5) + 8, y: A.Y(E.value * 0.5) - 4, class: 'pd-tick' }, A.plotG, 'gradient = −r');
    out([['current I = E/(R + r)', `${fmt(i, 2)} A`], ['terminal p.d. V = E − Ir', `${fmt(V, 2)} V`, 'c'], ['"lost volts" Ir', `${fmt(i * r.value, 2)} V`, 'b'], ['power in R', `${fmt(i * i * R.value, 2)} W`, 'a']]);
  }
  note(wrap, 'Some of the e.m.f. is used driving current through the cell itself (Ir, the "lost volts"). The bigger the current, the lower the terminal p.d. Maximum power goes to the load when R = r.');
  draw();
};

// 10.3 Potential divider, optionally with an LDR or thermistor.
D['potential-divider'] = (wrap) => {
  const svg = svgBox(wrap, 720, 250);
  const c = controls(wrap);
  const Vin = slider(c, { label: 'Supply V_in', min: 1, max: 12, step: 0.5, value: num(wrap, 'vin', 9), unit: 'V' }, draw);
  const R1 = slider(c, { label: 'Top resistor R₁', min: 0.5, max: 20, step: 0.5, value: num(wrap, 'r1', 4), unit: 'kΩ' }, draw);
  const mode = hel('select', { class: 'pd-select' }, c);
  [['fixed', 'Bottom: fixed resistor'], ['ldr', 'Bottom: LDR'], ['ntc', 'Bottom: thermistor (NTC)']].forEach(([v, t]) => { const o = hel('option', { value: v }, mode, t); if (v === (wrap.dataset.bottom || 'fixed')) o.selected = true; });
  const X = slider(c, { label: 'R₂ / light / temperature', min: 0, max: 100, step: 1, value: num(wrap, 'x', 40) }, draw);
  mode.addEventListener('change', draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function r2() { const x = X.value; if (mode.value === 'fixed') return 0.5 + x * 0.2; if (mode.value === 'ldr') return 0.3 + 40 * Math.exp(-x / 18); return 0.4 + 30 * Math.exp(-x / 25); }
  function draw() {
    clear(layer);
    const R2 = r2(); const Vout = (Vin.value * R2) / (R1.value + R2);
    const g = el('g', {}, layer);
    cellSym(g, 80, 130, 'V_in');
    wire(g, [[80, 126], [80, 40], [240, 40], [240, 60]]); wire(g, [[80, 134], [80, 220], [240, 220], [240, 200]]);
    resistorSym(g, 240, 60, 240, 120, `R₁ = ${fmt(R1.value, 1)} kΩ`, 'b');
    resistorSym(g, 240, 140, 240, 200, `R₂ = ${fmt(R2, 2)} kΩ`, 'a');
    wire(g, [[240, 120], [240, 140]]);
    if (mode.value !== 'fixed') { el('circle', { cx: 240, cy: 170, r: 20, class: 'pd-line pd-a', fill: 'none' }, g); el('text', { x: 200, y: 175, class: 'pd-tick', 'text-anchor': 'end' }, g, mode.value === 'ldr' ? 'LDR' : 'thermistor'); }
    wire(g, [[240, 130], [380, 130]]); wire(g, [[240, 220], [380, 220]]);
    el('circle', { cx: 380, cy: 130, r: 4, class: 'pd-fill-ink' }, g); el('circle', { cx: 380, cy: 220, r: 4, class: 'pd-fill-ink' }, g);
    el('line', { x1: 400, y1: 134, x2: 400, y2: 216, class: 'pd-line pd-c pd-thick', 'marker-end': arrowAttr(svg, 'c'), 'marker-start': arrowAttr(svg, 'c') }, g);
    el('text', { x: 412, y: 180, class: 'pd-big pd-fill-c' }, g, `V_out = ${fmt(Vout, 2)} V`);
    // bar
    el('rect', { x: 600, y: 40, width: 40, height: 180, rx: 6, class: 'pd-body' }, g);
    const hgt = (Vout / Vin.value) * 180; el('rect', { x: 600, y: 220 - hgt, width: 40, height: hgt, rx: 6, class: 'pd-fill-c' }, g);
    el('text', { x: 620, y: 238, class: 'pd-tick', 'text-anchor': 'middle' }, g, 'V_out / V_in');
    const lab = mode.value === 'fixed' ? 'R₂ directly' : mode.value === 'ldr' ? 'light level (brighter →)' : 'temperature (hotter →)';
    X.input.previousElementSibling.textContent = mode.value === 'fixed' ? 'R₂' : mode.value === 'ldr' ? 'Light level' : 'Temperature';
    out([['V_out = V_in × R₂ / (R₁ + R₂)', `${fmt(Vout, 2)} V`, 'c'], ['slider controls', lab]]);
  }
  note(wrap, 'The supply p.d. is shared in the ratio of the resistances. An LDR\'s resistance falls as light increases; an NTC thermistor\'s resistance falls as temperature increases. Either way V_out across it falls.');
  draw();
};

// 11.1 Rutherford α-scattering: deflection depends on how close the α-particle passes the nucleus.
D['alpha-scattering'] = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 300);
  const c = controls(wrap);
  const b = slider(c, { label: 'Aim (distance from centre line)', min: 0, max: 100, step: 2, value: num(wrap, 'b', 20), unit: 'units' }, draw);
  const many = toggle(c, 'Fire a whole beam', false, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const nx = 380; const ny = 140; const kq = 40;
  function trace(b0) {
    let x = 20; let y = ny - b0; let vx = 4; let vy = 0; let d = `M${x},${y}`;
    for (let i = 0; i < 4000; i++) {
      const dx = x - nx; const dy = y - ny; const r2 = dx * dx + dy * dy; const r = Math.sqrt(r2);
      const a = kq / Math.max(r2, 25); vx += (a * dx) / r * 0.5; vy += (a * dy) / r * 0.5;
      x += vx * 0.5; y += vy * 0.5; if (i % 3 === 0) d += `L${x.toFixed(1)},${y.toFixed(1)}`;
      if (x < 0 || x > W || y < 0 || y > 280) break;
    }
    return { d, angle: (Math.atan2(-vy, vx) * 180) / Math.PI };
  }
  function draw() {
    clear(layer);
    el('rect', { x: 330, y: 0, width: 100, height: 280, class: 'pd-area', opacity: 0.35 }, layer);
    el('text', { x: 380, y: 270, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'thin gold foil (one nucleus shown)');
    el('circle', { cx: nx, cy: ny, r: 6, class: 'pd-fill-b' }, layer);
    if (many.checked) {
      for (const b0 of [-110, -90, -70, -50, -35, -20, -8, -2, 0.3, 3, 9, 22, 36, 52, 72, 92, 112]) { const t = trace(b0); el('path', { d: t.d, class: 'pd-line pd-c', opacity: 0.55 }, layer); }
      out([['most', 'pass straight through (atom mostly empty space)'], ['a few', 'deflected through large angles (small, dense, positive nucleus)', 'c']]);
    } else {
      const t = trace(b.value === 0 ? 0.01 : b.value);
      el('path', { d: t.d, class: 'pd-line pd-c pd-thick' }, layer);
      const ang = Math.abs(t.angle);
      out([['deflection', `${fmt(ang, 0)}°`, 'c'], ['', ang > 90 ? 'bounced back: passed very close to the nucleus' : ang > 10 ? 'noticeable deflection' : 'almost undeflected']]);
    }
  }
  note(wrap, 'The positive α-particle is repelled by the positive nucleus. Only particles aimed very close to a nucleus are deflected strongly; because nuclei are tiny, that happens rarely.');
  draw();
};


// 12 Uniform circular motion: velocity tangent, acceleration to the centre.
D['circular-motion'] = (wrap) => {
  const W = 720; const svg = svgBox(wrap, W, 300);
  const c = controls(wrap);
  const rS = slider(c, { label: 'Radius r', min: 0.5, max: 2, step: 0.1, value: num(wrap, 'r', 1.2), unit: 'm' }, () => {});
  const wS = slider(c, { label: 'Angular speed ω', min: 0.5, max: 4, step: 0.1, value: num(wrap, 'omega', 1.5), unit: 'rad s⁻¹' }, () => {});
  const mS = slider(c, { label: 'Mass m', min: 0.1, max: 2, step: 0.1, value: num(wrap, 'm', 0.5), unit: 'kg' }, () => {});
  const cut = button(c, '✂ Cut the string', () => { cutAt = lastT; });
  const reset = button(c, '↺ Reset', () => { cutAt = null; });
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const cx = 200; const cy = 150; const k = 68; let cutAt = null; let lastT = 0; let theta = 0; let prev = 0;
  animate(wrap, (t) => {
    const dt = Math.min(0.05, t - prev); prev = t; lastT = t;
    clear(layer);
    const r = rS.value; const w = wS.value; const m = mS.value; const v = w * r; const a = w * w * r;
    el('circle', { cx, cy, r: r * k, class: 'pd-line pd-muted', 'stroke-dasharray': '4 5', fill: 'none' }, layer);
    el('circle', { cx, cy, r: 4, class: 'pd-fill-ink' }, layer);
    let px; let py; let vx; let vy;
    if (cutAt === null) {
      theta += w * dt * 0.6;
      px = cx + r * k * Math.cos(theta); py = cy - r * k * Math.sin(theta);
      vx = -Math.sin(theta); vy = -Math.cos(theta);
      el('line', { x1: cx, y1: cy, x2: px, y2: py, class: 'pd-line pd-ink' }, layer);
      arrow(svg, layer, px, py, px + (cx - px) * 0.45, py + (cy - py) * 0.45, 'b', { class: 'pd-line pd-b pd-thick' });
    } else {
      const th0 = theta; const tt = (t - cutAt) * 0.6; const sx = cx + r * k * Math.cos(th0); const sy = cy - r * k * Math.sin(th0);
      vx = -Math.sin(th0); vy = -Math.cos(th0);
      px = sx + vx * v * k * tt; py = sy + vy * v * k * tt;
      el('line', { x1: sx, y1: sy, x2: px, y2: py, class: 'pd-line pd-c', 'stroke-dasharray': '3 4' }, layer);
      if (px < -50 || px > W + 50 || py < -50 || py > 350) cutAt = null;
    }
    arrow(svg, layer, px, py, px + vx * 30 * Math.min(2, v / 2 + 0.5), py + vy * 30 * Math.min(2, v / 2 + 0.5), 'a', { class: 'pd-line pd-a pd-thick' });
    el('circle', { cx: px, cy: py, r: 9, class: 'pd-ball' }, layer);
    el('text', { x: 430, y: 50, class: 'pd-label pd-fill-a' }, layer, `v = ωr = ${fmt(v, 2)} m s⁻¹ (tangent)`);
    el('text', { x: 430, y: 80, class: 'pd-label pd-fill-b' }, layer, `a = ω²r = v²/r = ${fmt(a, 2)} m s⁻²`);
    el('text', { x: 430, y: 110, class: 'pd-label' }, layer, `F = mω²r = ${fmt(m * a, 2)} N`);
    el('text', { x: 430, y: 140, class: 'pd-tick' }, layer, `period T = 2π/ω = ${fmt((2 * Math.PI) / w, 2)} s`);
    el('text', { x: 430, y: 200, class: 'pd-tick pd-fill-a' }, layer, 'tangent arrow = velocity v');
    if (cutAt === null) el('text', { x: 430, y: 222, class: 'pd-tick pd-fill-b' }, layer, 'inward arrow = acceleration a and force F');
    if (cutAt !== null) el('text', { x: 430, y: 250, class: 'pd-label pd-fill-c' }, layer, 'no centripetal force: it moves off along the tangent');
  });
  out([['velocity', 'always along the tangent', 'a'], ['acceleration and resultant force', 'always towards the centre', 'b']]);
  note(wrap, 'Constant speed but changing direction, so the velocity changes and there is an acceleration towards the centre. Cut the string: with no centripetal force, the object carries on in a straight line along the tangent (Newton\'s first law). Animation slowed down.');
};

// 13 Gravitational field strength and potential around a planet.
D['grav-field'] = (wrap) => {
  const svg = svgBox(wrap, 720, 270);
  const c = controls(wrap);
  const rS = slider(c, { label: 'Distance from centre r', min: 1, max: 6, step: 0.1, value: num(wrap, 'r', 2), unit: 'R' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const g0 = 9.81; const R = 6.37e6; const GM = g0 * R * R;
  function draw() {
    clear(layer);
    const r = rS.value;
    // field picture
    const cx = 110; const cy = 135; const pr = 34;
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; arrow(svg, layer, cx + 110 * Math.cos(a), cy + 110 * Math.sin(a), cx + (pr + 4) * Math.cos(a), cy + (pr + 4) * Math.sin(a), 'muted', { class: 'pd-line pd-muted' }); }
    el('circle', { cx, cy, r: pr, class: 'pd-body2' }, layer);
    el('text', { x: cx, y: cy + 4, class: 'pd-label', 'text-anchor': 'middle' }, layer, 'Earth');
    const mx = cx + Math.min(r, 3.2) * pr; el('circle', { cx: mx, cy, r: 6, class: 'pd-fill-c' }, layer);
    const g1 = el('g', { transform: 'translate(250,0)' }, layer); const g2 = el('g', { transform: 'translate(490,0)' }, layer);
    const A = axes(svgProxy(svg, g1), { xmin: 0, xmax: 6, ymin: 0, ymax: 10.5, xstep: 1, xlabel: 'r / R', ylabel: 'g / N kg⁻¹', w: 180, h: 200, x: 44 });
    el('path', { d: pathOf((x) => (x < 1 ? g0 * x : g0 / (x * x)), 0, 6, A.X, A.Y, 200), class: 'pd-curve pd-a' }, A.plotG);
    el('circle', { cx: A.X(r), cy: A.Y(g0 / (r * r)), r: 5, class: 'pd-fill-c' }, A.plotG);
    const B = axes(svgProxy(svg, g2), { xmin: 0, xmax: 6, ymin: -65, ymax: 0, xstep: 1, ystep: 20, xlabel: 'r / R', ylabel: 'φ / MJ kg⁻¹', w: 180, h: 200, x: 44 });
    el('path', { d: pathOf((x) => -GM / (Math.max(x, 1) * R) / 1e6, 1, 6, B.X, B.Y, 200), class: 'pd-curve pd-b' }, B.plotG);
    el('circle', { cx: B.X(r), cy: B.Y(-GM / (r * R) / 1e6), r: 5, class: 'pd-fill-c' }, B.plotG);
    out([['g = GM/r²', `${fmt(g0 / (r * r), 2)} N kg⁻¹`, 'a'], ['φ = −GM/r', `${fmt(-GM / (r * R) / 1e6, 1)} MJ kg⁻¹`, 'b'], ['height above surface', `${fmt((r - 1) * 6370, 0)} km`]]);
  }
  note(wrap, 'Outside the planet, g falls as 1/r² (double the distance, a quarter of the field). Potential is negative everywhere and rises towards zero at infinity, falling as 1/r. The field strength is minus the gradient of the potential graph.');
  draw();
};

// ---------- Public ------------------------------------------------------------
// 14.2 Heating curve of water: specific and latent heat.
D['heating-curve'] = (wrap) => {
  const svg = svgBox(wrap, 720, 270);
  const c = controls(wrap);
  const pS = slider(c, { label: 'Heater power P', min: 100, max: 2000, step: 50, value: num(wrap, 'p', 500), unit: 'W' }, draw);
  const mS = slider(c, { label: 'Mass m', min: 0.05, max: 0.5, step: 0.05, value: num(wrap, 'm', 0.1), unit: 'kg' }, draw);
  const tS = slider(c, { label: 'Time', min: 0, max: 100, step: 1, value: 30, unit: '%' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const cI = 2100; const cW = 4200; const Lf = 3.34e5; const Lv = 2.26e6;
  function draw() {
    clear(layer);
    const P = pS.value; const m = mS.value;
    const seg = [m * cI * 20 / P, m * Lf / P, m * cW * 100 / P, m * Lv / P];
    const ends = seg.reduce((a, s) => [...a, (a.at(-1) || 0) + s], []);
    const total = ends[3] * 1.06;
    const T = (t) => (t < ends[0] ? -20 + (20 * t) / seg[0] : t < ends[1] ? 0 : t < ends[2] ? (100 * (t - ends[1])) / seg[2] : t < ends[3] ? 100 : 100 + ((t - ends[3]) * P) / (m * 2010));
    const A = axes(svgProxy(svg, layer), { x: 60, w: 420, h: 210, xmin: 0, xmax: total, ymin: -30, ymax: 130, ystep: 20, xlabel: 'time t / s', ylabel: 'temperature / °C' });
    el('path', { d: pathOf(T, 0, total, A.X, A.Y, 400), class: 'pd-curve pd-a' }, A.plotG);
    const t = (tS.value / 100) * total; const x = A.X(t); const y = A.Y(T(t));
    el('line', { x1: x, y1: A.y, x2: x, y2: A.y + A.h, class: 'pd-line pd-muted', 'stroke-dasharray': '3 4' }, A.plotG);
    el('circle', { cx: x, cy: y, r: 6, class: 'pd-dot' }, A.plotG);
    const labels = [['solid', 'warming ice: Q = mcΔθ'], ['melting', 'melting at 0 °C: Q = mL_f'], ['liquid', 'warming water: Q = mcΔθ'], ['boiling', 'boiling at 100 °C: Q = mL_v'], ['gas', 'heating steam']];
    const i = ends.findIndex((e) => t < e); const k = i < 0 ? 4 : i;
    const stage = labels[k];
    el('text', { x: 500, y: 40, class: 'pd-label pd-fill-a' }, layer, `Now: ${stage[0]}`);
    el('text', { x: 500, y: 62, class: 'pd-tick' }, layer, stage[1]);
    const lines = [['ice −20 → 0 °C', seg[0]], ['melting', seg[1]], ['water 0 → 100 °C', seg[2]], ['boiling', seg[3]]];
    lines.forEach(([n, s], j) => el('text', { x: 500, y: 100 + j * 22, class: j % 2 ? 'pd-label pd-fill-b' : 'pd-label' }, layer, `${n}: ${fmt(s, 0)} s`));
    el('text', { x: 500, y: 200, class: 'pd-tick' }, layer, 'flat parts: energy breaks bonds,');
    el('text', { x: 500, y: 216, class: 'pd-tick' }, layer, 'so potential energy rises, not k.e.');
    out([['time', `${fmt(t, 0)} s`], ['energy supplied E = Pt', `${fmt((P * t) / 1000, 1)} kJ`, 'a'], ['temperature', `${fmt(T(t), 1)} °C`, 'b']]);
  }
  draw();
  note(wrap, 'Boiling takes far longer than melting because the specific latent heat of vaporisation is about 7 times the latent heat of fusion: the molecules must be separated completely and push back the atmosphere.');
};

// 15.2 Kinetic model of a gas in a box.
D['gas-particles'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const tS = slider(c, { label: 'Temperature T', min: 100, max: 600, step: 10, value: num(wrap, 't', 300), unit: 'K' }, () => {});
  const vS = slider(c, { label: 'Volume V (box width)', min: 40, max: 100, step: 5, value: 100, unit: '%' }, () => {});
  const nS = slider(c, { label: 'Number of particles N', min: 10, max: 80, step: 5, value: num(wrap, 'n', 40) }, reseed);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const X0 = 30; const Y0 = 30; const H = 200; const WMAX = 400;
  let parts = []; let pMeas = 0; let prev = 0;
  function reseed() {
    const r = rng(5 + nS.value); parts = [];
    for (let i = 0; i < nS.value; i++) { const a = r() * Math.PI * 2; const s = 0.6 + r() * 0.8; parts.push({ x: X0 + 10 + r() * 200, y: Y0 + 10 + r() * (H - 20), ux: Math.cos(a) * s, uy: Math.sin(a) * s }); }
  }
  reseed();
  animate(wrap, (t) => {
    const dt = Math.min(0.05, t - prev); prev = t;
    clear(layer);
    const W = (WMAX * vS.value) / 100; const sp = 140 * Math.sqrt(tS.value / 300);
    el('rect', { x: X0, y: Y0, width: W, height: H, class: 'pd-line pd-ink', fill: 'none' }, layer);
    el('rect', { x: X0 + W, y: Y0 - 6, width: 10, height: H + 12, class: 'pd-body' }, layer);
    let wallHits = 0;
    for (const p of parts) {
      p.x += p.ux * sp * dt; p.y += p.uy * sp * dt;
      if (p.x < X0 + 4) { p.x = X0 + 4; p.ux = Math.abs(p.ux); wallHits++; }
      if (p.x > X0 + W - 4) { p.x = X0 + W - 4; p.ux = -Math.abs(p.ux); wallHits++; }
      if (p.y < Y0 + 4) { p.y = Y0 + 4; p.uy = Math.abs(p.uy); wallHits++; }
      if (p.y > Y0 + H - 4) { p.y = Y0 + H - 4; p.uy = -Math.abs(p.uy); wallHits++; }
      el('circle', { cx: p.x, cy: p.y, r: 4, class: 'pd-dot' }, layer);
    }
    const pTheory = (nS.value * tS.value) / vS.value; // arbitrary units
    pMeas += (pTheory - pMeas) * Math.min(1, dt * 3);
    const bx = 600; const bh = Math.min(200, pMeas * 200 / 480);
    el('rect', { x: bx, y: Y0, width: 40, height: H, class: 'pd-ring' }, layer);
    el('rect', { x: bx, y: Y0 + H - bh, width: 40, height: bh, class: 'pd-area' }, layer);
    el('text', { x: bx + 20, y: Y0 + H + 18, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'pressure');
    el('text', { x: 470, y: 60, class: 'pd-label' }, layer, 'pV = NkT');
    el('text', { x: 470, y: 84, class: 'pd-tick' }, layer, `pV / NT stays`);
    el('text', { x: 470, y: 100, class: 'pd-tick' }, layer, 'constant');
    out([['N', String(nS.value)], ['T', `${tS.value} K`, 'b'], ['V', `${vS.value} %`], ['p (relative)', fmt(pTheory / 120, 2), 'a'], ['mean k.e. ∝ T', `${fmt(tS.value / 300, 2)} × at 300 K`]]);
  });
  note(wrap, 'Each collision with a wall reverses a particle\'s momentum, so the wall feels a force. Hotter gas: faster particles hit harder and more often. Smaller box or more particles: more hits per second on each square metre.');
};

// 17.1 Simple harmonic motion: mass on a spring, x–t graph and a–x graph.
D.shm = (wrap) => {
  const svg = svgBox(wrap, 720, 290);
  const c = controls(wrap);
  const aS = slider(c, { label: 'Amplitude x₀', min: 0.5, max: 3, step: 0.1, value: num(wrap, 'a', 2), unit: 'cm' }, () => {});
  const fS = slider(c, { label: 'Frequency f', min: 0.2, max: 1.5, step: 0.05, value: num(wrap, 'f', 0.5), unit: 'Hz' }, () => {});
  const damp = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of [['0', 'No damping'], ['0.15', 'Light damping'], ['0.6', 'Heavy damping']]) { const o = hel('option', { value: k }, damp, v); if (k === (wrap.dataset.damping || '0')) o.selected = true; }
  let tStart = 0; let last = 0;
  const restart = () => { tStart = last; };
  [aS.input, fS.input].forEach((i) => i.addEventListener('input', restart)); damp.addEventListener('change', restart);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  animate(wrap, (tt) => {
    last = tt; const t = tt - tStart;
    clear(layer);
    const x0 = aS.value; const f = fS.value; const w = 2 * Math.PI * f; const b = Number(damp.value);
    const xf = (s) => x0 * Math.exp(-b * s) * Math.cos(w * s);
    const x = xf(t); const v = (xf(t + 1e-3) - xf(t - 1e-3)) / 2e-3; const a = -w * w * x;
    // spring and mass (vertical)
    const sx = 70; const top = 20; const k = 22; const yEq = 150; const my = yEq + x * k;
    el('line', { x1: sx - 40, y1: top, x2: sx + 40, y2: top, class: 'pd-ground' }, layer);
    let d = `M${sx},${top}`; const n = 12; const len = my - 18 - top;
    for (let i = 1; i < n; i++) d += ` L${sx + (i % 2 ? 12 : -12)},${top + (len * i) / n}`;
    d += ` L${sx},${my - 18}`;
    el('path', { d, class: 'pd-line pd-ink', fill: 'none' }, layer);
    el('rect', { x: sx - 22, y: my - 18, width: 44, height: 36, rx: 4, class: 'pd-body2' }, layer);
    el('line', { x1: sx + 30, y1: yEq, x2: sx + 60, y2: yEq, class: 'pd-line pd-muted', 'stroke-dasharray': '3 3' }, layer);
    el('text', { x: sx + 62, y: yEq + 4, class: 'pd-tick' }, layer, 'equilibrium');
    if (Math.abs(a) > 0.2) arrow(svg, layer, sx - 32, my, sx - 32, my - Math.sign(x) * Math.min(40, 6 + Math.abs(a) * 1.2), 'b', { class: 'pd-line pd-b pd-thick' });
    // x–t graph
    const A = axes(svgProxy(svg, layer), { x: 230, y: 16, w: 260, h: 110, xmin: 0, xmax: 4, ymin: -3.2, ymax: 3.2, xstep: 1, ystep: 1, xlabel: 't / s', ylabel: 'x / cm' });
    const span = 4; const tw = t % span; const base = t - tw;
    el('path', { d: pathOf((s) => xf(base + s), 0, tw, A.X, A.Y, 200), class: 'pd-curve pd-a' }, A.plotG);
    el('circle', { cx: A.X(tw), cy: A.Y(x), r: 5, class: 'pd-dot' }, A.plotG);
    // a–x graph
    const am = Math.max(5, w * w * 3.2); const B = axes(svgProxy(svg, layer), { x: 230, y: 168, w: 260, h: 90, xmin: -3.2, xmax: 3.2, ymin: -am, ymax: am, ystep: am > 40 ? 20 * Math.ceil(am / 60) : 10, xlabel: 'x / cm', ylabel: 'a / cm s⁻²' });
    el('line', { x1: B.X(-3.2), y1: B.Y(w * w * 3.2), x2: B.X(3.2), y2: B.Y(-w * w * 3.2), class: 'pd-line pd-b' }, B.plotG);
    el('circle', { cx: B.X(x), cy: B.Y(a), r: 5, class: 'pd-dot' }, B.plotG);
    el('text', { x: 520, y: 40, class: 'pd-label' }, layer, 'a = −ω²x');
    el('text', { x: 520, y: 64, class: 'pd-tick' }, layer, `ω = 2πf = ${fmt(w, 2)} rad s⁻¹`);
    el('text', { x: 520, y: 84, class: 'pd-tick' }, layer, `period T = 1/f = ${fmt(1 / f, 2)} s`);
    el('text', { x: 520, y: 120, class: 'pd-label pd-fill-a' }, layer, `x = ${fmt(x, 2)} cm`);
    el('text', { x: 520, y: 144, class: 'pd-label pd-fill-b' }, layer, `a = ${fmt(a, 1)} cm s⁻²`);
    el('text', { x: 520, y: 168, class: 'pd-label' }, layer, `v = ${fmt(v, 1)} cm s⁻¹`);
    el('text', { x: 520, y: 200, class: 'pd-tick' }, layer, `v max = ωx₀ = ${fmt(w * x0, 1)} cm s⁻¹`);
  });
  out([['arrow on the mass', 'acceleration, always towards equilibrium', 'b']]);
  note(wrap, 'The a–x graph is a straight line through the origin with negative gradient −ω²: that is the definition of s.h.m. Change the amplitude and the period stays the same (isochronous). Damping makes the amplitude fall but barely changes the period.');
};

// 17.3 Resonance curves for different damping.
D.resonance = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const fS = slider(c, { label: 'Driving frequency', min: 0.2, max: 2, step: 0.02, value: num(wrap, 'f', 0.8), unit: '× f₀' }, draw);
  const bS = slider(c, { label: 'Damping', min: 0.05, max: 1, step: 0.05, value: num(wrap, 'b', 0.15) }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const amp = (f, b) => 1 / Math.sqrt((1 - f * f) ** 2 + (b * f) ** 2);
  function draw() {
    clear(layer);
    const A = axes(svgProxy(svg, layer), { x: 60, w: 430, h: 200, xmin: 0, xmax: 2, ymin: 0, ymax: 8, xstep: 0.5, ystep: 2, xlabel: 'driving frequency / f₀', ylabel: 'amplitude (relative)' });
    for (const bb of [0.1, 0.3, 0.6]) if (Math.abs(bb - bS.value) > 0.02) el('path', { d: pathOf((f) => amp(f, bb), 0, 2, A.X, A.Y, 300), class: 'pd-curve pd-muted', 'stroke-dasharray': '4 4' }, A.plotG);
    el('path', { d: pathOf((f) => amp(f, bS.value), 0, 2, A.X, A.Y, 300), class: 'pd-curve pd-a' }, A.plotG);
    el('line', { x1: A.X(1), y1: A.y, x2: A.X(1), y2: A.y + A.h, class: 'pd-line pd-muted', 'stroke-dasharray': '2 4' }, A.plotG);
    const y = amp(fS.value, bS.value);
    el('circle', { cx: A.X(fS.value), cy: A.Y(Math.min(y, 8)), r: 6, class: 'pd-dot' }, A.plotG);
    let fp = 0; let best = 0; for (let f = 0.2; f < 1.6; f += 0.002) { const v = amp(f, bS.value); if (v > best) { best = v; fp = f; } }
    el('text', { x: 520, y: 50, class: 'pd-label' }, layer, 'Resonance:');
    el('text', { x: 520, y: 72, class: 'pd-tick' }, layer, 'maximum amplitude when the');
    el('text', { x: 520, y: 88, class: 'pd-tick' }, layer, 'driving frequency = natural');
    el('text', { x: 520, y: 104, class: 'pd-tick' }, layer, 'frequency f₀');
    el('text', { x: 520, y: 140, class: 'pd-tick' }, layer, 'More damping:');
    el('text', { x: 520, y: 158, class: 'pd-tick' }, layer, '• lower, flatter peak');
    el('text', { x: 520, y: 176, class: 'pd-tick' }, layer, '• peak moves slightly below f₀');
    out([['amplitude here', `${fmt(y, 2)} ×`, 'a'], ['peak at', `${fmt(fp, 2)} f₀`, 'b'], ['peak amplitude', `${fmt(best, 1)} ×`]]);
  }
  draw();
  note(wrap, 'Dashed curves show other damping levels for comparison. Amplitudes are relative to the amplitude at very low driving frequency.');
};

// 18.2 Charged particle between parallel plates.
D['charge-deflection'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const vS = slider(c, { label: 'Plate p.d. V', min: 0, max: 400, step: 10, value: num(wrap, 'v', 150), unit: 'V' }, draw);
  const dS = slider(c, { label: 'Plate separation d', min: 2, max: 8, step: 0.5, value: 4, unit: 'cm' }, draw);
  const uS = slider(c, { label: 'Electron speed', min: 1, max: 5, step: 0.1, value: num(wrap, 'u', 2), unit: '× 10⁷ m s⁻¹' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const L = 0.1; const em = 1.76e11; const px = 2000; // px per metre
  function draw() {
    clear(layer);
    const d = dS.value / 100; const E = vS.value / d; const u = uS.value * 1e7; const a = em * E;
    const x0 = 120; const yc = 130; const half = (d / 2) * px;
    el('rect', { x: x0, y: yc - half - 8, width: L * px, height: 8, class: 'pd-body2' }, layer);
    el('rect', { x: x0, y: yc + half, width: L * px, height: 8, class: 'pd-body' }, layer);
    el('text', { x: x0 + L * px + 8, y: yc - half, class: 'pd-label pd-fill-b' }, layer, `+${vS.value} V`);
    el('text', { x: x0 + L * px + 8, y: yc + half + 10, class: 'pd-label' }, layer, '0 V');
    for (let i = 0; i < 7; i++) { const xx = x0 + 20 + i * 27; arrow(svg, layer, xx, yc - half + 4, xx, yc + half - 4, 'muted', { class: 'pd-line pd-muted', opacity: 0.55 }); }
    el('text', { x: x0 + 2, y: yc - half - 16, class: 'pd-tick' }, layer, `E = V/d = ${fmt(E / 1000, 2)} kV m⁻¹ (downwards)`);
    let d2 = `M40,${yc}`; let hit = null;
    for (let i = 0; i <= 200; i++) {
      const x = (L * i) / 200; const y = (a * (x / u) ** 2) / 2;
      if (y > d / 2) { hit = x; break; }
      d2 += ` L${x0 + x * px},${yc - y * px}`;
    }
    if (!hit) { const yE = (a * (L / u) ** 2) / 2; const slope = (a * L) / (u * u); d2 += ` L${x0 + L * px + 160},${yc - (yE + slope * 0.08) * px}`; }
    el('path', { d: d2, class: 'pd-curve pd-a', fill: 'none' }, layer);
    el('circle', { cx: 40, cy: yc, r: 5, class: 'pd-dot' }, layer);
    const yOut = hit ? d / 2 : (a * (L / u) ** 2) / 2;
    out([['force F = eE', `${fmt(1.6e-19 * E * 1e15, 2)} × 10⁻¹⁵ N`, 'b'], ['deflection at exit', hit ? 'hits the + plate' : `${fmt(yOut * 1000, 1)} mm`, 'a'], ['time between plates', `${fmt((L / u) * 1e9, 2)} ns`]]);
  }
  draw();
  note(wrap, 'The force on the electron is constant and towards the positive plate, while its horizontal velocity is unchanged. Like a projectile, it follows a parabola between the plates and a straight line after leaving them. Plates 10 cm long.');
};

// 19.3 Capacitor charging and discharging through a resistor.
D['capacitor-rc'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const mode = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of [['discharge', 'Discharging'], ['charge', 'Charging']]) { const o = hel('option', { value: k }, mode, v); if (k === (wrap.dataset.mode || 'discharge')) o.selected = true; }
  const rS = slider(c, { label: 'Resistance R', min: 10, max: 100, step: 5, value: num(wrap, 'r', 50), unit: 'kΩ' }, draw);
  const cS = slider(c, { label: 'Capacitance C', min: 100, max: 1000, step: 50, value: num(wrap, 'c', 400), unit: 'µF' }, draw);
  const tS = slider(c, { label: 'Time t', min: 0, max: 150, step: 1, value: 20, unit: 's' }, draw);
  mode.addEventListener('change', draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const V0 = 12;
  function draw() {
    clear(layer);
    const tau = rS.value * 1e3 * cS.value * 1e-6; const dis = mode.value === 'discharge';
    const V = (t) => (dis ? V0 * Math.exp(-t / tau) : V0 * (1 - Math.exp(-t / tau)));
    const I = (t) => (V0 / (rS.value * 1e3)) * Math.exp(-t / tau) * 1e6;
    const A = axes(svgProxy(svg, layer), { x: 60, w: 430, h: 200, xmin: 0, xmax: 150, ymin: 0, ymax: 13, xstep: 25, ystep: 2, xlabel: 't / s', ylabel: 'p.d. across C / V' });
    el('path', { d: pathOf(V, 0, 150, A.X, A.Y, 300), class: 'pd-curve pd-a' }, A.plotG);
    if (tau <= 150) {
      el('line', { x1: A.X(tau), y1: A.y, x2: A.X(tau), y2: A.y + A.h, class: 'pd-line pd-b', 'stroke-dasharray': '4 4' }, A.plotG);
      el('text', { x: A.X(tau) + 4, y: A.y + 14, class: 'pd-tick pd-fill-b' }, A.plotG, `τ = RC = ${fmt(tau, 1)} s`);
      el('line', { x1: A.x, y1: A.Y(V(tau)), x2: A.X(tau), y2: A.Y(V(tau)), class: 'pd-line pd-b', 'stroke-dasharray': '4 4' }, A.plotG);
    }
    const t = tS.value;
    el('circle', { cx: A.X(t), cy: A.Y(V(t)), r: 6, class: 'pd-dot' }, A.plotG);
    el('text', { x: 520, y: 40, class: 'pd-label' }, layer, dis ? 'x = x₀ e^(−t/RC)' : 'V = V₀ (1 − e^(−t/RC))');
    el('text', { x: 520, y: 62, class: 'pd-tick' }, layer, dis ? 'x is Q, V or I' : 'current still decays: I = I₀ e^(−t/RC)');
    el('text', { x: 520, y: 100, class: 'pd-tick' }, layer, `after one τ: ${dis ? '37 %' : '63 %'} of ${dis ? 'start value' : 'final value'}`);
    el('text', { x: 520, y: 120, class: 'pd-tick' }, layer, `after 5τ = ${fmt(5 * tau, 0)} s: ${dis ? 'almost empty' : 'almost full'}`);
    el('text', { x: 520, y: 150, class: 'pd-tick' }, layer, 'supply e.m.f. 12 V');
    out([['V', `${fmt(V(t), 2)} V`, 'a'], ['Q = CV', `${fmt(cS.value * V(t) / 1000, 2)} mC`], ['current', `${fmt(I(t), 1)} µA`, 'b'], ['τ = RC', `${fmt(tau, 1)} s`]]);
  }
  draw();
  note(wrap, 'Exponential change: in every interval of one time constant the quantity falls (or the gap to the final value falls) to 37 % of its value at the start of that interval. Bigger R or C: slower.');
};

// 20.3 Charged particle in a uniform magnetic field.
D['charge-in-b'] = (wrap) => {
  const svg = svgBox(wrap, 720, 280);
  const c = controls(wrap);
  const kinds = { proton: ['Proton', 1.67e-27, 1.6e-19], deuteron: ['Deuteron (²H nucleus)', 3.34e-27, 1.6e-19], alpha: ['α-particle', 6.64e-27, 3.2e-19] };
  const pick = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of Object.entries(kinds)) hel('option', { value: k }, pick, v[0]);
  const bS = slider(c, { label: 'Flux density B', min: 0.05, max: 0.5, step: 0.01, value: num(wrap, 'b', 0.2), unit: 'T' }, () => {});
  const vS = slider(c, { label: 'Speed v', min: 0.5, max: 4, step: 0.1, value: num(wrap, 'v', 2), unit: '× 10⁶ m s⁻¹' }, () => {});
  const out = readout(wrap);
  const field = el('g', {}, svg); const layer = el('g', {}, svg);
  const fx = 200; const fy = 10; const fw = 500; const fh = 260; const k = 600; // px per metre
  for (let x = fx + 20; x < fx + fw; x += 40) for (let y = fy + 20; y < fy + fh; y += 40) { el('circle', { cx: x, cy: y, r: 6, class: 'pd-line pd-muted', fill: 'none', opacity: 0.6 }, field); el('path', { d: `M${x - 4},${y - 4} L${x + 4},${y + 4} M${x + 4},${y - 4} L${x - 4},${y + 4}`, class: 'pd-line pd-muted', opacity: 0.6 }, field); }
  el('rect', { x: fx, y: fy, width: fw, height: fh, class: 'pd-line pd-muted', fill: 'none' }, field);
  el('text', { x: fx + fw - 6, y: fy + fh + 0 - 6, class: 'pd-tick', 'text-anchor': 'end' }, field, 'B into the page');
  let prev = 0; let s = 0;
  const reset = () => { s = 0; }; [pick, bS.input, vS.input].forEach((i) => i.addEventListener('input', reset)); pick.addEventListener('change', reset);
  animate(wrap, (t) => {
    const dt = Math.min(0.05, t - prev); prev = t;
    clear(layer);
    const [, m, q] = kinds[pick.value]; const B = bS.value; const v = vS.value * 1e6;
    const r = (m * v) / (B * q); const R = r * k; const y0 = fy + fh - 20; const cy = y0 - R;
    s += dt * 160; const L = Math.PI * R + 120 + 400;
    if (s > L) s = 0;
    // path: straight in from x=20, then semicircle, then straight out to the left
    let d = `M20,${y0} L${fx},${y0}`;
    d += ` A${R},${R} 0 0 0 ${fx},${y0 - 2 * R} L20,${y0 - 2 * R}`;
    el('path', { d, class: 'pd-curve pd-a', fill: 'none', 'stroke-dasharray': '6 5', opacity: 0.8 }, layer);
    let px; let py; let ang = null;
    if (s < fx - 20) { px = 20 + s; py = y0; } else if (s < fx - 20 + Math.PI * R) { const th = (s - (fx - 20)) / R; px = fx + R * Math.sin(th); py = cy + R * Math.cos(th); ang = th; } else { px = fx - (s - (fx - 20) - Math.PI * R); py = y0 - 2 * R; }
    if (ang !== null) arrow(svg, layer, px, py, px + ((fx - px) * 34) / R, py + ((cy - py) * 34) / R, 'b', { class: 'pd-line pd-b pd-thick' });
    el('circle', { cx: px, cy: py, r: 7, class: 'pd-ball' }, layer);
    if (2 * R > fh - 20) el('text', { x: fx + 10, y: fy + 18, class: 'pd-label pd-fill-c' }, layer, 'radius too big: it leaves through the top');
    out([['radius r = mv/Bq', `${fmt(r * 100, 1)} cm`, 'a'], ['force F = Bqv', `${fmt(B * q * v * 1e14, 2)} × 10⁻¹⁴ N`, 'b'], ['time for a full circle 2πm/Bq', `${fmt(((2 * Math.PI * m) / (B * q)) * 1e9, 0)} ns (independent of v)`]]);
  });
  note(wrap, 'The magnetic force is always at right angles to the velocity, so it does no work: the speed stays constant and the path is a circle. Faster or heavier particles make bigger circles; a stronger field makes smaller ones.');
};

// 21.1–21.2 Alternating current, r.m.s. value, rectification and smoothing.
D['ac-rectify'] = (wrap) => {
  const svg = svgBox(wrap, 720, 250);
  const c = controls(wrap);
  const mode = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of [['ac', 'Alternating p.d.'], ['half', 'Half-wave rectified'], ['full', 'Full-wave rectified'], ['smooth', 'Full-wave + smoothing capacitor']]) { const o = hel('option', { value: k }, mode, v); if (k === (wrap.dataset.mode || 'ac')) o.selected = true; }
  const vS = slider(c, { label: 'Peak p.d. V₀', min: 2, max: 10, step: 0.5, value: num(wrap, 'v0', 8), unit: 'V' }, draw);
  const rcS = slider(c, { label: 'Smoothing: time constant RC', min: 5, max: 100, step: 5, value: 30, unit: 'ms' }, draw);
  mode.addEventListener('change', draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const f = 50; const T = 1000 / f; // ms
  function draw() {
    clear(layer);
    const V0 = vS.value; const m = mode.value;
    const A = axes(svgProxy(svg, layer), { x: 56, w: 450, h: 190, xmin: 0, xmax: 60, ymin: -11, ymax: 11, xstep: 10, ystep: 5, xlabel: 't / ms', ylabel: 'p.d. / V' });
    const raw = (t) => V0 * Math.sin((2 * Math.PI * t) / T);
    const F = { ac: raw, half: (t) => Math.max(0, raw(t)), full: (t) => Math.abs(raw(t)) };
    let fn = F[m];
    if (m === 'smooth') {
      const tau = rcS.value; const pts = []; let v = 0;
      for (let i = 0; i <= 600; i++) { const t = i * 0.1; const s = Math.abs(raw(t)); v = s >= v ? s : v * Math.exp(-0.1 / tau); pts.push(v); }
      fn = (t) => pts[Math.min(600, Math.round(t * 10))];
      el('path', { d: pathOf(F.full, 0, 60, A.X, A.Y, 400), class: 'pd-curve pd-muted', 'stroke-dasharray': '3 4' }, A.plotG);
    }
    el('path', { d: pathOf(fn, 0, 60, A.X, A.Y, 400), class: 'pd-curve pd-a' }, A.plotG);
    if (m === 'ac') {
      const r = V0 / Math.SQRT2;
      for (const s of [1, -1]) el('line', { x1: A.x, y1: A.Y(s * r), x2: A.x + A.w, y2: A.Y(s * r), class: 'pd-line pd-b', 'stroke-dasharray': '6 4' }, A.plotG);
      el('text', { x: A.x + A.w - 4, y: A.Y(r) - 5, class: 'pd-tick pd-fill-b', 'text-anchor': 'end' }, A.plotG, 'V r.m.s.');
    }
    const lines = { ac: ['Sinusoidal a.c., f = 50 Hz', 'V r.m.s. = V₀/√2', 'mean power = ½ × peak power'], half: ['One diode:', 'only half of each cycle passes', 'current flows one way only'], full: ['Four diodes (bridge):', 'both halves pass,', 'all in the same direction'], smooth: ['Capacitor across the load:', 'discharges between peaks', 'bigger RC = smaller ripple'] }[m];
    lines.forEach((tx, i) => el('text', { x: 530, y: 50 + i * 22, class: i ? 'pd-tick' : 'pd-label' }, layer, tx));
    out([['V₀', `${fmt(V0, 1)} V`], ['V r.m.s.', `${fmt(V0 / Math.SQRT2, 2)} V`, 'b'], ['period', `${T} ms`]]);
  }
  draw();
  note(wrap, 'The r.m.s. value is the steady (d.c.) p.d. that would give the same mean power in a resistor. Mains in many countries is 230 V r.m.s., so its peak is about 325 V.');
};

// 22.2 Photoelectric effect.
D.photoelectric = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const metals = { caesium: ['Caesium', 2.1], sodium: ['Sodium', 2.3], zinc: ['Zinc', 4.3] };
  const pick = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of Object.entries(metals)) { const o = hel('option', { value: k }, pick, `${v[0]} (Φ = ${v[1]} eV)`); if (k === (wrap.dataset.metal || 'sodium')) o.selected = true; }
  const lS = slider(c, { label: 'Wavelength λ', min: 200, max: 700, step: 5, value: num(wrap, 'lambda', 450), unit: 'nm' }, () => {});
  const iS = slider(c, { label: 'Intensity', min: 1, max: 10, step: 1, value: 5 }, () => {});
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const colour = (l) => (l < 380 ? 'hsl(275 80% 60%)' : l > 650 ? 'hsl(0 85% 55%)' : `hsl(${Math.round(270 - ((l - 380) / 270) * 270)} 85% 55%)`);
  let es = []; let prev = 0; let acc = 0;
  animate(wrap, (t) => {
    const dt = Math.min(0.05, t - prev); prev = t;
    clear(layer);
    const phi = metals[pick.value][1]; const lam = lS.value; const E = 1240 / lam; const K = E - phi; const f = 3e8 / (lam * 1e-9);
    // lamp beam onto plate
    const plateX = 230;
    el('path', { d: `M40,40 L${plateX},110 L${plateX},170 L40,90 Z`, fill: colour(lam), opacity: 0.12 + iS.value * 0.03 }, layer);
    el('circle', { cx: 40, cy: 65, r: 16, fill: colour(lam), opacity: 0.9 }, layer);
    el('rect', { x: plateX, y: 90, width: 12, height: 100, class: 'pd-body' }, layer);
    el('text', { x: plateX + 6, y: 208, class: 'pd-tick', 'text-anchor': 'middle' }, layer, metals[pick.value][0]);
    if (K > 0) { acc += dt * iS.value * 3; while (acc > 1) { acc -= 1; es.push({ x: plateX + 14, y: 100 + Math.random() * 80, a: (Math.random() - 0.5) * 1.2, s: Math.sqrt(K) * 70 * (0.4 + Math.random() * 0.6) }); } }
    es = es.filter((e) => e.x < 470 && e.y > 0 && e.y < 260);
    for (const e of es) { e.x += Math.cos(e.a) * e.s * dt; e.y += Math.sin(e.a) * e.s * dt; el('circle', { cx: e.x, cy: e.y, r: 3.5, class: 'pd-fill-a' }, layer); }
    if (K <= 0) el('text', { x: plateX + 30, y: 140, class: 'pd-label pd-fill-bad' }, layer, 'no electrons emitted');
    // Ek max against f graph
    const A = axes(svgProxy(svg, layer), { x: 520, y: 14, w: 180, h: 190, xmin: 0, xmax: 15, ymin: -5, ymax: 4, xstep: 5, ystep: 2, xlabel: 'f / 10¹⁴ Hz', ylabel: '' });
    const f0 = (phi * 1.6e-19) / 6.63e-34 / 1e14;
    el('line', { x1: A.X(0), y1: A.Y(-phi), x2: A.X(15), y2: A.Y((6.63e-34 * 15e14) / 1.6e-19 - phi), class: 'pd-line pd-muted', 'stroke-dasharray': '3 4' }, A.plotG);
    el('line', { x1: A.X(f0), y1: A.Y(0), x2: A.X(15), y2: A.Y((6.63e-34 * 15e14) / 1.6e-19 - phi), class: 'pd-line pd-a pd-thick' }, A.plotG);
    el('circle', { cx: A.X(f / 1e14), cy: A.Y(Math.max(0, K)), r: 5, class: 'pd-dot' }, A.plotG);
    el('text', { x: 470, y: 110, class: 'pd-label', transform: 'rotate(-90 470 110)', 'text-anchor': 'middle' }, layer, 'E k max / eV');
    out([['photon energy hf', `${fmt(E, 2)} eV`, 'b'], ['max k.e. = hf − Φ', K > 0 ? `${fmt(K, 2)} eV` : 'none (hf < Φ)', 'a'], ['threshold f₀', `${fmt(f0, 2)} × 10¹⁴ Hz (λ = ${fmt(1240 / phi, 0)} nm)`]]);
  });
  note(wrap, 'One photon gives all its energy to one electron. Brighter light means more photons per second, so more electrons per second, but never faster electrons. Below the threshold frequency nothing is emitted, however bright the light. Graph: gradient = h, y-intercept = −Φ.');
};

// 23.2 Random decay and half-life.
D['half-life'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const hS = slider(c, { label: 'Half-life', min: 1, max: 6, step: 0.5, value: num(wrap, 'half', 2), unit: 's' }, () => reset());
  const go = button(c, '⏸ Pause', () => { go.textContent = anim.toggle() ? '▶ Play' : '⏸ Pause'; });
  button(c, '↺ Restart', () => reset());
  const out = readout(wrap);
  const layer = el('g', {}, svg); const grid = el('g', {}, svg);
  const N0 = 200; let alive = []; let hist = []; let tLocal = 0; let prev = 0; let seed = 3;
  const cells = [];
  for (let i = 0; i < N0; i++) cells.push(el('circle', { cx: 24 + (i % 20) * 13, cy: 30 + Math.floor(i / 20) * 20, r: 5, class: 'pd-fill-a' }, grid));
  function reset() { alive = cells.map(() => true); hist = [[0, N0]]; tLocal = 0; seed += 7; cells.forEach((n) => n.setAttribute('class', 'pd-fill-a')); }
  reset();
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const anim = animate(wrap, (t) => {
    const dt = Math.min(0.05, t - prev); prev = t;
    if (tLocal < 20) {
      tLocal += dt; const lam = Math.LN2 / hS.value; const p = 1 - Math.exp(-lam * dt);
      alive.forEach((a, i) => { if (a && r() < p) { alive[i] = false; cells[i].setAttribute('class', 'pd-fill-muted'); cells[i].setAttribute('opacity', '0.35'); } });
      const n = alive.filter(Boolean).length; hist.push([tLocal, n]);
    }
    clear(layer);
    const A = axes(svgProxy(svg, layer), { x: 340, w: 360, h: 200, xmin: 0, xmax: 20, ymin: 0, ymax: N0, xstep: 2, ystep: 50, xlabel: 't / s', ylabel: 'N undecayed' });
    el('path', { d: pathOf((s) => N0 * Math.exp((-Math.LN2 * s) / hS.value), 0, 20, A.X, A.Y, 200), class: 'pd-curve pd-muted', 'stroke-dasharray': '4 4' }, A.plotG);
    el('path', { d: hist.map(([x, y], i) => `${i ? 'L' : 'M'}${A.X(x).toFixed(1)},${A.Y(y).toFixed(1)}`).join(''), class: 'pd-curve pd-a' }, A.plotG);
    for (let k = 1; k <= 3; k++) { const th = k * hS.value; if (th <= 20) { el('line', { x1: A.X(th), y1: A.Y(N0 / 2 ** k), x2: A.X(th), y2: A.Y(0), class: 'pd-line pd-b', 'stroke-dasharray': '2 4' }, A.plotG); } }
    const n = hist.at(-1)[1];
    el('text', { x: 24, y: 236, class: 'pd-tick' }, layer, 'each dot is one nucleus; grey = decayed');
    out([['time', `${fmt(tLocal, 1)} s`], ['undecayed N', `${n} of ${N0}`, 'a'], ['theory N₀e^(−λt)', fmt(N0 * Math.exp((-Math.LN2 * tLocal) / hS.value), 0)], ['decay constant λ = ln2 / t½', `${fmt(Math.LN2 / hS.value, 3)} s⁻¹`, 'b']]);
  });
  note(wrap, 'You cannot say which nucleus decays next (random), and decay is not affected by temperature or pressure (spontaneous). With many nuclei, the number left falls exponentially and halves every half-life. Dashed curve: N = N₀ e^(−λt).');
};

// 24.1 Attenuation of X-rays.
D.attenuation = (wrap) => {
  const svg = svgBox(wrap, 720, 250);
  const c = controls(wrap);
  const mats = { soft: ['Soft tissue', 0.2], bone: ['Bone', 0.6], lead: ['Lead', 5] };
  const pick = hel('select', { class: 'pd-select' }, c);
  for (const [k, v] of Object.entries(mats)) { const o = hel('option', { value: k }, pick, `${v[0]} (µ ≈ ${v[1]} cm⁻¹)`); if (k === (wrap.dataset.mat || 'bone')) o.selected = true; }
  const xS = slider(c, { label: 'Thickness x', min: 0, max: 10, step: 0.1, value: num(wrap, 'x', 2), unit: 'cm' }, draw);
  pick.addEventListener('change', draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  function draw() {
    clear(layer);
    const mu = mats[pick.value][1]; const x = xS.value; const frac = Math.exp(-mu * x);
    const A = axes(svgProxy(svg, layer), { x: 60, w: 400, h: 190, xmin: 0, xmax: 10, ymin: 0, ymax: 100, xstep: 1, ystep: 25, xlabel: 'thickness x / cm', ylabel: 'I / I₀ (%)' });
    for (const [k, v] of Object.entries(mats)) if (k !== pick.value) el('path', { d: pathOf((s) => 100 * Math.exp(-v[1] * s), 0, 10, A.X, A.Y, 200), class: 'pd-curve pd-muted', 'stroke-dasharray': '4 4' }, A.plotG);
    el('path', { d: pathOf((s) => 100 * Math.exp(-mu * s), 0, 10, A.X, A.Y, 300), class: 'pd-curve pd-a' }, A.plotG);
    const hvt = Math.LN2 / mu;
    if (hvt <= 10) { el('line', { x1: A.X(0), y1: A.Y(50), x2: A.X(hvt), y2: A.Y(50), class: 'pd-line pd-b', 'stroke-dasharray': '4 4' }, A.plotG); el('line', { x1: A.X(hvt), y1: A.Y(50), x2: A.X(hvt), y2: A.Y(0), class: 'pd-line pd-b', 'stroke-dasharray': '4 4' }, A.plotG); }
    el('circle', { cx: A.X(x), cy: A.Y(frac * 100), r: 6, class: 'pd-dot' }, A.plotG);
    // beam through a block
    const bx = 520; const bw = Math.max(4, x * 12);
    el('rect', { x: bx, y: 70, width: bw, height: 100, class: 'pd-body' }, layer);
    el('rect', { x: 480, y: 108, width: 40, height: 24, class: 'pd-area' }, layer);
    el('rect', { x: bx + bw, y: 108, width: 190 - bw, height: 24, class: 'pd-area', opacity: Math.max(0.05, frac) }, layer);
    el('text', { x: 500, y: 100, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'I₀');
    el('text', { x: 690, y: 100, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'I');
    out([['I = I₀ e^(−µx)', `${fmt(frac * 100, 1)} % gets through`, 'a'], ['half-value thickness ln2/µ', `${fmt(hvt, 2)} cm`, 'b']]);
  }
  draw();
  note(wrap, 'Bone absorbs X-rays much more strongly than soft tissue, which gives the contrast in an X-ray image. Dashed curves show the other materials for comparison (values are typical, for illustration).');
};

// 25.2 Black-body spectrum and Wien's law.
D['black-body'] = (wrap) => {
  const svg = svgBox(wrap, 720, 260);
  const c = controls(wrap);
  const tS = slider(c, { label: 'Surface temperature T', min: 2500, max: 12000, step: 100, value: num(wrap, 't', 5800), unit: 'K' }, draw);
  const out = readout(wrap);
  const layer = el('g', {}, svg);
  const B = (l, T) => 1 / (l ** 5 * (Math.exp(0.014388 / (l * T)) - 1));
  const starColour = (T) => (T < 3500 ? '#ff8a4c' : T < 5000 ? '#ffc27a' : T < 6500 ? '#fff1d6' : T < 8500 ? '#f2f5ff' : '#b9cbff');
  function draw() {
    clear(layer);
    const T = tS.value; const lmax = 2.9e-3 / T;
    const peak = Math.max(B(lmax, T), B(2.9e-3 / 5800, 5800));
    const A = axes(svgProxy(svg, layer), { x: 56, w: 450, h: 190, xmin: 0, xmax: 2000, ymin: 0, ymax: 1.05, xstep: 250, ystep: 0.2, xlabel: 'wavelength λ / nm', ylabel: 'intensity (relative)' });
    const vis = el('rect', { x: A.X(380), y: A.y, width: A.X(700) - A.X(380), height: A.h, class: 'pd-ring' }, A.plotG);
    vis.setAttribute('opacity', '0.8');
    el('text', { x: A.X(540), y: A.y + A.h - 6, class: 'pd-tick', 'text-anchor': 'middle' }, A.plotG, 'visible');
    el('path', { d: pathOf((n) => B(Math.max(n, 20) * 1e-9, 5800) / peak, 20, 2000, A.X, A.Y, 300), class: 'pd-curve pd-muted', 'stroke-dasharray': '4 4' }, A.plotG);
    el('path', { d: pathOf((n) => B(Math.max(n, 20) * 1e-9, T) / peak, 20, 2000, A.X, A.Y, 400), class: 'pd-curve pd-a' }, A.plotG);
    el('line', { x1: A.X(lmax * 1e9), y1: A.y, x2: A.X(lmax * 1e9), y2: A.y + A.h, class: 'pd-line pd-b', 'stroke-dasharray': '3 4' }, A.plotG);
    el('circle', { cx: 620, cy: 100, r: 44, fill: starColour(T), stroke: 'none' }, layer);
    el('text', { x: 620, y: 170, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'colour of the star');
    el('text', { x: 620, y: 190, class: 'pd-tick', 'text-anchor': 'middle' }, layer, 'dashed: the Sun, 5800 K');
    out([['λ max = 2.9 × 10⁻³ / T', `${fmt(lmax * 1e9, 0)} nm`, 'b'], ['power per m² ∝ T⁴', `${fmt((T / 5800) ** 4, 2)} × the Sun's`, 'a']]);
  }
  draw();
  note(wrap, 'Hotter stars peak at shorter wavelengths (Wien\'s displacement law) and emit far more power from each square metre (Stefan–Boltzmann law, L = 4πσr²T⁴).');
};

export const DIAGRAMS = Object.keys(D);
// Names shown in the composer's "Interactive diagram" list.
export const DIAGRAM_LABELS = {
  accuracy: 'Precision and accuracy (target)',
  'uncertainty-calc': 'Combining uncertainties calculator',
  vernier: 'Vernier calipers reading',
  'vector-add': 'Adding vectors (drag)',
  resolve: 'Resolving a vector into components',
  'motion-graphs': 's–t and v–t graphs (gradient and area)',
  projectile: 'Projectile motion',
  'free-fall': 'Measuring g (h against t²)',
  'terminal-velocity': 'Falling with air resistance (terminal velocity)',
  collision: 'Collisions and conservation of momentum',
  moments: 'Balancing a beam (principle of moments)',
  upthrust: 'Pressure with depth and upthrust',
  'energy-track': 'Energy on a track (GPE, KE, thermal)',
  'force-extension': 'Force–extension, elastic and plastic',
  wave: 'Progressive wave (transverse / longitudinal)',
  doppler: 'Doppler effect (moving source)',
  malus: 'Polarisation and Malus\'s law',
  stationary: 'Stationary waves and harmonics',
  'double-slit': 'Young\'s double slit fringes',
  'two-source': 'Two-source interference pattern',
  grating: 'Diffraction grating orders',
  'iv-curves': 'I–V characteristics (resistor, lamp, diode)',
  'internal-resistance': 'e.m.f. and internal resistance',
  'potential-divider': 'Potential divider (with LDR / thermistor)',
  'alpha-scattering': 'Rutherford α-particle scattering',
  'circular-motion': 'Uniform circular motion (cut the string)',
  'grav-field': 'Gravitational field strength and potential',
  'heating-curve': 'Heating curve of water (specific and latent heat)',
  'gas-particles': 'Gas particles in a box (kinetic theory)',
  shm: 'Simple harmonic motion: mass on a spring',
  resonance: 'Resonance and damping',
  'charge-deflection': 'Electron between charged plates',
  'capacitor-rc': 'Capacitor charging and discharging',
  'charge-in-b': 'Charged particle in a magnetic field',
  'ac-rectify': 'A.c., r.m.s. and rectification',
  photoelectric: 'Photoelectric effect',
  'half-life': 'Random decay and half-life',
  attenuation: 'X-ray attenuation',
  'black-body': 'Black-body spectrum and Wien\'s law',
};

export function renderDiagrams(root) {
  root.querySelectorAll('.pp-dia[data-dia]').forEach((wrap) => {
    if (wrap.__pd) return; wrap.__pd = true;
    const fn = D[wrap.dataset.dia];
    clear(wrap);
    if (wrap.dataset.title) hel('p', { class: 'pd-title' }, wrap, wrap.dataset.title);
    if (!fn) { hel('p', { class: 'pd-note' }, wrap, `Unknown diagram "${wrap.dataset.dia}".`); return; }
    try { fn(wrap); } catch (e) { hel('p', { class: 'pd-note' }, wrap, `Diagram could not be drawn: ${e.message}`); console.error(e); }
  });
}
