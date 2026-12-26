// Staff only: the bridge between papers to print (kept in the browser) and
// online tests (tables tests + test_questions).
//   fromTest(id, paper), fromPast(id, paper): fill an empty paper with questions
//   giveOnline(paper, session): make an online test from a paper
import { sb, q } from '../supa.js';
import { h, modal, toast, errorToast } from '../ui.js';
import { fromBank, questions, mark } from './model.js';
import { testSettingsFields, readTestSettings } from '../views/staff/tests.js';

const COLS = 'id, type, stem, options, images, marks, difficulty, chapter_code, question_number, shuffle_choices, answer_layout, answer, mark_scheme, explanation, dup_key';
const toItem = (x, code, year, marks) => ({ k: 'q', q: fromBank({ ...x, paper: code || '', year: year || null, marks: marks ?? x.marks }) });

export async function fromTest(id, paper) {
  const [t, rows] = await Promise.all([
    q(sb.from('tests').select('title, description, time_limit_minutes').eq('id', id).maybeSingle()),
    q(sb.from('test_questions').select(`position, marks, question:questions(${COLS}, paper:papers(code, year))`).eq('test_id', id).order('position'))]);
  if (!t) throw new Error('This test was not found.');
  paper.items = rows.filter((r) => r.question).map((r) => toItem(r.question, r.question.paper?.code, r.question.paper?.year, r.marks));
  Object.assign(paper.info, { title: t.title, time: t.time_limit_minutes ? `${t.time_limit_minutes} minutes` : '' });
  if (t.description) paper.info.instr = t.description;
  paper.seed = mark(paper); return paper;
}
export async function fromPast(id, paper) {
  const [p, rows] = await Promise.all([
    q(sb.from('papers').select('code, title, year').eq('id', id).maybeSingle()),
    q(sb.from('questions').select(COLS).eq('paper_id', id).eq('is_active', true).order('question_number'))]);
  if (!p) throw new Error('This paper was not found.');
  paper.items = rows.map((x) => toItem(x, p.code, p.year));
  Object.assign(paper.info, { title: p.title || p.code, time: '' });
  paper.seed = mark(paper); return paper;
}

// "1 hour 15 minutes", "45 min" -> minutes
function minutes(s) {
  const g = (re) => Number(String(s || '').match(re)?.[1] || 0);
  return Math.round(g(/([\d.]+)\s*h/i) * 60 + g(/(\d+)\s*m/i)) || null;
}
const look = (x) => JSON.stringify([x.stem, (x.options || []).map((o) => [o.label, o.text]), (x.images || []).map((i) => i.path), x.answer || null, (x.mark_scheme || []).map((r) => [r.part, r.answer, r.marks].map((v) => String(v ?? '')))]);

export async function giveOnline(paper, session) {
  const all = questions(paper); const ids = [...new Set(all.filter((x) => !x.own).map((x) => x.id))].filter((i) => /^[0-9a-f-]{36}$/.test(i));
  const bank = new Map();
  for (let i = 0; i < ids.length; i += 80) (await q(sb.from('questions').select(COLS).in('id', ids.slice(i, i + 80)))).forEach((x) => bank.set(x.id, x));
  const use = []; const seen = new Set(); let twice = 0;
  for (const x of all) {
    const b = bank.get(x.id); if (x.own || !b) continue;
    const key = b.dup_key || b.id; if (seen.has(key)) { twice += 1; continue; }   // the database refuses the same question twice
    seen.add(key); use.push({ x, b });
  }
  if (!use.length) { toast('Online tests use questions from the bank, and this paper has none.', 'warn'); return; }
  const own = all.length - use.length - twice; const edited = use.filter(({ x, b }) => look(x) !== look(fromBank(b))).length;
  const line = (n, one, many) => (n ? h('li', n === 1 ? one : `${n} ${many}`) : null);
  const go = h('button', { class: 'btn', type: 'submit' }, 'Make the online test');
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); go.disabled = true;
    try {
      const [t] = await q(sb.from('tests').insert({ ...readTestSettings(form), created_by: session.user.id }).select('id'));
      try {
        await q(sb.from('test_questions').insert(use.map(({ x, b }, i) => ({ test_id: t.id, question_id: b.id, position: i + 1, marks: Number(x.marks) === Number(b.marks) ? null : Number(x.marks) }))));
      } catch (err) { await sb.from('tests').delete().eq('id', t.id); throw err; }   // no empty test left behind
      m.close(); toast('Online test made. Press Assign to give it to a class.'); location.hash = `#/staff/tests/${t.id}`;
    } catch (err) { go.disabled = false; errorToast(err); }
  } },
  h('p', `${use.length} question${use.length === 1 ? '' : 's'} will go online. Your printed paper stays as it is.`),
  own || edited || twice ? h('ul', { class: 'muted small' },
    line(own, 'One question is your own, or no longer in the bank, so it is left out. Add your own to the Question bank first to use it online.', 'questions are your own, or no longer in the bank, so they are left out. Add your own to the Question bank first to use them online.'),
    line(edited, 'One question was edited here. Online it appears as it is in the bank.', 'questions were edited here. Online they appear as they are in the bank.'),
    line(twice, 'One question is in the paper twice and goes online once.', 'questions are repeats and go online once.')) : null,
  ...testSettingsFields({ title: paper.info.title || paper.name, time_limit_minutes: minutes(paper.info.time), shuffle_questions: !paper.items.some((i) => i.k === 'section') }),
  h('div', { class: 'actions' }, go));
  const m = modal('Give this paper online', form, { wide: true });
}
