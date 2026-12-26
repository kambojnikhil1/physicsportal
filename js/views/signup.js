// Public sign-up: anyone can make a student or a teacher account and use the
// portal on their own (every General course, own progress). A Brainworks (BW)
// student types the join code; the admin then approves the request. A teacher
// account made here is never staff: see supabase/migrations/0023.
// The account is made by the public-signup Edge Function (captcha + limits).
import { sb, loginEmail } from '../supa.js';
import { h, clear, select } from '../ui.js';
import { PORTAL_NAME, LEVELS, TURNSTILE_SITE_KEY } from '../config.js';
import { toggleButton } from '../theme.js';
import { orbits, whoTabs, wantsTeacher } from './login.js';

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

let turnstileLoad = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoad ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TURNSTILE_SRC; s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
    s.onerror = () => { turnstileLoad = null; reject(new Error('The robot check could not load. Check your internet and reload.')); };
    document.head.append(s);
  });
  return turnstileLoad;
}

function shell(root, ...kids) {
  clear(root).append(h('div', { class: 'login-page' },
    orbits(),
    h('a', { class: 'btn ghost small login-back', href: '#/login' }, '← Log in'),
    h('div', { class: 'login-tools' }, toggleButton()),
    h('div', { class: 'login-card signup-card' },
      h('div', { class: 'login-brand' }, h('span', { class: 'logo big' }, h('span', '⚛')), h('h1', 'Create your account'),
        h('p', { class: 'muted' }, `Join ${PORTAL_NAME}: notes, simulations, practice and tests.`)),
      ...kids)));
}

export function renderSignup(root, as = wantsTeacher() ? 'teacher' : 'student') {
  const teacher = as === 'teacher';
  if (!TURNSTILE_SITE_KEY) {
    shell(root, h('p', 'Sign-up is not open yet. Please ask your teacher for an account.'),
      h('a', { class: 'btn block', href: '#/login' }, 'Back to log in'));
    return;
  }

  const err = h('div', { class: 'form-error', role: 'alert' });
  const name = h('input', { name: 'full_name', required: true, maxlength: 60, autocomplete: 'name', placeholder: 'Your full name' });
  const user = h('input', { name: 'username', required: true, maxlength: 40, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: teacher ? 'e.g. physics.maya' : 'e.g. aarav.s' });
  const pw = h('input', { name: 'pw', type: 'password', required: true, minlength: 8, maxlength: 72, autocomplete: 'new-password', placeholder: 'At least 8 characters' });
  const pw2 = h('input', { name: 'pw2', type: 'password', required: true, autocomplete: 'new-password', placeholder: 'Type it again' });
  const level = select([{ value: '', label: 'All classes, I want to explore' }, ...LEVELS], '', { name: 'level' });
  const code = h('input', { name: 'join_code', maxlength: 20, autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Leave empty if you have none', class: 'code-input' });
  const captchaBox = h('div', { class: 'captcha-box' });
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Create account');
  let token = '';
  let widget = null;
  if (root._captcha !== undefined) { try { window.turnstile?.remove(root._captcha); } catch (_) { /* gone already */ } }

  user.addEventListener('input', () => { user.value = user.value.toLowerCase().replace(/\s/g, ''); });

  const form = h('form', { class: 'login-form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    const u = user.value.trim().toLowerCase();
    if (!USERNAME_RE.test(u)) { err.textContent = 'Username: 3 to 40 characters, a-z, 0-9, dot, dash or underscore.'; return; }
    if (pw.value !== pw2.value) { err.textContent = 'The two passwords are not the same.'; return; }
    if (!token) { err.textContent = 'Please finish the robot check first.'; return; }
    btn.disabled = true; btn.textContent = 'Creating your account…';
    try {
      const { data, error } = await sb.functions.invoke('public-signup', { body: {
        account: as, full_name: name.value, username: u, password: pw.value, level: teacher ? '' : level.value, join_code: teacher ? '' : code.value.trim(), captcha: token,
      } });
      if (error) {
        let msg = 'Sign-up is not available right now. Please try again later.';
        try { const j = await error.context.json(); if (j.error) msg = j.error; } catch (_) { /* keep default */ }
        throw new Error(msg);
      }
      if (!data?.ok) throw new Error(data?.error || 'Sign-up did not finish. Please try again.');
      sessionStorage.setItem('pp-just-signed-up', JSON.stringify(data.placed || {}));
      btn.textContent = 'Logging you in…';
      const { error: loginErr } = await sb.auth.signInWithPassword({ email: loginEmail(u), password: pw.value });
      if (loginErr) { location.hash = '#/login'; }
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false; btn.textContent = 'Create account';
      token = '';
      try { window.turnstile?.reset(widget); } catch (_) { /* ignore */ }
    }
  } },
  whoTabs(as, (k) => renderSignup(root, k)),
  h('p', { class: 'muted small who-note' }, teacher
    ? 'Your own space: all courses as notes or slides, simulators, and a question paper maker with print and Word export.'
    : 'Your own space: all courses, simulators and past paper practice. Your progress is saved for you.'),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Full name'), name),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Choose a username'), user,
    h('span', { class: 'hint' }, 'You log in with this. Small letters and numbers, no spaces.')),
  h('div', { class: 'grid-2' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Password'), pw),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Confirm password'), pw2)),
  teacher ? null : h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Your class'), level,
    h('span', { class: 'hint' }, 'You can open the courses of every class, whatever you choose.')),
  teacher ? null : h('details', { class: 'who-more' }, h('summary', 'Brainworks student? Add your class code'), h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Brainworks join code'), code,
    h('span', { class: 'hint' }, 'Only for Brainworks classes. Your request is checked before you join the class.'))),
  captchaBox,
  err, btn,
  h('p', { class: 'muted small center' }, 'Write down your username and password. There is no email reset.'),
  h('p', { class: 'small center' }, 'Already have an account? ', h('a', { href: teacher ? '#/login?as=teacher' : '#/login' }, 'Log in')));

  shell(root, form);
  name.focus();

  loadTurnstile().then((ts) => {
    if (!captchaBox.isConnected) return;  // switched between student and teacher
    widget = root._captcha = ts.render(captchaBox, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      callback: (t) => { token = t; },
      'expired-callback': () => { token = ''; },
      'error-callback': () => { token = ''; },
    });
  }).catch((e) => { err.textContent = e.message; });
}
