// Turns a Canvas export (tools/canvas-export.js → canvas.json) into portal
// courses → chapters → pages, and cleans Canvas page HTML so the portal's
// universal course style applies:
//  * inline styles, classes and Canvas attributes are removed
//  * images become <figure> blocks with a caption, auto-sized to the image,
//    framed (white card) so diagrams and graph values stay readable on the
//    dark theme; side images keep text wrapping (pp-img-left / -right)
//  * coloured boxes become callouts, big centred equations become formula
//    blocks, <details> become reveal boxes, iframes become responsive embeds
//  * Canvas equation images become KaTeX maths
//  * links to Canvas files point to the portal copy; links to other Canvas
//    pages point to the imported portal page
// Pure functions (DOMParser only), shared by the importer and the tests.

// Canvas module number → IGCSE syllabus chapter codes (P1..P25) for PYQ practice.
export const PYQ_MAP = {
  '1.1': ['P1'], '1.2': ['P2'], '1.3': ['P3'], '1.4': ['P1'], '1.5': ['P3', 'P4', 'P5'], '1.6': ['P3'],
  '1.7': ['P6', 'P7', 'P8'], '1.8': ['P5'],
  '2.1': ['P9'], '2.2': ['P10'], '2.3': ['P11'],
  '3.1': ['P14'], '3.2': ['P13'], '3.3': ['P15'], '3.4': ['P12'],
  '4.1': ['P16'], '4.2': ['P17', 'P18'], '4.3': ['P19'], '4.4': ['P20', 'P21'],
  '5.1': ['P22'], '5.2': ['P23'], '6.1': ['P24'], '6.2': ['P25'],
};

export const fileKey = (courseId, fileId) => `${courseId}/${fileId}`;
const OFFICE = /presentationml|wordprocessingml|spreadsheetml|ms-powerpoint|msword|ms-excel/;

// ---------- Planning -----------------------------------------------------------

export function guessCourse(c) {
  const name = c.course?.name || '';
  const m = name.match(/(?:sec(?:ondary)?)[\s-]*(\d)/i);
  const sec = m ? Number(m[1]) : null;
  const level = sec === 3 ? 'IGCSE 1' : sec === 4 ? 'IGCSE 2' : sec === 5 ? 'AS' : sec === 6 ? 'A Level' : '';
  return {
    title: sec ? `Sec ${sec} Physics${level ? ` (${level})` : ''}` : name.replace(/[-_]+/g, ' '),
    // Sec 4 learns blocks 4-6 and revises 1-3, so the Sec 3 course is open to both.
    levels: sec === 3 ? ['igcse1', 'igcse2'] : sec === 4 ? ['igcse2'] : sec === 5 ? ['as'] : sec === 6 ? ['a2'] : [],
    icon: sec === 4 ? '🧲' : '🚀',
    color: sec === 4 ? 'violet' : 'cyan',
    subtitle: sec === 3 ? 'Motion, forces and energy · Thermal physics · Waves' : sec === 4 ? 'Electricity and magnetism · Nuclear physics · Space physics' : '',
  };
}

function kindFor(it, obj) {
  const t = it.title || '';
  if (/simulat|virtual lab|simulation lab/i.test(t)) return 'simulation';
  if (it.type === 'Assignment' || /mark ?scheme|marking scheme/i.test(t)) return 'practice';
  if (/^\s*[\d.]+\s*watch|video/i.test(t)) return 'video';
  const body = obj?.body || obj?.message || '';
  const iframes = (body.match(/<iframe/gi) || []).length;
  if (iframes && words(body) < 120 && /youtube|vimeo/i.test(body)) return 'video';
  return 'notes';
}

const words = (html) => String(html || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

// Build the import plan for one Canvas course: chapters with pages (raw HTML still Canvas HTML).
export function planCourse(courseId, c, data) {
  const chapters = [];
  const skipped = [];
  (c.modules || []).forEach((m, mi) => {
    const num = (m.name.match(/^\s*(\d+\.\d+)/) || [])[1] || null;
    const legacy = !num;  // e.g. "Welcome to Physics Class" (older term-based notes)
    const ch = {
      key: `m${m.id}`, title: m.name.trim(), sort: mi, published: !!m.published && !legacy,
      syllabus_codes: num ? (PYQ_MAP[num] || []) : [], legacy, pages: [],
    };
    let sub = '';
    for (const it of m.items || []) {
      if (it.type === 'SubHeader') { sub = it.title.trim(); continue; }
      const obj = it.type === 'Page' ? c.pages?.[it.page_url] : c.other?.[it.id];
      const base = { key: `i${it.id}`, title: it.title.trim(), canvas: { type: it.type, id: it.content_id || it.id, url: it.page_url || null }, published: !!it.published && !!m.published };
      if (legacy && sub) base.title = `${sub.replace(/-/g, ' ').replace(/\b(\w)(\w*)/g, (_, a, b) => a + b.toLowerCase())} · ${base.title}`;
      let html = '';
      if (it.type === 'Page') html = obj?.body || '';
      else if (it.type === 'Discussion') html = obj?.message || '';
      else if (it.type === 'Assignment') {
        html = obj?.description || '';
        if (!html.trim()) { skipped.push({ title: it.title, why: (obj?.submission_types || []).includes('external_tool') ? 'Canvas quiz (New Quizzes): questions are not in the export' : 'empty assignment' }); continue; }
        if (obj?.due_at) html += `<p><em>Canvas due date: ${new Date(obj.due_at).toDateString()}</em></p>`;
      } else if (it.type === 'File') {
        const key = fileKey(courseId, it.content_id);
        const f = data.files?.[key] || c.other?.[it.id] || {};
        html = `<p data-canvas-file="${key}" data-file-name="${esc(f.display_name || it.title)}" data-file-type="${esc(f['content-type'] || '')}"></p>`;
      } else if (it.type === 'ExternalUrl') {
        html = `<p><a href="${esc(it.external_url)}">${esc(it.title)}</a></p>`;
      } else if (it.type === 'ExternalTool') {
        skipped.push({ title: it.title, why: 'Canvas external tool' }); continue;
      } else { skipped.push({ title: it.title, why: `Canvas ${it.type}` }); continue; }
      if (!html.trim() && it.type !== 'File') { skipped.push({ title: it.title, why: 'empty' }); continue; }
      // Written work (exam-style questions, text/upload/paper submissions) → answer box on the page.
      const subs = obj?.submission_types || [];
      const task = it.type === 'Assignment' && (/exam[\s-]*style/i.test(it.title) || subs.some((x) => ['online_text_entry', 'online_upload', 'on_paper'].includes(x)))
        ? { marks: Number(obj?.points_possible) || null } : null;
      ch.pages.push({ ...base, kind: kindFor(it, obj), html, task, minutes: Math.max(2, Math.round(words(html) / 160)) });
    }
    if (ch.pages.length) chapters.push(ch);
  });
  // Older term-based module goes last.
  chapters.sort((a, b) => (a.legacy - b.legacy) || (a.sort - b.sort));
  return { courseId: String(courseId), meta: guessCourse(c), chapters, skipped };
}

// ---------- HTML cleaning -------------------------------------------------------

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }

const KEEP_ATTR = new Set(['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'scope', 'start', 'type', 'open', 'id', 'name', 'controls', 'allowfullscreen', 'allow', 'loading', 'width', 'height', 'decoding', 'reversed', 'value', 'datetime']);
const MEDIA = 'img,iframe,video,audio,figure,hr,table,svg,math';

function hexToRgb(c) {
  if (!c) return null;
  let m = c.match(/#([0-9a-f]{3,8})\b/i);
  if (m) {
    let x = m[1];
    if (x.length === 3) x = x.split('').map((d) => d + d).join('');
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  }
  m = c.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
// Callout flavour from a colour: amber → exam tip, green → real world, red → warning, blue → definition, purple → fact.
function calloutKind(style) {
  const border = (style.match(/border(?:-left|-top)?(?:-color)?\s*:[^;]*?(#[0-9a-f]{3,8}|rgba?\([^)]*\))/i) || [])[1];
  const bg = (style.match(/background(?:-color)?\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))/i) || [])[1];
  const rgb = hexToRgb(border && !/#c{3,6}\b|#d{3,6}\b|#e{3,6}\b/i.test(border) ? border : bg);
  if (!rgb) return 'tip';
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  if (max - min < 0.06) return 'tip';
  let hue = 0;
  if (max === r) hue = ((g - b) / (max - min)) % 6; else if (max === g) hue = (b - r) / (max - min) + 2; else hue = (r - g) / (max - min) + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue < 20 || hue >= 330) return 'warn';
  if (hue < 65) return 'exam';
  if (hue < 170) return 'real';
  if (hue < 255) return 'def';
  return 'fact';
}

const px = (v) => { const m = String(v || '').match(/(\d+(?:\.\d+)?)\s*px/); return m ? Number(m[1]) : null; };
const styleOf = (el) => el?.getAttribute?.('style') || '';
const isBlankText = (s) => !String(s || '').replace(/[\s\u00a0\u200b]+/g, '');

function canvasFileFrom(url, origin) {
  if (!url) return null;
  const s = String(url);
  if (/^https?:/i.test(s) && origin && !s.startsWith(origin) && !/instructure\.com/i.test(s)) return null;
  let m = s.match(/\/courses\/(\d+)\/files\/(\d+)/);
  if (m) return fileKey(m[1], m[2]);
  m = s.match(/\/api\/v1\/courses\/(\d+)\/files\/(\d+)/);
  return m ? fileKey(m[1], m[2]) : null;
}

function sameSiteCanvas(url, origin) {
  const s = String(url || '');
  return s.startsWith('/') ? !s.startsWith('//') : (origin && s.startsWith(origin)) || /\.instructure\.com\//i.test(s);
}

// ctx: { courseId, origin, fileUrl(key) → url|null, fileInfo(key) → {width,height,name,type}|null,
//        pageLink(courseId, slug) → href|null, itemLink(courseId, kind, id) → href|null }
export function cleanCanvasHtml(html, ctx) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html || ''}</body>`, 'text/html');
  const root = doc.body;
  const el = (tag, attrs = {}, kids = []) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : String(v));
    for (const k of [].concat(kids)) if (k !== null && k !== undefined) n.append(k);
    return n;
  };
  root.querySelectorAll('script,style,link,meta,base,object,embed,form,input,button,select,textarea,noscript').forEach((n) => n.remove());

  // Module "File" placeholder → document card + viewer.
  root.querySelectorAll('[data-canvas-file]').forEach((p) => {
    const key = p.getAttribute('data-canvas-file');
    const name = p.getAttribute('data-file-name') || 'File';
    const type = p.getAttribute('data-file-type') || '';
    const url = ctx.fileUrl(key);
    const frag = doc.createDocumentFragment();
    if (!url) { frag.append(el('p', {}, [`📎 ${name} (not included in the export)`])); p.replaceWith(frag); return; }
    const isPdf = /pdf/.test(type) || /\.pdf$/i.test(name);
    const isOffice = OFFICE.test(type) || /\.(pptx?|docx?|xlsx?)$/i.test(name);
    const icon = /presentation|\.pptx?$/i.test(type + name) ? '📊' : isPdf ? '📄' : '📎';
    frag.append(el('div', { class: 'pp-callout pp-tip' }, [
      el('p', { class: 'pp-callout-title' }, [`${icon} ${name}`]),
      el('p', {}, [el('a', { href: url, download: name }, ['⬇ Download']), isOffice || isPdf ? ' · or read it below.' : '']),
    ]));
    if (isPdf) frag.append(el('div', { class: 'pp-embed pp-ratio-tall pp-doc' }, [el('iframe', { src: url, title: name, loading: 'lazy' })]));
    else if (isOffice) frag.append(el('div', { class: 'pp-embed pp-ratio-43 pp-doc' }, [el('iframe', { src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`, title: name, loading: 'lazy', allowfullscreen: true })]));
    p.replaceWith(frag);
  });

  // Canvas equation images → KaTeX.
  root.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (!img.classList.contains('equation_image') && !/\/equation_images\//.test(src)) return;
    let tex = img.getAttribute('data-equation-content');
    if (!tex) { try { tex = decodeURIComponent(decodeURIComponent((src.split('/equation_images/')[1] || '').split('?')[0])); } catch { tex = img.getAttribute('alt') || ''; } }
    const parent = img.parentElement;
    const alone = parent && parent !== root && isBlankText(parent.textContent) && parent.querySelectorAll('img').length === 1;
    img.replaceWith(doc.createTextNode(alone ? `\\[${tex}\\]` : `\\(${tex}\\)`));
  });

  // Iframes → responsive embeds.
  root.querySelectorAll('iframe').forEach((f) => {
    const src = (f.getAttribute('src') || '').trim();
    const title = f.getAttribute('title') || '';
    let embed;
    const media = src.match(/media_attachments_iframe\/(\d+)/);
    if (media) {
      const url = ctx.fileUrl(fileKey(ctx.courseId, media[1]));
      embed = url ? el('div', { class: 'pp-embed pp-video' }, [el('video', { src: url, controls: true, preload: 'metadata', playsinline: true })])
        : el('p', {}, ['🎬 Video from Canvas (not included in the export)']);
    } else if (!/^https:\/\//i.test(src) || sameSiteCanvas(src, ctx.origin)) {
      embed = el('p', {}, [title ? `(${title}: Canvas-only content not imported)` : '']);
    } else {
      const video = /youtube|youtu\.be|vimeo/i.test(src);
      const hgt = Number(f.getAttribute('height')) || px(styleOf(f).match(/height:[^;]+/)?.[0]);
      const ratio = video ? '' : hgt >= 700 ? ' pp-ratio-tall' : hgt >= 450 ? ' pp-ratio-43' : '';
      embed = el('div', { class: `pp-embed ${video ? 'pp-video' : 'pp-sim'}${ratio}` }, [el('iframe', { src, title: title || null, loading: 'lazy', allowfullscreen: true })]);
      if (!video && title) embed = [embed, el('p', { class: 'pp-embed-label' }, [title])];
    }
    // Lift the embed out of its paragraph so it can be full width.
    const block = f.closest('p, span, center, font, h1, h2, h3, h4') && f.closest('p, span, center, font, h1, h2, h3, h4') !== root ? f.closest('p, span, center, font, h1, h2, h3, h4') : null;
    const nodes = [].concat(embed);
    if (block) { block.before(...nodes); f.remove(); } else f.replaceWith(...nodes);
  });

  // Links.
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href');
    if (/^(mailto:|tel:|#)/i.test(href)) return;
    const file = canvasFileFrom(href, ctx.origin);
    if (file) {
      const url = ctx.fileUrl(file);
      if (url) { a.setAttribute('href', url); return; }
    }
    if (sameSiteCanvas(href, ctx.origin)) {
      let m = href.match(/\/courses\/(\d+)\/pages\/([^/?#]+)/);
      let to = m ? ctx.pageLink?.(m[1], decodeURIComponent(m[2])) : null;
      if (!to && (m = href.match(/\/courses\/(\d+)\/(assignments|discussion_topics|quizzes)\/(\d+)/))) to = ctx.itemLink?.(m[1], m[2], m[3]);
      if (to) { a.setAttribute('href', to); return; }
      a.replaceWith(...a.childNodes);  // Canvas-only link: keep the text
      return;
    }
    if (/^javascript:/i.test(href)) a.replaceWith(...a.childNodes);
  });
  // Image links that just open the same image are not needed.
  root.querySelectorAll('a').forEach((a) => {
    if (a.children.length === 1 && a.firstElementChild.tagName === 'IMG' && isBlankText(a.textContent)) a.replaceWith(a.firstElementChild);
  });

  // Images → figures with captions.
  [...root.querySelectorAll('img')].forEach((img) => {
    const src = img.getAttribute('src') || '';
    const key = canvasFileFrom(img.getAttribute('data-api-endpoint') || src, ctx.origin);
    let url = key ? ctx.fileUrl(key) : (/^(https?:)?\/\//i.test(src) && !sameSiteCanvas(src, ctx.origin) ? src : (src.startsWith('data:image/') ? src : null));
    if (!url) { img.replaceWith(doc.createTextNode(img.getAttribute('alt') ? `[${img.getAttribute('alt')}]` : '')); return; }
    const info = key ? ctx.fileInfo?.(key) : null;
    // Find the wrapper that holds just this picture and its caption.
    const chain = [];
    let box = img;
    while (box.parentElement && box.parentElement !== root) {
      const p = box.parentElement;
      if (!/^(P|DIV|SPAN|CENTER|FONT|STRONG|EM|B|I|U|SMALL|SECTION|FIGURE)$/.test(p.tagName)) break;
      if (p.querySelectorAll('img').length > 1 || p.querySelector('iframe, table, ul, ol, h1, h2, h3, h4, h5, details, .pp-embed')) break;
      if (p.textContent.replace(/\s+/g, ' ').trim().length > 260) break;
      box = p; chain.push(p);
    }
    const chainStyle = [img, ...chain].map(styleOf).join(';');
    const float = (chainStyle.match(/float\s*:\s*(left|right)/i) || [])[1]?.toLowerCase() || '';
    // Caption: text in the wrapper (Canvas pages put it in <em>/<p> under the picture), else meaningful alt text.
    let caption = '';
    if (box !== img) {
      const clone = box.cloneNode(true);
      clone.querySelectorAll('img').forEach((x) => x.remove());
      caption = clone.textContent.replace(/\s+/g, ' ').trim();
    }
    const alt = (img.getAttribute('alt') || '').trim();
    const altOk = alt && alt.length > 3 && !/\.(png|jpe?g|gif|webp|svg)$/i.test(alt) && !/^(image|img|picture|photo|untitled|decorative)\b[\w\s-]*\d*$/i.test(alt) && !/^image[-_ ]?[\w-]+$/i.test(alt);
    if (!caption && altOk && !/decorative/i.test(alt)) caption = alt;
    // Size: what the teacher set on Canvas, else the picture's own width; never upscale small diagrams.
    const natural = info?.width || null;
    let want = Number(img.getAttribute('width')) || px(styleOf(img).match(/(?:^|;)\s*width:[^;]+/)?.[0]) || null;
    if (!want) for (const c of chain) { want = px(styleOf(c).match(/(?:^|;)\s*(?:max-)?width:[^;]+/)?.[0]); if (want) break; }
    if (/(?:^|;)\s*width\s*:\s*100%/.test(styleOf(img)) && !float) want = null;
    let w = want || natural || 640;
    if (natural) w = Math.min(w, natural);
    if (float) w = Math.min(w, 380); else w = Math.min(w, 760);
    const pos = float || 'center';
    const fig = el('figure', { class: `pp-fig pp-img-${pos} pp-img-frame`, style: `max-width:${Math.round(w)}px` }, [
      el('img', { src: url, alt: alt || caption || '', loading: 'lazy', decoding: 'async', width: info?.width || null, height: info?.height || null }),
      caption ? el('figcaption', {}, [caption]) : null,
    ]);
    if (box === img) {
      // Picture inside running text: put it beside the paragraph so text wraps around it.
      const host = img.closest('p, li, td, div');
      if (host && host !== root && host.textContent.trim().length > 40 && !host.matches('td')) {
        fig.className = `pp-fig pp-img-${float || 'right'} pp-img-frame`;
        fig.setAttribute('style', `max-width:${Math.round(Math.min(w, 380))}px`);
        host.before(fig); img.remove();
      } else img.replaceWith(fig);
    } else box.replaceWith(fig);
  });

  // Coloured boxes → callouts; big centred equations → formula blocks.
  root.querySelectorAll('div, p, blockquote').forEach((n) => {
    const s = styleOf(n);
    if (!s || n.closest('.pp-callout, .pp-formula') !== n && n.closest('.pp-callout, .pp-formula')) return;
    const hasBg = /background(?:-color)?\s*:\s*(?!#fff\b|#ffffff\b|white|transparent|none)/i.test(s);
    const hasBar = /border-(?:left|top)\s*:\s*\d+px\s+solid/i.test(s) || /border-(?:left|top)-width\s*:\s*[3-9]px/i.test(s);
    const big = /font-size\s*:\s*(1[4-9]|[2-9]\d)pt|font-size\s*:\s*(1\.[3-9]|[2-9])(\.\d+)?(r?em)/i.test(s) || /font-size\s*:\s*(2[0-9]|[3-9]\d)px/i.test(s);
    const inlineOnly = !n.querySelector('p, div, ul, ol, table, figure, img, h1, h2, h3, h4, blockquote, details');
    if ((n.tagName === 'P' || n.tagName === 'DIV') && inlineOnly && big && (hasBg || /text-align\s*:\s*center/i.test(s)) && n.textContent.trim().length < 140) {
      const f = el('div', { class: 'pp-formula' }, [el('p', {}, [...n.childNodes])]);
      n.replaceWith(f);
      return;
    }
    if (n.tagName !== 'P' && (hasBar || (hasBg && /padding/i.test(s))) && n.textContent.trim().length > 0 && !n.querySelector('table')) {
      n.setAttribute('data-pp-class', `pp-callout pp-${calloutKind(s)}`);
      // First bold line becomes the callout title.
      const first = n.firstElementChild;
      if (first && /^(P|H\d)$/.test(first.tagName) && first.textContent.trim().length < 80 && (first.querySelector('strong, b') || /^H/.test(first.tagName))
        && first.textContent.trim() === (first.querySelector('strong, b')?.textContent.trim() || first.textContent.trim())) {
        first.setAttribute('data-pp-class', 'pp-callout-title');
      }
    }
  });
  root.querySelectorAll('details').forEach((d) => d.setAttribute('data-pp-class', 'pp-reveal'));

  // Strip Canvas styling and attributes.
  root.querySelectorAll('*').forEach((n) => {
    const keepClass = n.getAttribute('data-pp-class') || ((n.getAttribute('class') || '').split(/\s+/).filter((c) => c.startsWith('pp-')).join(' '));
    const keepStyle = n.tagName === 'FIGURE' ? n.getAttribute('style') : null;
    for (const a of [...n.attributes]) {
      if (!KEEP_ATTR.has(a.name) || (a.name === 'width' || a.name === 'height') && !/^(IMG|VIDEO)$/.test(n.tagName)) n.removeAttribute(a.name);
    }
    if (n.tagName === 'A' && n.hasAttribute('download')) { /* keep */ }
    if (keepClass) n.setAttribute('class', keepClass);
    if (keepStyle) n.setAttribute('style', keepStyle);
    if (n.tagName === 'A' && n.getAttribute('id') && !n.getAttribute('href')) { /* anchor target: keep */ }
  });
  // Unwrap presentational wrappers.
  root.querySelectorAll('span, font, center, section').forEach((n) => { if (!n.attributes.length || n.tagName !== 'SPAN') n.replaceWith(...n.childNodes); });
  root.querySelectorAll('h1').forEach((n) => { const h2 = el('h2'); h2.append(...n.childNodes); n.replaceWith(h2); });
  // Tables scroll sideways on phones.
  root.querySelectorAll('table').forEach((t) => { if (!t.parentElement?.classList.contains('pp-table')) { const w = el('div', { class: 'pp-table' }); t.before(w); w.append(t); } });
  // Groups of pictures side by side → gallery grid.
  root.querySelectorAll('div, p').forEach((n) => {
    const kids = [...n.children];
    if (kids.length >= 2 && kids.every((k) => k.tagName === 'FIGURE' || k.tagName === 'BR' || (k.tagName === 'DIV' && k.children.length === 1 && k.firstElementChild.tagName === 'FIGURE' && isBlankText(k.textContent.replace(k.firstElementChild.textContent, ''))))
      && kids.filter((k) => k.tagName !== 'BR').length >= 2 && isBlankText([...n.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join(''))) {
      const g = el('div', { class: 'pp-gallery' });
      kids.forEach((k) => { if (k.tagName === 'BR') return; const fig = k.tagName === 'FIGURE' ? k : k.firstElementChild; fig.setAttribute('class', 'pp-fig pp-img-center pp-img-frame'); g.append(fig); });
      n.replaceWith(g);
    }
  });
  // Figures can't live inside <p>: lift them out.
  root.querySelectorAll('p > figure, p > .pp-gallery, p > .pp-embed').forEach((f) => { const p = f.parentElement; p.before(f); });
  // Remove empty blocks and stray line breaks.
  const empty = (n) => isBlankText(n.textContent) && !n.querySelector(MEDIA + ',br + br, .pp-embed') && !n.matches(MEDIA);
  for (let pass = 0; pass < 3; pass++) {
    root.querySelectorAll('p, div, li:not(:only-child), strong, em, b, i, u, h2, h3, h4, h5, blockquote').forEach((n) => { if (empty(n) && !n.querySelector('img, iframe, video')) n.remove(); });
  }
  root.querySelectorAll('p, div, figcaption, li, td, th').forEach((n) => {
    while (n.firstChild?.nodeName === 'BR' || (n.firstChild?.nodeType === 3 && isBlankText(n.firstChild.textContent) && n.firstChild.nextSibling?.nodeName === 'BR')) n.firstChild.remove();
    while (n.lastChild?.nodeName === 'BR' || (n.lastChild?.nodeType === 3 && isBlankText(n.lastChild.textContent) && n.lastChild.previousSibling?.nodeName === 'BR')) n.lastChild.remove();
  });
  // Divs that are only wrappers (no class) → unwrap.
  // Divs that hold only text become paragraphs so lines don't run together.
  root.querySelectorAll('div:not([class])').forEach((n) => {
    if (n.querySelector('p, div, ul, ol, table, figure, h2, h3, h4, h5, blockquote, details, iframe, video')) n.replaceWith(...n.childNodes);
    else { const p = el('p'); p.append(...n.childNodes); n.replaceWith(p); }
  });
  return root.innerHTML.replace(/\u00a0/g, ' ').replace(/(<br>\s*){3,}/g, '<br><br>').trim();
}
