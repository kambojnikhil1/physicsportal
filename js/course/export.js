// Export a course page, a whole chapter or a simulator as
//  * one self-contained HTML file: styles, pictures, maths, diagrams, quizzes,
//    flip cards and simulators are all inside it, so it opens offline
//    (only YouTube videos and other websites need the internet), or
//  * a PDF, through the browser's own "Save as PDF" print dialog.
//
// A page with its own code (see content.js needsSandbox) keeps running in a
// sandboxed frame inside the file, exactly as in the portal.
import { h, toast, errorToast } from '../ui.js';
import { getStyle, contentCss, themeVarsCss, fontsHref } from './style.js';
import { sanitize, needsSandbox, renderMath, youTubeId } from './content.js';
import { enhance } from './widgets.js';

const BASE = new URL('../../', import.meta.url);
const PORTAL = 'Physics Portal';

// ---------- Fetching the bits that go inside the file (cached) -------------
const cache = new Map();
function once(key, fn) {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}
const text = (path) => once(`t:${path}`, async () => {
  const r = await fetch(new URL(path, BASE));
  if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
  return r.text();
});
const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result);
  fr.onerror = () => reject(fr.error);
  fr.readAsDataURL(blob);
});
// A picture as a data: URL, or null if it cannot be fetched (it then stays a link).
const dataUrl = (url) => once(`d:${url}`, async () => {
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!r.ok) throw new Error(String(r.status));
  const b = await r.blob();
  if (b.size > 15e6) throw new Error('too big');
  return blobToDataUrl(b);
}).catch(() => null);

// KaTeX styles with its fonts inside.
const katexCss = () => once('katex-css', async () => {
  const css = await text('vendor/katex/katex.min.css');
  const files = [...new Set([...css.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)].map((m) => m[1]))];
  const urls = {};
  await Promise.all(files.map(async (f) => { urls[f] = await dataUrl(new URL(`vendor/katex/${f}`, BASE).href); }));
  // Keep only the woff2 source of each font (every current browser reads it).
  return css.replace(/src:url\((fonts\/[\w-]+\.woff2)\) format\("woff2"\)[^;}]*/g, (m, f) => (urls[f] ? `src:url(${urls[f]}) format("woff2")` : m));
});

// A built-in simulator with its kit inside.
const simHtml = (id) => once(`sim:${id}`, async () => {
  const [page, css, js] = await Promise.all([text(`sims/${id}.html`), text('sims/kit.css'), text('sims/kit.js')]);
  // 3D simulators also load three.js and kit3d.js: put those inside too.
  let out = page;
  for (const m of page.matchAll(/<script src="((?:\.\.\/vendor\/three-[\d.]+|kit3d)\.js)"><\/script>/g)) {
    const code = await text(m[1].startsWith('../') ? m[1].slice(3) : `sims/${m[1]}`);
    out = out.replace(m[0], () => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`);
  }
  return out
    .replace(/<link[^>]+href="kit\.css"[^>]*>/i, () => `<style>${css}</style>`)
    .replace(/<script src="kit\.js"><\/script>/i, () => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`);
});

// ---------- Helpers ----------------------------------------------------------
const escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// JSON that is safe inside <script>.
const jsonScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const hasMath = (s) => /\$[^$\n]+\$|\\\(|\\\[/.test(s);
export const fileName = (s) => String(s || 'export').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'export';
const portalLink = (hash) => `${location.origin}${location.pathname}${hash}`;

// Theme variables: the reader's own theme for HTML, light for paper.
function varsCss(light) {
  const d = document.documentElement;
  if (!light || d.dataset.theme === 'light') return `${themeVarsCss()} :root{--pp-zoom:1}`;
  const old = d.dataset.theme;
  d.dataset.theme = 'light';
  try { return `${themeVarsCss()} :root{--pp-zoom:1}`; } finally { if (old === undefined) delete d.dataset.theme; else d.dataset.theme = old; }
}

async function inlineImages(root) {
  const imgs = [...root.querySelectorAll('img[src]')];
  await Promise.all(imgs.map(async (img) => {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) return;
    let abs;
    try { abs = new URL(src, location.href).href; } catch { return; }
    if (!/^https?:/.test(abs)) return;
    img.removeAttribute('srcset'); img.removeAttribute('loading');
    const d = await dataUrl(abs);
    img.setAttribute('src', d || abs);
  }));
}

// YouTube needs a real website around it, so the file shows a picture that opens the video.
function videoPosters(root) {
  root.querySelectorAll('iframe[src]').forEach((f) => {
    const id = youTubeId(f.getAttribute('src'));
    if (!id) return;
    const a = (root.ownerDocument || root).createElement('a');
    a.className = 'xp-video';
    a.href = `https://www.youtube.com/watch?v=${id}`;
    a.target = '_blank'; a.rel = 'noopener';
    a.innerHTML = `<img alt="Video" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg"><span class="xp-play">▶</span><span class="xp-vnote">Watch on YouTube (needs internet)</span>`;
    const wrap = f.closest('.pp-embed') || f;
    wrap.replaceWith(a);
  });
}

// Links back to portal pages become full addresses.
function fixLinks(root) {
  root.querySelectorAll('a[href^="#/"]').forEach((a) => { a.href = portalLink(a.getAttribute('href').replace('#/staff/learn/page/', '#/me/pages/')); a.target = '_blank'; });
}

const simIds = (s) => [...new Set([...String(s).matchAll(/class="[^"]*\bpp-lab\b[^"]*"[^>]*data-sim="([a-z0-9-]+)"|data-sim="([a-z0-9-]+)"[^>]*class="[^"]*\bpp-lab\b/g)].map((m) => m[1] || m[2]))];

async function simsScript(html) {
  const ids = simIds(html);
  if (!ids.length) return '';
  const map = {};
  await Promise.all(ids.map(async (id) => { try { map[id] = await simHtml(id); } catch (e) { console.warn('Export sim', id, e); } }));
  return `<script>window.__ppSims=${jsonScript(map)};</script>`;
}

const diagramsScript = async (html) => (/\bpp-dia\b/.test(html)
  ? `<script type="module">${(await text('js/course/diagrams.js')).replace(/<\/script/gi, '<\\/script')}\nrenderDiagrams(document.body);</script>` : '');

// ---------- Runtimes that go inside the file ------------------------------
// Main document: sizes the frames of pages with their own code, runs the widgets.
function xpRuntime() {
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.xp === 'h') {
      document.querySelectorAll('iframe.xp-frame').forEach(function (f) { if (f.contentWindow === e.source) f.style.height = Math.min(d.h + 4, 60000) + 'px'; });
    }
  });
  enhance(document.body, null);
  document.querySelectorAll('.pp-poll-note').forEach(function (n) { n.textContent = 'Offline copy: votes are not saved.'; });
  document.querySelectorAll('.pp-content img').forEach(function (img) {
    if (img.closest('a,button,.pp-quiz,.pp-poll,.pp-flip')) return;
    img.style.cursor = 'zoom-in';
    img.addEventListener('click', function () {
      var box = document.createElement('div'); box.className = 'xp-zoom';
      var big = document.createElement('img'); big.src = img.currentSrc || img.src; box.appendChild(big);
      box.onclick = function () { box.remove(); };
      document.body.appendChild(box);
    });
  });
}
// Inside a sandboxed page frame: tell the main document how tall it is.
function frameRuntime() {
  function height() { if (parent !== window) parent.postMessage({ xp: 'h', h: Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)) }, '*'); }
  window.addEventListener('load', height);
  if (window.ResizeObserver) new ResizeObserver(height).observe(document.documentElement);
  setInterval(height, 1500);
  if (window.renderMathInElement) {
    try { renderMathInElement(document.body, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) { /* ignore */ }
  }
  enhance(document.body, null);
  document.querySelectorAll('.pp-poll-note').forEach(function (n) { n.textContent = 'Offline copy: votes are not saved.'; });
  height();
}
// Print mode: open the print dialog once everything has loaded.
function printRuntime() {
  var go = function () {
    var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    ready.then(function () {
      setTimeout(function () {
        window.addEventListener('afterprint', function () { if (parent !== window) parent.postMessage({ xp: 'printed' }, '*'); });
        window.print();
      }, 1200);
    });
  };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
}

// ---------- Styles of the file itself --------------------------------------
const XP_CSS = `
html{font-size:var(--fs,15px);background:var(--bg);color:var(--ink)}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink);line-height:1.6}
.xp-wrap{max-width:min(900px,94vw);margin:0 auto;padding:28px 18px 40px}
.xp-head{padding:20px 22px;border-radius:18px;margin-bottom:22px;background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 22%,transparent),color-mix(in srgb,var(--accent-2) 16%,transparent));border:1px solid color-mix(in srgb,var(--accent) 35%,transparent)}
.xp-crumbs{font-size:.85em;color:var(--muted);margin:0 0 4px}
.xp-head h1{margin:0;font-size:1.9em;line-height:1.2}
.xp-head p{margin:6px 0 0;color:var(--muted)}
.xp-toc{margin:0 0 26px;padding:14px 20px;border-radius:14px;border:1px solid var(--line);background:var(--panel)}
.xp-toc strong{display:block;margin-bottom:4px}
.xp-toc ol{margin:0;padding-left:1.4em}.xp-toc a{color:var(--accent)}
.xp-page{margin:0 0 42px}
.xp-page + .xp-page{padding-top:30px;border-top:2px dashed color-mix(in srgb,var(--accent) 30%,transparent)}
.xp-kind{display:inline-block;font-size:.75em;font-weight:700;padding:2px 10px;border-radius:99px;background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--accent)}
.xp-frame{display:block;width:100%;height:400px;border:0;background:transparent}
.xp-video{position:relative;display:block;max-width:720px;margin:1.2em auto;border-radius:14px;overflow:hidden;background:#000;text-decoration:none}
.xp-video img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;opacity:.85}
.xp-play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:72px;height:72px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;font-size:30px;box-shadow:0 0 0 3px rgba(255,255,255,.8)}
.xp-vnote{position:absolute;left:0;right:0;bottom:0;padding:6px 10px;background:rgba(0,0,0,.6);color:#fff;font-size:.85em}
.xp-zoom{position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:rgba(0,0,0,.85);cursor:zoom-out}
.xp-zoom img{max-width:96vw;max-height:94vh;background:#fff}
.xp-foot{margin-top:30px;padding-top:14px;border-top:1px solid var(--line);font-size:.8em;color:var(--muted)}
@page{margin:14mm 12mm}
@media print{
  html,body{background:#fff !important}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .xp-wrap{max-width:none;padding:0}
  .xp-page + .xp-page{break-before:page;border-top:0;padding-top:0}
  .xp-head{break-inside:avoid}
  .pp-lab-fs,.pp-quiz-again{display:none !important}
  .pp-lab-frame{display:none !important}
  .pp-lab::after{content:"Interactive simulator: use it in the portal or in the HTML export.";display:block;padding:.8em 1em;color:var(--muted);font-size:.9em}
  .pp-flip{min-height:0 !important;perspective:none;break-inside:avoid}
  .pp-flip-inner{transform:none !important;height:auto !important;min-height:0 !important}
  .pp-front,.pp-back{position:relative !important;inset:auto !important;transform:none !important;backface-visibility:visible !important;-webkit-backface-visibility:visible !important;filter:none !important}
  .pp-front::after{content:none !important}
  .pp-back{margin-top:6px}
  .pp-cards.pp-anim .pp-flip{opacity:1 !important;transform:none !important}
  img,figure,.pp-callout,.pp-formula,.pp-quiz,.pp-poll,.pp-dia,.pp-lab,table,.xp-video{break-inside:avoid}
  h1,h2,h3,h4{break-after:avoid}
  .xp-zoom{display:none}
}`;

function headHtml(title, style, light, katex) {
  const fonts = fontsHref(style);
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<style>${varsCss(light)}</style>
${fonts ? `<link rel="stylesheet" href="${escHtml(fonts)}">` : ''}
${katex ? `<style>${katex}</style>` : ''}`;
}

// A page with its own code: its whole document, made self-contained.
async function sandboxDoc(html, { style, light, katex, title }) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  await inlineImages(doc);
  videoPosters(doc);
  fixLinks(doc);
  const math = hasMath(html);
  const [kjs, auto] = math ? await Promise.all([text('vendor/katex/katex.min.js'), text('vendor/katex/contrib/auto-render.min.js')]) : ['', ''];
  const head = `${headHtml(title, style, light, math ? katex : '')}
<style>html,body{margin:0;background:transparent}html{font-size:var(--fs,15px)}body{padding:2px 4px 24px;color:var(--ink)}</style>
<style>${contentCss(style, 'body')}</style>`;
  const tail = `${math ? `<script>${kjs}</script><script>${auto}</script>` : ''}${await simsScript(html)}
<script>(function(){var enhance=${enhance.toString()};(${frameRuntime.toString()})();})();</script>${await diagramsScript(html)}`;
  doc.head.insertAdjacentHTML('afterbegin', head);
  if (!doc.body.classList.length && !/<body\b/i.test(html)) doc.body.classList.add('pp-content');
  doc.body.insertAdjacentHTML('beforeend', tail);
  doc.documentElement.dataset.theme = light ? 'light' : (document.documentElement.dataset.theme || '');
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

// A standard page: cleaned HTML with the maths already drawn.
async function standardHtml(html) {
  const el = document.createElement('div');
  el.innerHTML = sanitize(html);
  if (hasMath(html)) {
    if (!window.katex) await new Promise((r) => setTimeout(r, 800));
    renderMath(el);
  }
  await inlineImages(el);
  videoPosters(el);
  fixLinks(el);
  return el.innerHTML;
}

// spec: { title, crumbs, subtitle, pages: [{ title, kind, minutes, html }] }
// Returns the whole HTML file as a string.
export async function buildExport(spec, { print = false } = {}) {
  const style = getStyle();
  const light = print;
  const all = spec.pages.map((p) => p.html || '').join('\n');
  const anyMath = hasMath(all);
  const katex = anyMath ? await katexCss() : '';
  const many = spec.pages.length > 1;
  // One page with its own code, on paper: print its own document (a frame would be cut at the page end).
  if (print && !many && spec.pages[0] && needsSandbox(spec.pages[0].html)) {
    const doc = await sandboxDoc(spec.pages[0].html, { style, light, katex, title: spec.title });
    const top = `<style>@page{margin:14mm 12mm}@media print{html,body{background:#fff !important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style>`;
    return doc.replace(/<\/head>/i, () => `${top}</head>`).replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `<script>(${printRuntime.toString()})();</script></body>`);
  }
  const sections = [];
  for (const [i, p] of spec.pages.entries()) {
    const head = `${p.kind ? `<span class="xp-kind">${escHtml(p.kind)}</span> ` : ''}${p.minutes ? `<span class="xp-kind">⏱ ${Number(p.minutes)} min</span>` : ''}
<h1 class="xp-ptitle">${escHtml(p.title)}</h1>`;
    if (needsSandbox(p.html)) {
      const inner = await sandboxDoc(p.html, { style, light, katex, title: p.title });
      sections.push(`<section class="xp-page" id="p${i + 1}">${many ? `<div class="pp-content">${head}</div>` : ''}<iframe class="xp-frame" title="${escHtml(p.title)}" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals" srcdoc="${escHtml(inner)}"></iframe></section>`);
    } else {
      sections.push(`<section class="xp-page pp-content" id="p${i + 1}">${many ? head : ''}${await standardHtml(p.html)}</section>`);
    }
  }
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const toc = many ? `<nav class="xp-toc"><strong>Contents</strong><ol>${spec.pages.map((p, i) => `<li><a href="#p${i + 1}">${escHtml(p.title)}</a></li>`).join('')}</ol></nav>` : '';
  const sims = await simsScript(all);
  return `<!doctype html>
<html lang="en" data-theme="${light ? 'light' : escHtml(document.documentElement.dataset.theme || '')}"><head>
${headHtml(spec.title, style, light, katex)}
<style>${contentCss(style, '.pp-content')}</style>
<style>${XP_CSS}</style>
</head><body>
<div class="xp-wrap">
<header class="xp-head">${spec.crumbs ? `<p class="xp-crumbs">${escHtml(spec.crumbs)}</p>` : ''}<h1>${escHtml(spec.title)}</h1>${spec.subtitle ? `<p>${escHtml(spec.subtitle)}</p>` : ''}</header>
${toc}
${sections.join('\n')}
<footer class="xp-foot">${escHtml(PORTAL)} · exported ${escHtml(date)}.${print ? '' : ' Quizzes, flip cards and simulators work offline. Videos need the internet.'}</footer>
</div>
${sims}
<script>(function(){var enhance=${enhance.toString()};(${xpRuntime.toString()})();})();</script>
${await diagramsScript(all)}
${print ? `<script>(${printRuntime.toString()})();</script>` : ''}
</body></html>`;
}

// ---------- Download / print -----------------------------------------------
export function downloadFile(name, content, type = 'text/html') {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const a = h('a', { href: url, download: name, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}

let printFrame = null;
function printDoc(title, doc) {
  printFrame?.remove();
  const oldTitle = document.title;
  // Sandboxed (no allow-same-origin): the page's own code never reaches the portal.
  const f = h('iframe', { class: 'xp-print-frame', title: 'Print', sandbox: 'allow-scripts allow-modals', 'aria-hidden': 'true' });
  Object.assign(f.style, { position: 'fixed', left: '-10000px', top: '0', width: '900px', height: '1200px', border: '0' });
  const done = (e) => {
    if (e && (e.source !== f.contentWindow || e.data?.xp !== 'printed')) return;
    window.removeEventListener('message', done);
    document.title = oldTitle;
    f.remove(); if (printFrame === f) printFrame = null;
  };
  window.addEventListener('message', done);
  window.addEventListener('hashchange', () => done(), { once: true });
  document.title = title;  // the PDF's suggested file name
  f.srcdoc = doc;
  document.body.append(f);
  printFrame = f;
}

// Word: from the page as drawn. spec.root = a page already on screen; other pages
// (a whole chapter) are drawn off screen first.
async function runWord(spec) {
  const { notesDocx } = await import('../paper/word.js');
  const { renderContent } = await import('./content.js');
  const box = h('div', { class: 'xp-offscreen', 'aria-hidden': 'true' });
  const made = [];
  try {
    let root = spec.root;
    if (!root) {
      for (const p of spec.pages) {
        // Pages with their own code: keep the words and pictures, leave the code out.
        const html = needsSandbox(p.html) ? sanitize(p.html) : p.html;
        const r = renderContent(html, { preview: true }); made.push(r);
        box.append(...(spec.pages.length > 1 ? [h('h1', p.title)] : []), r.el);
      }
      document.body.append(box); root = box;
      await new Promise((r) => setTimeout(r, 900));   // diagrams are drawn
    }
    const blob = await notesDocx({ title: spec.title, crumbs: spec.crumbs, root });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `${fileName(spec.title)}.docx`, style: { display: 'none' } });
    document.body.append(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
    toast('Saved. Open it in Word or Google Docs to edit.');
  } finally { box.remove(); made.forEach((r) => r.destroy()); }
}

// spec as for buildExport; how: 'html' | 'word' | 'pdf'
export async function runExport(spec, how) {
  if (how === 'word') { toast('Making the Word file…'); try { await runWord(spec); } catch (e) { errorToast(e); } return; }
  toast(how === 'pdf' ? 'Preparing the PDF…' : 'Building the HTML file…');
  try {
    const doc = await buildExport(spec, { print: how === 'pdf' });
    if (how === 'pdf') printDoc(spec.title, doc);
    else { downloadFile(`${fileName(spec.title)}.html`, doc); toast('Saved. Open the file in any browser, even offline.'); }
  } catch (e) { errorToast(e); }
}

// "⤓ Export" button with a small menu. getSpec() may be async.
export function exportMenu(getSpec, { label = 'Export', cls = 'btn ghost' } = {}) {
  const box = h('details', { class: 'xp-menu' });
  const go = (how) => async (e) => {
    e.preventDefault();
    box.open = false;
    try { await runExport(await getSpec(), how); } catch (err) { errorToast(err); }
  };
  box.append(
    h('summary', { class: cls, title: 'Save as HTML, Word or PDF' }, h('span', { class: 'ltool-icon' }, '⤓'), h('span', { class: 'ltool-text' }, label)),
    h('div', { class: 'xp-pop' },
      h('button', { type: 'button', onclick: go('html') }, h('strong', '🌐 HTML file'), h('small', 'One file, works offline, interactive')),
      h('button', { type: 'button', onclick: go('word') }, h('strong', '📝 Word'), h('small', 'Edit it in Word or Google Docs')),
      h('button', { type: 'button', onclick: go('pdf') }, h('strong', '📄 PDF'), h('small', 'Print or “Save as PDF”'))));
  const outside = (e) => {
    if (!box.isConnected) { document.removeEventListener('click', outside); return; }
    if (box.open && !box.contains(e.target)) box.open = false;
  };
  document.addEventListener('click', outside);
  return box;
}
