import { sb, q } from '../../supa.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, add } from '../../ui.js';
import { activityText } from './activity.js';

export default async function history(root, { session }) {
  const [attempts, activity] = await Promise.all([
    q(sb.from('attempts').select('id, attempt_no, status, score, max_score, started_at, submitted_at, test:tests(title)').eq('student_id', session.user.id).order('started_at', { ascending: false })),
    q(sb.from('activity_log').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(100)),
  ]);
  add(root, 
    pageHead('My results', 'Every online test you have taken.'),
    card('Online tests', table([
      { label: 'Test', render: (a) => h('strong', a.test?.title) },
      { label: 'Attempt', render: (a) => `#${a.attempt_no}` },
      { label: 'Score', render: scoreText },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      { label: 'Completed', render: (a) => fmtDate(a.submitted_at) },
    ], attempts, { empty: 'No tests taken yet.', onRow: (a) => { location.hash = a.status === 'in_progress' ? `#/me/take/${a.id}` : `#/me/attempts/${a.id}`; } })),
    card('Offline assessments', h('p', { class: 'muted' }, 'Your CA1–CA4, unit test, term test, workbook and project marks will appear here once your teacher enters them.')),
    card('Activity history', activity.length ? h('ul', { class: 'timeline' }, activity.map((a) => h('li', h('span', { class: 'muted small' }, fmtDate(a.created_at)), ' ', activityText(a)))) : h('p', { class: 'muted' }, 'No activity yet.')));
}
