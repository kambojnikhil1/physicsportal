import { sb, q } from '../../supa.js';
import { h, clear, card, pageHead, fmtDate, statusBadge, requestKindLabel, add } from '../../ui.js';
import { requestDialog } from './attempt.js';
import { reasonOf, PLACES } from '../../flags.js';

export default async function myRequests(root, { session }) {
  const box = h('div');
  async function load() {
    const rows = await q(sb.from('requests').select('*, test:tests(title), responder:profiles!requests_responded_by_fkey(full_name)').eq('created_by', session.user.id).order('created_at', { ascending: false }));
    clear(box).append(rows.length ? rows.map((r) => h('div', { class: `request ${r.status}` },
      h('div', { class: 'request-head' }, h('div', h('strong', requestKindLabel(r.kind)), r.subject ? ` · ${r.subject}` : ''), h('div', statusBadge(r.status), h('span', { class: 'muted small' }, ` ${fmtDate(r.created_at)}`))),
      h('p', { class: 'pre request-msg' }, r.message),
      r.response ? h('div', { class: 'reply' }, h('div', { class: 'muted small' }, `Reply from ${r.responder?.full_name || 'teacher'} · ${fmtDate(r.responded_at)}`), h('p', { class: 'pre' }, r.response)) : null))
      : h('div', { class: 'empty' }, 'You have not sent any requests.'));
  }
  // Questions this student reported with "Report a problem" (migration 0019).
  const flagBox = h('div');
  async function loadFlags() {
    let rows = [];
    try {
      rows = await q(sb.from('question_flags').select('id, reason, message, place, place_label, status, staff_note, created_at, handled_at')
        .eq('created_by', session.user.id).order('created_at', { ascending: false }).limit(100));
    } catch (_) { return; }  // not switched on yet
    const label = { open: ['Waiting', 'warn'], fixed: ['Fixed ✓', 'good'], dismissed: ['Checked: no change', ''] };
    clear(flagBox).append(card('⚑ Questions I reported', rows.length ? rows.map((r) => h('div', { class: `request ${r.status === 'open' ? 'open' : 'resolved'}` },
      h('div', { class: 'request-head' },
        h('div', h('strong', `${reasonOf(r.reason).icon} ${reasonOf(r.reason).label}`), ` · ${r.place_label || PLACES[r.place] || ''}`),
        h('div', h('span', { class: `badge ${label[r.status][1]}` }, label[r.status][0]), h('span', { class: 'muted small' }, ` ${fmtDate(r.created_at)}`))),
      r.message ? h('p', { class: 'pre request-msg' }, r.message) : null,
      r.staff_note ? h('div', { class: 'reply' }, h('div', { class: 'muted small' }, `Teacher's note · ${fmtDate(r.handled_at)}`), h('p', { class: 'pre' }, r.staff_note)) : null))
      : h('div', { class: 'empty' }, 'Spot a mistake in a question? Use “⚑ Report a problem” next to it.')));
  }

  add(root, 
    pageHead('Requests & feedback', 'Ask for a retest, a score review, or report a problem with a question, paper, marking or the portal.',
      h('button', { class: 'btn', onclick: () => requestDialog(session, { onDone: load }) }, '+ New request')),
    card(null, h('p', { class: 'muted small' }, 'To ask about a specific test or question, open it from “My results” and use the buttons there, so your teacher sees exactly which one you mean.'), box),
    flagBox);
  await Promise.all([load(), loadFlags()]);
}
