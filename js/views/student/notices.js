// Student: all live notices from teachers. Opening this page marks them read.
import { h, add, pageHead, fmtDate, badge } from '../../ui.js';
import { loadMine, markRead, isUnread, kindOf } from '../../notices.js';

const PRI_BADGE = { urgent: ['Urgent', 'bad'], important: ['Important', 'warn'] };

export function noticeCard(n, { open = false } = {}) {
  const k = kindOf(n.kind);
  const pri = PRI_BADGE[n.priority];
  const dueText = n.assignment?.due_at ? `Due ${fmtDate(n.assignment.due_at)}` : null;
  return h('article', { class: `notice pri-${n.priority} ${isUnread(n) ? 'unread' : ''} ${open ? 'focus' : ''}`, id: `notice-${n.id}` },
    h('div', { class: 'notice-icon', 'aria-hidden': 'true' }, k.icon),
    h('div', { class: 'notice-main' },
      h('div', { class: 'notice-head' },
        h('h3', n.title),
        isUnread(n) ? badge('New', 'info') : null,
        pri ? badge(pri[0], pri[1]) : null,
        n.pinned ? badge('📌 Pinned') : null),
      h('div', { class: 'muted small' }, k.label, ' · ', n.author?.full_name || 'Teacher', ' · ', fmtDate(n.starts_at),
        n.expires_at ? ` · until ${fmtDate(n.expires_at)}` : ''),
      n.body ? h('p', { class: 'pre notice-body' }, n.body) : null,
      (n.assignment || n.link_url) ? h('div', { class: 'actions left' },
        n.assignment ? h('a', { class: 'btn small', href: `#/me?a=${n.assignment.id}` },
          `Go to test: ${n.assignment.test?.title || 'Test'}`) : null,
        dueText ? h('span', { class: 'muted small' }, dueText) : null,
        n.link_url ? h('a', { class: 'btn ghost small', href: n.link_url, target: '_blank', rel: 'noopener' }, 'Open link ↗') : null) : null));
}

export default async function notices(root, { session, query }) {
  const st = await loadMine(session.user.id);
  const focus = query.get('n');
  add(root,
    pageHead('Notices', 'Announcements from your teachers: upcoming tests, homework and reminders.'),
    st.list.length
      ? h('div', { class: 'notices' }, st.list.map((n) => noticeCard(n, { open: n.id === focus })))
      : h('div', { class: 'empty' }, 'No notices right now.'));
  if (focus) document.getElementById(`notice-${focus}`)?.scrollIntoView({ block: 'center' });
  // Badges show "New" for this visit; the counter clears now.
  markRead(st.list.map((n) => n.id));
}
