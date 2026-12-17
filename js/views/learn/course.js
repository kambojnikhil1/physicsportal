// Student: one course, Canvas "modules" style: chapters with their pages.
import { h, add, levelLabel } from '../../ui.js';
import { paths, loadCourseTree, coverStyle, progressBar, progressRing, stats, nextPage, statusIcon, KINDS } from '../../course/data.js';

export default async function course(root, { params, session }) {
  const P = paths(session);
  const tree = await loadCourseTree(params.id, P.preview ? null : session.user.id);
  const { course: c, chapters, pages, progress } = tree;
  const s = stats(pages, progress);
  const next = nextPage(pages, progress);

  add(root,
    P.preview ? h('div', { class: 'preview-banner' }, '👀 Student preview. Progress is not saved. ',
      h('a', { href: `#/staff/courses/${c.id}` }, 'Back to the course builder')) : null,
    h('a', { href: P.courses, class: 'back-link' }, '← All courses'),
    h('section', { class: 'course-hero', style: coverStyle(c.color) },
      h('div', { class: 'course-hero-main' },
        h('div', { class: 'course-hero-icon' }, c.icon),
        h('div',
          h('div', { class: 'course-levels light' }, (c.levels || []).map((l) => h('span', levelLabel(l)))),
          h('h1', { class: 'course-hero-title' }, c.title),
          c.subtitle ? h('p', { class: 'course-hero-sub' }, c.subtitle) : null,
          next ? h('a', { class: 'btn hero-btn', href: P.page(next.id) }, s.done ? `Continue: ${next.title} →` : 'Start the course →')
            : pages.length ? h('span', { class: 'hero-done' }, '🏆 Course complete!') : null)),
      h('div', { class: 'course-hero-ring' }, progressRing(s.pct, 110), h('div', { class: 'small' }, `${s.done}/${s.total} pages`))),
    c.description ? h('section', { class: 'card' }, h('p', { class: 'pre', style: { margin: 0 } }, c.description)) : null,
    chapters.length ? h('div', { class: 'modules' }, chapters.map((ch, i) => {
      const cs = stats(ch.pages, progress);
      const complete = cs.total && cs.done === cs.total;
      const box = h('details', { class: `module ${complete ? 'complete' : ''}`, open: !complete || chapters.length < 4 },
        h('summary', { class: 'module-head' },
          h('span', { class: 'module-num' }, complete ? '🏅' : String(i + 1)),
          h('div', { class: 'module-title' },
            h('strong', ch.title, P.preview && !ch.published ? h('span', { class: 'badge warn' }, 'Hidden') : null),
            ch.summary ? h('div', { class: 'muted small' }, ch.summary) : null),
          h('div', { class: 'module-prog' }, h('span', { class: 'small muted' }, `${cs.done}/${cs.total}`), progressBar(cs.pct, { label: false }))),
        ch.pages.length ? h('ol', { class: 'module-pages' }, ch.pages.map((p) => h('li',
          h('a', { href: P.page(p.id), class: `module-page ${progress.get(p.id)?.status || ''}` },
            statusIcon(progress.get(p.id)?.status),
            h('span', { class: 'kind-icon', title: KINDS[p.kind]?.label }, KINDS[p.kind]?.icon || '📄'),
            h('span', { class: 'module-page-title' }, p.title, P.preview && !p.published ? h('span', { class: 'badge warn' }, 'Draft') : null),
            p.minutes ? h('span', { class: 'muted small' }, `${p.minutes} min`) : null))))
          : h('p', { class: 'muted small', style: { padding: '0 1rem 1rem' } }, P.preview ? 'No pages yet.' : 'Coming soon 🚀'));
      return box;
    })) : h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '📭'), h('p', { class: 'muted' }, 'This course has no chapters yet.')));
}
