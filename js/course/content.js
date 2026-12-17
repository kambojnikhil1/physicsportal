// Shows course page content.
//
// Two ways to show a page:
//  * Standard: no scripts, no <style> tags. The HTML is cleaned (DOMPurify)
//    and placed straight into the portal, inside .pp-content, so it follows the
//    universal style and the student's theme. Embedded videos and simulations
//    (https iframes) work as normal.
//  * Sandboxed: the page has its own code (scripts, <style>, a full HTML
//    document pasted from a PowerPoint export...). It runs inside an iframe
//    with sandbox="allow-scripts" but WITHOUT allow-same-origin, so its code
//    can never read the student's login or the portal. YouTube videos inside
//    open in a player on top of the portal.
import DOMPurify from '../../vendor/dompurify-3.5.1.js';
import { h } from '../ui.js';
import { rpc } from '../supa.js';
import { enhance } from './widgets.js';
import { getStyle, contentCss, themeVarsCss, fontsHref } from './style.js';

const KATEX = new URL('../../vendor/katex', import.meta.url).href;
const DIAGRAMS_URL = new URL('./diagrams.js', import.meta.url).href;

// Does this HTML need the sandbox (has its own code or styles)?
export function needsSandbox(html) {
  const s = String(html || '');
  return /<script\b|<style\b|<link\b|<html\b|<head\b|<body\b|<form\b|<object\b|<embed\b|\son[a-z]+\s*=|javascript:|\ssrcdoc\s*=/i.test(s);
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'IFRAME') {
    const src = node.getAttribute('src') || '';
    if (!/^https:\/\//i.test(src)) { node.remove(); return; }
    node.removeAttribute('srcdoc');
    node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    node.setAttribute('loading', 'lazy');
    if (!node.hasAttribute('allow')) node.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share');
    node.setAttribute('allowfullscreen', '');
  }
  if (node.tagName === 'A' && node.getAttribute('href') && !node.getAttribute('href').startsWith('#')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

export function sanitize(html) {
  return DOMPurify.sanitize(String(html || ''), {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'target', 'loading', 'referrerpolicy', 'scrolling', 'controls', 'playsinline', 'loop', 'muted', 'autoplay', 'poster'],
    FORBID_TAGS: ['style', 'script', 'link', 'meta', 'base', 'form', 'object', 'embed'],
    FORBID_ATTR: ['srcdoc', 'contenteditable'],
  });
}

// ---------- Maths: \( \), \[ \], $$ $$ and $ $ ----------------------------
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$/g;
export function renderMath(root) {
  if (!window.katex) { setTimeout(() => window.katex && renderMath(root), 600); return; }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest('code,pre,script,style,textarea,.katex') ? NodeFilter.FILTER_REJECT
      : /\$|\\\(|\\\[/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue; let last = 0; let m; const frag = document.createDocumentFragment(); let found = false;
    MATH_RE.lastIndex = 0;
    while ((m = MATH_RE.exec(text))) {
      found = true;
      frag.append(text.slice(last, m.index));
      const display = m[1] !== undefined || m[2] !== undefined;
      const span = document.createElement('span');
      try { window.katex.render(m[1] ?? m[2] ?? m[3] ?? m[4], span, { displayMode: display, throwOnError: false }); } catch { span.textContent = m[0]; }
      frag.append(span);
      last = MATH_RE.lastIndex;
    }
    if (!found) continue;
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

// ---------- Video / simulation player on top of the portal --------------
export function youTubeId(url) {
  const m = String(url || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}

export function openPlayer(url) {
  if (!/^https:\/\//i.test(url || '')) return;
  const yt = youTubeId(url);
  const src = yt ? `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0` : url;
  const back = h('div', { class: 'pp-player-back' });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  back.append(h('div', { class: `pp-player ${yt ? '' : 'sim'}` },
    h('button', { class: 'pp-player-x', onclick: close, 'aria-label': 'Close' }, '✕'),
    h('iframe', { src, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture; accelerometer; gyroscope', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' })));
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', esc);
  document.body.append(back);
}

// ---------- Image zoom: click a picture to see it full screen (read small values on graphs) ----
function zoomable(root) {
  root.addEventListener('click', (e) => {
    const img = e.target.closest?.('img');
    if (!img || img.closest('a, button, .pp-quiz, .pp-poll, .pp-flip') || !root.contains(img)) return;
    const cap = img.closest('figure')?.querySelector('figcaption')?.textContent || img.alt || '';
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (ev) => { if (ev.key === 'Escape') close(); };
    const box = h('div', { class: 'pp-zoom', role: 'dialog', 'aria-label': cap || 'Image', onclick: close },
      h('img', { src: img.currentSrc || img.src, alt: img.alt || '' }),
      cap ? h('div', { class: 'pp-zoom-cap' }, cap) : null,
      h('button', { type: 'button', class: 'pp-zoom-x', 'aria-label': 'Close' }, '✕'));
    document.body.append(box);
    document.addEventListener('keydown', onKey);
  });
}

// ---------- Built-in simulators: mission progress (migration 0008) --------
async function simDone(pageId, sim, mission, score) {
  return rpc('record_sim_mission', { p_sim: String(sim), p_mission: String(mission), p_score: Math.round(Number(score) || 100), p_page: pageId || null });
}
async function simProgress(sim) {
  try { return (await rpc('my_sim_missions', { p_sim: String(sim) })) || []; } catch { return []; }
}

// Visitors without an account: missions are remembered until the tab closes, never saved.
const GUEST_SIMS = 'pp-guest-sims';
const guestDone = () => { try { return JSON.parse(sessionStorage.getItem(GUEST_SIMS) || '{}'); } catch { return {}; } };
const guestSimBridge = {
  guest: true,
  simProgress: async (sim) => guestDone()[sim] || [],
  simDone: async (sim, mission) => {
    const all = guestDone(); all[sim] = [...new Set([...(all[sim] || []), String(mission)])];
    try { sessionStorage.setItem(GUEST_SIMS, JSON.stringify(all)); } catch { /* private mode */ }
    return { points: 0 };
  },
};

// ---------- Sandboxed frame ------------------------------------------------
const frames = new Map(); // contentWindow -> handler
window.addEventListener('message', (e) => {
  const handler = frames.get(e.source);
  if (handler && e.data && typeof e.data === 'object' && e.data.pp) handler(e.data);
});

function frameRuntime() {
  // Runs inside the sandboxed frame.
  var send = function (m) { m.pp = m.pp || 'msg'; parent.postMessage(m, '*'); };
  var calls = {}, seq = 0;
  function call(fn, args) {
    return new Promise(function (resolve, reject) { var id = ++seq; calls[id] = { resolve: resolve, reject: reject }; send({ pp: 'call', id: id, fn: fn, args: args }); });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data || !e.data.pp) return;
    var d = e.data;
    if (d.pp === 'reply' && calls[d.id]) { (d.error ? calls[d.id].reject(new Error(d.error)) : calls[d.id].resolve(d.result)); delete calls[d.id]; }
    if (d.pp === 'vars') { var st = document.getElementById('pp-vars'); if (st) st.textContent = d.css; document.dispatchEvent(new Event('themechange')); }
  });
  function height() { send({ pp: 'height', h: Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)) }); }
  window.addEventListener('load', height);
  if (window.ResizeObserver) new ResizeObserver(height).observe(document.documentElement);
  setInterval(height, 1500);
  // Links: same-page anchors scroll the portal; others open in a new tab.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href');
    if (href.charAt(0) === '#') {
      e.preventDefault();
      var t = document.getElementById(href.slice(1)) || document.querySelector('[name="' + href.slice(1) + '"]');
      if (t) send({ pp: 'scroll', y: t.getBoundingClientRect().top + window.scrollY });
    } else if (!a.target) { a.target = '_blank'; }
  }, true);
  // YouTube needs the real page, so show a poster that opens the player on top.
  document.querySelectorAll('iframe[src*="youtube"], iframe[src*="youtu.be"], iframe[src*="vimeo"]').forEach(function (f) {
    var src = f.getAttribute('src');
    var m = src.match(/(?:embed\/|shorts\/|v=|youtu\.be\/)([\w-]{11})/);
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'pp-poster';
    b.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;cursor:pointer;background:#000 center/cover no-repeat;' + (m ? 'background-image:url(https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg);' : '');
    b.innerHTML = '<span style="display:inline-grid;place-items:center;width:72px;height:72px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;font-size:30px;box-shadow:0 0 0 3px rgba(255,255,255,.8)">▶</span>';
    b.onclick = function () { send({ pp: 'player', url: src }); };
    var wrap = f.parentElement;
    if (!wrap || !wrap.classList.contains('pp-embed')) {
      wrap = document.createElement('div'); wrap.className = 'pp-embed';
      f.parentNode.insertBefore(wrap, f);
    }
    f.remove(); wrap.appendChild(b);
  });
  if (window.renderMathInElement) {
    try { renderMathInElement(document.body, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) { /* ignore */ }
  }
  enhance(document.body, {
    vote: function (k, c) { return call('vote', [k, c]); }, results: function (k) { return call('results', [k]); },
    simDone: function (sim, m, score) { return call('simDone', [sim, m, score]); }, simProgress: function (sim) { return call('simProgress', [sim]); },
  });
  height();
}

function frameDoc(html, style) {
  const fonts = fontsHref(style);
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style id="pp-vars">${themeVarsCss()}</style>
<style>html,body{background:transparent;margin:0}html{font-size:var(--fs,15px);container-type:inline-size}body{padding:2px 4px 24px}</style>
${fonts ? `<link rel="stylesheet" href="${fonts}">` : ''}
<link rel="stylesheet" href="${KATEX}/katex.min.css">
<style>${contentCss(style, 'body')}</style>`;
  const tail = `<script src="${KATEX}/katex.min.js"><\/script><script src="${KATEX}/contrib/auto-render.min.js"><\/script>
<script>(function(){var enhance=${enhance.toString()};(${frameRuntime.toString()})();})();<\/script>
<script type="module">if(document.querySelector('.pp-dia'))import(${JSON.stringify(DIAGRAMS_URL)}).then(function(m){m.renderDiagrams(document.body)});<\/script>`;
  const s = String(html || '');
  if (/<html\b|<head\b|<body\b/i.test(s)) {
    // A whole document (e.g. exported from PowerPoint): add our bits, keep theirs last so they win.
    let doc = /<head[^>]*>/i.test(s) ? s.replace(/<head[^>]*>/i, (m) => `${m}${head}`)
      : s.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`);
    if (!/<head/i.test(doc)) doc = `<head>${head}</head>${doc}`;
    doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${tail}</body>`) : doc + tail;
    return /^\s*<!doctype/i.test(doc) ? doc : `<!doctype html>${doc}`;
  }
  return `<!doctype html><html><head>${head}</head><body class="pp-content">${s}${tail}</body></html>`;
}

function sandboxFrame(html, { pageId, preview, style }) {
  const iframe = h('iframe', {
    class: 'pp-frame', title: 'Page content',
    sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads',
    allow: 'fullscreen; autoplay; clipboard-write', referrerpolicy: 'strict-origin-when-cross-origin',
  });
  iframe.style.height = '400px';
  iframe.srcdoc = frameDoc(html, style);
  const reply = (id, result, error) => iframe.contentWindow?.postMessage({ pp: 'reply', id, result, error }, '*');
  const handler = async (d) => {
    if (d.pp === 'height' && d.h > 0) iframe.style.height = `${Math.min(d.h + 4, 60000)}px`;
    else if (d.pp === 'player') openPlayer(d.url);
    else if (d.pp === 'scroll') window.scrollTo({ top: iframe.getBoundingClientRect().top + window.scrollY + d.y - 80, behavior: 'smooth' });
    else if (d.pp === 'call') {
      try {
        if (d.fn === 'simProgress' && (!pageId || preview)) { reply(d.id, []); return; }
        if (!pageId || preview) throw new Error(d.fn === 'simDone' ? 'Preview: progress is not saved' : 'Preview: votes are not saved');
        const [k, c, x] = d.args || [];
        if (d.fn === 'vote') reply(d.id, await rpc('poll_vote', { p_page: pageId, p_key: String(k), p_choice: Number(c) }));
        else if (d.fn === 'results') reply(d.id, await rpc('poll_results', { p_page: pageId, p_key: String(k) }));
        else if (d.fn === 'simDone') reply(d.id, await simDone(pageId, k, c, x));
        else if (d.fn === 'simProgress') reply(d.id, await simProgress(k));
        else throw new Error('Unknown call');
      } catch (e) { reply(d.id, null, e.message || String(e)); }
    }
  };
  const onTheme = () => iframe.contentWindow?.postMessage({ pp: 'vars', css: themeVarsCss() }, '*');
  document.addEventListener('themechange', onTheme);
  document.addEventListener('pp-layoutchange', onTheme);  // reading mode changes the text zoom
  let rz = 0; const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(onTheme); };
  window.addEventListener('resize', onResize);
  let tries = 0;
  const register = () => {
    if (iframe.contentWindow) frames.set(iframe.contentWindow, handler);
    else if (tries++ < 600) requestAnimationFrame(register);
  };
  iframe.addEventListener('load', register);
  iframe.addEventListener('load', onTheme);  // the layout may have changed while it loaded
  register();
  const destroy = () => { frames.delete(iframe.contentWindow); document.removeEventListener('themechange', onTheme); document.removeEventListener('pp-layoutchange', onTheme); window.removeEventListener('resize', onResize); };
  return { el: iframe, destroy };
}

// ---------- Written tasks (exam-style questions): js/course/written.js ----------
export const EXAM_TITLE = /exam[\s-]*style\s+questions?|written\s+(test|task|assignment)/i;
const hasTasks = (html, title) => /\bpp-task\b/.test(String(html || '')) || EXAM_TITLE.test(title || '');
function attachTasks(el, html, opts) {
  import('./written.js').then((m) => m.attachTasks(el, { html, title: opts.title, pageId: opts.pageId, preview: opts.preview, sandboxed: opts.sandboxed }))
    .catch((e) => console.warn('Written tasks:', e));
}

// Render page HTML. Returns { el, mode, destroy }.
// opts.title: the page title (pages called "… Exam-style Questions …" get an answer box).
// opts: { pageId, preview (true = do not save votes), style (override, for live previews) }
export function renderContent(html, opts = {}) {
  const style = opts.style || getStyle();
  const tasks = hasTasks(html, opts.title);
  if (needsSandbox(html)) {
    const f = sandboxFrame(html, { ...opts, style });
    const wrap = h('div', { class: 'pp-frame-wrap' }, f.el);
    if (tasks) {
      // Written tasks need the portal (login, uploads), so they sit under the frame.
      const below = h('div', { class: 'pp-content pp-task-below' });
      wrap.append(below);
      attachTasks(below, html, { ...opts, sandboxed: true });
    }
    return { el: wrap, mode: 'sandbox', destroy: f.destroy };
  }
  const el = h('div', { class: 'pp-content', html: sanitize(html) });
  renderMath(el);
  // Make YouTube links pasted as iframes privacy-friendly and lazy.
  el.querySelectorAll('iframe').forEach((f) => {
    const id = youTubeId(f.src);
    if (id && !/youtube-nocookie/.test(f.src)) f.src = `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
  });
  // simBridge: save simulator missions without a page (the Simulators tab).
  // guest: visitors without an account; missions tick for this visit only.
  const bridge = opts.guest ? guestSimBridge : opts.simBridge && !opts.preview ? { simDone: (sim, m, score) => simDone(null, sim, m, score), simProgress: (sim) => simProgress(sim) }
    : opts.pageId && !opts.preview ? {
    vote: (k, c) => rpc('poll_vote', { p_page: opts.pageId, p_key: String(k), p_choice: Number(c) }),
    results: (k) => rpc('poll_results', { p_page: opts.pageId, p_key: String(k) }),
    simDone: (sim, m, score) => simDone(opts.pageId, sim, m, score),
    simProgress: (sim) => simProgress(sim),
  } : null;
  // Links between imported pages use the student address; staff previews use theirs.
  if (location.hash.startsWith('#/staff')) {
    el.querySelectorAll('a[href^="#/me/pages/"]').forEach((a) => a.setAttribute('href', a.getAttribute('href').replace('#/me/pages/', '#/staff/learn/page/')));
  }
  el.querySelectorAll('a[href^="#/"]').forEach((a) => { a.removeAttribute('target'); a.removeAttribute('rel'); });
  zoomable(el);
  queueMicrotask(() => enhance(el, bridge));
  if (tasks) attachTasks(el, html, opts);
  if (el.querySelector('.pp-dia')) import('./diagrams.js').then((m) => m.renderDiagrams(el)).catch((e) => console.warn('Diagrams:', e));
  return { el, mode: 'standard', destroy: () => {} };
}
