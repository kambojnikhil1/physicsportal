import { sb, configured, q } from './supa.js';
import { h, clear, errorToast } from './ui.js';
import { PORTAL_NAME } from './config.js';
import { renderLogin, renderNotConfigured } from './views/login.js';
import { siteFooter } from './views/footer.js';
import { staffNotificationBell } from './views/flag.js';
import * as theme from './theme.js';

const app = document.getElementById('app');

export const session = { user: null, profile: null };

// ---------- Routes ----------------------------------------------------
// path pattern -> { view: () => import(view), roles (empty = public) }
const STAFF = ['admin', 'teacher'];
const routes = [
  { path: '/practice', view: () => import('./views/practice.js'), roles: null },
  { path: '/simulators', view: () => import('./views/simulators.js'), roles: null },
  { path: '/simulators/:id', view: () => import('./views/simulators.js'), roles: null },
  { path: '/generator', view: () => import('./views/generator.js'), roles: null },

  { path: '/staff', view: () => import('./views/staff/dashboard.js'), roles: STAFF },
  { path: '/staff/users', view: () => import('./views/staff/users.js'), roles: ['admin'] },
  { path: '/staff/students', view: () => import('./views/staff/students.js'), roles: STAFF },
  { path: '/staff/students/:id', view: () => import('./views/staff/student-detail.js'), roles: STAFF },
  { path: '/staff/batches', view: () => import('./views/staff/batches.js'), roles: STAFF },
  { path: '/staff/questions', view: () => import('./views/staff/questions.js'), roles: STAFF },
  { path: '/staff/papers', view: () => import('./views/staff/papers.js'), roles: STAFF },
  { path: '/staff/tests', view: () => import('./views/staff/tests.js'), roles: STAFF },
  { path: '/staff/tests/:id', view: () => import('./views/staff/test-edit.js'), roles: STAFF },
  { path: '/staff/results', view: () => import('./views/staff/results.js'), roles: STAFF },
  { path: '/staff/assignments/:id', view: () => import('./views/staff/assignment.js'), roles: STAFF },
  { path: '/staff/attempts/:id', view: () => import('./views/staff/attempt-review.js'), roles: STAFF },
  { path: '/staff/requests', view: () => import('./views/staff/requests.js'), roles: STAFF },
  { path: '/staff/import', view: () => import('./views/staff/import.js'), roles: ['admin'] },
  { path: '/staff/account', view: () => import('./views/account.js'), roles: STAFF },

  { path: '/me', view: () => import('./views/student/home.js'), roles: ['student'] },
  { path: '/me/take/:id', view: () => import('./views/student/take-test.js'), roles: ['student'] },
  { path: '/me/attempts/:id', view: () => import('./views/student/attempt.js'), roles: ['student'] },
  { path: '/me/history', view: () => import('./views/student/history.js'), roles: ['student'] },
  { path: '/me/requests', view: () => import('./views/student/requests.js'), roles: ['student'] },
  { path: '/me/profile', view: () => import('./views/student/profile.js'), roles: ['student'] },
  { path: '/me/account', view: () => import('./views/account.js'), roles: ['student'] },
];

const NAV = {
  admin: [
    ['#/staff', 'Dashboard'], ['#/staff/users', 'Users'], ['#/staff/batches', 'Classes'],
    ['#/staff/questions', 'Question bank'], ['#/staff/papers', 'Papers'], ['#/staff/tests', 'Tests'],
    ['#/staff/results', 'Results'], ['#/staff/requests', 'Requests'], ['#/staff/import', 'Import'],
    ['#/practice', 'Practice'], ['#/simulators', 'Simulators'],
  ],
  teacher: [
    ['#/staff', 'Dashboard'], ['#/staff/students', 'My students'], ['#/staff/batches', 'My classes'],
    ['#/staff/questions', 'Question bank'], ['#/staff/tests', 'Tests'], ['#/staff/results', 'Results'],
    ['#/staff/requests', 'Requests'], ['#/practice', 'Practice'], ['#/simulators', 'Simulators'],
  ],
  student: [
    ['#/me', 'Home'], ['#/practice', 'Practice'], ['#/simulators', 'Simulators'],
    ['#/me/history', 'My results'], ['#/me/requests', 'Requests'], ['#/me/profile', 'Profile'],
  ],
};

function match(path) {
  for (const r of routes) {
    const a = r.path.split('/'); const b = path.split('/');
    if (a.length !== b.length) continue;
    const params = {};
    if (a.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(b[i])), true) : seg === b[i]))) {
      return { route: r, params };
    }
  }
  return null;
}

export const home = () => (session.profile?.role === 'student' ? '#/me' : '#/staff');
export const isAdmin = () => session.profile?.role === 'admin';

export function go(hash) {
  if (location.hash === hash) router(); else location.hash = hash;
}

// ---------- Shell -----------------------------------------------------
function shell() {
  const role = session.profile.role;
  const nav = h('nav', { class: 'nav', id: 'nav' },
    NAV[role].map(([href, label]) => h('a', { href, 'data-href': href }, label)));
  const menuBtn = h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => nav.classList.toggle('open') }, '☰');
  const bell = STAFF.includes(role) ? staffNotificationBell() : null;
  const userMenu = h('div', { class: 'user-chip' },
    bell ? bell.el : null,
    h('a', { href: role === 'student' ? '#/me/account' : '#/staff/account', class: 'user-name', title: 'Account' },
      session.profile.full_name || session.user.email,
      h('span', { class: `role-tag ${role}` }, role)),
    theme.toggleButton(),
    h('button', { class: 'btn ghost small', onclick: logout }, 'Log out'));
  const header = h('header', { class: 'topbar' },
    menuBtn, h('a', { class: 'brand', href: home() }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME), userMenu);
  const main = h('main', { class: 'main', id: 'main' });
  clear(app).append(header, h('div', { class: 'layout' }, nav, main));
  nav.addEventListener('click', (e) => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
}

function publicShell(path) {
  const header = h('header', { class: 'topbar public-topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME),
    h('nav', { class: 'public-nav' },
      h('a', { class: `btn ghost small ${path === '/practice' ? 'active-pill' : ''}`, href: '#/practice' }, 'Practice'),
      h('a', { class: `btn ghost small ${path.startsWith('/simulators') ? 'active-pill' : ''}`, href: '#/simulators' }, 'All Simulators (12)'),
      theme.toggleButton(),
      h('a', { class: 'btn small', href: '#/' }, 'Log in')));
  const main = h('main', { class: 'main public-main', id: 'main' });
  clear(app).append(header, main);
}

function highlightNav(path) {
  let best = null;
  for (const a of document.querySelectorAll('#nav a')) {
    const href = a.dataset.href.slice(1);
    a.classList.remove('active');
    if ((path === href || path.startsWith(href + '/')) && (!best || href.length > best.dataset.href.length - 1)) best = a;
  }
  best?.classList.add('active');
}

let renderToken = 0;
export async function router() {
  const hashPath = (location.hash.slice(1) || '').split('?')[0];
  const cleanPathname = location.pathname !== '/' && match(location.pathname) ? location.pathname : '';
  const path = hashPath || cleanPathname || (session.profile ? home().slice(1) : '/');
  const m = match(path);

  if (!session.profile) {
    if (!m || m.route.roles !== null) {
      renderLogin(app);
      return;
    }
    if (!document.getElementById('main') || !document.querySelector('.public-topbar')) {
      publicShell(path);
    } else {
      for (const a of document.querySelectorAll('.public-nav a')) {
        const href = a.getAttribute('href').slice(1);
        a.classList.toggle('active-pill', href !== '/' && (path === href || path.startsWith(href + '/')));
      }
    }
  } else {
    if (!m || (m.route.roles && !m.route.roles.includes(session.profile.role))) {
      location.replace(home());
      return;
    }
    if (!document.getElementById('main') || !document.getElementById('nav')) shell();
    highlightNav(path);
  }

  const main = document.getElementById('main');
  const token = ++renderToken;
  clear(main).append(h('div', { class: 'loading' }, 'Loading…'));
  try {
    const mod = await m.route.view();
    if (token !== renderToken) return;
    const container = h('div', { class: 'view' });
    clear(main).append(container, siteFooter());
    window.scrollTo(0, 0);
    sessionStorage.removeItem('reloaded-for-update');
    await mod.default(container, { params: m.params, query: new URLSearchParams(location.hash.split('?')[1] || ''), session });
  } catch (e) {
    if (token !== renderToken) return;
    if (/dynamically imported module|Importing a module script failed/i.test(e.message) && !sessionStorage.getItem('reloaded-for-update')) {
      sessionStorage.setItem('reloaded-for-update', '1');
      location.reload();
      return;
    }
    errorToast(e);
    clear(main).append(h('div', { class: 'card error-card' }, h('h2', 'Something went wrong'), h('p', e.message)), siteFooter());
  }
}

// ---------- Auth ------------------------------------------------------
async function loadProfile(user) {
  const profile = await q(sb.from('profiles').select('*').eq('id', user.id).maybeSingle());
  if (!profile) throw new Error('Your account has no profile yet. Ask the admin to check it.');
  if (!profile.is_active) throw new Error('Your account is disabled. Please speak to your teacher.');
  return profile;
}

async function onSession(s) {
  if (!s?.user) {
    session.user = null; session.profile = null;
    theme.setUser(null);
    router();
    return;
  }
  if (session.user?.id === s.user.id && session.profile) return;
  try {
    session.user = s.user;
    theme.setUser(s.user.id);
    session.profile = await loadProfile(s.user);
    clear(app);
    const curPath = (location.hash.slice(1) || '').split('?')[0];
    const m = match(curPath);
    if (!curPath || curPath === '/' || curPath === '/login' || !m) location.replace(home());
    shell();
    router();
  } catch (e) {
    await sb.auth.signOut();
    session.user = null; session.profile = null;
    renderLogin(app, e.message);
  }
}

export async function logout() {
  await sb.auth.signOut();
  session.user = null; session.profile = null;
  theme.setUser(null);
  location.hash = '';
  renderLogin(app);
}

async function start() {
  theme.apply();
  window.addEventListener('hashchange', router);
  if (!configured) {
    const rawPath = (location.hash.slice(1) || '').split('?')[0];
    const m = match(rawPath);
    if (m && m.route.roles === null) { router(); return; }
    renderNotConfigured(app);
    return;
  }
  const { data } = await sb.auth.getSession();
  await onSession(data.session);
  sb.auth.onAuthStateChange((event, s) => {
    if (event === 'SIGNED_OUT') onSession(null);
    else if (event === 'SIGNED_IN') setTimeout(() => onSession(s), 0);  // avoid deadlock inside the callback
  });
}

start();
