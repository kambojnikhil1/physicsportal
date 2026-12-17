// Interactive HTML5 Canvas Physics Simulators.
// Available directly on the homepage without logging in, and at #/simulators.
import { h, clear, card, pageHead, badge, add } from '../ui.js';

export const SIMULATORS = [
  {
    id: 'projectile',
    title: 'Projectile Motion',
    level: 'IGCSE / AS',
    formula: 'R = (v² sin 2θ) / g',
    summary: 'Explore parabolic trajectories, time of flight, maximum height, and range across different planets.',
  },
  {
    id: 'pendulum',
    title: 'Simple Pendulum & SHM',
    level: 'IGCSE / A2',
    formula: 'T = 2π √(L / g)',
    summary: 'Investigate period, amplitude, energy exchange, and damping in simple harmonic motion.',
  },
  {
    id: 'waves',
    title: 'Wave Superposition',
    level: 'IGCSE / AS',
    formula: 'y = y₁ + y₂ · v = fλ',
    summary: 'Combine two waves with adjustable frequency, amplitude, and phase difference to see interference.',
  },
  {
    id: 'circuit',
    title: 'Ohm’s Law & DC Circuits',
    level: 'IGCSE / AS',
    formula: 'V = IR · P = VI',
    summary: 'Compare series and parallel resistor circuits with live ammeter, voltmeter, and current drift.',
  },
];

function palette() {
  const cs = getComputedStyle(document.documentElement);
  return {
    ink: cs.getPropertyValue('--ink').trim() || '#e7ecff',
    muted: cs.getPropertyValue('--muted').trim() || '#98a3c7',
    accent: cs.getPropertyValue('--accent').trim() || '#38bdf8',
    accent2: cs.getPropertyValue('--accent-2').trim() || '#a78bfa',
    good: cs.getPropertyValue('--good').trim() || '#4ade80',
    warn: cs.getPropertyValue('--warn').trim() || '#fbbf24',
    bad: cs.getPropertyValue('--bad').trim() || '#f87171',
    line: cs.getPropertyValue('--line').trim() || 'rgba(150,170,255,0.2)',
    bg: document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#070c1f',
  };
}

function sliderControl(label, min, max, step, value, unit, onChange) {
  const valEl = h('span', { class: 'sim-val' }, `${value}${unit}`);
  const inp = h('input', {
    type: 'range', min, max, step, value,
    oninput: (e) => {
      const v = Number(e.target.value);
      valEl.textContent = `${v}${unit}`;
      onChange(v);
    },
  });
  return h('label', { class: 'sim-ctrl' },
    h('div', { class: 'sim-ctrl-head' }, h('span', label), valEl),
    inp);
}

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(300, Math.round(rect.width || 640));
  const hPx = Math.max(240, Math.round(rect.height || 320));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== w * dpr || canvas.height !== hPx * dpr) {
    canvas.width = w * dpr;
    canvas.height = hPx * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h: hPx };
}

function mountProjectile(canvas, controlsBox, readoutBox) {
  const p = { v0: 28, angle: 45, g: 9.81, showVec: true, running: true, t: 0, trail: [] };
  const reset = () => { p.t = 0; p.trail = []; };

  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    if (!p.running && p.t >= flightTime()) reset();
    p.running = !p.running;
    playBtn.textContent = p.running ? 'Pause' : 'Launch';
  } }, 'Pause');

  const planetBtn = (label, gVal) => h('button', { class: 'btn ghost small', type: 'button', onclick: () => {
    p.g = gVal;
    gSlider.querySelector('input').value = gVal;
    gSlider.querySelector('.sim-val').textContent = `${gVal} m/s²`;
    reset();
  } }, label);

  const gSlider = sliderControl('Gravity (g)', 1.5, 20, 0.1, p.g, ' m/s²', (v) => { p.g = v; reset(); });

  clear(controlsBox).append(
    sliderControl('Launch speed (v₀)', 5, 45, 1, p.v0, ' m/s', (v) => { p.v0 = v; reset(); }),
    sliderControl('Angle (θ)', 5, 85, 1, p.angle, '°', (v) => { p.angle = v; reset(); }),
    gSlider,
    h('div', { class: 'actions' },
      playBtn,
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => { reset(); p.running = true; playBtn.textContent = 'Pause'; } }, 'Reset'),
      planetBtn('Earth', 9.81),
      planetBtn('Moon', 1.62),
      planetBtn('Mars', 3.71)),
  );

  const flightTime = () => (2 * p.v0 * Math.sin((p.angle * Math.PI) / 180)) / p.g;

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const rad = (p.angle * Math.PI) / 180;
    const vx = p.v0 * Math.cos(rad);
    const vy0 = p.v0 * Math.sin(rad);
    const totalT = flightTime();
    const maxH = (vy0 * vy0) / (2 * p.g);
    const range = vx * totalT;

    if (p.running) {
      p.t += dt;
      if (p.t >= totalT) {
        p.t = totalT;
        p.running = false;
        playBtn.textContent = 'Launch';
      }
    }

    const scale = Math.min((w - 70) / Math.max(range, 40), (H - 65) / Math.max(maxH, 15));
    const ox = 36;
    const oy = H - 32;

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, H);

    // Grid
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    for (let gx = ox; gx < w - 16; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, 16); ctx.lineTo(gx, oy); ctx.stroke();
    }
    for (let gy = oy; gy > 16; gy -= 48) {
      ctx.beginPath(); ctx.moveTo(ox, gy); ctx.lineTo(w - 16, gy); ctx.stroke();
    }

    // Ground
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, oy); ctx.lineTo(w - 16, oy); ctx.stroke();

    // Theoretical trajectory arc
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = c.accent2;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const ti = (totalT * i) / 60;
      const px = ox + vx * ti * scale;
      const py = oy - (vy0 * ti - 0.5 * p.g * ti * ti) * scale;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Current ball
    const x = vx * p.t;
    const y = Math.max(0, vy0 * p.t - 0.5 * p.g * p.t * p.t);
    const vy = vy0 - p.g * p.t;
    const cx = ox + x * scale;
    const cy = oy - y * scale;

    if (p.trail.length === 0 || Math.hypot(cx - p.trail[p.trail.length - 1][0], cy - p.trail[p.trail.length - 1][1]) > 5) {
      p.trail.push([cx, cy]);
    }

    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    p.trail.forEach(([tx, ty], i) => { if (i === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty); });
    ctx.stroke();

    // Velocity vector
    if (p.showVec) {
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + vx * 1.4, cy - vy * 1.4);
      ctx.stroke();
    }

    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${range.toFixed(1)} m`), 'Range'),
      h('span', { class: 'sim-stat' }, h('strong', `${maxH.toFixed(1)} m`), 'Max height'),
      h('span', { class: 'sim-stat' }, h('strong', `${totalT.toFixed(2)} s`), 'Flight time'),
      h('span', { class: 'sim-stat' }, h('strong', `${Math.hypot(vx, vy).toFixed(1)} m/s`), 'Speed'),
    );
  };
}

function mountPendulum(canvas, controlsBox, readoutBox) {
  const s = { L: 1.5, g: 9.81, theta0: 25, damping: 0.02, t: 0, running: true, history: [] };
  const reset = () => { s.t = 0; s.history = []; };

  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Resume';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Length (L)', 0.4, 3.0, 0.1, s.L, ' m', (v) => { s.L = v; reset(); }),
    sliderControl('Start angle (θ₀)', 5, 45, 1, s.theta0, '°', (v) => { s.theta0 = v; reset(); }),
    sliderControl('Gravity (g)', 1.6, 20, 0.2, s.g, ' m/s²', (v) => { s.g = v; reset(); }),
    sliderControl('Damping', 0, 0.25, 0.01, s.damping, '', (v) => { s.damping = v; }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: reset }, 'Reset')),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const omega = Math.sqrt(s.g / s.L);
    const period = (2 * Math.PI) / omega;

    if (s.running) s.t += dt;
    const amp = ((s.theta0 * Math.PI) / 180) * Math.exp(-s.damping * s.t);
    const theta = amp * Math.cos(omega * s.t);
    const vel = -amp * omega * Math.sin(omega * s.t);

    s.history.push(theta);
    if (s.history.length > 140) s.history.shift();

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, H);

    const pivotX = w * 0.34;
    const pivotY = 34;
    const pxLen = 65 + s.L * 56;
    const bobX = pivotX + pxLen * Math.sin(theta);
    const bobY = pivotY + pxLen * Math.cos(theta);

    // Support bar & equilibrium line
    ctx.strokeStyle = c.line;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(pivotX, pivotY + pxLen + 20); ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(pivotX - 45, pivotY); ctx.lineTo(pivotX + 45, pivotY); ctx.stroke();

    // Rod
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(bobX, bobY); ctx.stroke();

    // Bob
    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.arc(bobX, bobY, 13, 0, Math.PI * 2); ctx.fill();

    // Mini angle-time graph on right
    const gx = w * 0.6;
    const gw = w - gx - 20;
    const gy = H / 2;
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, 32, gw, H - 64);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + gw, gy); ctx.stroke();

    ctx.strokeStyle = c.accent2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    s.history.forEach((ang, i) => {
      const px = gx + (i / 140) * gw;
      const py = gy - (ang / 0.85) * ((H - 80) / 2);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = c.muted;
    ctx.font = '12px Inter, sans-serif';
    ctx.fillText('θ(t) oscillation', gx + 8, 48);

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${period.toFixed(2)} s`), 'Period T'),
      h('span', { class: 'sim-stat' }, h('strong', `${(1 / period).toFixed(2)} Hz`), 'Frequency f'),
      h('span', { class: 'sim-stat' }, h('strong', `${((theta * 180) / Math.PI).toFixed(1)}°`), 'Angle θ'),
      h('span', { class: 'sim-stat' }, h('strong', `${(vel * s.L).toFixed(2)} m/s`), 'Tangential v'),
    );
  };
}

function mountWaves(canvas, controlsBox, readoutBox) {
  const s = { f1: 2.0, f2: 2.0, a1: 36, a2: 36, phase: 0, running: true, t: 0 };
  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Resume';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Wave 1 frequency', 0.5, 5, 0.25, s.f1, ' Hz', (v) => { s.f1 = v; }),
    sliderControl('Wave 2 frequency', 0.5, 5, 0.25, s.f2, ' Hz', (v) => { s.f2 = v; }),
    sliderControl('Wave 1 amplitude', 0, 50, 2, s.a1, ' px', (v) => { s.a1 = v; }),
    sliderControl('Phase diff (Δφ)', 0, 360, 15, s.phase, '°', (v) => { s.phase = v; }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: () => { s.t = 0; } }, 'Reset')),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    if (s.running) s.t += dt;

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, H);

    const mid1 = H * 0.28;
    const midSum = H * 0.72;
    const phi = (s.phase * Math.PI) / 180;

    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(16, mid1); ctx.lineTo(w - 16, mid1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, midSum); ctx.lineTo(w - 16, midSum); ctx.stroke();

    const plot = (mid, fn, color, lw = 2) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let x = 16; x <= w - 16; x += 3) {
        const xn = (x - 16) / (w - 32);
        const y = mid - fn(xn);
        if (x === 16) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    const y1 = (xn) => s.a1 * 0.65 * Math.sin(2 * Math.PI * (s.f1 * xn - s.t * 0.9));
    const y2 = (xn) => s.a2 * 0.65 * Math.sin(2 * Math.PI * (s.f2 * xn - s.t * 0.9) + phi);

    plot(mid1, y1, c.accent, 1.8);
    plot(mid1, y2, c.accent2, 1.8);
    plot(midSum, (xn) => y1(xn) + y2(xn), c.good, 2.5);

    ctx.fillStyle = c.muted;
    ctx.font = '12px Inter, sans-serif';
    ctx.fillText('Component waves y₁ & y₂', 20, 22);
    ctx.fillText('Resultant superposition y = y₁ + y₂', 20, H * 0.52);

    const interference = s.f1 === s.f2
      ? (s.phase === 0 || s.phase === 360 ? 'Constructive' : s.phase === 180 ? 'Destructive' : 'Partial')
      : 'Beats / Mixed';

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', interference), 'Interference'),
      h('span', { class: 'sim-stat' }, h('strong', `${Math.abs(s.f1 - s.f2).toFixed(2)} Hz`), 'Beat freq |f₁−f₂|'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.phase}°`), 'Phase Δφ'),
    );
  };
}

function mountCircuit(canvas, controlsBox, readoutBox) {
  const s = { V: 12, R1: 10, R2: 20, mode: 'series', phase: 0 };
  const modeBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.mode = s.mode === 'series' ? 'parallel' : 'series';
    modeBtn.textContent = s.mode === 'series' ? 'Switch to Parallel' : 'Switch to Series';
  } }, 'Switch to Parallel');

  clear(controlsBox).append(
    sliderControl('Battery EMF (V)', 1, 24, 1, s.V, ' V', (v) => { s.V = v; }),
    sliderControl('Resistor R₁', 2, 60, 2, s.R1, ' Ω', (v) => { s.R1 = v; }),
    sliderControl('Resistor R₂', 2, 60, 2, s.R2, ' Ω', (v) => { s.R2 = v; }),
    h('div', { class: 'actions' }, modeBtn),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const req = s.mode === 'series' ? s.R1 + s.R2 : (s.R1 * s.R2) / (s.R1 + s.R2);
    const I = s.V / req;
    const P = s.V * I;

    s.phase = (s.phase + dt * Math.min(I * 28, 180)) % 36;

    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, H);

    const lx = w * 0.18;
    const rx = w * 0.82;
    const ty = 54;
    const by = H - 48;

    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ty, rx - lx, by - ty);

    // Battery on left edge
    const my = (ty + by) / 2;
    ctx.fillStyle = c.bg;
    ctx.fillRect(lx - 14, my - 22, 28, 44);
    ctx.strokeStyle = c.warn;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(lx - 14, my - 8); ctx.lineTo(lx + 14, my - 8); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(lx - 8, my + 8); ctx.lineTo(lx + 8, my + 8); ctx.stroke();

    ctx.fillStyle = c.ink;
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.fillText(`${s.V} V`, lx + 18, my + 4);

    const drawResistor = (cx, cy, label, val) => {
      ctx.fillStyle = c.bg;
      ctx.fillRect(cx - 34, cy - 13, 68, 26);
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - 32, cy - 11, 64, 22);
      ctx.fillStyle = c.ink;
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText(`${label}: ${val}Ω`, cx - 24, cy + 4);
    };

    if (s.mode === 'series') {
      drawResistor(w * 0.4, ty, 'R₁', s.R1);
      drawResistor(w * 0.65, ty, 'R₂', s.R2);
    } else {
      const midY = (ty + by) / 2;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(lx + (rx - lx) * 0.25, ty); ctx.lineTo(lx + (rx - lx) * 0.25, midY); ctx.lineTo(rx - (rx - lx) * 0.15, midY); ctx.lineTo(rx - (rx - lx) * 0.15, ty); ctx.stroke();
      drawResistor(w * 0.52, ty, 'R₁', s.R1);
      drawResistor(w * 0.52, midY, 'R₂', s.R2);
    }

    // Animated charge dots along top/bottom loop
    ctx.fillStyle = c.good;
    for (let x = lx + s.phase; x < rx; x += 36) {
      ctx.beginPath(); ctx.arc(x, by, 4, 0, Math.PI * 2); ctx.fill();
    }

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${req.toFixed(2)} Ω`), 'Total R'),
      h('span', { class: 'sim-stat' }, h('strong', `${I.toFixed(2)} A`), 'Current I'),
      h('span', { class: 'sim-stat' }, h('strong', `${P.toFixed(1)} W`), 'Power P'),
      h('span', { class: 'sim-stat' }, h('strong', s.mode === 'series' ? `${(I * s.R1).toFixed(1)} V` : `${s.V} V`), 'V across R₁'),
    );
  };
}

const MOUNTERS = {
  projectile: mountProjectile,
  pendulum: mountPendulum,
  waves: mountWaves,
  circuit: mountCircuit,
};

export function renderSimulatorWidget(initialId = 'projectile', { compact = false } = {}) {
  let active = MOUNTERS[initialId] ? initialId : 'projectile';
  const tabs = h('div', { class: 'sim-tabs', role: 'tablist' });
  const canvas = h('canvas', { class: 'sim-canvas' });
  const controls = h('div', { class: 'sim-controls' });
  const readout = h('div', { class: 'sim-readout' });
  const metaLine = h('p', { class: 'muted small sim-desc' });

  let stepFn = null;
  let lastT = performance.now();
  let rafId = 0;

  function selectSim(id) {
    active = id;
    const info = SIMULATORS.find((x) => x.id === id);
    clear(metaLine).append(info.summary, ' ', h('code', info.formula));
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === id);
    stepFn = MOUNTERS[id](canvas, controls, readout);
    stepFn(0);
  }

  for (const sim of SIMULATORS) {
    tabs.append(h('button', {
      type: 'button',
      role: 'tab',
      'data-id': sim.id,
      class: `sim-tab ${sim.id === active ? 'on' : ''}`,
      onclick: () => selectSim(sim.id),
    }, sim.title, badge(sim.level)));
  }

  function frame(now) {
    if (!document.body.contains(canvas)) { cancelAnimationFrame(rafId); return; }
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (stepFn && !document.hidden) stepFn(dt);
    rafId = requestAnimationFrame(frame);
  }

  const wrap = h('div', { class: `sim-widget ${compact ? 'compact' : ''}` },
    tabs,
    metaLine,
    h('div', { class: 'sim-grid' },
      h('div', { class: 'sim-stage' }, canvas, readout),
      controls));

  // Mount after element enters layout so getBoundingClientRect has width.
  requestAnimationFrame(() => {
    selectSim(active);
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  });

  return wrap;
}

export default async function simulatorsView(root, { params }) {
  const initial = params?.id || 'projectile';
  add(root,
    pageHead('Physics Simulators', 'Interactive virtual physics labs — runs live in your browser without logging in.',
      h('a', { class: 'btn ghost', href: '#/practice' }, 'Practice Questions')),
    card(null, renderSimulatorWidget(initial)),
  );
}
