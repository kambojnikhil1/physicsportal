// Simulators tab: every built-in simulator on one page, and one sim at a time
// on its own page (for students to explore, or for a teacher to show the class).
import { sb, q } from '../supa.js';
import { h, add, pageHead } from '../ui.js';
import { renderContent } from '../course/content.js';
import * as B from '../course/blocks.js';
import { SIMS, BLOCKS, simById } from '../../sims/catalog.js';

async function myMissions(session) {
  if (session.profile.role !== 'student') return new Map();
  try {
    const rows = await q(sb.from('sim_progress').select('sim, mission').eq('student_id', session.user.id));
    const m = new Map();
    for (const r of rows) m.set(r.sim, (m.get(r.sim) || 0) + 1);
    return m;
  } catch { return new Map(); } // migration 0008 not run yet
}

export default async function sims(root, { params, session }) {
  const base = session.profile.role === 'student' ? '#/me/sims' : '#/staff/sims';
  if (params.id) return one(root, params.id, base, session);
  const done = await myMissions(session);
  const blocks = [...new Set(SIMS.map((s) => s.block))].sort();
  add(root,
    pageHead('Simulators', session.profile.role === 'student'
      ? 'Explore, play the games and finish missions to earn points'
      : 'Every portal simulator. Open one to show the class, or add it to a page with Insert → Portal simulator.'),
    blocks.map((b) => h('section', { class: 'sim-block' },
      h('h2', { class: 'sim-block-title' }, `Block ${b} · ${BLOCKS[b] || ''}`),
      h('div', { class: 'sim-grid' }, SIMS.filter((s) => s.block === b).map((s) => {
        const n = done.get(s.id) || 0;
        return h('a', { class: 'sim-card', href: `${base}/${s.id}` },
          h('div', { class: 'sim-card-icon' }, s.icon),
          h('div', { class: 'sim-card-body' },
            h('div', { class: 'sim-card-ch' }, s.chapter),
            h('h3', s.title),
            h('p', { class: 'muted small' }, s.blurb),
            h('div', { class: 'sim-card-meta' },
              h('span', { class: 'small' }, `🎯 ${n ? `${n} of ` : ''}${s.missions.length} missions`),
              h('span', { class: 'course-go' }, 'Open →'))));
      })))));
}

function one(root, id, base, session) {
  const s = simById(id);
  if (!s) throw new Error('Simulator not found.');
  const content = renderContent(B.lab(s).replace(/<p><br><\/p>$/, ''), { simBridge: session.profile.role === 'student', preview: session.profile.role !== 'student' });
  add(root,
    h('a', { href: base, class: 'back-link' }, '← All simulators'),
    h('div', { class: 'sim-page-head' }, h('h1', `${s.icon} ${s.title}`), h('span', { class: 'muted' }, s.chapter)),
    content.el);
  return content.destroy;
}
