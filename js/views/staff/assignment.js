import { sb, q } from '../../supa.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, stat, pct, toCSV, downloadText, levelLabel, add } from '../../ui.js';

export default async function assignment(root, { params }) {
  const a = await q(sb.from('assignments').select('*, test:tests(id, title), batch:batches(name, level), student:profiles!assignments_student_id_fkey(full_name)').eq('id', params.id).maybeSingle());
  if (!a) { add(root, pageHead('Assignment not found')); return; }
  const [roster, attempts] = await Promise.all([
    q(sb.from('assignment_roster').select('student_id').eq('assignment_id', a.id)),
    q(sb.from('attempts').select('id, student_id, attempt_no, status, score, max_score, started_at, submitted_at').eq('assignment_id', a.id).order('attempt_no')),
  ]);
  const ids = [...new Set([...roster.map((r) => r.student_id), ...attempts.map((x) => x.student_id)])];
  const people = ids.length ? await q(sb.from('profiles').select('id, full_name, student_code').in('id', ids)) : [];
  const rows = people.map((p) => {
    const mine = attempts.filter((x) => x.student_id === p.id);
    const done = mine.filter((x) => x.status !== 'in_progress');
    const best = done.reduce((b, x) => (!b || Number(x.score) / Number(x.max_score || 1) > Number(b.score) / Number(b.max_score || 1) ? x : b), null);
    const latest = mine[mine.length - 1];
    return { ...p, attempts: mine, best, latest };
  }).sort((x, y) => x.full_name.localeCompare(y.full_name));

  const finished = rows.filter((r) => r.best);
  const avg = finished.length ? finished.reduce((s, r) => s + Number(r.best.score || 0) / Number(r.best.max_score || 1), 0) / finished.length : null;

  const exportCsv = () => downloadText(`${a.test.title.replace(/\W+/g, '_')}_results.csv`, toCSV([
    ['Student', 'Code', 'Status', 'Best score', 'Max', 'Percent', 'Attempts', 'Submitted'],
    ...rows.map((r) => [r.full_name, r.student_code || '', r.latest ? r.latest.status : 'not started', r.best?.score ?? '', r.best?.max_score ?? '', r.best ? pct(r.best.score, r.best.max_score) : '', r.attempts.length, r.best?.submitted_at || '']),
  ]));

  add(root, 
    pageHead(a.test.title, `${a.batch ? `${a.batch.name} (${levelLabel(a.batch.level)})` : a.student?.full_name} · due ${fmtDate(a.due_at)} · ${a.max_attempts} attempt(s) allowed`,
      h('a', { class: 'btn ghost', href: `#/staff/tests/${a.test.id}` }, 'Open test'),
      h('button', { class: 'btn ghost', onclick: exportCsv }, 'Export CSV')),
    h('div', { class: 'stats' },
      stat('Students', rows.length), stat('Submitted', finished.length),
      stat('Not started', rows.filter((r) => !r.attempts.length).length),
      stat('Class average', avg === null ? '—' : pct(avg, 1))),
    card('Students', table([
      { label: 'Student', render: (r) => h('a', { href: `#/staff/students/${r.id}`, onclick: (e) => e.stopPropagation() }, r.full_name) },
      { label: 'Status', render: (r) => (r.latest ? statusBadge(r.latest.status) : h('span', { class: 'muted' }, 'Not started')) },
      { label: 'Best score', render: (r) => scoreText(r.best) },
      { label: 'Attempts', render: (r) => r.attempts.length },
      { label: 'Submitted', render: (r) => fmtDate(r.best?.submitted_at) },
    ], rows, { empty: 'No students in this assignment.', onRow: (r) => { if (r.latest) location.hash = `#/staff/attempts/${(r.best || r.latest).id}`; } })));
}
