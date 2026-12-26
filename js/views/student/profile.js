import { sb, q } from '../../supa.js';
import { h, card, pageHead, fmtDate, levelLabel, add, cohortBadge } from '../../ui.js';
import { myClassStatus, joinCodeCard } from './common.js';

export default async function profile(root, { session }) {
  const p = session.profile; const teacher = p.kind === 'teacher'; const own = p.self_signup || teacher;
  const [links, comments, cls] = await Promise.all([
    q(sb.from('batch_students').select('batch:batches(*)').eq('student_id', p.id)),
    q(sb.from('comments').select('id, body, created_at, attempt_id, author:profiles!comments_author_id_fkey(full_name)').eq('student_id', p.id).order('created_at', { ascending: false })),
    myClassStatus(p.id).catch(() => ({ classes: [], requests: [] })),
  ]);
  add(root, 
    pageHead('My profile', own ? 'This is your own account. Only you see your progress.' : 'Your details are managed by your teacher. Ask them if something is wrong.'),
    card('Details', h('dl', { class: 'kv' },
      h('dt', 'Name'), h('dd', p.full_name || '—'),
      h('dt', 'Login'), h('dd', p.username || p.email || '—'),
      own ? [h('dt', 'Account'), h('dd', teacher ? 'Teacher' : 'Student')] : [h('dt', 'Student code'), h('dd', p.student_code || '—')],
      teacher ? null : h('dt', 'Classes'), teacher ? null : h('dd', links.length ? links.map((l) => h('div', `${l.batch.name} · ${levelLabel(l.batch.level)} · ${l.batch.academic_year} `, cohortBadge(l.batch.cohort))) : '—'),
      h('dt', 'Member since'), h('dd', fmtDate(p.created_at, false))),
    h('a', { href: '#/me/account', class: 'small' }, 'Change my password')),
    teacher ? null : joinCodeCard(cls, () => window.dispatchEvent(new HashChangeEvent('hashchange'))),
    own && !comments.length ? null : card('Teacher comments', comments.length ? h('div', { class: 'comments' }, comments.map((c) => h('div', { class: 'comment' },
      h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Teacher'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`),
        c.attempt_id ? h('a', { class: 'small', href: `#/me/attempts/${c.attempt_id}` }, ' · on a test') : null),
      h('p', { class: 'pre' }, c.body)))) : h('p', { class: 'muted' }, 'No comments yet.')));
}
