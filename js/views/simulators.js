// Interactive HTML5 Canvas Physics Simulators Library (12 labs).
// Completely free without signup/login; available on the homepage and #/simulators.
import { h, clear, card, pageHead, badge, debounce, add } from '../ui.js';

export const SIMULATORS = [
  {
    id: 'projectile',
    title: 'Projectile Motion',
    category: 'Mechanics',
    level: 'IGCSE / AS',
    formula: 'R = (v² sin 2θ) / g',
    summary: 'Explore parabolic trajectories, time of flight, maximum height, and range across Earth, Moon, and Mars.',
  },
  {
    id: 'suvat',
    title: 'Motion Graphs Lab (SUVAT)',
    category: 'Mechanics',
    level: 'IGCSE / AS',
    formula: 'v = u + at · s = ut + ½at²',
    summary: 'Adjust initial velocity and acceleration to watch live displacement-time and velocity-time graphs update together.',
  },
  {
    id: 'collisions',
    title: 'Collisions & Momentum',
    category: 'Mechanics',
    level: 'IGCSE / AS',
    formula: 'm₁u₁ + m₂u₂ = m₁v₁ + m₂v₂',
    summary: 'Simulate elastic and inelastic 1D cart collisions and verify conservation of linear momentum and kinetic energy.',
  },
  {
    id: 'moments',
    title: 'Moments & Lever Balance',
    category: 'Mechanics',
    level: 'IGCSE',
    formula: 'M = F × d (clockwise = anticlockwise)',
    summary: 'Move masses along a pivoted beam to test equilibrium and calculate clockwise vs anticlockwise moments.',
  },
  {
    id: 'pendulum',
    title: 'Simple Pendulum & SHM',
    category: 'Waves & Optics',
    level: 'IGCSE / A2',
    formula: 'T = 2π √(L / g)',
    summary: 'Investigate period, amplitude, damping, and sinusoidal θ(t) graphs in simple harmonic motion.',
  },
  {
    id: 'spring',
    title: 'Mass-Spring Oscillator',
    category: 'Waves & Optics',
    level: 'AS / A2',
    formula: 'T = 2π √(m / k) · E = ½kx²',
    summary: 'Vary spring constant and mass to observe Hooke’s law restoring force and kinetic-elastic energy exchange.',
  },
  {
    id: 'waves',
    title: 'Wave Superposition & Beats',
    category: 'Waves & Optics',
    level: 'IGCSE / AS',
    formula: 'y = y₁ + y₂ · v = fλ',
    summary: 'Combine two waves with adjustable frequency, amplitude, and phase difference to see constructive & destructive interference.',
  },
  {
    id: 'refraction',
    title: 'Refraction & Snell’s Law (TIR)',
    category: 'Waves & Optics',
    level: 'IGCSE / AS',
    formula: 'n₁ sin θ₁ = n₂ sin θ₂',
    summary: 'Trace light rays across media boundaries and observe total internal reflection beyond the critical angle.',
  },
  {
    id: 'doubleslit',
    title: 'Double-Slit Interference',
    category: 'Waves & Optics',
    level: 'AS',
    formula: 'x = λD / a',
    summary: 'Adjust laser wavelength (400–700 nm), slit separation, and screen distance to measure fringe spacing.',
  },
  {
    id: 'circuit',
    title: 'Ohm’s Law & DC Circuits',
    category: 'Electricity',
    level: 'IGCSE / AS',
    formula: 'V = IR · P = VI',
    summary: 'Compare series and parallel resistor circuits with live current drift, ammeter, voltmeter, and power readouts.',
  },
  {
    id: 'gas',
    title: 'Ideal Gas & Kinetic Theory',
    category: 'Thermal & Nuclear',
    level: 'IGCSE / A2',
    formula: 'pV = nRT',
    summary: 'Compress a piston or raise temperature to observe molecular speed, wall collision rate, and gas pressure.',
  },
  {
    id: 'decay',
    title: 'Radioactive Decay & Half-Life',
    category: 'Thermal & Nuclear',
    level: 'IGCSE / A2',
    formula: 'N = N₀ (½)^(t / t½)',
    summary: 'Watch random stochastic nuclear decay across 400 nuclei alongside the live exponential decay curve.',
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
  const p = { v0: 28, angle: 45, g: 9.81, running: true, t: 0, trail: [] };
  const reset = () => { p.t = 0; p.trail = []; };
  const flightTime = () => (2 * p.v0 * Math.sin((p.angle * Math.PI) / 180)) / p.g;

  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    if (!p.running && p.t >= flightTime()) reset();
    p.running = !p.running;
    playBtn.textContent = p.running ? 'Pause' : 'Launch';
  } }, 'Pause');

  const gSlider = sliderControl('Gravity (g)', 1.5, 20, 0.1, p.g, ' m/s²', (v) => { p.g = v; reset(); });
  const planetBtn = (label, gVal) => h('button', { class: 'btn ghost small', type: 'button', onclick: () => {
    p.g = gVal;
    gSlider.querySelector('input').value = gVal;
    gSlider.querySelector('.sim-val').textContent = `${gVal} m/s²`;
    reset();
  } }, label);

  clear(controlsBox).append(
    sliderControl('Launch speed (v₀)', 5, 45, 1, p.v0, ' m/s', (v) => { p.v0 = v; reset(); }),
    sliderControl('Angle (θ)', 5, 85, 1, p.angle, '°', (v) => { p.angle = v; reset(); }),
    gSlider,
    h('div', { class: 'actions' },
      playBtn,
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => { reset(); p.running = true; playBtn.textContent = 'Pause'; } }, 'Reset'),
      planetBtn('Earth', 9.81), planetBtn('Moon', 1.62), planetBtn('Mars', 3.71)),
  );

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
      if (p.t >= totalT) { p.t = totalT; p.running = false; playBtn.textContent = 'Launch'; }
    }

    const scale = Math.min((w - 70) / Math.max(range, 40), (H - 65) / Math.max(maxH, 15));
    const ox = 36; const oy = H - 32;
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    ctx.strokeStyle = c.line; ctx.lineWidth = 1;
    for (let gx = ox; gx < w - 16; gx += 48) { ctx.beginPath(); ctx.moveTo(gx, 16); ctx.lineTo(gx, oy); ctx.stroke(); }
    for (let gy = oy; gy > 16; gy -= 48) { ctx.beginPath(); ctx.moveTo(ox, gy); ctx.lineTo(w - 16, gy); ctx.stroke(); }
    ctx.strokeStyle = c.muted; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(20, oy); ctx.lineTo(w - 16, oy); ctx.stroke();

    ctx.save(); ctx.setLineDash([4, 5]); ctx.strokeStyle = c.accent2; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const ti = (totalT * i) / 60;
      const px = ox + vx * ti * scale;
      const py = oy - (vy0 * ti - 0.5 * p.g * ti * ti) * scale;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.restore();

    const x = vx * p.t;
    const y = Math.max(0, vy0 * p.t - 0.5 * p.g * p.t * p.t);
    const vy = vy0 - p.g * p.t;
    const cx = ox + x * scale; const cy = oy - y * scale;
    if (!p.trail.length || Math.hypot(cx - p.trail[p.trail.length - 1][0], cy - p.trail[p.trail.length - 1][1]) > 5) p.trail.push([cx, cy]);

    ctx.strokeStyle = c.accent; ctx.lineWidth = 2.5; ctx.beginPath();
    p.trail.forEach(([tx, ty], i) => (i === 0 ? ctx.moveTo(tx, ty) : ctx.lineTo(tx, ty)));
    ctx.stroke();
    ctx.strokeStyle = c.good; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + vx * 1.4, cy - vy * 1.4); ctx.stroke();
    ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${range.toFixed(1)} m`), 'Range'),
      h('span', { class: 'sim-stat' }, h('strong', `${maxH.toFixed(1)} m`), 'Max height'),
      h('span', { class: 'sim-stat' }, h('strong', `${totalT.toFixed(2)} s`), 'Flight time'),
      h('span', { class: 'sim-stat' }, h('strong', `${Math.hypot(vx, vy).toFixed(1)} m/s`), 'Speed'),
    );
  };
}

function mountSuvat(canvas, controlsBox, readoutBox) {
  const s = { u: 4, a: 2, duration: 8, t: 0, running: true };
  const reset = () => { s.t = 0; s.running = true; playBtn.textContent = 'Pause'; };
  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    if (!s.running && s.t >= s.duration) s.t = 0;
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Play';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Initial velocity (u)', -10, 20, 1, s.u, ' m/s', (v) => { s.u = v; reset(); }),
    sliderControl('Acceleration (a)', -5, 6, 0.5, s.a, ' m/s²', (v) => { s.a = v; reset(); }),
    sliderControl('Duration', 4, 12, 1, s.duration, ' s', (v) => { s.duration = v; reset(); }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: reset }, 'Reset')),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    if (s.running) {
      s.t += dt;
      if (s.t >= s.duration) { s.t = s.duration; s.running = false; playBtn.textContent = 'Replay'; }
    }
    const vNow = s.u + s.a * s.t;
    const xNow = s.u * s.t + 0.5 * s.a * s.t * s.t;

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    // Top track
    const trackY = 46;
    ctx.strokeStyle = c.muted; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(24, trackY); ctx.lineTo(w - 24, trackY); ctx.stroke();
    let maxAbsS = 20;
    for (let i = 0; i <= 20; i++) {
      const ti = (s.duration * i) / 20;
      maxAbsS = Math.max(maxAbsS, Math.abs(s.u * ti + 0.5 * s.a * ti * ti));
    }
    const carX = 24 + ((xNow + maxAbsS) / (2 * maxAbsS)) * (w - 48);
    ctx.fillStyle = c.accent; ctx.fillRect(carX - 16, trackY - 18, 32, 16);
    ctx.fillStyle = c.ink; ctx.beginPath(); ctx.arc(carX - 9, trackY, 4, 0, 6.28); ctx.arc(carX + 9, trackY, 4, 0, 6.28); ctx.fill();

    // Two graphs below: s-t on left, v-t on right
    const drawGraph = (gx, gw, title, fn, color) => {
      const gy = 84; const gh = H - gy - 26;
      ctx.strokeStyle = c.line; ctx.lineWidth = 1; ctx.strokeRect(gx, gy, gw, gh);
      let minY = 0; let maxY = 1;
      for (let i = 0; i <= 40; i++) {
        const y = fn((s.duration * i) / 40);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const span = Math.max(1, maxY - minY);
      const y0 = gy + gh - ((0 - minY) / span) * gh;
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx + gw, y0); ctx.stroke();

      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.beginPath();
      const steps = Math.max(2, Math.round((s.t / s.duration) * 60));
      for (let i = 0; i <= steps; i++) {
        const ti = (s.t * i) / steps;
        const px = gx + (ti / s.duration) * gw;
        const py = gy + gh - ((fn(ti) - minY) / span) * gh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = c.muted; ctx.font = '12px Inter, sans-serif'; ctx.fillText(title, gx + 8, gy + 16);
    };

    const gw = (w - 64) / 2;
    drawGraph(24, gw, 'Displacement s(t)', (t) => s.u * t + 0.5 * s.a * t * t, c.accent);
    drawGraph(40 + gw, gw, 'Velocity v(t)', (t) => s.u + s.a * t, c.good);

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${s.t.toFixed(2)} s`), 'Time t'),
      h('span', { class: 'sim-stat' }, h('strong', `${xNow.toFixed(1)} m`), 'Displacement s'),
      h('span', { class: 'sim-stat' }, h('strong', `${vNow.toFixed(1)} m/s`), 'Velocity v'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.a.toFixed(1)} m/s²`), 'Acceleration a'),
    );
  };
}

function mountCollisions(canvas, controlsBox, readoutBox) {
  const s = { m1: 2.0, m2: 4.0, u1: 5.0, u2: -2.0, e: 1.0, running: true, x1: 0.22, x2: 0.72, v1: 5.0, v2: -2.0, collided: false };
  const reset = () => {
    s.x1 = 0.22; s.x2 = 0.72; s.v1 = s.u1; s.v2 = s.u2; s.collided = false; s.running = true; playBtn.textContent = 'Pause';
  };
  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Play';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Mass 1 (m₁)', 1, 10, 0.5, s.m1, ' kg', (v) => { s.m1 = v; reset(); }),
    sliderControl('Initial v (u₁)', 0, 8, 0.5, s.u1, ' m/s', (v) => { s.u1 = v; reset(); }),
    sliderControl('Mass 2 (m₂)', 1, 10, 0.5, s.m2, ' kg', (v) => { s.m2 = v; reset(); }),
    sliderControl('Initial v (u₂)', -8, 4, 0.5, s.u2, ' m/s', (v) => { s.u2 = v; reset(); }),
    sliderControl('Restitution (e)', 0, 1, 0.1, s.e, '', (v) => { s.e = v; reset(); }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: reset }, 'Reset')),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    if (s.running) {
      s.x1 += (s.v1 * dt) / 14;
      s.x2 += (s.v2 * dt) / 14;
      const r1 = (18 + s.m1 * 2) / w;
      const r2 = (18 + s.m2 * 2) / w;
      if (!s.collided && s.x1 + r1 >= s.x2 - r2 && s.v1 > s.v2) {
        s.collided = true;
        const nv1 = (s.m1 * s.v1 + s.m2 * s.v2 + s.m2 * s.e * (s.v2 - s.v1)) / (s.m1 + s.m2);
        const nv2 = (s.m1 * s.v1 + s.m2 * s.v2 + s.m1 * s.e * (s.v1 - s.v2)) / (s.m1 + s.m2);
        s.v1 = nv1; s.v2 = nv2;
      }
      if (s.x1 < 0.05 || s.x1 > 0.95) s.v1 *= -1;
      if (s.x2 < 0.05 || s.x2 > 0.95) s.v2 *= -1;
    }

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const ty = H * 0.56;
    ctx.strokeStyle = c.muted; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(20, ty); ctx.lineTo(w - 20, ty); ctx.stroke();

    const drawCart = (fracX, mass, vel, color, label) => {
      const cx = fracX * w;
      const bw = 34 + mass * 3.5;
      const bh = 26 + mass * 2;
      ctx.fillStyle = color; ctx.fillRect(cx - bw / 2, ty - bh, bw, bh);
      ctx.fillStyle = c.bg; ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillText(`${label}: ${mass}kg`, cx - bw / 2 + 4, ty - bh / 2 + 4);
      if (Math.abs(vel) > 0.05) {
        ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(cx, ty - bh - 14); ctx.lineTo(cx + vel * 12, ty - bh - 14); ctx.stroke();
      }
    };
    drawCart(s.x1, s.m1, s.v1, c.accent, 'm₁');
    drawCart(s.x2, s.m2, s.v2, c.accent2, 'm₂');

    const pTotal = s.m1 * s.v1 + s.m2 * s.v2;
    const keTotal = 0.5 * s.m1 * s.v1 * s.v1 + 0.5 * s.m2 * s.v2 * s.v2;
    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${s.v1.toFixed(2)} m/s`), 'v₁'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.v2.toFixed(2)} m/s`), 'v₂'),
      h('span', { class: 'sim-stat' }, h('strong', `${pTotal.toFixed(1)} kg·m/s`), 'Total p'),
      h('span', { class: 'sim-stat' }, h('strong', `${keTotal.toFixed(1)} J`), 'Total Eₖ'),
    );
  };
}

function mountMoments(canvas, controlsBox, readoutBox) {
  const s = { mL: 4, dL: 3, mR: 3, dR: 4 };
  clear(controlsBox).append(
    sliderControl('Left mass', 1, 10, 1, s.mL, ' kg', (v) => { s.mL = v; }),
    sliderControl('Left distance', 1, 5, 0.5, s.dL, ' m', (v) => { s.dL = v; }),
    sliderControl('Right mass', 1, 10, 1, s.mR, ' kg', (v) => { s.mR = v; }),
    sliderControl('Right distance', 1, 5, 0.5, s.dR, ' m', (v) => { s.dR = v; }),
  );

  return () => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const g = 9.81;
    const mAnti = s.mL * g * s.dL;
    const mClock = s.mR * g * s.dR;
    const diff = mClock - mAnti;
    const tilt = Math.max(-0.26, Math.min(0.26, diff * 0.002));

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const px = w / 2; const py = H * 0.6;
    // Pivot triangle
    ctx.fillStyle = c.muted; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 22, py + 42); ctx.lineTo(px + 22, py + 42); ctx.closePath(); ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);
    const halfBeam = Math.min(w * 0.42, 240);
    ctx.fillStyle = c.ink; ctx.fillRect(-halfBeam, -5, halfBeam * 2, 10);

    const drawLoad = (xPos, mass, color) => {
      const sz = 20 + mass * 2.5;
      ctx.fillStyle = color; ctx.fillRect(xPos - sz / 2, -5 - sz, sz, sz);
      ctx.fillStyle = c.bg; ctx.font = 'bold 11px Inter, sans-serif'; ctx.fillText(`${mass}kg`, xPos - 13, -8 - sz / 2 + 4);
    };
    drawLoad(-(s.dL / 5) * (halfBeam - 22), s.mL, c.accent);
    drawLoad((s.dR / 5) * (halfBeam - 22), s.mR, c.accent2);
    ctx.restore();

    const balanced = Math.abs(diff) < 0.01;
    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${mAnti.toFixed(1)} N·m`), 'Anticlockwise'),
      h('span', { class: 'sim-stat' }, h('strong', `${mClock.toFixed(1)} N·m`), 'Clockwise'),
      h('span', { class: 'sim-stat' }, h('strong', balanced ? 'Balanced!' : diff > 0 ? 'Tilts right' : 'Tilts left'), 'State'),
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

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const pivotX = w * 0.34; const pivotY = 34; const pxLen = 65 + s.L * 56;
    const bobX = pivotX + pxLen * Math.sin(theta); const bobY = pivotY + pxLen * Math.cos(theta);
    ctx.strokeStyle = c.line; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(pivotX, pivotY + pxLen + 20); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = c.muted; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pivotX - 45, pivotY); ctx.lineTo(pivotX + 45, pivotY); ctx.stroke();
    ctx.strokeStyle = c.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(bobX, bobY); ctx.stroke();
    ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(bobX, bobY, 13, 0, Math.PI * 2); ctx.fill();

    const gx = w * 0.6; const gw = w - gx - 20; const gy = H / 2;
    ctx.strokeStyle = c.line; ctx.lineWidth = 1; ctx.strokeRect(gx, 32, gw, H - 64);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + gw, gy); ctx.stroke();
    ctx.strokeStyle = c.accent2; ctx.lineWidth = 2; ctx.beginPath();
    s.history.forEach((ang, i) => {
      const px = gx + (i / 140) * gw;
      const py = gy - (ang / 0.85) * ((H - 80) / 2);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${period.toFixed(2)} s`), 'Period T'),
      h('span', { class: 'sim-stat' }, h('strong', `${(1 / period).toFixed(2)} Hz`), 'Frequency f'),
      h('span', { class: 'sim-stat' }, h('strong', `${((theta * 180) / Math.PI).toFixed(1)}°`), 'Angle θ'),
      h('span', { class: 'sim-stat' }, h('strong', `${(vel * s.L).toFixed(2)} m/s`), 'Speed'),
    );
  };
}

function mountSpring(canvas, controlsBox, readoutBox) {
  const s = { k: 25, m: 1.5, x0: 0.25, t: 0, running: true };
  const reset = () => { s.t = 0; };
  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Resume';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Spring constant (k)', 5, 80, 5, s.k, ' N/m', (v) => { s.k = v; }),
    sliderControl('Mass (m)', 0.5, 5, 0.25, s.m, ' kg', (v) => { s.m = v; }),
    sliderControl('Amplitude (x₀)', 0.05, 0.4, 0.05, s.x0, ' m', (v) => { s.x0 = v; }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: reset }, 'Reset')),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const omega = Math.sqrt(s.k / s.m);
    const T = (2 * Math.PI) / omega;
    if (s.running) s.t += dt;
    const x = s.x0 * Math.cos(omega * s.t);
    const v = -s.x0 * omega * Math.sin(omega * s.t);
    const ep = 0.5 * s.k * x * x;
    const ek = 0.5 * s.m * v * v;
    const eTot = 0.5 * s.k * s.x0 * s.x0;

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const sx = w * 0.28; const topY = 24;
    const eqY = H * 0.52;
    const curY = eqY + x * 220;

    ctx.strokeStyle = c.line; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(sx - 60, eqY); ctx.lineTo(sx + 60, eqY); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = c.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, topY);
    const coils = 10;
    for (let i = 1; i < coils; i++) {
      const cy = topY + ((curY - 18 - topY) * i) / coils;
      ctx.lineTo(sx + (i % 2 === 0 ? -16 : 16), cy);
    }
    ctx.lineTo(sx, curY - 18); ctx.stroke();
    ctx.fillStyle = c.accent; ctx.fillRect(sx - 22, curY - 18, 44, 36);

    // Energy bar chart on right
    const bx = w * 0.58; const maxBH = H - 80;
    const drawBar = (ox, val, color, lbl) => {
      const bh = (val / Math.max(0.01, eTot)) * maxBH;
      ctx.fillStyle = color; ctx.fillRect(ox, H - 36 - bh, 38, bh);
      ctx.fillStyle = c.muted; ctx.font = '12px Inter, sans-serif'; ctx.fillText(lbl, ox + 6, H - 18);
    };
    drawBar(bx, ek, c.good, 'Eₖ');
    drawBar(bx + 56, ep, c.accent2, 'Eₚ');
    drawBar(bx + 112, eTot, c.warn, 'Eₜ');

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${T.toFixed(2)} s`), 'Period T'),
      h('span', { class: 'sim-stat' }, h('strong', `${x.toFixed(2)} m`), 'Displacement'),
      h('span', { class: 'sim-stat' }, h('strong', `${(-s.k * x).toFixed(1)} N`), 'Force F'),
      h('span', { class: 'sim-stat' }, h('strong', `${eTot.toFixed(2)} J`), 'Total Energy'),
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
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const mid1 = H * 0.28; const midSum = H * 0.72; const phi = (s.phase * Math.PI) / 180;
    ctx.strokeStyle = c.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(16, mid1); ctx.lineTo(w - 16, mid1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, midSum); ctx.lineTo(w - 16, midSum); ctx.stroke();

    const plot = (mid, fn, color, lw = 2) => {
      ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath();
      for (let x = 16; x <= w - 16; x += 3) {
        const y = mid - fn((x - 16) / (w - 32));
        if (x === 16) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    const y1 = (xn) => s.a1 * 0.65 * Math.sin(2 * Math.PI * (s.f1 * xn - s.t * 0.9));
    const y2 = (xn) => s.a2 * 0.65 * Math.sin(2 * Math.PI * (s.f2 * xn - s.t * 0.9) + phi);
    plot(mid1, y1, c.accent, 1.8); plot(mid1, y2, c.accent2, 1.8); plot(midSum, (xn) => y1(xn) + y2(xn), c.good, 2.5);

    ctx.fillStyle = c.muted; ctx.font = '12px Inter, sans-serif';
    ctx.fillText('Component waves y₁ & y₂', 20, 22);
    ctx.fillText('Resultant superposition y = y₁ + y₂', 20, H * 0.52);

    const interference = s.f1 === s.f2 ? (s.phase === 0 || s.phase === 360 ? 'Constructive' : s.phase === 180 ? 'Destructive' : 'Partial') : 'Beats / Mixed';
    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', interference), 'Interference'),
      h('span', { class: 'sim-stat' }, h('strong', `${Math.abs(s.f1 - s.f2).toFixed(2)} Hz`), 'Beat freq |f₁−f₂|'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.phase}°`), 'Phase Δφ'),
    );
  };
}

function mountRefraction(canvas, controlsBox, readoutBox) {
  const s = { angle: 35, n1: 1.5, n2: 1.0 };
  clear(controlsBox).append(
    sliderControl('Incident angle (θ₁)', 0, 85, 1, s.angle, '°', (v) => { s.angle = v; }),
    sliderControl('Medium 1 index (n₁)', 1.0, 2.4, 0.05, s.n1, '', (v) => { s.n1 = v; }),
    sliderControl('Medium 2 index (n₂)', 1.0, 2.4, 0.05, s.n2, '', (v) => { s.n2 = v; }),
  );

  return () => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const my = H / 2; const mx = w / 2;
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(0, 0, w, my);
    ctx.strokeStyle = c.muted; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, my); ctx.lineTo(w, my); ctx.stroke();
    ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(mx, 16); ctx.lineTo(mx, H - 16); ctx.stroke(); ctx.setLineDash([]);

    const r1 = (s.angle * Math.PI) / 180;
    const sinR2 = (s.n1 / s.n2) * Math.sin(r1);
    const tir = Math.abs(sinR2) > 1;
    const r2 = tir ? null : Math.asin(sinR2);
    const len = 140;

    // Incident ray (top-left to center)
    ctx.strokeStyle = c.warn; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mx - len * Math.sin(r1), my - len * Math.cos(r1)); ctx.lineTo(mx, my); ctx.stroke();

    // Reflected ray
    ctx.strokeStyle = tir ? c.warn : c.muted; ctx.lineWidth = tir ? 2.5 : 1.2;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + len * Math.sin(r1), my - len * Math.cos(r1)); ctx.stroke();

    if (!tir) {
      ctx.strokeStyle = c.accent; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + len * Math.sin(r2), my + len * Math.cos(r2)); ctx.stroke();
    }

    const crit = s.n1 > s.n2 ? `${((Math.asin(s.n2 / s.n1) * 180) / Math.PI).toFixed(1)}°` : 'None (n₁ ≤ n₂)';
    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', tir ? 'TIR!' : `${((r2 * 180) / Math.PI).toFixed(1)}°`), 'Refracted θ₂'),
      h('span', { class: 'sim-stat' }, h('strong', crit), 'Critical angle θc'),
      h('span', { class: 'sim-stat' }, h('strong', tir ? 'Total Internal Reflection' : 'Refraction'), 'Mode'),
    );
  };
}

function mountDoubleSlit(canvas, controlsBox, readoutBox) {
  const s = { lambda: 550, a: 0.4, D: 1.8 };
  clear(controlsBox).append(
    sliderControl('Wavelength (λ)', 400, 700, 10, s.lambda, ' nm', (v) => { s.lambda = v; }),
    sliderControl('Slit separation (a)', 0.1, 1.0, 0.05, s.a, ' mm', (v) => { s.a = v; }),
    sliderControl('Screen distance (D)', 0.5, 3.0, 0.1, s.D, ' m', (v) => { s.D = v; }),
  );

  const wavelengthColor = (nm) => {
    if (nm < 450) return '#8b5cf6';
    if (nm < 495) return '#3b82f6';
    if (nm < 570) return '#22c55e';
    if (nm < 590) return '#eab308';
    if (nm < 620) return '#f97316';
    return '#ef4444';
  };

  return () => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const col = wavelengthColor(s.lambda);
    // Fringe spacing in mm: x = (lambda_m * D) / a_m * 1000
    const xMm = ((s.lambda * 1e-9 * s.D) / (s.a * 1e-3)) * 1000;

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const screenX = w - 70;
    const slitX = 90;
    const midY = H / 2;
    const slitGapPx = 12 + s.a * 24;

    // Laser beam & slits
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(16, midY); ctx.lineTo(slitX, midY); ctx.stroke();
    ctx.fillStyle = c.muted;
    ctx.fillRect(slitX - 3, 20, 6, midY - slitGapPx / 2 - 24);
    ctx.fillRect(slitX - 3, midY - slitGapPx / 2 + 4, 6, slitGapPx - 8);
    ctx.fillRect(slitX - 3, midY + slitGapPx / 2 + 4, 6, H - 20 - (midY + slitGapPx / 2 + 4));

    // Intensity fringe pattern on screen
    const pxPerMm = 14;
    for (let y = 24; y < H - 24; y += 2) {
      const yMm = (y - midY) / pxPerMm;
      const intensity = Math.pow(Math.cos((Math.PI * yMm) / Math.max(0.2, xMm)), 2);
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.08 + intensity * 0.9;
      ctx.fillRect(screenX, y, 36, 2);
    }
    ctx.globalAlpha = 1;

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${xMm.toFixed(2)} mm`), 'Fringe spacing x'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.lambda} nm`), 'Wavelength λ'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.a} mm`), 'Slit sep a'),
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
    const I = s.V / req; const P = s.V * I;
    s.phase = (s.phase + dt * Math.min(I * 28, 180)) % 36;

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    const lx = w * 0.18; const rx = w * 0.82; const ty = 54; const by = H - 48;
    ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5; ctx.strokeRect(lx, ty, rx - lx, by - ty);

    const my = (ty + by) / 2;
    ctx.fillStyle = c.bg; ctx.fillRect(lx - 14, my - 22, 28, 44);
    ctx.strokeStyle = c.warn; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx - 14, my - 8); ctx.lineTo(lx + 14, my - 8); ctx.stroke();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lx - 8, my + 8); ctx.lineTo(lx + 8, my + 8); ctx.stroke();
    ctx.fillStyle = c.ink; ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillText(`${s.V} V`, lx + 18, my + 4);

    const drawResistor = (cx, cy, label, val) => {
      ctx.fillStyle = c.bg; ctx.fillRect(cx - 34, cy - 13, 68, 26);
      ctx.strokeStyle = c.accent; ctx.lineWidth = 2.5; ctx.strokeRect(cx - 32, cy - 11, 64, 22);
      ctx.fillStyle = c.ink; ctx.font = 'bold 12px Inter, sans-serif'; ctx.fillText(`${label}: ${val}Ω`, cx - 24, cy + 4);
    };

    if (s.mode === 'series') {
      drawResistor(w * 0.4, ty, 'R₁', s.R1);
      drawResistor(w * 0.65, ty, 'R₂', s.R2);
    } else {
      const midY = (ty + by) / 2;
      ctx.strokeStyle = c.ink; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(lx + (rx - lx) * 0.25, ty); ctx.lineTo(lx + (rx - lx) * 0.25, midY); ctx.lineTo(rx - (rx - lx) * 0.15, midY); ctx.lineTo(rx - (rx - lx) * 0.15, ty); ctx.stroke();
      drawResistor(w * 0.52, ty, 'R₁', s.R1);
      drawResistor(w * 0.52, midY, 'R₂', s.R2);
    }

    ctx.fillStyle = c.good;
    for (let x = lx + s.phase; x < rx; x += 36) { ctx.beginPath(); ctx.arc(x, by, 4, 0, Math.PI * 2); ctx.fill(); }

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${req.toFixed(2)} Ω`), 'Total R'),
      h('span', { class: 'sim-stat' }, h('strong', `${I.toFixed(2)} A`), 'Current I'),
      h('span', { class: 'sim-stat' }, h('strong', `${P.toFixed(1)} W`), 'Power P'),
      h('span', { class: 'sim-stat' }, h('strong', s.mode === 'series' ? `${(I * s.R1).toFixed(1)} V` : `${s.V} V`), 'V across R₁'),
    );
  };
}

function mountGas(canvas, controlsBox, readoutBox) {
  const s = { T: 300, volFrac: 0.75, n: 1.0 };
  const particles = Array.from({ length: 45 }, () => {
    const a = Math.random() * Math.PI * 2;
    return { x: Math.random() * 0.65 + 0.05, y: Math.random() * 0.8 + 0.1, vx: Math.cos(a), vy: Math.sin(a) };
  });

  clear(controlsBox).append(
    sliderControl('Temperature (T)', 150, 600, 10, s.T, ' K', (v) => { s.T = v; }),
    sliderControl('Volume (V)', 0.35, 1.0, 0.05, s.volFrac, ' L', (v) => { s.volFrac = v; }),
    sliderControl('Amount (n)', 0.5, 2.0, 0.25, s.n, ' mol', (v) => { s.n = v; }),
  );

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const boxLeft = 28; const boxTop = 28; const boxH = H - 56;
    const maxW = w - 56; const curW = maxW * s.volFrac;
    const speed = Math.sqrt(s.T / 300) * 0.45;
    const activeCount = Math.round(particles.length * (s.n / 2));

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    ctx.strokeStyle = c.muted; ctx.lineWidth = 2.5;
    ctx.strokeRect(boxLeft, boxTop, maxW, boxH);
    ctx.fillStyle = c.accent2; ctx.fillRect(boxLeft + curW, boxTop, 10, boxH);

    ctx.fillStyle = c.accent;
    for (let i = 0; i < activeCount; i++) {
      const pt = particles[i];
      pt.x += pt.vx * speed * dt;
      pt.y += pt.vy * speed * dt;
      if (pt.x < 0.02) { pt.x = 0.02; pt.vx = Math.abs(pt.vx); }
      if (pt.x > s.volFrac - 0.02) { pt.x = s.volFrac - 0.02; pt.vx = -Math.abs(pt.vx); }
      if (pt.y < 0.04) { pt.y = 0.04; pt.vy = Math.abs(pt.vy); }
      if (pt.y > 0.96) { pt.y = 0.96; pt.vy = -Math.abs(pt.vy); }
      ctx.beginPath(); ctx.arc(boxLeft + pt.x * maxW, boxTop + pt.y * boxH, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    const pressureKpa = (s.n * 8.314 * s.T) / s.volFrac;
    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${pressureKpa.toFixed(0)} kPa`), 'Pressure p'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.T} K`), 'Temperature T'),
      h('span', { class: 'sim-stat' }, h('strong', `${s.volFrac.toFixed(2)} L`), 'Volume V'),
    );
  };
}

function mountDecay(canvas, controlsBox, readoutBox) {
  const N0 = 400;
  const s = { halfLife: 4.0, t: 0, running: true, decayedAt: [], history: [] };
  const reset = () => {
    s.t = 0;
    s.running = true;
    playBtn.textContent = 'Pause';
    s.decayedAt = Array.from({ length: N0 }, () => -s.halfLife * Math.log2(1 - Math.random() * 0.9999));
    s.history = [[0, N0]];
  };
  const playBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    s.running = !s.running; playBtn.textContent = s.running ? 'Pause' : 'Resume';
  } }, 'Pause');

  clear(controlsBox).append(
    sliderControl('Half-life (t½)', 1, 10, 0.5, s.halfLife, ' s', (v) => { s.halfLife = v; reset(); }),
    h('div', { class: 'actions' }, playBtn, h('button', { class: 'btn ghost small', type: 'button', onclick: reset }, 'Reset')),
  );
  reset();

  return (dt) => {
    const { ctx, w, h: H } = setupCanvas(canvas);
    const c = palette();
    const maxT = s.halfLife * 5;
    if (s.running) {
      s.t += dt;
      if (s.t >= maxT) { s.t = maxT; s.running = false; playBtn.textContent = 'Done'; }
    }

    let alive = 0;
    for (const d of s.decayedAt) if (d > s.t) alive++;
    if (!s.history.length || s.t - s.history[s.history.length - 1][0] > 0.15) s.history.push([s.t, alive]);

    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, H);
    // 20x20 grid on left
    const cols = 20; const cell = Math.min((w * 0.44) / cols, (H - 40) / cols);
    const gx0 = 20; const gy0 = (H - cols * cell) / 2;
    for (let i = 0; i < N0; i++) {
      const r = Math.floor(i / cols); const col = i % cols;
      ctx.fillStyle = s.decayedAt[i] > s.t ? c.accent : c.line;
      ctx.beginPath();
      ctx.arc(gx0 + col * cell + cell / 2, gy0 + r * cell + cell / 2, Math.max(2, cell * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }

    // Decay graph on right
    const px = w * 0.52; const pw = w - px - 20; const py = 28; const ph = H - 56;
    ctx.strokeStyle = c.line; ctx.lineWidth = 1; ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([4, 4]); ctx.strokeStyle = c.muted; ctx.beginPath();
    for (let i = 0; i <= 50; i++) {
      const ti = (maxT * i) / 50;
      const nx = px + (ti / maxT) * pw;
      const ny = py + ph - Math.pow(0.5, ti / s.halfLife) * ph;
      if (i === 0) ctx.moveTo(nx, ny); else ctx.lineTo(nx, ny);
    }
    ctx.stroke(); ctx.setLineDash([]);

    ctx.strokeStyle = c.good; ctx.lineWidth = 2.2; ctx.beginPath();
    s.history.forEach(([ti, n], i) => {
      const nx = px + (ti / maxT) * pw;
      const ny = py + ph - (n / N0) * ph;
      if (i === 0) ctx.moveTo(nx, ny); else ctx.lineTo(nx, ny);
    });
    ctx.stroke();

    clear(readoutBox).append(
      h('span', { class: 'sim-stat' }, h('strong', `${s.t.toFixed(1)} s`), 'Elapsed t'),
      h('span', { class: 'sim-stat' }, h('strong', `${alive} / ${N0}`), 'Undecayed N'),
      h('span', { class: 'sim-stat' }, h('strong', `${(s.t / s.halfLife).toFixed(2)}`), 'Half-lives'),
    );
  };
}

const MOUNTERS = {
  projectile: mountProjectile,
  suvat: mountSuvat,
  collisions: mountCollisions,
  moments: mountMoments,
  pendulum: mountPendulum,
  spring: mountSpring,
  waves: mountWaves,
  refraction: mountRefraction,
  doubleslit: mountDoubleSlit,
  circuit: mountCircuit,
  gas: mountGas,
  decay: mountDecay,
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
    active = MOUNTERS[id] ? id : 'projectile';
    const info = SIMULATORS.find((x) => x.id === active);
    clear(metaLine).append(info.summary, ' ', h('code', info.formula));
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === active);
    stepFn = MOUNTERS[active](canvas, controls, readout);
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

  requestAnimationFrame(() => {
    selectSim(active);
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  });

  return { el: wrap, select: selectSim };
}

export default async function simulatorsView(root, { params }) {
  const initial = params?.id || 'projectile';
  const widget = renderSimulatorWidget(initial);
  const stageCard = card('Interactive Lab', widget.el);

  let category = '';
  let searchText = '';
  const catalogBox = h('div', { class: 'sim-catalog' });
  const cats = ['All', 'Mechanics', 'Waves & Optics', 'Electricity', 'Thermal & Nuclear'];

  function drawCatalog() {
    const qLower = searchText.toLowerCase();
    const list = SIMULATORS.filter((sim) =>
      (!category || category === 'All' || sim.category === category)
      && (!qLower || `${sim.title} ${sim.summary} ${sim.category} ${sim.level}`.toLowerCase().includes(qLower)));
    clear(catalogBox).append(
      list.length
        ? list.map((sim) => h('div', { class: 'sim-card' },
            h('div', { class: 'sim-card-head' },
              badge(sim.category, 'info'),
              badge(sim.level)),
            h('h3', sim.title),
            h('p', { class: 'muted small' }, sim.summary),
            h('div', { class: 'actions split' },
              h('code', { class: 'small' }, sim.formula),
              h('button', {
                class: 'btn small',
                type: 'button',
                onclick: () => {
                  widget.select(sim.id);
                  stageCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
                },
              }, 'Launch lab'))))
        : h('div', { class: 'empty' }, 'No simulators match your search.'),
    );
  }

  const catBar = h('div', { class: 'filters' },
    h('input', { type: 'search', placeholder: 'Search all 12 physics simulators…', oninput: debounce((e) => { searchText = e.target.value.trim(); drawCatalog(); }, 200) }),
    h('div', { class: 'actions' }, cats.map((c) => h('button', {
      type: 'button',
      class: `btn small ${(c === 'All' && !category) || category === c ? '' : 'ghost'}`,
      onclick: (e) => {
        category = c === 'All' ? '' : c;
        for (const b of e.target.parentElement.children) b.className = `btn small ${b === e.target ? '' : 'ghost'}`;
        drawCatalog();
      },
    }, c))));

  drawCatalog();

  add(root,
    pageHead('Physics Simulators', 'All 12 interactive virtual labs — free to run in your browser without signing up.',
      h('a', { class: 'btn ghost', href: '#/practice' }, 'Practice Questions')),
    stageCard,
    card('All Physics Simulators (12)', catBar, catalogBox),
  );
}
