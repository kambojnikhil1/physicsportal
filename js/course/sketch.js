// Drawing pad for written answers: pen, colour pencil, highlighter, eraser,
// lines, arrows, boxes, circles, text, pictures, on plain, grid or lined paper.
//
//   const blob = await openSketch({ background });  // null if cancelled
//
// background: an image Blob/URL to draw on (e.g. editing an earlier drawing).
// The picture is returned as WebP (PNG if the browser cannot make WebP).
import { h } from '../ui.js';

const W = 1400; const H = 900;
const COLORS = ['#111827', '#2563eb', '#dc2626', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777', '#a16207', '#6b7280'];
const TOOLS = [
  ['pen', '🖊️', 'Pen'], ['pencil', '✏️', 'Colour pencil'], ['marker', '🖍️', 'Highlighter'], ['eraser', '🧽', 'Eraser'],
  ['line', '／', 'Straight line'], ['arrow', '➚', 'Arrow (forces, rays)'], ['rect', '▭', 'Box'], ['ellipse', '◯', 'Circle'],
  ['text', 'T', 'Text'], ['move', '✋', 'Move or resize a picture'],
];

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Could not open that picture.'));
    img.src = src;
  });
}

export function openSketch({ background = null, title = 'Draw your answer' } = {}) {
  return new Promise((resolve) => {
    const ops = []; const redo = [];
    let tool = 'pen'; let color = COLORS[0]; let size = 4; let paper = 'grid'; let fill = false;
    let live = null; let selImg = null; let drag = null;

    const paperCv = h('canvas', { class: 'sk-paper', width: W, height: H });
    const inkCv = h('canvas', { class: 'sk-ink', width: W, height: H });
    const textIn = h('input', { class: 'sk-text', type: 'text', placeholder: 'Type, then Enter', hidden: true });
    const stage = h('div', { class: 'sk-stage' }, paperCv, inkCv, textIn);
    const pctx = paperCv.getContext('2d'); const ctx = inkCv.getContext('2d');

    // ---------- Drawing ----------
    function drawPaper() {
      pctx.fillStyle = '#ffffff'; pctx.fillRect(0, 0, W, H);
      if (paper === 'grid') {
        for (let x = 0; x <= W; x += 20) { pctx.strokeStyle = x % 100 === 0 ? 'rgba(37,99,235,.28)' : 'rgba(37,99,235,.11)'; pctx.lineWidth = x % 100 === 0 ? 1.3 : 1; pctx.beginPath(); pctx.moveTo(x + 0.5, 0); pctx.lineTo(x + 0.5, H); pctx.stroke(); }
        for (let y = 0; y <= H; y += 20) { pctx.strokeStyle = y % 100 === 0 ? 'rgba(37,99,235,.28)' : 'rgba(37,99,235,.11)'; pctx.lineWidth = y % 100 === 0 ? 1.3 : 1; pctx.beginPath(); pctx.moveTo(0, y + 0.5); pctx.lineTo(W, y + 0.5); pctx.stroke(); }
      } else if (paper === 'lined') {
        pctx.strokeStyle = 'rgba(37,99,235,.22)'; pctx.lineWidth = 1;
        for (let y = 60; y < H; y += 40) { pctx.beginPath(); pctx.moveTo(0, y + 0.5); pctx.lineTo(W, y + 0.5); pctx.stroke(); }
        pctx.strokeStyle = 'rgba(220,38,38,.35)'; pctx.beginPath(); pctx.moveTo(80.5, 0); pctx.lineTo(80.5, H); pctx.stroke();
      }
    }

    function strokePath(c, pts) {
      c.beginPath();
      if (pts.length === 1) { c.arc(pts[0][0], pts[0][1], c.lineWidth / 2, 0, Math.PI * 2); c.fillStyle = c.strokeStyle; c.fill(); return; }
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2; const my = (pts[i][1] + pts[i + 1][1]) / 2;
        c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const l = pts[pts.length - 1]; c.lineTo(l[0], l[1]); c.stroke();
    }

    function drawOp(c, op) {
      c.save();
      c.lineCap = 'round'; c.lineJoin = 'round';
      if (op.type === 'image') {
        c.drawImage(op.img, op.x, op.y, op.w, op.h);
      } else if (op.type === 'stroke') {
        c.strokeStyle = op.color;
        if (op.tool === 'eraser') { c.globalCompositeOperation = 'destination-out'; c.strokeStyle = '#000'; c.lineWidth = op.size * 4; strokePath(c, op.pts); }
        else if (op.tool === 'marker') { c.globalAlpha = 0.32; c.lineCap = 'square'; c.lineWidth = op.size * 4.5; strokePath(c, op.pts); }
        else if (op.tool === 'pencil') {
          // Grainy colour-pencil look: a few thin offset passes.
          c.lineWidth = Math.max(1, op.size * 0.7);
          [[0, 0, 0.55], [0.9, 0.6, 0.35], [-0.7, 0.8, 0.3], [0.5, -0.9, 0.25]].forEach(([dx, dy, a]) => {
            c.globalAlpha = a; strokePath(c, op.pts.map(([x, y]) => [x + dx, y + dy]));
          });
        } else { c.lineWidth = op.size; strokePath(c, op.pts); }
      } else if (op.type === 'shape') {
        c.strokeStyle = op.color; c.fillStyle = op.color; c.lineWidth = op.size;
        const { x1, y1, x2, y2 } = op;
        if (op.shape === 'line' || op.shape === 'arrow') {
          c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
          if (op.shape === 'arrow') {
            const a = Math.atan2(y2 - y1, x2 - x1); const L = 14 + op.size * 2.5;
            c.beginPath(); c.moveTo(x2, y2);
            c.lineTo(x2 - L * Math.cos(a - 0.42), y2 - L * Math.sin(a - 0.42));
            c.lineTo(x2 - L * Math.cos(a + 0.42), y2 - L * Math.sin(a + 0.42));
            c.closePath(); c.fill();
          }
        } else if (op.shape === 'rect') {
          c.beginPath(); c.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
          if (op.fill) { c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; } c.stroke();
        } else if (op.shape === 'ellipse') {
          c.beginPath(); c.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
          if (op.fill) { c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; } c.stroke();
        }
      } else if (op.type === 'text') {
        c.fillStyle = op.color; c.font = `600 ${op.px}px Inter, system-ui, sans-serif`; c.textBaseline = 'top';
        op.text.split('\n').forEach((line, i) => c.fillText(line, op.x, op.y + i * op.px * 1.25));
      }
      c.restore();
    }

    function redraw() {
      ctx.clearRect(0, 0, W, H);
      ops.forEach((op) => drawOp(ctx, op));
      if (live) drawOp(ctx, live);
      if (selImg) {
        ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2;
        ctx.strokeRect(selImg.x, selImg.y, selImg.w, selImg.h);
        ctx.setLineDash([]); ctx.fillStyle = '#2563eb';
        ctx.fillRect(selImg.x + selImg.w - 12, selImg.y + selImg.h - 12, 24, 24);
        ctx.restore();
      }
      undoBtn.disabled = !ops.length; redoBtn.disabled = !redo.length;
    }
    const push = (op) => { ops.push(op); redo.length = 0; redraw(); };

    // ---------- Pointer input ----------
    const pos = (e) => { const r = inkCv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
    const hitImg = ([x, y]) => [...ops].reverse().find((o) => o.type === 'image' && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
    inkCv.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      inkCv.setPointerCapture(e.pointerId);
      const p = pos(e);
      if (tool === 'text') { startText(p); return; }
      if (tool === 'move') {
        const im = selImg && p[0] > selImg.x + selImg.w - 26 && p[1] > selImg.y + selImg.h - 26 && p[0] < selImg.x + selImg.w + 14 && p[1] < selImg.y + selImg.h + 14 ? selImg : hitImg(p);
        selImg = im || null;
        if (im) drag = { img: im, start: p, orig: { ...im }, resize: p[0] > im.x + im.w - 26 && p[1] > im.y + im.h - 26 };
        redraw(); return;
      }
      const w = e.pointerType === 'pen' && e.pressure ? size * (0.55 + e.pressure) : size;
      if (['pen', 'pencil', 'marker', 'eraser'].includes(tool)) live = { type: 'stroke', tool, color, size: w, pts: [p] };
      else live = { type: 'shape', shape: tool, color, size, fill, x1: p[0], y1: p[1], x2: p[0], y2: p[1] };
      redraw();
    });
    inkCv.addEventListener('pointermove', (e) => {
      if (drag) {
        const p = pos(e); const dx = p[0] - drag.start[0]; const dy = p[1] - drag.start[1];
        if (drag.resize) { const r = drag.orig.h / drag.orig.w; drag.img.w = Math.max(40, drag.orig.w + dx); drag.img.h = drag.img.w * r; }
        else { drag.img.x = drag.orig.x + dx; drag.img.y = drag.orig.y + dy; }
        redraw(); return;
      }
      if (!live) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (live.type === 'stroke') evs.forEach((ev) => live.pts.push(pos(ev)));
      else {
        let [x, y] = pos(e);
        if (e.shiftKey && (live.shape === 'line' || live.shape === 'arrow')) {
          // Snap to 0/45/90 degrees.
          const a = Math.round(Math.atan2(y - live.y1, x - live.x1) / (Math.PI / 4)) * (Math.PI / 4); const d = Math.hypot(x - live.x1, y - live.y1);
          x = live.x1 + d * Math.cos(a); y = live.y1 + d * Math.sin(a);
        }
        live.x2 = x; live.y2 = y;
      }
      redraw();
    });
    const end = () => {
      if (drag) { drag = null; redo.length = 0; redraw(); return; }
      if (!live) return;
      const op = live; live = null;
      if (op.type === 'shape' && Math.hypot(op.x2 - op.x1, op.y2 - op.y1) < 3) { redraw(); return; }
      push(op);
    };
    inkCv.addEventListener('pointerup', end);
    inkCv.addEventListener('pointercancel', end);

    function startText([x, y]) {
      const r = inkCv.getBoundingClientRect(); const s = r.width / W;
      const px = Math.round(14 + size * 3);
      textIn.hidden = false; textIn.value = '';
      Object.assign(textIn.style, { left: `${x * s}px`, top: `${y * s}px`, fontSize: `${px * s}px`, color });
      textIn.focus();
      textIn.onkeydown = (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(); } else if (ev.key === 'Escape') { ev.stopPropagation(); textIn.hidden = true; }
      };
      textIn.onblur = finish;
      function finish() {
        textIn.onblur = null;
        if (!textIn.hidden && textIn.value.trim()) push({ type: 'text', text: textIn.value, x, y, px, color });
        textIn.hidden = true;
      }
    }

    async function addPicture(src) {
      try {
        const img = await loadImage(src);
        const k = Math.min(1, (W * 0.7) / img.width, (H * 0.8) / img.height);
        const op = { type: 'image', img, w: img.width * k, h: img.height * k };
        op.x = (W - op.w) / 2; op.y = (H - op.h) / 2;
        push(op); selImg = op; setTool('move');
      } catch (e) { alert(e.message); }
    }

    // ---------- Toolbar ----------
    const toolBtns = TOOLS.map(([id, icon, label]) => h('button', { type: 'button', class: 'sk-btn', title: label, 'aria-label': label, onclick: () => setTool(id) }, icon));
    function setTool(t) {
      tool = t;
      toolBtns.forEach((b, i) => b.classList.toggle('on', TOOLS[i][0] === t));
      inkCv.style.cursor = t === 'move' ? 'move' : t === 'text' ? 'text' : 'crosshair';
      if (t !== 'move') { selImg = null; redraw(); }
    }
    const swatches = COLORS.map((c) => h('button', { type: 'button', class: 'sk-swatch', title: c, style: { background: c }, onclick: () => setColor(c) }));
    const custom = h('input', { type: 'color', class: 'sk-custom', value: '#2563eb', title: 'Any colour', oninput: (e) => setColor(e.target.value) });
    function setColor(c) {
      color = c;
      swatches.forEach((s) => s.classList.toggle('on', s.title === c));
      if (['eraser', 'move'].includes(tool)) setTool('pen');
    }
    const sizeIn = h('input', { type: 'range', min: 1, max: 16, value: size, title: 'Thickness', oninput: (e) => { size = Number(e.target.value); } });
    const fillBtn = h('button', { type: 'button', class: 'sk-btn', title: 'Shade inside boxes and circles', onclick: () => { fill = !fill; fillBtn.classList.toggle('on', fill); } }, '◐');
    const paperSel = h('select', { class: 'sk-select', title: 'Paper', onchange: (e) => { paper = e.target.value; drawPaper(); } },
      h('option', { value: 'grid' }, '▦ Graph paper'), h('option', { value: 'lined' }, '☰ Lined'), h('option', { value: 'plain' }, '▢ Plain'));
    const undoBtn = h('button', { type: 'button', class: 'sk-btn', title: 'Undo (Ctrl+Z)', onclick: () => { if (ops.length) { redo.push(ops.pop()); selImg = null; redraw(); } } }, '↶');
    const redoBtn = h('button', { type: 'button', class: 'sk-btn', title: 'Redo (Ctrl+Y)', onclick: () => { if (redo.length) { ops.push(redo.pop()); redraw(); } } }, '↷');
    const clearBtn = h('button', { type: 'button', class: 'sk-btn', title: 'Clear everything', onclick: () => { if (ops.length && confirm('Clear the whole drawing?')) { ops.length = 0; redo.length = 0; selImg = null; redraw(); } } }, '🗑');
    const picIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { const f = e.target.files[0]; if (f) addPicture(URL.createObjectURL(f)); e.target.value = ''; } });
    const picBtn = h('button', { type: 'button', class: 'sk-btn', title: 'Add a picture (then drag to move, corner to resize)', onclick: () => picIn.click() }, '🖼️');

    const doneBtn = h('button', { type: 'button', class: 'btn', onclick: save }, '✓ Add to my answer');
    const cancelBtn = h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Cancel');
    const bar = h('div', { class: 'sk-bar' },
      h('div', { class: 'sk-group' }, toolBtns),
      h('div', { class: 'sk-group sk-colors' }, swatches, custom),
      h('label', { class: 'sk-group sk-size' }, h('span', '●'), sizeIn, h('span', { class: 'big' }, '●')),
      h('div', { class: 'sk-group' }, fillBtn, picBtn, picIn, paperSel),
      h('div', { class: 'sk-group' }, undoBtn, redoBtn, clearBtn));

    const back = h('div', { class: 'sk-back' },
      h('div', { class: 'sk-box', role: 'dialog', 'aria-label': title },
        h('div', { class: 'sk-head' }, h('strong', `🎨 ${title}`), h('span', { class: 'muted small sk-hint' }, 'Shift = straight lines at 0°/45°/90°'), h('span', { class: 'tb-grow' }), cancelBtn, doneBtn),
        bar, h('div', { class: 'sk-wrap' }, stage)));

    function onKey(e) {
      if (!textIn.hidden) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redoBtn : undoBtn).click(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redoBtn.click(); }
      else if (e.key === 'Escape') close(null);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selImg) { const i = ops.indexOf(selImg); if (i >= 0) ops.splice(i, 1); selImg = null; redraw(); }
    }
    function close(v) { back.remove(); document.removeEventListener('keydown', onKey); document.documentElement.style.overflow = ''; resolve(v); }
    function save() {
      selImg = null; redraw();
      if (!ops.length) { close(null); return; }
      const out = h('canvas', { width: W, height: H });
      const o = out.getContext('2d');
      o.drawImage(paperCv, 0, 0); o.drawImage(inkCv, 0, 0);
      out.toBlob((b) => {
        if (b && b.type === 'image/webp') close(b);
        else out.toBlob((p) => close(p), 'image/png');
      }, 'image/webp', 0.92);
    }

    document.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    document.body.append(back);
    setTool('pen'); setColor(color); drawPaper(); redraw();
    if (background) {
      paper = 'plain'; paperSel.value = 'plain'; drawPaper();
      const src = typeof background === 'string' ? background : URL.createObjectURL(background);
      loadImage(src).then((img) => { ops.unshift({ type: 'image', img, x: 0, y: 0, w: W, h: H }); redraw(); }).catch(() => {});
    }
  });
}
