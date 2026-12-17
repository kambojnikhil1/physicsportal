import { sb, configured, q, PROFILE_COLS } from './supa.js';
import { h, clear, errorToast } from './ui.js';
import { PORTAL_NAME, TURNSTILE_SITE_KEY } from './config.js';
import { renderLogin, renderNotConfigured } from './views/login.js';
import { renderLanding } from './views/home.js';
import { siteFooter } from './views/footer.js';
import { staffNotificationBell } from './views/flag.js';
import * as theme from './theme.js';
import * as notices from './notices.js';
import { loadStyle } from './course/style.js';

const app = document.getElementById('app');

export const session = { user: null, profile: null };

// ---------- Routes ----------------------------------------------------
// path pattern -> { view: () => import(view), roles } (roles: null = public)
const STAFF = ['admin', 'teacher'];
const routes = [
  { path: '/practice', view: () => import('./views/practice.js'), roles: null },
  { path: '/sims', view: () => import('./views/sims.js'), roles: null },
  { path: '/sims/:id', view: () => import('./views/sims.js'), roles: null },
  { path: '/simulators', view: () => import('./views/sims.js'), roles: null },
  { path: '/simulators/:id', view: () => import('./views/sims.js'), roles: null },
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
  { path: '/staff/written', view: () => import('./views/staff/written.js'), roles: STAFF },
  { path: '/staff/written/:id', view: () => import('./views/staff/written.js'), roles: STAFF },
  { path: '/staff/assignments/:id', view: () => import('./views/staff/assignment.js'), roles: STAFF },
  { path: '/staff/attempts/:id', view: () => import('./views/staff/attempt-review.js'), roles: STAFF },
  { path: '/staff/requests', view: () => import('./views/staff/requests.js'), roles: STAFF },
  { path: '/staff/import', view: () => import('./views/staff/import.js'), roles: ['admin'] },
  { path: '/staff/account', view: () => import('./views/account.js'), roles: STAFF },
  { path: '/staff/notices', view: () => import('./views/staff/notices.js'), roles: STAFF },
  { path: '/staff/courses', view: () => import('./views/staff/courses.js'), roles: STAFF },
  { path: '/staff/courses/import-pack', view: () => import('./views/staff/pack-import.js'), roles: STAFF },
  { path: '/staff/courses/import-canvas', view: () => import('./views/staff/canvas-import.js'), roles: STAFF },
  { path: '/staff/courses/:id', view: () => import('./views/staff/course-edit.js'), roles: STAFF },
  { path: '/staff/pages/:id/edit', view: () => import('./views/staff/page-edit.js'), roles: STAFF },
  { path: '/staff/course-style', view: () => import('./views/staff/course-style.js'), roles: ['admin'] },
  { path: '/staff/learn/:id', view: () => import('./views/learn/course.js'), roles: STAFF },
  { path: '/staff/learn/page/:id', view: () => import('./views/learn/page.js'), roles: STAFF },
  { path: '/staff/learn/practice/:id', view: () => import('./views/learn/practice.js'), roles: STAFF },
  { path: '/staff/learn/quiz/:id', view: () => import('./views/learn/quiz.js'), roles: STAFF },
  { path: '/staff/sims', view: () => import('./views/sims.js'), roles: STAFF },
  { path: '/staff/sims/:id', view: () => import('./views/sims.js'), roles: STAFF },
  { path: '/staff/practice', view: () => import('./views/practice.js'), roles: STAFF },
  { path: '/staff/signups', view: () => import('./views/staff/signups.js'), roles: STAFF },
  { path: '/staff/feedback', view: () => import('./views/staff/feedback.js'), roles: ['admin'] },
  { path: '/welcome', view: () => import('./views/home.js'), roles: ['admin', 'teacher', 'student'] },

  { path: '/me', view: () => import('./views/student/home.js'), roles: ['student'] },
  { path: '/me/take/:id', view: () => import('./views/student/take-test.js'), roles: ['student'] },
  { path: '/me/attempts/:id', view: () => import('./views/student/attempt.js'), roles: ['student'] },
  { path: '/me/notices', view: () => import('./views/student/notices.js'), roles: ['student'] },
  { path: '/me/history', view: () => import('./views/student/history.js'), roles: ['student'] },
  { path: '/me/requests', view: () => import('./views/student/requests.js'), roles: ['student'] },
  { path: '/me/profile', view: () => import('./views/student/profile.js'), roles: ['student'] },
  { path: '/me/account', view: () => import('./views/account.js'), roles: ['student'] },
  { path: '/me/courses', view: () => import('./views/learn/courses.js'), roles: ['student'] },
  { path: '/me/courses/:id', view: () => import('./views/learn/course.js'), roles: ['student'] },
  { path: '/me/pages/:id', view: () => import('./views/learn/page.js'), roles: ['student'] },
  { path: '/me/practice/:id', view: () => import('./views/learn/practice.js'), roles: ['student'] },
  { path: '/me/sims', view: () => import('./views/sims.js'), roles: ['student'] },
  { path: '/me/practice', view: () => import('./views/practice.js'), roles: ['student'] },
  { path: '/me/sims/:id', view: () => import('./views/sims.js'), roles: ['student'] },
  { path: '/me/quiz/:id', view: () => import('./views/learn/quiz.js'), roles: ['student'] },
];

const NAV = {
  admin: [
    ['#/staff', 'Dashboard'], ['#/staff/users', 'Users'], ['#/staff/batches', 'Classes'],
    ['#/staff/courses', 'Courses'], ['#/staff/sims', 'Simulators'], ['#/staff/practice', 'Practice'], ['#/staff/questions', 'Question bank'], ['#/staff/papers', 'Papers'], ['#/staff/tests', 'Tests'],
    ['#/staff/written', 'Written work'], ['#/staff/results', 'Results'], ['#/staff/notices', 'Notices'], ['#/staff/requests', 'Requests'], ['#/staff/signups', 'Sign-ups'], ['#/staff/feedback', 'Feedback'], ['#/staff/import', 'Import'],
    ['#/welcome', 'About & help'],
  ],
  teacher: [
    ['#/staff', 'Dashboard'], ['#/staff/students', 'My students'], ['#/staff/batches', 'My classes'],
    ['#/staff/courses', 'Courses'], ['#/staff/sims', 'Simulators'], ['#/staff/practice', 'Practice'], ['#/staff/questions', 'Question bank'], ['#/staff/tests', 'Tests'], ['#/staff/written', 'Written work'], ['#/staff/results', 'Results'],
    ['#/staff/notices', 'Notices'], ['#/staff/requests', 'Requests'], ['#/staff/signups', 'Join requests'], ['#/welcome', 'About & help'],
  ],
  student: [
    ['#/me', 'Home'], ['#/me/practice', 'Practice'], ['#/me/notices', 'Notices'], ['#/me/courses', 'Courses'], ['#/me/sims', 'Simulators'], ['#/me/history', 'My results'], ['#/me/requests', 'Requests'], ['#/me/profile', 'Profile'],
    ['#/welcome', 'About & help'],
  ],
};

// General students (signed up themselves) get courses, simulators, notices,
// requests and profile, but not the test results area.
const BW_ONLY = ['#/me/history'];
const BW_ONLY_ROUTES = /^\/me\/(history|attempts|take)\b/;
export const isGeneralStudent = () => session.profile?.role === 'student' && session.profile.cohort === 'general';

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

// ---------- Shells ----------------------------------------------------
let activeCleanup = null;
function runCleanup() {
  if (typeof activeCleanup === 'function') {
    try { activeCleanup(); } catch (_) { /* ignore */ }
  }
  activeCleanup = null;
}

function shell() {
  const role = session.profile.role;
  const isStaff = role === 'admin' || role === 'teacher';
  const nav = h('nav', { class: 'nav', id: 'nav' },
    NAV[role].filter(([href]) => !(isGeneralStudent() && BW_ONLY.includes(href)))
      .map(([href, label]) => (/\/practice$/.test(href)
        ? h('a', { href, 'data-href': href, class: 'nav-hot' }, h('span', { class: 'nav-hot-icon', 'aria-hidden': 'true' }, '🎯'), label, h('span', { class: 'nav-hot-tag' }, 'New'))
        : h('a', { href, 'data-href': href }, label))));
  const menuBtn = h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => nav.classList.toggle('open') }, '☰');
  const bell = isStaff ? staffNotificationBell() : null;
  const userMenu = h('div', { class: 'user-chip' },
    bell ? bell.el : null,
    h('a', { href: role === 'student' ? '#/me/account' : '#/staff/account', class: 'user-name', title: 'Account' },
      session.profile.full_name || session.user.email,
      h('span', { class: `role-tag ${role}` }, role)),
    theme.toggleButton(),
    h('button', { class: 'btn ghost small', onclick: logout }, 'Log out'));
  const header = h('header', { class: 'topbar' },
    menuBtn, h('a', { class: 'brand', href: home() }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME), userMenu);
  const viewHost = h('div', { id: 'main' });
  const main = h('main', { class: 'main' }, viewHost, siteFooter());
  clear(app).append(header, role === 'student' ? notices.tickerSlot() : null, h('div', { class: 'layout' }, nav, main));
  if (role === 'student') notices.startStudent(session.user.id);
  nav.addEventListener('click', (e) => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
}

function publicShell(activePath) {
  let host = document.getElementById('public-main');
  if (!host) {
    const navLinks = [
      ['#/', 'Home'],
      ['#/practice', 'Practice'],
      ['#/sims', 'Simulators'],
      ['#/generator', 'Test Generator'],
    ];
    const nav = h('nav', { class: 'hp-nav', id: 'public-nav' }, navLinks.map(([href, label]) => h('a', { href, 'data-href': href }, label)));
    const bar = h('header', { class: 'hp-topbar' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME),
      nav,
      h('div', { class: 'hp-row' },
        theme.toggleButton(),
        TURNSTILE_SITE_KEY ? h('a', { class: 'btn ghost small', href: '#/signup' }, 'Sign up') : null,
        h('a', { class: 'btn small', href: '#/login' }, 'Log in')));
    host = h('div', { id: 'public-main' });
    const main = h('main', { class: 'main public-main' }, host, siteFooter());
    clear(app).append(h('div', { class: 'hp-page' }, bar, main));
  }
  for (const a of document.querySelectorAll('#public-nav a')) {
    const href = a.dataset.href.slice(1);
    const on = activePath === href || (href === '/sims' && (activePath.startsWith('/sims') || activePath.startsWith('/simulators')));
    a.classList.toggle('active', on);
  }
  return host;
}

// Pages that belong under another menu item.
const NAV_ALIAS = [[/^\/staff\/(pages|learn|course-style)\b/, '/staff/courses'], [/^\/me\/(pages|quiz)\b|^\/me\/practice\//, '/me/courses']];

function highlightNav(path) {
  for (const [re, to] of NAV_ALIAS) if (re.test(path)) path = to;
  let best = null;
  for (const a of document.querySelectorAll('#nav a')) {
    const href = a.dataset.href.slice(1);
    a.classList.remove('active');
    if ((path === href || path.startsWith(href + '/')) && (!best || href.length > best.dataset.href.length - 1)) best = a;
  }
  best?.classList.add('active');
}

let renderToken = 0;

async function renderMatchedView(target, m, query) {
  const token = ++renderToken;
  runCleanup();
  clear(target).append(h('div', { class: 'loading' }, 'Loading…'));
  try {
    const mod = await m.route.view();
    if (token !== renderToken) return;
    const container = h('div', { class: 'view' });
    clear(target).append(container);
    window.scrollTo(0, 0);
    sessionStorage.removeItem('reloaded-for-update');
    const cleanup = await mod.default(container, { params: m.params, query, session });
    if (token === renderToken && typeof cleanup === 'function') activeCleanup = cleanup;
  } catch (e) {
    if (token !== renderToken) return;
    // Right after a new version is published, the browser may hold old files.
    // Reload once to pick up the new ones before showing an error.
    if (/dynamically imported module|Importing a module script failed/i.test(e.message) && !sessionStorage.getItem('reloaded-for-update')) {
      sessionStorage.setItem('reloaded-for-update', '1');
      location.reload();
      return;
    }
    errorToast(e);
    clear(target).append(h('div', { class: 'card error-card' }, h('h2', 'Something went wrong'), h('p', e.message)));
  }
}

// Logged out: the site root shows the public homepage; Practice, Simulators,
// Test Generator and Sign-up open without logging in; portal-only links show login.
function showPublic(message) {
  runCleanup();
  const raw = location.hash.slice(1) || '';
  const path = raw.split('?')[0] || '/';
  const query = new URLSearchParams(raw.split('?')[1] || '');
  const m = match(path);

  if (!message && path === '/signup') {
    import('./views/signup.js').then((mod) => mod.renderSignup(app));
    return;
  }
  if (!message && m && m.route.roles === null) {
    const host = publicShell(path);
    renderMatchedView(host, m, query);
    return;
  }
  if (message || (location.hash.startsWith('#/') && path !== '/')) {
    renderLogin(app, message);
    return;
  }
  renderLanding(app);
}

export async function router() {
  if (!session.profile) { if (!session.user && configured) showPublic(); return; }
  const raw = location.hash.slice(1) || '';
  const path = raw.split('?')[0] || home().slice(1);
  const query = new URLSearchParams(raw.split('?')[1] || '');
  const m = match(path);
  if (!m || (m.route.roles && !m.route.roles.includes(session.profile.role))
      || (isGeneralStudent() && BW_ONLY_ROUTES.test(path))) { location.replace(home()); return; }
  if (!document.getElementById('main')) shell();
  highlightNav(path);
  await renderMatchedView(document.getElementById('main'), m, query);
}

// ---------- Auth ------------------------------------------------------
async function loadProfile(user) {
  const profile = await q(sb.from('profiles').select(PROFILE_COLS).eq('id', user.id).maybeSingle());
  if (!profile) throw new Error('Your account has no profile yet. Ask the admin to check it.');
  if (!profile.is_active) throw new Error('Your account is disabled. Please speak to your teacher.');
  profile.email = user.email;  // own login email (profiles.email is not readable from the site)
  if (profile.role === 'student') {
    // BW if in any BW class; General if in General classes or signed up themselves.
    const { data: links } = await sb.from('batch_students').select('batch:batches(*)').eq('student_id', user.id);
    const groups = (links || []).map((l) => l.batch?.cohort).filter(Boolean);
    const { data: me } = await sb.from('profiles').select('self_signup').eq('id', user.id).maybeSingle();
    profile.self_signup = !!me?.self_signup;
    profile.cohort = groups.includes('bw') ? 'bw' : (groups.includes('general') || profile.self_signup) ? 'general' : 'bw';
  }
  return profile;
}

async function onSession(s) {
  if (!s?.user) {
    session.user = null; session.profile = null;
    notices.stop();
    theme.setUser(null);
    showPublic();
    return;
  }
  if (session.user?.id === s.user.id && session.profile) return;
  try {
    session.user = s.user;
    theme.setUser(s.user.id);
    session.profile = await loadProfile(s.user);
    loadStyle();  // universal course style (fonts etc.); not awaited
    clear(app);
    if (!location.hash || location.hash === '#/' || location.hash === '#/login') location.replace(home());
    shell();
    router();
  } catch (e) {
    history.replaceState(null, '', '#/login');
    await sb.auth.signOut();
    session.user = null; session.profile = null;
    renderLogin(app, e.message);
  }
}

export async function logout() {
  runCleanup();
  notices.stop();
  await sb.auth.signOut();
  session.user = null; session.profile = null;
  theme.setUser(null);
  history.replaceState(null, '', location.pathname + location.search);
  renderLanding(app);
}

function normalizeCleanPath() {
  if (location.hash) return;
  const p = location.pathname;
  const map = [
    ['/practice', '#/practice'],
    ['/simulators', '#/sims'],
    ['/sims', '#/sims'],
    ['/generator', '#/generator'],
    ['/signup', '#/signup'],
    ['/login', '#/login'],
  ];
  for (const [suffix, target] of map) {
    if (p.endsWith(suffix)) {
      history.replaceState(null, '', `${p.slice(0, p.length - suffix.length) || '/'}${target}`);
      return;
    }
    const subMatch = p.match(new RegExp(`${suffix}/([^/]+)$`));
    if (subMatch && (suffix === '/sims' || suffix === '/simulators')) {
      history.replaceState(null, '', `${p.slice(0, p.length - subMatch[0].length) || '/'}#/sims/${subMatch[1]}`);
      return;
    }
  }
}

async function start() {
  theme.apply();
  normalizeCleanPath();
  if (!configured) {
    const hash = (location.hash.slice(1) || '/').split('?')[0];
    if (match(hash)?.route.roles === null) showPublic();
    else renderNotConfigured(app);
    return;
  }
  window.addEventListener('hashchange', router);
  const { data } = await sb.auth.getSession();
  await onSession(data.session);
  sb.auth.onAuthStateChange((event, s) => {
    if (event === 'SIGNED_OUT') onSession(null);
    else if (event === 'SIGNED_IN') setTimeout(() => onSession(s), 0);  // avoid deadlock inside the callback
  });
}

start();
