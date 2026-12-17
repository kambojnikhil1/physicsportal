// Staff: written work (exam-style questions on course pages). Needs migration 0013.
//   #/staff/written            every written task, with how many are waiting to be marked
//   #/staff/written/<page>?k=  mark one task: score, total, comment, status, per student
import { sb, q, rpc } from '../../supa.js';
import { h, add, card, pageHead, toast, errorToast, modal, field, select, fmtDate, fmtNum, downloadText, toCSV, confirmBox, debounce } from '../../ui.js';
import { findTasks, statusChip, STATUS, MODES, answerView } from '../../course/written.js';

const notReady = (e) => /task_submissions|written_task|schema cache|does not exist|Could not find the function/i.test(e?.message || '');
const setupCard = () => card('Set up needed', h('p', 'Written work needs the database update ', h('strong', '0013_written_tasks.sql'), '. Run it once in Supabase → SQL Editor, then reload this page.'));

export default async function written(root, ctx) {
  if (ctx.params.id) return markTask(root, ctx);
  return overview(root);
}

async function allRows(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await q(build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// ---------- Every written task ----------
async function overview(root) {
  const [pages, courses, chapters] = await Promise.all([
    allRows(() => sb.from('course_pages').select('id, title, course_id, chapter_id, sort_order, content').or('title.ilike.*exam-style*,title.ilike.*exam style*,content.ilike.*pp-task*').order('sort_order')),
    q(sb.from('courses').select('id, title, icon, sort_order').order('sort_order')),
    q(sb.from('course_chapters').select('id, title, sort_order')),
  ]);
  let subs = [];
  try { subs = await allRows(() => sb.from('task_submissions').select('page_id, task_key, status')); } catch (e) { if (notReady(e)) { add(root, pageHead('Written work'), setupCard()); return; } throw e; }

  const chap = new Map(chapters.map((c) => [c.id, c]));
  const tasks = [];
  for (const p of pages) for (const t of findTasks(p.content, p.title)) tasks.push({ ...t, page: p });
  const count = (t, st) => subs.filter((s) => s.page_id === t.page.id && s.task_key === t.key && (!st || st.includes(s.status))).length;
  const waiting = subs.filter((s) => s.status === 'submitted').length;

  const search = h('input', { type: 'search', placeholder: 'Search tasks…' });
  const only = select([{ value: '', label: 'All tasks' }, { value: 'todo', label: 'Has work to mark' }], '');
  const list = h('div');
  const draw = () => {
    const term = search.value.trim().toLowerCase();
    list.replaceChildren(...courses.map((c) => {
      const mine = tasks.filter((t) => t.page.course_id === c.id && (!term || t.page.title.toLowerCase().includes(term)) && (!only.value || count(t, ['submitted'])))
        .sort((a, b) => (chap.get(a.page.chapter_id)?.sort_order ?? 0) - (chap.get(b.page.chapter_id)?.sort_order ?? 0) || a.page.sort_order - b.page.sort_order);
      if (!mine.length) return null;
      return card(`${c.icon || '📘'} ${c.title}`, h('div', { class: 'wtask-list' }, mine.map((t) => {
        const todo = count(t, ['submitted']); const done = count(t, ['marked']); const inc = count(t, ['incomplete']);
        return h('a', { class: `wtask-row ${todo ? 'has-todo' : ''}`, href: `#/staff/written/${t.page.id}?k=${encodeURIComponent(t.key)}` },
          h('span', { class: 'wtask-icon' }, '✍️'),
          h('span', { class: 'wtask-main' }, h('strong', t.page.title), h('small', { class: 'muted' }, [chap.get(t.page.chapter_id)?.title || '', t.marks ? ` · ${t.marks} marks` : '', t.title !== 'Your answers' ? ` · ${t.title}` : ''])),
          h('span', { class: 'wtask-counts' },
            todo ? h('span', { class: 'badge warn' }, `📬 ${todo} to mark`) : null,
            inc ? h('span', { class: 'badge bad' }, `⚠️ ${inc} incomplete`) : null,
            h('span', { class: 'badge good' }, `✅ ${done} marked`)),
          h('span', { class: 'wtask-go' }, 'Mark ›'));
      })));
    }).filter(Boolean));
    if (!list.childNodes.length) list.append(h('div', { class: 'empty' }, tasks.length ? 'Nothing matches.' : 'No written tasks yet. Pages called “… Exam-style Questions …” get an answer box automatically, or add one with Insert → Written task in the page editor.'));
  };
  search.oninput = debounce(draw, 150); only.onchange = draw;
  add(root,
    pageHead('Written work', 'Exam-style questions students answer by typing and drawing, with photos of their paper, or on paper in class.'),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(tasks.length)), h('div', { class: 'stat-label' }, 'Written tasks')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(waiting)), h('div', { class: 'stat-label' }, 'Waiting to be marked')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(subs.filter((s) => s.status === 'marked').length)), h('div', { class: 'stat-label' }, 'Marked'))),
    h('div', { class: 'filters' }, search, only), list);
  draw();
}

// ---------- Mark one task ----------
const QUICK = ['Excellent, clear working 🌟', 'Remember the units', 'Write the equation first', 'Show your substitution', 'Check significant figures', 'Answer the question asked', 'Label your diagram', 'Please redo and resubmit'];

async function markTask(root, { params, query }) {
  const page = await q(sb.from('course_pages').select('id, title, content, course_id, chapter_id').eq('id', params.id).maybeSingle());
  if (!page) throw new Error('Page not found.');
  const [course, chapter] = await Promise.all([
    q(sb.from('courses').select('id, title').eq('id', page.course_id).maybeSingle()),
    q(sb.from('course_chapters').select('id, title').eq('id', page.chapter_id).maybeSingle()),
  ]);
  const tasks = findTasks(page.content, page.title);
  if (!tasks.length) tasks.push({ key: query.get('k') || 'main', marks: null, title: 'Your answers' });
  const task = tasks.find((t) => t.key === query.get('k')) || tasks[0];

  let roster;
  try { roster = await rpc('written_task_roster', { p_page: page.id, p_key: task.key }) || []; } catch (e) { if (notReady(e)) { add(root, pageHead(page.title), setupCard()); return; } throw e; }

  const totals = roster.map((r) => r.submission?.total).filter((x) => x);
  const common = totals.length ? Object.entries(totals.reduce((m, t) => ((m[t] = (m[t] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0] : null;
  const outOf = h('input', { type: 'number', min: 1, max: 500, step: 'any', value: task.marks || common || '', class: 'wt-outof', title: 'Total marks for this task' });
  const total = () => Number(outOf.value) || null;

  const classes = [...new Set(roster.flatMap((r) => String(r.classes || '').split(', ').filter(Boolean)))].sort();
  const classSel = select([{ value: '', label: 'All classes' }, ...classes.map((c) => ({ value: c, label: c }))], '');
  const statusSel = select([{ value: '', label: 'Every status' }, { value: 'submitted', label: '📬 To mark' }, { value: 'marked', label: '✅ Marked' }, { value: 'incomplete', label: '⚠️ Incomplete' }, { value: 'missing', label: '✖ Not submitted / not started' }, { value: 'draft', label: '📝 Draft' }], query.get('s') || '');
  const search = h('input', { type: 'search', placeholder: 'Search students…' });
  const statsBox = h('div', { class: 'stats' });
  const tableBox = h('div', { class: 'table-wrap' });

  const shown = () => {
    const t = search.value.trim().toLowerCase();
    return roster.filter((r) => (!classSel.value || String(r.classes || '').split(', ').includes(classSel.value))
      && (!t || `${r.full_name} ${r.username || ''} ${r.student_code || ''}`.toLowerCase().includes(t))
      && (!statusSel.value || (statusSel.value === 'missing' ? (!r.submission || r.submission.status === 'not_submitted') : r.submission?.status === statusSel.value)));
  };

  async function save(r, { status, score, tot, comment, mode }) {
    const s = r.submission || {};
    const row = await rpc('mark_written_task', {
      p_page: page.id, p_key: task.key, p_student: r.student_id,
      p_status: status ?? s.status ?? 'submitted',
      p_score: score === undefined ? s.score ?? null : score,
      p_total: tot === undefined ? (s.total ?? total()) : tot,
      p_comment: comment === undefined ? s.comment ?? null : comment,
      p_mode: mode ?? null,
    });
    r.submission = row;
    return row;
  }

  function drawStats() {
    const list = shown();
    const st = (k) => list.filter((r) => (k === 'missing' ? !r.submission || ['not_submitted', 'draft'].includes(r.submission.status) : r.submission?.status === k)).length;
    const marked = list.filter((r) => r.submission?.status === 'marked' && r.submission.score !== null && r.submission.total);
    const avg = marked.length ? Math.round(marked.reduce((a, r) => a + Number(r.submission.score) / Number(r.submission.total), 0) / marked.length * 100) : null;
    statsBox.replaceChildren(
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(st('submitted'))), h('div', { class: 'stat-label' }, '📬 To mark')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(st('marked'))), h('div', { class: 'stat-label' }, '✅ Marked')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(st('incomplete'))), h('div', { class: 'stat-label' }, '⚠️ Incomplete')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(st('missing'))), h('div', { class: 'stat-label' }, '✖ Not in yet')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, avg === null ? '—' : `${avg}%`), h('div', { class: 'stat-label' }, 'Class average')));
  }

  function draw() {
    drawStats();
    const list = shown();
    if (!roster.length) { tableBox.replaceChildren(h('div', { class: 'empty' }, 'No students yet. Students appear here when they are in a class whose level matches this course.')); return; }
    if (!list.length) { tableBox.replaceChildren(h('div', { class: 'empty' }, 'Nobody matches these filters.')); return; }
    tableBox.replaceChildren(h('table', { class: 'tbl wmark' },
      h('thead', h('tr', ['Student', 'Class', 'Status', 'How', 'Handed in', 'Score', 'Comment', ''].map((x) => h('th', x)))),
      h('tbody', list.map((r) => {
        const s = r.submission;
        const scoreIn = h('input', { type: 'number', min: 0, step: 'any', class: 'wmark-score', value: s?.score ?? '', placeholder: '–', title: 'Type a score and press Enter to save it as marked' });
        const saveScore = async () => {
          const v = scoreIn.value === '' ? null : Number(scoreIn.value);
          if (v === (s?.score === null || s?.score === undefined ? null : Number(s.score))) return;
          if (v !== null && total() && v > total()) { toast(`Score is more than ${total()}.`, 'err'); return; }
          scoreIn.disabled = true;
          try {
            await save(r, { status: v === null ? (s?.status === 'marked' ? 'submitted' : s?.status || 'submitted') : 'marked', score: v, tot: s?.total ?? total(), mode: !s?.mode ? 'offline' : null });
            toast(`Saved ${r.full_name}`); draw();
          } catch (e) { errorToast(e); scoreIn.disabled = false; }
        };
        scoreIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveScore(); } });
        scoreIn.addEventListener('change', saveScore);
        return h('tr', { class: s?.status === 'submitted' ? 'wmark-todo' : '' },
          h('td', { 'data-label': 'Student' }, h('strong', r.full_name || r.username), r.student_code ? h('div', { class: 'muted small' }, r.student_code) : null),
          h('td', { 'data-label': 'Class', class: 'muted small' }, r.classes || '—'),
          h('td', { 'data-label': 'Status' }, statusChip(s?.status)),
          h('td', { 'data-label': 'How', title: MODES[s?.mode]?.label || '' }, s?.mode ? `${MODES[s.mode].icon} ${MODES[s.mode].label}` : '—'),
          h('td', { 'data-label': 'Handed in', class: 'small' }, s?.submitted_at ? fmtDate(s.submitted_at) : '—'),
          h('td', { 'data-label': 'Score', class: 'nowrap' }, scoreIn, h('span', { class: 'muted' }, ` / ${fmtNum(s?.total ?? total())}`)),
          h('td', { 'data-label': 'Comment', class: 'small wmark-comment' }, s?.comment || ''),
          h('td', { class: 'nowrap' }, h('button', { class: `btn small ${s?.status === 'submitted' ? '' : 'ghost'}`, onclick: () => openMarker(r) }, s?.status === 'submitted' ? '✍️ Mark' : 'Open')));
      }))));
  }

  // Full marking panel: the student's work beside score, status and comment.
  function openMarker(r) {
    const list = shown(); const idx = list.indexOf(r);
    const s = r.submission || {};
    const score = h('input', { type: 'number', min: 0, step: 'any', value: s.score ?? '' });
    const tot = h('input', { type: 'number', min: 1, step: 'any', value: s.total ?? total() ?? '' });
    const status = select([
      { value: 'marked', label: '✅ Marked' }, { value: 'submitted', label: '📬 Submitted (not marked yet)' },
      { value: 'incomplete', label: '⚠️ Incomplete (student can resubmit)' }, { value: 'not_submitted', label: '✖ Not submitted' },
      { value: 'draft', label: '📝 Draft (student still working)' },
    ], s.status === 'submitted' || !s.status ? 'marked' : s.status);
    const comment = h('textarea', { rows: 4, value: s.comment || '', placeholder: 'Feedback the student will see' });
    const paper = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.mode === 'offline' }), ' Handed in on paper');
    const chips = h('div', { class: 'wmark-chips' }, QUICK.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => { comment.value = comment.value ? `${comment.value.trim()} ${t}` : t; comment.focus(); } }, t)));
    score.addEventListener('input', () => { if (score.value !== '' && status.value !== 'marked') status.value = 'marked'; });
    const err = h('div', { class: 'form-error' });
    async function doSave(next) {
      err.textContent = '';
      const sc = score.value === '' ? null : Number(score.value); const tt = tot.value === '' ? null : Number(tot.value);
      if (status.value === 'marked' && sc === null) { err.textContent = 'Enter a score to mark it, or choose another status.'; return; }
      if (sc !== null && tt !== null && sc > tt) { err.textContent = 'Score is more than the total.'; return; }
      try {
        await save(r, { status: status.value, score: sc, tot: tt, comment: comment.value.trim() || null, mode: paper.querySelector('input').checked ? 'offline' : null });
        m.close(); draw(); toast(`Saved ${r.full_name}`);
        if (next) { const nx = shown().slice(idx + 1).find((x) => x.submission?.status === 'submitted') || shown()[idx + 1]; if (nx) openMarker(nx); }
      } catch (e) { err.textContent = e.message; }
    }
    const work = s.status ? answerView(s, { empty: s.mode === 'offline' ? 'Handed in on paper.' : 'Nothing typed or uploaded.' }) : h('div', { class: 'empty' }, 'Nothing handed in yet. If you have their paper, tick “Handed in on paper” and enter the score.');
    const body = h('div', { class: 'wmark-panel' },
      h('div', { class: 'wmark-work' }, work),
      h('form', { class: 'stack wmark-form', onsubmit: (e) => { e.preventDefault(); doSave(false); } },
        h('div', { class: 'muted small' }, `${r.classes || ''}${s.submitted_at ? ` · handed in ${fmtDate(s.submitted_at)}` : ''}`),
        h('div', { class: 'wmark-scorebox' }, field('Score', score), h('span', { class: 'wmark-slash' }, '/'), field('Out of', tot)),
        field('Status', status), paper, field('Comment', comment), chips, err,
        h('div', { class: 'actions' },
          h('button', { type: 'submit', class: 'btn ghost' }, 'Save'),
          h('button', { type: 'button', class: 'btn', onclick: () => doSave(true) }, 'Save & next ›'))));
    const m = modal(`${r.full_name || r.username} · ${page.title}`, body, { wide: true });
    m.el.classList.add('wmark-modal');
    setTimeout(() => score.focus(), 50);
  }

  async function markMissing() {
    const list = shown().filter((r) => !r.submission || r.submission.status === 'draft');
    if (!list.length) { toast('Everyone shown has handed something in.'); return; }
    if (!await confirmBox(`Mark ${list.length} student(s) with nothing handed in as “Not submitted”? They can still submit later.`, { okText: 'Mark not submitted' })) return;
    let n = 0;
    for (const r of list) { try { await save(r, { status: 'not_submitted', score: null, tot: total() }); n++; } catch (e) { errorToast(e); break; } }
    toast(`${n} marked as not submitted.`); draw();
  }

  function exportCsv() {
    const rows = [['Student', 'Username', 'Code', 'Class', 'Status', 'How', 'Handed in', 'Score', 'Out of', 'Percent', 'Comment']];
    shown().forEach((r) => {
      const s = r.submission || {};
      rows.push([r.full_name, r.username || '', r.student_code || '', r.classes || '', STATUS[s.status || 'none'].short, MODES[s.mode]?.label || '', s.submitted_at ? new Date(s.submitted_at).toLocaleString() : '',
        s.score ?? '', s.total ?? '', s.score !== null && s.score !== undefined && s.total ? Math.round((s.score / s.total) * 100) : '', s.comment || '']);
    });
    downloadText(`${page.title.replace(/[^\w ]+/g, '').slice(0, 60)} marks.csv`, toCSV(rows));
  }

  outOf.addEventListener('change', draw);
  [classSel, statusSel].forEach((x) => { x.onchange = draw; });
  search.oninput = debounce(draw, 150);
  add(root,
    h('div', { class: 'crumbs' }, h('a', { href: '#/staff/written' }, 'Written work'), ' › ', course?.title || '', ' › ', chapter?.title || ''),
    pageHead(page.title, task.title !== 'Your answers' ? task.title : 'Mark each student: score, total, comment and status. Students see their mark and comment on the page.',
      h('a', { class: 'btn ghost', href: `#/staff/learn/page/${page.id}` }, '👀 View page'),
      h('button', { class: 'btn ghost', onclick: exportCsv }, '⬇ Export CSV')),
    tasks.length > 1 ? h('div', { class: 'seg' }, tasks.map((t) => h('a', { class: `seg-btn ${t.key === task.key ? 'on' : ''}`, href: `#/staff/written/${page.id}?k=${encodeURIComponent(t.key)}` }, t.title))) : null,
    statsBox,
    card(null,
      h('div', { class: 'filters' }, search, classSel, statusSel,
        h('label', { class: 'wt-outof-label' }, 'Out of ', outOf),
        h('button', { class: 'btn ghost small', onclick: markMissing, title: 'For students who have not handed anything in' }, '✖ Mark missing as not submitted')),
      h('p', { class: 'muted small' }, 'Tip: for work handed in on paper, type the score in the table and press Enter. It is saved as marked.'),
      tableBox));
  draw();
}
