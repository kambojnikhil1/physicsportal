// Builds course packs (content/packs/*.json) from the page sources in content/src/.
//   node tools/build-packs.mjs
// Each pack folder has course.json (course details + chapter order) and one
// folder per chapter holding page .html files (sorted by name). A page starts
// with a JSON comment:  <!-- {"title": "1.1 Physical quantities", "minutes": 15} -->
// Import packs in the portal: Courses → Ready-made courses.
// A "patch" pack (course.json "patch": true) adds or replaces pages inside an
// existing course instead of making a new one: chapters carry "match" (number
// prefix such as "1.1") and pages may carry "replaces" / "before" regexes.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'content', 'src');
const out = join(root, 'content', 'packs');
const index = [];

for (const dir of readdirSync(src).sort()) {
  const metaPath = join(src, dir, 'course.json');
  if (!existsSync(metaPath)) continue;
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const chapters = [];
  for (const ch of meta.chapters) {
    const chDir = join(src, dir, ch.dir);
    const files = existsSync(chDir) ? readdirSync(chDir).filter((f) => f.endsWith('.html')).sort() : [];
    if (!files.length) continue; // chapter not written yet
    const pages = files.map((f) => {
      const raw = readFileSync(join(chDir, f), 'utf8');
      const m = raw.match(/^\s*<!--\s*(\{[\s\S]*?\})\s*-->/);
      if (!m) throw new Error(`${dir}/${ch.dir}/${f}: first line must be a <!-- {"title": …} --> comment`);
      const info = JSON.parse(m[1]);
      const html = raw.slice(m[0].length).replace(/>\s*\n\s*</g, '><').replace(/\n\s+/g, '\n').trim();
      if (/<script\b|<style\b|\son[a-z]+\s*=/i.test(html)) throw new Error(`${dir}/${ch.dir}/${f}: no scripts, <style> or on…= attributes (pages must stay "standard")`);
      // Mark each page with its pack and version, so the importer can tell what is already in the portal.
      const marked = html.replace(/^<([a-z][a-z0-9]*)/i, `<$1 data-pack="${meta.id}@${meta.version || 1}"`);
      const page = { title: info.title, kind: info.kind || 'notes', minutes: info.minutes || null, html: marked };
      if (info.replaces) page.replaces = info.replaces; // patch packs: regex for the page to replace
      if (info.before) page.before = info.before; // patch packs: insert before the first page matching this
      return page;
    });
    chapters.push({ title: ch.title, ...(ch.match ? { match: ch.match } : {}), syllabus_codes: ch.syllabus_codes || [], pages });
  }
  const pack = {
    format: 'pp-course-pack', version: meta.version || 1, id: meta.id, ...(meta.patch ? { patch: true } : {}),
    course: { title: meta.title, subtitle: meta.subtitle, description: meta.description, levels: meta.levels, icon: meta.icon, color: meta.color, ...(meta.match ? { match: meta.match } : {}) },
    chapters,
  };
  const pages = chapters.reduce((n, c) => n + c.pages.length, 0);
  if (!chapters.length) { console.log(`${meta.id}: nothing written yet, skipped`); continue; }
  writeFileSync(join(out, `${meta.id}.json`), JSON.stringify(pack));
  index.push({ id: meta.id, file: `${meta.id}.json`, version: meta.version || 1, title: meta.title, icon: meta.icon, ...(meta.patch ? { patch: true, match: meta.match || [] } : {}), chapters: chapters.length, pages, updated: new Date().toISOString().slice(0, 10) });
  console.log(`${meta.id}: ${chapters.length} chapters, ${pages} pages`);
}
writeFileSync(join(out, 'index.json'), JSON.stringify({ packs: index }, null, 2));
