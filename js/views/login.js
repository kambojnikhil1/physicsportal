import { sb, loginEmail } from '../supa.js';
import { h, clear, modal, field, toast, errorToast } from '../ui.js';
import { PORTAL_NAME, TURNSTILE_SITE_KEY } from '../config.js';
import { toggleButton } from '../theme.js';

// Decorative orbit system behind the login card (pure SVG + CSS animation).
export function orbits() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const orbit = (r, secs, size, cls = '', dash = false, start = 0) => el('g', { class: 'spin', style: `animation-duration:${secs}s;animation-delay:-${start}s` },
    el('circle', { class: `ring ${dash ? 'dash' : ''}`, cx: 500, cy: 500, r }),
    el('circle', { class: `planet ${cls}`, cx: 500 + r, cy: 500, r: size }));
  return el('svg', { class: 'orbits', viewBox: '0 0 1000 1000', 'aria-hidden': 'true' },
    orbit(260, 40, 5, '', false, 8), orbit(340, 70, 7, 'alt', true, 30), orbit(430, 110, 4, '', false, 70), orbit(490, 160, 9, 'alt', true, 20));
}

const FORMULAS = [
  ['F = ma', '8%', '14%'], ['E = mc²', '78%', '12%'], ['v = fλ', '12%', '78%'], ['V = IR', '82%', '82%'],
  ['p = mv', '6%', '46%'], ['Q = mcΔθ', '84%', '48%'], ['E = hf', '28%', '6%'], ['P = W/t', '62%', '92%'],
];

function openResetPassword(prefill = '') {
  const em = h('input', {
    type: 'email',
    required: true,
    placeholder: 'you@example.com',
    value: prefill.includes('@') ? prefill : '',
  });
  const submitBtn = h('button', { class: 'btn', type: 'submit' }, 'Send reset link');
  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
      try {
        const { error } = await sb.auth.resetPasswordForEmail(em.value.trim(), {
          redirectTo: `${location.origin}${location.pathname}#/login`,
        });
        if (error) throw error;
        toast('If an account exists for that email, a reset link has been sent.');
        m.close();
      } catch (err) {
        errorToast(err);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send reset link';
      }
    },
  },
  h('p', { class: 'muted small' }, 'Enter the email address on your account to receive a password reset link. Students using username-only logins should ask their teacher to reset their password.'),
  field('Email address', em),
  h('div', { class: 'actions' }, submitBtn));

  const m = modal('Reset password', form);
}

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
  h('p', { class: 'muted small center' },
    h('button', { class: 'link small', type: 'button', onclick: () => openResetPassword(id.value) }, 'Forgot password?'),
    ' · Usernames: ask your teacher'),
  TURNSTILE_SITE_KEY ? h('p', { class: 'small center signup-link' }, 'New here? ', h('a', { href: '#/signup' }, 'Create an account')) : null);

  clear(root).append(h('div', { class: 'login-page' },
    orbits(),
    h('div', { class: 'formulas', 'aria-hidden': 'true' }, FORMULAS.map(([f, x, y]) => h('span', { style: { left: x, top: y } }, f))),
    h('a', { class: 'btn ghost small login-back', href: '#/' }, '← Home'),
    h('div', { class: 'login-tools' }, toggleButton()),
    h('div', { class: 'login-card' },
      h('div', { class: 'login-brand' }, h('span', { class: 'logo big' }, h('span', '⚛')), h('h1', PORTAL_NAME),
        h('p', { class: 'muted' }, 'Explore. Practise. Master physics.')),
      form)));
  id.focus();
}

export function renderNotConfigured(root) {
  clear(root).append(h('div', { class: 'login-page' }, h('div', { class: 'login-card' },
    h('h1', 'Almost ready'),
    h('p', 'This portal is not connected to its database yet.'),
    h('p', 'Open ', h('code', 'js/config.js'), ' and fill in your Supabase project URL and publishable (anon) key. See ', h('code', 'docs/SETUP.md'), '.'))));
}
