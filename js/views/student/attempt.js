import { sb, q, rpc } from '../../supa.js';
import { h, card, pageHead, fmtDate, scoreText, statusBadge, modal, field, select, toast, errorToast, REQUEST_KINDS, add } from '../../ui.js';
import { renderQuestion } from '../../render.js';
import { flagQuestionButton } from '../flag.js';

export function requestDialog(session, preset = {}) {
  const kinds = REQUEST_KINDS.filter((k) => !preset.kinds || preset.kinds.includes(k.value));
  const kind = select(kinds, preset.kind || kinds[0].value);
  const subject = h('input', { placeholder: 'Short title (optional)', value: preset.subject || '' });
  const msg = h('textarea', { rows: 5, required: true, placeholder: 'Explain clearly. For a marking dispute, say which question and why.' });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      await q(sb.from('requests').insert({
        kind: kind.value, subject: subject.value.trim() || null, message: msg.value.trim(), created_by: session.user.id,
        attempt_id: preset.attemptId || null, test_id: preset.testId || null, question_id: preset.questionId || null, paper_id: preset.paperId || null,
      }));
      toast('Sent to your teacher'); m.close(); document.dispatchEvent(new CustomEvent('flagschanged')); preset.onDone?.();
    } catch (err) { errorToast(err); }
  } }, field('Type', kind), field('Title', subject), field('Message', msg),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Send')));
  const m = modal(preset.title || 'Send a request', form);
}

export default async function attempt(root, { params, session }) {
  const id = params.id;
  const [paper, comments] = await Promise.all([
    rpc('get_attempt_paper', { p_attempt: id }),
    q(sb.from('comments').select('id, body, created_at, author:profiles!comments_author_id_fkey(full_name)').eq('attempt_id', id).order('created_at')),
  ]);
  const a = paper.attempt;
  if (a.status === 'in_progress') { location.replace(`#/me/take/${id}`); return; }
  const scores = a.item_scores || {};

  add(root, 
    pageHead(paper.test.title, `Attempt #${a.attempt_no} · submitted ${fmtDate(a.submitted_at)}`,
      h('button', { class: 'btn ghost', onclick: () => requestDialog(session, { kinds: ['retest', 'score_review', 'marking'], kind: 'retest', attemptId: id, testId: paper.test.id, subject: paper.test.title, title: 'Ask about this test' }) }, 'Request retest / review')),
    card(null, h('div', { class: 'score-bar' },
      h('div', 'Status ', statusBadge(a.status)),
      h('div', 'Score ', h('strong', scoreText(a))),
      a.status === 'submitted' ? h('span', { class: 'muted' }, 'Written answers are waiting for your teacher to mark. The score may go up.') : null)),
    comments.length ? card('Teacher comments', h('div', { class: 'comments' }, comments.map((c) => h('div', { class: 'comment' },
      h('div', { class: 'comment-head' }, h('strong', c.author?.full_name || 'Teacher'), h('span', { class: 'muted small' }, ` · ${fmtDate(c.created_at)}`)),
      h('p', { class: 'pre' }, c.body))))) : null,
    paper.revealed ? null : card(null, h('p', { class: 'muted' }, 'Correct answers will be shown after the deadline.')),
    h('div', { class: 'stack' }, paper.questions.map((qq, i) => h('div', { class: 'review-q' },
      renderQuestion(qq, { number: i + 1, answer: a.answers?.[qq.id] ?? (qq.type === 'mcq' ? null : ''), showKey: paper.revealed, awarded: scores[qq.id] }),
      h('div', { class: 'actions split' },
        flagQuestionButton(qq, { session, attemptId: id, testId: paper.test.id, testTitle: paper.test.title, number: i + 1, context: 'review', label: '⚑ Flag question error' }),
        h('button', { class: 'link small', onclick: () => requestDialog(session, { kinds: ['marking', 'score_review'], kind: 'marking', attemptId: id, questionId: qq.id, testId: paper.test.id, subject: `${paper.test.title} · Q${i + 1}`, title: `Marking review · Q${i + 1}` }) }, 'Request marking review'))))),
  );
}
