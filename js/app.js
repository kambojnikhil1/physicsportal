import { sb, configured, q, PROFILE_COLS, recovery } from './supa.js';
import { h, clear, errorToast, toast } from './ui.js';
import { PORTAL_NAME } from './config.js';
import { renderLogin, renderNotConfigured, renderNewPassword } from './views/login.js';
import { renderLanding } from './views/home.js';
import * as theme from './theme.js';
import * as notices from './notices.js';
import * as flags from './flags.js';
import { loadStyle } from './course/style.js';

const app = document.getElementById('app');

export const session = { user: null, profile: null };

// ---------- Routes ----------------------------------------------------
// path pattern -> { load: () => import(view), roles }
const STAFF = ['admin', 'teacher'];
const routes = [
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
  { path: '/staff/flags', view: () => import('./views/staff/flags.js'), roles: STAFF },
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
  { path: '/worksheet', view: () => import('./views/worksheet.js'), roles: ['admin', 'teacher', 'student'] },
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
    ['#/staff/written', 'Written work'], ['#/staff/results', 'Results'], ['#/staff/notices', 'Notices'], ['#/staff/flags', 'Flagged Qs'], ['#/staff/requests', 'Requests'], ['#/worksheet', 'Question papers'], ['#/staff/signups', 'Sign-ups'], ['#/staff/feedback', 'Feedback'], ['#/staff/import', 'Import'],
    ['#/welcome', 'About & help'],
  ],
  teacher: [
    ['#/staff', 'Dashboard'], ['#/staff/students', 'My students'], ['#/staff/batches', 'My classes'],
    ['#/staff/courses', 'Courses'], ['#/staff/sims', 'Simulators'], ['#/staff/practice', 'Practice'], ['#/staff/questions', 'Question bank'], ['#/staff/tests', 'Tests'], ['#/staff/written', 'Written work'], ['#/staff/results', 'Results'],
    ['#/staff/notices', 'Notices'], ['#/staff/flags', 'Flagged Qs'], ['#/staff/requests', 'Requests'], ['#/worksheet', 'Question papers'], ['#/staff/signups', 'Join requests'], ['#/welcome', 'About & help'],
  ],
  general_teacher: [
    ['#/me', 'Home'], ['#/me/courses', 'Courses'], ['#/worksheet', 'Question papers'], ['#/me/sims', 'Simulators'], ['#/me/practice', 'Practice'], ['#/me/profile', 'Profile'],
    ['#/welcome', 'About & help'],
  ],
  student: [
    ['#/me', 'Home'], ['#/me/practice', 'Practice'], ['#/me/notices', 'Notices'], ['#/me/courses', 'Courses'], ['#/me/sims', 'Simulators'], ['#/me/history', 'My results'], ['#/me/requests', 'Requests'], ['#/me/profile', 'Profile'],
    ['#/welcome', 'About & help'],
  ],
};

// General students (signed up themselves) get courses, simulators, practice,
// notices and profile, but no tests, results or requests: nobody teaches them here.
const BW_ONLY = ['#/me/history', '#/me/requests'];
const BW_ONLY_ROUTES = /^\/me\/(history|attempts|take|requests)\b/;
export const isGeneralStudent = () => session.profile?.role === 'student' && session.profile.cohort === 'general';
// Signed up as a teacher: an independent user, not staff. The database role is
// 'student' (SQL 0023), so the routes are the student ones with a teacher menu.
export const isGeneralTeacher = () => session.profile?.role === 'student' && session.profile.kind === 'teacher';
const navFor = () => (isGeneralTeacher() ? NAV.general_teacher : NAV[session.profile.role].filter(([href]) => !(isGeneralStudent() && BW_ONLY.includes(href))));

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
    navFor().map(([href, label]) => (/\/practice$/.test(href)
        ? h('a', { href, 'data-href': href, class: 'nav-hot' }, h('span', { class: 'nav-hot-icon', 'aria-hidden': 'true' }, '🎯'), label, h('span', { class: 'nav-hot-tag' }, 'New'))
        : h('a', { href, 'data-href': href }, label))));
  const menuBtn = h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => nav.classList.toggle('open') }, '☰');
  const userMenu = h('div', { class: 'user-chip' },
    h('a', { href: role === 'student' ? '#/me/account' : '#/staff/account', class: 'user-name', title: 'Account' },
      session.profile.full_name || session.user.email,
      h('span', { class: `role-tag ${isGeneralTeacher() ? 'teacher' : role}` }, isGeneralTeacher() ? 'teacher' : role)),
    role === 'student' ? null : flags.bell(),
    theme.toggleButton(),
    h('button', { class: 'btn ghost small', onclick: logout }, 'Log out'));
  const header = h('header', { class: 'topbar' },
    menuBtn, h('a', { class: 'brand', href: home() }, h('span', { class: 'logo' }, h('span', '⚛')), PORTAL_NAME), userMenu);
  const main = h('main', { class: 'main', id: 'main' });
  clear(app).append(header, role === 'student' && !isGeneralTeacher() ? notices.tickerSlot() : null, h('div', { class: 'layout' }, nav, main));
  if (role !== 'student') flags.startStaff(); else if (!isGeneralTeacher()) notices.startStudent(session.user.id);
  nav.addEventListener('click', (e) => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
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

// The maths library (KaTeX) is large, so the homepage and simulators do not wait
// for it. Pages that may show formulas wait until it is ready.
let mathsReady = null;
function maths() {
  mathsReady ||= new Promise((res) => {
    const s = h('script', { src: 'vendor/katex/katex.min.js' });
    s.onload = s.onerror = () => res();  // without it, formulas show as plain text
    document.head.append(s);
  });
  return mathsReady;
}

let renderToken = 0;
// Logged out: the site root shows the public homepage. Any portal link
// (#/login, or a bookmarked #/me/...) shows the login card instead.
// Free pages anyone can open without an account: simulators, practice, worksheets.
const PUBLIC = /^#\/(sims|practice|worksheet)(\/|\?|$)/;
function showPublic(message) {
  const hash = location.hash;
  if (!message && PUBLIC.test(hash)) { Promise.all([import('./views/public.js'), /^#\/sims/.test(hash) ? null : maths()]).then(([m]) => m.renderPublic(app, hash)).catch(errorToast); return; }
  if (!message && hash.split('?')[0] === '#/signup') import('./views/signup.js').then((m) => m.renderSignup(app));
  else if (message || (hash.startsWith('#/') && hash !== '#/')) renderLogin(app, message);
  else renderLanding(app);
}

async function router() {
  // (recovery.pending: the new-password screen is up; the client clearing the
  // token from the address bar must not replace it with the homepage.)
  if (!session.profile) { if (!session.user && configured && !recovery.pending) showPublic(); return; }
  const path = (location.hash.slice(1) || '').split('?')[0] || home().slice(1);
  // Public links (#/sims, #/practice) open the logged-in version.
  const pub = path.match(/^\/(sims|practice)(\/.*)?$/);
  if (pub) { location.replace(`${session.profile.role === 'student' ? '#/me' : '#/staff'}/${pub[1]}${pub[1] === 'sims' ? pub[2] || '' : ''}`); return; }
  const m = match(path);
  if (!m || !m.route.roles.includes(session.profile.role)
      || (isGeneralStudent() && BW_ONLY_ROUTES.test(path))) { location.replace(home()); return; }
  if (!document.getElementById('main')) shell();
  document.querySelectorAll('.modal-back').forEach((m) => m.remove());  // a dialog never outlives its page
  highlightNav(path);
  const main = document.getElementById('main');
  const token = ++renderToken;
  clear(main).append(h('div', { class: 'loading' }, 'Loading…'));
  try {
    const [mod] = await Promise.all([m.route.view(), maths()]);
    if (token !== renderToken) return;
    const container = h('div', { class: 'view' });
    clear(main).append(container);
    window.scrollTo(0, 0);
    sessionStorage.removeItem('reloaded-for-update');
    await mod.default(container, { params: m.params, query: new URLSearchParams(location.hash.split('?')[1] || ''), session });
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
    clear(main).append(h('div', { class: 'card error-card' }, h('h2', 'Something went wrong'), h('p', e.message)));
  }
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
    // (separate query: the column arrives with SQL 0023)
    const { data: k } = await sb.from('profiles').select('kind').eq('id', user.id).maybeSingle();
    profile.kind = k?.kind === 'teacher' ? 'teacher' : 'student';
    profile.cohort = profile.kind === 'teacher' ? 'general' : groups.includes('bw') ? 'bw' : (groups.includes('general') || profile.self_signup) ? 'general' : 'bw';
  }
  return profile;
}

async function onSession(s) {
  if (!s?.user) {
    session.user = null; session.profile = null;
    notices.stop(); flags.stopStaff();
    theme.setUser(null);
    if (recovery.pending) {
      // Reset link that expired or was already used.
      recovery.pending = false;
      cleanResetUrl();
      renderLogin(app, `That reset link did not work${recovery.failed ? ` (${recovery.failed})` : ''}. Ask for a new one below.`, { forgot: true });
      return;
    }
    showPublic();
    return;
  }
  if (recovery.pending) {
    // Arrived from a "reset your password" email: new password first.
    notices.stop(); flags.stopStaff();
    session.user = null; session.profile = null;
    renderNewPassword(app, {
      email: s.user.email,
      onDone: () => { recovery.pending = false; cleanResetUrl(); onSession(s); setTimeout(() => toast('Password changed. You are logged in.'), 300); },
      onCancel: () => { recovery.pending = false; cleanResetUrl(); logout(); },
    });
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
  notices.stop(); flags.stopStaff();
  await sb.auth.signOut();
  session.user = null; session.profile = null;
  theme.setUser(null);
  history.replaceState(null, '', location.pathname + location.search);
  renderLanding(app);
}

// Drop ?reset=1 (and any token leftovers) from the address bar.
function cleanResetUrl() {
  history.replaceState(null, '', location.pathname + (location.hash.startsWith('#/') ? location.hash : ''));
}

async function start() {
  theme.apply();
  if (!configured) { renderNotConfigured(app); return; }
  window.addEventListener('hashchange', router);
  const { data } = await sb.auth.getSession();
  await onSession(data.session);
  sb.auth.onAuthStateChange((event, s) => {
    if (event === 'SIGNED_OUT') onSession(null);
    else if (event === 'PASSWORD_RECOVERY' && !recovery.pending) { recovery.pending = true; setTimeout(() => onSession(s), 0); }
    else if (event === 'SIGNED_IN') setTimeout(() => onSession(s), 0);  // avoid deadlock inside the callback
  });
}

start();
