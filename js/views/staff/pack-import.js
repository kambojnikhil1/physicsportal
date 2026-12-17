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
          q(sb.from('course_chapters').select('id, title, sort_order').eq('course_id', course.id)),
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

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await choose(checkPack(JSON.parse(await f.text()))); } catch (err) { errorToast(err); }
  } });

  add(root,
    pageHead('Import a course pack', 'Ready-made courses (chapters and pages with notes, interactive diagrams and quick checks). They arrive as drafts so you can check them first.',
      h('a', { class: 'btn ghost', href: '#/staff/courses' }, '← Courses')),
    card('Ready-made courses',
      index.length ? h('div', { class: 'stack' }, index.map((p) => h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' } },
        h('div', {}, h('strong', `${p.icon || '📘'} ${p.title} `), existing.some((x) => norm(x.title) === norm(p.title)) ? badge('In the portal', 'good') : null,
          h('div', { class: 'muted small' }, `${p.chapters} chapters · ${p.pages} pages · updated ${p.updated || ''}`)),
        h('button', { class: 'btn ghost', onclick: async () => {
          try { await choose(checkPack(await (await fetch(`${base}${p.file}`, { cache: 'no-cache' })).json())); } catch (err) { errorToast(err); }
        } }, 'Choose')))) : h('p', { class: 'muted' }, 'No ready-made packs found.')),
    card('Or upload a pack file', h('div', { class: 'field' }, fileInput)),
    optionsBox, log);
}
