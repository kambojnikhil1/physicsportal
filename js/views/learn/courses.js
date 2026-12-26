// Student: list of courses open to me, with progress.
import { sb, q } from '../../supa.js';
import { h, add, pageHead, levelLabel } from '../../ui.js';
import { LEVELS } from '../../config.js';
import { paths, coverStyle, progressBar, stats } from '../../course/data.js';

export default async function courses(root, { session }) {
  const P = paths(session);
  const [list, pages, prog] = await Promise.all([
    q(sb.from('courses').select('*').eq('published', true).order('sort_order').order('created_at')),
    q(sb.from('course_pages').select('id, course_id, title, published')),
    q(sb.from('page_progress').select('page_id, course_id, status, updated_at').eq('student_id', session.user.id)),
  ]);
  const progress = new Map(prog.map((p) => [p.page_id, p]));
  const visiblePages = pages.filter((p) => p.published || !P.preview);

  // General users see every class: chips to show one level (remembered on this device).
  const LVL = 'pp-course-level';
  const levels = LEVELS.filter((l) => list.some((c) => (c.levels || []).includes(l.value)));
  const general = session.profile.cohort === 'general';
  let level = ''; try { level = localStorage.getItem(LVL) || ''; } catch { /* ignore */ }
  if (!levels.some((l) => l.value === level)) level = '';
  const chips = h('div', { class: 'px-chips course-chips', role: 'group', 'aria-label': 'Class' });
  const drawLevel = () => {
    chips.replaceChildren(...[{ value: '', label: 'All classes' }, ...levels].map((l) => h('button', { type: 'button', class: `px-chip ${level === l.value ? 'on' : ''}`, 'aria-pressed': String(level === l.value),
      onclick: () => { level = l.value; try { localStorage.setItem(LVL, level); } catch { /* ignore */ } drawLevel(); } }, l.label)));
    root.querySelectorAll('.course-card').forEach((a) => { a.hidden = !!level && !(a.dataset.levels || '').split(' ').includes(level); });
  };

  const latest = [...prog].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
  const latestCourse = latest && list.find((c) => c.id === latest.course_id);
  const latestPage = latest && pages.find((p) => p.id === latest.page_id);

  add(root,
    pageHead('Courses', general ? 'Notes, simulations, videos and quick checks. Every class is open to you' : 'Notes, simulations, videos and quick checks for your class'),
    latestCourse && latestPage ? h('a', { class: 'resume-card', href: P.page(latestPage.id) },
      h('div', { class: 'resume-icon', style: coverStyle(latestCourse.color) }, latestCourse.icon),
      h('div', { class: 'resume-text' },
        h('div', { class: 'resume-kicker' }, 'Jump back in'),
        h('div', { class: 'resume-title' }, latestPage.title),
        h('div', { class: 'muted small' }, latestCourse.title)),
      h('span', { class: 'btn' }, 'Continue →')) : null,
    levels.length > 1 ? chips : null,
    list.length
      ? h('div', { class: 'course-grid' }, list.map((c) => {
        const cp = visiblePages.filter((p) => p.course_id === c.id);
        const s = stats(cp, progress);
        return h('a', { class: 'course-card', href: P.course(c.id), 'data-levels': (c.levels || []).join(' ') },
          h('div', { class: 'course-cover', style: coverStyle(c.color) },
            h('span', { class: 'course-icon' }, c.icon),
            h('div', { class: 'course-levels' }, (c.levels || []).map((l) => h('span', levelLabel(l).replace(/ \(.*\)/, ''))))),
          h('div', { class: 'course-body' },
            h('h3', c.title),
            c.subtitle ? h('p', { class: 'muted small' }, c.subtitle) : null,
            progressBar(s.pct),
            h('div', { class: 'course-meta' },
              h('span', { class: 'muted small' }, `${s.done} of ${s.total} pages done`),
              h('span', { class: 'course-go' }, s.done ? (s.pct === 100 ? 'Review' : 'Continue →') : 'Start →'))));
      }))
      : h('div', { class: 'card empty-state' },
        h('div', { class: 'empty-emoji' }, '🛰️'),
        h('h2', 'No courses yet'),
        h('p', { class: 'muted' }, P.preview
          ? 'Publish a course for a level to see it here.'
          : general ? 'New courses appear here as soon as they are published.' : 'Your teacher has not opened a course for your class yet. Check back soon!')));
  if (levels.length > 1) drawLevel();
}
