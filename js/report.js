// Result report and solved paper for a test attempt, on screen and as a
// printable PDF (browser "Save as PDF"). Built from get_attempt_paper(),
// which already hides whatever the test's release settings do not allow yet.
import { h, fmtDate, fmtNum, pct, toast } from './ui.js';
import { renderQuestion, shownLabel } from './render.js';

// Seed for the choice order this attempt was shown (null = original order).
export const paperSeed = (paper) => (paper?.test?.shuffle_choices === false ? null : paper?.attempt?.id || null);

const PORTAL = 'Physics Portal';

// ---------- Release wording ----------------------------------------------
export const REPORT_RELEASE_OPTS = [
  { value: 'after_submit', label: 'Straight after submitting' },
  { value: 'after_due', label: 'After the deadline' },
  { value: 'after_marking', label: 'After marking' },
  { value: 'manual', label: 'When I release it' },
];
export const REPORT_DETAIL_OPTS = [
  { value: 'full', label: 'Full report (each question + topics)' },
  { value: 'score_only', label: 'Score only' },
];
export const SOLUTIONS_OPTS = [
  { value: 'after_due', label: 'After the deadline' },
  { value: 'after_submit', label: 'After their last attempt' },
  { value: 'after_marking', label: 'After marking' },
  { value: 'manual', label: 'When I release them' },
  { value: 'never', label: 'Never' },
];
export const optLabel = (opts, v) => opts.find((o) => o.value === v)?.label || v || '—';
// 'When I release it' -> 'when I release it'
export const lcFirst = (t) => String(t).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

function whenText(rule, release) {
  switch (rule) {
    case 'after_submit': return 'once you have used your last attempt';
    case 'after_due': return release?.due_at ? `after the deadline (${fmtDate(release.due_at)})` : 'after the deadline';
    case 'after_marking': return 'once your teacher has marked your answers';
    case 'manual': return 'when your teacher releases them';
    default: return null;
  }
}

// One line for the student on what is still held back, or null.
export function releaseNote(paper) {
  const r = paper.release;
  if (!r || paper.attempt.status === 'in_progress') return null;
  if (!r.report) {
    const w = r.report_rule === 'after_submit' ? null : whenText(r.report_rule, r).replace('them', 'it');
    return `Your score and report will be shown ${w || 'soon'}.`;
  }
  if (!r.solutions) {
    if (r.solutions_rule === 'never') return 'Your teacher has chosen not to show the solutions for this test.';
    return `Correct answers and the mark scheme will be shown ${whenText(r.solutions_rule, r)}.`;
  }
  return null;
}

// ---------- Numbers ---------------------------------------------------------
function duration(a) {
  if (!a.started_at || !a.submitted_at) return '—';
  const s = Math.max(0, Math.round((new Date(a.submitted_at) - new Date(a.started_at)) / 1000));
  const hr = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  if (hr) return `${hr} h ${m} min`;
  if (m) return `${m} min ${sec} s`;
  return `${sec} s`;
}

// Per-question outcome: correct | partial | wrong | blank | unmarked | hidden
export function outcome(q, a) {
  const answer = a.answers?.[q.id];
  const given = answer !== undefined && answer !== null && String(answer).trim() !== '';
  const got = a.item_scores?.[q.id];
  if (got === undefined || got === null) return { kind: given ? (a.status === 'submitted' && q.type !== 'mcq' ? 'unmarked' : 'hidden') : 'blank', got: null, given };
  const g = Number(got); const max = Number(q.marks) || 0;
  if (!given && g === 0) return { kind: 'blank', got: g, given };
  return { kind: g >= max && max > 0 ? 'correct' : g > 0 ? 'partial' : 'wrong', got: g, given };
}

export function summarise(paper) {
  const a = paper.attempt;
  const rows = paper.questions.map((q, i) => ({ q, n: i + 1, ...outcome(q, a) }));
  const count = (k) => rows.filter((r) => r.kind === k).length;
  const topics = new Map();
  for (const r of rows) {
    const key = r.q.chapter_code ? `${r.q.chapter_code}${r.q.chapter_name ? ` · ${r.q.chapter_name}` : ''}` : (r.q.topic || 'Other');
    const t = topics.get(key) || { name: key, n: 0, got: 0, max: 0, marked: 0, nums: [] };
    t.n++; t.max += Number(r.q.marks) || 0; t.nums.push(r.n);
    if (r.got !== null) { t.got += r.got; t.marked += Number(r.q.marks) || 0; }
    topics.set(key, t);
  }
  return {
    rows, topics: [...topics.values()],
    correct: count('correct'), partial: count('partial'), wrong: count('wrong'), blank: count('blank'), unmarked: count('unmarked'),
    time: duration(a),
  };
}

const KIND_MARK = { correct: '✓', partial: '½', wrong: '✗', blank: '–', unmarked: '…', hidden: '•' };
const KIND_TEXT = { correct: 'Correct', partial: 'Part marks', wrong: 'Wrong', blank: 'Not answered', unmarked: 'Awaiting marking', hidden: 'Answered' };

// ---------- Pieces -------------------------------------------------------------
function docHeader(paper, kind) {
  const a = paper.attempt; const s = paper.student || {};
  return h('header', { class: 'rp-head' },
    h('div', { class: 'rp-brand' }, h('span', { class: 'rp-logo' }, '⚛'), PORTAL, h('span', { class: 'rp-kind' }, kind)),
    h('h1', { class: 'rp-title' }, paper.test.title),
    h('dl', { class: 'rp-meta' },
      h('div', h('dt', 'Student'), h('dd', s.full_name || '—', s.student_code ? ` (${s.student_code})` : '')),
      paper.class ? h('div', h('dt', 'Class'), h('dd', paper.class)) : null,
      h('div', h('dt', 'Attempt'), h('dd', `#${a.attempt_no}`)),
      h('div', h('dt', 'Submitted'), h('dd', fmtDate(a.submitted_at))),
      h('div', h('dt', 'Time taken'), h('dd', duration(a), paper.test.time_limit_minutes ? ` of ${paper.test.time_limit_minutes} min` : ''))));
}

function bar(fraction) {
  const p = Math.max(0, Math.min(1, fraction || 0));
  const tone = p >= 0.75 ? 'good' : p >= 0.5 ? 'warn' : 'bad';
  return h('span', { class: `rp-bar ${tone}` }, h('span', { style: { width: `${Math.round(p * 100)}%` } }));
}

// The result report. opts.comments: [{body, created_at, author}]
export function buildReport(paper, { comments = [], print = false } = {}) {
  const a = paper.attempt; const rel = paper.release || { report: true, detail: 'full', solutions: paper.revealed };
  const sum = summarise(paper);
  const wrap = h('div', { class: `rp rp-report ${print ? 'rp-print' : ''}` });
  if (print) wrap.append(docHeader(paper, 'Test report'));

  if (!rel.report) {
    wrap.append(h('div', { class: 'rp-held' }, h('strong', 'Submitted.'), ' ', releaseNote(paper)));
    return wrap;
  }
  const full = rel.detail === 'full';
  const fraction = a.max_score ? Number(a.score) / Number(a.max_score) : 0;

  wrap.append(h('div', { class: 'rp-score' },
    h('div', { class: 'rp-ring', style: `--p: ${Math.round(fraction * 100)}` },
      h('div', h('strong', pct(a.score, a.max_score)), h('span', `${fmtNum(a.score)} / ${fmtNum(a.max_score)}`))),
    h('div', { class: 'rp-figures' },
      full ? h('div', h('b', sum.correct), h('span', 'correct')) : null,
      full && sum.partial ? h('div', h('b', sum.partial), h('span', 'part marks')) : null,
      full ? h('div', h('b', sum.wrong), h('span', 'wrong')) : null,
      full ? h('div', h('b', sum.blank), h('span', 'not answered')) : null,
      sum.unmarked ? h('div', h('b', sum.unmarked), h('span', 'awaiting marking')) : null,
      h('div', { class: 'rp-time' }, h('b', sum.time), h('span', 'time taken')),
      print ? null : h('div', h('b', `#${a.attempt_no}`), h('span', 'attempt')))));

  if (a.status === 'submitted') wrap.append(h('p', { class: 'rp-note' }, 'Written answers are still being marked, so this score may go up.'));

  if (full) {
    wrap.append(h('h3', { class: 'rp-h' }, 'Question by question'),
      h('div', { class: 'rp-grid' }, sum.rows.map((r) => h(print ? 'div' : 'a', {
        class: `rp-chip ${r.kind}`, href: print ? null : `#q-${r.q.id}`, title: KIND_TEXT[r.kind],
        onclick: print ? null : (e) => { e.preventDefault(); document.getElementById(`q-${r.q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      }, h('span', { class: 'rp-chip-n' }, `Q${r.n}`), h('span', { class: 'rp-chip-k' }, KIND_MARK[r.kind]),
      h('span', { class: 'rp-chip-m' }, r.got === null ? `/${fmtNum(r.q.marks)}` : `${fmtNum(r.got)}/${fmtNum(r.q.marks)}`)))),
      h('div', { class: 'rp-legend' }, ['correct', 'partial', 'wrong', 'blank', 'unmarked'].filter((k) => k !== 'unmarked' || sum.unmarked)
        .map((k) => h('span', h('i', { class: `rp-dot ${k}` }, KIND_MARK[k]), KIND_TEXT[k]))));

    const topics = sum.topics.slice().sort((x, y) => (x.marked ? x.got / x.marked : 1) - (y.marked ? y.got / y.marked : 1));
    wrap.append(h('h3', { class: 'rp-h' }, 'Topics'),
      h('table', { class: 'rp-topics' },
        h('thead', h('tr', h('th', 'Topic'), h('th', 'Questions'), h('th', 'Marks'), h('th', { class: 'rp-barcol' }, 'Score'))),
        h('tbody', topics.map((t) => h('tr',
          h('td', t.name), h('td', t.nums.map((n) => `Q${n}`).join(', ')),
          h('td', t.marked ? `${fmtNum(t.got)} / ${fmtNum(t.marked)}` : h('span', { class: 'muted' }, 'awaiting marking')),
          h('td', { class: 'rp-barcol' }, bar(t.marked ? t.got / t.marked : 0), h('span', { class: 'rp-pc' }, t.marked ? pct(t.got, t.marked) : '—')))))));
    const weak = topics.filter((t) => t.marked && t.got / t.marked < 0.6);
    if (weak.length) {
      wrap.append(h('p', { class: 'rp-focus' }, h('strong', 'Revise next: '), weak.map((t) => t.name.replace(/^[A-Z]+\d+ · /, '')).join(', ')));
    }
  }

  const visible = comments.filter((c) => c.visible_to_student !== false || !print);
  if (visible.length) {
    wrap.append(h('h3', { class: 'rp-h' }, 'Teacher comments'),
      h('div', { class: 'rp-comments' }, visible.map((c) => h('blockquote', { class: 'rp-comment' },
        h('p', { class: 'pre' }, c.body),
        h('cite', c.author?.full_name || 'Teacher', ' · ', fmtDate(c.created_at, false), c.visible_to_student === false ? ' · private' : '')))));
  }
  const note = releaseNote(paper);
  if (note) wrap.append(h('p', { class: 'rp-note' }, note));
  return wrap;
}

// The solved paper: every question with the student's answer and, once
// released, the correct answer, mark scheme and explanation.
export function buildSolvedPaper(paper, { print = false, extra } = {}) {
  const a = paper.attempt; const rel = paper.release || { report: true, detail: 'full', solutions: paper.revealed };
  const full = rel.report && rel.detail === 'full';
  const wrap = h('div', { class: `rp rp-paper ${print ? 'rp-print' : ''}` });
  if (print) wrap.append(docHeader(paper, rel.solutions ? 'Solved paper' : 'Answer sheet'));
  const seed = paperSeed(paper);
  paper.questions.forEach((q, i) => {
    const o = outcome(q, a);
    const answer = a.answers?.[q.id];
    const node = renderQuestion(q, {
      number: i + 1, answer: answer ?? (q.type === 'mcq' ? null : ''), showKey: rel.solutions, seed,
      awarded: full ? a.item_scores?.[q.id] : undefined, schemeOpen: print || q.type === 'structured',
    });
    if (print) node.removeAttribute('id');
    const line = q.type === 'mcq' ? h('div', { class: `rp-answer ${full ? o.kind : ''}` },
      h('span', 'Your answer: ', h('b', shownLabel(q, answer, seed) || 'none')),
      rel.solutions && q.answer ? h('span', 'Correct answer: ', h('b', shownLabel(q, q.answer, seed))) : null,
      full && o.kind !== 'hidden' ? h('span', { class: 'rp-verdict' }, KIND_MARK[o.kind], ' ', KIND_TEXT[o.kind]) : null) : null;
    if (line) node.querySelector('.options')?.after(line);
    wrap.append(h('div', { class: 'review-q rp-q' }, node, extra ? extra(q, i) : null));
  });
  if (!rel.solutions && print) {
    const note = releaseNote(paper);
    if (note) wrap.append(h('p', { class: 'rp-note' }, note));
  }
  return wrap;
}

// ---------- PDF (print) -----------------------------------------------------------
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
export function pdfName(paper, what) {
  return safe(`${paper.test.title} - ${paper.student?.full_name || ''} - ${what}`);
}

function waitForImages(root, ms = 10000) {
  const imgs = [...root.querySelectorAll('img')];
  imgs.forEach((i) => { i.loading = 'eager'; });
  const all = Promise.all(imgs.map((img) => (img.complete && img.naturalWidth ? null
    : new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }))));
  return Promise.race([all, new Promise((r) => setTimeout(r, ms))]);
}

// Print documents (each starts on a new page). The browser's print dialog
// offers "Save as PDF"; the title becomes the suggested file name.
export async function printDocs(title, docs) {
  document.getElementById('print-root')?.remove();
  const root = h('div', { id: 'print-root', class: 'print-root' }, docs.map((d) => h('section', { class: 'print-doc' }, d)));
  root.querySelectorAll('details').forEach((d) => { d.open = true; });
  document.body.append(root);
  toast('Preparing the PDF…');
  await waitForImages(root);
  try { await document.fonts?.ready; } catch (_) { /* ignore */ }
  const oldTitle = document.title;
  document.title = title;
  document.body.classList.add('printing');
  const done = () => { root.remove(); document.body.classList.remove('printing'); document.title = oldTitle; };
  window.addEventListener('afterprint', done, { once: true });
  // Some mobile browsers never fire afterprint: tidy up when the user moves on.
  window.addEventListener('hashchange', done, { once: true });
  setTimeout(() => window.print(), 50);
}

// Buttons for one attempt: report PDF + solved paper PDF.
export function exportButtons(paper, comments) {
  const rel = paper.release || { report: true, solutions: paper.revealed };
  return [
    rel.report ? h('button', { class: 'btn ghost', onclick: () => printDocs(pdfName(paper, 'Report'), [buildReport(paper, { comments, print: true })]) }, '⤓ Report PDF') : null,
    h('button', { class: 'btn ghost', onclick: () => printDocs(pdfName(paper, rel.solutions ? 'Solved paper' : 'Answer sheet'), [buildSolvedPaper(paper, { print: true })]) },
      rel.solutions ? '⤓ Solved paper PDF' : '⤓ My answers PDF'),
  ];
}
