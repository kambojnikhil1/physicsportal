// Student: read one course page, with the chapter outline, progress and next/previous.
import { sb, q } from '../../supa.js';
import { h, add, errorToast, toast } from '../../ui.js';
import { paths, loadCourseTree, progressBar, stats, statusIcon, setProgress, KINDS, coverStyle } from '../../course/data.js';
import { renderContent } from '../../course/content.js';
import { confetti } from '../../course/widgets.js';
import { exportMenu } from '../../course/export.js';
import { present, toSlides } from '../../present.js';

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
  const content = renderContent(pg.content, { pageId: pg.id, preview: P.preview, title: pg.title });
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

  // ----- Layout: hide menu / outline, full screen (remembered on this device) -----
  const LKEY = 'pp-learn-layout';
  let layout = { menu: true, outline: true };
  try { layout = { ...layout, ...JSON.parse(localStorage.getItem(LKEY) || '{}') }; } catch { /* ignore */ }
  let focus = sessionStorage.getItem('pp-learn-focus') === '1';
  const body = document.body;
  const tool = (icon, label, title, fn) => h('button', { type: 'button', class: 'ltool', title, onclick: fn }, h('span', { class: 'ltool-icon' }, icon), h('span', { class: 'ltool-text' }, label));
  const menuBtn = tool('', '', '', () => { layout.menu = !layout.menu; saveLayout(); });
  const outBtn = tool('', '', '', () => { layout.outline = !layout.outline; saveLayout(); });
  const fsBtn = tool('⛶', 'Full screen', 'Full screen reading (Esc to exit)', () => setFocus(!focus));
  // Slides: the page itself is cut at its headings and moved into a full-screen
  // show; closing it draws the page again (same place, votes and progress kept).
  const slideBtn = tool('🖥', 'Present', 'Show this page as slides, full screen', () => {
    const slides = content.mode === 'standard' ? toSlides(content.el, pg.title) : [content.el];
    slides.unshift(h('div', { class: 'ps-title', 'data-name': pg.title }, h('h1', `${KINDS[pg.kind]?.icon || ''} ${pg.title}`), h('p', { class: 'muted' }, [c.title, chapter?.title].filter(Boolean).join(' › '))));
    present({ title: pg.title, slides, onClose: () => window.dispatchEvent(new HashChangeEvent('hashchange')) });
  });
  const exitBtn = h('button', { type: 'button', class: 'focus-exit', title: 'Exit full screen (Esc)', onclick: () => setFocus(false) }, '✕ Exit full screen');
  function applyLayout() {
    body.classList.toggle('learn-hide-nav', !layout.menu);
    body.classList.toggle('learn-hide-outline', !layout.outline);
    body.classList.toggle('learn-focus', focus);
    menuBtn.replaceChildren(h('span', { class: 'ltool-icon' }, '☰'), h('span', { class: 'ltool-text' }, layout.menu ? 'Hide menu' : 'Show menu'));
    menuBtn.title = layout.menu ? 'Hide the portal menu on the left' : 'Show the portal menu';
    outBtn.replaceChildren(h('span', { class: 'ltool-icon' }, layout.outline ? '⇤' : '⇥'), h('span', { class: 'ltool-text' }, layout.outline ? 'Hide outline' : 'Show outline'));
    outBtn.title = layout.outline ? 'Hide the course outline' : 'Show the course outline';
    fsBtn.querySelector('.ltool-text').textContent = focus ? 'Exit full screen' : 'Full screen';
    document.dispatchEvent(new Event('pp-layoutchange'));
  }
  function saveLayout() { try { localStorage.setItem(LKEY, JSON.stringify(layout)); } catch { /* ignore */ } applyLayout(); }
  async function setFocus(on) {
    focus = on;
    sessionStorage.setItem('pp-learn-focus', on ? '1' : '0');
    applyLayout();
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      if (!on && document.fullscreenElement) await document.exitFullscreen();
    } catch { /* browser said no: the focus layout still applies */ }
  }
  const onFs = () => { if (!document.fullscreenElement && focus && fsWasOn) setFocus(false); fsWasOn = !!document.fullscreenElement; };
  let fsWasOn = !!document.fullscreenElement;
  const onKey = (e) => { if (e.key === 'Escape' && focus && !document.fullscreenElement) setFocus(false); };
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('keydown', onKey);
  const cleanup = () => {
    body.classList.remove('learn-hide-nav', 'learn-hide-outline', 'learn-focus');
    document.removeEventListener('fullscreenchange', onFs);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onHash);
  };
  // Leaving the page: keep full screen only if the next view is another course page.
  const onHash = () => setTimeout(() => {
    if (root.isConnected) return;
    cleanup();
    if (!/^#\/(me\/pages|staff\/learn\/page)\//.test(location.hash) && focus) {
      sessionStorage.setItem('pp-learn-focus', '0');
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }, 0);
  window.addEventListener('hashchange', onHash);
  applyLayout();

  const reading = h('div', { class: 'reading-bar' });
  const onScroll = () => {
    if (!reading.isConnected) { window.removeEventListener('scroll', onScroll); content.destroy(); return; }
    const max = document.documentElement.scrollHeight - innerHeight;
    reading.style.width = `${max > 0 ? Math.min(100, (scrollY / max) * 100) : 100}%`;
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  add(root,
    reading, exitBtn,
    P.preview ? h('div', { class: 'preview-banner' }, '👀 Student preview. ',
      h('a', { href: `#/staff/pages/${pg.id}/edit` }, 'Edit this page'), ' · ',
      h('a', { href: `#/staff/courses/${c.id}` }, 'Course builder')) : null,
    h('div', { class: 'learn' },
      h('aside', { class: 'learn-side' },
        h('details', { class: 'outline-toggle', open: innerWidth >= 1200 }, h('summary', '☰ Course outline'), outline)),
      h('article', { class: 'learn-main' },
        h('div', { class: 'learn-top' },
          h('div', { class: 'crumbs' }, h('a', { href: P.course(c.id) }, c.title), ' › ', chapter?.title || ''),
          h('div', { class: 'learn-tools' }, menuBtn, outBtn, fsBtn, slideBtn, exportMenu(() => ({
            title: pg.title, root: content.mode === 'standard' ? content.el : null,
            crumbs: [c.title, chapter?.title].filter(Boolean).join(' › '),
            subtitle: [KINDS[pg.kind] ? `${KINDS[pg.kind].icon} ${KINDS[pg.kind].label}` : '', pg.minutes ? `⏱ ${pg.minutes} min` : ''].filter(Boolean).join(' · '),
            pages: [{ title: pg.title, html: pg.content }],
          }), { cls: 'ltool' }))),
        h('header', { class: 'page-title' },
          h('span', { class: `kind-chip ${pg.kind}` }, `${KINDS[pg.kind]?.icon || ''} ${KINDS[pg.kind]?.label || ''}`),
          pg.minutes ? h('span', { class: 'muted small' }, `⏱ ${pg.minutes} min`) : null,
          h('h1', pg.title)),
        h('div', { class: 'page-body' }, content.el),
        h('div', { class: 'page-done' }, doneBtn),
        h('div', { class: 'pnav-row' }, navCard(prev, 'prev'), navCard(next, 'next')))));
}
