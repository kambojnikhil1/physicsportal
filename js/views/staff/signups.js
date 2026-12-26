// Staff: join requests (students who typed a class join code) and, for the
// admin, the public sign-up switch, limits and recent sign-ups.
import { sb, q, rpc } from '../../supa.js';
import { h, clear, card, pageHead, table, toast, errorToast, fmtDate, levelLabel, badge, cohortBadge, add, stat } from '../../ui.js';
import { TURNSTILE_SITE_KEY } from '../../config.js';

const LIMITS = [
  ['per_ip_hour', 'Per internet address, per hour', 5],
  ['per_ip_day', 'Per internet address, per day', 15],
  ['per_hour', 'Whole site, per hour', 40],
  ['per_day', 'Whole site, per day', 200],
];

export default async function signups(root, { session }) {
  const admin = session.profile.role === 'admin';
  const reqBox = h('div');
  const doneBox = h('div');
  const adminBox = h('div');

  async function loadRequests() {
    const sel = 'id, status, created_at, decided_at, student_id, batch_id, '
      + 'student:profiles!class_join_requests_student_id_fkey(full_name, username, self_signup), batch:batches(name, level, cohort)';
    const [pending, done] = await Promise.all([
      q(sb.from('class_join_requests').select(sel).eq('status', 'pending').order('created_at')),
      q(sb.from('class_join_requests').select(sel).neq('status', 'pending').order('decided_at', { ascending: false }).limit(15)),
    ]);
    const who = (r) => h('div', h('strong', r.student?.full_name || '—'), r.student?.self_signup ? badge('Signed up', 'info') : null,
      h('div', { class: 'muted small' }, r.student?.username || ''));
    const cls = (r) => h('div', r.batch?.name || '—', ' ', cohortBadge(r.batch?.cohort), h('div', { class: 'muted small' }, levelLabel(r.batch?.level)));
    clear(reqBox).append(table([
      { label: 'Student', render: who },
      { label: 'Wants to join', render: cls },
      { label: 'Asked', render: (r) => fmtDate(r.created_at) },
      { label: '', class: 'right', render: (r) => (!admin && r.batch?.cohort !== 'general' ? h('span', { class: 'muted small' }, 'The admin decides') : h('div', { class: 'row-actions' },
        h('button', { class: 'btn small', onclick: () => decide(r, true) }, 'Approve'),
        h('button', { class: 'btn ghost small danger-text', onclick: () => decide(r, false) }, 'Decline'))) },
    ], pending, { empty: 'No one is waiting. Requests appear here when a student types a class join code.' }));
    clear(doneBox).append(table([
      { label: 'Student', render: who },
      { label: 'Class', render: cls },
      { label: 'Decision', render: (r) => badge(r.status === 'approved' ? 'Approved' : 'Declined', r.status === 'approved' ? 'good' : 'bad') },
      { label: 'When', render: (r) => fmtDate(r.decided_at) },
    ], done, { empty: 'Nothing decided yet.' }));
  }

  async function decide(r, approve) {
    try {
      await rpc('decide_join_request', { p_id: r.id, p_approve: approve });
      toast(approve ? `${r.student?.full_name || 'Student'} added to ${r.batch?.name}` : 'Request declined');
      loadRequests();
    } catch (e) { errorToast(e); }
  }

  async function loadAdmin() {
    const [setting, stats, recent, links, batches] = await Promise.all([
      q(sb.from('portal_settings').select('value').eq('key', 'signup').maybeSingle()),
      rpc('signup_stats').catch(() => null),
      sb.from('profiles').select('id, full_name, username, created_at, is_active, kind').eq('self_signup', true).order('created_at', { ascending: false }).limit(25)
        .then((r) => (r.error ? q(sb.from('profiles').select('id, full_name, username, created_at, is_active').eq('self_signup', true).order('created_at', { ascending: false }).limit(25)) : r.data)),
      q(sb.from('batch_students').select('batch_id, student_id')),
      q(sb.from('batches').select('id, name, cohort')),
    ]);
    const s = { open: true, ...Object.fromEntries(LIMITS.map(([k, , d]) => [k, d])), ...(setting?.value || {}) };
    const open = h('input', { type: 'checkbox', checked: !!s.open });
    const inputs = Object.fromEntries(LIMITS.map(([k]) => [k, h('input', { type: 'number', min: 1, max: 10000, value: s[k] })]));
    const save = async () => {
      const value = { open: open.checked, ...Object.fromEntries(LIMITS.map(([k]) => [k, Math.max(1, parseInt(inputs[k].value, 10) || 1)])) };
      try {
        await q(sb.from('portal_settings').upsert({ key: 'signup', value, updated_by: session.user.id, updated_at: new Date().toISOString() }));
        toast(value.open ? 'Sign-up settings saved' : 'Sign-up is now closed');
      } catch (e) { errorToast(e); }
    };
    const classOf = (id) => links.filter((l) => l.student_id === id).map((l) => batches.find((b) => b.id === l.batch_id)).filter(Boolean);
    clear(adminBox).append(
      stats ? h('div', { class: 'stats' }, stat('Signed up, last hour', stats.last_hour), stat('Signed up, last 24 h', stats.last_day),
        stat('Stopped by limits, 24 h', stats.blocked_day), stat('All self sign-ups', stats.total)) : null,
      card('Sign-up settings',
        !TURNSTILE_SITE_KEY ? h('p', { class: 'form-error' }, 'The sign-up page is hidden until the Turnstile site key is set in js/config.js (see docs/SETUP.md).') : null,
        h('label', { class: 'check' }, open, h('span', h('strong', 'Sign-up is open'), h('span', { class: 'muted small' }, ' · untick to stop new accounts at once'))),
        h('p', { class: 'muted small' }, 'Every sign-up passes a robot check. These limits stop floods. People using a valid join code (a school class at school, sharing one connection) get 4 times the per-address limit.'),
        h('div', { class: 'grid-2' }, LIMITS.map(([k, label]) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), inputs[k]))),
        h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: save }, 'Save'))),
      card('Latest self sign-ups', table([
        { label: 'Name', render: (p) => h('a', { href: `#/staff/students/${p.id}` }, p.full_name || '(no name)', p.is_active ? null : badge('Disabled', 'bad')) },
        { label: 'Username', key: 'username' },
        { label: 'Class', render: (p) => { if (p.kind === 'teacher') return badge('Teacher'); const c = classOf(p.id); return c.length ? h('span', c.map((b) => [b.name, ' ', cohortBadge(b.cohort), ' '])) : h('span', { class: 'muted' }, 'All classes'); } },
        { label: 'Joined', render: (p) => fmtDate(p.created_at) },
      ], recent, { empty: 'No one has signed up yet.' })));
  }

  add(root,
    pageHead(admin ? 'Sign-ups' : 'Join requests',
      admin ? 'People can sign up as a student or a teacher and use the portal on their own. Brainworks students add their class code, and only you can approve them here.'
        : 'Students who typed the join code of one of your classes. The admin approves Brainworks students.'),
    card('Waiting for approval', reqBox),
    admin ? adminBox : null,
    card('Recently decided', doneBox));
  try {
    await Promise.all([loadRequests(), admin ? loadAdmin() : null]);
  } catch (e) {
    clear(reqBox).append(h('div', { class: 'card error-card' }, h('h2', 'Sign-up is not set up yet'),
      h('p', 'Run supabase/migrations/0017_self_signup.sql in the Supabase SQL Editor, then reload this page.'),
      h('p', { class: 'muted small' }, e.message)));
  }
}
