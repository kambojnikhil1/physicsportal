import { sb, loginEmail } from '../supa.js';
import { h, clear, badge, modal, field, toast, errorToast } from '../ui.js';
import { PORTAL_NAME } from '../config.js';
import { toggleButton } from '../theme.js';
import { SIMULATORS, renderSimulatorWidget } from './simulators.js';
import { siteFooter } from './footer.js';

// Decorative orbit system behind the login hero (pure SVG + CSS animation).
function orbits() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const orbit = (r, secs, size, cls = '', dash = false, start = 0) => el('g', { class: 'spin', style: `animation-duration:${secs}s;animation-delay:-${start}s` },
    el('circle', { class: `ring ${dash ? 'dash' : ''}`, cx: 500, cy: 500, r }),
    el('circle', { class: `planet ${cls}`, cx: 500 + r, cy: 500, r: size }));
  return el('svg', { class: 'orbits', viewBox: '0 0 1000 1000', 'aria-hidden': 'true' },
    orbit(260, 40, 5, '', false, 8), orbit(340, 70, 7, 'alt', true, 30), orbit(430, 110, 4, '', false, 70), orbit(490, 160, 9, 'alt', true, 20));
}

const FORMULAS = [
  ['F = ma', '8%', '10%'], ['E = mc²', '78%', '8%'], ['v = fλ', '10%', '62%'], ['V = IR', '84%', '66%'],
  ['p = mv', '5%', '38%'], ['Q = mcΔθ', '86%', '36%'], ['E = hf', '30%', '5%'], ['P = W/t', '64%', '88%'],
];

function openForgotPasswordModal(prefill = '') {
  const emailInp = h('input', { type: 'email', required: true, value: prefill.includes('@') ? prefill : '', placeholder: 'teacher@school.edu' });
  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        const { error } = await sb.auth.resetPasswordForEmail(emailInp.value.trim(), {
          redirectTo: window.location.origin + window.location.pathname,
        });
        if (error) throw error;
        toast('Password reset link sent to your email.');
        m.close();
      } catch (err) { errorToast(err); }
    },
  },
  h('p', { class: 'muted small' }, 'If your account uses a real email address, we will send you a password reset link. Students using a username without email should ask their teacher to reset their password.'),
  field('Email address', emailInp),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Send reset email')));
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
  h('div', { class: 'actions split', style: { marginTop: '.6rem' } },
    h('button', { class: 'link small', type: 'button', onclick: () => openForgotPasswordModal(id.value.trim()) }, 'Forgot password?'),
    h('span', { class: 'muted small' }, 'Username accounts: ask teacher')));

  const topbar = h('header', { class: 'topbar public-topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME),
    h('nav', { class: 'public-nav' },
      h('a', { class: 'btn ghost small', href: '#/practice' }, 'Practice'),
      h('a', { class: 'btn ghost small', href: '#/simulators' }, 'All Simulators (12)'),
      toggleButton()));

  const practicePanel = h('div', { class: 'card home-feature-card' },
    h('div', { class: 'home-feature-head' },
      badge('No signup required', 'good'),
      h('h2', 'Open Physics Practice')),
    h('p', { class: 'muted' }, 'Practise IGCSE, AS & A Level physics questions right away by chapter and difficulty. Instant answer checks, mark schemes, and explanations stay active while you browse.'),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: '#/practice' }, 'Practice Questions'),
      h('a', { class: 'btn ghost', href: '#/practice?level=igcse1' }, 'IGCSE 1'),
      h('a', { class: 'btn ghost', href: '#/practice?level=igcse2' }, 'IGCSE 2'),
      h('a', { class: 'btn ghost', href: '#/practice?level=as' }, 'AS Level'),
      h('a', { class: 'btn ghost', href: '#/practice?level=a2' }, 'A Level')),
    h('hr', { class: 'home-divider' }),
    h('div', { class: 'home-feature-head' },
      badge('Free interactive labs', 'info'),
      h('h3', { style: { margin: 0 } }, '12 Physics Simulators')),
    h('p', { class: 'muted small', style: { marginBottom: '.65rem' } }, 'Run projectile, SUVAT, collisions, moments, pendulum, spring, waves, Snell’s law, double-slit, circuits, ideal gas & half-life labs directly without logging in.'),
    h('div', { class: 'actions' },
      h('a', { class: 'btn ghost small', href: '#home-simulators', onclick: (e) => {
        e.preventDefault();
        document.getElementById('home-simulators')?.scrollIntoView({ behavior: 'smooth' });
      } }, 'Try live simulator ↓'),
      h('a', { class: 'btn ghost small', href: '#/simulators' }, 'Browse all 12 simulators →')));

  const simWidget = renderSimulatorWidget('projectile', { compact: true });
  const simSection = h('section', { class: 'card home-sim-section', id: 'home-simulators' },
    h('div', { class: 'page-head', style: { marginBottom: '.75rem' } },
      h('div',
        h('h2', { style: { marginBottom: '.2rem' } }, 'Physics Simulators'),
        h('p', { class: 'muted small' }, 'Experiment live in your browser — all 12 simulators are free without signup.')),
      h('a', { class: 'btn ghost small', href: '#/simulators' }, 'All 12 simulators →')),
    simWidget.el,
    h('div', { class: 'home-sim-strip' }, SIMULATORS.map((sim) => h('button', {
      type: 'button',
      class: 'btn ghost small',
      onclick: () => simWidget.select(sim.id),
    }, sim.title))));

  clear(root).append(
    topbar,
    h('div', { class: 'login-page public-home' },
      orbits(),
      h('div', { class: 'formulas', 'aria-hidden': 'true' }, FORMULAS.map(([f, x, y]) => h('span', { style: { left: x, top: y } }, f))),
      h('div', { class: 'home-shell' },
        h('div', { class: 'home-hero-grid' },
          h('div', { class: 'login-card' },
            h('div', { class: 'login-brand' }, h('span', { class: 'logo big' }, h('span', '⚛')), h('h1', PORTAL_NAME),
              h('p', { class: 'muted' }, 'Explore. Practise. Master physics.')),
            form),
          practicePanel),
        simSection,
        siteFooter())));
  id.focus();
}

export function renderNotConfigured(root) {
  clear(root).append(h('div', { class: 'login-page' }, h('div', { class: 'login-card' },
    h('h1', 'Almost ready'),
    h('p', 'This portal is not connected to its database yet.'),
    h('p', 'Open ', h('code', 'js/config.js'), ' and fill in your Supabase project URL and publishable (anon) key. See ', h('code', 'docs/SETUP.md'), '.'))));
}
