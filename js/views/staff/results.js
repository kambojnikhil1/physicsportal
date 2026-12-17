import { sb, q } from '../../supa.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, add } from '../../ui.js';

export default async function results(root) {
  const [toMark, assignments] = await Promise.all([
    q(sb.from('attempts').select('id, submitted_at, score, max_score, status, student:profiles!attempts_student_id_fkey(full_name), test:tests(title)')
      .eq('status', 'submitted').order('submitted_at')),
    q(sb.from('assignments').select('id, open_at, due_at, max_attempts, test:tests(id, title), batch:batches(name), student:profiles!assignments_student_id_fkey(full_name), attempts(count)')
      .order('created_at', { ascending: false }).limit(200)),
  ]);
  const now = Date.now();
  add(root, 
    pageHead('Results', 'Review submissions, mark structured answers and see how each class did.'),
    card(`Awaiting marking (${toMark.length})`, table([
      { label: 'Student', render: (r) => r.student?.full_name },
      { label: 'Test', render: (r) => r.test?.title },
      { label: 'Auto-marked so far', render: scoreText },
      { label: 'Submitted', render: (r) => fmtDate(r.submitted_at) },
      { label: '', render: (r) => statusBadge(r.status) },
    ], toMark, { empty: 'Nothing to mark. MCQ tests are marked automatically.', onRow: (r) => { location.hash = `#/staff/attempts/${r.id}`; } })),
    card('Assignments', table([
      { label: 'Test', render: (a) => h('strong', a.test?.title) },
      { label: 'Assigned to', render: (a) => a.batch?.name || a.student?.full_name },
      { label: 'Due', render: (a) => h('span', { class: a.due_at && new Date(a.due_at) < now ? 'muted' : '' }, fmtDate(a.due_at)) },
      { label: 'Attempts', render: (a) => a.attempts?.[0]?.count ?? 0 },
    ], assignments, { empty: 'No tests assigned yet.', onRow: (a) => { location.hash = `#/staff/assignments/${a.id}`; } })),
  );
}
