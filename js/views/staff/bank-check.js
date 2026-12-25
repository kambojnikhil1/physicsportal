// Admin: check the question bank, download it for a mark scheme check, and load
// back small corrections (answers, mark schemes, explanations).
//
// Corrections file: { "questions": [ { "source_ref": "0625/21/M/J/25-2", "explanation": "…" }, … ] }
// Each question is found by source_ref (or id). Only the fields in the file change.
import { sb, q } from '../../supa.js';
import { h, clear, card, toast, errorToast, confirmBox, downloadText, add } from '../../ui.js';

const COLS = 'id, source_ref, type, question_number, stem, options, answer, mark_scheme, marks, chapter_code, topic, difficulty, level, images, explanation, is_active, paper:papers(code)';
const FIELDS = ['stem', 'options', 'answer', 'mark_scheme', 'marks', 'chapter_code', 'topic', 'difficulty', 'explanation'];
const LABEL = { stem: 'question text', options: 'choices', answer: 'answer', mark_scheme: 'mark scheme', marks: 'marks', chapter_code: 'chapter', topic: 'topic', difficulty: 'difficulty', explanation: 'explanation' };

// The server returns at most 1000 rows at a time, so read page by page.
async function loadBank() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await q(sb.from('questions').select(COLS).order('id').range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// Problems that can be seen without the official mark scheme.
export function problems(x) {
  const out = [];
  const imgs = x.images || [];
  if (x.type === 'mcq') {
    const opts = x.options || [];
    const key = String(x.answer || '').trim().toUpperCase();
    if (!key) out.push('No answer');
    else if (!opts.some((o) => String(o.label).trim().toUpperCase() === key)) out.push('Answer is not one of the choices');
    if (opts.length < 2) out.push('Fewer than 2 choices');
    const texts = opts.map((o) => String(o.text || '').trim());
    if (texts.some((t) => !t) && !imgs.length) out.push('Empty choice');
    if (new Set(texts.filter(Boolean)).size < texts.filter(Boolean).length) out.push('Two choices are the same');
  } else {
    const ms = x.mark_scheme || [];
    if (!ms.length) out.push('No mark scheme');
    else {
      const nums = ms.map((r) => (Number((String(r.marks ?? '').trim().match(/^\[?[MABC]?(\d+)\]?$/i) || [])[1] ?? NaN)));  // 2, [2] or B1
      const sum = nums.reduce((a, b) => a + b, 0);
      if (nums.every(Number.isFinite) && sum !== Number(x.marks)) out.push('Mark scheme total is not the question total');
    }
  }
  if (!x.explanation?.trim()) out.push(x.type === 'mcq' ? 'No explanation (MCQ)' : 'No explanation (written)');
  const wanted = (String(x.stem).match(/\{\{(?:figure|f\d+)\}\}/g) || []);
  const count = (list, p) => list.filter((v) => v === p).length;
  if ([...new Set(wanted)].some((p) => count(imgs.map((i) => i.placeholder), p) < (p === '{{figure}}' ? count(wanted, p) : 1))) out.push('Figure missing');
  if (!x.chapter_code) out.push('No chapter');
  return out;
}

// The database may store the keys of an object in another order: sort them before comparing.
const plain = (v) => JSON.stringify(v ?? null, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([m], [n]) => (m < n ? -1 : 1))) : x));
const same = (a, b) => plain(a) === plain(b);
const show = (v) => { const s = typeof v === 'string' ? v : v == null || v === '' ? '(empty)' : JSON.stringify(v); return s.length > 220 ? `${s.slice(0, 220)}…` : s; };

export function bankCheckCard() {
  const report = h('div', { class: 'stack' });
  const plan = h('div', { class: 'stack' });
  let bank = null;
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { errorToast(e); } finally { btn.disabled = false; } };

  const checkBtn = h('button', { class: 'btn', onclick: () => busy(checkBtn, async () => {
    bank = await loadBank();
    const groups = new Map();
    bank.forEach((x) => problems(x).forEach((p) => { if (!groups.has(p)) groups.set(p, []); groups.get(p).push(x); }));
    add(clear(report), h('p', {}, `${bank.length} questions checked.`),
      [...groups].sort((a, b) => a[1].length - b[1].length).map(([p, list]) => h('details', {},
        h('summary', {}, `${p}: ${list.length}`),
        h('div', { class: 'small muted' }, list.slice(0, 300).map((x) => x.source_ref || x.id).join(', '), list.length > 300 ? ' …' : ''))),
      groups.size ? null : h('p', { class: 'muted' }, 'No problems found.'));
  }) }, 'Check the bank');

  const saveBtn = h('button', { class: 'btn ghost', onclick: () => busy(saveBtn, async () => {
    bank = await loadBank();
    const questions = bank.map(({ paper, ...x }) => ({ ...x, paper: paper?.code || null, problems: problems(x) }));
    downloadText('question-bank-check.json', JSON.stringify({ questions }, null, 1), 'application/json');
    toast(`${bank.length} questions downloaded`);
  }) }, 'Download the bank');

  const fixInput = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    const file = e.target.files[0];
    clear(plan);
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const list = Array.isArray(data) ? data : data.questions;
      if (!Array.isArray(list)) throw new Error('This file has no "questions" list.');
      bank = await loadBank();
      const byRef = new Map(bank.filter((x) => x.source_ref).map((x) => [x.source_ref, x]));
      const byId = new Map(bank.map((x) => [x.id, x]));
      const missing = []; const todo = [];
      for (const f of list) {
        const old = byRef.get(f.source_ref) || byId.get(f.id);
        if (!old) { missing.push(f.source_ref || f.id || '?'); continue; }
        const changes = Object.fromEntries(FIELDS.filter((k) => k in f && !same(f[k], old[k])).map((k) => [k, f[k]]));
        if (Object.keys(changes).length) todo.push({ old, changes });
      }
      showPlan(todo, missing);
    } catch (err) { errorToast(err); }
  } });

  function showPlan(todo, missing) {
    const applyBtn = h('button', { class: 'btn', onclick: () => busy(applyBtn, async () => {
      if (!(await confirmBox(`Change ${todo.length} question(s) in the bank?`, { okText: 'Apply' }))) return;
      let done = 0; const failed = [];
      const queue = [...todo];
      const worker = async () => {
        while (queue.length) {
          const t = queue.shift();
          try {
            const rows = await q(sb.from('questions').update(t.changes).eq('id', t.old.id).select('id'));
            if (!rows.length) throw new Error('not changed');
            done++;
          } catch (err) { failed.push(`${t.old.source_ref || t.old.id}: ${err.message}`); }
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      add(clear(plan), h('p', {}, `${done} questions changed.`), failed.length ? h('p', { class: 'small' }, `Failed: ${failed.join('; ')}`) : null);
      toast(`${done} questions changed`, failed.length ? 'err' : 'ok');
    }) }, 'Apply the corrections');
    add(clear(plan),
      h('p', {}, `${todo.length} questions will change.`, missing.length ? ` Not found in the bank: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ' …' : ''}` : ''),
      todo.slice(0, 200).map((t) => h('details', {},
        h('summary', { class: 'small' }, `${t.old.source_ref || t.old.id}: ${Object.keys(t.changes).map((k) => LABEL[k]).join(', ')}`),
        Object.entries(t.changes).map(([k, v]) => h('div', { class: 'small' }, h('strong', LABEL[k]), h('div', { class: 'muted' }, `Now: ${show(t.old[k])}`), h('div', {}, `New: ${show(v)}`))))),
      todo.length > 200 ? h('p', { class: 'muted small' }, `… and ${todo.length - 200} more`) : null,
      todo.length ? h('div', { class: 'actions' }, applyBtn) : null);
  }

  return card('Check and correct the bank',
    h('p', { class: 'muted small' }, 'Finds missing answers, wrong mark totals, missing figures and missing explanations. Download the bank to compare it with the official mark schemes, then load the corrections file here. Only the fields in that file change.'),
    h('div', { class: 'actions' }, checkBtn, saveBtn), report,
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Corrections file (JSON)'), fixInput), plan);
}
