import { sb, loginEmail } from '../supa.js';
import { h, clear } from '../ui.js';
import { PORTAL_NAME } from '../config.js';

export function renderLogin(root, message) {
  const err = h('div', { class: 'form-error', role: 'alert' }, message || '');
  const id = h('input', { name: 'id', autocomplete: 'username', required: true, placeholder: 'Email or username', autocapitalize: 'none', spellcheck: 'false' });
  const pw = h('input', { name: 'pw', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'Password' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Log in');
  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    btn.disabled = true; btn.textContent = 'Logging in…';
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(id.value), password: pw.value });
    if (error) {
      err.textContent = /invalid/i.test(error.message) ? 'That login or password is not right.' : error.message;
      btn.disabled = false; btn.textContent = 'Log in';
    }
  } },
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Email or username'), id),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Password'), pw),
  err, btn,
  h('p', { class: 'muted small center' }, 'Forgot your password? Ask your teacher to reset it.'));

  clear(root).append(h('div', { class: 'login-page' },
    h('div', { class: 'login-card' },
      h('div', { class: 'login-brand' }, h('span', { class: 'logo big' }, '⚛'), h('h1', PORTAL_NAME),
        h('p', { class: 'muted' }, 'Notes, tests and results in one place')),
      form)));
  id.focus();
}

export function renderNotConfigured(root) {
  clear(root).append(h('div', { class: 'login-page' }, h('div', { class: 'login-card' },
    h('h1', 'Almost ready'),
    h('p', 'This portal is not connected to its database yet.'),
    h('p', 'Open ', h('code', 'js/config.js'), ' and fill in your Supabase project URL and publishable (anon) key. See ', h('code', 'docs/SETUP.md'), '.'))));
}
