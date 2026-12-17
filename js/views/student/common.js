import { sb, q } from '../../supa.js';

// All assignments for the logged-in student with their attempts.
export async function myAssignments(userId) {
  const [assignments, attempts] = await Promise.all([
    q(sb.from('assignments').select('id, test_id, open_at, due_at, max_attempts, note, test:tests(id, title, description, time_limit_minutes)').order('due_at', { ascending: true, nullsFirst: false })),
    q(sb.from('attempts').select('id, assignment_id, attempt_no, status, score, max_score, started_at, submitted_at').eq('student_id', userId).order('attempt_no')),
  ]);
  const now = Date.now();
  return assignments.map((a) => {
    const mine = attempts.filter((x) => x.assignment_id === a.id);
    const open = mine.find((x) => x.status === 'in_progress');
    const done = mine.filter((x) => x.status !== 'in_progress');
    const notYet = new Date(a.open_at).getTime() > now;
    const closed = a.due_at && new Date(a.due_at).getTime() < now;
    const canStart = !notYet && !closed && (open || mine.length < a.max_attempts);
    return { ...a, attempts: mine, open, done, latest: done[done.length - 1], notYet, closed, canStart };
  });
}
