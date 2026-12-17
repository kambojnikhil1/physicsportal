import { sb, q } from '../../supa.js';
import { h, clear, card, pageHead, fmtDate, statusBadge, requestKindLabel, add } from '../../ui.js';
import { requestDialog } from './attempt.js';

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
  add(root, 
    pageHead('Requests & feedback', 'Ask for a retest, a score review, or report a problem with a question, paper, marking or the portal.',
      h('button', { class: 'btn', onclick: () => requestDialog(session, { onDone: load }) }, '+ New request')),
    card(null, h('p', { class: 'muted small' }, 'To ask about a specific test or question, open it from “My results” and use the buttons there, so your teacher sees exactly which one you mean.'), box));
  await load();
}
