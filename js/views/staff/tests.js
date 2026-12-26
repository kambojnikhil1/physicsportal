import { sb, q } from '../../supa.js';
import { REPORT_RELEASE_OPTS, REPORT_DETAIL_OPTS, SOLUTIONS_OPTS } from '../../report.js';
import { questions, total, store, mark } from '../../paper/model.js';
import { h, clear, card, pageHead, modal, field, select, formData, errorToast, confirmBox, levelLabel, levelOptions, fmtDate, debounce, add } from '../../ui.js';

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

// Everything a teacher gives to students, in one list: online tests (database)
// and papers to print (kept in this browser by the paper maker, js/views/paper.js).
let show = 'all';
export default async function tests(root, { session }) {
  const mine = store(session.user.id);
  const online = (await q(sb.from('tests')
    .select('*, test_questions(count), assignments(count), owner:profiles!tests_created_by_fkey(full_name)')
    .order('created_at', { ascending: false }))).map((t) => ({ kind: 'online', t, title: t.title, at: +new Date(t.created_at), n: t.test_questions?.[0]?.count ?? 0, given: t.assignments?.[0]?.count ?? 0 }));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const box = h('div'); const seg = h('div', { class: 'px-seg small' });
  let text = '';

  function prints() {
    const saved = mine.papers(); const d = mine.draft();
    const row = (p, draft) => ({ kind: 'print', p, draft, title: p.name || p.info?.title || 'Question paper', at: Number(p.updated) || 0, n: questions(p).length, marks: total(p) });
    return [...(d?.items?.length && d.seed !== mark(d) && !saved.some((x) => x.id === d.id) ? [row(d, true)] : []), ...saved.map((p) => row(p))];
  }
  function draw() {
    const all = [...online, ...prints()].sort((a, b) => Number(!!b.draft) - Number(!!a.draft) || b.at - a.at);
    const count = (k) => all.filter((r) => k === 'all' || r.kind === k).length;
    clear(seg).append(...[['all', 'All'], ['online', '💻 Online tests'], ['print', '🖨 Papers to print']].map(([k, l]) => h('button', { type: 'button', class: show === k ? 'on' : '', 'aria-pressed': String(show === k), onclick: () => { show = k; draw(); } }, `${l} (${count(k)})`)));
    const list = all.filter((r) => (show === 'all' || r.kind === show) && r.title.toLowerCase().includes(text.trim().toLowerCase()));
    clear(box).append(list.length ? h('div', { class: 'tp-grid' }, list.map((r) => (r.kind === 'online' ? onlineCard(r) : printCard(r))))
      : h('div', { class: 'empty' }, all.length ? 'Nothing matches.' : 'Nothing here yet. Start with a paper to print or an online test.'));
  }
  const face = (r, href, facts, ...actions) => h('article', { class: `tp-card ${r.kind}` },
    h('a', { class: 'tp-main', href }, h('span', { class: 'tp-kind' }, r.kind === 'online' ? '💻 Online test' : r.draft ? '🖨 Paper, not saved yet' : '🖨 Paper to print'), h('strong', r.title), h('span', { class: 'muted small' }, facts.filter(Boolean).join(' · '))),
    h('div', { class: 'tp-actions' }, actions));
  function onlineCard(r) {
    const { t } = r; const href = `#/staff/tests/${t.id}`;
    return face(r, href, [plural(r.n, 'question'), t.level ? levelLabel(t.level) : null, t.time_limit_minutes ? `${t.time_limit_minutes} min` : null, t.created_by !== session.user.id ? `by ${t.owner?.full_name || '—'}` : null, fmtDate(t.created_at, false)],
      h('span', { class: `badge ${r.given ? 'good' : ''}` }, r.given ? `Assigned ${r.given}×` : 'Not assigned'), h('span', { class: 'grow' }),
      r.n ? h('a', { class: 'btn ghost small', href: `#/worksheet?test=${t.id}`, title: 'Open these questions in the paper maker' }, 'Print / Word') : null,
      r.n ? h('button', { type: 'button', class: 'btn small', onclick: async () => { try { const { assignDialog } = await import('./test-edit.js'); await assignDialog(t, () => { r.given += 1; draw(); }, session); } catch (e) { errorToast(e); } } }, 'Assign')
        : h('a', { class: 'btn small', href }, 'Add questions'));
  }
  function printCard(r) {
    const href = r.draft ? '#/worksheet' : `#/worksheet?open=${encodeURIComponent(r.p.id)}`;
    return face(r, href, [plural(r.n, 'question'), plural(r.marks, 'mark'), fmtDate(r.at, false)],
      h('span', { class: 'badge' }, 'In this browser'), h('span', { class: 'grow' }),
      r.draft ? null : h('button', { type: 'button', class: 'btn ghost small danger-text', onclick: async () => { if (await confirmBox(`Delete “${r.title}”?`, { okText: 'Delete', danger: true })) { try { mine.remove(r.p.id); draw(); } catch (e) { errorToast(e); } } } }, 'Delete'),
      h('a', { class: 'btn small', href }, r.draft ? 'Continue' : 'Open'));
  }

  function newTest() {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const [t] = await q(sb.from('tests').insert({ ...readTestSettings(form), created_by: session.user.id }).select('id'));
        m.close();
        location.hash = `#/staff/tests/${t.id}`;
      } catch (err) { errorToast(err); }
    } }, ...testSettingsFields(), h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Create and add questions')));
    const m = modal('New online test', form, { wide: true });
  }

  add(root,
    pageHead('Tests & papers', 'Choose questions once, then use them both ways: print the paper, or give it online and let the portal mark it.',
      h('a', { class: 'btn ghost', href: '#/worksheet?new=1' }, '+ Paper to print'), h('button', { class: 'btn', onclick: newTest }, '+ Online test')),
    card(null, h('div', { class: 'filters' }, seg, h('input', { type: 'search', placeholder: 'Search by name', 'aria-label': 'Search by name', oninput: debounce((e) => { text = e.target.value; draw(); }) })), box));
  draw();
}
