import { sb, q, rpc } from '../../supa.js';
import { router } from '../../app.js';
import { h, card, pageHead, table, fmtDate, scoreText, statusBadge, stat, pct, toCSV, downloadText, levelLabel, add, modal, toast, errorToast, confirmBox, badge } from '../../ui.js';
import { buildReport, buildSolvedPaper, printDocs, REPORT_RELEASE_OPTS, SOLUTIONS_OPTS, optLabel, lcFirst } from '../../report.js';

export default async function assignment(root, { params }) {
  const a = await q(sb.from('assignments').select('*, test:tests(id, title, report_release, report_detail, reveal_answers), batch:batches(name, level), student:profiles!assignments_student_id_fkey(full_name)').eq('id', params.id).maybeSingle());
  if (!a) { add(root, pageHead('Assignment not found')); return; }
  const [roster, attempts, testQuestions] = await Promise.all([
    q(sb.from('assignment_roster').select('student_id').eq('assignment_id', a.id)),
    q(sb.from('attempts').select('id, student_id, attempt_no, status, score, max_score, item_scores, started_at, submitted_at').eq('assignment_id', a.id).order('attempt_no')),
    q(sb.from('test_questions').select('question_id, position, marks, question:questions(id, type, chapter_code, source_ref, marks)').eq('test_id', a.test.id).order('position')),
  ]);
  const ids = [...new Set([...roster.map((r) => r.student_id), ...attempts.map((x) => x.student_id)])];
  const people = ids.length ? await q(sb.from('profiles').select('id, full_name, student_code').in('id', ids)) : [];
  const rows = people.map((p) => {
    const mine = attempts.filter((x) => x.student_id === p.id);
    const done = mine.filter((x) => x.status !== 'in_progress');
    const best = done.reduce((b, x) => (!b || Number(x.score) / Number(x.max_score || 1) > Number(b.score) / Number(b.max_score || 1) ? x : b), null);
    const latest = mine[mine.length - 1];
    return { ...p, attempts: mine, best, latest };
  }).sort((x, y) => x.full_name.localeCompare(y.full_name));

  const finished = rows.filter((r) => r.best);
  const avg = finished.length ? finished.reduce((s, r) => s + Number(r.best.score || 0) / Number(r.best.max_score || 1), 0) / finished.length : null;

  const exportCsv = () => downloadText(`${a.test.title.replace(/\W+/g, '_')}_results.csv`, toCSV([
    ['Student', 'Code', 'Status', 'Best score', 'Max', 'Percent', 'Attempts', 'Submitted'],
    ...rows.map((r) => [r.full_name, r.student_code || '', r.latest ? r.latest.status : 'not started', r.best?.score ?? '', r.best?.max_score ?? '', r.best ? pct(r.best.score, r.best.max_score) : '', r.attempts.length, r.best?.submitted_at || '']),
  ]));

  // ---------- Release + PDF export ----------
  const usesManual = a.test.report_release === 'manual' || a.test.reveal_answers === 'manual';
  const releaseCard = card('Results for students', h('div', { class: 'release-row' },
    h('div', { class: 'small' },
      h('div', 'Score & report: ', h('strong', lcFirst(optLabel(REPORT_RELEASE_OPTS, a.test.report_release || 'after_submit'))),
        a.test.report_detail === 'score_only' ? ' (score only)' : ''),
      h('div', 'Solved paper: ', h('strong', lcFirst(optLabel(SOLUTIONS_OPTS, a.test.reveal_answers)))),
      usesManual ? h('div', { class: 'muted' }, a.results_released_at ? `Released ${fmtDate(a.results_released_at)}.` : 'Not released yet.') : null),
    h('div', { class: 'actions', style: { marginLeft: 'auto' } },
      usesManual ? h('button', { class: a.results_released_at ? 'btn ghost' : 'btn', onclick: async () => {
        const on = !a.results_released_at;
        if (!(await confirmBox(on ? 'Release results to every student in this assignment now?' : 'Hide the released results again?', { okText: on ? 'Release results' : 'Hide again' }))) return;
        try { await rpc('release_assignment_results', { p_assignment: a.id, p_release: on }); toast(on ? 'Results released' : 'Results hidden'); router(); } catch (e) { errorToast(e); }
      } }, a.results_released_at ? 'Hide results again' : 'Release results') : null,
      h('button', { class: 'btn ghost', disabled: !finished.length || null, onclick: exportDialog }, '⤓ All reports (PDF)'))));

  function exportDialog() {
    const rep = h('input', { type: 'checkbox', checked: true });
    const sol = h('input', { type: 'checkbox' });
    const go = h('button', { class: 'btn', onclick: async () => {
      if (!rep.checked && !sol.checked) return toast('Tick at least one', 'err');
      go.disabled = true; go.textContent = 'Loading…';
      try {
        const picks = finished.map((r) => r.best);
        const [papers, comments] = await Promise.all([
          Promise.all(picks.map((x) => rpc('get_attempt_paper', { p_attempt: x.id }))),
          q(sb.from('comments').select('id, body, created_at, attempt_id, visible_to_student, author:profiles!comments_author_id_fkey(full_name)')
            .in('attempt_id', picks.map((x) => x.id)).eq('visible_to_student', true).order('created_at')),
        ]);
        const docs = [];
        for (const p of papers) {
          if (rep.checked) docs.push(buildReport(p, { comments: comments.filter((c) => c.attempt_id === p.attempt.id), print: true }));
          if (sol.checked) docs.push(buildSolvedPaper(p, { print: true }));
        }
        m.close();
        printDocs(`${a.test.title} - ${a.batch?.name || a.student?.full_name || ''} - ${rep.checked && sol.checked ? 'Reports and solved papers' : rep.checked ? 'Reports' : 'Solved papers'}`, docs);
      } catch (e) { errorToast(e); go.disabled = false; go.textContent = 'Make PDF'; }
    } }, 'Make PDF');
    const m = modal('Export PDF', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, `One PDF for the ${finished.length} student(s) who submitted (best attempt each), each starting on a new page. In the print window choose "Save as PDF".`),
      h('label', { class: 'check' }, rep, 'Result reports'),
      h('label', { class: 'check' }, sol, 'Solved papers (questions, their answers, correct answers, mark scheme)'),
      h('div', { class: 'actions' }, go)));
  }

  // ---------- Question-level Item Analytics ----------
  const itemRows = testQuestions.map((tq, i) => {
    const qMax = Number(tq.marks ?? tq.question?.marks ?? 1);
    const scoredList = finished
      .map((r) => r.best?.item_scores?.[tq.question_id])
      .filter((v) => v !== undefined && v !== null);
    const avgScore = scoredList.length ? scoredList.reduce((s, v) => s + Number(v), 0) / scoredList.length : null;
    const avgRate = avgScore !== null && qMax > 0 ? avgScore / qMax : null;
    const fullCredit = scoredList.filter((v) => Number(v) >= qMax).length;
    return {
      num: i + 1,
      type: tq.question?.type || 'mcq',
      chapter: tq.question?.chapter_code || '—',
      ref: tq.question?.source_ref || '',
      max: qMax,
      graded: scoredList.length,
      avgRate,
      fullCredit,
    };
  });

  const analyticsCard = finished.length && itemRows.length
    ? card('Question-level item analytics', table([
      { label: 'Q#', render: (x) => `Q${x.num}` },
      { label: 'Type', render: (x) => badge(x.type === 'mcq' ? 'MCQ' : 'Structured', x.type === 'mcq' ? 'info' : 'warn') },
      { label: 'Chapter / Ref', render: (x) => h('span', badge(x.chapter), x.ref ? h('span', { class: 'muted small' }, ` ${x.ref}`) : null) },
      { label: 'Avg score', render: (x) => (x.avgRate === null ? '—' : badge(pct(x.avgRate, 1), x.avgRate >= 0.7 ? 'good' : x.avgRate >= 0.4 ? 'warn' : 'bad')) },
      { label: 'Full marks', render: (x) => (x.graded ? `${x.fullCredit} / ${x.graded}` : '—') },
    ], itemRows))
    : null;

  add(root,
    pageHead(a.test.title, `${a.batch ? `${a.batch.name} (${levelLabel(a.batch.level)})` : a.student?.full_name} · due ${fmtDate(a.due_at)} · ${a.max_attempts} attempt(s) allowed`,
      h('a', { class: 'btn ghost', href: `#/staff/tests/${a.test.id}` }, 'Open test'),
      h('button', { class: 'btn ghost', onclick: exportCsv }, 'Export CSV')),
    h('div', { class: 'stats' },
      stat('Students', rows.length), stat('Submitted', finished.length),
      stat('Not started', rows.filter((r) => !r.attempts.length).length),
      stat('Class average', avg === null ? '—' : pct(avg, 1))),
    releaseCard,
    card('Students', table([
      { label: 'Student', render: (r) => h('a', { href: `#/staff/students/${r.id}`, onclick: (e) => e.stopPropagation() }, r.full_name) },
      { label: 'Status', render: (r) => (r.latest ? statusBadge(r.latest.status) : h('span', { class: 'muted' }, 'Not started')) },
      { label: 'Best score', render: (r) => scoreText(r.best) },
      { label: 'Attempts', render: (r) => r.attempts.length },
      { label: 'Submitted', render: (r) => fmtDate(r.best?.submitted_at) },
    ], rows, { empty: 'No students in this assignment.', onRow: (r) => { if (r.latest) location.hash = `#/staff/attempts/${(r.best || r.latest).id}`; } })),
    analyticsCard);
}
