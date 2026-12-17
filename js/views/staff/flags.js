// Staff inbox for "Report a problem" flags on questions (migration 0019).
// Reports are grouped by question so repeat reports show together.
import { sb, q, rpc } from '../../supa.js';
import { h, clear, card, pageHead, select, toast, errorToast, fmtDate, badge, modal, add } from '../../ui.js';
import { renderQuestion, snippet } from '../../render.js';
import { REASONS, reasonOf, PLACES, markSeen, refreshAlerts, countsFor } from '../../flags.js';

const STATUS = [
  { value: 'open', label: 'Open' }, { value: 'fixed', label: 'Fixed' }, { value: 'dismissed', label: 'Dismissed' },
];
const statusLabel = (s) => STATUS.find((x) => x.value === s)?.label || s;

const SELECT = `id, question_id, reason, message, place, place_label, attempt_id, status, staff_note, handled_at, created_at, created_by,
  who:profiles!question_flags_created_by_fkey(full_name, role, student_code),
  handler:profiles!question_flags_handled_by_fkey(full_name),
  question:questions(id, source_ref, stem, type, question_number, chapter_code, is_active, paper:papers(code))`;

export default async function flags(root, { session, query }) {
  const admin = session.profile.role === 'admin';
  const onlyQ = query?.get('q') || '';
  const f = { status: onlyQ ? '' : 'open', reason: '' };
  const listBox = h('div', { class: 'stack' });
  const summary = h('p', { class: 'muted small' });

  async function load() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    let rows;
    try {
      let qry = sb.from('question_flags').select(SELECT).order('created_at', { ascending: false }).limit(500);
      if (f.status) qry = qry.eq('status', f.status);
      if (f.reason) qry = qry.eq('reason', f.reason);
      if (onlyQ) qry = qry.eq('question_id', onlyQ);
      rows = await q(qry);
    } catch (e) {
      clear(listBox).append(h('div', { class: 'card error-card' }, h('h2', 'Question reports are not switched on yet'),
        h('p', 'Run supabase/migrations/0019_question_flags.sql in the Supabase SQL Editor, then reload this page.'),
        h('p', { class: 'muted small' }, e.message)));
      return;
    }
    // Group by question, busiest first.
    const groups = new Map();
    for (const r of rows) {
      if (!groups.has(r.question_id)) groups.set(r.question_id, { question: r.question, id: r.question_id, items: [] });
      groups.get(r.question_id).items.push(r);
    }
    const list = [...groups.values()].sort((a, b) => (open(b) - open(a)) || (b.items.length - a.items.length)
      || (new Date(b.items[0].created_at) - new Date(a.items[0].created_at)));
    const totals = await countsFor(list.map((g) => g.id));
    summary.textContent = rows.length
      ? `${rows.length} report${rows.length === 1 ? '' : 's'} on ${list.length} question${list.length === 1 ? '' : 's'}.`
      : '';
    clear(listBox).append(list.length ? list.map((g) => groupCard(g, totals.get(g.id)))
      : h('div', { class: 'empty' }, f.status === 'open' ? '🎉 No open reports. Every flagged question has been handled.' : 'No reports here.'));
  }
  const open = (g) => g.items.filter((r) => r.status === 'open').length;

  function groupCard(g, total) {
    const qq = g.question;
    const people = new Set(g.items.map((r) => r.created_by)).size;
    const openIds = g.items.filter((r) => r.status === 'open').map((r) => r.id);
    const tally = {};
    for (const r of g.items) tally[r.reason] = (tally[r.reason] || 0) + 1;
    const note = h('input', { placeholder: 'Note for the students who reported it (optional), e.g. "Answer key fixed to C"', maxlength: 1000 });
    const ref = qq ? [qq.source_ref || qq.paper?.code, qq.question_number && !qq.source_ref ? `Q${qq.question_number}` : null, qq.chapter_code].filter(Boolean).join(' · ') : 'Question deleted';
    const earlier = total && total.total > g.items.length ? total.total - g.items.length : 0;

    return h('section', { class: `card flag-group ${openIds.length ? 'has-open' : ''}` },
      h('div', { class: 'flag-group-head' },
        h('div',
          h('div', { class: 'flag-ref' }, h('strong', ref), qq && !qq.is_active ? badge('Hidden', 'bad') : null),
          h('div', { class: 'flag-tally' },
            badge(`⚑ ${g.items.length} report${g.items.length === 1 ? '' : 's'}`, openIds.length ? 'warn' : ''),
            people > 1 ? badge(`Repeated by ${people} people`, 'bad') : null,
            earlier ? h('a', { class: 'muted small', href: `#/staff/flags?q=${g.id}` }, `+${earlier} earlier`) : null,
            Object.entries(tally).map(([k, n]) => h('span', { class: 'flag-chip' }, `${reasonOf(k).icon} ${reasonOf(k).label}${n > 1 ? ` ×${n}` : ''}`)))),
        h('div', { class: 'actions' },
          qq ? h('button', { class: 'btn ghost small', onclick: () => showQuestion(g.id) }, 'View question') : null,
          qq ? h('a', { class: 'btn ghost small', href: `#/staff/questions?q=${g.id}${admin ? '&edit=1' : ''}` }, admin ? '✎ Open in editor' : 'Open in question bank') : null)),
      qq ? h('p', { class: 'flag-stem' }, snippet(qq.stem, 200)) : null,
      h('div', { class: 'flag-items' }, g.items.map(itemRow)),
      openIds.length ? h('div', { class: 'flag-bulk' }, note,
        h('div', { class: 'actions' },
          h('button', { class: 'btn small', onclick: () => setStatus(openIds, 'fixed', note.value) }, `✓ Mark fixed${openIds.length > 1 ? ` (${openIds.length})` : ''}`),
          h('button', { class: 'btn ghost small', onclick: () => setStatus(openIds, 'dismissed', note.value) }, 'Dismiss — nothing wrong'))) : null);
  }

  function itemRow(r) {
    const who = r.who?.full_name || (r.created_by === session.user.id ? 'You' : 'A student');
    return h('div', { class: `flag-item st-${r.status}` },
      h('div', { class: 'flag-item-head' },
        h('span', h('strong', who), r.who?.role && r.who.role !== 'student' ? ' ' : null, r.who?.role && r.who.role !== 'student' ? badge(r.who.role) : null,
          h('span', { class: 'muted small' }, ` · ${PLACES[r.place] || r.place}${r.place_label ? `: ${r.place_label}` : ''} · ${fmtDate(r.created_at)}`)),
        h('span', select(STATUS, r.status, { class: 'small-select', 'aria-label': 'Status', onchange: (e) => setStatus([r.id], e.target.value) }))),
      h('div', { class: 'flag-reason-line' }, `${reasonOf(r.reason).icon} ${reasonOf(r.reason).label}`),
      r.message ? h('p', { class: 'pre flag-msg' }, r.message) : null,
      r.attempt_id ? h('a', { class: 'small', href: `#/staff/attempts/${r.attempt_id}` }, 'Open their test attempt') : null,
      r.status !== 'open' ? h('div', { class: 'muted small' }, `${statusLabel(r.status)} by ${r.handler?.full_name || 'staff'} · ${fmtDate(r.handled_at)}${r.staff_note ? ` · “${r.staff_note}”` : ''}`) : null);
  }

  async function setStatus(ids, status, note) {
    try {
      const n = await rpc('set_question_flags', { p_ids: ids, p_status: status, p_note: note || null });
      toast(n ? `${n} report${n === 1 ? '' : 's'} marked ${statusLabel(status).toLowerCase()}` : 'Nothing changed (that student already has an open report on this question).', n ? 'ok' : 'warn');
      refreshAlerts({ quiet: true });
      load();
    } catch (e) { errorToast(e); }
  }

  async function showQuestion(id) {
    try {
      const qq = await q(sb.from('questions').select('*').eq('id', id).single());
      modal(qq.source_ref || 'Question', renderQuestion(qq, { showKey: true, schemeOpen: true }), { wide: true });
    } catch (e) { errorToast(e); }
  }

  add(root,
    pageHead(onlyQ ? 'Reports on one question' : 'Flagged questions',
      'Problems students reported with questions in tests, quizzes and practice. Reports on the same question are grouped together.',
      onlyQ ? h('a', { class: 'btn ghost', href: '#/staff/flags' }, '← All reports') : null),
    card(null,
      h('div', { class: 'filters' },
        select([...STATUS, { value: '', label: 'All' }], f.status, { 'aria-label': 'Status', onchange: (e) => { f.status = e.target.value; load(); } }),
        select([{ value: '', label: 'Any problem' }, ...REASONS.map((r) => ({ value: r.value, label: `${r.icon} ${r.label}` }))], '', { 'aria-label': 'Problem', onchange: (e) => { f.reason = e.target.value; load(); } })),
      summary),
    listBox);
  await load();
  markSeen();
}
