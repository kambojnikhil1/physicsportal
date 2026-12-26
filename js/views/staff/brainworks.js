// Admin: the Brainworks learners on one page. Add any learner to a class, follow
// tests, written work, course pages and simulators, print or download reports.
// One database call (bw_report, SQL 0024). Practice scores are not here: the
// portal tells learners that practice stays private.
import { sb, q, rpc } from '../../supa.js';
import { h, add, clear, card, pageHead, stat, table, modal, select, field, toast, errorToast, confirmBox, debounce, fmtDate, levelLabel, toCSV, downloadText } from '../../ui.js';
import { printDocs } from '../../report.js';
import { PORTAL_NAME } from '../../config.js';

const PERIODS = [['', 'All time'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['365', 'Last 12 months']];
const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v)}%`);
const mean = (list) => (list.length ? list.reduce((a, b) => a + Number(b), 0) / list.length : null);
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

export default async function brainworks(root) {
  const f = { batch: '', days: '' , text: '' };
  let rows = []; let classes = [];
  const box = h('div'); const top = h('div', { class: 'stats' });
  const pick = h('select', { 'aria-label': 'Class', onchange: (e) => { f.batch = e.target.value; load(); } });

  async function load() {
    try { rows = await rpc('bw_report', { p_batch: f.batch || null, p_from: f.days ? day(Number(f.days)) : null, p_to: null }); } catch (e) {
      clear(top); clear(box).append(h('div', { class: 'empty-state' }, h('h2', 'Brainworks is almost ready'),
        h('p', { class: 'muted' }, /bw_report|schema cache/i.test(e.message) ? 'Run supabase/migrations/0024_one_learner.sql in the Supabase SQL Editor, then reload this page.' : e.message)));
      return;
    }
    draw();
  }
  const shown = () => rows.filter((r) => !f.text || [r.name, r.login, r.code].some((v) => (v || '').toLowerCase().includes(f.text)));

  function draw() {
    const list = shown();
    clear(top).append(
      stat('Learners', new Set(list.map((r) => r.id)).size),
      stat('Average test score', pct(mean(list.filter((r) => r.avg !== null).map((r) => r.avg)))),
      stat('Tests missed', list.reduce((n, r) => n + r.missed, 0)),
      stat('Active in the last 7 days', list.filter((r) => r.last && Date.now() - new Date(r.last) < 7 * 864e5).length));
    clear(box).append(table([
      { label: 'Learner', render: (r) => h('div', h('strong', r.name || '(no name)'), h('div', { class: 'muted small' }, [r.code, r.login].filter(Boolean).join(' · '))) },
      { label: 'Class', render: (r) => r.class },
      { label: 'Tests', render: (r) => `${r.tests} of ${r.set}` },
      { label: 'Average', render: (r) => pct(r.avg) },
      { label: 'Missed', render: (r) => r.missed || '—' },
      { label: 'Written work', render: (r) => (r.written ? `${r.written}${r.written_avg === null ? '' : ` · ${pct(r.written_avg)}`}` : '—') },
      { label: 'Pages done', render: (r) => r.pages },
      { label: 'Sim missions', render: (r) => r.missions },
      { label: 'Last active', render: (r) => (r.last ? fmtDate(r.last, false) : '—') },
      { label: '', class: 'right', render: (r) => h('div', { class: 'row-actions' },
        h('button', { class: 'btn ghost small', onclick: (e) => { e.stopPropagation(); printDocs(`${r.name} report`, [learnerDoc(r)]); } }, 'Report'),
        h('button', { class: 'btn ghost small danger-text', onclick: (e) => { e.stopPropagation(); remove(r); } }, 'Remove')) },
    ], list, { empty: classes.length ? 'No learners here yet. Press “Add learners”.' : 'Make a class first (Classes → New class).', onRow: (r) => { location.hash = `#/staff/students/${r.id}`; } }));
  }

  async function remove(r) {
    if (!(await confirmBox(`Take ${r.name} out of ${r.class}? The account, tests and marks are kept.`, { okText: 'Remove' }))) return;
    try { await rpc('bw_remove', { p_batch: r.batch, p_student: r.id }); toast('Removed from the class'); load(); } catch (e) { errorToast(e); }
  }

  async function addLearners() {
    if (!classes.length) { toast('Make a class first (Classes → New class).', 'warn'); return; }
    const batch = select(classes.map((b) => ({ value: b.id, label: `${b.name} · ${levelLabel(b.level)}` })), f.batch || classes[0].id);
    const list = h('div', { class: 'check-list tall' }); const picked = new Map(); const count = h('span', { class: 'muted small' });
    const go = h('button', { class: 'btn', disabled: true, onclick: async () => {
      go.disabled = true;
      try { const n = await rpc('bw_add', { p_batch: batch.value, p_students: [...picked.keys()] }); toast(`${n} added`); m.close(); load(); } catch (e) { errorToast(e); go.disabled = false; }
    } }, 'Add to class');
    const show = () => { count.textContent = picked.size ? [...picked.values()].join(', ') : 'Nobody picked yet'; go.disabled = !picked.size; };
    let job = 0;
    const find = async (text) => {
      const my = ++job;
      try {
        let query = sb.from('profiles').select('id, full_name, username, student_code').eq('role', 'student').eq('is_active', true).order('full_name').limit(40);
        const t = text.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
        if (t) query = query.or(`full_name.ilike.%${t}%,username.ilike.%${t}%,student_code.ilike.%${t}%`);
        const people = await q(query);
        if (my !== job) return;
        clear(list).append(...(people.length ? people.map((p) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: picked.has(p.id),
          onchange: (e) => { e.target.checked ? picked.set(p.id, p.full_name || p.username) : picked.delete(p.id); show(); } }), p.full_name || '(no name)', h('span', { class: 'muted small' }, ` ${p.username || ''}`)))
          : [h('span', { class: 'muted small' }, 'No match.')]));
      } catch (e) { errorToast(e); }
    };
    const m = modal('Add learners to Brainworks', h('div', { class: 'stack' }, field('Class', batch),
      h('input', { type: 'search', placeholder: 'Search every learner by name or username', oninput: debounce((e) => find(e.target.value)) }),
      list, count, h('div', { class: 'actions' }, go)));
    show(); find('');
  }

  // ---------- Reports ----------
  const scope = () => [f.batch ? classes.find((b) => b.id === f.batch)?.name : 'All Brainworks classes', PERIODS.find(([v]) => v === f.days)[1]].join(' · ');
  const head = (title, sub) => h('div', { class: 'rp-head' }, h('div', { class: 'rp-brand' }, h('span', { class: 'rp-logo' }, '⚛'), PORTAL_NAME, h('span', { class: 'rp-kind' }, 'Brainworks')),
    h('h1', { class: 'rp-title' }, title), h('p', { class: 'muted' }, sub));
  const grid = (heads, body) => h('table', { class: 'bw-print' }, h('thead', h('tr', heads.map((x) => h('th', x)))), h('tbody', body.map((r) => h('tr', r.map((x) => h('td', String(x ?? '—')))))));
  const classDoc = () => h('div', { class: 'rp' }, head('Class report', `${scope()} · ${fmtDate(new Date().toISOString(), false)}`),
    grid(['Learner', 'Class', 'Tests done', 'Average', 'Missed', 'Written work', 'Pages', 'Missions', 'Last active'],
      shown().map((r) => [r.name, r.class, `${r.tests} of ${r.set}`, pct(r.avg), r.missed, r.written, r.pages, r.missions, r.last ? fmtDate(r.last, false) : '—'])));
  const learnerDoc = (r) => h('div', { class: 'rp' }, head(r.name, `${r.class} · ${levelLabel(r.level)} · ${PERIODS.find(([v]) => v === f.days)[1]} · ${fmtDate(new Date().toISOString(), false)}`),
    grid(['Tests done', 'Average', 'Missed', 'Written work', 'Pages done', 'Simulator missions'], [[`${r.tests} of ${r.set}`, pct(r.avg), r.missed, r.written_avg === null ? r.written : `${r.written} (${pct(r.written_avg)})`, r.pages, r.missions]]),
    h('h2', 'Tests'), r.tests_list ? grid(['Test', 'Best score', 'Date'], r.tests_list.map((t) => [t.title, pct(t.pct), fmtDate(t.at, false)])) : h('p', 'No tests finished in this period.'),
    h('h2', 'Teacher’s comment'), h('div', { class: 'bw-comment' }));
  const need = (fn) => () => (shown().length ? fn() : toast('No learners to report on yet.', 'warn'));
  const csv = () => downloadText('brainworks-report.csv', toCSV([['name', 'username', 'code', 'class', 'tests_done', 'tests_set', 'average_percent', 'missed', 'written', 'written_percent', 'pages_done', 'missions', 'last_active'],
    ...shown().map((r) => [r.name, r.login, r.code, r.class, r.tests, r.set, r.avg, r.missed, r.written, r.written_avg, r.pages, r.missions, r.last ? r.last.slice(0, 10) : ''].map((v) => v ?? ''))]));

  classes = await q(sb.from('batches').select('id, name, level').eq('cohort', 'bw').eq('archived', false).order('name'));
  pick.append(h('option', { value: '' }, 'All classes'), ...classes.map((b) => h('option', { value: b.id }, b.name)));
  add(root,
    pageHead('Brainworks', 'Your own learners, kept apart from everyone else who uses the portal.',
      h('button', { class: 'btn ghost', onclick: need(csv) }, 'Spreadsheet (CSV)'),
      h('button', { class: 'btn ghost', onclick: need(() => printDocs('Brainworks class report', [classDoc()])) }, 'Class report'),
      h('button', { class: 'btn ghost', onclick: need(() => printDocs('Brainworks learner reports', shown().map(learnerDoc))) }, 'All learner reports'),
      h('button', { class: 'btn', onclick: addLearners }, '+ Add learners')),
    top,
    card(null, h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: 'Search', oninput: debounce((e) => { f.text = e.target.value.trim().toLowerCase(); draw(); }) }), pick,
      select(PERIODS.map(([value, label]) => ({ value, label })), '', { 'aria-label': 'Period', onchange: (e) => { f.days = e.target.value; load(); } })), box),
    h('p', { class: 'muted small' }, 'Practice scores are not shown: learners are told that practice stays private.'));
  await load();
}
