// "Report a problem" for visitors without an account (guest practice).
// Question flags need a login (SQL 0019), so a visitor's report goes to the
// site feedback inbox instead (admin: Feedback), with the paper, question
// number and question id in the message. site_feedback is rate limited (0012).
import { sb } from './supa.js';
import { h, modal, toast } from './ui.js';
import { REASONS } from './flags.js';

const sent = new Set();

export function guestFlagButton(q) {
  const btn = h('button', {
    type: 'button', class: `q-flag ${sent.has(q.id) ? 'done' : ''}`, title: 'Report a mistake or problem in this question',
    onclick: (e) => { e.stopPropagation(); open(q, () => { btn.classList.add('done'); btn.lastChild.textContent = 'Reported'; }); },
  }, h('span', { 'aria-hidden': 'true' }, '⚑ '), h('span', sent.has(q.id) ? 'Reported' : 'Report a problem'));
  return btn;
}

function open(q, onDone) {
  let reason = '';
  const ref = q.paper ? `${q.paper}${q.question_number ? ` Q${q.question_number}` : ''}` : 'Question';
  const err = h('div', { class: 'flag-err', role: 'alert' });
  const msg = h('textarea', { rows: 4, maxlength: 1000, placeholder: 'Describe the problem, e.g. "Answer should be C because…".' });
  const send = h('button', { class: 'btn', type: 'submit' }, 'Send report');
  const form = h('form', { class: 'stack flag-form', onsubmit: async (e) => {
    e.preventDefault();
    if (!reason) { err.textContent = 'Choose what is wrong first.'; return; }
    if (reason === 'other' && msg.value.trim().length < 5) { err.textContent = 'Please describe the problem in a few words.'; return; }
    send.disabled = true;
    const label = REASONS.find((r) => r.value === reason)?.label || reason;
    try {
      const { error } = await sb.from('site_feedback').insert({
        kind: 'content', name: 'Visitor (guest practice)',
        message: `Question report: ${ref} (id ${q.id})\nProblem: ${label}${msg.value.trim() ? `\n${msg.value.trim()}` : ''}`.slice(0, 2000),
      });
      if (error) throw error;
      sent.add(q.id); toast('Thanks! The teacher will check this question.'); m.close(); onDone?.();
    } catch (ex) { send.disabled = false; err.textContent = ex?.message || 'Could not send right now.'; }
  } },
  h('p', { class: 'muted small' }, ref),
  h('div', { class: 'flag-reasons', role: 'radiogroup', 'aria-label': 'What is wrong?' },
    REASONS.map((r) => h('label', { class: 'flag-reason' },
      h('input', { type: 'radio', name: 'flag-reason', value: r.value, onchange: () => { reason = r.value; err.textContent = ''; } }),
      h('span', { 'aria-hidden': 'true' }, r.icon), h('span', r.label)))),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Details'), msg),
  err, h('div', { class: 'actions' }, send));
  const m = modal('⚑ Report a problem', form);
}
