// Home page of a teacher who signed up on their own (not staff): their tools,
// their latest papers (kept in this browser) and their own progress.
import { sb, q, rpc } from '../supa.js';
import { h, add, card, pageHead, stat, fmtDate } from '../ui.js';
import { store, questions } from '../paper/model.js';

export default async function teacherHome(root, { session }) {
  const uid = session.user.id;
  let fresh = false;
  try { fresh = !!sessionStorage.getItem('pp-just-signed-up'); sessionStorage.removeItem('pp-just-signed-up'); } catch { /* ignore */ }
  const [prog, courses, practice] = await Promise.all([
    q(sb.from('page_progress').select('page_id, course_id, status, updated_at').eq('student_id', uid)),
    q(sb.from('courses').select('id, title, icon').eq('published', true).order('sort_order').order('created_at')),
    rpc('practice_stats').catch(() => null),
  ]);
  const papers = store(uid).papers().slice(0, 4);
  const last = [...prog].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
  const lastPage = last ? await q(sb.from('course_pages').select('id, title').eq('id', last.page_id).maybeSingle()).catch(() => null) : null;
  const tile = ([href, icon, title, sub]) => h('a', { class: 'quick-tile', href }, h('span', { class: 'quick-icon' }, icon), h('strong', title), h('span', { class: 'muted small' }, sub));

  add(root,
    pageHead(`Hi ${session.profile.full_name?.split(' ')[0] || ''}`, 'Everything here is ready to use in your lessons'),
    fresh ? h('div', { class: 'card welcome-card' }, h('h2', 'Welcome aboard! 🚀'),
      h('p', 'Your teacher account is ready. Start with a ', h('a', { href: '#/worksheet' }, 'question paper'), ' in your school’s format, or open a ', h('a', { href: '#/me/courses' }, 'course page'), ' and press Present.'),
      h('p', { class: 'muted small' }, `Your username is ${session.profile.username || ''}. Keep your password safe: there is no email reset.`)) : null,
    card('Teach', h('div', { class: 'quick-tiles' }, [
      ['#/worksheet', '📄', 'Question papers', 'Worksheets and tests with your school’s header. Print, PDF or Word'],
      ['#/me/courses', '📚', 'Courses', 'Notes for every class. Present as slides, print or save as Word'],
      ['#/me/sims', '🧪', 'Simulators', 'Show an experiment on the big screen'],
      ['#/me/practice', '🎯', 'Practice', 'Past paper questions with answers'],
    ].map(tile))),
    papers.length ? card('My latest papers', papers.map((p) => h('div', { class: 'pm-saved' }, h('div', h('strong', p.name || 'Paper'), h('div', { class: 'muted small' }, `${questions(p).length} questions · ${fmtDate(p.updated)}`)))),
      h('a', { href: '#/worksheet?tab=save' }, 'Open my papers')) : null,
    card('My progress', h('div', { class: 'stats' },
      stat('Courses opened', `${new Set(prog.map((p) => p.course_id)).size} / ${courses.length}`, '#/me/courses'),
      stat('Pages done', prog.filter((p) => p.status === 'done').length, '#/me/courses'),
      practice ? stat('Questions answered', practice.answered || 0, '#/me/practice') : null),
    lastPage ? h('p', 'Last opened: ', h('a', { href: `#/me/pages/${lastPage.id}` }, lastPage.title)) : null));
}
