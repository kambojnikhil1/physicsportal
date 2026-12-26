// Practice: past paper questions for every learner. Needs SQL 0018.
//
//   MCQs     : by topic, year/paper, level, difficulty. One at a time, instant feedback.
//   Written  : type & draw, photos of paper, or "did it on paper"; then the mark
//              scheme opens and the student marks themselves.
// Practice scores live in practice_* tables only. They never count in tests,
// results, reports, the gradebook or course points.
import { rpc } from '../supa.js';
import { h, add, clear, errorToast, toast, select, fmtNum } from '../ui.js';
import { LEVELS } from '../config.js';
import { renderQuestion, renderRich, shownLabel, inlineHtml } from '../render.js';
import { flagButton } from '../flags.js';
import { answerEditor, photoPanel } from '../course/written.js';

const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const KEY = (uid) => `pp-practice:${uid}`;
const NOT_READY = /practice_|schema cache|does not exist|Could not find the function/i;

const DEFAULTS = { kind: 'mcq', levels: null, by: 'topic', chapters: [], years: [], papers: [], diff: '', filter: 'all', order: 'random', count: 20 };

function loadPrefs(uid) {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY(uid)) || '{}') }; } catch (_) { return { ...DEFAULTS }; }
}
const savePrefs = (uid, s) => { try { localStorage.setItem(KEY(uid), JSON.stringify(s)); } catch (_) { /* full */ } };

const pctText = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
// What a report about this question says it is: "0625/21/M/J/22 Q13".
const pxLabel = (qq, i) => `${qq.paper ? `${qq.paper}${qq.question_number ? ` Q${qq.question_number}` : ''}` : `Q${i + 1}`}`;
const blockName = (b) => String(b || 'Other').replace(/^Block \d+:\s*/, '');

function notReady(root, e) {
  clear(root).append(h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🛠️'),
    h('h2', 'Practice is almost ready'),
    h('p', { class: 'muted' }, NOT_READY.test(e.message) ? 'Your teacher needs to run SQL 0018 in Supabase to switch it on.' : e.message)));
}

export default async function practice(root, { session, query }) {
  const uid = session.user.id;
  const staff = session.profile.role !== 'student';
  const st = loadPrefs(uid);
  let cat;
  try { cat = await rpc('practice_catalog', { p_levels: st.levels }); } catch (e) { notReady(root, e); return; }
  if (st.levels === null) {
    st.levels = staff ? [] : cat.my_levels || [];
    if (st.levels.length) cat = await rpc('practice_catalog', { p_levels: st.levels });
  }

  // Mistakes from graded tests + weak topics (SQL 0021). Optional: Practice works without it.
  let review = null;
  const loadReview = () => rpc('practice_test_review').then((r) => { review = r; }).catch(() => { review = null; });
  if (!staff) await loadReview();

  const ui = h('div', { class: 'practice-app' });
  add(root, ui);

  // ---------- Setup screen ----------
  function setup() {
    if (st.filter === 'test_wrong' && !review?.tested) st.filter = 'all';
    savePrefs(uid, st);
    const s = cat.stats || {};
    const chapters = cat.chapters || [];
    const papers = cat.papers || [];
    const hasKind = (x) => (st.kind === 'mcq' ? x.mcq : x.written) > 0;

    const hero = h('section', { class: 'px-hero' },
      h('div', { class: 'px-hero-main' },
        h('div', { class: 'px-kicker' }, '🎯 Practice zone'),
        h('h1', 'Practise past paper questions'),
        h('p', 'By topic, by year and paper, at your own pace. Your answer is checked straight away.'),
        h('div', { class: 'px-private' }, '🔒 Just for you: practice scores stay here and never count in tests, results or points.')),
      h('div', { class: 'px-stats' },
        pxStat('🔥', s.streak || 0, s.streak === 1 ? 'day streak' : 'days streak'),
        pxStat('✅', s.answered || 0, 'MCQs answered'),
        pxStat('🎯', pctText(s.correct || 0, s.answered || 0), 'right now'),
        pxStat('✍️', s.written_done || 0, 'written done')));

    const quick = h('div', { class: 'px-quick' },
      quickBtn('⚡', 'Quick 10', 'Ten random MCQs from your level', () => run({ ...st, kind: 'mcq', chapters: [], years: [], papers: [], diff: '', filter: 'all', order: 'random', count: 10 }, 'Quick 10')),
      quickBtn('🔁', 'Fix my mistakes', s.to_redo ? `${s.to_redo} to try again` : 'Nothing to fix yet', () => run({ ...st, kind: 'mcq', chapters: [], years: [], papers: [], diff: '', filter: 'wrong', order: 'random', count: 500 }, 'Fix my mistakes'), !s.to_redo),
      quickBtn('🆕', 'Something new', 'Questions you have not tried', () => run({ ...st, kind: 'mcq', chapters: [], years: [], papers: [], diff: '', filter: 'new', order: 'random', count: 20 }, 'Something new')),
      quickBtn('✍️', 'Written question', 'Exam-style, with mark scheme', () => run({ ...st, kind: 'written', chapters: [], years: [], papers: [], diff: '', filter: 'new', order: 'random', count: 10 }, 'Written practice')));

    const fromTests = testsSection();

    // Builder
    const kindTabs = h('div', { class: 'px-seg', role: 'tablist' },
      [['mcq', '🔘 Multiple choice'], ['written', '✍️ Written (exam-style)']].map(([k, label]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.kind === k), class: st.kind === k ? 'on' : '', onclick: () => { st.kind = k; setup(); } }, label)));

    const levelChips = h('div', { class: 'px-chips' },
      chipBtn('All levels', !st.levels.length, () => setLevels([])),
      LEVELS.map((l) => chipBtn(l.label + (cat.my_levels?.includes(l.value) ? ' · my class' : ''), st.levels.includes(l.value), () => {
        const set = new Set(st.levels); set.has(l.value) ? set.delete(l.value) : set.add(l.value); setLevels([...set]);
      })));

    const byTabs = h('div', { class: 'px-seg small', role: 'tablist' },
      [['topic', '📚 By topic'], ['paper', '📅 By year & paper']].map(([k, label]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.by === k), class: st.by === k ? 'on' : '', onclick: () => { st.by = k; setup(); } }, label)));

    let picker;
    if (st.by === 'topic') {
      const groups = new Map();
      chapters.filter(hasKind).forEach((c) => { const b = c.course === 'IGCSE' ? blockName(c.block) : (c.block || c.course); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(c); });
      const sel = new Set(st.chapters);
      picker = h('div', { class: 'px-topics' },
        h('div', { class: 'px-pick-head' },
          h('span', { class: 'muted small' }, sel.size ? `${sel.size} topic${sel.size === 1 ? '' : 's'} picked` : 'No topic picked = all topics'),
          sel.size ? h('button', { type: 'button', class: 'linkish', onclick: () => { st.chapters = []; setup(); } }, 'Clear') : null),
        groups.size ? [...groups].map(([b, list]) => h('div', { class: 'px-block' },
          h('div', { class: 'px-block-name' }, b),
          h('div', { class: 'px-topic-grid' }, list.map((c) => {
            const total = st.kind === 'mcq' ? c.mcq : c.written;
            const doneN = st.kind === 'mcq' ? c.tried : c.done;
            const on = sel.has(c.code);
            return h('button', { type: 'button', class: `px-topic ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { on ? sel.delete(c.code) : sel.add(c.code); st.chapters = [...sel]; setup(); } },
              h('span', { class: 'px-topic-code' }, c.code),
              h('span', { class: 'px-topic-name' }, c.name),
              h('span', { class: 'px-topic-meta' }, `${total} question${total === 1 ? '' : 's'}`,
                st.kind === 'mcq' && c.tried ? ` · ${pctText(c.correct, c.tried)} right` : ''),
              h('span', { class: 'px-bar' }, h('span', { style: { width: `${Math.min(100, Math.round((doneN / Math.max(1, total)) * 100))}%` } })));
          })))) : h('p', { class: 'muted' }, 'No questions for this level yet.'));
    } else {
      const yearsAll = [...new Set(papers.filter(hasKind).map((p) => p.year).filter(Boolean))].sort((a, b) => b - a);
      const ys = new Set(st.years); const ps = new Set(st.papers);
      const shown = papers.filter(hasKind).filter((p) => !ys.size || ys.has(p.year));
      picker = h('div', { class: 'px-papers' },
        h('div', { class: 'px-pick-head' }, h('strong', 'Year'),
          h('span', { class: 'muted small' }, ys.size ? '' : 'none picked = every year'),
          ys.size || ps.size ? h('button', { type: 'button', class: 'linkish', onclick: () => { st.years = []; st.papers = []; setup(); } }, 'Clear') : null),
        h('div', { class: 'px-chips' }, yearsAll.map((y) => chipBtn(String(y), ys.has(y), () => { ys.has(y) ? ys.delete(y) : ys.add(y); st.years = [...ys]; st.papers = st.papers.filter((c) => papers.find((p) => p.code === c && (!ys.size || ys.has(p.year)))); setup(); }))),
        h('div', { class: 'px-pick-head' }, h('strong', 'Paper'), h('span', { class: 'muted small' }, ps.size ? `${ps.size} picked` : 'none picked = all papers above')),
        h('div', { class: 'px-paper-grid' }, shown.map((p) => {
          const on = ps.has(p.code); const n = st.kind === 'mcq' ? p.mcq : p.written;
          return h('button', { type: 'button', class: `px-paper ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { on ? ps.delete(p.code) : ps.add(p.code); st.papers = [...ps]; setup(); } },
            h('strong', `${p.session || ''} ${p.year || ''}`.trim() || p.code),
            h('span', `Paper ${p.paper_number || '?'}${p.variant ? ` · variant ${p.variant}` : ''}`),
            h('small', { class: 'muted' }, `${n} question${n === 1 ? '' : 's'}${st.kind === 'mcq' && p.tried ? ` · ${p.tried} tried` : ''}`));
        })));
    }

    const opts = h('div', { class: 'px-options' },
      labeled('Difficulty', select([{ value: '', label: 'Any' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], st.diff, { onchange: (e) => { st.diff = e.target.value; } })),
      labeled('Show', select([
        ...(st.kind === 'mcq'
          ? [{ value: 'all', label: 'All questions' }, { value: 'new', label: 'Not tried yet' }, { value: 'wrong', label: 'Got wrong last time' }, { value: 'right', label: 'Got right before' }]
          : [{ value: 'all', label: 'All questions' }, { value: 'new', label: 'Not done yet' }, { value: 'wrong', label: 'Lost marks last time' }]),
        ...(review?.tested ? [{ value: 'test_wrong', label: 'Lost marks in my tests' }] : []),
      ], st.filter, { onchange: (e) => { st.filter = e.target.value; } })),
      labeled('Order', select([{ value: 'random', label: 'Shuffled' }, { value: 'paper', label: 'Paper order' }], st.order, { onchange: (e) => { st.order = e.target.value; } })),
      labeled('How many', select([{ value: 10, label: '10' }, { value: 20, label: '20' }, { value: 40, label: '40' }, { value: 500, label: 'All' }], st.count, { onchange: (e) => { st.count = Number(e.target.value); } })));

    const startBtn = h('button', { type: 'button', class: 'btn px-start', onclick: () => run({ ...st }) }, '▶ Start practice');

    clear(ui).append(hero, quick, fromTests,
      h('section', { class: 'card px-builder' },
        h('div', { class: 'px-builder-head' }, h('h2', { class: 'card-title' }, '🧭 Build your own practice'), kindTabs),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Level'), levelChips),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Choose'), h('div', { class: 'px-grow' }, byTabs, picker)),
        opts,
        h('div', { class: 'px-start-row' },
          h('span', { class: 'muted small' }, 'Questions that are in a test you are taking stay hidden until the test is over.'), startBtn)),
      staff ? h('p', { class: 'muted small' }, '👩‍🏫 Teacher view: this is what students see. Your own answers here are saved like a student’s, only for you.') : null);
  }

  // "From your tests": questions lost in graded tests (once results are out)
  // and the weakest topics across tests and practice.
  function testsSection() {
    if (!review || !review.tested) return null;
    const mcqN = review.mcq || 0; const wN = review.written || 0;
    const weak = review.weak_topics || [];
    const runTests = (kind) => run({ ...st, kind, levels: [], chapters: [], years: [], papers: [], diff: '', filter: 'test_wrong', order: 'paper', count: 500 },
      kind === 'mcq' ? 'Mistakes from my tests' : 'Written mistakes from my tests');
    return h('section', { class: 'card px-tests' },
      h('div', { class: 'px-builder-head' }, h('h2', { class: 'card-title' }, '📝 From your tests'),
        h('span', { class: 'muted small' }, 'Questions you lost marks on in marked tests. Get one right here and it comes off the list.')),
      h('div', { class: 'px-tests-grid' },
        h('div', { class: 'px-tests-fix' },
          mcqN + wN ? [
            h('div', { class: 'px-tests-count' }, h('strong', String(mcqN + wN)), h('span', `to fix from ${review.tested} test question${review.tested === 1 ? '' : 's'}`)),
            h('div', { class: 'actions' },
              h('button', { type: 'button', class: 'btn', disabled: !mcqN || null, onclick: () => runTests('mcq') }, `🔘 ${mcqN} MCQ${mcqN === 1 ? '' : 's'}`),
              h('button', { type: 'button', class: wN ? 'btn ghost' : 'btn ghost dim', disabled: !wN || null, onclick: () => runTests('written') }, `✍️ ${wN} written`)),
          ] : h('div', { class: 'px-tests-count' }, h('strong', '🎉'), h('span', 'Nothing left to fix from your tests.'))),
        weak.length ? h('div', { class: 'px-weak' },
          h('div', { class: 'px-label' }, 'Topics to work on'),
          weak.slice(0, 5).map((t) => h('div', { class: 'px-weak-row' },
            h('div', { class: 'px-weak-name' }, h('span', { class: 'px-topic-code' }, t.code), ' ', t.name,
              h('div', { class: 'muted small' }, [
                t.n_test ? `tests ${Math.round(t.test_score * 100)}% (${t.n_test} Q)` : null,
                t.n_practice ? `practice ${Math.round(t.practice_score * 100)}% (${t.n_practice} Q)` : null,
              ].filter(Boolean).join(' · '))),
            h('span', { class: 'px-bar wide' }, h('span', { style: { width: `${Math.round(t.score * 100)}%` } })),
            h('button', { type: 'button', class: 'btn small', onclick: () => run({ ...st, kind: 'mcq', levels: [], by: 'topic', chapters: [t.code], years: [], papers: [], diff: '', filter: 'all', order: 'random', count: 20 }, `Weak topic · ${t.name}`) }, 'Practise')))) : null));
  }

  async function setLevels(levels) {
    st.levels = levels;
    try { cat = await rpc('practice_catalog', { p_levels: levels }); } catch (e) { errorToast(e); }
    setup();
  }

  // ---------- Running a set ----------
  async function run(opts, title) {
    clear(ui).append(h('div', { class: 'loading' }, 'Finding questions…'));
    let list;
    try {
      list = await rpc('practice_questions', {
        p_kind: opts.kind, p_levels: opts.levels, p_chapters: opts.by === 'topic' || title ? opts.chapters : [],
        p_papers: opts.by === 'paper' || title ? opts.papers : [], p_years: opts.by === 'paper' || title ? opts.years : [],
        p_difficulty: opts.diff ? Number(opts.diff) : null, p_filter: opts.filter, p_order: opts.order,
        p_seed: `${uid}:${Date.now()}`, p_limit: opts.count,
      });
    } catch (e) { errorToast(e); setup(); return; }
    const name = title || describe(opts);
    if (opts.kind === 'mcq') mcqRunner(list, name, opts); else writtenRunner(list, name, opts);
  }

  function describe(o) {
    const parts = [];
    if (o.by === 'topic' && o.chapters.length) {
      const names = o.chapters.map((c) => cat.chapters.find((x) => x.code === c)?.name || c);
      parts.push(names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', '));
    }
    if (o.by === 'paper' && o.years.length) parts.push(o.years.slice().sort().join(', '));
    if (o.by === 'paper' && o.papers.length) parts.push(`${o.papers.length} paper${o.papers.length === 1 ? '' : 's'}`);
    if (o.diff) parts.push(DIFF[o.diff]);
    return parts.join(' · ') || (o.kind === 'mcq' ? 'Mixed MCQs' : 'Written practice');
  }

  function empty(title, filter) {
    clear(ui).append(backBar(title),
      h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, filter === 'wrong' || filter === 'test_wrong' ? '🎉' : '🔭'),
        h('p', { class: 'muted' }, filter === 'wrong' ? 'Nothing to fix here. Nice work!' : filter === 'test_wrong' ? 'No test mistakes left to fix for these choices. Nice work!' : filter === 'new' ? 'You have tried every question that matches. Pick “All questions” to go again.' : 'No questions match these choices. Try fewer filters.'),
        h('button', { type: 'button', class: 'btn', onclick: setup }, 'Change my choices')));
  }

  function backBar(title, extra) {
    return h('div', { class: 'px-runbar' },
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => refreshAndSetup() }, '← Practice'),
      h('div', { class: 'px-run-title' }, title), extra || null);
  }

  async function refreshAndSetup() {
    try { cat = await rpc('practice_catalog', { p_levels: st.levels }); } catch (_) { /* keep old */ }
    if (!staff) await loadReview();
    setup();
    window.scrollTo(0, 0);
  }

  // ----- MCQ -----
  function mcqRunner(list, title, opts) {
    if (!list.length) { empty(title, opts.filter); return; }
    let i = 0; let finished = false;
    const results = new Map();
    const score = h('div', { class: 'px-score' });
    const dots = h('div', { class: 'q-nav practice-dots' });
    const stage = h('div', { class: 'practice-stage' });
    clear(ui).append(backBar(title, score), dots, stage);

    function drawTop() {
      const right = [...results.values()].filter((r) => r.correct).length;
      score.replaceChildren(h('span', { class: 'px-score-pill' }, `✅ ${right}`), h('span', { class: 'px-score-pill bad' }, `✗ ${results.size - right}`), h('span', { class: 'muted small' }, `${results.size}/${list.length}`));
      dots.replaceChildren(...list.map((x, k) => {
        const r = results.get(x.id);
        const cls = r ? (r.correct ? 'right' : 'wrong') : x.mine ? (x.mine.correct ? 'right-old' : 'wrong-old') : '';
        return h('button', { type: 'button', class: `q-dot ${cls} ${k === i && !finished ? 'current' : ''}`, onclick: () => { finished = false; i = k; draw(); }, 'aria-label': `Question ${k + 1}` }, String(k + 1));
      }));
    }
    function draw() {
      drawTop();
      if (finished) { summary(); return; }
      const qq = list[i]; const r = results.get(qq.id);
      const meta = h('div', { class: 'px-meta' },
        qq.paper ? h('span', `📄 ${qq.paper}${qq.question_number ? ` · Q${qq.question_number}` : ''}`) : null,
        qq.chapter_name ? h('span', `📚 ${qq.chapter_name}`) : null,
        qq.difficulty ? h('span', { class: `px-diff d${qq.difficulty}` }, DIFF[qq.difficulty]) : null,
        qq.mine && !r ? h('span', { class: 'muted' }, `last time ${qq.mine.correct ? '✓ right' : '✗ wrong'}`) : null,
        fromTestChip(qq));
      const node = renderQuestion({ ...qq, answer: r?.answer }, {
        number: i + 1, answer: r?.choice || '', showKey: !!r, disabled: !!r, seed: uid,
        flag: flagButton(qq, { place: 'practice', label: pxLabel(qq, i) }),
        onPick: r ? null : async (label) => {
          try {
            const res = await rpc('practice_check', { p_question: qq.id, p_choice: label });
            results.set(qq.id, { ...res, choice: label });
            if (res.correct) cheer(stage);
            draw();
          } catch (e) { errorToast(e); }
        },
      });
      const last = i === list.length - 1;
      clear(stage).append(meta, node,
        r ? h('div', { class: `feedback ${r.correct ? 'good' : 'bad'}` },
          r.correct ? '✓ Correct!' : `✗ Not quite. The answer is ${shownLabel(qq, r.answer, uid)}.`,
          r.explanation ? h('div', { class: 'small', style: { marginTop: '.3rem' } }, renderRich(r.explanation, qq.images)) : null) : null,
        h('div', { class: 'actions split' },
          h('button', { type: 'button', class: 'btn ghost', disabled: i === 0 || null, onclick: () => { i--; draw(); } }, '‹ Previous'),
          last ? h('button', { type: 'button', class: 'btn', onclick: () => { finished = true; draw(); } }, 'Finish ✓')
            : h('button', { type: 'button', class: 'btn', onclick: () => { i++; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, r ? 'Next question ›' : 'Skip ›')));
    }
    function summary() {
      const right = list.filter((x) => results.get(x.id)?.correct);
      const wrong = list.filter((x) => results.has(x.id) && !results.get(x.id).correct);
      const p = results.size ? Math.round((right.length / results.size) * 100) : 0;
      const msg = !results.size ? 'You skipped them all. Have a go!' : p >= 85 ? '🌟 Outstanding!' : p >= 70 ? '🚀 Great work!' : p >= 50 ? '👍 Good effort, keep going' : '💪 Keep practising, you will get there';
      clear(stage).append(h('div', { class: 'card px-summary' },
        ring(p, results.size ? `${p}%` : '—'),
        h('div', h('h2', msg),
          h('p', `${right.length} right out of ${results.size} answered${list.length > results.size ? ` (${list.length - results.size} skipped)` : ''}.`),
          h('p', { class: 'muted small' }, '🔒 This score is only for your practice. It does not count anywhere else.'),
          h('div', { class: 'actions' },
            wrong.length ? h('button', { type: 'button', class: 'btn', onclick: () => mcqRunner(wrong.map((x) => ({ ...x, mine: { correct: false } })), `${title} · try again`, opts) }, `🔁 Try the ${wrong.length} wrong again`) : null,
            h('button', { type: 'button', class: wrong.length ? 'btn ghost' : 'btn', onclick: () => run(opts, title) }, '⚡ New set'),
            h('button', { type: 'button', class: 'btn ghost', onclick: refreshAndSetup }, 'Change topics')))));
      if (p >= 70) cheer(stage);
    }
    draw();
  }

  // ----- Written -----
  function writtenRunner(list, title, opts) {
    if (!list.length) { empty(title, opts.filter); return; }
    let i = 0;
    const dots = h('div', { class: 'q-nav practice-dots' });
    const stage = h('div', { class: 'practice-stage' });
    clear(ui).append(backBar(title, h('span', { class: 'muted small' }, `${list.length} question${list.length === 1 ? '' : 's'}`)), dots, stage);

    function drawDots() {
      dots.replaceChildren(...list.map((x, k) => h('button', { type: 'button', class: `q-dot ${x.mine?.done ? 'right-old' : ''} ${k === i ? 'current' : ''}`, onclick: () => go(k), 'aria-label': `Question ${k + 1}` }, String(k + 1))));
    }
    let leave = null;
    async function go(k) { if (leave) await leave(); i = k; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

    async function draw() {
      drawDots();
      const qq = list[i];
      clear(stage).append(h('div', { class: 'loading' }, 'Loading…'));
      let mine = null;
      try { mine = await rpc('practice_my_written', { p_question: qq.id }); } catch (e) { errorToast(e); }
      if (list[i] !== qq) return;
      const meta = h('div', { class: 'px-meta' },
        qq.paper ? h('span', `📄 ${qq.paper}${qq.question_number ? ` · Q${qq.question_number}` : ''}`) : null,
        qq.chapter_name ? h('span', `📚 ${qq.chapter_name}`) : null,
        qq.difficulty ? h('span', { class: `px-diff d${qq.difficulty}` }, DIFF[qq.difficulty]) : null,
        fromTestChip(qq));
      const qnode = renderQuestion(qq, { number: i + 1, flag: flagButton(qq, { place: 'practice', label: pxLabel(qq, i) }) });
      const box = h('section', { class: 'wt px-written' });
      clear(stage).append(meta, qnode, box);
      writtenBox(box, qq, mine, (row) => { qq.mine = { done: row.done, self_score: row.self_score, total: row.total }; drawDots(); }, (fn) => { leave = fn; });
      stage.append(h('div', { class: 'actions split' },
        h('button', { type: 'button', class: 'btn ghost', disabled: i === 0 || null, onclick: () => go(i - 1) }, '‹ Previous'),
        i < list.length - 1 ? h('button', { type: 'button', class: 'btn ghost', onclick: () => go(i + 1) }, 'Next question ›')
          : h('button', { type: 'button', class: 'btn ghost', onclick: async () => { if (leave) await leave(); refreshAndSetup(); } }, 'Back to Practice')));
    }
    draw();
  }

  // Answer box for one written question: reuses the written-task editor and photo uploader.
  function writtenBox(box, qq, mine, onSaved, setLeave) {
    const folder = `practice/${qq.id}`;
    let row = mine; let mode = row?.mode || 'typed'; let dirty = false; let editor = null; let photos = null;
    const savedNote = h('span', { class: 'muted small wt-saved' });

    async function send(action) {
      const files = photos ? photos.files() : row?.files || [];
      const answer = editor ? editor.getHtml() : row?.answer_html || '';
      savedNote.textContent = 'Saving…';
      try {
        row = await rpc('practice_save_written', { p_question: qq.id, p_mode: mode, p_answer: answer, p_files: files, p_action: action });
        dirty = false; savedNote.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        onSaved(row);
        return row;
      } catch (e) { savedNote.textContent = 'Not saved'; throw e; }
    }
    setLeave(async () => { if (dirty && !row?.done) await send('save').catch(() => {}); });
    const changed = () => { dirty = true; savedNote.textContent = 'Not saved yet'; };

    async function draw() {
      editor = null; photos = null;
      const head = h('div', { class: 'wt-head' }, h('span', { class: 'wt-icon' }, '✍️'),
        h('div', { class: 'wt-title' }, h('h3', 'Your answer'), h('div', { class: 'muted small' }, `${fmtNum(qq.marks)} marks · only you see this`)));
      if (row?.done) {
        let scheme = row.scheme;
        if (!scheme) { try { scheme = await rpc('practice_scheme', { p_question: qq.id }); } catch (e) { errorToast(e); } }
        box.replaceChildren(head, schemeView(scheme, qq),
          selfMark(),
          h('details', { class: 'wt-mine' }, h('summary', 'See my answer'), mineView()),
          h('div', { class: 'wt-foot' }, h('span', { class: 'tb-grow' }),
            h('button', { type: 'button', class: 'btn ghost', onclick: async () => { try { await send('reopen'); draw(); } catch (e) { errorToast(e); } } }, '✏️ Try it again')));
        return;
      }
      const tabs = h('div', { class: 'wt-modes', role: 'tablist' }, Object.entries({
        typed: ['⌨️', 'Type & draw', 'Keyboard, drawing pad, symbols'],
        photo: ['📷', 'Photo of my paper', 'Write on paper, snap each page'],
        offline: ['📄', 'Done on paper', 'I wrote it in my notebook'],
      }).map(([k, [ic, lb, ds]]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: `wt-mode ${mode === k ? 'on' : ''}`, onclick: () => { if (mode !== k) { mode = k; changed(); draw(); } } },
        h('span', { class: 'wt-mode-icon' }, ic), h('strong', lb), h('small', ds))));
      const panel = h('div', { class: 'wt-panel' });
      if (mode === 'typed') { editor = answerEditor({ html: row?.answer_html || '', pageId: folder, demo: false, onChange: changed }); panel.append(editor.el); }
      if (mode === 'photo') { photos = photoPanel({ files: row?.files || [], pageId: folder, demo: false, onChange: changed }); panel.append(photos.el); }
      if (mode === 'offline') panel.append(h('div', { class: 'wt-offline' }, h('div', { class: 'big' }, '📄'), h('p', 'Answer it in your notebook, then press the button to open the mark scheme and check your work.')));
      const doneBtn = h('button', { type: 'button', class: 'btn wt-submit', onclick: async (e) => {
        if (mode === 'typed' && editor && !editor.hasContent()) { toast('Write your answer first, or pick “Done on paper”.', 'err'); return; }
        if (mode === 'photo' && photos && !photos.count()) { toast('Add a photo of your work first.', 'err'); return; }
        doneBtn.disabled = true;
        try { await send('done'); cheer(null, e); draw(); } catch (err) { errorToast(err); } finally { doneBtn.disabled = false; }
      } }, '✅ Done, show the mark scheme');
      box.replaceChildren(head, tabs, panel,
        h('div', { class: 'wt-foot' }, savedNote, h('span', { class: 'tb-grow' }),
          mode === 'offline' ? null : h('button', { type: 'button', class: 'btn ghost', onclick: () => send('save').then(() => toast('Saved. Come back to it any time.')).catch(errorToast) }, '💾 Save for later'),
          doneBtn));
    }

    function mineView() {
      const v = h('div', { class: 'wt-answer-view' });
      import('../course/written.js').then((m) => v.replaceWith(m.answerView(row, { empty: row?.mode === 'offline' ? '📄 Done on paper.' : 'No answer saved.' })));
      return v;
    }

    function selfMark() {
      const total = Number(row.total ?? qq.marks ?? 0);
      const inp = h('input', { type: 'number', min: 0, max: total || null, step: 0.5, value: row.self_score ?? '', class: 'px-self-input', 'aria-label': 'Marks I got' });
      const res = h('span', { class: 'muted small' }, row.self_score !== null && row.self_score !== undefined ? `Saved: ${fmtNum(row.self_score)} / ${fmtNum(total)}` : '');
      return h('div', { class: 'px-self' },
        h('strong', '🧮 Mark yourself'),
        h('span', 'Compare with the mark scheme. I got'), inp, h('span', `/ ${fmtNum(total)}`),
        h('button', { type: 'button', class: 'btn small', onclick: async () => {
          const v = inp.value === '' ? null : Number(inp.value);
          try { row = { ...row, ...(await rpc('practice_self_mark', { p_question: qq.id, p_score: v })) }; onSaved(row); inp.value = row.self_score ?? ''; res.textContent = `Saved: ${fmtNum(row.self_score)} / ${fmtNum(total)}`; if (v !== null && v >= total) cheer(box); } catch (e) { errorToast(e); }
        } }, 'Save'), res);
    }
    draw();
  }

  // ---------- small pieces ----------
  function pxStat(icon, value, label) { return h('div', { class: 'px-stat' }, h('span', { class: 'px-stat-icon' }, icon), h('strong', String(value)), h('small', label)); }
  function quickBtn(icon, title, sub, fn, dim) {
    return h('button', { type: 'button', class: `px-quick-btn ${dim ? 'dim' : ''}`, onclick: fn }, h('span', { class: 'px-quick-icon' }, icon), h('strong', title), h('small', sub));
  }
  function chipBtn(label, on, fn) { return h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: fn }, label); }
  function labeled(label, el) { return h('label', { class: 'px-opt' }, h('span', label), el); }

  // Start straight away from a link, e.g. #/me/practice?go=quick or ?chapter=P3
  const goQ = query?.get('go'); const chQ = query?.get('chapter');
  const paperQ = query?.get('paper');   // links from the past paper pages
  if (paperQ) {
    if (st.levels.length) { st.levels = []; cat = await rpc('practice_catalog', { p_levels: [] }).catch(() => cat); }
    const p = (cat.papers || []).find((x) => x.code === paperQ);
    Object.assign(st, { by: 'paper', papers: [paperQ], years: [], diff: '', filter: 'all', kind: p && !p.mcq ? 'written' : 'mcq', order: 'paper', count: 40 });
  }
  if (chQ) { st.by = 'topic'; st.chapters = chQ.split(','); st.kind = 'mcq'; }
  setup();
  if (goQ === 'quick') ui.querySelector('.px-quick-btn')?.click();
  else if (goQ === 'mistakes') ui.querySelectorAll('.px-quick-btn')[1]?.click();
  else if (goQ === 'new') ui.querySelectorAll('.px-quick-btn')[2]?.click();
  else if (goQ === 'written') ui.querySelectorAll('.px-quick-btn')[3]?.click();
  else if (goQ === 'tests') ui.querySelector('.px-tests .btn:not([disabled])')?.click();
  else if (chQ || paperQ) run({ ...st });
}

// "In Unit test 3: 0/1" on questions that came from a graded test.
function fromTestChip(qq) {
  const t = qq.from_test;
  if (!t) return null;
  return h('span', { class: 'px-from-test', title: 'Your mark on this question in that test' }, `📝 ${t.test || 'Test'}: ${fmtNum(t.got)}/${fmtNum(t.out_of)}`);
}

export function schemeView(scheme, qq) {
  const wrap = h('div', { class: 'px-scheme' }, h('div', { class: 'px-scheme-head' }, '📋 Mark scheme'));
  const rows = Array.isArray(scheme?.mark_scheme) ? scheme.mark_scheme : [];
  if (rows.length) {
    wrap.append(h('table', { class: 'q-table' }, h('tr', h('th', 'Part'), h('th', 'Answer'), h('th', 'Marks')),
      rows.map((r) => h('tr', h('td', r.part || ''), h('td', { html: inlineHtml(r.answer || '') }), h('td', r.marks || '')))));
  } else wrap.append(h('p', { class: 'muted' }, 'No mark scheme is stored for this question yet. Ask your teacher to check it.'));
  if (scheme?.explanation) wrap.append(h('div', { class: 'px-expl' }, h('strong', 'Explanation'), renderRich(scheme.explanation, qq.images)));
  return wrap;
}

export function ring(p, label) {
  const r = 34; const c = 2 * Math.PI * r;
  const el = h('div', { class: 'wt-ring', html: `<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="${r}" class="trk"/><circle cx="40" cy="40" r="${r}" class="fil" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg><span>${label}</span>` });
  requestAnimationFrame(() => setTimeout(() => { const f = el.querySelector('.fil'); if (f) f.style.strokeDashoffset = String(c * (1 - p / 100)); }, 60));
  return el;
}

export function cheer(el, e) {
  import('../course/widgets.js').then((m) => {
    if (e?.clientX) { m.confetti(e.clientX, e.clientY); return; }
    const rc = (el || document.body).getBoundingClientRect();
    m.confetti(rc.left + Math.min(160, rc.width / 2), rc.top + 40);
  }).catch(() => {});
}

