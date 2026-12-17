// Topic quiz: 20 shuffled past paper MCQs for a course chapter, marked on the server, with points.
import { sb, q, rpc } from '../../supa.js';
import { h, add, clear, errorToast, confirmBox, fmtDate } from '../../ui.js';
import { paths, coverStyle, progressRing } from '../../course/data.js';
import { renderQuestion } from '../../render.js';
import { flagButton } from '../../flags.js';
import { confetti } from '../../course/widgets.js';

export default async function quiz(root, { params, session }) {
  const P = paths(session);
  const ch = await q(sb.from('course_chapters').select('id, title, course_id, course:courses(id, title, icon, color)').eq('id', params.id).maybeSingle());
  if (!ch) throw new Error('Chapter not found.');
  const back = h('a', { href: P.course(ch.course_id), class: 'back-link' }, `← ${ch.course?.title || 'Course'}`);
  const hero = (kicker, sub) => h('section', { class: 'pyq-hero', style: coverStyle(ch.course?.color) },
    h('div', h('div', { class: 'resume-kicker light' }, kicker), h('h1', { class: 'course-hero-title' }, ch.title), sub ? h('p', { class: 'course-hero-sub' }, sub) : null));

  // ---------- Intro ----------
  async function intro() {
    const [counts, past] = await Promise.all([
      rpc('pyq_counts', { p_course: ch.course_id }),
      q(sb.from('topic_quizzes').select('id, score, total, points, submitted_at').eq('chapter_id', ch.id).eq('student_id', session.user.id).not('submitted_at', 'is', null).order('submitted_at', { ascending: false }).limit(10)),
    ]);
    const n = Math.min(20, counts?.[ch.id] || 0);
    const best = past.reduce((b, x) => (!b || x.points > b.points ? x : b), null);
    clear(root).append(back, hero('🏆 Topic quiz', `${n} past paper MCQs, shuffled. A new mix every time.`),
      h('div', { class: 'grid-2 quiz-intro' },
        h('section', { class: 'card' }, h('h2', 'How points work'),
          h('ul', { class: 'steps' },
            h('li', '⭐ 5 points for every correct answer'),
            h('li', `🎯 +25 bonus for full marks (${n}/${n})`),
            h('li', '📈 Your best quiz for this chapter counts towards your course points, so retakes can only help'),
            h('li', '✅ Answers and the correct key are shown after you submit')),
          n ? h('button', { class: 'btn big-btn', onclick: () => start().catch(errorToast) }, past.length ? 'Start a new quiz' : 'Start the quiz') : h('p', { class: 'muted' }, 'No past paper MCQs are linked to this chapter yet.')),
        h('section', { class: 'card' }, h('h2', 'Your attempts'),
          best ? h('div', { class: 'best-box' }, progressRing(Math.round((best.score / best.total) * 100), 90),
            h('div', h('div', { class: 'muted small' }, 'Best'), h('strong', { class: 'best-score' }, `${best.score}/${best.total}`), h('div', { class: 'points-pill' }, `⭐ ${best.points} points`))) : null,
          past.length ? h('ul', { class: 'attempt-list' }, past.map((x) => h('li', h('span', fmtDate(x.submitted_at)), h('strong', `${x.score}/${x.total}`), h('span', { class: 'muted' }, `${x.points} pts`))))
            : h('p', { class: 'muted' }, 'No attempts yet. Good luck!'))));
  }

  // ---------- Taking ----------
  async function start() {
    const data = await rpc('start_topic_quiz', { p_chapter: ch.id, p_size: 20 });
    const qs = data.questions || [];
    const key = `topic-quiz-${data.quiz_id}`;
    let answers = { ...(data.answers || {}) };
    try { answers = { ...answers, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { /* ignore */ }
    let cur = 0; let sending = false;
    const nav = h('div', { class: 'q-nav' });
    const stage = h('div');
    const count = h('span', { class: 'muted small' });
    const drawNav = () => {
      nav.replaceChildren(...qs.map((x, k) => h('button', { class: `q-dot ${answers[x.id] ? 'done' : ''} ${k === cur ? 'current' : ''}`, onclick: () => { cur = k; draw(); } }, String(k + 1))));
      count.textContent = `${Object.keys(answers).filter((k) => qs.some((x) => x.id === k)).length} of ${qs.length} answered`;
    };
    const draw = () => {
      const x = qs[cur];
      clear(stage).append(
        h('div', { class: 'q-meta muted small' }, x.paper ? `📄 ${x.paper}${x.question_number ? ` Q${x.question_number}` : ''}` : ''),
        renderQuestion(x, { number: cur + 1, answer: answers[x.id] || '', seed: data.quiz_id,
          flag: flagButton(x, { place: 'quiz', label: `${ch.title} quiz · Q${cur + 1}` }), onPick: (label) => {
          answers[x.id] = label; localStorage.setItem(key, JSON.stringify(answers));
          if (cur < qs.length - 1) { setTimeout(() => { cur++; draw(); }, 250); } else draw();
          drawNav();
        } }),
        h('div', { class: 'actions split' },
          h('button', { class: 'btn ghost', disabled: cur === 0 || null, onclick: () => { cur--; draw(); } }, '‹ Previous'),
          cur < qs.length - 1 ? h('button', { class: 'btn', onclick: () => { cur++; draw(); } }, 'Next ›')
            : h('button', { class: 'btn', onclick: submit }, 'Finish & see my score')));
      drawNav();
    };
    async function submit() {
      if (sending) return;
      const blank = qs.filter((x) => !answers[x.id]).length;
      if (!(await confirmBox(blank ? `${blank} question(s) unanswered. Submit anyway?` : 'Submit the quiz?', { okText: 'Submit' }))) return;
      sending = true;
      try {
        const res = await rpc('submit_topic_quiz', { p_quiz: data.quiz_id, p_answers: answers });
        localStorage.removeItem(key);
        result(res, data.quiz_id);
      } catch (e) { sending = false; errorToast(e); }
    }
    clear(root).append(back, h('div', { class: 'quiz-bar' }, h('strong', `🏆 ${ch.title}`), count, h('button', { class: 'btn small', onclick: submit }, 'Submit')), nav, stage);
    draw();
  }

  // ---------- Result ----------
  function result(res, seed) {
    const pct = res.total ? Math.round((res.score / res.total) * 100) : 0;
    const msg = pct === 100 ? 'Perfect score! 🤩' : pct >= 80 ? 'Excellent work! 🚀' : pct >= 60 ? 'Good job! Keep going 💪' : pct >= 40 ? 'Getting there. Review the ones you missed 🔍' : 'Practise the PYQs and try again 📚';
    clear(root).append(back, hero('🏆 Quiz result', msg),
      h('section', { class: 'card result-card' }, progressRing(pct, 120),
        h('div', h('div', { class: 'best-score' }, `${res.score} / ${res.total}`), h('div', { class: 'points-pill big' }, `⭐ +${res.points} points`),
          h('div', { class: 'actions', style: { marginTop: '.8rem' } },
            h('button', { class: 'btn', onclick: () => start().catch(errorToast) }, 'Try a new quiz'),
            h('a', { class: 'btn ghost', href: P.practice(ch.id) }, '📝 Practise PYQs'),
            h('a', { class: 'btn ghost', href: P.course(ch.course_id) }, 'Back to course')))),
      h('h2', 'Review'),
      h('div', { class: 'stack' }, (res.results || []).map((x, k) => renderQuestion(x, { number: k + 1, answer: x.choice || '', showKey: true, disabled: true, seed,
        flag: flagButton(x, { place: 'quiz', label: `${ch.title} quiz · Q${k + 1}` }),
        awarded: x.choice && x.choice === x.answer ? 1 : 0 }))));
    if (pct >= 60) { confetti(innerWidth / 2, 220); setTimeout(() => confetti(innerWidth / 3, 260), 250); setTimeout(() => confetti((innerWidth * 2) / 3, 260), 500); }
    window.scrollTo(0, 0);
  }

  await intro();
}
