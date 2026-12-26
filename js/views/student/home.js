import { sb, q, rpc } from '../../supa.js';
import { h, card, pageHead, fmtDate, scoreText, statusBadge, errorToast, stat, pct, badge, add } from '../../ui.js';
import { myAssignments, myClassStatus, joinCodeCard } from './common.js';
import { loadMine, isUnread } from '../../notices.js';
import { noticeCard } from './notices.js';
import { practiceCard } from './practice-card.js';

export async function startTest(assignmentId) {
  try {
    const attemptId = await rpc('start_attempt', { p_assignment: assignmentId });
    location.hash = `#/me/take/${attemptId}`;
  } catch (e) { errorToast(e); }
}

function dueText(a) {
  if (a.notYet) return `Opens ${fmtDate(a.open_at)}`;
  if (!a.due_at) return 'No deadline';
  const ms = new Date(a.due_at) - Date.now();
  if (ms < 0) return `Closed ${fmtDate(a.due_at)}`;
  const hrs = ms / 36e5;
  return hrs < 48 ? `Due in ${Math.max(1, Math.round(hrs))} h` : `Due ${fmtDate(a.due_at)}`;
}

export function assignmentCard(a) {
  const action = a.open
    ? h('button', { class: 'btn', onclick: () => { location.hash = `#/me/take/${a.open.id}`; } }, 'Continue')
    : a.canStart
      ? h('button', { class: 'btn', onclick: () => startTest(a.id) }, a.done.length ? 'Try again' : 'Start')
      : null;
  return h('div', { class: `task ${a.closed ? 'closed' : ''}`, id: `task-${a.id}` },
    h('div', { class: 'task-main' },
      h('div', { class: 'task-title' }, a.test?.title || 'Test'),
      h('div', { class: 'muted small' }, dueText(a),
        a.test?.time_limit_minutes ? ` · ${a.test.time_limit_minutes} min` : '',
        a.max_attempts > 1 ? ` · ${a.attempts.length}/${a.max_attempts} attempts used` : ''),
      a.note ? h('div', { class: 'small' }, a.note) : null),
    h('div', { class: 'task-side' },
      a.latest ? h('a', { href: `#/me/attempts/${a.latest.id}`, class: 'task-score' }, statusBadge(a.latest.status), ' ', a.latest.report_ready === false ? h('span', { class: 'muted small' }, 'Result not released yet') : scoreText(a.latest)) : null,
      action,
      !action && !a.latest ? badge(a.notYet ? 'Not open yet' : 'Missed', a.notYet ? '' : 'bad') : null));
}

export default async function home(root, { session, query }) {
  if (session.profile.kind === 'teacher') { await (await import('../teacher-home.js')).default(root, { session }); return; }
  const [list, comments, nst, cls] = await Promise.all([
    myAssignments(session.user.id),
    q(sb.from('comments').select('id, body, created_at, author:profiles!comments_author_id_fkey(full_name)').eq('student_id', session.user.id).order('created_at', { ascending: false }).limit(3)),
    loadMine(session.user.id),
    myClassStatus(session.user.id).catch(() => ({ classes: [], requests: [] })),
  ]);
  // Just signed up: say where they landed (once).
  let placed = null;
  try { placed = JSON.parse(sessionStorage.getItem('pp-just-signed-up') || 'null'); } catch (_) { /* ignore */ }
  sessionStorage.removeItem('pp-just-signed-up');
  const noClass = !cls.classes.length;
  // Unread notices first; otherwise the two most important live ones.
  const unread = nst.list.filter(isUnread);
  const topNotices = (unread.length ? unread : nst.list).slice(0, 3);
  const todo = list.filter((a) => (a.canStart && !a.done.length) || a.open);
  const rest = list.filter((a) => !todo.includes(a));
  const finished = list.flatMap((a) => a.done).filter((x) => x.max_score);
  const scored = finished.filter((x) => x.score !== null && x.score !== undefined);
  const avg = scored.length ? scored.reduce((s, x) => s + Number(x.score) / Number(x.max_score), 0) / scored.length : null;

  const general = session.profile.cohort === 'general';
  const tiles = h('div', { class: 'quick-tiles' }, [
    ['#/me/courses', '📚', 'Courses', 'Notes, videos and quick checks for every class'],
    ['#/me/sims', '🧪', 'Simulators', 'Play with forces, waves, circuits and more'],
    ['#/me/notices', '📣', 'Notices', 'News from your teacher'],
    ['#/me/practice', '🎯', 'Practice', 'Past paper questions, marked at once'],
  ].map(([href, icon, title, sub]) => h('a', { class: 'quick-tile', href }, h('span', { class: 'quick-icon' }, icon), h('strong', title), h('span', { class: 'muted small' }, sub))));

  add(root,
    pageHead(`Hi ${session.profile.full_name?.split(' ')[0] || ''}`, general ? 'What would you like to explore today?' : 'Your tests and results'),
    placed ? h('div', { class: 'card welcome-card' }, h('h2', 'Welcome aboard! 🚀'),
      placed.status === 'joined' ? h('p', 'Your account is ready and you are in ', h('strong', placed.class), '. Open ', h('a', { href: '#/me/courses' }, 'Courses'), ' to start learning. The courses of the other classes are open to you too.')
        : placed.status === 'pending' ? h('p', 'Your account is ready. We have asked for you to be added to ', h('strong', placed.class), '. Its tests and notices appear once that is approved. Until then, all courses are open to you.')
          : h('p', 'Your account is ready. All courses are open to you: pick any class under ', h('a', { href: '#/me/courses' }, 'Courses'), '.'),
      h('p', { class: 'muted small' }, `Your username is ${session.profile.username || ''}. Keep your password safe: there is no email reset.`)) : null,
    practiceCard(),
    noClass && (!general || cls.requests.some((r) => r.status === 'pending')) ? joinCodeCard(cls, () => window.dispatchEvent(new HashChangeEvent('hashchange'))) : null,
    general ? card('Start learning', tiles) : h('div', { class: 'stats' },
      stat('To do', todo.length), stat('Tests completed', finished.length), stat('Average score', avg === null ? '—' : pct(avg, 1), '#/me/history')),
    topNotices.length ? card(unread.length ? `New notices (${unread.length})` : 'Notices',
      h('div', { class: 'notices compact' }, topNotices.map((n) => noticeCard(n))),
      h('a', { href: '#/me/notices' }, nst.list.length > topNotices.length ? `See all ${nst.list.length} notices` : 'Open notices')) : null,
    general ? null : card('To do', todo.length ? h('div', { class: 'tasks' }, todo.map(assignmentCard)) : h('p', { class: 'muted' }, 'Nothing due right now. 🎉')),
    general ? null : card('Other assigned tests', rest.length ? h('div', { class: 'tasks' }, rest.map(assignmentCard)) : h('p', { class: 'muted' }, list.length ? 'Nothing else.' : 'No tests assigned yet.')),
    comments.length ? card('Latest teacher comments', h('div', { class: 'comments' }, comments.map((c) => h('div', { class: 'comment' },
      h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Teacher'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`)),
      h('p', { class: 'pre' }, c.body)))), h('a', { href: '#/me/profile' }, 'See all')) : null);

  // Arrived from a notice's "Go to test" button: show that test.
  const target = query?.get('a') && document.getElementById(`task-${query.get('a')}`);
  if (target) { target.scrollIntoView({ block: 'center' }); target.classList.add('flash'); }
}
