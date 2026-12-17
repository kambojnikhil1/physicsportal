import { sb, q } from '../../supa.js';
import {
  h, clear, card, pageHead, table, fmtDate, scoreText, statusBadge, requestKindLabel, toast, errorToast,
  levelLabel, confirmBox, stat, pct, badge, add } from '../../ui.js';
import { activityText } from '../student/activity.js';

export default async function studentDetail(root, { params, session }) {
  const id = params.id;
  const [p, links, attempts, comments, reqs, activity] = await Promise.all([
    q(sb.from('profiles').select('*').eq('id', id).maybeSingle()),
    q(sb.from('batch_students').select('batch:batches(id, name, level, academic_year)').eq('student_id', id)),
    q(sb.from('attempts').select('id, test_id, status, score, max_score, attempt_no, started_at, submitted_at, item_scores, test:tests(title)').eq('student_id', id).order('started_at', { ascending: false })),
    q(sb.from('comments').select('id, body, created_at, visible_to_student, attempt_id, author_id, author:profiles!comments_author_id_fkey(full_name)').eq('student_id', id).order('created_at', { ascending: false })),
    q(sb.from('requests').select('id, kind, status, message, response, created_at').eq('created_by', id).order('created_at', { ascending: false })),
    q(sb.from('activity_log').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(50)),
  ]);
  if (!p) { add(root, pageHead('Student not found'), h('p', 'This student does not exist or is not in your classes.')); return; }

  const done = attempts.filter((a) => a.status !== 'in_progress' && a.max_score);
  const avg = done.length ? done.reduce((s, a) => s + Number(a.score || 0) / Number(a.max_score), 0) / done.length : null;

  // Compute topic / chapter accuracy across completed tests
  const testIds = [...new Set(done.map((a) => a.test_id).filter(Boolean))];
  const topicMap = new Map();
  if (testIds.length) {
    try {
      const [tqRows, chRows] = await Promise.all([
        q(sb.from('test_questions').select('test_id, question_id, marks, question:questions(chapter_code, marks)').in('test_id', testIds)),
        q(sb.from('chapters').select('code, name')),
      ]);
      const chNames = new Map(chRows.map((c) => [c.code, c.name]));
      const byTest = new Map();
      for (const tq of tqRows) {
        if (!byTest.has(tq.test_id)) byTest.set(tq.test_id, []);
        byTest.get(tq.test_id).push(tq);
      }
      for (const a of done) {
        for (const tq of (byTest.get(a.test_id) || [])) {
          const s = a.item_scores?.[tq.question_id];
          if (s === undefined || s === null) continue;
          const code = tq.question?.chapter_code || 'Other';
          const maxM = Number(tq.marks ?? tq.question?.marks ?? 1);
          if (!topicMap.has(code)) topicMap.set(code, { code, name: chNames.get(code) || code, earned: 0, max: 0, count: 0 });
          const entry = topicMap.get(code);
          entry.earned += Number(s);
          entry.max += maxM;
          entry.count++;
        }
      }
    } catch (_) { /* ignore */ }
  }
  const topicRows = [...topicMap.values()].filter((t) => t.max > 0).sort((a, b) => (a.earned / a.max) - (b.earned / b.max));

  const commentList = h('div', { class: 'comments' });
  const drawComments = () => {
    clear(commentList).append(comments.length ? comments.map((c) => h('div', { class: 'comment' },
      h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Staff'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`),
        c.visible_to_student ? null : h('span', { class: 'badge' }, 'Private'),
        c.author_id === session.user.id || session.profile.role === 'admin'
          ? h('button', { class: 'link small', onclick: async () => {
            if (!(await confirmBox('Delete this comment?', { danger: true, okText: 'Delete' }))) return;
            try { await q(sb.from('comments').delete().eq('id', c.id)); comments.splice(comments.indexOf(c), 1); drawComments(); } catch (e) { errorToast(e); }
          } }, 'Delete') : null),
      h('p', { class: 'pre' }, c.body))) : h('p', { class: 'muted' }, 'No comments yet.'));
  };
  drawComments();
  const body = h('textarea', { rows: 3, placeholder: 'Write a comment about this student’s performance…' });
  const priv = h('input', { type: 'checkbox' });
  const addComment = h('div', { class: 'stack' }, body,
    h('div', { class: 'actions split' }, h('label', { class: 'check' }, priv, 'Private (staff only)'),
      h('button', { class: 'btn', onclick: async () => {
        if (!body.value.trim()) return;
        try {
          const [c] = await q(sb.from('comments').insert({ student_id: id, body: body.value.trim(), visible_to_student: !priv.checked, author_id: session.user.id })
            .select('id, body, created_at, visible_to_student, attempt_id, author_id, author:profiles!comments_author_id_fkey(full_name)'));
          comments.unshift(c); body.value = ''; drawComments(); toast('Comment added');
        } catch (e) { errorToast(e); }
      } }, 'Add comment')));

  add(root,
    pageHead(p.full_name, [p.student_code, p.username || p.email, links.map((l) => `${l.batch.name} (${levelLabel(l.batch.level)})`).join(', ')].filter(Boolean).join(' · ')),
    h('div', { class: 'stats' },
      stat('Tests done', done.length),
      stat('Average score', avg === null ? '—' : pct(avg, 1)),
      stat('Topics covered', topicRows.length),
      stat('Open requests', reqs.filter((r) => ['open', 'in_review'].includes(r.status)).length)),
    card('Online tests', table([
      { label: 'Test', render: (a) => a.test?.title },
      { label: 'Attempt', render: (a) => `#${a.attempt_no}` },
      { label: 'Score', render: scoreText },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      { label: 'Submitted', render: (a) => fmtDate(a.submitted_at) },
    ], attempts, { empty: 'No attempts yet.', onRow: (a) => { location.hash = `#/staff/attempts/${a.id}`; } })),
    card('Topic performance', topicRows.length
      ? table([
          { label: 'Chapter', render: (t) => h('div', h('strong', t.code), t.name && t.name !== t.code ? h('span', { class: 'muted small' }, ` · ${t.name}`) : null) },
          { label: 'Questions', render: (t) => t.count },
          { label: 'Accuracy', render: (t) => badge(pct(t.earned, t.max), t.earned / t.max >= 0.75 ? 'good' : (t.earned / t.max < 0.5 ? 'bad' : 'warn')) },
        ], topicRows)
      : h('p', { class: 'muted' }, 'Topic mastery appears after this student completes graded questions.')),
    h('div', { class: 'grid-2' },
      card('Teacher comments', addComment, commentList),
      card('Requests from this student', table([
        { label: 'Type', render: (r) => requestKindLabel(r.kind) },
        { label: 'Status', render: (r) => statusBadge(r.status) },
        { label: 'When', render: (r) => fmtDate(r.created_at, false) },
      ], reqs, { empty: 'None.', onRow: () => { location.hash = '#/staff/requests'; } }))),
    card('Activity', activity.length ? h('ul', { class: 'timeline' }, activity.map((a) => h('li', h('span', { class: 'muted small' }, fmtDate(a.created_at)), ' ', activityText(a)))) : h('p', { class: 'muted' }, 'No activity yet.')),
  );
}
