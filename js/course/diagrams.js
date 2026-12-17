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
  el('text', { x: 12, y: y + h / 2, class: 'pd-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${y + h / 2})` }, g, ylabel);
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

// ---------- Public ------------------------------------------------------------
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
