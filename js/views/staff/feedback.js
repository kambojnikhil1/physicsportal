// Admin: feedback sent from the homepage form (logged-in or anonymous).
import { sb, q } from '../../supa.js';
import { h, clear, pageHead, select, toast, errorToast, fmtDate, badge, confirmBox } from '../../ui.js';

const KIND = { idea: '💡 Idea', content: '📚 Notes / question', bug: '🐞 Bug', praise: '🌟 Praise', other: '✉️ Other' };
const SHOW = [{ value: 'unread', label: 'Unread' }, { value: '', label: 'All' }];

export default async function feedback(root) {
  const f = { show: 'unread' };
  const listBox = h('div');

  async function load() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    let qry = sb.from('site_feedback').select('*').order('created_at', { ascending: false }).limit(300);
    if (f.show === 'unread') qry = qry.eq('is_read', false);
    try {
      const rows = await q(qry);
      clear(listBox).append(rows.length ? rows.map(item) : h('div', { class: 'empty' }, f.show ? 'No unread feedback.' : 'No feedback yet.'));
    } catch (e) {
      clear(listBox).append(h('div', { class: 'card error-card' }, h('h2', 'Feedback is not set up yet'),
        h('p', 'Run supabase/migrations/0004_site_feedback.sql in the Supabase SQL editor, then reload this page.'),
        h('p', { class: 'muted small' }, e.message)));
    }
  }

  function item(r) {
    return h('div', { class: `request ${r.is_read ? 'resolved' : 'open'}` },
      h('div', { class: 'request-head' },
        h('div', h('strong', r.name || 'Anonymous'), r.class_label ? h('span', { class: 'muted' }, ` · ${r.class_label}`) : null,
          ' ', badge(KIND[r.kind] || r.kind), r.user_id ? ' ' : null, r.user_id ? badge('logged in', 'info') : null),
        h('span', { class: 'muted small' }, fmtDate(r.created_at))),
      r.contact ? h('div', { class: 'request-ctx muted small' }, h('span', `Reply to: ${r.contact}`)) : null,
      h('p', { class: 'pre request-msg' }, r.message),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost small', onclick: async () => {
          try { await q(sb.from('site_feedback').update({ is_read: !r.is_read }).eq('id', r.id)); load(); } catch (e) { errorToast(e); }
        } }, r.is_read ? 'Mark unread' : 'Mark read'),
        h('button', { class: 'btn ghost small', onclick: async () => {
          if (!(await confirmBox('Delete this feedback?', { okText: 'Delete', danger: true }))) return;
          try { await q(sb.from('site_feedback').delete().eq('id', r.id)); toast('Deleted'); load(); } catch (e) { errorToast(e); }
        } }, 'Delete')));
  }

  const show = select(SHOW, f.show, { onchange: (e) => { f.show = e.target.value; load(); } });
  root.append(
    pageHead('Feedback', 'Messages sent from the homepage feedback form. Only admins can see these.', show),
    listBox);
  load();
}
