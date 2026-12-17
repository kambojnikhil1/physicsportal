// Simulators tab: every built-in simulator on one page, and one sim at a time
// on its own page (free for guests, students, and teachers).
import { sb, q } from '../supa.js';
import { h, add, pageHead } from '../ui.js';
import { renderContent } from '../course/content.js';
import * as B from '../course/blocks.js';
import { exportMenu } from '../course/export.js';
import { SIMS, BLOCKS, simById } from '../../sims/catalog.js';

async function myMissions(session) {
  if (session?.profile?.role !== 'student') return new Map();
  try {
    const rows = await q(sb.from('sim_progress').select('sim, mission').eq('student_id', session.user.id));
    const m = new Map();
    for (const r of rows) m.set(r.sim, (m.get(r.sim) || 0) + 1);
    return m;
  } catch { return new Map(); }
}

export default async function sims(root, { params, session }) {
  const role = session?.profile?.role || null;
  const base = role === 'student' ? '#/me/sims' : role ? '#/staff/sims' : '#/sims';
  if (params.id) return one(root, params.id, base, session);

  const done = await myMissions(session);
  const list = [...SIMS].sort((a, b) => a.block - b.block || a.chapter.localeCompare(b.chapter));
  const subtitle = role === 'student'
    ? 'Explore, play the games and finish missions to earn points'
    : role
      ? 'Every portal simulator. Open one to show the class, or add it to a page with Insert → Portal simulator.'
      : `All ${SIMS.length} interactive physics simulators — free to explore without signing up.`;

  add(root,
    pageHead('Simulators', subtitle,
      !role ? h('a', { class: 'btn ghost', href: '#/practice' }, 'Practice questions') : null),
    h('div', { class: 'sim-grid' }, list.map((s) => {
      const n = done.get(s.id) || 0;
      return h('a', { class: 'sim-card', href: `${base}/${s.id}` },
        h('div', { class: 'sim-card-icon' }, s.icon),
        h('div', { class: 'sim-card-body' },
          h('div', { class: 'sim-card-ch' }, `Block ${s.block} · ${BLOCKS[s.block] || ''}`),
          h('h3', s.title),
          h('div', { class: 'muted small' }, s.chapter),
          h('p', { class: 'muted small' }, s.blurb),
          h('div', { class: 'sim-card-meta' },
            h('span', { class: 'small' }, n ? `🎯 ${n} of ${s.missions.length} missions done` : `🎯 ${s.missions.length} missions`),
            h('span', { class: 'course-go' }, 'Open →'))));
    })));
}

function one(root, id, base, session) {
  const s = simById(id);
  if (!s) throw new Error('Simulator not found.');
  const isStudent = session?.profile?.role === 'student';
  const content = renderContent(B.lab(s).replace(/<p><br><\/p>$/, ''), { simBridge: isStudent, preview: !isStudent });
  add(root,
    h('a', { href: base, class: 'back-link' }, '← All simulators'),
    h('div', { class: 'sim-page-head' }, h('h1', `${s.icon} ${s.title}`), h('span', { class: 'muted' }, s.chapter),
      exportMenu(() => ({ title: `${s.icon} ${s.title}`, subtitle: s.chapter, pages: [{ title: s.title, html: B.lab(s) }] }), { label: 'Export simulator' })),
    content.el);
  return content.destroy;
}
