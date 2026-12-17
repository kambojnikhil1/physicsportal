// Staff: import a ready-made course pack (JSON) into the portal.
// Built-in packs live in content/packs/ in the site (made by tools/build-packs.mjs);
// any pack .json can also be uploaded. Runs as the signed-in teacher/admin.
//
// "Update" mode keeps student progress: chapters and pages are matched by
// title, their content is replaced, new ones are added, nothing is deleted.
import { sb, q } from '../../supa.js';
import { h, clear, card, pageHead, toast, errorToast, add, badge } from '../../ui.js';
import { LEVELS } from '../../config.js';
import { KINDS } from '../../course/data.js';

const norm = (s) => String(s || '').trim().toLowerCase();

function checkPack(p) {
  if (!p || p.format !== 'pp-course-pack' || !p.course || !Array.isArray(p.chapters)) throw new Error('This is not a course pack file.');
  return p;
}

export default async function packImport(root, { session }) {
  const log = h('div', { class: 'log' });
  const say = (msg, kind = '') => { log.append(h('div', { class: kind }, msg)); log.scrollTop = log.scrollHeight; };
  const optionsBox = h('div', { class: 'stack' });
  const base = new URL('content/packs/', location.href.split('#')[0]).href;
  let index = [];
  try { index = (await (await fetch(`${base}index.json`, { cache: 'no-cache' })).json()).packs || []; } catch { index = []; }
  const existing = await q(sb.from('courses').select('id, title'));

  async function choose(pack) {
    clear(optionsBox); clear(log);
    if (pack.patch) return choosePatch(pack);
    const c = pack.course;
    const dupe = existing.find((x) => norm(x.title) === norm(c.title));
    const opt = { title: c.title, levels: new Set(c.levels || []), publish: false, mode: dupe ? 'update' : 'new' };
    const pages = pack.chapters.reduce((n, ch) => n + ch.pages.length, 0);
    const kinds = {}; pack.chapters.forEach((ch) => ch.pages.forEach((pg) => { kinds[pg.kind || 'notes'] = (kinds[pg.kind || 'notes'] || 0) + 1; }));
    const runBtn = h('button', { class: 'btn', onclick: () => run(pack, opt, dupe, runBtn) }, 'Import into the portal');
    add(optionsBox, card(`${c.icon || '📘'} ${c.title}`,
      c.description ? h('p', { class: 'muted small' }, c.description) : null,
      h('p', { class: 'muted small' }, `${pack.chapters.length} chapters · ${pages} pages (${Object.entries(kinds).map(([k, n]) => `${KINDS[k]?.icon || ''} ${n} ${KINDS[k]?.label.toLowerCase() || k}`).join(', ')}) · pack version ${pack.version || 1}`),
      h('details', {}, h('summary', { class: 'small' }, 'Chapters and pages'),
        h('ol', { class: 'small' }, pack.chapters.map((ch) => h('li', ch.title, h('ul', ch.pages.map((pg) => h('li', pg.title))))))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Course title in the portal'), h('input', { value: opt.title, oninput: (e) => { opt.title = e.target.value; } })),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which classes see it'),
        h('div', { class: 'chips-select' }, LEVELS.map((l) => h('label', { class: 'check inline' },
          h('input', { type: 'checkbox', checked: opt.levels.has(l.value), onchange: (e) => { if (e.target.checked) opt.levels.add(l.value); else opt.levels.delete(l.value); } }), l.label)))),
      dupe ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, `"${dupe.title}" is already in the portal`),
        h('label', { class: 'check' }, h('input', { type: 'radio', name: 'pmode', checked: true, onchange: () => { opt.mode = 'update'; } }), 'Update it: replace matching pages, add new ones, keep student progress and your other pages'),
        h('label', { class: 'check' }, h('input', { type: 'radio', name: 'pmode', onchange: () => { opt.mode = 'new'; } }), 'Make a separate new copy')) : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { opt.publish = e.target.checked; } }), dupe ? 'Publish the course now (unticked: it keeps its current state)' : 'Publish the course now (otherwise it stays a draft for you to check)'),
      h('div', { class: 'actions' }, runBtn)));
    optionsBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function run(pack, opt, dupe, btn) {
    btn.disabled = true; clear(log);
    try {
      const c = pack.course; const name = opt.title.trim() || c.title;
      let course; let oldChapters = []; let oldPages = [];
      if (dupe && opt.mode === 'update') {
        const patch = { levels: [...opt.levels], subtitle: c.subtitle || null, description: c.description || null };
        if (opt.publish) patch.published = true;
        course = await q(sb.from('courses').update(patch).eq('id', dupe.id).select().single());
        [oldChapters, oldPages] = await Promise.all([
          q(sb.from('course_chapters').select('*').eq('course_id', course.id)),
          q(sb.from('course_pages').select('id, chapter_id, title').eq('course_id', course.id)),
        ]);
        say(`✓ updating ${course.title}`);
      } else {
        course = await q(sb.from('courses').insert({
          title: name, subtitle: c.subtitle || null, description: c.description || null, levels: [...opt.levels],
          icon: c.icon || '⚛', color: c.color || 'cyan', published: opt.publish, created_by: session.user.id,
        }).select().single());
        say(`✓ course created: ${name}`);
      }
      let added = 0; let updated = 0;
      for (const [ci, ch] of pack.chapters.entries()) {
        let row = oldChapters.find((x) => norm(x.title) === norm(ch.title));
        if (!row) {
          const ins = { course_id: course.id, title: ch.title, published: ch.published !== false, sort_order: ci };
          try { row = await q(sb.from('course_chapters').insert({ ...ins, syllabus_codes: ch.syllabus_codes || [] }).select().single()); } catch (err) {
            if (!/syllabus_codes/.test(err.message)) throw err;
            row = await q(sb.from('course_chapters').insert(ins).select().single());
          }
        } else {
          await q(sb.from('course_chapters').update({ sort_order: ci }).eq('id', row.id));
          if (ch.syllabus_codes?.length && !(row.syllabus_codes || []).length) {
            try { await q(sb.from('course_chapters').update({ syllabus_codes: ch.syllabus_codes }).eq('id', row.id)); } catch { /* 0007 not run yet */ }
          }
        }
        const inserts = [];
        for (const [pi, pg] of ch.pages.entries()) {
          const old = oldPages.find((x) => x.chapter_id === row.id && norm(x.title) === norm(pg.title));
          const fields = { title: pg.title, kind: pg.kind || 'notes', minutes: pg.minutes || null, content: pg.html, sort_order: pi, editor: 'composer' };
          if (old) { await q(sb.from('course_pages').update(fields).eq('id', old.id)); updated++; } else inserts.push({ ...fields, course_id: course.id, chapter_id: row.id, published: pg.published !== false });
        }
        if (inserts.length) { await q(sb.from('course_pages').insert(inserts)); added += inserts.length; }
        say(`✓ ${ch.title}: ${ch.pages.length} pages`);
      }
      say(`Done: ${added} pages added${updated ? `, ${updated} updated` : ''}.`, 'good');
      say(h('span', {}, '→ ', h('a', { href: `#/staff/courses/${course.id}` }, `Open ${course.title} in the course builder`)), 'good');
      toast('Import finished');
    } catch (err) { say(`✗ ${err.message}`, 'bad'); errorToast(err); } finally { btn.disabled = false; }
  }

  // ---------- Patch packs: add or replace a few pages inside an existing course ----------
  // Pack: { patch: true, course: { title, match: [course titles] }, chapters: [{ title, match: '1.1',
  //   pages: [{ title, kind, minutes, html, replaces: 'regex', before: 'regex' }] }] }
  // Chapters are found by title or by their number prefix (e.g. "1.1 …"). A page replaces the
  // existing page whose title matches `replaces` (keeping its place, visibility and student
  // progress); otherwise it is added just before the first page matching `before`, or at the end.
  async function choosePatch(pack) {
    const c = pack.course;
    const names = [c.title, ...(c.match || [])].map(norm);
    const guess = existing.find((x) => names.includes(norm(x.title))) || existing.find((x) => names.some((n) => norm(x.title).includes(n)));
    const sel = h('select', {}, h('option', { value: '' }, '— choose a course —'), existing.map((x) => h('option', { value: x.id, selected: guess && guess.id === x.id }, x.title)));
    const planBox = h('div', { class: 'stack' });
    let plan = null;
    const runBtn = h('button', { class: 'btn', disabled: true, onclick: () => runPatch(plan, runBtn) }, 'Apply to this course');
    async function makePlan() {
      clear(planBox); runBtn.disabled = true; plan = null;
      if (!sel.value) return;
      const [chs, pgs] = await Promise.all([
        q(sb.from('course_chapters').select('id, title').eq('course_id', sel.value)),
        q(sb.from('course_pages').select('id, chapter_id, title, sort_order').eq('course_id', sel.value).order('sort_order')),
      ]);
      plan = { course: sel.value, steps: [] };
      for (const ch of pack.chapters) {
        const row = chs.find((x) => norm(x.title) === norm(ch.title)) || (ch.match && chs.find((x) => norm(x.title).startsWith(`${norm(ch.match)} `)));
        if (!row) { plan.steps.push({ skip: true, label: `${ch.title}: chapter not found in this course, skipped` }); continue; }
        const pages = pgs.filter((x) => x.chapter_id === row.id);
        for (const pg of ch.pages) {
          const rx = pg.replaces ? new RegExp(pg.replaces, 'i') : null;
          const old = pages.find((x) => norm(x.title) === norm(pg.title)) || (rx && pages.find((x) => rx.test(x.title)));
          plan.steps.push(old ? { pg, chapter: row, old, label: `${row.title}: replace “${old.title}”` }
            : { pg, chapter: row, pages, label: `${row.title}: add “${pg.title}”` });
        }
      }
      const n = plan.steps.filter((x) => !x.skip).length;
      add(planBox, h('p', { class: 'small' }, `${n} pages will be updated or added. Nothing is deleted.`),
        h('ul', { class: 'small' }, plan.steps.map((st) => h('li', { class: st.skip ? 'muted' : '' }, st.label))));
      runBtn.disabled = !n;
    }
    sel.onchange = makePlan;
    add(optionsBox, card(`${c.icon || '🃏'} ${c.title}`,
      c.description ? h('p', { class: 'muted small' }, c.description) : null,
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Add to which course'), sel),
      planBox, h('div', { class: 'actions' }, runBtn)));
    await makePlan();
    optionsBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function runPatch(plan, btn) {
    if (!plan) return;
    btn.disabled = true; clear(log);
    let added = 0; let updated = 0;
    try {
      for (const st of plan.steps) {
        if (st.skip) continue;
        const { pg } = st;
        const fields = { title: pg.title, kind: pg.kind || 'notes', minutes: pg.minutes || null, content: pg.html, editor: 'composer' };
        if (st.old) {
          await q(sb.from('course_pages').update(fields).eq('id', st.old.id)); updated++;
        } else {
          const fresh = await q(sb.from('course_pages').select('id, title, sort_order').eq('chapter_id', st.chapter.id).order('sort_order'));
          const brx = pg.before ? new RegExp(pg.before, 'i') : null;
          let at = brx ? fresh.findIndex((x) => brx.test(x.title)) : -1;
          if (at < 0) at = fresh.length;
          const later = fresh.slice(at);
          for (const [i, x] of later.entries()) await q(sb.from('course_pages').update({ sort_order: at + i + 1 }).eq('id', x.id));
          await q(sb.from('course_pages').insert({ ...fields, course_id: plan.course, chapter_id: st.chapter.id, sort_order: at, published: pg.published !== false }));
          added++;
        }
        say(`✓ ${st.label}`);
      }
      say(`Done: ${updated} pages updated, ${added} added. Reopen this page and it moves to “Already imported”.`, 'good');
      say(h('span', {}, '→ ', h('a', { href: `#/staff/courses/${plan.course}` }, 'Open the course in the course builder')), 'good');
      toast('Import finished');
    } catch (err) { say(`✗ ${err.message}`, 'bad'); errorToast(err); } finally { btn.disabled = false; }
  }

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await choose(checkPack(JSON.parse(await f.text()))); } catch (err) { errorToast(err); }
  } });

  // What is already in the portal? Pages carry data-pack="<id>@<version>" (added by build-packs).
  // Packs imported before that marker existed are recognised by their flashcard question cards.
  const count = async (build) => { const { count: n, error } = await build(sb.from('course_pages').select('id', { count: 'exact', head: true })); return error ? 0 : n || 0; };
  async function status(p) {
    const ver = p.version || 1;
    const current = await count((x) => x.like('content', `%data-pack=_${p.id}@${ver}_%`));
    if (current >= p.pages) return 'done';
    const any = current || await count((x) => x.like('content', `%data-pack=_${p.id}@%`));
    if (any) return 'update';
    if (p.patch) {
      const names = [p.title, ...(p.match || [])].map(norm);
      const target = existing.find((x) => names.some((n) => norm(x.title).includes(n)));
      if (target && await count((x) => x.eq('course_id', target.id).like('content', '%pp-qcard%')) >= p.pages) return 'done';
      return 'new';
    }
    const course = existing.find((x) => norm(x.title) === norm(p.title));
    if (!course) return 'new';
    return (await count((x) => x.eq('course_id', course.id).like('content', '%pp-qcard%'))) ? 'done' : 'update';
  }
  const states = await Promise.all(index.map((p) => status(p).catch(() => 'new')));
  const row = (p, st) => h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' } },
    h('div', {}, h('strong', `${p.icon || '📘'} ${p.title} `),
      st === 'update' ? badge('Update available', 'warn') : st === 'done' ? badge('Imported', 'good') : p.patch ? badge('Adds pages to an existing course') : null,
      h('div', { class: 'muted small' }, `${p.chapters} chapters · ${p.pages} pages · version ${p.version || 1} · ${p.updated || ''}`)),
    h('button', { class: st === 'done' ? 'btn ghost' : 'btn', onclick: async () => {
      try { await choose(checkPack(await (await fetch(`${base}${p.file}`, { cache: 'no-cache' })).json())); } catch (err) { errorToast(err); }
    } }, st === 'update' ? 'Update' : st === 'done' ? 'Import again' : 'Choose'));
  const fresh = index.filter((_, i) => states[i] === 'new');
  const updates = index.filter((_, i) => states[i] === 'update');
  const done = index.filter((_, i) => states[i] === 'done');

  add(root,
    pageHead('Import a course pack', 'Ready-made courses (chapters and pages with notes, interactive diagrams and quick checks). They arrive as drafts so you can check them first.',
      h('a', { class: 'btn ghost', href: '#/staff/courses' }, '← Courses')),
    updates.length ? card('Updates available', h('p', { class: 'muted small' }, 'A newer version of a pack you imported. Updating replaces those pages and keeps student progress and your own pages.'),
      h('div', { class: 'stack' }, updates.map((p) => row(p, 'update')))) : null,
    card('Ready-made courses',
      fresh.length ? h('div', { class: 'stack' }, fresh.map((p) => row(p, 'new')))
        : h('p', { class: 'muted' }, index.length ? '✓ Everything here is already in the portal. New packs and updates will appear here.' : 'No ready-made packs found.'),
      done.length ? h('details', { style: { marginTop: '1rem' } }, h('summary', { class: 'small muted' }, `Already imported (${done.length})`),
        h('div', { class: 'stack', style: { marginTop: '.6rem' } }, done.map((p) => row(p, 'done')))) : null),
    card('Or upload a pack file', h('div', { class: 'field' }, fileInput)),
    optionsBox, log);
}
