// Appearance: theme (space / light), accent colour and text size.
// Saved in this browser per user (key includes the user id), plus a device
// default used on the login page before anyone signs in.
import { h } from './ui.js';

export const THEMES = [
  { value: 'space', label: 'Deep space', icon: '🌌' },
  { value: 'light', label: 'Lab light', icon: '☀️' },
];
export const ACCENTS = [
  { value: 'cyan', label: 'Plasma cyan', color: '#38bdf8' },
  { value: 'violet', label: 'Nebula violet', color: '#a78bfa' },
  { value: 'amber', label: 'Solar amber', color: '#f59e0b' },
  { value: 'green', label: 'Aurora green', color: '#34d399' },
  { value: 'rose', label: 'Red giant', color: '#fb7185' },
];
export const SIZES = [
  { value: 's', label: 'Small' },
  { value: 'm', label: 'Normal' },
  { value: 'l', label: 'Large' },
  { value: 'xl', label: 'Extra large' },
];
export const MOTION = [
  { value: 'on', label: 'Twinkling stars' },
  { value: 'off', label: 'Still' },
];
const DEFAULTS = { theme: 'space', accent: 'cyan', size: 'm', motion: 'on' };

let userId = null;
const key = () => (userId ? `pp-theme:${userId}` : 'pp-theme');

function read(k) {
  try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; }
}

export function current() {
  return { ...DEFAULTS, ...(read('pp-theme') || {}), ...(userId ? read(key()) || {} : {}) };
}

export function apply(prefs = current()) {
  const d = document.documentElement;
  d.dataset.theme = prefs.theme;
  d.dataset.accent = prefs.accent;
  d.dataset.size = prefs.size;
  d.dataset.motion = prefs.motion;
  starfield(prefs);
}

export function save(change) {
  const prefs = { ...current(), ...change };
  try {
    localStorage.setItem(key(), JSON.stringify(prefs));
    localStorage.setItem('pp-theme', JSON.stringify(prefs));  // last used = login page default
  } catch { /* private mode: still apply for this visit */ }
  apply(prefs);
  document.dispatchEvent(new CustomEvent('themechange', { detail: prefs }));
  return prefs;
}

// Call on sign in / sign out so each user gets their own look.
export function setUser(id) {
  userId = id || null;
  apply();
}

// Quick sun/moon toggle for the top bar and login page.
export function toggleButton() {
  const btn = h('button', { class: 'icon-btn theme-toggle', type: 'button' });
  const paint = () => {
    const space = current().theme === 'space';
    btn.textContent = space ? '☀️' : '🌌';
    btn.title = space ? 'Switch to light theme' : 'Switch to space theme';
    btn.setAttribute('aria-label', btn.title);
  };
  btn.addEventListener('click', () => save({ theme: current().theme === 'space' ? 'light' : 'space' }));
  document.addEventListener('themechange', paint);
  paint();
  return btn;
}

// Full appearance panel (used on the My account page).
export function appearancePanel() {
  const wrap = h('div', { class: 'appearance' });
  const render = () => {
    const p = current();
    const group = (label, items, name, swatch) => h('div', { class: 'ap-group' },
      h('div', { class: 'field-label' }, label),
      h('div', { class: 'ap-options', role: 'radiogroup', 'aria-label': label },
        items.map((it) => h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(p[name] === it.value),
          class: `ap-opt ${p[name] === it.value ? 'on' : ''}`,
          onclick: () => { save({ [name]: it.value }); render(); },
        }, swatch ? swatch(it) : null, it.label))));
    wrap.replaceChildren(
      group('Theme', THEMES, 'theme', (it) => h('span', { class: `ap-preview ${it.value}` })),
      group('Accent colour', ACCENTS, 'accent', (it) => h('span', { class: 'ap-dot', style: { background: it.color } })),
      group('Text size', SIZES, 'size'),
      p.theme === 'space' ? group('Background', MOTION, 'motion') : null,
      h('p', { class: 'hint' }, 'Saved for your login on this device.'));
  };
  render();
  return wrap;
}

// ---------- Starfield (space theme only) ---------------------------
let sf = null;
function starfield(prefs) {
  const want = prefs.theme === 'space';
  if (!want) {
    if (sf) {
      cancelAnimationFrame(sf.raf);
      removeEventListener('resize', sf.resize);
      sf.canvas.remove();
      sf = null;
    }
    return;
  }
  const still = prefs.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!sf) {
    const canvas = document.createElement('canvas');
    canvas.className = 'starfield';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    const resize = () => {
      if (!sf) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
      sf.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round((innerWidth * innerHeight) / 4200);
      sf.stars = Array.from({ length: n }, () => ({
        x: Math.random() * innerWidth, y: Math.random() * innerHeight,
        r: Math.random() < 0.08 ? 1.3 + Math.random() : 0.3 + Math.random() * 0.8,
        a: 0.35 + Math.random() * 0.65, s: 0.4 + Math.random() * 1.6, p: Math.random() * 6.28,
        hue: Math.random() < 0.15 ? 'rgb(180,200,255)' : Math.random() < 0.08 ? 'rgb(255,220,180)' : '#fff',
      }));
      draw(performance.now());
    };
    sf = { canvas, ctx: canvas.getContext('2d'), stars: [], raf: 0, still, resize };
    addEventListener('resize', resize);
    resize();
  }
  sf.still = still;
  cancelAnimationFrame(sf.raf);
  if (!still) sf.raf = requestAnimationFrame(loop); else draw(0);
}

function draw(t) {
  const { ctx, stars, still } = sf;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (const s of stars) {
    const tw = still ? 1 : 0.6 + 0.4 * Math.sin(t / 1000 * s.s + s.p);
    ctx.globalAlpha = s.a * tw;
    ctx.fillStyle = s.hue;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

let last = 0;
function loop(t) {
  if (!sf) return;
  if (t - last > 50 && !document.hidden) { draw(t); last = t; }  // ~20 fps is plenty for twinkling
  sf.raf = requestAnimationFrame(loop);
}
