import { sb, q, PROFILE_COLS, addEmails } from '../../supa.js';
import {
  h, clear, card, pageHead, table, fmtDate, scoreText, statusBadge, requestKindLabel, toast, errorToast,
  levelLabel, confirmBox, stat, pct, add, badge } from '../../ui.js';
import { activityText } from '../student/activity.js';

export default async function studentDetail(root, { params, session }) {
  const id = params.id;
  const [p, links, attempts, comments, reqs, activity] = await Promise.all([
    q(sb.from('profiles').select(PROFILE_COLS).eq('id', id).maybeSingle()).then(addEmails),
    q(sb.from('batch_students').select('batch:batches(id, name, level, academic_year)').eq('student_id', id)),
    q(sb.from('attempts').select('id, test_id, status, score, max_score, item_scores, attempt_no, started_at, submitted_at, test:tests(title)').eq('student_id', id).order('started_at', { ascending: false })),
    q(sb.from('comments').select('id, body, created_at, visible_to_student, attempt_id, author_id, author:profiles!comments_author_id_fkey(full_name)').eq('student_id', id).order('created_at', { ascending: false })),
    q(sb.from('requests').select('id, kind, status, message, response, created_at').eq('created_by', id).order('created_at', { ascending: false })),
    q(sb.from('activity_log').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(50)),
  ]);
  if (!p) { add(root, pageHead('Student not found'), h('p', 'This student does not exist or is not in your classes.')); return; }

  const done = attempts.filter((a) => a.status !== 'in_progress' && a.max_score);
  const avg = done.length ? done.reduce((s, a) => s + Number(a.score || 0) / Number(a.max_score), 0) / done.length : null;

  // Compute topic mastery across graded attempts
  const topicRows = [];
  const scoredTestIds = [...new Set(done.filter((a) => a.item_scores && Object.keys(a.item_scores).length).map((a) => a.test_id))];
  if (scoredTestIds.length) {
    try {
      const [tqs, chs] = await Promise.all([
        q(sb.from('test_questions').select('test_id, question_id, marks, question:questions(chapter_code, marks)').in('test_id', scoredTestIds)),
        q(sb.from('chapters').select('code, name')),
      ]);
      const chMap = new Map(chs.map((c) => [c.code, c.name]));
      const byTopic = new Map();
      for (const a of done) {
        if (!a.item_scores) continue;
        for (const tq of tqs.filter((x) => x.test_id === a.test_id)) {
          const val = a.item_scores[tq.question_id];
          if (val === undefined || val === null) continue;
          const code = tq.question?.chapter_code || 'Other';
          const qMax = Number(tq.marks ?? tq.question?.marks ?? 1);
          const cur = byTopic.get(code) || { code, name: chMap.get(code) || '', got: 0, max: 0, qs: 0 };
          cur.got += Number(val);
          cur.max += qMax;
          cur.qs++;
          byTopic.set(code, cur);
        }
      }
      topicRows.push(...[...byTopic.values()].filter((x) => x.max > 0).sort((a, b) => (a.got / a.max) - (b.got / b.max)));
    } catch (_) { /* optional */ }
  }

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
      stat('Average online score', avg === null ? '—' : pct(avg, 1)),
      stat('Open requests', reqs.filter((r) => ['open', 'in_review'].includes(r.status)).length)),
    card('Online tests', table([
      { label: 'Test', render: (a) => a.test?.title },
      { label: 'Attempt', render: (a) => `#${a.attempt_no}` },
      { label: 'Score', render: scoreText },
      { label: 'Status', render: (a) => statusBadge(a.status) },
      { label: 'Submitted', render: (a) => fmtDate(a.submitted_at) },
    ], attempts, { empty: 'No attempts yet.', onRow: (a) => { location.hash = `#/staff/attempts/${a.id}`; } })),
    card('Topic mastery breakdown', table([
      { label: 'Chapter', render: (t) => h('span', badge(t.code), t.name ? ` ${t.name}` : '') },
      { label: 'Questions', render: (t) => t.qs },
      { label: 'Score', render: (t) => `${Math.round(t.got * 10) / 10} / ${Math.round(t.max * 10) / 10}` },
      { label: 'Mastery', render: (t) => { const r = t.got / t.max; return badge(pct(t.got, t.max), r >= 0.7 ? 'good' : r >= 0.45 ? 'warn' : 'bad'); } },
    ], topicRows, { empty: 'Topic mastery will appear after the student completes marked tests.' })),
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
