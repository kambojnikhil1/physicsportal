import { sb } from '../supa.js';
import { h, card, field, pageHead, toast, errorToast, add } from '../ui.js';
import { appearancePanel } from '../theme.js';

// Own account: anyone can change their own password. Profile details are read-only.
export default async function account(root, { session }) {
  const p = session.profile;
  const pw1 = h('input', { type: 'password', minlength: 6, required: true, autocomplete: 'new-password' });
  const pw2 = h('input', { type: 'password', minlength: 6, required: true, autocomplete: 'new-password' });
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    if (pw1.value !== pw2.value) return toast('The two passwords do not match', 'err');
    try {
      const { error } = await sb.auth.updateUser({ password: pw1.value });
      if (error) throw error;
      form.reset();
      toast('Password changed');
    } catch (err) { errorToast(err); }
  } },
  field('New password', pw1, 'At least 6 characters'), field('Repeat new password', pw2),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Change password')));
  add(root, 
    pageHead('My account'),
    card('Details',
      h('dl', { class: 'kv' },
        h('dt', 'Name'), h('dd', p.full_name || '—'),
        h('dt', 'Login'), h('dd', p.username || p.email || '—'),
        h('dt', 'Role'), h('dd', p.role === 'student' ? 'learner' : p.role),
        p.student_code ? [h('dt', 'Student code'), h('dd', p.student_code)] : null),
      h('p', { class: 'muted small' }, 'To change these details, write to us from About & help.')),
    card('Appearance', appearancePanel()),
    card('Change password', form));
}
