import { sb, q } from '../../supa.js';
import {
  h, clear, card, pageHead, table, modal, field, select, toast, errorToast, confirmBox, badge,
  levelLabel, fmtDate, fmtNum, toLocalInput, fromLocalInput, DIFFICULTY, add, cohortBadge } from '../../ui.js';
import { renderQuestion, snippet } from '../../render.js';
import { loadLookups, questionBrowser } from './questions.js';
import { testSettingsFields, readTestSettings, REVEAL_OPTS } from './tests.js';
import { REPORT_RELEASE_OPTS, optLabel, lcFirst } from '../../report.js';

export default async function testEdit(root, { params, session }) {
  const id = params.id;
  const admin = session.profile.role === 'admin';
  const [test, look] = await Promise.all([
    q(sb.from('tests').select('*, owner:profiles!tests_created_by_fkey(full_name)').eq('id', id).maybeSingle()),
    loadLookups(),
  ]);
  if (!test) { add(root, pageHead('Test not found')); return; }
  const canEdit = admin || test.created_by === session.user.id;

  let items = [];       // [{question_id, position, marks, question}]
  const itemsBox = h('div');
  const totalBox = h('span', { class: 'muted' });
  const assignBox = h('div');

  async function loadItems() {
    const rows = await q(sb.from('test_questions')
      .select('question_id, position, marks, question:questions(id, source_ref, type, stem, options, answer, marks, chapter_code, difficulty, images, mark_scheme, shuffle_choices, dup_key)')
      .eq('test_id', id).order('position'));
    items = rows;
    drawItems();
  }

  // Same question twice: same id, or the same question reprinted in another paper (same dup_key).
  const sameAs = (a, b) => a.id === b.id || (!!a.dup_key && a.dup_key === b.dup_key);
  function drawItems() {
    const total = items.reduce((s, it) => s + Number(it.marks ?? it.question.marks ?? 0), 0);
    totalBox.textContent = `${items.length} question${items.length === 1 ? '' : 's'} · ${fmtNum(total)} marks`;
    clear(itemsBox).append(items.length ? h('ol', { class: 'test-items' }, items.map((it, i) => h('li', { class: 'test-item' },
      h('div', { class: 'ti-main', onclick: () => modal('Question', renderQuestion({ ...it.question, marks: it.marks ?? it.question.marks }, { showKey: true, schemeOpen: true }), { wide: true }) },
        h('div', { class: 'q-row-meta' },
          badge(it.question.type === 'mcq' ? 'MCQ' : 'Structured', it.question.type === 'mcq' ? 'info' : 'warn'),
          it.question.chapter_code ? badge(it.question.chapter_code) : null,
          it.question.difficulty ? badge(DIFFICULTY[it.question.difficulty]) : null,
          (() => { const k = items.findIndex((o) => sameAs(o.question, it.question)); return k < i ? badge(`Same as Q${k + 1}: remove one`, 'bad') : null; })(),
          h('span', { class: 'muted small' }, it.question.source_ref || '')),
        h('div', { class: 'q-row-text' }, snippet(it.question.stem, 160))),
      h('div', { class: 'ti-side' },
        h('label', { class: 'mini' }, 'Marks', h('input', { type: 'number', min: 0, step: '0.5', value: it.marks ?? it.question.marks, disabled: !canEdit || null, onchange: async (e) => {
          try { await q(sb.from('test_questions').update({ marks: Number(e.target.value) }).eq('test_id', id).eq('question_id', it.question_id)); it.marks = Number(e.target.value); drawItems(); } catch (err) { errorToast(err); }
        } })),
        canEdit ? h('div', { class: 'row-actions' },
          h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0 || null, onclick: () => move(i, -1) }, '↑'),
          h('button', { class: 'icon-btn', title: 'Move down', disabled: i === items.length - 1 || null, onclick: () => move(i, 1) }, '↓'),
          h('button', { class: 'icon-btn', title: 'Remove', onclick: () => remove(it) }, '✕')) : null)))) : h('div', { class: 'empty' }, canEdit ? 'No questions yet. Add some from the bank below.' : 'No questions.'));
  }

  async function renumber() {
    await Promise.all(items.map((it, i) => (it.position === i + 1 ? null
      : q(sb.from('test_questions').update({ position: i + 1 }).eq('test_id', id).eq('question_id', it.question_id)).then(() => { it.position = i + 1; }))));
  }
  async function move(i, d) {
    [items[i], items[i + d]] = [items[i + d], items[i]];
    drawItems();
    try { await renumber(); } catch (e) { errorToast(e); }
  }
  async function remove(it) {
    try {
      await q(sb.from('test_questions').delete().eq('test_id', id).eq('question_id', it.question_id));
      items = items.filter((x) => x !== it); drawItems(); await renumber(); browserPicked.delete(it.question_id);
    } catch (e) { errorToast(e); }
  }
  async function addQuestion(question) {
    if (items.some((it) => it.question_id === question.id)) return;
    const twin = items.find((it) => sameAs(it.question, question));
    if (twin) { toast(`This is the same question as ${twin.question.source_ref || `Q${items.indexOf(twin) + 1}`}, already in this test.`, 'err'); return; }
    try {
      await q(sb.from('test_questions').insert({ test_id: id, question_id: question.id, position: items.length + 1 }));
      items.push({ question_id: question.id, position: items.length + 1, marks: null, question });
      browserPicked.add(question.id); drawItems();
    } catch (e) { errorToast(e); }
  }

  // Random set from chapters
  function addRandom() {
    const chosen = h('div', { class: 'check-list tall' }, look.chapters.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: c.code }), `${c.code} ${c.name}`)));
    const n = h('input', { type: 'number', min: 1, max: 60, value: 10 });
    const type = select([{ value: 'mcq', label: 'MCQ only' }, { value: 'structured', label: 'Structured only' }, { value: '', label: 'Any' }], 'mcq');
    const diff = select([{ value: '', label: 'Any difficulty' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], '');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const codes = [...chosen.querySelectorAll('input:checked')].map((i) => i.value);
      const matching = () => {
        let qry = sb.from('questions').select('id, source_ref, type, stem, options, answer, marks, chapter_code, difficulty, images, mark_scheme, shuffle_choices, dup_key').eq('is_active', true).order('id');
        if (codes.length) qry = qry.in('chapter_code', codes);
        if (type.value) qry = qry.eq('type', type.value);
        if (diff.value) qry = qry.eq('difficulty', Number(diff.value));
        return qry;
      };
      try {
        // The server returns at most 1000 rows at a time, so read the whole bank page by page.
        const found = [];
        for (let from = 0; ; from += 1000) {
          const rows = await q(matching().range(from, from + 999));
          found.push(...rows);
          if (rows.length < 1000) break;
        }
        const pool = found.filter((x) => !items.some((it) => sameAs(it.question, x)));
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        // Never the same question twice (a question reprinted in another paper counts as the same).
        const pick = [];
        for (const x of pool) { if (pick.length >= Number(n.value)) break; if (!pick.some((y) => sameAs(y, x))) pick.push(x); }
        if (!pick.length) return toast('No questions match those choices', 'err');
        await q(sb.from('test_questions').insert(pick.map((x, i) => ({ test_id: id, question_id: x.id, position: items.length + i + 1 }))));
        pick.forEach((x) => { items.push({ question_id: x.id, position: items.length + 1, marks: null, question: x }); browserPicked.add(x.id); });
        drawItems(); toast(`Added ${pick.length} questions`); m.close();
      } catch (err) { errorToast(err); }
    } },
    h('div', { class: 'grid-3' }, field('How many', n), field('Type', type), field('Difficulty', diff)),
    field('From chapters (none ticked = all)', chosen),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Add random questions')));
    const m = modal('Add random questions', form, { wide: true });
  }

  // ---------- Assignments ----------
  async function loadAssign() {
    const rows = await q(sb.from('assignments')
      .select('*, batch:batches(name), student:profiles!assignments_student_id_fkey(full_name), attempts(count)')
      .eq('test_id', id).order('created_at', { ascending: false }));
    clear(assignBox).append(table([
      { label: 'Assigned to', render: (a) => a.batch?.name || a.student?.full_name || '—' },
      { label: 'Opens', render: (a) => fmtDate(a.open_at) },
      { label: 'Due', render: (a) => fmtDate(a.due_at) },
      { label: 'Attempts allowed', key: 'max_attempts' },
      { label: 'Attempts made', render: (a) => a.attempts?.[0]?.count ?? 0 },
      { label: '', class: 'right', render: (a) => h('a', { class: 'btn ghost small', href: `#/staff/assignments/${a.id}` }, 'Results') },
    ], rows, { empty: 'Not assigned yet.' }));
  }

  add(root, 
    pageHead(test.title, [levelLabel(test.level), test.time_limit_minutes ? `${test.time_limit_minutes} min` : 'No time limit',
      `Report: ${lcFirst(optLabel(REPORT_RELEASE_OPTS, test.report_release || 'after_submit'))}${test.report_detail === 'score_only' ? ' (score only)' : ''}`,
      `Solutions: ${lcFirst(optLabel(REVEAL_OPTS, test.reveal_answers))}`, `by ${test.owner?.full_name || '—'}`].join(' · '),
    h('a', { class: 'btn ghost', href: '#/staff/tests' }, '← All'),
    h('button', { class: 'btn ghost', onclick: () => previewAll() }, 'Preview'),
    h('a', { class: 'btn ghost', href: `#/worksheet?test=${id}`, title: 'Open these questions in the paper maker' }, '🖨 Print / Word'),
    canEdit ? h('button', { class: 'btn ghost', onclick: () => editSettings() }, 'Settings') : null,
    h('button', { class: 'btn', onclick: () => assignDialog(test, () => loadAssign(), session) }, 'Assign')),
    card(h('span', 'Questions ', totalBox), itemsBox),
    card('Assigned to', assignBox));

  const browserPicked = new Set();
  if (canEdit) {
    const browser = questionBrowser(look, { admin, pickedIds: browserPicked, onPick: addQuestion, onOpen: (row) => modal('Question', renderQuestion(row, { showKey: true, schemeOpen: true }), { wide: true }) });
    add(root, card(h('span', 'Add from the question bank ', h('button', { class: 'btn ghost small', onclick: addRandom }, 'Add random set…')), browser.el));
  } else {
    add(root, h('p', { class: 'muted small' }, 'Only the person who made this test (or an admin) can change its questions. You can still assign it.'));
  }

  await loadItems();
  items.forEach((it) => browserPicked.add(it.question_id));
  await loadAssign();

  function previewAll() {
    modal(`Preview: ${test.title}`, h('div', { class: 'stack' }, items.map((it, i) => renderQuestion({ ...it.question, marks: it.marks ?? it.question.marks }, { number: i + 1 }))), { wide: true });
  }

  function editSettings() {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try { await q(sb.from('tests').update(readTestSettings(form)).eq('id', id)); toast('Saved'); m.close(); location.reload(); } catch (err) { errorToast(err); }
    } }, ...testSettingsFields(test),
    h('div', { class: 'actions split' },
      h('button', { class: 'btn ghost danger-text', type: 'button', onclick: async () => {
        if (!(await confirmBox('Delete this test? All its assignments and student attempts are deleted too.', { danger: true, okText: 'Delete test' }))) return;
        try { await q(sb.from('tests').delete().eq('id', id)); toast('Test deleted'); m.close(); location.hash = '#/staff/tests'; } catch (err) { errorToast(err); }
      } }, 'Delete test'),
      h('button', { class: 'btn', type: 'submit' }, 'Save')));
    const m = modal('Test settings', form, { wide: true });
  }
}

// Assign a test to classes and/or individual students. Exported for the retest flow.
export async function assignDialog(test, onDone, session, preset = {}) {
  const [batches, students] = await Promise.all([
    q(sb.from('batches').select('*').eq('archived', false).order('name')),
    q(sb.from('profiles').select('id, full_name, student_code').eq('role', 'student').eq('is_active', true).order('full_name')),
  ]);
  const now = new Date();
  const due = new Date(now.getTime() + 7 * 864e5); due.setHours(23, 59, 0, 0);
  const bList = h('div', { class: 'check-list' }, batches.map((b) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: b.id }), `${b.name} · ${levelLabel(b.level)} `, cohortBadge(b.cohort))));
  if (!batches.length) bList.append(h('span', { class: 'muted small' }, 'No classes available.'));
  const sList = h('div', { class: 'check-list tall' }, students.map((s) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: s.id, checked: preset.studentId === s.id }), s.full_name, s.student_code ? h('span', { class: 'muted small' }, ` ${s.student_code}`) : null)));
  const openAt = h('input', { type: 'datetime-local', value: toLocalInput(now) });
  const dueAt = h('input', { type: 'datetime-local', value: toLocalInput(preset.dueAt || due) });
  const maxA = h('input', { type: 'number', min: 1, value: preset.maxAttempts || 1 });
  const note = h('input', { placeholder: 'Optional note to students', value: preset.note || '' });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    const bIds = [...bList.querySelectorAll('input:checked')].map((i) => i.value);
    const sIds = [...sList.querySelectorAll('input:checked')].map((i) => i.value);
    if (!bIds.length && !sIds.length) return toast('Choose at least one class or student', 'err');
    const base = { test_id: test.id, open_at: fromLocalInput(openAt.value) || new Date().toISOString(), due_at: fromLocalInput(dueAt.value), max_attempts: Number(maxA.value) || 1, note: note.value || null, assigned_by: session.user.id };
    try {
      await q(sb.from('assignments').insert([...bIds.map((b) => ({ ...base, batch_id: b })), ...sIds.map((s) => ({ ...base, student_id: s }))]));
      toast('Test assigned'); m.close(); onDone?.();
    } catch (err) { errorToast(err); }
  } },
  h('div', { class: 'grid-2' }, field('Classes', bList), field('Or individual students', sList)),
  h('div', { class: 'grid-3' }, field('Opens', openAt), field('Deadline', dueAt, 'Leave empty for no deadline'), field('Attempts allowed', maxA)),
  field('Note', note),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Assign')));
  const m = modal(`Assign “${test.title}”`, form, { wide: true });
}
