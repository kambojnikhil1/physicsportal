import { sb, q } from '../../supa.js';
import { h, card, pageHead, stat, table, fmtDate, scoreText, statusBadge, requestKindLabel, add } from '../../ui.js';
import { fetchOpenNotificationCount } from '../flag.js';

export default async function dashboard(root, { session }) {
  const admin = session.profile.role === 'admin';
  const count = (t, f = (x) => x) => f(sb.from(t).select('*', { count: 'exact', head: true })).then((r) => r.count ?? 0);
  const [students, batches, questions, tests, notif, toMark, recent, reqs] = await Promise.all([
    count('profiles', (x) => x.eq('role', 'student')),
    count('batches', (x) => x.eq('archived', false)),
    admin ? count('questions') : count('questions', (x) => x.eq('is_active', true)),
    count('tests'),
    fetchOpenNotificationCount(),
    count('attempts', (x) => x.eq('status', 'submitted')),
    q(sb.from('attempts').select('id, status, score, max_score, submitted_at, student:profiles!attempts_student_id_fkey(full_name), test:tests(title)')
      .neq('status', 'in_progress').order('submitted_at', { ascending: false }).limit(8)),
    q(sb.from('requests').select('id, kind, status, message, created_at, who:profiles!requests_created_by_fkey(full_name)')
      .in('status', ['open', 'in_review']).order('created_at', { ascending: false }).limit(6)),
  ]);

  const flagAlert = notif.flags > 0
    ? h('div', { class: 'note warn-note', style: { marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' } },
        h('span', h('strong', `⚑ ${notif.flags} question error flag${notif.flags === 1 ? '' : 's'}`), ' waiting for teacher/admin review.'),
        h('a', { class: 'btn small', href: '#/staff/requests' }, 'Review queue →'))
    : null;

  add(root,
    pageHead(`Hello, ${session.profile.full_name?.split(' ')[0] || 'there'}`, admin ? 'Admin dashboard' : 'Teacher dashboard'),
    flagAlert,
    h('div', { class: 'stats' },
      stat(admin ? 'Students' : 'My students', students, admin ? '#/staff/users' : '#/staff/students'),
      stat(admin ? 'Classes' : 'My classes', batches, '#/staff/batches'),
      stat('Questions', questions, '#/staff/questions'),
      stat('Tests', tests, '#/staff/tests'),
      stat('Awaiting marking', toMark, '#/staff/results?status=submitted'),
      stat('Open alerts & requests', notif.total, '#/staff/requests')),
    h('div', { class: 'grid-2' },
      card('Latest submissions', table([
        { label: 'Student', render: (r) => r.student?.full_name },
        { label: 'Test', render: (r) => r.test?.title },
        { label: 'Score', render: scoreText },
        { label: 'Status', render: (r) => statusBadge(r.status) },
        { label: 'When', render: (r) => fmtDate(r.submitted_at) },
      ], recent, { empty: 'No submissions yet.', onRow: (r) => { location.hash = `#/staff/attempts/${r.id}`; } })),
      card('Open requests', table([
        { label: 'From', render: (r) => r.who?.full_name },
        { label: 'Type', render: (r) => requestKindLabel(r.kind) },
        { label: 'Status', render: (r) => statusBadge(r.status) },
        { label: 'When', render: (r) => fmtDate(r.created_at, false) },
      ], reqs, { empty: 'No open requests.', onRow: () => { location.hash = '#/staff/requests'; } }))),
    questions === 0 && admin ? card('Get started',
      h('ol', { class: 'steps' },
        h('li', h('a', { href: '#/staff/import' }, 'Import the question bank'), ' from the old site export.'),
        h('li', h('a', { href: '#/staff/batches' }, 'Create your classes'), ' (Sec 3 to Sec 6).'),
        h('li', h('a', { href: '#/staff/users' }, 'Add students and teachers'), ', one by one or from a CSV.'),
        h('li', h('a', { href: '#/staff/tests' }, 'Build a test'), ' and assign it to a class.'))) : null,
  );
}
