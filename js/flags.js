// "Report a problem" on a question, and the staff bell for new reports.
// Tables and functions: supabase/migrations/0019_question_flags.sql
import { sb, q, rpc } from './supa.js';
import { h, modal, toast } from './ui.js';

export const REASONS = [
  { value: 'answer', label: 'Answer key looks wrong', icon: '❌' },
  { value: 'typo', label: 'Typo or wrong numbers', icon: '✏️' },
  { value: 'figure', label: 'Figure or table missing / unclear', icon: '🖼' },
  { value: 'unclear', label: 'Question is confusing', icon: '❓' },
  { value: 'syllabus', label: 'Not in my syllabus / wrong topic', icon: '📚' },
  { value: 'other', label: 'Something else', icon: '💬' },
];
export const reasonOf = (v) => REASONS.find((r) => r.value === v) || REASONS[REASONS.length - 1];

export const PLACES = {
  test: 'Test', review: 'Test review', quiz: 'Topic quiz', pyq: 'Chapter practice', practice: 'Practice zone', bank: 'Question bank', other: 'Other',
};

// Questions reported in this visit (so the button stays "Reported").
const reported = new Set();

// Small button for the question header.
// ctx: {place: 'test'|'review'|'quiz'|'pyq'|'practice'|'bank', label: 'Test name · Q3', attemptId}
export function flagButton(question, ctx = {}) {
  const btn = h('button', {
    type: 'button', class: `q-flag ${reported.has(question.id) ? 'done' : ''}`,
    title: 'Report a mistake or problem in this question',
    onclick: (e) => { e.stopPropagation(); flagDialog(question, ctx, () => { btn.classList.add('done'); btn.lastChild.textContent = 'Reported'; }); },
  }, h('span', { 'aria-hidden': 'true' }, '⚑ '), h('span', reported.has(question.id) ? 'Reported' : 'Report a problem'));
  return btn;
}

export function flagDialog(question, ctx = {}, onDone) {
  let reason = '';
  const chips = h('div', { class: 'flag-reasons', role: 'radiogroup', 'aria-label': 'What is wrong?' },
    REASONS.map((r) => h('label', { class: 'flag-reason' },
      h('input', { type: 'radio', name: 'flag-reason', value: r.value, onchange: () => { reason = r.value; err.textContent = ''; } }),
      h('span', { 'aria-hidden': 'true' }, r.icon), h('span', r.label))));
  const msg = h('textarea', { rows: 4, maxlength: 1000, placeholder: 'Describe the problem, e.g. "Answer should be C because…" or "The graph is missing".' });
  const err = h('div', { class: 'flag-err', role: 'alert' });
  const send = h('button', { class: 'btn', type: 'submit' }, 'Send report');
  const form = h('form', { class: 'stack flag-form', onsubmit: async (e) => {
    e.preventDefault();
    if (!reason) { err.textContent = 'Choose what is wrong first.'; return; }
    if (reason === 'other' && msg.value.trim().length < 5) { err.textContent = 'Please describe the problem in a few words.'; msg.focus(); return; }
    send.disabled = true;
    try {
      const res = await rpc('flag_question', {
        p_question: question.id, p_reason: reason, p_message: msg.value.trim(),
        p_place: ctx.place || 'other', p_place_label: ctx.label || null, p_attempt: ctx.attemptId || null,
      });
      reported.add(question.id);
      toast(res?.updated ? 'Your report was updated. Thank you!' : 'Thanks! Your teacher will check this question.');
      m.close(); onDone?.();
    } catch (e2) {
      send.disabled = false;
      err.textContent = /flag_question|schema cache|does not exist/i.test(e2.message)
        ? 'Reporting is not switched on yet. Please tell your teacher.' : e2.message;
    }
  } },
  h('p', { class: 'muted small' }, ctx.label ? `About: ${ctx.label}. ` : '', 'Your teacher gets a notification. Your answer in a test is not changed.'),
  chips, h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Details (optional unless “Something else”)'), msg),
  err, h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.close() }, 'Cancel'), send));
  const m = modal('⚑ Report a problem with this question', form);
}

// ---------- Staff: bell + menu badge -------------------------------------
const alerts = { open: 0, new: 0, latest: null, ready: false };
let timer = 0;
let lastLatest = null;

export async function refreshAlerts({ quiet = false } = {}) {
  try {
    const a = await rpc('question_flag_alerts');
    const isNewer = lastLatest && a.latest && new Date(a.latest) > new Date(lastLatest);
    if (!quiet && isNewer && a.new > alerts.new) toast(`⚑ New question report (${a.new} new)`, 'warn');
    Object.assign(alerts, a, { ready: true });
    lastLatest = a.latest || lastLatest;
  } catch (e) {
    // 0019 not run yet: keep the bell hidden.
    alerts.ready = false;
    console.warn('Question reports unavailable:', e.message);
  }
  paint();
  return alerts;
}

export async function markSeen() {
  alerts.new = 0; paint();
  try { await rpc('mark_question_flags_seen'); } catch (e) { console.warn(e); }
}

// Every 90 seconds while the tab is visible, and when it comes back into view.
export function startStaff() {
  clearInterval(timer);
  lastLatest = null;
  refreshAlerts({ quiet: true });
  timer = setInterval(() => { if (!document.hidden) refreshAlerts(); }, 90000);
  document.removeEventListener('visibilitychange', onVisible);
  document.addEventListener('visibilitychange', onVisible);
}
function onVisible() { if (!document.hidden && timer) refreshAlerts(); }
export function stopStaff() { clearInterval(timer); timer = 0; Object.assign(alerts, { open: 0, new: 0, ready: false }); paint(); }

export function bell() {
  return h('a', { id: 'flag-bell', class: 'icon-btn flag-bell', href: '#/staff/flags', hidden: true, title: 'Flagged questions' },
    h('span', { 'aria-hidden': 'true' }, '🔔'), h('span', { class: 'bell-count' }));
}

function paint() {
  const b = document.getElementById('flag-bell');
  if (b) {
    b.hidden = !alerts.ready;
    const n = alerts.new;
    b.classList.toggle('ring', n > 0);
    b.querySelector('.bell-count').textContent = n ? String(n > 99 ? '99+' : n) : '';
    b.setAttribute('aria-label', n ? `${n} new question report${n === 1 ? '' : 's'}` : `Flagged questions (${alerts.open} open)`);
  }
  const navA = document.querySelector('#nav a[data-href="#/staff/flags"]');
  if (navA) {
    navA.querySelector('.nav-count')?.remove();
    if (alerts.open) navA.append(h('span', { class: `nav-count ${alerts.new ? '' : 'calm'}`, 'aria-label': `${alerts.open} open` }, String(alerts.open)));
  }
}

// Open + total report counts for a list of question ids (staff).
export async function countsFor(ids) {
  const out = new Map();
  if (!ids.length) return out;
  try {
    const rows = await q(sb.from('question_flags').select('question_id, status').in('question_id', ids));
    for (const r of rows) {
      const c = out.get(r.question_id) || { open: 0, total: 0 };
      c.total++; if (r.status === 'open') c.open++;
      out.set(r.question_id, c);
    }
  } catch (_) { /* table not there yet */ }
  return out;
}

