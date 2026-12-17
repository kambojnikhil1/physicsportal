// Notices (announcements) shared bits: kinds, loading the live list for a
// student, the scrolling/blinking ticker under the top bar, and the unread
// badge in the side menu. Tables: supabase/migrations/0006_announcements.sql
import { sb, q, rpc } from './supa.js';
import { h, fmtDate } from './ui.js';

export const KINDS = [
  { value: 'general', label: 'General', icon: '📢' },
  { value: 'test', label: 'Upcoming test', icon: '📝' },
  { value: 'homework', label: 'Homework', icon: '📚' },
  { value: 'reminder', label: 'Reminder', icon: '⏰' },
  { value: 'event', label: 'Event', icon: '🎉' },
];
export const PRIORITIES = [
  { value: 'normal', label: 'Normal' },
  { value: 'important', label: 'Important' },
  { value: 'urgent', label: 'Urgent' },
];
export const DISPLAYS = [
  { value: 'ticker', label: 'Scrolling banner + notice list' },
  { value: 'blink', label: 'Blinking in the banner + notice list' },
  { value: 'list', label: 'Notice list only (no banner)' },
];
export const kindOf = (k) => KINDS.find((x) => x.value === k) || KINDS[0];
const PRI_RANK = { urgent: 0, important: 1, normal: 2 };

export const SELECT = 'id, title, body, kind, priority, display, audience, link_url, starts_at, expires_at, pinned, created_at, assignment_id, '
  + 'assignment:assignments(id, due_at, test:tests(title)), author:profiles!announcements_created_by_fkey(full_name)';

export function sortNotices(list) {
  return [...list].sort((a, b) => (b.pinned - a.pinned) || (PRI_RANK[a.priority] - PRI_RANK[b.priority])
    || (new Date(b.starts_at) - new Date(a.starts_at)));
}

// The motion setting on My account, or the device's "reduce motion".
export const stillMotion = () => document.documentElement.dataset.motion === 'off'
  || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Student: live notices + read state ------------------------
const state = { list: [], read: new Set(), ready: false, missing: false };
let userId = null;
let timer = 0;

export async function loadMine(uid) {
  userId = uid;
  try {
    // RLS returns only live notices aimed at this student.
    const [list, reads] = await Promise.all([
      q(sb.from('announcements').select(SELECT).order('starts_at', { ascending: false }).limit(100)),
      q(sb.from('announcement_reads').select('announcement_id').eq('user_id', uid)),
    ]);
    state.list = sortNotices(list);
    state.read = new Set(reads.map((r) => r.announcement_id));
    state.missing = false;
  } catch (e) {
    // Table not created yet (migration 0005 not run): stay quiet for students.
    console.warn('Notices unavailable:', e.message);
    state.list = []; state.missing = true;
  }
  state.ready = true;
  paint();
  return state;
}

export const mine = () => state;
export const isUnread = (n) => !state.read.has(n.id);
export const unreadCount = () => state.list.filter(isUnread).length;

export async function markRead(ids) {
  const todo = ids.filter((id) => !state.read.has(id));
  if (!todo.length) return;
  todo.forEach((id) => state.read.add(id));
  paint();
  try { await rpc('mark_announcements_read', { p_ids: todo }); } catch (e) { console.warn(e); }
}

// Start for a logged-in student: load now and every 3 minutes while the tab is open.
export function startStudent(uid) {
  clearInterval(timer);
  loadMine(uid);
  timer = setInterval(() => { if (!document.hidden) loadMine(uid); }, 180000);
}
export function stop() { clearInterval(timer); state.list = []; state.read = new Set(); userId = null; }

// ---------- Ticker + nav badge ----------------------------------------
export function tickerSlot() { return h('div', { id: 'notice-ticker', class: 'ticker-slot' }); }

function paint() {
  const badgeHost = document.querySelector('#nav a[data-href="#/me/notices"]');
  if (badgeHost) {
    badgeHost.querySelector('.nav-count')?.remove();
    const n = unreadCount();
    if (n) badgeHost.append(h('span', { class: 'nav-count', 'aria-label': `${n} unread` }, String(n)));
  }
  const slot = document.getElementById('notice-ticker');
  if (!slot || !userId) return;
  slot.replaceChildren();
  const items = state.list.filter((n) => n.display !== 'list');
  if (items.length) slot.append(ticker(items));
}

export function noticeHref(n) { return `#/me/notices?n=${n.id}`; }

function tickerItem(n) {
  const k = kindOf(n.kind);
  return h('a', { class: `tk-item pri-${n.priority} ${n.display === 'blink' ? 'blink' : ''} ${isUnread(n) ? 'unread' : ''}`, href: noticeHref(n) },
    h('span', { class: 'tk-icon', 'aria-hidden': 'true' }, k.icon),
    h('span', { class: 'tk-title' }, n.title),
    n.assignment?.due_at ? h('span', { class: 'tk-meta' }, ` · due ${fmtDate(n.assignment.due_at)}`) : null);
}

// Build the banner. With motion it scrolls (pauses on hover/focus);
// with reduced motion it is a still row you can swipe.
export function ticker(items) {
  const n = unreadCount();
  const label = h('a', { class: 'tk-label', href: '#/me/notices' },
    h('span', { class: 'tk-bell', 'aria-hidden': 'true' }, '🔔'), h('span', { class: 'tk-text' }, 'Notices'),
    n ? h('span', { class: 'tk-count' }, `${n} new`) : null);
  const still = stillMotion();
  const group = () => h('div', { class: 'tk-group' }, items.map(tickerItem));
  const track = h('div', { class: 'tk-track' }, group());
  const viewport = h('div', { class: `tk-viewport ${still ? 'still' : 'moving'}` }, track);
  const bar = h('div', { class: `ticker ${items.some((x) => x.priority === 'urgent') ? 'has-urgent' : ''}`, role: 'region', 'aria-label': 'Notices from your teacher' },
    label, viewport);
  if (!still) {
    const copy = group();
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('a').forEach((a) => a.setAttribute('tabindex', '-1'));
    track.append(copy);
    // Speed: about 60 px per second whatever the length.
    requestAnimationFrame(() => {
      const w = track.firstChild.getBoundingClientRect().width || 600;
      track.style.setProperty('--tk-dur', `${Math.max(12, Math.round(w / 60))}s`);
    });
  }
  return bar;
}
