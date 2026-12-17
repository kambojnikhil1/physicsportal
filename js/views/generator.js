// Topic-wise Worksheet & Test Generator for teachers.
// Accessible from the footer link; works both offline/guest (using public bank)
// and logged in as teacher/admin (using full Supabase bank + Save as Portal Test).
import { sb, q } from '../supa.js';
import {
  h, clear, card, pageHead, select, field, badge, levelLabel, levelOptions,
  DIFFICULTY, toast, errorToast, fmtNum, add,
} from '../ui.js';
import { renderQuestion, inlineHtml } from '../render.js';
import { loadPublicBank, shuffle } from '../public-bank.js';
import { flagQuestionButton } from './flag.js';

export default async function generator(root, { session }) {
  const bank = await loadPublicBank(session);
  const isStaff = ['admin', 'teacher'].includes(session?.profile?.role);

  let selected = [];
  let showKey = true;

  const titleInp = h('input', { value: 'Physics Topic Worksheet', placeholder: 'Worksheet title' });
  const subInp = h('input', { value: '', placeholder: 'e.g. IGCSE 1 · Class Sec 3A' });
  const levelSel = select([{ value: '', label: 'All levels' }, ...levelOptions().slice(1)], '', { onchange: syncChapterList });
  const typeSel = select([{ value: '', label: 'Mixed (MCQ + Structured)' }, { value: 'mcq', label: 'MCQ only' }, { value: 'structured', label: 'Structured only' }], '');
  const diffSel = select([{ value: '', label: 'Any difficulty' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], '');
  const countInp = h('input', { type: 'number', min: 1, max: 50, value: 10 });
  const shuffleChk = h('input', { type: 'checkbox', checked: true });
  const studentHdrChk = h('input', { type: 'checkbox', checked: true });
  const linesChk = h('input', { type: 'checkbox', checked: true });
  const keyChk = h('input', { type: 'checkbox', checked: true, onchange: () => { showKey = keyChk.checked; drawSheet(); } });

  const chapterBox = h('div', { class: 'check-list tall' });

  function syncChapterList() {
    const lvl = levelSel.value;
    const prev = new Set([...chapterBox.querySelectorAll('input:checked')].map((i) => i.value));
    clear(chapterBox);
    const list = bank.chapters.filter((c) => !lvl || (c.levels || []).includes(lvl));
    for (const c of list) {
      const cnt = bank.questions.filter((qq) => qq.chapter_code === c.code).length;
      chapterBox.append(h('label', { class: 'check' },
        h('input', { type: 'checkbox', value: c.code, checked: prev.has(c.code) }),
        `${c.code} · ${c.name}`,
        h('span', { class: 'muted small' }, ` (${cnt})`)));
    }
    if (!list.length) chapterBox.append(h('span', { class: 'muted small' }, 'No chapters match this level.'));
  }

  function matchingPool() {
    const codes = [...chapterBox.querySelectorAll('input:checked')].map((i) => i.value);
    return bank.questions.filter((qq) => {
      if (levelSel.value) {
        const ch = bank.chapters.find((c) => c.code === qq.chapter_code);
        if (qq.level !== levelSel.value && !(ch?.levels || []).includes(levelSel.value)) return false;
      }
      if (codes.length && !codes.includes(qq.chapter_code)) return false;
      if (typeSel.value && qq.type !== typeSel.value) return false;
      if (diffSel.value && Number(qq.difficulty) !== Number(diffSel.value)) return false;
      return true;
    });
  }

  function generate() {
    const pool = matchingPool();
    if (!pool.length) {
      toast('No questions match those filters.', 'err');
      return;
    }
    const ordered = shuffleChk.checked ? shuffle(pool) : pool;
    const n = Math.max(1, Math.min(50, Number(countInp.value) || 10));
    selected = ordered.slice(0, n);

    const codes = [...chapterBox.querySelectorAll('input:checked')].map((i) => i.value);
    if (!subInp.value.trim() && codes.length) {
      subInp.value = codes.map((c) => bank.chapters.find((x) => x.code === c)?.name || c).slice(0, 3).join(', ');
    }
    drawSheet();
  }

  function swapQuestion(index) {
    const used = new Set(selected.map((x) => x.id));
    const candidates = shuffle(matchingPool().filter((x) => !used.has(x.id)));
    if (!candidates.length) {
      toast('No other matching questions left to swap in.', 'warn');
      return;
    }
    selected[index] = candidates[0];
    drawSheet();
  }

  async function saveToPortal() {
    if (!isStaff || !selected.length) return;
    try {
      const [created] = await q(sb.from('tests').insert({
        title: titleInp.value.trim() || 'Generated Worksheet',
        description: subInp.value.trim() || null,
        level: levelSel.value || null,
        shuffle_questions: shuffleChk.checked,
        reveal_answers: 'after_due',
        created_by: session.user.id,
      }).select('id'));
      await q(sb.from('test_questions').insert(
        selected.map((qq, i) => ({ test_id: created.id, question_id: qq.id, position: i + 1 })),
      ));
      toast('Saved to Tests! Opening editor…');
      location.hash = `#/staff/tests/${created.id}`;
    } catch (e) { errorToast(e); }
  }

  const sheetBox = h('div');

  function drawSheet() {
    clear(sheetBox);
    if (!selected.length) {
      sheetBox.append(card(null, h('div', { class: 'empty' }, 'Choose topics above and click “Generate worksheet” to preview and print.')));
      return;
    }

    const totalMarks = selected.reduce((s, qq) => s + Number(qq.marks || 1), 0);
    const worksheetHeader = h('div', { class: 'ws-header' },
      h('div', { class: 'ws-title-row' },
        h('div',
          h('h2', { class: 'ws-title' }, titleInp.value.trim() || 'Physics Worksheet'),
          subInp.value.trim() ? h('div', { class: 'muted small' }, subInp.value.trim()) : null),
        h('div', { class: 'ws-meta' },
          levelSel.value ? badge(levelLabel(levelSel.value)) : null,
          badge(`${selected.length} question${selected.length === 1 ? '' : 's'}`),
          badge(`${fmtNum(totalMarks)} marks`))),
      studentHdrChk.checked ? h('div', { class: 'ws-student-fields' },
        h('span', 'Name: ___________________________'),
        h('span', 'Class: ______________'),
        h('span', 'Date: ______________')) : null,
    );

    const qNodes = selected.map((qq, i) => h('div', { class: 'ws-q' },
      h('div', { class: 'ws-q-bar no-print' },
        h('div', { class: 'q-row-meta' },
          qq.chapter_code ? badge(qq.chapter_code) : null,
          qq.difficulty ? badge(DIFFICULTY[qq.difficulty]) : null,
          qq.source_ref ? h('span', { class: 'muted small' }, qq.source_ref) : null),
        h('div', { class: 'row-actions' },
          flagQuestionButton(qq, { session, number: i + 1, context: 'generator', label: '⚑ Flag' }),
          h('button', { class: 'icon-btn', type: 'button', title: 'Move up', disabled: i === 0 || null, onclick: () => { [selected[i], selected[i - 1]] = [selected[i - 1], selected[i]]; drawSheet(); } }, '↑'),
          h('button', { class: 'icon-btn', type: 'button', title: 'Move down', disabled: i === selected.length - 1 || null, onclick: () => { [selected[i], selected[i + 1]] = [selected[i + 1], selected[i]]; drawSheet(); } }, '↓'),
          h('button', { class: 'btn ghost small', type: 'button', onclick: () => swapQuestion(i) }, 'Swap'),
          h('button', { class: 'icon-btn', type: 'button', title: 'Remove', onclick: () => { selected.splice(i, 1); drawSheet(); } }, '✕'))),
      renderQuestion(qq, { number: i + 1, showKey: false }),
      linesChk.checked && qq.type === 'structured'
        ? (qq.answer_layout
            ? h('div', { class: 'ws-layout pre small', html: inlineHtml(qq.answer_layout) })
            : h('div', { class: 'ws-lines' }, Array.from({ length: Math.min(8, Math.max(3, Math.ceil(Number(qq.marks || 2) * 1.5))) }, () => h('div', { class: 'ws-line' }))))
        : null,
    ));

    const keySection = showKey
      ? h('div', { class: 'ws-key-section' },
          h('h2', { class: 'ws-title' }, 'Teacher Answer Key & Mark Scheme'),
          selected.map((qq, i) => h('div', { class: 'ws-key-item' },
            h('div', { class: 'ws-key-head' },
              h('strong', `Q${i + 1}`),
              qq.chapter_code ? badge(qq.chapter_code) : null,
              h('span', { class: 'muted small' }, `${fmtNum(qq.marks || 1)} mark${Number(qq.marks) === 1 ? '' : 's'}`),
              qq.type === 'mcq' ? h('strong', { class: 'ws-key-ans' }, `Answer: ${qq.answer || '—'}`) : null),
            renderQuestion({ ...qq, stem: '' }, { showKey: true, schemeOpen: true }))))
      : null;

    sheetBox.append(h('div', { class: 'card ws-sheet' }, worksheetHeader, qNodes, keySection));
  }

  syncChapterList();

  add(root,
    pageHead('Topic-wise Worksheet & Test Generator',
      'Built for teachers: pick topics, filter by difficulty, customize print layout, and export a PDF worksheet + answer key.',
      h('button', { class: 'btn ghost no-print', type: 'button', onclick: () => window.print() }, 'Print / Save PDF'),
      isStaff && bank.source === 'supabase'
        ? h('button', { class: 'btn no-print', type: 'button', onclick: saveToPortal }, 'Save as Portal Test')
        : null),
    h('div', { class: 'card no-print' },
      h('div', { class: 'grid-2' },
        field('Worksheet title', titleInp),
        field('Subtitle / class (optional)', subInp)),
      h('div', { class: 'grid-3' },
        field('Level', levelSel),
        field('Question type', typeSel),
        field('Difficulty', diffSel)),
      field(h('span', 'Chapters / Topics ',
        h('button', { class: 'link small', type: 'button', onclick: () => { chapterBox.querySelectorAll('input').forEach((i) => { i.checked = true; }); } }, 'Select all'),
        ' · ',
        h('button', { class: 'link small', type: 'button', onclick: () => { chapterBox.querySelectorAll('input').forEach((i) => { i.checked = false; }); } }, 'Clear')),
      chapterBox),
      h('div', { class: 'grid-3' },
        field('Number of questions', countInp),
        h('div', { class: 'stack small-gap', style: { justifyContent: 'center' } },
          h('label', { class: 'check' }, shuffleChk, 'Shuffle question order'),
          h('label', { class: 'check' }, studentHdrChk, 'Student Name / Date header')),
        h('div', { class: 'stack small-gap', style: { justifyContent: 'center' } },
          h('label', { class: 'check' }, linesChk, 'Ruled lines for structured Qs'),
          h('label', { class: 'check' }, keyChk, 'Include Teacher Answer Key'))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: generate }, 'Generate worksheet'),
        bank.source === 'builtin'
          ? h('span', { class: 'muted small' }, 'Using built-in topic bank (log in as teacher/admin or run migration 0004 for your full uploaded bank).')
          : null)),
    sheetBox,
  );

  // Auto-generate an initial sample worksheet so teachers see the layout immediately.
  generate();
}
