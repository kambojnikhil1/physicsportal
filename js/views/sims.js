// Simulators tab: every built-in simulator on one page, and one sim at a time
// on its own page (for students to explore, or for a teacher to show the class).
import { sb, q } from '../supa.js';
import { h, add, pageHead } from '../ui.js';
import { renderContent } from '../course/content.js';
import * as B from '../course/blocks.js';
import { exportMenu } from '../course/export.js';
import { SIMS, CATS, SIM_LEVELS, simById } from '../../sims/catalog.js';

async function myMissions(session) {
  if (!session?.profile) {  // visitor: missions ticked in this visit only
    try { return new Map(Object.entries(JSON.parse(sessionStorage.getItem('pp-guest-sims') || '{}')).map(([k, v]) => [k, v.length])); } catch { return new Map(); }
  }
  if (session.profile.role !== 'student') return new Map();
  try {
    const rows = await q(sb.from('sim_progress').select('sim, mission').eq('student_id', session.user.id));
    const m = new Map();
    for (const r of rows) m.set(r.sim, (m.get(r.sim) || 0) + 1);
    return m;
  } catch { return new Map(); } // migration 0008 not run yet
}

// session is null for visitors without an account (public page #/sims).
export default async function sims(root, { params, session }) {
  const role = session?.profile?.role;
  const base = !role ? '#/sims' : role === 'student' ? '#/me/sims' : '#/staff/sims';
  if (params.id) return one(root, params.id, base, session);
  const done = await myMissions(session);
  const tiles = tileMotion();
  const pick = { cat: 'all', level: 'all' };
  const out = h('div');
  const chipRow = (label, key, opts) => {
    const row = h('div', { class: 'px-chips', role: 'group', 'aria-label': label }, opts.map(([v, text]) => h('button', {
      type: 'button', class: `px-chip${pick[key] === v ? ' on' : ''}`, 'aria-pressed': String(pick[key] === v),
      onclick: (e) => {
        pick[key] = v;
        for (const b of row.children) { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); }
        draw();
      },
    }, text)));
    return row;
  };
  function draw() {
    tiles.reset();
    const list = SIMS.filter((s) => (pick.cat === 'all' || s.cat === pick.cat) && (pick.level === 'all' || s.levels.includes(pick.level)));
    const groups = CATS.map((c) => [c, list.filter((s) => s.cat === c.id)]).filter(([, l]) => l.length);
    out.replaceChildren(...(groups.length ? groups.map(([c, l]) => h('section', { class: 'sim-block' },
      h('h2', { class: 'sim-block-title' }, `${c.icon} ${c.label}`),
      h('div', { class: 'sim-grid' }, l.map((s) => tile(s, base, done.get(s.id) || 0, tiles)))))
      : [h('p', { class: 'muted' }, 'No simulators for this level in this category yet.')]));
  }
  add(root,
    pageHead('Simulators', !role ? 'Free to use, no account needed. Explore, play the games and try the missions. Log in to save mission points.'
      : role === 'student' ? 'Explore, play the games and finish missions to earn points'
      : 'Every portal simulator. Open one to show the class, or add it to a page with Insert → Portal simulator.'),
    h('div', { class: 'sim-filters' },
      chipRow('Category', 'cat', [['all', 'All'], ...CATS.map((c) => [c.id, `${c.icon} ${c.label}`])]),
      chipRow('Level', 'level', [['all', 'All levels'], ...SIM_LEVELS])),
    out);
  draw();
  return tiles.stop;
}

// One tile: a short silent loop of the simulator, its name and one line.
function tile(s, base, n, tiles) {
  const src = (ext) => new URL(`../../img/sims/${s.id}.${ext}`, import.meta.url).href;
  const pic = h('div', { class: 'sim-tile-pic' }, h('img', { src: src('webp'), alt: '', loading: 'lazy', decoding: 'async', width: 480, height: 300 }));
  tiles.watch(pic, src('mp4'));
  return h('a', { class: 'sim-tile', href: `${base}/${s.id}` }, pic,
    n ? h('span', { class: 'sim-tile-done', title: 'Missions done' }, `✓ ${n}/${s.missions.length}`) : null,
    h('div', { class: 'sim-tile-text' }, h('h3', s.title), h('p', s.line)));
}

// Loads and plays a tile's video only while it is on screen. With reduced motion
// (device or portal setting) or data saver, tiles stay still pictures.
function tileMotion() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off' || navigator.connection?.saveData;
  const io = still || !window.IntersectionObserver ? null : new IntersectionObserver((es) => es.forEach((e) => {
    let v = e.target.querySelector('video');
    if (!e.isIntersecting) { v?.pause(); return; }
    if (!v) {
      v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
      v.addEventListener('playing', () => v.classList.add('on'), { once: true });
      v.src = e.target.dataset.video;
      e.target.append(v);
    }
    v.play().catch(() => { /* autoplay blocked: the still picture stays */ });
  }), { threshold: 0.25 });
  return {
    watch(el, url) { el.dataset.video = url; io?.observe(el); },
    reset() { io?.disconnect(); },
    stop() { io?.disconnect(); },
  };
}

function one(root, id, base, session) {
  const s = simById(id);
  if (!s) throw new Error('Simulator not found.');
  const role = session?.profile?.role;
  const content = renderContent(B.lab(s).replace(/<p><br><\/p>$/, ''), { guest: !role, simBridge: role === 'student', preview: !!role && role !== 'student' });
  add(root,
    h('a', { href: base, class: 'back-link' }, '← All simulators'),
    h('div', { class: 'sim-page-head' }, h('h1', `${s.icon} ${s.title}`), h('span', { class: 'muted' }, s.chapter),
      !role ? h('span', { class: 'sim-guest-note small' }, '🔓 Free, no account needed · ', h('a', { href: '#/login' }, 'log in'), ' to save mission points') : null,
      exportMenu(() => ({ title: `${s.icon} ${s.title}`, subtitle: s.chapter, pages: [{ title: s.title, html: B.lab(s) }] }), { label: 'Export simulator' })),
    content.el);
  return content.destroy;
}
