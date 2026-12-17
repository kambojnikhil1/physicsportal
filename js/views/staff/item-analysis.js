// Question-level analysis for one assignment: which questions most students
// missed, which wrong choice they picked, and how each topic went.
// Uses each student's best finished attempt (the same one the results table shows).
// No SQL needed: staff can already read their students' attempts and the test's questions.
import { sb, q } from '../../supa.js';
import { h, clear, card, modal, badge, fmtNum, toCSV, downloadText } from '../../ui.js';
import { renderQuestion, snippet } from '../../render.js';

const isNum = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
const pctOf = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
const level = (x) => (x === null ? '' : x < 0.4 ? 'bad' : x < 0.7 ? 'warn' : 'good');

// rows: [{id, full_name, best: {id, answers, item_scores}}] from the assignment page.
export async function itemAnalysisCard(a, rows) {
  const box = h('div', h('div', { class: 'loading' }, 'Working out each question…'));
  const section = card('Question analysis', box);
  build().catch((e) => clear(box).append(h('p', { class: 'muted' }, `Could not load the analysis: ${e.message}`)));
  return section;

  async function build() {
    const tqs = await q(sb.from('test_questions')
      .select('position, marks, question:questions(id, type, stem, options, answer, marks, chapter_code, images, source_ref, question_number, mark_scheme, explanation, answer_layout, chapter:chapters(name), paper:papers(code))')
      .eq('test_id', a.test.id).order('position'));
    const done = rows.filter((r) => r.best);
    if (!tqs.length) { clear(box).append(h('p', { class: 'muted' }, 'This test has no questions.')); return; }
    if (!done.length) { clear(box).append(h('p', { class: 'muted' }, 'Shows up once students submit.')); return; }

    const items = tqs.filter((t) => t.question).map((t, i) => analyse(t, i + 1, done));
    let order = 'hard';
    const list = h('div', { class: 'ia-list' });
    const draw = () => {
      const sorted = order === 'hard'
        ? [...items].sort((x, y) => (x.frac ?? 2) - (y.frac ?? 2) || x.no - y.no)
        : items;
      clear(list).append(sorted.map(rowNode));
    };
    const seg = h('div', { class: 'ia-seg', role: 'tablist' },
      [['hard', 'Hardest first'], ['order', 'Test order']].map(([k, label]) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(order === k), class: order === k ? 'on' : '',
        onclick: (e) => { order = k; seg.querySelectorAll('button').forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); draw(); },
      }, label)));

    const scored = items.filter((x) => x.frac !== null);
    const hard = scored.filter((x) => x.frac < 0.5);
    const suspects = items.filter((x) => x.suspect);
    const unmarked = items.reduce((s, x) => s + x.unmarked, 0);

    clear(box).append(
      h('p', { class: 'muted small' },
        `Based on each student's best attempt (${done.length} student${done.length === 1 ? '' : 's'}). `,
        hard.length ? h('strong', `${hard.length} question${hard.length === 1 ? '' : 's'} under 50%. `) : 'No question under 50%. ',
        unmarked ? `${unmarked} structured answer${unmarked === 1 ? ' is' : 's are'} not marked yet and left out.` : ''),
      suspects.length ? h('div', { class: 'ia-alert' }, '⚠️ ',
        h('span', `Check the answer key for ${suspects.map((x) => `Q${x.no}`).join(', ')}: more students picked one wrong choice than the right one.`)) : null,
      h('div', { class: 'ia-tools' }, seg,
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => exportCsv(items) }, 'Export CSV')),
      list,
      topicTable(items));
    draw();
  }

  function analyse(t, no, done) {
    const qq = { ...t.question, marks: t.marks ?? t.question.marks };
    const max = Number(qq.marks) || 0;
    const qid = qq.id;
    let n = 0; let sum = 0; let full = 0; let zero = 0; let unmarked = 0; let blank = 0;
    const picks = {};
    const lost = [];
    for (const r of done) {
      const ans = r.best.answers?.[qid];
      const empty = ans === undefined || ans === null || String(ans).trim() === '';
      if (empty) blank++;
      if (qq.type === 'mcq') { const k = empty ? '—' : String(ans).trim().toUpperCase(); picks[k] = (picks[k] || 0) + 1; }
      const sc = r.best.item_scores?.[qid];
      if (!isNum(sc)) { unmarked++; continue; }
      const v = Number(sc);
      n++; sum += max ? Math.min(v, max) / max : 0;
      if (max && v >= max) full++; else lost.push({ r, got: v, ans: empty ? '' : String(ans) });
      if (v <= 0) zero++;
    }
    const frac = n ? sum / n : null;
    // Most popular wrong choice, and whether it beat the key (often a wrong key).
    let topWrong = null;
    if (qq.type === 'mcq') {
      for (const [k, c] of Object.entries(picks)) if (k !== '—' && k !== qq.answer && (!topWrong || c > topWrong.c)) topWrong = { k, c };
    }
    const suspect = !!(qq.type === 'mcq' && topWrong && n >= 4 && topWrong.c > (picks[qq.answer] || 0) && topWrong.c >= n * 0.4);
    return { no, qq, max, n, frac, full, zero, unmarked, blank, picks, lost, topWrong, suspect };
  }

  function rowNode(x) {
    const ref = x.qq.source_ref || x.qq.paper?.code || '';
    return h('div', { class: `ia-row ${x.suspect ? 'suspect' : ''}`, role: 'button', tabindex: 0,
      onclick: () => detail(x), onkeydown: (e) => { if (e.key === 'Enter') detail(x); } },
    h('div', { class: 'ia-no' }, `Q${x.no}`),
    h('div', { class: 'ia-main' },
      h('div', { class: 'ia-meta' },
        badge(x.qq.type === 'mcq' ? 'MCQ' : 'Structured', x.qq.type === 'mcq' ? 'info' : 'warn'),
        x.qq.chapter_code ? badge(x.qq.chapter_code) : null,
        h('span', { class: 'muted small' }, ref),
        h('span', { class: 'muted small' }, `${fmtNum(x.max)} mk`),
        x.suspect ? badge('Check key', 'bad') : null),
      h('div', { class: 'ia-text' }, snippet(x.qq.stem, 140)),
      x.qq.type === 'mcq' ? choiceStrip(x) : null),
    h('div', { class: 'ia-score' },
      h('div', { class: `ia-pct ${level(x.frac)}` }, pctOf(x.frac)),
      h('div', { class: 'ia-bar' }, h('span', { class: level(x.frac), style: { width: `${Math.round((x.frac ?? 0) * 100)}%` } })),
      h('div', { class: 'muted small' }, x.n ? `${x.full}/${x.n} full marks` : 'not marked yet')));
  }

  function choiceStrip(x) {
    const labels = [...(x.qq.options || []).map((o) => o.label), ...(x.picks['—'] ? ['—'] : [])];
    return h('div', { class: 'ia-choices' }, labels.map((k) => {
      const c = x.picks[k] || 0;
      const cls = k === x.qq.answer ? 'key' : x.topWrong && k === x.topWrong.k && c ? 'top-wrong' : '';
      return h('span', { class: `ia-choice ${cls}`, title: k === '—' ? 'No answer' : k === x.qq.answer ? 'Correct answer' : '' },
        k === '—' ? 'blank' : k, h('b', String(c)));
    }));
  }

  function detail(x) {
    const who = x.lost.sort((m, n) => m.got - n.got || m.r.full_name.localeCompare(n.r.full_name));
    modal(`Q${x.no} · ${pctOf(x.frac)} of marks`, h('div', { class: 'stack' },
      h('div', { class: 'ia-detail-stats' },
        h('span', `${x.full} got full marks`), h('span', `${x.n - x.full} lost marks`), h('span', `${x.zero} scored 0`),
        x.blank ? h('span', `${x.blank} left it blank`) : null,
        x.unmarked ? h('span', `${x.unmarked} not marked yet`) : null),
      x.qq.type === 'mcq' ? choiceStrip(x) : null,
      x.suspect ? h('div', { class: 'ia-alert' }, `⚠️ ${x.topWrong.c} chose ${x.topWrong.k} but the key says ${x.qq.answer}. Worth checking the key.`) : null,
      renderQuestion(x.qq, { number: x.no, showKey: true, schemeOpen: true }),
      h('h3', `Lost marks (${who.length})`),
      who.length ? h('div', { class: 'ia-who' }, who.map(({ r, got, ans }) => h('a', { href: `#/staff/attempts/${r.best.id}`, class: 'ia-person' },
        h('span', r.full_name),
        h('span', { class: 'muted small' }, `${fmtNum(got)}/${fmtNum(x.max)}${x.qq.type === 'mcq' ? ` · chose ${ans || 'nothing'}` : ''}`))))
        : h('p', { class: 'muted' }, 'Everyone got full marks.')), { wide: true });
  }

  function topicTable(items) {
    const by = new Map();
    for (const x of items) {
      if (x.frac === null) continue;
      const k = x.qq.chapter_code || '—';
      if (!by.has(k)) by.set(k, { code: k, name: x.qq.chapter?.name || 'No chapter', qs: [], sum: 0 });
      const t = by.get(k); t.qs.push(x.no); t.sum += x.frac;
    }
    const topics = [...by.values()].map((t) => ({ ...t, frac: t.sum / t.qs.length })).sort((m, n) => m.frac - n.frac);
    if (topics.length < 2) return null;
    return h('div', { class: 'ia-topics' },
      h('h3', 'By topic'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
        h('thead', h('tr', h('th', 'Topic'), h('th', 'Questions'), h('th', 'Class average'))),
        h('tbody', topics.map((t) => h('tr',
          h('td', { 'data-label': 'Topic' }, t.code === '—' ? t.name : `${t.code} ${t.name}`),
          h('td', { 'data-label': 'Questions' }, t.qs.map((n) => `Q${n}`).join(', ')),
          h('td', { 'data-label': 'Class average' }, h('span', { class: `badge ${level(t.frac)}` }, pctOf(t.frac)))))))));
  }

  function exportCsv(items) {
    const letters = [...new Set(items.flatMap((x) => (x.qq.options || []).map((o) => o.label)))].sort();
    downloadText(`${a.test.title.replace(/\W+/g, '_')}_question_analysis.csv`, toCSV([
      ['Q', 'Reference', 'Chapter', 'Type', 'Marks', 'Students marked', 'Average %', 'Full marks', 'Scored 0', 'Blank', 'Key', ...letters.map((l) => `Chose ${l}`), 'Check key'],
      ...items.map((x) => [x.no, x.qq.source_ref || '', x.qq.chapter_code || '', x.qq.type, x.max, x.n,
        x.frac === null ? '' : Math.round(x.frac * 100), x.full, x.zero, x.blank, x.qq.answer || '',
        ...letters.map((l) => (x.qq.type === 'mcq' ? x.picks[l] || 0 : '')), x.suspect ? 'yes' : '']),
    ]));
  }
}
