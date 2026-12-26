import { sb, q, addEmails } from '../../supa.js';
import { h, clear, card, pageHead, table, debounce, add, cohortBadge } from '../../ui.js';

export default async function students(root) {
  const [people, links, batches] = await Promise.all([
    // Not the people who signed up as teachers (kind: SQL 0023).
    sb.from('profiles').select('id, full_name, student_code, username, is_active, kind').eq('role', 'student').order('full_name')
      .then((r) => (r.error ? q(sb.from('profiles').select('id, full_name, student_code, username, is_active').eq('role', 'student').order('full_name')) : r.data.filter((p) => p.kind !== 'teacher'))).then(addEmails),
    q(sb.from('batch_students').select('batch_id, student_id')),
    q(sb.from('batches').select('*').eq('archived', false)),
  ]);
  const classes = (id) => {
    const list = links.filter((l) => l.student_id === id).map((l) => batches.find((b) => b.id === l.batch_id)).filter(Boolean);
    return list.length ? h('span', list.map((b) => [b.name, ' ', cohortBadge(b.cohort), ' '])) : null;
  };
  const box = h('div');
  const draw = (t = '') => {
    const lc = t.toLowerCase();
    clear(box).append(table([
      { label: 'Name', render: (p) => h('strong', p.full_name) },
      { label: 'Code', key: 'student_code' },
      { label: 'Login', render: (p) => p.username || p.email },
      { label: 'Classes', render: (p) => classes(p.id) || '—' },
    ], people.filter((p) => !lc || [p.full_name, p.student_code, p.username].some((v) => (v || '').toLowerCase().includes(lc))),
    { empty: 'No students yet. Students appear here once the admin adds them to your classes.', onRow: (p) => { location.hash = `#/staff/students/${p.id}`; } }));
  };
  add(root, pageHead('My students', 'Students in the classes you teach.'),
    card(null, h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: 'Search', oninput: debounce((e) => draw(e.target.value)) })), box));
  draw();
}
