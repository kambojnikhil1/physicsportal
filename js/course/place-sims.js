// "Place simulators": find the best page in a course for each built-in simulator.
// planSims() is pure (no database) so it is easy to test; applyPlan() writes.
//
// For each sim (catalog `place: { chapters: ['1.2'], words: [...] }`):
//  1. Chapter: one whose number matches (e.g. "1.2 Motion"), else the one whose
//     title shares the most place words (earlier words count more).
//  2. Page in that chapter: a "Simulator" page whose title shares a place word
//     (e.g. "1.2.6 Simulator: Motion Graphs"). The sim goes at the top of it,
//     above what is already there.
//  3. No such page: a new "Simulator" page, just before the chapter's summary,
//     practice or quiz pages.
// Pages that already have the sim are left alone.
import { lab } from './blocks.js';

const num = (t) => (String(t || '').match(/^\s*(\d+(?:\.\d+)*)/) || [])[1] || '';
const norm = (t) => String(t || '').toLowerCase().replace(/[-–_:]/g, ' ').replace(/\s+/g, ' ');

function wordScore(title, words) {
  const t = norm(title);
  let s = 0;
  words.forEach((w, i) => { if (t.includes(norm(w))) s += words.length - i; });
  return s;
}

const TAIL = /summary|revision|concept check|exam.?style|mark scheme|marking scheme|quiz|practice/i;

export function planSims(sims, chapters, pages) {
  const plan = [];
  for (const sim of sims) {
    const place = sim.place || { chapters: [], words: [] };
    const words = place.words || [];
    if ((pages || []).some((p) => String(p.content || '').includes(`data-sim="${sim.id}"`))) {
      const p = pages.find((x) => String(x.content || '').includes(`data-sim="${sim.id}"`));
      plan.push({ sim, action: 'there', page: p, chapter: chapters.find((c) => c.id === p.chapter_id) });
      continue;
    }
    let best = null; let bestScore = 0;
    for (const ch of chapters) {
      const n = num(ch.title);
      const s = (n && (place.chapters || []).includes(n) ? 100 : 0) + wordScore(ch.title, words);
      if (s > bestScore) { best = ch; bestScore = s; }
    }
    if (!best) { plan.push({ sim, action: 'none' }); continue; }
    const inCh = pages.filter((p) => p.chapter_id === best.id).sort((a, b) => a.sort_order - b.sort_order);
    let page = null; let ps = 0;
    for (const p of inCh) {
      const isSim = /simulat/i.test(p.title) || p.kind === 'simulation';
      if (!isSim) continue;
      const s = wordScore(p.title, words);
      if (s > ps) { page = p; ps = s; }
    }
    if (page) { plan.push({ sim, action: 'add', page, chapter: best }); continue; }
    const tail = inCh.find((p) => TAIL.test(p.title) || p.kind === 'practice' || p.kind === 'quiz');
    plan.push({ sim, action: 'new', chapter: best, before: tail || null, sortOrder: tail ? tail.sort_order : (inCh.length ? inCh[inCh.length - 1].sort_order + 1 : 0) });
  }
  return plan;
}

export const newPageTitle = (sim, chapter) => `${num(chapter.title) ? `${num(chapter.title)} ` : ''}Simulator: ${sim.title}`;

export function blockHtml(sim) {
  return lab(sim).replace(/<p><br><\/p>$/, '');
}

// Write the chosen rows. sb + q come from supa.js (passed in to keep this file testable).
export async function applyPlan(rows, { sb, q, courseId, pages }) {
  let added = 0; let created = 0;
  for (const r of rows) {
    if (r.action === 'add') {
      const cur = pages.find((p) => p.id === r.page.id)?.content || '';
      // A full HTML document (code editor) gets the block just inside <body>.
      const body = cur.match(/<body[^>]*>/i);
      const content = body ? cur.replace(body[0], `${body[0]}\n${blockHtml(r.sim)}`) : `${blockHtml(r.sim)}\n${cur}`;
      await q(sb.from('course_pages').update({ content }).eq('id', r.page.id));
      added++;
    } else if (r.action === 'new') {
      // Make room: move this chapter's later pages down by one.
      const later = pages.filter((p) => p.chapter_id === r.chapter.id && p.sort_order >= r.sortOrder).sort((a, b) => b.sort_order - a.sort_order);
      for (const p of later) { p.sort_order += 1; await q(sb.from('course_pages').update({ sort_order: p.sort_order }).eq('id', p.id)); }
      const content = `<p>${r.sim.blurb}</p>${blockHtml(r.sim)}`;
      const row = await q(sb.from('course_pages').insert({
        course_id: courseId, chapter_id: r.chapter.id, title: newPageTitle(r.sim, r.chapter), kind: 'simulation',
        content, editor: 'composer', published: true, sort_order: r.sortOrder, minutes: 15,
      }).select('id, chapter_id, sort_order').single());
      pages.push({ ...row, content });
      created++;
    }
  }
  return { added, created };
}
