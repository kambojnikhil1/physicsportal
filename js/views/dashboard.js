// Dashboard for visitors (#/dashboard): every feature on one page, no account
// needed. The learner's own dashboard (student/home.js) uses the same tiles.
import { sb, q } from '../supa.js';
import { h, add, card, pageHead, stat, fmtDate } from '../ui.js';
import { SIMS } from '../../sims/catalog.js';
import { store, questions } from '../paper/model.js';
import { FREE_NOTE } from './public.js';

const read = (box, k, d) => { try { return JSON.parse(box.getItem(k)) || d; } catch { return d; } };

export function featureTiles(mine) {
  const base = mine ? '#/me' : '#';
  return h('div', { class: 'quick-tiles' }, [
    [`${base}/practice`, '🎯', 'Practice', 'Past paper questions, checked at once'],
    [`${base}/sims`, '🧪', 'Simulators', `${SIMS.length} labs and games to play with`],
    mine ? ['#/me/courses', '📚', 'Courses', 'Notes, videos and quick checks for every level'] : ['notes/', '📚', 'Notes', 'IGCSE, AS and A Level, with diagrams and quick checks'],
    ['#/worksheet', '📄', 'Question papers', 'Make a paper with your own header: print, PDF or Word'],
    ['papers/', '🗂️', 'Past papers', 'Every paper in the portal, one page each'],
    ['questions/', '🔍', 'Questions explained', 'By topic and by paper, with the mistakes to avoid'],
    ['guide/', '🧭', 'Exam guide', 'How Cambridge papers and mark schemes work'],
  ].map(([href, icon, title, sub]) => h('a', { class: 'quick-tile', href }, h('span', { class: 'quick-icon' }, icon), h('strong', title), h('span', { class: 'muted small' }, sub))));
}

function papersCard(uid) {
  const list = store(uid).papers().slice(0, 3);
  return list.length ? card('My latest question papers', list.map((p) => h('div', { class: 'pm-saved' }, h('div', h('strong', p.name || 'Paper'),
    h('div', { class: 'muted small' }, `${questions(p).length} questions · ${fmtDate(p.updated)}`)))), h('a', { href: '#/worksheet?tab=save' }, 'Open my papers')) : null;
}

// Learner: the last course page opened, and the latest question papers.
export function continueCard(uid) {
  const last = h('div');
  (async () => {
    const [row] = await q(sb.from('page_progress').select('page_id').eq('student_id', uid).order('updated_at', { ascending: false }).limit(1));
    const pg = row && await q(sb.from('course_pages').select('id, title').eq('id', row.page_id).maybeSingle());
    if (pg) last.append(h('a', { class: 'resume-card', href: `#/me/pages/${pg.id}` }, h('div', { class: 'resume-icon' }, '📖'),
      h('div', { class: 'resume-text' }, h('div', { class: 'resume-kicker' }, 'Jump back in'), h('strong', pg.title))));
  })().catch(() => { /* the dashboard works without it */ });
  return h('div', last, papersCard(uid));
}

export default function dashboard(root) {
  const v = read(sessionStorage, 'pp-guest-practice', {});
  const missions = Object.values(read(sessionStorage, 'pp-guest-sims', {})).reduce((n, x) => n + x.length, 0);
  const sim = SIMS[Math.floor(Date.now() / 86400000) % SIMS.length];
  add(root,
    pageHead('Dashboard', 'Everything in the portal, open to everyone'),
    h('div', { class: 'px-guest-nudge' }, h('span', `🔓 ${FREE_NOTE}`),
      h('span', { class: 'hp-row' }, h('a', { class: 'btn small', href: '#/signup' }, 'Create a free account'), h('a', { class: 'btn small ghost', href: '#/login' }, 'Log in'))),
    card('Explore', featureTiles(false)),
    card('This visit', h('div', { class: 'stats' },
      stat('Questions answered', v.answered || 0, '#/practice'),
      stat('Right', v.answered ? `${Math.round((v.correct / v.answered) * 100)}%` : '—', '#/practice'),
      stat('Written questions tried', v.written || 0, '#/practice'),
      stat('Simulator missions', missions, '#/sims'))),
    card('Simulator of the day', h('a', { class: 'dash-sim', href: `#/sims/${sim.id}` },
      h('img', { src: `img/sims/${sim.id}.webp`, alt: '', width: 240, height: 150, loading: 'lazy' }),
      h('div', h('strong', `${sim.icon} ${sim.title}`), h('p', { class: 'muted' }, sim.blurb), h('span', { class: 'hp-free-go' }, 'Play →')))),
    papersCard('guest'));
}
