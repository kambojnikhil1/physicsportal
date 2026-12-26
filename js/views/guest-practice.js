// Practice for visitors without an account (#/practice). Nothing is saved on
// the server: the score for this visit lives in sessionStorage and is gone when
// the tab closes. Uses the guest_* functions from SQL 0019, which hand out a
// few questions at a time without answers, check one answer at a time and
// are rate limited per visitor.
import { rpc } from '../supa.js';
import { h, add, clear, errorToast, select } from '../ui.js';
import { LEVELS, TURNSTILE_SITE_KEY } from '../config.js';
import { renderQuestion, renderRich, shownLabel } from '../render.js';
import { schemeView, ring, cheer } from './practice.js';
import { SIMS } from '../../sims/catalog.js';
import { guestFlagButton } from '../guest-flag.js';

const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const KEY = 'pp-guest-practice';
const NOT_READY = /guest_|schema cache|does not exist|Could not find the function|permission denied/i;
const blockName = (b) => String(b || 'Other').replace(/^Block \d+:\s*/, '');
const pctText = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function visit() {
  try { return { answered: 0, correct: 0, written: 0, seen: [], ...JSON.parse(sessionStorage.getItem(KEY) || '{}') }; } catch { return { answered: 0, correct: 0, written: 0, seen: [] }; }
}
function saveVisit(v) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...v, seen: v.seen.slice(-500) })); } catch { /* private mode */ } }

export default async function guestPractice(root, { query }) {
  const v = visit();
  const st = { kind: 'mcq', levels: [], by: 'topic', chapters: [], years: [], papers: [], diff: '', fresh: true, order: 'random', count: 10 };
  let cat;
  try { cat = await rpc('guest_catalog', { p_levels: [] }); } catch (e) {
    clear(root).append(h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🛠️'), h('h2', 'Practice without an account is almost ready'),
      h('p', { class: 'muted' }, NOT_READY.test(e.message) ? 'It switches on once the site owner runs the latest database update.' : e.message),
      h('a', { class: 'btn', href: '#/login' }, 'Log in to practise')));
    return;
  }
  const perCall = cat.per_call || 20;
  const ui = h('div', { class: 'practice-app' });
  add(root, ui);

  const loginNudge = () => h('div', { class: 'px-guest-nudge' },
    h('span', '💾 Want to keep your scores, streak and a list of the ones you got wrong?'),
    h('span', { class: 'hp-row' }, TURNSTILE_SITE_KEY ? h('a', { class: 'btn small', href: '#/signup' }, 'Sign up free') : null,
      h('a', { class: `btn small ${TURNSTILE_SITE_KEY ? 'ghost' : ''}`, href: '#/login' }, 'Log in')));

  // ---------- Setup ----------
  function setup() {
    const chapters = cat.chapters || []; const papers = cat.papers || [];
    const hasKind = (x) => (st.kind === 'mcq' ? x.mcq : x.written) > 0;
    const hero = h('section', { class: 'px-hero' },
      h('div', { class: 'px-hero-main' },
        h('div', { class: 'px-kicker' }, '🎯 Free practice · no account needed'),
        h('h1', 'Practise past paper questions'),
        h('p', 'Pick a topic or a paper and answer one question at a time. Each answer is checked straight away.'),
        h('div', { class: 'px-private' }, '🔓 Nothing is saved. Your score below lasts until you close this tab.')),
      h('div', { class: 'px-stats' },
        pxStat('✅', v.answered, 'answered this visit'), pxStat('🎯', pctText(v.correct, v.answered), 'right'),
        pxStat('✍️', v.written, 'written tried'), pxStat('🧪', SIMS.length, h('a', { href: '#/sims', class: 'px-stat-link' }, 'simulators →'))));

    const quick = h('div', { class: 'px-quick' },
      quickBtn('⚡', 'Quick 10', 'Ten random MCQs', () => run({ ...st, kind: 'mcq', chapters: [], years: [], papers: [], diff: '', count: 10 }, 'Quick 10')),
      quickBtn('🧲', 'IGCSE 1 mix', 'Motion, thermal, waves', () => run({ ...st, kind: 'mcq', levels: ['igcse1'], chapters: [], years: [], papers: [], diff: '', count: 10 }, 'IGCSE 1 mix')),
      quickBtn('🔥', 'Hard ones', 'Ten hard MCQs', () => run({ ...st, kind: 'mcq', chapters: [], years: [], papers: [], diff: '3', count: 10 }, 'Hard ones')),
      quickBtn('✍️', 'Written question', 'Exam-style, with mark scheme', () => run({ ...st, kind: 'written', chapters: [], years: [], papers: [], diff: '', count: 5 }, 'Written practice')));

    const kindTabs = seg([['mcq', '🔘 Multiple choice'], ['written', '✍️ Written (exam-style)']], st.kind, (k) => { st.kind = k; setup(); });
    const levelChips = h('div', { class: 'px-chips' },
      chipBtn('All levels', !st.levels.length, () => setLevels([])),
      LEVELS.map((l) => chipBtn(l.label, st.levels.includes(l.value), () => {
        const set = new Set(st.levels); set.has(l.value) ? set.delete(l.value) : set.add(l.value); setLevels([...set]);
      })));
    const byTabs = seg([['topic', '📚 By topic'], ['paper', '📅 By year & paper']], st.by, (k) => { st.by = k; setup(); }, 'small');

    let picker;
    if (st.by === 'topic') {
      const groups = new Map();
      chapters.filter(hasKind).forEach((c) => { const b = c.course === 'IGCSE' ? blockName(c.block) : (c.block || c.course); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(c); });
      const sel = new Set(st.chapters);
      picker = h('div', { class: 'px-topics' },
        h('div', { class: 'px-pick-head' }, h('span', { class: 'muted small' }, sel.size ? `${sel.size} topic${sel.size === 1 ? '' : 's'} picked` : 'No topic picked = all topics'),
          sel.size ? h('button', { type: 'button', class: 'linkish', onclick: () => { st.chapters = []; setup(); } }, 'Clear') : null),
        groups.size ? [...groups].map(([b, list]) => h('div', { class: 'px-block' }, h('div', { class: 'px-block-name' }, b),
          h('div', { class: 'px-topic-grid' }, list.map((c) => {
            const n = st.kind === 'mcq' ? c.mcq : c.written; const on = sel.has(c.code);
            return h('button', { type: 'button', class: `px-topic ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { on ? sel.delete(c.code) : sel.add(c.code); st.chapters = [...sel]; setup(); } },
              h('span', { class: 'px-topic-code' }, c.code), h('span', { class: 'px-topic-name' }, c.name),
              h('span', { class: 'px-topic-meta' }, `${n} question${n === 1 ? '' : 's'}`));
          })))) : h('p', { class: 'muted' }, 'No questions for this level yet.'));
    } else {
      const yearsAll = [...new Set(papers.filter(hasKind).map((p) => p.year).filter(Boolean))].sort((a, b) => b - a);
      const ys = new Set(st.years); const ps = new Set(st.papers);
      const shown = papers.filter(hasKind).filter((p) => !ys.size || ys.has(p.year));
      picker = h('div', { class: 'px-papers' },
        h('div', { class: 'px-pick-head' }, h('strong', 'Year'), h('span', { class: 'muted small' }, ys.size ? '' : 'none picked = every year'),
          ys.size || ps.size ? h('button', { type: 'button', class: 'linkish', onclick: () => { st.years = []; st.papers = []; setup(); } }, 'Clear') : null),
        h('div', { class: 'px-chips' }, yearsAll.map((y) => chipBtn(String(y), ys.has(y), () => { ys.has(y) ? ys.delete(y) : ys.add(y); st.years = [...ys]; setup(); }))),
        h('div', { class: 'px-pick-head' }, h('strong', 'Paper'), h('span', { class: 'muted small' }, ps.size ? `${ps.size} picked` : 'none picked = all papers above')),
        h('div', { class: 'px-paper-grid' }, shown.map((p) => {
          const on = ps.has(p.code); const n = st.kind === 'mcq' ? p.mcq : p.written;
          return h('button', { type: 'button', class: `px-paper ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { on ? ps.delete(p.code) : ps.add(p.code); st.papers = [...ps]; setup(); } },
            h('strong', `${p.session || ''} ${p.year || ''}`.trim() || p.code), h('span', `Paper ${p.paper_number || '?'}${p.variant ? ` · variant ${p.variant}` : ''}`),
            h('small', { class: 'muted' }, `${n} question${n === 1 ? '' : 's'}`));
        })));
    }
    const counts = [5, 10, 20].filter((n) => n <= perCall);
    const opts = h('div', { class: 'px-options' },
      labeled('Difficulty', select([{ value: '', label: 'Any' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], st.diff, { onchange: (e) => { st.diff = e.target.value; } })),
      labeled('Show', select([{ value: 'new', label: 'Not seen this visit' }, { value: 'all', label: 'Any question' }], st.fresh ? 'new' : 'all', { onchange: (e) => { st.fresh = e.target.value === 'new'; } })),
      labeled('Order', select([{ value: 'random', label: 'Shuffled' }, { value: 'paper', label: 'Paper order' }], st.order, { onchange: (e) => { st.order = e.target.value; } })),
      labeled('How many', select(counts.map((n) => ({ value: n, label: String(n) })), Math.min(st.count, perCall), { onchange: (e) => { st.count = Number(e.target.value); } })));

    clear(ui).append(hero, quick,
      h('section', { class: 'card px-builder' },
        h('div', { class: 'px-builder-head' }, h('h2', { class: 'card-title' }, '🧭 Build your own practice'), kindTabs),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Level'), levelChips),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Choose'), h('div', { class: 'px-grow' }, byTabs, picker)),
        opts,
        h('div', { class: 'px-start-row' }, h('span', { class: 'muted small' }, `Up to ${perCall} questions at a time. Questions in a running class test are kept out.`),
          h('button', { type: 'button', class: 'btn px-start', onclick: () => run({ ...st }) }, '▶ Start practice'))),
      loginNudge());
  }

  async function setLevels(levels) {
    st.levels = levels;
    try { cat = await rpc('guest_catalog', { p_levels: levels }); } catch (e) { errorToast(e); }
    setup();
  }

  // ---------- Running a set ----------
  async function run(o, title) {
    clear(ui).append(h('div', { class: 'loading' }, 'Finding questions…'));
    let list;
    try {
      list = await rpc('guest_questions', {
        p_kind: o.kind, p_levels: o.levels, p_chapters: o.by === 'topic' || title ? o.chapters : [],
        p_papers: o.by === 'paper' || title ? o.papers : [], p_years: o.by === 'paper' || title ? o.years : [],
        p_difficulty: o.diff ? Number(o.diff) : null, p_order: o.order, p_seed: `${Date.now()}:${Math.random()}`,
        p_limit: Math.min(o.count, perCall), p_exclude: o.fresh ? v.seen.slice(-500) : [],
      });
    } catch (e) { errorToast(e); setup(); return; }
    const name = title || describe(o);
    list.forEach((x) => { if (!v.seen.includes(x.id)) v.seen.push(x.id); });
    saveVisit(v);
    if (!list.length) { empty(name, o); return; }
    if (o.kind === 'mcq') mcqRunner(list, name, o); else writtenRunner(list, name, o);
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

  function empty(title, o) {
    clear(ui).append(backBar(title),
      h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🔭'),
        h('p', { class: 'muted' }, o.fresh ? 'You have seen every question that matches in this visit. Pick “Any question” to go again, or choose other topics.' : 'No questions match these choices. Try fewer filters.'),
        h('button', { type: 'button', class: 'btn', onclick: setup }, 'Change my choices')));
  }

  function backBar(title, extra) {
    return h('div', { class: 'px-runbar' },
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => { setup(); window.scrollTo(0, 0); } }, '← Practice'),
      h('div', { class: 'px-run-title' }, title), extra || null);
  }

  function meta(qq) {
    return h('div', { class: 'px-meta' },
      qq.paper ? h('span', `📄 ${qq.paper}${qq.question_number ? ` · Q${qq.question_number}` : ''}`) : null,
      qq.chapter_name ? h('span', `📚 ${qq.chapter_name}`) : null,
      qq.difficulty ? h('span', { class: `px-diff d${qq.difficulty}` }, DIFF[qq.difficulty]) : null);
  }

  // ----- MCQ -----
  function mcqRunner(list, title, o) {
    let i = 0; let finished = false;
    const seed = `guest:${title}`;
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
        return h('button', { type: 'button', class: `q-dot ${r ? (r.correct ? 'right' : 'wrong') : ''} ${k === i && !finished ? 'current' : ''}`, onclick: () => { finished = false; i = k; draw(); }, 'aria-label': `Question ${k + 1}` }, String(k + 1));
      }));
    }
    function draw() {
      drawTop();
      if (finished) { summary(); return; }
      const qq = list[i]; const r = results.get(qq.id);
      const node = renderQuestion({ ...qq, answer: r?.answer }, {
        number: i + 1, answer: r?.choice || '', showKey: !!r, disabled: !!r, seed, flag: guestFlagButton(qq),
        onPick: r ? null : async (label) => {
          try {
            const res = await rpc('guest_check', { p_question: qq.id, p_choice: label });
            results.set(qq.id, { ...res, choice: label });
            v.answered++; if (res.correct) v.correct++; saveVisit(v);
            if (res.correct) cheer(stage);
            draw();
          } catch (e) { errorToast(e); }
        },
      });
      const last = i === list.length - 1;
      clear(stage).append(meta(qq), node,
        r ? h('div', { class: `feedback ${r.correct ? 'good' : 'bad'}` },
          r.correct ? '✓ Correct!' : `✗ Not quite. The answer is ${shownLabel(qq, r.answer, seed)}.`,
          r.explanation ? h('div', { class: 'small', style: { marginTop: '.3rem' } }, renderRich(r.explanation, qq.images)) : null) : null,
        h('div', { class: 'actions split' },
          h('button', { type: 'button', class: 'btn ghost', disabled: i === 0 || null, onclick: () => { i--; draw(); } }, '‹ Previous'),
          last ? h('button', { type: 'button', class: 'btn', onclick: () => { finished = true; draw(); } }, 'Finish ✓')
            : h('button', { type: 'button', class: 'btn', onclick: () => { i++; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, r ? 'Next question ›' : 'Skip ›')));
    }
    function summary() {
      const right = list.filter((x) => results.get(x.id)?.correct).length;
      const p = results.size ? Math.round((right / results.size) * 100) : 0;
      const msg = !results.size ? 'You skipped them all. Have a go!' : p >= 85 ? '🌟 Outstanding!' : p >= 70 ? '🚀 Great work!' : p >= 50 ? '👍 Good effort, keep going' : '💪 Keep practising, you will get there';
      clear(stage).append(h('div', { class: 'card px-summary' }, ring(p, results.size ? `${p}%` : '—'),
        h('div', h('h2', msg),
          h('p', `${right} right out of ${results.size} answered${list.length > results.size ? ` (${list.length - results.size} skipped)` : ''}.`),
          h('p', { class: 'muted small' }, `This visit so far: ${v.correct} right out of ${v.answered}. Not saved.`),
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn', onclick: () => run({ ...o, fresh: true }, title) }, '⚡ Next set'),
            h('button', { type: 'button', class: 'btn ghost', onclick: () => { setup(); window.scrollTo(0, 0); } }, 'Change topics')))),
      loginNudge());
      if (p >= 70) cheer(stage);
    }
    draw();
  }

  // ----- Written: type an answer (not saved), then open the mark scheme -----
  function writtenRunner(list, title) {
    let i = 0;
    const answers = new Map(); const schemes = new Map();
    const dots = h('div', { class: 'q-nav practice-dots' });
    const stage = h('div', { class: 'practice-stage' });
    clear(ui).append(backBar(title, h('span', { class: 'muted small' }, `${list.length} question${list.length === 1 ? '' : 's'}`)), dots, stage);
    const go = (k) => { i = k; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    function draw() {
      dots.replaceChildren(...list.map((x, k) => h('button', { type: 'button', class: `q-dot ${schemes.has(x.id) ? 'right-old' : ''} ${k === i ? 'current' : ''}`, onclick: () => go(k), 'aria-label': `Question ${k + 1}` }, String(k + 1))));
      const qq = list[i];
      const ta = h('textarea', { class: 'answer-box', rows: 7, placeholder: 'Write your answer here, or on paper. Show your working. (Not saved.)' });
      ta.value = answers.get(qq.id) || '';
      ta.addEventListener('input', () => answers.set(qq.id, ta.value));
      const box = h('section', { class: 'wt px-written' },
        h('div', { class: 'wt-head' }, h('span', { class: 'wt-icon' }, '✍️'),
          h('div', { class: 'wt-title' }, h('h3', 'Your answer'), h('div', { class: 'muted small' }, `${qq.marks} marks · not saved`))));
      const show = async () => {
        try {
          if (!schemes.has(qq.id)) { schemes.set(qq.id, await rpc('guest_scheme', { p_question: qq.id })); v.written++; saveVisit(v); }
          draw();
        } catch (e) { errorToast(e); }
      };
      if (schemes.has(qq.id)) {
        box.append(schemeView(schemes.get(qq.id), qq),
          answers.get(qq.id) ? h('details', { class: 'wt-mine' }, h('summary', 'See my answer'), h('div', { class: 'pre' }, answers.get(qq.id))) : null,
          h('p', { class: 'muted small' }, 'Compare your answer with the mark scheme and count your marks.'));
      } else {
        box.append(ta, h('div', { class: 'wt-foot' }, h('span', { class: 'tb-grow' }), h('button', { type: 'button', class: 'btn wt-submit', onclick: show }, '📋 Show the mark scheme')));
      }
      clear(stage).append(meta(qq), renderQuestion(qq, { number: i + 1, flag: guestFlagButton(qq) }), box,
        h('div', { class: 'actions split' },
          h('button', { type: 'button', class: 'btn ghost', disabled: i === 0 || null, onclick: () => go(i - 1) }, '‹ Previous'),
          i < list.length - 1 ? h('button', { type: 'button', class: 'btn ghost', onclick: () => go(i + 1) }, 'Next question ›')
            : h('button', { type: 'button', class: 'btn ghost', onclick: () => { setup(); window.scrollTo(0, 0); } }, 'Back to Practice')));
    }
    draw();
  }

  // ---------- small pieces ----------
  function pxStat(icon, value, label) { return h('div', { class: 'px-stat' }, h('span', { class: 'px-stat-icon' }, icon), h('strong', String(value)), h('small', label)); }
  function quickBtn(icon, title, sub, fn) { return h('button', { type: 'button', class: 'px-quick-btn', onclick: fn }, h('span', { class: 'px-quick-icon' }, icon), h('strong', title), h('small', sub)); }
  function chipBtn(label, on, fn) { return h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: fn }, label); }
  function labeled(label, el) { return h('label', { class: 'px-opt' }, h('span', label), el); }
  function seg(items, cur, fn, extra = '') {
    return h('div', { class: `px-seg ${extra}`, role: 'tablist' }, items.map(([k, label]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(cur === k), class: cur === k ? 'on' : '', onclick: () => fn(k) }, label)));
  }

  const chQ = query?.get('chapter'); const goQ = query?.get('go');
  const paperQ = query?.get('paper');   // links from the past paper pages
  if (paperQ) { const p = (cat.papers || []).find((x) => x.code === paperQ); Object.assign(st, { by: 'paper', papers: [paperQ], kind: p && !p.mcq ? 'written' : 'mcq', order: 'paper', count: perCall }); }
  if (chQ) { st.by = 'topic'; st.chapters = chQ.split(',').slice(0, 30); }
  setup();
  if (goQ === 'quick') run({ ...st, count: 10 }, 'Quick 10');
  else if (goQ === 'written') run({ ...st, kind: 'written', count: 5 }, 'Written practice');
  else if (chQ || paperQ) run({ ...st });
}
