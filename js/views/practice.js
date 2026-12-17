// Practice: past paper questions for every student (BW and General) + free guest practice without signup.
//
//   Logged-in (0018_practice.sql): saved MCQs, written editor/photo/paper answers, streaks, mistakes.
//   Guest / logged-out: instant in-memory MCQs + structured self-check from public bank, nothing persisted.
import { rpc } from '../supa.js';
import {
  h, add, clear, card, pageHead, stat, badge, errorToast, toast, select, fmtNum,
  levelLabel, levelOptions, DIFFICULTY,
} from '../ui.js';
import { LEVELS, TURNSTILE_SITE_KEY } from '../config.js';
import { renderQuestion, renderRich, shownLabel, inlineHtml } from '../render.js';
import { answerEditor, photoPanel } from '../course/written.js';
import { loadPublicBank, shuffle } from '../public-bank.js';
import { flagQuestionButton } from './flag.js';

const DIFF = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const KEY = (uid) => `pp-practice:${uid}`;
const NOT_READY = /practice_|schema cache|does not exist|Could not find the function/i;

const DEFAULTS = { kind: 'mcq', levels: null, by: 'topic', chapters: [], years: [], papers: [], diff: '', filter: 'all', order: 'random', count: 20 };

function loadPrefs(uid) {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY(uid)) || '{}') }; } catch (_) { return { ...DEFAULTS }; }
}
const savePrefs = (uid, s) => { try { localStorage.setItem(KEY(uid), JSON.stringify(s)); } catch (_) { /* full */ } };

const pctText = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const blockName = (b) => String(b || 'Other').replace(/^Block \d+:\s*/, '');

export default async function practice(root, { session, query }) {
  if (!session?.user?.id || !session?.profile) {
    return guestPractice(root, { session, query });
  }

  const uid = session.user.id;
  const staff = session.profile.role !== 'student';
  const st = loadPrefs(uid);
  let cat;
  try {
    cat = await rpc('practice_catalog', { p_levels: st.levels });
  } catch (e) {
    if (NOT_READY.test(e.message)) {
      return guestPractice(root, { session, query });
    }
    clear(root).append(h('div', { class: 'card error-card' }, h('h2', 'Practice unavailable'), h('p', e.message)));
    return;
  }

  if (st.levels === null) {
    st.levels = staff ? [] : cat.my_levels || [];
    if (st.levels.length) cat = await rpc('practice_catalog', { p_levels: st.levels });
  }

  const ui = h('div', { class: 'practice-app' });
  add(root, ui);

  // ---------- Setup screen ----------
  function setup() {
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
      labeled('Show', select(st.kind === 'mcq'
        ? [{ value: 'all', label: 'All questions' }, { value: 'new', label: 'Not tried yet' }, { value: 'wrong', label: 'Got wrong last time' }, { value: 'right', label: 'Got right before' }]
        : [{ value: 'all', label: 'All questions' }, { value: 'new', label: 'Not done yet' }, { value: 'wrong', label: 'Lost marks last time' }], st.filter, { onchange: (e) => { st.filter = e.target.value; } })),
      labeled('Order', select([{ value: 'random', label: 'Shuffled' }, { value: 'paper', label: 'Paper order' }], st.order, { onchange: (e) => { st.order = e.target.value; } })),
      labeled('How many', select([{ value: 10, label: '10' }, { value: 20, label: '20' }, { value: 40, label: '40' }, { value: 500, label: 'All' }], st.count, { onchange: (e) => { st.count = Number(e.target.value); } })));

    const startBtn = h('button', { type: 'button', class: 'btn px-start', onclick: () => run({ ...st }) }, '▶ Start practice');

    clear(ui).append(hero, quick,
      h('section', { class: 'card px-builder' },
        h('div', { class: 'px-builder-head' }, h('h2', { class: 'card-title' }, '🧭 Build your own practice'), kindTabs),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Level'), levelChips),
        h('div', { class: 'px-row' }, h('div', { class: 'px-label' }, 'Choose'), h('div', { class: 'px-grow' }, byTabs, picker)),
        opts,
        h('div', { class: 'px-start-row' },
          h('span', { class: 'muted small' }, 'Questions that are in a test you are taking stay hidden until the test is over.'), startBtn)),
      staff ? h('p', { class: 'muted small' }, '👩‍🏫 Teacher view: this is what students see. Your own answers here are saved like a student’s, only for you.') : null);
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
      h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, filter === 'wrong' ? '🎉' : '🔭'),
        h('p', { class: 'muted' }, filter === 'wrong' ? 'Nothing to fix here. Nice work!' : filter === 'new' ? 'You have tried every question that matches. Pick “All questions” to go again.' : 'No questions match these choices. Try fewer filters.'),
        h('button', { type: 'button', class: 'btn', onclick: setup }, 'Change my choices')));
  }

  function backBar(title, extra) {
    return h('div', { class: 'px-runbar' },
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => refreshAndSetup() }, '← Practice'),
      h('div', { class: 'px-run-title' }, title), extra || null);
  }

  async function refreshAndSetup() {
    try { cat = await rpc('practice_catalog', { p_levels: st.levels }); } catch (_) { /* keep old */ }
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
        h('span', { style: { marginLeft: 'auto' } }, flagQuestionButton(qq, { session, number: i + 1, testTitle: title, context: 'practice' })));
      const node = renderQuestion({ ...qq, answer: r?.answer }, {
        number: i + 1, answer: r?.choice || '', showKey: !!r, disabled: !!r, seed: uid,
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
        h('span', { style: { marginLeft: 'auto' } }, flagQuestionButton(qq, { session, number: i + 1, testTitle: title, context: 'practice' })));
      const qnode = renderQuestion(qq, { number: i + 1 });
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

  function pxStat(icon, value, label) { return h('div', { class: 'px-stat' }, h('span', { class: 'px-stat-icon' }, icon), h('strong', String(value)), h('small', label)); }
  function quickBtn(icon, title, sub, fn, dim) {
    return h('button', { type: 'button', class: `px-quick-btn ${dim ? 'dim' : ''}`, onclick: fn }, h('span', { class: 'px-quick-icon' }, icon), h('strong', title), h('small', sub));
  }
  function chipBtn(label, on, fn) { return h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: fn }, label); }
  function labeled(label, el) { return h('label', { class: 'px-opt' }, h('span', label), el); }

  const goQ = query?.get('go'); const chQ = query?.get('chapter');
  const mistakesQ = query?.get('mistakes');
  if (chQ) { st.by = 'topic'; st.chapters = chQ.split(','); st.kind = 'mcq'; }
  setup();
  if (goQ === 'quick') ui.querySelector('.px-quick-btn')?.click();
  else if (goQ === 'mistakes' || mistakesQ) ui.querySelectorAll('.px-quick-btn')[1]?.click();
  else if (goQ === 'new') ui.querySelectorAll('.px-quick-btn')[2]?.click();
  else if (goQ === 'written') ui.querySelectorAll('.px-quick-btn')[3]?.click();
  else if (chQ) run({ ...st });
}

// =====================================================================
// Guest / Open Practice Mode (no signup required; in-memory session state)
// =====================================================================
async function guestPractice(root, { session, query }) {
  const bank = await loadPublicBank(session);
  const f = {
    level: '',
    chapter: query?.get('chapter') || '',
    type: '',
    difficulty: '',
    count: '10',
  };

  let pool = [];
  let idx = 0;
  let checked = 0;
  let right = 0;
  let streak = 0;
  let bestStreak = 0;
  const sessionResults = new Map();
  const seed = `guest-${Math.random().toString(36).slice(2, 8)}`;

  const statsBox = h('div');
  const dotsBox = h('div', { class: 'q-nav practice-dots' });
  const stage = h('div', { class: 'practice-stage' });
  const chSel = select([], f.chapter, { onchange: (e) => { f.chapter = e.target.value; startSet(); } });

  function syncChapters() {
    clear(chSel);
    chSel.append(h('option', { value: '' }, 'All topics'));
    for (const c of bank.chapters) {
      if (f.level && !(c.levels || []).includes(f.level)) continue;
      const cnt = bank.questions.filter((qq) => qq.chapter_code === c.code).length;
      if (cnt > 0) chSel.append(h('option', { value: c.code }, `${c.code} · ${c.name} (${cnt})`));
    }
    if (f.chapter && ![...chSel.options].some((o) => o.value === f.chapter)) f.chapter = '';
    chSel.value = f.chapter;
  }

  function buildPool() {
    const filtered = bank.questions.filter((qq) => {
      if (f.level) {
        const ch = bank.chapters.find((c) => c.code === qq.chapter_code);
        if (qq.level !== f.level && !(ch?.levels || []).includes(f.level)) return false;
      }
      if (f.chapter && qq.chapter_code !== f.chapter) return false;
      if (f.type && qq.type !== f.type) return false;
      if (f.difficulty && Number(qq.difficulty) !== Number(f.difficulty)) return false;
      return true;
    });
    const cap = Number(f.count) || 10;
    return shuffle(filtered).slice(0, cap);
  }

  function startSet(customPool = null) {
    pool = customPool || buildPool();
    idx = 0;
    checked = 0;
    right = 0;
    streak = 0;
    sessionResults.clear();
    drawStats();
    drawQuestion();
  }

  function drawStats() {
    const missedCount = [...sessionResults.values()].filter((r) => !r.correct).length;
    clear(statsBox).append(h('div', { class: 'stats' },
      stat('Question', pool.length ? `${idx + 1} / ${pool.length}` : '0'),
      stat('Checked', checked),
      stat('Accuracy', checked ? `${Math.round((right / checked) * 100)}%` : '—'),
      stat('Streak', `${streak} 🔥`),
      missedCount ? stat('To retry', missedCount) : null));
  }

  function drawDots() {
    clear(dotsBox).append(pool.map((qq, i) => {
      const r = sessionResults.get(qq.id);
      const cls = r ? (r.correct ? 'right' : 'wrong') : '';
      return h('button', {
        type: 'button',
        class: `q-dot ${cls} ${i === idx ? 'current' : ''}`,
        onclick: () => { idx = i; drawStats(); drawQuestion(); },
        'aria-label': `Question ${i + 1}`,
      }, String(i + 1));
    }));
  }

  function drawQuestion() {
    drawDots();
    clear(stage);
    if (!pool.length) {
      stage.append(card(null, h('div', { class: 'empty' }, 'No questions match those filters. Try selecting "All topics" or "Any difficulty".')));
      return;
    }

    const qq = pool[idx];
    const r = sessionResults.get(qq.id) || null;
    const picked = r?.choice || '';
    const isChecked = !!r;

    const fbBox = h('div');
    if (isChecked) {
      if (qq.type === 'mcq') {
        const shownKey = shownLabel(qq, qq.answer, seed);
        fbBox.append(h('div', { class: `feedback ${r.correct ? 'good' : 'bad'}` },
          r.correct ? '✓ Correct! Nice work.' : `✗ Not quite. The correct answer is ${shownKey}.`,
          qq.explanation ? h('div', { class: 'small', style: { marginTop: '.35rem' } }, renderRich(qq.explanation, qq.images)) : null));
      } else if (qq.explanation) {
        fbBox.append(h('div', { class: 'px-expl' }, h('strong', 'Explanation'), renderRich(qq.explanation, qq.images)));
      }
    }

    const meta = h('div', { class: 'px-meta' },
      qq.chapter_code ? badge(qq.chapter_code) : null,
      qq.difficulty ? badge(DIFFICULTY[qq.difficulty]) : null,
      qq.level ? badge(levelLabel(qq.level)) : null,
      qq.source_ref ? h('span', { class: 'muted small' }, qq.source_ref) : null,
      h('span', { style: { marginLeft: 'auto' } }, flagQuestionButton(qq, { session, number: idx + 1, context: 'guest-practice' })));

    const qNode = renderQuestion(qq, {
      number: idx + 1,
      answer: picked,
      showKey: isChecked,
      schemeOpen: isChecked,
      disabled: isChecked && qq.type === 'mcq',
      seed,
      onPick: isChecked ? null : (label) => {
        const ok = label.toUpperCase() === (qq.answer || '').toUpperCase();
        sessionResults.set(qq.id, { choice: label, correct: ok });
        checked++;
        if (ok) {
          right++;
          streak++;
          bestStreak = Math.max(bestStreak, streak);
          cheer(stage);
        } else {
          streak = 0;
        }
        drawStats();
        drawQuestion();
      },
      onType: (val) => {
        const prev = sessionResults.get(qq.id);
        if (!prev) sessionResults.set(qq.id, { choice: val, correct: null });
        else prev.choice = val;
      },
    });

    const structuredReveal = qq.type !== 'mcq' && !isChecked
      ? h('button', {
        type: 'button',
        class: 'btn',
        onclick: () => {
          sessionResults.set(qq.id, { choice: r?.choice || '', correct: true });
          checked++;
          drawStats();
          drawQuestion();
        },
      }, 'Reveal mark scheme & explanation')
      : null;

    const missedPool = pool.filter((x) => sessionResults.get(x.id)?.correct === false);

    clear(stage).append(meta, qNode, structuredReveal, fbBox,
      h('div', { class: 'actions split' },
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn ghost', disabled: idx === 0 || null, onclick: () => { idx--; drawStats(); drawQuestion(); } }, '‹ Previous'),
          idx < pool.length - 1
            ? h('button', { type: 'button', class: 'btn', onclick: () => { idx++; drawStats(); drawQuestion(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, isChecked ? 'Next ›' : 'Skip ›')
            : h('button', { type: 'button', class: 'btn', onclick: () => startSet() }, '⚡ New set')),
        missedPool.length
          ? h('button', { type: 'button', class: 'btn ghost', onclick: () => startSet(shuffle(missedPool)) }, `🔁 Retry ${missedPool.length} missed`)
          : null));
  }

  syncChapters();

  add(root,
    pageHead('Free Practice Mode',
      'Instant physics practice without signing up. Progress stays only for your current visit.',
      !session ? h('a', { class: 'btn ghost', href: '#/sims' }, 'Simulators') : null,
      !session && TURNSTILE_SITE_KEY ? h('a', { class: 'btn', href: '#/signup' }, 'Sign up to save progress') : (!session ? h('a', { class: 'btn', href: '#/login' }, 'Log in') : null)),
    !session ? h('div', { class: 'note small', style: { marginBottom: '1rem' } },
      'Practising as a guest — nothing is saved after you close this tab. Spot an error in a question? Click ',
      h('strong', '⚑ Flag question error'),
      ' below any question to notify teachers.') : null,
    statsBox,
    card(null,
      h('div', { class: 'filters' },
        select([{ value: '', label: 'All levels' }, ...levelOptions().slice(1)], f.level, { onchange: (e) => { f.level = e.target.value; syncChapters(); startSet(); } }),
        chSel,
        select([{ value: '', label: 'MCQ + Structured' }, { value: 'mcq', label: 'MCQ only' }, { value: 'structured', label: 'Structured only' }], f.type, { onchange: (e) => { f.type = e.target.value; startSet(); } }),
        select([{ value: '', label: 'Any difficulty' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], f.difficulty, { onchange: (e) => { f.difficulty = e.target.value; startSet(); } }),
        select([{ value: '10', label: '10 questions' }, { value: '20', label: '20 questions' }, { value: '50', label: 'Up to 50' }], f.count, { onchange: (e) => { f.count = e.target.value; startSet(); } }),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => startSet() }, 'Shuffle new set')),
      dotsBox),
    stage);

  startSet();
}

function schemeView(scheme, qq) {
  const wrap = h('div', { class: 'px-scheme' }, h('div', { class: 'px-scheme-head' }, '📋 Mark scheme'));
  const rows = Array.isArray(scheme?.mark_scheme) ? scheme.mark_scheme : [];
  if (rows.length) {
    wrap.append(h('table', { class: 'q-table' }, h('tr', h('th', 'Part'), h('th', 'Answer'), h('th', 'Marks')),
      rows.map((r) => h('tr', h('td', r.part || ''), h('td', { html: inlineHtml(r.answer || '') }), h('td', r.marks || '')))));
  } else wrap.append(h('p', { class: 'muted' }, 'No mark scheme is stored for this question yet. Ask your teacher to check it.'));
  if (scheme?.explanation) wrap.append(h('div', { class: 'px-expl' }, h('strong', 'Explanation'), renderRich(scheme.explanation, qq.images)));
  return wrap;
}

function ring(p, label) {
  const r = 34; const c = 2 * Math.PI * r;
  const el = h('div', { class: 'wt-ring', html: `<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="${r}" class="trk"/><circle cx="40" cy="40" r="${r}" class="fil" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg><span>${label}</span>` });
  requestAnimationFrame(() => setTimeout(() => { const f = el.querySelector('.fil'); if (f) f.style.strokeDashoffset = String(c * (1 - p / 100)); }, 60));
  return el;
}

function cheer(el, e) {
  import('../course/widgets.js').then((m) => {
    if (e?.clientX) { m.confetti(e.clientX, e.clientY); return; }
    const rc = (el || document.body).getBoundingClientRect();
    m.confetti(rc.left + Math.min(160, rc.width / 2), rc.top + 40);
  }).catch(() => {});
}
