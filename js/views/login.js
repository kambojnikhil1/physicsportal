import { sb, loginEmail, isUsernameEmail, resetRedirect } from '../supa.js';
import { h, clear } from '../ui.js';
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

// "I am a: Student | Teacher". Only changes the words and the sign-up form:
// what an account can do is decided by the database, not by this choice.
const WHO = 'pp-who';
export function wantsTeacher() {
  const q = (location.hash.split('?')[1] || '').match(/\bas=(\w+)/);
  if (q) return q[1] === 'teacher';
  try { return localStorage.getItem(WHO) === 'teacher'; } catch (_) { return false; }
}
export function whoTabs(as, onPick) {
  return h('div', { class: 'who-tabs', role: 'tablist', 'aria-label': 'I am a' },
    [['student', '🎒', 'Student'], ['teacher', '🧑‍🏫', 'Teacher']].map(([k, icon, label]) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(as === k), class: `who-tab ${as === k ? 'on' : ''}`,
      onclick: () => {
        if (as === k) return;
        try { localStorage.setItem(WHO, k); } catch (_) { /* private mode */ }
        if (/\bas=/.test(location.hash)) history.replaceState(null, '', location.hash.split('?')[0]);
        onPick(k);
      },
    }, h('span', { 'aria-hidden': 'true' }, icon), label)));
}

export function renderLogin(root, message, opts = {}) {
  const teacher = opts.as ? opts.as === 'teacher' : wantsTeacher();
  const err = h('div', { class: 'form-error', role: 'alert' }, message || '');
  const id = h('input', { name: 'id', autocomplete: 'username', required: true, placeholder: 'Email or username', autocapitalize: 'none', spellcheck: 'false' });
  const pw = h('input', { name: 'pw', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'Password' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, `Log in as ${teacher ? 'teacher' : 'student'}`);
  const idle = btn.textContent;
  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    btn.disabled = true; btn.textContent = 'Logging in…';
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(id.value), password: pw.value });
    if (error) {
      err.textContent = /invalid/i.test(error.message) ? 'That login or password is not right.' : error.message;
      btn.disabled = false; btn.textContent = idle;
    }
  } },
  whoTabs(teacher ? 'teacher' : 'student', (k) => renderLogin(root, '', { as: k })),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Email or username'), id),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Password'), pw),
  err, btn,
  h('p', { class: 'small center' }, h('button', { type: 'button', class: 'link', onclick: () => showForgot(id.value) }, 'Forgot password?')),
  TURNSTILE_SITE_KEY ? h('p', { class: 'small center signup-link' }, 'New here? ', h('a', { href: teacher ? '#/signup?as=teacher' : '#/signup' }, teacher ? 'Create a teacher account' : 'Create a student account')) : null);

  const panel = h('div', form);
  function showForgot(prefill, note) {
    clear(panel).append(forgotForm(prefill, () => { err.textContent = ''; clear(panel).append(form); id.focus(); }, note));
    panel.querySelector('input')?.focus();
  }

  clear(root).append(loginFrame(panel));
  if (opts.forgot) showForgot('', message); else id.focus();
}

function loginFrame(...kids) {
  return h('div', { class: 'login-page' },
    orbits(),
    h('div', { class: 'formulas', 'aria-hidden': 'true' }, FORMULAS.map(([f, x, y]) => h('span', { style: { left: x, top: y } }, f))),
    h('a', { class: 'btn ghost small login-back', href: '#/' }, '← Home'),
    h('div', { class: 'login-tools' }, toggleButton()),
    h('div', { class: 'login-card' },
      h('div', { class: 'login-brand' }, h('span', { class: 'logo big' }, h('span', '⚛')), h('h1', PORTAL_NAME),
        h('p', { class: 'muted' }, 'Explore. Practise. Master physics.')),
      kids));
}

// "Forgot password?": sends a reset link to accounts with a real email.
// Username logins (students) have no inbox, so their teacher resets them.
function forgotForm(prefill, back, note) {
  const err = h('div', { class: 'form-error', role: 'alert' }, note || '');
  // type=text (not email) so a username gets our explanation, not the browser's.
  const email = h('input', { type: 'text', inputmode: 'email', name: 'email', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'you@school.edu',
    value: String(prefill || '').includes('@') ? prefill.trim() : '' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Send reset link');
  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    const addr = email.value.trim().toLowerCase();
    if (!addr.includes('@') || isUsernameEmail(addr)) {
      err.textContent = 'Log in with a username? Those accounts have no email, so ask your teacher, or write to us from the homepage, to get it reset.';
      return;
    }
    btn.disabled = true; btn.textContent = 'Sending…';
    const { error } = await sb.auth.resetPasswordForEmail(addr, { redirectTo: resetRedirect() });
    btn.disabled = false; btn.textContent = 'Send reset link';
    if (error) {
      err.textContent = /rate|too many|security purposes/i.test(error.message)
        ? 'Too many tries. Please wait a few minutes and try again.' : error.message;
      return;
    }
    // Same answer whether or not the address has an account.
    form.replaceWith(h('div', { class: 'login-form' },
      h('div', { class: 'reset-sent' }, h('div', { class: 'big' }, '📬'),
        h('p', h('strong', 'Check your inbox.')),
        h('p', { class: 'muted small' }, `If ${addr} belongs to an account here, a link to choose a new password is on its way. It can take a few minutes; look in spam too.`)),
      h('button', { type: 'button', class: 'btn ghost block', onclick: back }, '← Back to log in')));
  } },
  h('h2', { class: 'login-sub' }, 'Reset your password'),
  h('p', { class: 'muted small' }, 'Enter the email you log in with and we will send you a link.'),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Email'), email),
  err, btn,
  h('p', { class: 'muted small center' }, 'You log in with a username? Ask your teacher, or write to us from the homepage.'),
  h('p', { class: 'small center' }, h('button', { type: 'button', class: 'link', onclick: back }, '← Back to log in')));
  return form;
}

// Arrived from the reset email: choose a new password, then carry on into the portal.
export function renderNewPassword(root, { email, onDone, onCancel }) {
  const err = h('div', { class: 'form-error', role: 'alert' });
  const pw1 = h('input', { type: 'password', minlength: 6, required: true, autocomplete: 'new-password' });
  const pw2 = h('input', { type: 'password', minlength: 6, required: true, autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Save new password');
  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (pw1.value.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
    if (pw1.value !== pw2.value) { err.textContent = 'The two passwords do not match.'; return; }
    btn.disabled = true; btn.textContent = 'Saving…';
    const { error } = await sb.auth.updateUser({ password: pw1.value });
    if (error) {
      err.textContent = /different from the old/i.test(error.message) ? 'Choose a password you have not used here before.' : error.message;
      btn.disabled = false; btn.textContent = 'Save new password';
      return;
    }
    onDone();
  } },
  h('h2', { class: 'login-sub' }, 'Choose a new password'),
  email ? h('p', { class: 'muted small' }, `For ${email}`) : null,
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'New password'), pw1),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Repeat new password'), pw2),
  err, btn,
  h('p', { class: 'small center' }, h('button', { type: 'button', class: 'link', onclick: onCancel }, 'Cancel and log out')));
  clear(root).append(loginFrame(form));
  pw1.focus();
}

export function renderNotConfigured(root) {
  clear(root).append(h('div', { class: 'login-page' }, h('div', { class: 'login-card' },
    h('h1', 'Almost ready'),
    h('p', 'This portal is not connected to its database yet.'),
    h('p', 'Open ', h('code', 'js/config.js'), ' and fill in your Supabase project URL and publishable (anon) key. See ', h('code', 'docs/SETUP.md'), '.'))));
}
