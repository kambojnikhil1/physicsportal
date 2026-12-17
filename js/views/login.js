import { sb, loginEmail } from '../supa.js';
import { h, clear, badge } from '../ui.js';
import { PORTAL_NAME } from '../config.js';
import { toggleButton } from '../theme.js';
import { renderSimulatorWidget } from './simulators.js';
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

  const topbar = h('header', { class: 'topbar public-topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME),
    h('nav', { class: 'public-nav' },
      h('a', { class: 'btn ghost small', href: '#/practice' }, 'Practice'),
      h('a', { class: 'btn ghost small', href: '#/simulators' }, 'Simulators'),
      toggleButton()));

  const practicePanel = h('div', { class: 'card home-feature-card' },
    h('div', { class: 'home-feature-head' },
      badge('No login required', 'good'),
      h('h2', 'Open Physics Practice')),
    h('p', { class: 'muted' }, 'Practise IGCSE, AS & A Level physics questions right away by chapter and difficulty. Instant answer checks, mark schemes, and worked explanations — your session stays active while you are on the site.'),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: '#/practice' }, 'Start Practice'),
      h('a', { class: 'btn ghost', href: '#/practice?level=igcse1' }, 'IGCSE 1'),
      h('a', { class: 'btn ghost', href: '#/practice?level=igcse2' }, 'IGCSE 2'),
      h('a', { class: 'btn ghost', href: '#/practice?level=as' }, 'AS Level'),
      h('a', { class: 'btn ghost', href: '#/practice?level=a2' }, 'A Level')),
    h('hr', { class: 'home-divider' }),
    h('div', { class: 'home-feature-head' },
      h('h3', { style: { margin: 0 } }, 'Interactive Simulators')),
    h('p', { class: 'muted small', style: { marginBottom: '.5rem' } }, 'Run projectile, pendulum, wave superposition, and DC circuit experiments directly below without signing in.'),
    h('a', { class: 'btn ghost small', href: '#home-simulators', onclick: (e) => {
      e.preventDefault();
      document.getElementById('home-simulators')?.scrollIntoView({ behavior: 'smooth' });
    } }, 'Jump to Simulators ↓'));

  const simSection = h('section', { class: 'card home-sim-section', id: 'home-simulators' },
    h('div', { class: 'page-head', style: { marginBottom: '.75rem' } },
      h('div',
        h('h2', { style: { marginBottom: '.2rem' } }, 'Physics Simulators'),
        h('p', { class: 'muted small' }, 'Experiment live in your browser — no account needed.')),
      h('a', { class: 'btn ghost small', href: '#/simulators' }, 'Full view →')),
    renderSimulatorWidget('projectile', { compact: true }));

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
