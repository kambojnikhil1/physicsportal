// Practice mode: available to anyone without signing up or logging in.
// When logged out, nothing is saved to the server; progress stays in memory
// for as long as the visitor remains on the website.
import { sb, configured, q, rpc } from '../supa.js';
import { h, clear, card, pageHead, select, badge, stat, levelLabel, levelOptions, toast, add } from '../ui.js';
import { renderQuestion } from '../render.js';
import { loadPublicBank, shuffle } from '../public-bank.js';
import { flagQuestionButton } from './flag.js';

// In-memory session state (survives route navigation during the current website visit).
const state = {
  filters: { level: '', chapter: '', type: '', difficulty: '', count: '10', mistakesOnly: false },
  deck: [],
  idx: 0,
  answers: {},      // qid -> 'B' | text
  checked: {},      // qid -> true | false
  selfMarked: {},   // qid -> true | false (for structured questions)
  missedIds: new Set(),
  streak: 0,
  bestStreak: 0,
  finished: false,
};

async function loadStudentMistakes(session) {
  const missed = new Set(state.missedIds);
  if (!session?.user?.id || !configured || !sb) return missed;
  try {
    const attempts = await q(sb.from('attempts')
      .select('id, item_scores')
      .eq('student_id', session.user.id)
      .neq('status', 'in_progress')
      .order('submitted_at', { ascending: false })
      .limit(20));
    const papers = await Promise.all(attempts.slice(0, 8).map((a) => rpc('get_attempt_paper', { p_attempt: a.id }).catch(() => null)));
    for (const p of papers) {
      if (!p?.revealed || !p.questions) continue;
      for (const qq of p.questions) {
        const awarded = Number(p.attempt?.item_scores?.[qq.id] ?? 0);
        const maxM = Number(qq.marks ?? 1);
        if (awarded < maxM) missed.add(qq.id);
      }
    }
  } catch (_) { /* ignore */ }
  return missed;
}

export default async function practice(root, { session, query }) {
  const bank = await loadPublicBank(session);
  const isGuest = !session?.profile;

  if (query.get('level') !== null) state.filters.level = query.get('level');
  if (query.get('chapter') !== null) state.filters.chapter = query.get('chapter');
  if (query.get('mistakes') === '1') {
    state.filters.mistakesOnly = true;
    state.missedIds = await loadStudentMistakes(session);
  } else if (query.get('mistakes') === '0') {
    state.filters.mistakesOnly = false;
  }

  function matchingQuestions() {
    const f = state.filters;
    return bank.questions.filter((qq) => {
      if (f.mistakesOnly && !state.missedIds.has(qq.id)) return false;
      if (f.level) {
        const ch = bank.chapters.find((c) => c.code === qq.chapter_code);
        const matchesLevel = qq.level === f.level || (ch?.levels || []).includes(f.level);
        if (!matchesLevel) return false;
      }
      if (f.chapter && qq.chapter_code !== f.chapter) return false;
      if (f.type && qq.type !== f.type) return false;
      if (f.difficulty && Number(qq.difficulty) !== Number(f.difficulty)) return false;
      return true;
    });
  }

  function startSet(silent = false) {
    const pool = shuffle(matchingQuestions());
    const limit = state.filters.count === 'all' ? pool.length : Number(state.filters.count) || 10;
    state.deck = pool.slice(0, limit);
    state.idx = 0;
    state.answers = {};
    state.checked = {};
    state.selfMarked = {};
    state.streak = 0;
    state.finished = false;
    if (!state.deck.length && !silent) toast('No questions match those filters.', 'err');
    draw();
  }

  if (!state.deck.length || query.get('mistakes') === '1' || query.get('chapter') !== null || query.get('level') !== null) {
    startSet(true);
  }

  const arena = h('div');

  function scoreSummary() {
    let checkedCount = 0;
    let correctCount = 0;
    for (const qq of state.deck) {
      if (!state.checked[qq.id]) continue;
      checkedCount++;
      if (qq.type === 'mcq') {
        if (String(state.answers[qq.id] || '').toUpperCase() === String(qq.answer || '').toUpperCase()) correctCount++;
      } else if (state.selfMarked[qq.id] === true) {
        correctCount++;
      }
    }
    return { checkedCount, correctCount };
  }

  function checkCurrent(qq) {
    if (qq.type === 'mcq' && !state.answers[qq.id]) {
      toast('Pick an option first.', 'warn');
      return;
    }
    const alreadyChecked = !!state.checked[qq.id];
    state.checked[qq.id] = true;
    if (!alreadyChecked && qq.type === 'mcq') {
      const ok = String(state.answers[qq.id] || '').toUpperCase() === String(qq.answer || '').toUpperCase();
      if (!ok) state.missedIds.add(qq.id);
      else state.missedIds.delete(qq.id);
      state.streak = ok ? state.streak + 1 : 0;
      if (state.streak > state.bestStreak) state.bestStreak = state.streak;
    }
    draw();
  }

  function draw() {
    clear(arena);
    const { checkedCount, correctCount } = scoreSummary();
    const acc = checkedCount ? `${Math.round((correctCount / checkedCount) * 100)}%` : '—';

    arena.append(
      h('div', { class: 'stats' },
        stat('In set', `${state.deck.length}`),
        stat('Checked', `${checkedCount}/${state.deck.length}`),
        stat('Accuracy', acc),
        stat('Streak', `${state.streak} 🔥`)),
    );

    if (!state.deck.length) {
      arena.append(card(null, h('div', { class: 'empty' }, state.filters.mistakesOnly
        ? 'No missed questions recorded yet in this session or your revealed tests.'
        : 'No questions match your selected filters. Try broadening the chapter or level.')));
      return;
    }

    if (state.finished) {
      const byChapter = new Map();
      for (const qq of state.deck) {
        const code = qq.chapter_code || 'Other';
        if (!byChapter.has(code)) byChapter.set(code, { total: 0, checked: 0, ok: 0 });
        const b = byChapter.get(code);
        b.total++;
        if (state.checked[qq.id]) {
          b.checked++;
          const isOk = qq.type === 'mcq'
            ? String(state.answers[qq.id] || '').toUpperCase() === String(qq.answer || '').toUpperCase()
            : state.selfMarked[qq.id] === true;
          if (isOk) b.ok++;
        }
      }
      const weakest = [...byChapter.entries()]
        .filter(([, b]) => b.checked > 0 && b.ok < b.checked)
        .sort((a, b) => (a[1].ok / a[1].checked) - (b[1].ok / b[1].checked))[0];

      arena.append(card('Practice session summary',
        h('p', null, `You checked ${checkedCount} of ${state.deck.length} questions and got ${correctCount} right (${acc}). Best streak: ${state.bestStreak}.`),
        h('div', { class: 'stack small-gap' }, [...byChapter.entries()].map(([code, b]) => {
          const ch = bank.chapters.find((c) => c.code === code);
          return h('div', { class: 'task' },
            h('div', h('strong', ch ? `${ch.code} · ${ch.name}` : code)),
            h('div', { class: 'muted small' }, `${b.ok}/${b.checked || b.total} correct`));
        })),
        h('div', { class: 'actions', style: { marginTop: '1rem' } },
          h('button', { class: 'btn', onclick: () => { state.filters.mistakesOnly = false; startSet(); } }, 'Practice a new set'),
          state.missedIds.size ? h('button', { class: 'btn ghost', onclick: () => { state.filters.mistakesOnly = true; startSet(); } }, `Retry missed (${state.missedIds.size})`) : null,
          weakest ? h('button', { class: 'btn ghost', onclick: () => { state.filters.chapter = weakest[0]; state.filters.mistakesOnly = false; startSet(); } }, `Drill ${weakest[0]}`) : null,
          h('button', { class: 'btn ghost', onclick: () => { state.finished = false; draw(); } }, 'Review questions'))));
      return;
    }

    const qq = state.deck[state.idx];
    const isChecked = !!state.checked[qq.id];
    const isMcq = qq.type === 'mcq';
    const isRight = isMcq && isChecked && String(state.answers[qq.id] || '').toUpperCase() === String(qq.answer || '').toUpperCase();

    const nav = h('div', { class: 'q-nav' }, state.deck.map((item, i) => {
      const done = !!state.checked[item.id];
      const ok = done && (item.type === 'mcq'
        ? String(state.answers[item.id] || '').toUpperCase() === String(item.answer || '').toUpperCase()
        : state.selfMarked[item.id] === true);
      const cls = ['q-dot', i === state.idx ? 'current' : '', done ? (ok ? 'good' : (item.type === 'structured' && state.selfMarked[item.id] === undefined ? 'done' : 'bad')) : (state.answers[item.id] ? 'done' : '')].join(' ');
      return h('button', {
        class: cls,
        type: 'button',
        onclick: () => { state.idx = i; draw(); },
        'aria-label': `Question ${i + 1}`,
      }, String(i + 1));
    }));

    const qCard = h('div', { class: 'stage' },
      h('div', { class: 'actions split' },
        h('div', { class: 'q-row-meta' },
          badge(qq.type === 'mcq' ? 'MCQ' : 'Structured', qq.type === 'mcq' ? 'info' : 'warn'),
          qq.chapter_code ? badge(qq.chapter_code) : null,
          qq.level ? badge(levelLabel(qq.level)) : null,
          qq.source_ref ? h('span', { class: 'muted small' }, qq.source_ref) : null),
        h('span', { class: 'muted small' }, `Question ${state.idx + 1} of ${state.deck.length}`)),
      renderQuestion(qq, {
        number: state.idx + 1,
        answer: state.answers[qq.id] || '',
        showKey: isChecked,
        schemeOpen: isChecked,
        disabled: isChecked && isMcq,
        onPick: isMcq && !isChecked ? (label) => { state.answers[qq.id] = label; draw(); } : null,
        onType: !isMcq ? (text) => { state.answers[qq.id] = text; } : null,
      }),
      isChecked && isMcq
        ? h('div', { class: `note ${isRight ? 'good' : ''}` },
            h('strong', isRight ? '✓ Correct!' : `✗ Not quite — correct answer is ${qq.answer}.`))
        : null,
      isChecked && !isMcq
        ? h('div', { class: 'actions' },
            h('span', { class: 'muted small' }, 'Self-check against the mark scheme:'),
            h('button', {
              class: `btn small ${state.selfMarked[qq.id] === true ? '' : 'ghost'}`,
              onclick: () => {
                if (state.selfMarked[qq.id] !== true) { state.streak++; if (state.streak > state.bestStreak) state.bestStreak = state.streak; }
                state.selfMarked[qq.id] = true;
                state.missedIds.delete(qq.id);
                draw();
              },
            }, '✓ Got it'),
            h('button', {
              class: `btn small ${state.selfMarked[qq.id] === false ? 'danger' : 'ghost'}`,
              onclick: () => {
                state.selfMarked[qq.id] = false;
                state.missedIds.add(qq.id);
                state.streak = 0;
                draw();
              },
            }, '✗ Needs review'))
        : null,
      h('div', { class: 'actions split' },
        h('div', { class: 'actions' },
          h('button', { class: 'btn ghost', disabled: state.idx === 0 || null, onclick: () => { state.idx--; draw(); } }, '‹ Previous'),
          !isChecked
            ? h('button', { class: 'btn', onclick: () => checkCurrent(qq) }, isMcq ? 'Check answer' : 'Reveal mark scheme')
            : null,
          flagQuestionButton(qq, { session, number: state.idx + 1, context: 'practice' })),
        state.idx < state.deck.length - 1
          ? h('button', { class: 'btn', onclick: () => { state.idx++; draw(); } }, 'Next ›')
          : h('button', { class: 'btn', onclick: () => { state.finished = true; draw(); } }, 'Finish set')),
    );

    arena.append(nav, qCard);
  }

  const mistakesChk = h('input', {
    type: 'checkbox',
    checked: state.filters.mistakesOnly,
    onchange: async (e) => {
      state.filters.mistakesOnly = e.target.checked;
      if (state.filters.mistakesOnly && session?.user?.id) {
        state.missedIds = await loadStudentMistakes(session);
      }
      startSet();
    },
  });

  const filterBar = h('div', { class: 'filters' },
    select([{ value: '', label: 'All levels' }, ...levelOptions().slice(1)], state.filters.level, {
      onchange: (e) => { state.filters.level = e.target.value; startSet(); },
    }),
    select([{ value: '', label: 'All chapters' }, ...bank.chapters.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }))], state.filters.chapter, {
      onchange: (e) => { state.filters.chapter = e.target.value; startSet(); },
    }),
    select([{ value: '', label: 'Any type' }, { value: 'mcq', label: 'MCQ' }, { value: 'structured', label: 'Structured' }], state.filters.type, {
      onchange: (e) => { state.filters.type = e.target.value; startSet(); },
    }),
    select([{ value: '', label: 'Any difficulty' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], state.filters.difficulty, {
      onchange: (e) => { state.filters.difficulty = e.target.value; startSet(); },
    }),
    select([{ value: '5', label: '5 questions' }, { value: '10', label: '10 questions' }, { value: '20', label: '20 questions' }, { value: 'all', label: 'All matching' }], state.filters.count, {
      onchange: (e) => { state.filters.count = e.target.value; startSet(); },
    }),
    h('label', { class: 'check inline small' }, mistakesChk, 'Missed only'),
    h('button', { class: 'btn ghost small', type: 'button', onclick: () => startSet() }, 'Shuffle new set'),
  );

  add(root,
    pageHead('Practice Questions',
      isGuest
        ? 'No account needed — practice physics questions with instant checking while you are on the site.'
        : 'Self-paced practice across chapters, including review of your missed questions.',
      h('a', { class: 'btn ghost', href: '#/simulators' }, 'All Simulators (12)')),
    isGuest
      ? h('div', { class: 'note small', style: { marginBottom: '1rem' } },
          'Guest practice mode: your answers stay in memory while you browse the site and are not saved to any account. ',
          bank.source === 'builtin' ? '(Using built-in Physics starter bank.)' : '')
      : null,
    card(null, filterBar),
    arena,
  );
  draw();
}
