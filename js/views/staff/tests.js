import { sb, q } from '../../supa.js';
import { REPORT_RELEASE_OPTS, REPORT_DETAIL_OPTS, SOLUTIONS_OPTS } from '../../report.js';
import { h, clear, card, pageHead, table, modal, field, select, formData, errorToast, levelLabel, levelOptions, fmtDate, debounce, add } from '../../ui.js';

export const REVEAL_OPTS = SOLUTIONS_OPTS;

export function testSettingsFields(t = {}) {
  return [
    field('Title', h('input', { name: 'title', required: true, value: t.title || '', placeholder: 'e.g. Forces & Motion quiz' })),
    field('Instructions (optional)', h('textarea', { name: 'description', rows: 2, value: t.description || '' })),
    h('div', { class: 'grid-3' },
      field('Level', select(levelOptions(), t.level || '', { name: 'level' })),
      field('Time limit (minutes)', h('input', { name: 'time_limit_minutes', type: 'number', min: 1, value: t.time_limit_minutes ?? '', placeholder: 'No limit' })),
      field('Shuffle', h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'shuffle_questions', checked: t.shuffle_questions ?? true }), 'Shuffle question order'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'shuffle_choices', checked: t.shuffle_choices ?? true }), 'Shuffle answer choices'))),
    h('div', { class: 'grid-3' },
      field('Student sees score & report', select(REPORT_RELEASE_OPTS, t.report_release || 'after_submit', { name: 'report_release' })),
      field('Report shows', select(REPORT_DETAIL_OPTS, t.report_detail || 'full', { name: 'report_detail' })),
      field('Solved paper (answers & mark scheme)', select(SOLUTIONS_OPTS, t.reveal_answers || 'after_due', { name: 'reveal_answers' }))),
    h('p', { class: 'muted small' }, 'Each student gets their own order, the same every time they reopen the test. Choices tied to a diagram (labels A–D drawn in the figure, "Graph A", picture choices) or to an order (ranges, "both A and B") are never shuffled. '
      + 'Marking always uses the real answer. '),
    h('p', { class: 'muted small' }, '"When I release" waits for you to press Release results on the assignment. Solutions also show the full report. '
      + 'With more than one attempt allowed, solutions never show while a student still has an attempt left.'),
  ];
}

export function readTestSettings(form) {
  const d = formData(form);
  return {
    title: d.title.trim(), description: d.description || null, level: d.level || null,
    time_limit_minutes: d.time_limit_minutes ? Number(d.time_limit_minutes) : null,
    reveal_answers: d.reveal_answers, report_release: d.report_release || 'after_submit', report_detail: d.report_detail || 'full',
    shuffle_questions: d.shuffle_questions, shuffle_choices: d.shuffle_choices,
  };
}

export default async function tests(root, { session }) {
  const rows = await q(sb.from('tests')
    .select('*, test_questions(count), assignments(count), owner:profiles!tests_created_by_fkey(full_name)')
    .order('created_at', { ascending: false }));
  const box = h('div');
  const draw = (t = '') => {
    const lc = t.toLowerCase();
    clear(box).append(table([
      { label: 'Test', render: (r) => h('div', h('strong', r.title), r.description ? h('div', { class: 'muted small' }, r.description.slice(0, 80)) : null) },
      { label: 'Level', render: (r) => levelLabel(r.level) },
      { label: 'Questions', render: (r) => r.test_questions?.[0]?.count ?? 0 },
      { label: 'Assigned', render: (r) => `${r.assignments?.[0]?.count ?? 0}×` },
      { label: 'Time', render: (r) => (r.time_limit_minutes ? `${r.time_limit_minutes} min` : '—') },
      { label: 'By', render: (r) => r.owner?.full_name || '—' },
      { label: 'Created', render: (r) => fmtDate(r.created_at, false) },
    ], rows.filter((r) => !lc || r.title.toLowerCase().includes(lc)), { empty: 'No tests yet. Create one and add questions from the bank.', onRow: (r) => { location.hash = `#/staff/tests/${r.id}`; } }));
  };

  function newTest() {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const [t] = await q(sb.from('tests').insert({ ...readTestSettings(form), created_by: session.user.id }).select('id'));
        m.close();
        location.hash = `#/staff/tests/${t.id}`;
      } catch (err) { errorToast(err); }
    } }, ...testSettingsFields(), h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Create and add questions')));
    const m = modal('New test', form, { wide: true });
  }

  add(root, 
    pageHead('Tests', 'Build quizzes and tests from the question bank, then assign them to classes or students.',
      h('button', { class: 'btn', onclick: newTest }, '+ New test')),
    card(null, h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: 'Search tests', oninput: debounce((e) => draw(e.target.value)) })), box));
  draw();
}
