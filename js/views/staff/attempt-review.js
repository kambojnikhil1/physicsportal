import { sb, q, rpc } from '../../supa.js';
import { router } from '../../app.js';
import { h, card, pageHead, fmtDate, fmtNum, scoreText, statusBadge, toast, errorToast, confirmBox, add } from '../../ui.js';
import { renderQuestion, shownLabel } from '../../render.js';
import { assignDialog } from './test-edit.js';
import { buildReport, exportButtons, paperSeed } from '../../report.js';

export default async function attemptReview(root, { params, session }) {
  const id = params.id;
  const [paper, meta, comments] = await Promise.all([
    rpc('get_attempt_paper', { p_attempt: id }),
    q(sb.from('attempts').select('*, student:profiles!attempts_student_id_fkey(id, full_name, student_code), assignment:assignments(id, due_at, max_attempts)').eq('id', id).single()),
    q(sb.from('comments').select('id, body, created_at, visible_to_student, author:profiles!comments_author_id_fkey(full_name)').eq('attempt_id', id).order('created_at')),
  ]);
  const scores = { ...(meta.item_scores || {}) };
  const answers = meta.answers || {};
  const totalBox = h('strong');
  const updateTotal = () => {
    const t = Object.values(scores).reduce((s, v) => s + (Number(v) || 0), 0);
    totalBox.textContent = `${fmtNum(t)} / ${fmtNum(meta.max_score)}`;
  };

  const qBox = h('div', { class: 'stack' });
  const seed = paperSeed(paper);
  paper.questions.forEach((qq, i) => {
    const awarded = scores[qq.id];
    const input = h('input', { type: 'number', min: 0, max: qq.marks, step: '0.5', value: awarded ?? '', class: 'mark-input',
      placeholder: qq.type === 'structured' ? 'Mark' : '', oninput: (e) => {
        if (e.target.value === '') delete scores[qq.id]; else scores[qq.id] = Math.min(Number(e.target.value), Number(qq.marks));
        updateTotal();
      } });
    qBox.append(h('div', { class: `review-q ${qq.type === 'structured' && awarded === undefined ? 'needs' : ''}` },
      renderQuestion(qq, { number: i + 1, answer: answers[qq.id] ?? (qq.type === 'mcq' ? null : ''), showKey: true, schemeOpen: qq.type === 'structured', seed }),
      h('div', { class: 'mark-row' }, h('label', 'Marks awarded ', input, ` / ${fmtNum(qq.marks)}`),
        qq.type === 'mcq' ? h('span', { class: 'muted small' }, ` Auto-marked. Student chose ${shownLabel(qq, answers[qq.id], seed) || 'nothing'}${seed && answers[qq.id] && shownLabel(qq, answers[qq.id], seed) !== answers[qq.id] ? ` (choices were shuffled: that is ${answers[qq.id]} in the original paper)` : ''}.`) : null)));
  });
  updateTotal();

  async function saveMarks() {
    const missing = paper.questions.filter((qq) => scores[qq.id] === undefined);
    if (missing.length && !(await confirmBox(`${missing.length} question(s) have no mark yet. They will count as 0. Save anyway?`))) return;
    for (const qq of missing) scores[qq.id] = 0;
    try {
      await q(sb.from('attempts').update({ item_scores: scores, status: 'marked' }).eq('id', id));
      toast('Marks saved'); router();
    } catch (e) { errorToast(e); }
  }

  const commentList = h('div', { class: 'comments' }, comments.map(commentNode));
  function commentNode(c) {
    return h('div', { class: 'comment' }, h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Staff'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`), c.visible_to_student ? null : h('span', { class: 'badge' }, 'Private')), h('p', { class: 'pre' }, c.body));
  }
  const ta = h('textarea', { rows: 3, placeholder: 'Comment for the student on this attempt…' });
  const priv = h('input', { type: 'checkbox' });

  add(root, 
    pageHead(`${meta.student.full_name}: ${paper.test.title}`,
      `Attempt #${meta.attempt_no} · started ${fmtDate(meta.started_at)} · submitted ${fmtDate(meta.submitted_at)}`,
      ...(meta.status === 'in_progress' ? [] : exportButtons(paper, comments)),
      h('a', { class: 'btn ghost', href: `#/staff/students/${meta.student.id}` }, 'Student record'),
      h('button', { class: 'btn ghost', onclick: () => assignDialog({ id: meta.test_id, title: paper.test.title }, () => toast('Retest assigned'), session, { studentId: meta.student.id, note: 'Retest' }) }, 'Give a retest')),
    card(null, h('div', { class: 'score-bar' },
      h('div', 'Status ', statusBadge(meta.status)),
      h('div', 'Current score ', h('strong', scoreText(meta))),
      h('div', 'New total ', totalBox),
      meta.status === 'in_progress' ? h('span', { class: 'muted' }, 'The student is still working on this.') : h('button', { class: 'btn', onclick: saveMarks }, 'Save marks'))),
    meta.status === 'in_progress' ? null : h('details', { class: 'card rp-staff' }, h('summary', { class: 'card-title' }, 'Report (as the student will see it once released)'), buildReport(paper, { comments: comments.filter((c) => c.visible_to_student) })),
    qBox,
    card('Comments on this attempt', commentList, h('div', { class: 'stack' }, ta,
      h('div', { class: 'actions split' }, h('label', { class: 'check' }, priv, 'Private (staff only)'),
        h('button', { class: 'btn', onclick: async () => {
          if (!ta.value.trim()) return;
          try {
            const [c] = await q(sb.from('comments').insert({ student_id: meta.student.id, attempt_id: id, body: ta.value.trim(), visible_to_student: !priv.checked, author_id: session.user.id })
              .select('id, body, created_at, visible_to_student, author:profiles!comments_author_id_fkey(full_name)'));
            commentList.append(commentNode(c)); ta.value = ''; toast('Comment added');
          } catch (e) { errorToast(e); }
        } }, 'Add comment')))),
    session.profile.role === 'admin' ? h('div', { class: 'actions' }, h('button', { class: 'btn ghost danger-text', onclick: async () => {
      if (!(await confirmBox('Delete this attempt? The student gets the attempt back (if the deadline has not passed).', { danger: true, okText: 'Delete attempt' }))) return;
      try { await q(sb.from('attempts').delete().eq('id', id)); toast('Attempt deleted'); history.back(); } catch (e) { errorToast(e); }
    } }, 'Delete this attempt')) : null);
}
