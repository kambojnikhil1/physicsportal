// Free pages for visitors without an account, with the homepage's top bar:
//   #/sims, #/sims/<id>   every simulator (missions tick for this visit, no points)
//   #/practice            past paper practice, nothing saved (SQL 0019 guest_* functions)
//   #/dashboard           everything on one page
//   #/worksheet           question paper maker (no answers without an account, SQL 0024)
// The notes, guides, simulator and paper pages with their own addresses are
// plain HTML made by tools/build-site.mjs; LINKS is the menu.
import { h, clear, errorToast } from '../ui.js';
import { PORTAL_NAME, TURNSTILE_SITE_KEY } from '../config.js';
import { toggleButton } from '../theme.js';

let destroy = null;
let token = 0;
let styled = false;

export const LINKS = [['#/', 'Home'], ['#/dashboard', 'Dashboard'], ['#/sims', 'Simulators'], ['#/practice', 'Practice'], ['#/worksheet', 'Question papers'], ['notes/', 'Notes'], ['guide/', 'Exam guide']];
export const FREE_NOTE = 'Free to use. Nothing you do here is saved unless you log in.';

export function publicBar(active) {
  return h('header', { class: 'hp-topbar pub-topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, '⚛'), PORTAL_NAME),
    h('nav', { class: 'hp-nav pub-nav' }, LINKS.map(([href, label]) => h('a', { href, class: active === href ? 'on' : '' }, label))),
    h('div', { class: 'hp-row' }, toggleButton(),
      TURNSTILE_SITE_KEY ? h('a', { class: 'btn ghost small', href: '#/signup' }, 'Sign up') : null,
      h('a', { class: 'btn small', href: '#/login' }, 'Log in')));
}

export function publicFooter() {
  return h('footer', { class: 'hp-footer pub-footer' },
    h('span', h('span', { class: 'logo' }, '⚛'), ` ${PORTAL_NAME}`),
    h('span', { class: 'pub-footer-links' },
      h('a', { href: '#/sims' }, 'Simulators'), h('a', { href: '#/practice' }, 'Practice'),
      h('a', { href: '#/worksheet' }, 'Question papers'), h('a', { href: 'notes/' }, 'Notes'), h('a', { href: 'guide/' }, 'Exam guide'), h('a', { href: 'papers/' }, 'Past papers')),
    h('span', { class: 'muted' }, FREE_NOTE));
}

export async function renderPublic(app, hash) {
  const [path, qs] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);   // ['sims', id?] | ['practice'] | ['worksheet']
  const active = `#/${parts[0]}`;
  const my = ++token;
  if (destroy) { try { destroy(); } catch { /* ignore */ } destroy = null; }
  const main = h('main', { class: 'pub-main' }, h('div', { class: 'loading' }, 'Loading…'));
  clear(app).append(h('div', { class: 'hp-page pub-page' }, publicBar(active), main, publicFooter()));
  window.scrollTo(0, 0);
  const ctx = { params: { id: parts[1] }, query: new URLSearchParams(qs || ''), session: null };
  try {
    // Course content styles (simulator frames etc.). Visitors get the default look.
    if (!styled) { styled = true; (await import('../course/style.js')).applyStyle(); }
    const mod = parts[0] === 'sims' ? await import('./sims.js')
      : parts[0] === 'practice' ? await import('./guest-practice.js')
        : parts[0] === 'dashboard' ? await import('./dashboard.js')
          : await import('./paper.js');
    if (my !== token) return;
    const view = h('div', { class: 'view' });
    clear(main).append(view);
    const d = await mod.default(view, ctx);
    if (typeof d === 'function') destroy = d;
  } catch (e) {
    if (my !== token) return;
    errorToast(e);
    clear(main).append(h('div', { class: 'card error-card' }, h('h2', 'Something went wrong'), h('p', e.message), h('a', { class: 'btn', href: '#/' }, 'Back to the homepage')));
  }
}
