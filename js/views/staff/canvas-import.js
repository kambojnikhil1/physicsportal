// Staff: import courses exported from Canvas (tools/canvas-export.js → .zip).
// Runs in the browser as the signed-in teacher/admin, so no secret keys are needed:
//  1. images are optimised (WebP, max 1800 px, GIF/SVG kept) and uploaded to course-media
//  2. Canvas HTML is cleaned so the universal course style applies
//  3. course → chapters (Canvas modules) → pages (pages, discussions, assignments, files)
import { sb, q } from '../../supa.js';
import { h, clear, card, pageHead, toast, errorToast, add } from '../../ui.js';
import { LEVELS } from '../../config.js';
import { planCourse, cleanCanvasHtml, fileKey } from '../../course/canvas.js';
import { optimizeImage } from '../../course/images.js';
import { KINDS } from '../../course/data.js';
import { writtenTask } from '../../course/blocks.js';

const FFLATE = new URL('../../../vendor/fflate-0.8.2.js', import.meta.url).href;
const MB = (n) => `${(n / 1048576).toFixed(1)} MB`;
const slug = (s) => String(s || 'file').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file';

async function readZip(file) {
  const { unzip } = await import(FFLATE);
  const buf = new Uint8Array(await file.arrayBuffer());
  return new Promise((res, rej) => unzip(buf, (err, out) => (err ? rej(err) : res(out))));
}

// Every Canvas file a course's pages need.
function neededFiles(plan) {
  const keys = new Set();
  for (const ch of plan.chapters) for (const p of ch.pages) {
    for (const m of p.html.matchAll(/\/courses\/(\d+)\/files\/(\d+)/g)) keys.add(fileKey(m[1], m[2]));
    for (const m of p.html.matchAll(/media_attachments_iframe\/(\d+)/g)) keys.add(fileKey(plan.courseId, m[1]));
    for (const m of p.html.matchAll(/data-canvas-file="([^"]+)"/g)) keys.add(m[1]);
  }
  return [...keys];
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

export default async function canvasImport(root, { session }) {
  let data = null; let zipFiles = null; let plans = [];
  const log = h('div', { class: 'log' });
  const say = (msg, kind = '') => { log.append(h('div', { class: kind }, msg)); log.scrollTop = log.scrollHeight; };
  const bar = h('div', { class: 'pbar big' }, h('div', { class: 'pbar-track' }, h('div', { class: 'pbar-fill', style: { width: '0%' } })), h('span', { class: 'pbar-label' }, ''));
  bar.style.display = 'none';
  const setBar = (pct, label) => { bar.style.display = ''; bar.querySelector('.pbar-fill').style.width = `${pct}%`; bar.querySelector('.pbar-label').textContent = label; };
  const optionsBox = h('div', { class: 'stack' });
  const status = h('div', { class: 'muted' }, 'Choose the export .zip.');

  const existing = await q(sb.from('courses').select('id, title'));

  // One or more zips (an extra zip can carry files that failed to download the first time).
  const zipInput = h('input', { type: 'file', multiple: true, accept: '.zip,application/zip', onchange: async (e) => {
    const chosen = [...e.target.files];
    if (!chosen.length) return;
    clear(optionsBox); status.textContent = `Reading ${chosen.map((f) => `${f.name} (${MB(f.size)})`).join(', ')}…`;
    try {
      zipFiles = {};
      for (const f of chosen) Object.assign(zipFiles, await readZip(f));
      if (!zipFiles['canvas.json']) throw new Error('No canvas.json found. Choose the zip made by the Canvas export script (and any extra zip with it).');
      data = JSON.parse(new TextDecoder().decode(zipFiles['canvas.json']));
      plans = Object.entries(data.courses).map(([cid, c]) => planCourse(cid, c, data));
      const nFiles = Object.keys(zipFiles).filter((k) => k.startsWith('files/')).length;
      status.textContent = `${plans.length} course(s) · ${nFiles} files · exported ${new Date(data.exported_at).toLocaleString()}`;
      drawOptions();
    } catch (err) { data = null; status.textContent = ''; errorToast(err); }
  } });

  function drawOptions() {
    clear(optionsBox);
    for (const p of plans) {
      const pages = p.chapters.reduce((n, c) => n + c.pages.length, 0);
      const files = neededFiles(p);
      const have = files.filter((k) => zipFiles[`files/${k.replace('/', '-')}`]).length;
      const dupe = existing.find((c) => c.title.trim().toLowerCase() === p.meta.title.trim().toLowerCase());
      p.opt = { on: true, title: p.meta.title, levels: new Set(p.meta.levels), legacy: true, publish: false, replace: false };
      const title = h('input', { value: p.meta.title, oninput: (e) => { p.opt.title = e.target.value; } });
      const kinds = {}; p.chapters.forEach((c) => c.pages.forEach((pg) => { kinds[pg.kind] = (kinds[pg.kind] || 0) + 1; }));
      const legacy = p.chapters.filter((c) => c.legacy);
      add(optionsBox, card(`${data.courses[p.courseId].course?.name || p.courseId}`,
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { p.opt.on = e.target.checked; } }), 'Import this course'),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Course title in the portal'), title),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which classes see it'),
          h('div', { class: 'chips-select' }, LEVELS.map((l) => h('label', { class: 'check inline' },
            h('input', { type: 'checkbox', checked: p.opt.levels.has(l.value), onchange: (e) => { if (e.target.checked) p.opt.levels.add(l.value); else p.opt.levels.delete(l.value); } }), l.label)))),
        h('p', { class: 'muted small' }, `${p.chapters.length} chapters · ${pages} pages (${Object.entries(kinds).map(([k, n]) => `${KINDS[k]?.icon || ''} ${n} ${KINDS[k]?.label.toLowerCase() || k}`).join(', ')}) · ${have} of ${files.length} images/files in the zip`),
        h('details', {}, h('summary', { class: 'small' }, 'Chapters and past-paper topics'),
          h('ul', { class: 'small' }, p.chapters.map((c) => h('li', `${c.title} — ${c.pages.length} pages${c.syllabus_codes.length ? ` · PYQ ${c.syllabus_codes.join(', ')}` : ''}${c.published ? '' : ' · hidden'}`)))),
        p.skipped.length ? h('details', {}, h('summary', { class: 'small' }, `${p.skipped.length} Canvas items not imported`),
          h('ul', { class: 'small' }, p.skipped.map((s) => h('li', `${s.title} (${s.why})`)))) : null,
        legacy.length ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { p.opt.legacy = e.target.checked; } }),
          `Also import "${legacy.map((c) => c.title).join('", "')}" (older notes, ${legacy.reduce((n, c) => n + c.pages.length, 0)} pages) as a hidden chapter`) : null,
        h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { p.opt.publish = e.target.checked; } }), 'Publish the course now (otherwise it stays a draft for you to check)'),
        dupe ? h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { p.opt.replace = e.target.checked; p.opt.replaceId = dupe.id; } }),
          `A course called "${dupe.title}" already exists. Replace it (its pages and student progress are deleted). Unticked: a new copy is made.`) : null));
    }
    add(optionsBox, h('div', { class: 'actions' }, runBtn));
  }

  const runBtn = h('button', { class: 'btn', onclick: run }, 'Import into the portal');

  async function run() {
    const todo = plans.filter((p) => p.opt?.on);
    if (!todo.length) return toast('Nothing selected', 'err');
    runBtn.disabled = true; clear(log);
    try {
      for (const p of todo) await importOne(p);
      say('Done. Open the course from Courses to check it, then publish it.', 'good');
      toast('Import finished');
    } catch (err) { say(`✗ ${err.message}`, 'bad'); errorToast(err); } finally { runBtn.disabled = false; }
  }

  async function importOne(p) {
    const name = p.opt.title.trim() || p.meta.title;
    say(`— ${name}`);
    const chapters = p.chapters.filter((c) => !c.legacy || p.opt.legacy);
    // 1. Files: optimise + upload.
    const keys = neededFiles({ ...p, chapters });
    const urls = new Map(); const info = new Map();
    let before = 0; let after = 0; let done = 0; let missing = 0;
    await pool(keys, 4, async (key) => {
      const bytes = zipFiles[`files/${key.replace('/', '-')}`];
      const meta = data.files?.[key] || {};
      if (!bytes) { missing++; return; }
      const type = meta['content-type'] || 'application/octet-stream';
      let blob = new Blob([bytes], { type }); let ext = (meta.display_name || '').split('.').pop().toLowerCase();
      if (!/^[a-z0-9]{2,5}$/.test(ext)) ext = (type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/\+.*/, '');
      if (type.startsWith('image/')) {
        const r = await optimizeImage(blob, type);
        blob = r.blob; if (r.ext !== 'bin') ext = r.ext;
        info.set(key, { width: r.width, height: r.height });
      }
      before += bytes.length; after += blob.size;
      if (blob.size > 50 * 1048576) { say(`  skipped ${meta.display_name}: larger than 50 MB`, 'bad'); return; }
      const path = `canvas/${key.replace('/', '-')}-${slug(meta.display_name)}.${ext}`;
      const { error } = await sb.storage.from('course-media').upload(path, blob, { upsert: true, contentType: blob.type || type, cacheControl: '31536000' });
      if (error) throw new Error(`Upload ${meta.display_name}: ${error.message}`);
      urls.set(key, sb.storage.from('course-media').getPublicUrl(path).data.publicUrl);
      done++;
      setBar(Math.round((done / keys.length) * 80), `${done}/${keys.length} files`);
    });
    say(`✓ ${done} images/files uploaded (${MB(before)} → ${MB(after)} after optimising)${missing ? ` · ${missing} missing from the zip` : ''}`);

    // 2. Course, with ids made here so pages can link to each other.
    if (p.opt.replace && p.opt.replaceId) {
      await q(sb.from('courses').delete().eq('id', p.opt.replaceId));
      say('✓ old copy removed');
    }
    const meta = p.meta;
    const course = await q(sb.from('courses').insert({
      title: name, subtitle: meta.subtitle || null, description: 'Imported from Canvas.', levels: [...p.opt.levels],
      icon: meta.icon, color: meta.color, published: p.opt.publish, created_by: session.user.id,
    }).select().single());

    const chRows = chapters.map((c, i) => ({ id: crypto.randomUUID(), course_id: course.id, title: c.title, published: c.published, sort_order: i, _codes: c.syllabus_codes }));
    const pageId = new Map(); const itemId = new Map();
    const pgRows = [];
    chapters.forEach((c, ci) => c.pages.forEach((pg, pi) => {
      const id = crypto.randomUUID();
      if (pg.canvas.type === 'Page' && pg.canvas.url) pageId.set(`${p.courseId}/${pg.canvas.url}`, id);
      itemId.set(`${pg.canvas.type}/${pg.canvas.id}`, id);
      pgRows.push({ id, course_id: course.id, chapter_id: chRows[ci].id, title: pg.title, kind: pg.kind, minutes: pg.minutes, published: pg.published, sort_order: pi, editor: 'composer', _pg: pg });
    }));
    const ctx = {
      courseId: p.courseId, origin: data.origin,
      fileUrl: (k) => urls.get(k) || null,
      fileInfo: (k) => info.get(k) || null,
      pageLink: (cid, s) => (pageId.has(`${cid}/${s}`) ? `#/me/pages/${pageId.get(`${cid}/${s}`)}` : null),
      itemLink: (cid, kind, id) => {
        const t = kind === 'assignments' ? 'Assignment' : kind === 'discussion_topics' ? 'Discussion' : 'Quiz';
        return itemId.has(`${t}/${id}`) ? `#/me/pages/${itemId.get(`${t}/${id}`)}` : null;
      },
    };
    for (const r of pgRows) {
      r.content = cleanCanvasHtml(r._pg.html, ctx);
      // Canvas written assignments (exam-style questions) get an answer box students submit in.
      if (r._pg.task) r.content += writtenTask({ title: 'Your answers', marks: r._pg.task.marks, key: 'main' }).replace(/<p><br><\/p>$/, '');
      delete r._pg;
    }

    // 3. Chapters (with past-paper topics when migration 0007 is in), then pages.
    try {
      await q(sb.from('course_chapters').insert(chRows.map(({ _codes, ...r }) => ({ ...r, syllabus_codes: _codes }))));
    } catch (err) {
      if (!/syllabus_codes/.test(err.message)) throw err;
      await q(sb.from('course_chapters').insert(chRows.map(({ _codes, ...r }) => ({ ...r, syllabus_code: _codes[0] || null }))));
      say('  (past-paper topics: only the first code per chapter, run 0007_pyq.sql for all)');
    }
    say(`✓ ${chRows.length} chapters`);
    for (let i = 0; i < pgRows.length; i += 40) {
      await q(sb.from('course_pages').insert(pgRows.slice(i, i + 40)));
      setBar(80 + Math.round(((i + 40) / pgRows.length) * 20), `${Math.min(i + 40, pgRows.length)}/${pgRows.length} pages`);
    }
    say(`✓ ${pgRows.length} pages`);
    say(h('span', {}, '→ ', h('a', { href: `#/staff/courses/${course.id}` }, `Open ${name} in the course builder`)), 'good');
  }

  const scriptUrl = new URL('tools/canvas-export.js', location.href.split('#')[0]).href;
  add(root,
    pageHead('Import from Canvas', 'Bring Canvas courses into the portal: modules become chapters; pages, discussions and assignments become pages. Images are optimised and copied here.',
      h('a', { class: 'btn ghost', href: '#/staff/courses' }, '← Courses')),
    card('1. Export from Canvas',
      h('p', {}, 'Sign in to Canvas, open any page of your Canvas site, press F12 → Console, paste the export script, then run ', h('code', 'await canvasExport([523, 574])'), ' with your course numbers (from the course address). It only reads Canvas and saves a .zip.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: async () => {
          try { await navigator.clipboard.writeText(await (await fetch(scriptUrl)).text()); toast('Export script copied'); } catch (err) { errorToast(err); }
        } }, '📋 Copy export script'),
        h('a', { class: 'btn ghost', href: scriptUrl, target: '_blank', rel: 'noopener' }, 'View script'))),
    card('2. Upload the export', h('p', { class: 'muted small' }, 'Choose the .zip (you can pick an extra zip at the same time).'), h('div', { class: 'field' }, zipInput), status, optionsBox, bar, log));
}
