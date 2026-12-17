import { sb, q, rpc } from '../../supa.js';
import { myAttempts } from './common.js';
import { h, card, pageHead, table, fmtDate, fmtNum, scoreText, statusBadge, pct, badge, add } from '../../ui.js';
import { activityText } from './activity.js';
import { statusChip, MODES } from '../../course/written.js';

function writtenCard(rows) {
  return card('Written work', table([
    { label: 'Task', render: (r) => h('strong', r.course_pages?.title || 'Written task') },
    { label: 'How', render: (r) => (MODES[r.mode] ? `${MODES[r.mode].icon} ${MODES[r.mode].label}` : '—') },
    { label: 'Status', render: (r) => statusChip(r.status) },
    { label: 'Score', render: (r) => (r.status === 'marked' && r.score !== null ? `${fmtNum(r.score)}${r.total ? ` / ${fmtNum(r.total)}` : ''}` : '—') },
    { label: 'Teacher’s comment', render: (r) => (r.status === 'marked' || r.status === 'incomplete' ? r.comment || '' : '') },
    { label: 'Handed in', render: (r) => fmtDate(r.submitted_at) },
  ], rows, { empty: 'No written work handed in yet. Exam-style question pages in your courses have an answer box.', onRow: (r) => { location.hash = `#/me/pages/${r.page_id}`; } }));
}

export default async function history(root, { session }) {
  const [attempts, activity, written, practiceCat] = await Promise.all([
    myAttempts(session.user.id).then((rows) => rows.slice().sort((x, y) => new Date(y.started_at) - new Date(x.started_at))),
    q(sb.from('activity_log').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(100)),
    sb.from('task_submissions').select('id, page_id, status, mode, score, total, comment, submitted_at, marked_at, course_pages(title)')
      .eq('student_id', session.user.id).neq('status', 'draft').order('updated_at', { ascending: false }).then((r) => r.data || []).catch(() => []),
    rpc('practice_catalog', { p_levels: null }).catch(() => null),
  ]);

  const practiceWeak = (practiceCat?.chapters || [])
    .filter((c) => c.tried > 0)
    .map((c) => ({ ...c, rate: (c.correct || 0) / c.tried }))
    .sort((a, b) => a.rate - b.rate);

  const topicCard = card(
    h('span', 'Topic mastery & mistake review ',
      h('a', { class: 'btn ghost small', style: { marginLeft: 'auto' }, href: '#/me/practice?go=mistakes' }, '🔁 Review mistakes')),
    practiceWeak.length
      ? table([
        { label: 'Chapter', render: (c) => h('span', badge(c.code), ` ${c.name}`) },
        { label: 'Practised', render: (c) => `${c.tried} MCQs` },
        { label: 'Accuracy', render: (c) => badge(pct(c.correct, c.tried), c.rate >= 0.7 ? 'good' : c.rate >= 0.45 ? 'warn' : 'bad') },
        { label: '', class: 'right', render: (c) => h('a', { class: 'btn ghost small', href: `#/me/practice?chapter=${encodeURIComponent(c.code)}` }, 'Practise →') },
      ], practiceWeak.slice(0, 8))
      : h('p', { class: 'muted' }, 'Practise questions by topic in the Practice Zone to see your mastery per chapter and weak-topic revision links here.'));

  add(root,
    pageHead('My results', 'Every online test you have taken and your topic strengths.'),
    card('Online tests', table([
      { label: 'Test', render: (a) => h('strong', a.test_title || a.test?.title) },
      { label: 'Attempt', render: (a) => `#${a.attempt_no}` },
      { label: 'Score', render: (a) => (a.status !== 'in_progress' && a.report_ready === false ? h('span', { class: 'muted' }, 'Not released yet') : scoreText(a)) },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      { label: 'Completed', render: (a) => fmtDate(a.submitted_at) },
    ], attempts, { empty: 'No tests taken yet.', onRow: (a) => { location.hash = a.status === 'in_progress' ? `#/me/take/${a.id}` : `#/me/attempts/${a.id}`; } })),
    writtenCard(written),
    topicCard,
    card('Activity history', activity.length ? h('ul', { class: 'timeline' }, activity.map((a) => h('li', h('span', { class: 'muted small' }, fmtDate(a.created_at)), ' ', activityText(a)))) : h('p', { class: 'muted' }, 'No activity yet.')));
}
