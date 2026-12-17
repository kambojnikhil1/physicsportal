import { sb, q } from '../../supa.js';
import {
  h, clear, card, pageHead, table, modal, field, select, formData, toast, errorToast, confirmBox,
  levelLabel, levelOptions, debounce, badge, DIFFICULTY, add } from '../../ui.js';
import { renderQuestion } from '../../render.js';
import { loadLookups, invalidateLookups, questionEditor } from './questions.js';

export default async function papers(root, { session }) {
  const admin = session.profile.role === 'admin';
  let look = await loadLookups();
  let rows = [];
  let counts = {};
  const listBox = h('div');
  let text = '';

  async function load() {
    look = await loadLookups(true);
    rows = await q(sb.from('papers').select('*, questions(count)').order('year', { ascending: false, nullsFirst: false }).order('code'));
    counts = {};
    for (const r of rows) counts[r.id] = r.questions?.[0]?.count || 0;
    draw();
  }

  function draw() {
    const lc = text.toLowerCase();
    clear(listBox).append(table([
      { label: 'Paper', render: (p) => h('div', h('strong', p.code), p.title ? h('div', { class: 'muted small' }, p.title) : null) },
      { label: 'Year', key: 'year' },
      { label: 'Session', key: 'session' },
      { label: 'Level', render: (p) => levelLabel(p.level) },
      { label: 'Questions', render: (p) => counts[p.id] || 0 },
    ], rows.filter((p) => !lc || `${p.code} ${p.title} ${p.year}`.toLowerCase().includes(lc)), { empty: 'No papers yet. Import the bank or add a paper.', onRow: openPaper }));
  }

  function editPaper(p = null) {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      const row = {
        code: d.code.trim(), title: d.title.trim(), syllabus_code: d.syllabus_code || null, paper_number: d.paper_number || null,
        variant: d.variant || null, year: d.year ? Number(d.year) : null, session: d.session || null, level: d.level || null,
        total_marks: d.total_marks ? Number(d.total_marks) : null, notes: d.notes || null,
      };
      try {
        if (p) await q(sb.from('papers').update(row).eq('id', p.id)); else await q(sb.from('papers').insert(row));
        invalidateLookups();
        toast('Saved'); m.close(); load();
      } catch (err) { errorToast(err); }
    } },
    h('div', { class: 'grid-2' },
      field('Code', h('input', { name: 'code', required: true, value: p?.code || '', placeholder: 'e.g. 0625/21/M/J/25 or “Sec3 Unit Test 1”' })),
      field('Title', h('input', { name: 'title', value: p?.title || '' }))),
    h('div', { class: 'grid-3' },
      field('Syllabus', h('input', { name: 'syllabus_code', value: p?.syllabus_code || '', placeholder: '0625 / 9702' })),
      field('Paper no.', h('input', { name: 'paper_number', value: p?.paper_number || '' })),
      field('Variant', h('input', { name: 'variant', value: p?.variant || '' }))),
    h('div', { class: 'grid-3' },
      field('Year', h('input', { name: 'year', type: 'number', value: p?.year ?? '' })),
      field('Session', select(['', 'Feb/Mar', 'May/June', 'Oct/Nov', 'School'], p?.session || '', { name: 'session' })),
      field('Level', select(levelOptions(), p?.level || '', { name: 'level' }))),
    field('Total marks', h('input', { name: 'total_marks', type: 'number', value: p?.total_marks ?? '' })),
    field('Notes', h('textarea', { name: 'notes', rows: 2, value: p?.notes || '' })),
    h('div', { class: 'actions split' },
      p ? h('button', { class: 'btn ghost danger-text', type: 'button', onclick: () => delPaper(p) }, 'Delete paper') : h('span'),
      h('button', { class: 'btn', type: 'submit' }, p ? 'Save' : 'Create paper')));
    const m = modal(p ? `Edit ${p.code}` : 'New paper', form, { wide: true });
  }

  async function delPaper(p) {
    if (!(await confirmBox(`Delete paper ${p.code}? Its questions stay in the bank, unlinked from the paper.`, { danger: true, okText: 'Delete' }))) return;
    try { await q(sb.from('papers').delete().eq('id', p.id)); invalidateLookups(); toast('Deleted'); document.querySelector('.modal-back')?.remove(); load(); } catch (e) { errorToast(e); }
  }

  async function openPaper(p) {
    const body = h('div', { class: 'stack' }, h('div', { class: 'loading' }, 'Loading…'));
    const m = modal(p.code, body, { wide: true });
    const refill = async () => {
      const qs = await q(sb.from('questions').select('*').eq('paper_id', p.id).order('question_number'));
      clear(body).append(
        h('p', { class: 'muted' }, [p.title, p.session, p.year, levelLabel(p.level)].filter((x) => x && x !== '—').join(' · ')),
        admin ? h('div', { class: 'actions' },
          h('button', { class: 'btn ghost', onclick: () => { m.close(); editPaper(p); } }, 'Edit paper details'),
          h('button', { class: 'btn', onclick: () => questionEditor(null, look, refill, p.id) }, '+ Add question to this paper')) : null,
        qs.length ? qs.map((qq) => h('div', { class: 'paper-q' },
          h('div', { class: 'q-row-meta' }, badge(qq.chapter_code || '—'), qq.difficulty ? badge(DIFFICULTY[qq.difficulty]) : null, qq.is_active ? null : badge('Hidden', 'bad'),
            admin ? h('button', { class: 'btn ghost small', onclick: () => questionEditor(qq, look, refill) }, 'Edit') : null),
          renderQuestion(qq, { number: qq.question_number, showKey: true }))) : h('div', { class: 'empty' }, 'No questions in this paper yet.'));
    };
    refill().catch(errorToast);
  }

  add(root, 
    pageHead('Question papers', admin ? 'Past papers and your own papers. Open one to see, add or edit its questions.' : 'Past papers in the bank.',
      admin ? h('button', { class: 'btn', onclick: () => editPaper() }, '+ New paper') : null),
    card(null, h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: 'Search papers', oninput: debounce((e) => { text = e.target.value; draw(); }) })), listBox));
  await load();
}
