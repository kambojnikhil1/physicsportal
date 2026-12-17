// Worksheet generator (#/worksheet): topic-wise question sheets from the bank,
// printable or saved as PDF from the browser's print dialog.
//   Teachers / admin : up to 100 questions, MCQ + written mix, answer key and
//                      mark schemes (worksheet_questions, staff only).
//   Everyone else    : up to 20 questions, no answer key (guest_questions,
//                      rate limited). An answer key for any topic on demand
//                      would hand the whole bank's answers to anyone, so it
//                      needs a teacher login.
import { rpc } from '../supa.js';
import { h, add, clear, errorToast, toast, select } from '../ui.js';
import { LEVELS, PORTAL_NAME } from '../config.js';
import { renderQuestion, inlineHtml } from '../render.js';
import { printDocs } from '../report.js';

const blockName = (b) => String(b || 'Other').replace(/^Block \d+:\s*/, '');
const DIFF = { '': 'Any difficulty', 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export default async function worksheet(root, { session }) {
  const role = session?.profile?.role;
  const staff = role === 'admin' || role === 'teacher';
  const st = { title: '', kind: 'mcq', levels: [], chapters: [], years: [], diff: '', count: staff ? 20 : 10, order: 'random',
    key: staff, schemes: staff, source: true, lines: true, nameLine: true };
  let cat; let sheet = []; let removed = [];

  const loadCat = () => rpc(staff ? 'worksheet_catalog' : 'guest_catalog', { p_levels: st.levels });
  try { cat = await loadCat(); } catch (e) {
    add(root, h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🛠️'), h('h2', 'The worksheet maker is almost ready'),
      h('p', { class: 'muted' }, /worksheet_|guest_|schema cache|Could not find|permission denied/i.test(e.message) ? 'It switches on once the site owner runs the latest database update (SQL 0019).' : e.message)));
    return;
  }
  const maxN = staff ? 100 : (cat.per_call || 20);

  const form = h('section', { class: 'card ws-form' });
  const out = h('section', { class: 'ws-out' });
  add(root,
    h('div', { class: 'page-head' }, h('div', h('h1', '📄 Worksheet generator'),
      h('p', { class: 'muted' }, staff ? 'Pick topics, build a sheet of past paper questions, then print it or save it as a PDF, with an answer key and mark schemes.'
        : 'Make a topic-wise question sheet to print or save as a PDF. Teachers: log in to add an answer key and mark schemes.'))),
    !staff && !role ? h('div', { class: 'px-guest-nudge' }, h('span', '👩‍🏫 Teacher? Log in for bigger sheets (up to 100 questions), MCQ + written mixes and answer keys.'), h('a', { class: 'btn small', href: '#/login' }, 'Teacher log in')) : null,
    h('div', { class: 'ws-layout' }, form, out));

  function drawForm() {
    const hasKind = (x) => (st.kind === 'mcq' ? x.mcq : st.kind === 'written' ? x.written : x.mcq + x.written) > 0;
    const groups = new Map();
    (cat.chapters || []).filter(hasKind).forEach((c) => { const b = c.course === 'IGCSE' ? blockName(c.block) : (c.block || c.course); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(c); });
    const sel = new Set(st.chapters);
    const years = [...new Set((cat.papers || []).filter(hasKind).map((p) => p.year).filter(Boolean))].sort((a, b) => b - a);
    const ys = new Set(st.years);
    const chip = (label, on, fn, title) => h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), title, onclick: fn }, label);
    const check = (k, label) => h('label', { class: 'ws-check' }, h('input', { type: 'checkbox', checked: st[k] || null, onchange: (e) => { st[k] = e.target.checked; if (sheet.length) drawSheet(); } }), label);
    const kinds = [['mcq', '🔘 MCQ'], ['written', '✍️ Written'], ...(staff ? [['mix', '🔀 Mix']] : [])];
    clear(form).append(
      h('h2', { class: 'card-title' }, '1 · Choose questions'),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Title'), h('input', { value: st.title, maxlength: 120, placeholder: 'e.g. Forces and motion: revision sheet', oninput: (e) => { st.title = e.target.value; if (sheet.length) drawSheet(); } })),
      h('div', { class: 'ws-row' }, h('span', { class: 'px-label' }, 'Type'),
        h('div', { class: 'px-seg small', role: 'tablist' }, kinds.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.kind === k), class: st.kind === k ? 'on' : '', onclick: () => { st.kind = k; drawForm(); } }, l)))),
      h('div', { class: 'ws-row' }, h('span', { class: 'px-label' }, 'Level'),
        h('div', { class: 'px-chips' }, chip('All', !st.levels.length, () => setLevels([])),
          LEVELS.map((l) => chip(l.label, st.levels.includes(l.value), () => { const s = new Set(st.levels); s.has(l.value) ? s.delete(l.value) : s.add(l.value); setLevels([...s]); })))),
      h('div', { class: 'ws-row col' }, h('span', { class: 'px-label' }, 'Topics ', h('small', { class: 'muted' }, sel.size ? `${sel.size} picked` : 'none picked = all')),
        h('div', { class: 'ws-topics' }, [...groups].map(([b, list]) => h('div', { class: 'ws-block' }, h('div', { class: 'px-block-name' }, b),
          h('div', { class: 'px-chips' }, list.map((c) => chip(`${c.code} ${c.name}`, sel.has(c.code), () => { sel.has(c.code) ? sel.delete(c.code) : sel.add(c.code); st.chapters = [...sel]; drawForm(); },
            `${st.kind === 'written' ? c.written : st.kind === 'mcq' ? c.mcq : c.mcq + c.written} questions`))))))),
      years.length ? h('div', { class: 'ws-row' }, h('span', { class: 'px-label' }, 'Years'),
        h('div', { class: 'px-chips' }, chip('Any', !ys.size, () => { st.years = []; drawForm(); }), years.map((y) => chip(String(y), ys.has(y), () => { ys.has(y) ? ys.delete(y) : ys.add(y); st.years = [...ys]; drawForm(); })))) : null,
      h('div', { class: 'px-options' },
        h('label', { class: 'px-opt' }, h('span', 'Difficulty'), select(Object.entries(DIFF).map(([value, label]) => ({ value, label })), st.diff, { onchange: (e) => { st.diff = e.target.value; } })),
        h('label', { class: 'px-opt' }, h('span', 'How many'), select([5, 10, 15, 20, 30, 40, 60, 100].filter((n) => n <= maxN).map((n) => ({ value: n, label: String(n) })), Math.min(st.count, maxN), { onchange: (e) => { st.count = Number(e.target.value); } })),
        h('label', { class: 'px-opt' }, h('span', 'Order'), select([{ value: 'random', label: 'Shuffled' }, { value: 'paper', label: 'Paper order' }], st.order, { onchange: (e) => { st.order = e.target.value; } }))),
      h('h2', { class: 'card-title' }, '2 · Layout'),
      h('div', { class: 'ws-checks' },
        check('nameLine', 'Name / class / date line'), check('lines', 'Answer lines for written questions'), check('source', 'Show the past paper reference'),
        staff ? check('key', 'Answer key page') : null, staff ? check('schemes', 'Mark schemes for written questions') : null),
      !staff ? h('p', { class: 'muted small' }, `Up to ${maxN} questions per sheet. Answer keys are for teachers only.`) : null,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => build() }, sheet.length ? '🔁 Make a new sheet' : '✨ Make the worksheet')));
  }

  async function setLevels(levels) {
    st.levels = levels;
    try { cat = await loadCat(); } catch (e) { errorToast(e); }
    st.chapters = st.chapters.filter((c) => (cat.chapters || []).some((x) => x.code === c));
    drawForm();
  }

  const args = (limit, exclude = []) => ({
    p_kind: st.kind, p_levels: st.levels, p_chapters: st.chapters, p_papers: [], p_years: st.years,
    p_difficulty: st.diff ? Number(st.diff) : null, p_order: st.order, p_seed: `${Date.now()}:${Math.random()}`, p_limit: limit, p_exclude: exclude,
  });
  const fetchQs = (limit, exclude) => rpc(staff ? 'worksheet_questions' : 'guest_questions', args(limit, exclude));

  async function build() {
    clear(out).append(h('div', { class: 'loading' }, 'Picking questions…'));
    removed = [];
    try { sheet = await fetchQs(Math.min(st.count, maxN)); } catch (e) { errorToast(e); clear(out); return; }
    drawForm(); drawSheet();
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function swap(k) {
    try {
      const [n] = await fetchQs(1, [...sheet.map((x) => x.id), ...removed]);
      if (!n) { toast('No other question matches these choices.', 'warn'); return; }
      removed.push(sheet[k].id); sheet[k] = n; drawSheet();
    } catch (e) { errorToast(e); }
  }

  const title = () => st.title.trim() || `${st.chapters.length ? st.chapters.map((c) => cat.chapters.find((x) => x.code === c)?.name || c).slice(0, 3).join(', ') + (st.chapters.length > 3 ? '…' : '') : 'Physics'} worksheet`;
  const totalMarks = () => sheet.reduce((s, x) => s + Number(x.marks || 1), 0);

  // The question sheet. edit = buttons to swap / remove each question.
  function sheetDoc(edit) {
    const doc = h('div', { class: 'ws-sheet rp' },
      h('div', { class: 'rp-head' },
        h('div', { class: 'rp-brand' }, h('span', { class: 'rp-logo' }, '⚛'), PORTAL_NAME, h('span', { class: 'rp-kind' }, 'Worksheet')),
        h('h1', { class: 'rp-title' }, title()),
        h('div', { class: 'ws-sub' }, `${sheet.length} question${sheet.length === 1 ? '' : 's'} · ${totalMarks()} marks`,
          st.levels.length ? ` · ${st.levels.map((l) => LEVELS.find((x) => x.value === l)?.label || l).join(', ')}` : '', st.diff ? ` · ${DIFF[st.diff]}` : ''),
        st.nameLine ? h('div', { class: 'ws-name' }, h('span', 'Name: ', h('i')), h('span', 'Class: ', h('i')), h('span', 'Date: ', h('i'))) : null));
    sheet.forEach((x, k) => {
      const node = renderQuestion(x, { number: k + 1 });
      node.removeAttribute('id');
      if (st.source && x.paper) node.querySelector('.q-head')?.append(h('span', { class: 'ws-src' }, `${x.paper}${x.question_number ? ` Q${x.question_number}` : ''}`));
      if (x.type !== 'mcq' && st.lines) node.append(h('div', { class: 'ws-lines' }, Array.from({ length: Math.min(24, Math.max(4, Math.round(Number(x.marks || 2) * 2.5))) }, () => h('div', { class: 'ws-line' }))));
      doc.append(h('div', { class: 'ws-q' }, node, edit ? h('div', { class: 'ws-q-tools' },
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => swap(k) }, '↻ Swap'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => { removed.push(x.id); sheet.splice(k, 1); drawSheet(); } }, '✕ Remove')) : null));
    });
    return doc;
  }

  function keyDoc() {
    const mcq = sheet.map((x, k) => [x, k]).filter(([x]) => x.type === 'mcq');
    const wr = sheet.map((x, k) => [x, k]).filter(([x]) => x.type !== 'mcq');
    return h('div', { class: 'ws-sheet ws-key rp' },
      h('div', { class: 'rp-head' }, h('div', { class: 'rp-brand' }, h('span', { class: 'rp-logo' }, '⚛'), PORTAL_NAME, h('span', { class: 'rp-kind' }, 'Answer key')),
        h('h1', { class: 'rp-title' }, `${title()}: answers`)),
      mcq.length ? h('div', { class: 'ws-key-grid' }, mcq.map(([x, k]) => h('div', { class: 'ws-key-cell' }, h('b', `Q${k + 1}`), h('span', x.answer || '?')))) : null,
      st.schemes ? wr.map(([x, k]) => h('div', { class: 'ws-scheme' }, h('h3', `Q${k + 1}${x.paper ? ` · ${x.paper}${x.question_number ? ` Q${x.question_number}` : ''}` : ''} · ${x.marks} marks`),
        Array.isArray(x.mark_scheme) && x.mark_scheme.length
          ? h('table', { class: 'q-table' }, h('tr', h('th', 'Part'), h('th', 'Answer'), h('th', 'Marks')),
            x.mark_scheme.map((r) => h('tr', h('td', r.part || ''), h('td', { html: inlineHtml(r.answer || '') }), h('td', r.marks || ''))))
          : h('p', { class: 'muted' }, 'No mark scheme stored.'))) : null);
  }

  function drawSheet() {
    if (!sheet.length) { clear(out).append(h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🔭'), h('p', { class: 'muted' }, 'No questions match these choices. Try fewer filters.'))); return; }
    const withKey = staff && st.key;
    clear(out).append(
      h('div', { class: 'ws-bar' },
        h('strong', `${sheet.length} questions · ${totalMarks()} marks`),
        h('span', { class: 'tb-grow' }),
        h('button', { type: 'button', class: 'btn', onclick: () => printDocs(title(), [sheetDoc(false)]) }, '🖨 Print / PDF'),
        withKey ? h('button', { type: 'button', class: 'btn ghost', onclick: () => printDocs(`${title()} - with answers`, [sheetDoc(false), keyDoc()]) }, '🖨 With answer key') : null,
        withKey ? h('button', { type: 'button', class: 'btn ghost', onclick: () => printDocs(`${title()} - answer key`, [keyDoc()]) }, 'Key only') : null),
      h('p', { class: 'muted small' }, 'Tip: in the print window choose “Save as PDF” to keep a file.'),
      h('div', { class: 'ws-paper' }, sheetDoc(true)),
      withKey ? h('div', { class: 'ws-paper' }, keyDoc()) : null);
  }

  drawForm();
}
