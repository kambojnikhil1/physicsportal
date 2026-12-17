// Practice past paper MCQs for one course chapter: one at a time, instant feedback.
import { sb, q, rpc } from '../../supa.js';
import { h, add, clear, errorToast, select } from '../../ui.js';
import { paths, coverStyle } from '../../course/data.js';
import { renderQuestion, shownLabel } from '../../render.js';
import { flagButton } from '../../flags.js';
import { confetti } from '../../course/widgets.js';

const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export default async function practice(root, { params, session }) {
  const P = paths(session);
  const ch = await q(sb.from('course_chapters').select('id, title, course_id, course:courses(id, title, icon, color)').eq('id', params.id).maybeSingle());
  if (!ch) throw new Error('Chapter not found.');
  let filter = 'all'; let diff = '';
  let list = []; let i = 0; let points = 0;
  const results = new Map(); // id -> {choice, correct, answer, explanation}

  const stage = h('div', { class: 'practice-stage' });
  const dots = h('div', { class: 'q-nav practice-dots' });
  const score = h('div', { class: 'practice-score' });

  async function load() {
    clear(stage).append(h('div', { class: 'loading' }, 'Loading questions…'));
    list = await rpc('pyq_questions', { p_chapter: ch.id, p_filter: filter, p_difficulty: diff ? Number(diff) : null });
    i = 0; results.clear();
    draw();
  }

  function drawScore() {
    const tried = list.filter((x) => x.mine || results.has(x.id));
    const right = list.filter((x) => (results.get(x.id)?.correct ?? x.mine?.correct)).length;
    score.replaceChildren(
      h('span', h('strong', `${right}`), ` correct of ${tried.length} tried · ${list.length} questions`),
      points ? h('span', { class: 'points-pill small-pill' }, `+${points} pts this session`) : null);
  }

  function drawDots() {
    dots.replaceChildren(...list.map((x, k) => {
      const r = results.get(x.id); const st = r ? (r.correct ? 'right' : 'wrong') : x.mine ? (x.mine.correct ? 'right-old' : 'wrong-old') : '';
      return h('button', { class: `q-dot ${st} ${k === i ? 'current' : ''}`, onclick: () => { i = k; draw(); }, 'aria-label': `Question ${k + 1}` }, String(k + 1));
    }));
  }

  function draw() {
    drawScore(); drawDots();
    if (!list.length) {
      clear(stage).append(h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, filter === 'wrong' ? '🎉' : '🔭'),
        h('p', { class: 'muted' }, filter === 'wrong' ? 'No wrong answers to redo here. Nice work!' : filter === 'new' ? 'You have tried every question here.' : 'No past paper MCQs are linked to this chapter yet.')));
      return;
    }
    const qq = list[i];
    const r = results.get(qq.id);
    const meta = h('div', { class: 'q-meta muted small' },
      qq.paper ? `📄 ${qq.paper}${qq.question_number ? ` Q${qq.question_number}` : ''}` : 'Past paper', qq.difficulty ? ` · ${DIFF[qq.difficulty]}` : '',
      qq.mine && !r ? ` · last time: ${qq.mine.correct ? '✓ right' : '✗ wrong'}` : '');
    const node = renderQuestion({ ...qq, answer: r?.answer }, {
      number: i + 1, answer: r?.choice || '', showKey: !!r, disabled: !!r, seed: session.user.id,
      flag: flagButton(qq, { place: 'pyq', label: `${ch.title} · ${qq.paper ? `${qq.paper}${qq.question_number ? ` Q${qq.question_number}` : ''}` : `Q${i + 1}`}` }),
      onPick: r ? null : async (label) => {
        try {
          const res = await rpc('pyq_check', { p_chapter: ch.id, p_question: qq.id, p_choice: label });
          results.set(qq.id, { ...res, choice: label });
          if (res.point) points++;
          if (res.correct) { const b = stage.querySelector('.option:not([disabled])') || stage; const rc = b.getBoundingClientRect(); confetti(rc.left + 60, rc.top + 20); }
          draw();
        } catch (e) { errorToast(e); }
      },
    });
    clear(stage).append(meta, node,
      r ? h('div', { class: `feedback ${r.correct ? 'good' : 'bad'}` },
        r.correct ? (r.point ? '✓ Correct! +1 point' : '✓ Correct!') : `✗ Not quite. The answer is ${shownLabel(qq, r.answer, session.user.id)}.`,
        r.explanation ? h('div', { class: 'small', style: { marginTop: '.3rem' } }, r.explanation) : null) : null,
      h('div', { class: 'actions split' },
        h('button', { class: 'btn ghost', disabled: i === 0 || null, onclick: () => { i--; draw(); } }, '‹ Previous'),
        i < list.length - 1 ? h('button', { class: 'btn', onclick: () => { i++; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, r ? 'Next question ›' : 'Skip ›')
          : h('a', { class: 'btn', href: P.quiz(ch.id) }, 'Take the topic quiz 🏆')));
  }

  const filt = select([{ value: 'all', label: 'All questions' }, { value: 'new', label: 'Not tried yet' }, { value: 'wrong', label: 'Got wrong last time' }], filter, { onchange: (e) => { filter = e.target.value; load().catch(errorToast); } });
  const dsel = select([{ value: '', label: 'Any difficulty' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], diff, { onchange: (e) => { diff = e.target.value; load().catch(errorToast); } });

  add(root,
    h('a', { href: P.course(ch.course_id), class: 'back-link' }, `← ${ch.course?.title || 'Course'}`),
    h('section', { class: 'pyq-hero', style: coverStyle(ch.course?.color) },
      h('div', h('div', { class: 'resume-kicker light' }, '📝 Practice past paper questions'), h('h1', { class: 'course-hero-title' }, ch.title),
        h('p', { class: 'course-hero-sub' }, 'Pick an answer to check it straight away. A right answer on your first try earns 1 point.')),
      h('a', { class: 'btn hero-btn', href: P.quiz(ch.id) }, '🏆 Topic quiz')),
    h('div', { class: 'filters' }, filt, dsel), score, dots, stage);
  await load();
}
