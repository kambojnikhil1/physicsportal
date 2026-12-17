import { sb, q, rpc } from '../../supa.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, pct, badge, add } from '../../ui.js';
import { activityText } from './activity.js';

export default async function history(root, { session }) {
  const [attempts, activity] = await Promise.all([
    q(sb.from('attempts').select('id, attempt_no, status, score, max_score, started_at, submitted_at, test:tests(title)').eq('student_id', session.user.id).order('started_at', { ascending: false })),
    q(sb.from('activity_log').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(100)),
  ]);

  const revealedPapers = await Promise.all(
    attempts.filter((a) => a.status !== 'in_progress').slice(0, 10)
      .map((a) => rpc('get_attempt_paper', { p_attempt: a.id }).catch(() => null)),
  );

  const chapStats = new Map();
  let missedTotal = 0;
  for (const p of revealedPapers) {
    if (!p?.revealed || !p.questions) continue;
    for (const qq of p.questions) {
      const code = qq.chapter_code || 'Other';
      const maxM = Number(qq.marks ?? 1);
      const earned = Number(p.attempt?.item_scores?.[qq.id] ?? 0);
      if (earned < maxM) missedTotal++;
      if (!chapStats.has(code)) chapStats.set(code, { code, earned: 0, max: 0, count: 0 });
      const row = chapStats.get(code);
      row.earned += earned;
      row.max += maxM;
      row.count++;
    }
  }
  const weakRows = [...chapStats.values()].filter((r) => r.max > 0).sort((a, b) => (a.earned / a.max) - (b.earned / b.max));

  add(root,
    pageHead('My results', 'Every online test you have taken and your topic strengths.',
      h('a', { class: 'btn', href: '#/practice?mistakes=1' }, missedTotal ? `Practice missed questions (${missedTotal})` : 'Practice missed questions')),
    card('Online tests', table([
      { label: 'Test', render: (a) => h('strong', a.test?.title) },
      { label: 'Attempt', render: (a) => `#${a.attempt_no}` },
      { label: 'Score', render: scoreText },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      { label: 'Completed', render: (a) => fmtDate(a.submitted_at) },
    ], attempts, { empty: 'No tests taken yet.', onRow: (a) => { location.hash = a.status === 'in_progress' ? `#/me/take/${a.id}` : `#/me/attempts/${a.id}`; } })),
    card('Topic mastery & weak-topic practice', weakRows.length
      ? table([
          { label: 'Chapter', render: (r) => h('strong', r.code) },
          { label: 'Questions reviewed', render: (r) => r.count },
          { label: 'Accuracy', render: (r) => badge(pct(r.earned, r.max), r.earned / r.max >= 0.75 ? 'good' : (r.earned / r.max < 0.5 ? 'bad' : 'warn')) },
          { label: '', class: 'right', render: (r) => h('a', { class: 'btn ghost small', href: `#/practice?chapter=${encodeURIComponent(r.code)}&mistakes=0` }, 'Practise topic') },
        ], weakRows)
      : h('p', { class: 'muted' }, 'Complete a test whose answers have been revealed to see your chapter mastery and practice missed questions.')),
    card('Activity history', activity.length ? h('ul', { class: 'timeline' }, activity.map((a) => h('li', h('span', { class: 'muted small' }, fmtDate(a.created_at)), ' ', activityText(a)))) : h('p', { class: 'muted' }, 'No activity yet.')));
}
