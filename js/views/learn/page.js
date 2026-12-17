// Student: read one course page, with the chapter outline, progress and next/previous.
import { sb, q } from '../../supa.js';
import { h, add, errorToast, toast } from '../../ui.js';
import { paths, loadCourseTree, progressBar, stats, statusIcon, setProgress, KINDS, coverStyle } from '../../course/data.js';
import { renderContent } from '../../course/content.js';
import { confetti } from '../../course/widgets.js';

export default async function page(root, { params, session }) {
  const P = paths(session);
  const pg = await q(sb.from('course_pages').select('*').eq('id', params.id).maybeSingle());
  if (!pg) throw new Error('Page not found, or it is not open to you yet.');
  const tree = await loadCourseTree(pg.course_id, P.preview ? null : session.user.id);
  const { course: c, chapters, pages, progress } = tree;
  const idx = pages.findIndex((p) => p.id === pg.id);
  const prev = pages[idx - 1]; const next = pages[idx + 1];
  const chapter = chapters.find((ch) => ch.id === pg.chapter_id);

  if (!P.preview && !progress.get(pg.id)) {
    setProgress(pg.id, 'started').then(() => progress.set(pg.id, { page_id: pg.id, status: 'started', updated_at: new Date().toISOString() })).catch(() => {});
  }

  // ----- Outline -----
  const outline = h('nav', { class: 'outline' },
    h('a', { class: 'outline-course', href: P.course(c.id) },
      h('span', { class: 'outline-icon', style: coverStyle(c.color) }, c.icon),
      h('span', c.title)),
    h('div', { class: 'outline-prog' }));
  const drawOutline = () => {
    const s = stats(pages, progress);
    outline.querySelector('.outline-prog').replaceChildren(progressBar(s.pct), h('div', { class: 'muted small' }, `${s.done} of ${s.total} pages done`));
    outline.querySelectorAll('.outline-chapter').forEach((x) => x.remove());
    add(outline, chapters.map((ch) => h('details', { class: 'outline-chapter', open: ch.id === pg.chapter_id },
      h('summary', ch.title, h('span', { class: 'muted small' }, ` ${stats(ch.pages, progress).done}/${ch.pages.length}`)),
      h('ol', ch.pages.map((p) => h('li', h('a', { href: P.page(p.id), class: p.id === pg.id ? 'current' : '' },
        statusIcon(progress.get(p.id)?.status), h('span', p.title))))))));
  };
  drawOutline();

  // ----- Content -----
  const content = renderContent(pg.content, { pageId: pg.id, preview: P.preview });
  const doneBtn = h('button', { class: 'btn done-btn' });
  const drawDone = () => {
    const done = progress.get(pg.id)?.status === 'done';
    doneBtn.className = `btn done-btn ${done ? 'is-done' : ''}`;
    doneBtn.textContent = done ? '✓ Completed' : 'Mark as complete';
    doneBtn.title = done ? 'Click to mark as not done' : '';
  };
  drawDone();
  doneBtn.onclick = async (e) => {
    if (P.preview) { confetti(e.clientX, e.clientY); toast('Preview: progress is not saved.'); return; }
    const wasDone = progress.get(pg.id)?.status === 'done';
    doneBtn.disabled = true;
    try {
      const st = await setProgress(pg.id, wasDone ? 'undone' : 'done');
      progress.set(pg.id, { page_id: pg.id, status: st, updated_at: new Date().toISOString() });
      if (!wasDone) {
        confetti(e.clientX, e.clientY);
        const cs = stats(chapter.pages, progress);
        if (cs.done === cs.total) toast(`🏅 Chapter complete: ${chapter.title}!`);
        else if (next) toast('Nice! On to the next page.');
      }
      drawDone(); drawOutline();
    } catch (err) { errorToast(err); } finally { doneBtn.disabled = false; }
  };

  const navCard = (p, dir) => (p ? h('a', { class: `pnav ${dir}`, href: P.page(p.id) },
    h('span', { class: 'muted small' }, dir === 'prev' ? '← Previous' : 'Next →'),
    h('strong', `${KINDS[p.kind]?.icon || ''} ${p.title}`)) : h('span'));

  const reading = h('div', { class: 'reading-bar' });
  const onScroll = () => {
    if (!reading.isConnected) { window.removeEventListener('scroll', onScroll); content.destroy(); return; }
    const max = document.documentElement.scrollHeight - innerHeight;
    reading.style.width = `${max > 0 ? Math.min(100, (scrollY / max) * 100) : 100}%`;
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  add(root,
    reading,
    P.preview ? h('div', { class: 'preview-banner' }, '👀 Student preview. ',
      h('a', { href: `#/staff/pages/${pg.id}/edit` }, 'Edit this page'), ' · ',
      h('a', { href: `#/staff/courses/${c.id}` }, 'Course builder')) : null,
    h('div', { class: 'learn' },
      h('aside', { class: 'learn-side' },
        h('details', { class: 'outline-toggle', open: innerWidth > 900 }, h('summary', '☰ Course outline'), outline)),
      h('article', { class: 'learn-main' },
        h('div', { class: 'crumbs' }, h('a', { href: P.course(c.id) }, c.title), ' › ', chapter?.title || ''),
        h('header', { class: 'page-title' },
          h('span', { class: `kind-chip ${pg.kind}` }, `${KINDS[pg.kind]?.icon || ''} ${KINDS[pg.kind]?.label || ''}`),
          pg.minutes ? h('span', { class: 'muted small' }, `⏱ ${pg.minutes} min`) : null,
          h('h1', pg.title)),
        h('div', { class: 'page-body' }, content.el),
        h('div', { class: 'page-done' }, doneBtn),
        h('div', { class: 'pnav-row' }, navCard(prev, 'prev'), navCard(next, 'next')))));
}
