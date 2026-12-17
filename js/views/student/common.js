import { sb, q, rpc } from '../../supa.js';
import { h, card, toast, fmtDate } from '../../ui.js';

// The student's attempts. Scores stay hidden until the test's report is released.
export async function myAttempts(userId) {
  try {
    return await rpc('my_attempts');
  } catch (e) {
    // Before the 0009 migration is run: read the table directly.
    if (!/my_attempts|function|schema cache/i.test(e.message)) throw e;
    return q(sb.from('attempts').select('id, assignment_id, test_id, attempt_no, status, score, max_score, started_at, submitted_at, test:tests(title)').eq('student_id', userId))
      .then((rows) => rows.map((r) => ({ ...r, test_title: r.test?.title, report_ready: true })));
  }
}

// All assignments for the logged-in student with their attempts.
export async function myAssignments(userId) {
  const [assignments, attempts] = await Promise.all([
    q(sb.from('assignments').select('id, test_id, open_at, due_at, max_attempts, note, test:tests(id, title, description, time_limit_minutes)').order('due_at', { ascending: true, nullsFirst: false })),
    myAttempts(userId).then((rows) => rows.slice().sort((x, y) => x.attempt_no - y.attempt_no)),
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

// ---------- Classes and join codes (BW / General) ----------
// My classes and my join requests. Works (empty) before migration 0017.
export async function myClassStatus(uid) {
  const [links, reqs] = await Promise.all([
    q(sb.from('batch_students').select('batch:batches(*)').eq('student_id', uid)),
    sb.from('class_join_requests').select('id, status, created_at, decided_at, batch:batches(name, level)')
      .eq('student_id', uid).order('created_at', { ascending: false }).limit(5)
      .then((r) => r.data || []),
  ]);
  return { classes: links.map((l) => l.batch).filter(Boolean), requests: reqs };
}

// "Have a join code from your teacher?" box. onDone runs after a request is sent.
export function joinCodeCard(status, onDone) {
  const pending = status.requests.filter((r) => r.status === 'pending');
  const input = h('input', { class: 'code-input', maxlength: 20, autocapitalize: 'characters', spellcheck: 'false', placeholder: 'e.g. K7PQ3MZT', 'aria-label': 'Join code' });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Ask to join');
  const msg = h('div', { class: 'small' });
  const form = h('form', { class: 'join-form', onsubmit: async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    btn.disabled = true;
    try {
      const r = await rpc('request_class_join', { p_code: input.value.trim() });
      if (r?.status === 'member') toast(`You are already in ${r.class}`);
      else toast(`Request sent to join ${r?.class}. Your teacher will approve it.`);
      input.value = '';
      onDone?.();
    } catch (ex) { msg.textContent = ex.message; msg.className = 'small form-error'; }
    btn.disabled = false;
  } }, input, btn);
  return card('Join a school class',
    pending.length ? h('div', { class: 'join-pending' }, pending.map((r) => h('p', '⏳ Waiting for your teacher to approve you joining ',
      h('strong', r.batch?.name || 'a class'), h('span', { class: 'muted small' }, ` · asked ${fmtDate(r.created_at, false)}`)))) : null,
    h('p', { class: 'muted small' }, 'If your teacher gave you a class join code, type it here. Your teacher approves it, then the class tests and notices appear.'),
    form, msg);
}
