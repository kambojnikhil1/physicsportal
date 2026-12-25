// Staff: edit one course page. Composer (visual) | Code (HTML) | Preview.
import { sb, q } from '../../supa.js';
import { h, clear, select, errorToast, toast, field, modal, debounce } from '../../ui.js';
import { kindOptions } from '../../course/data.js';
import { renderContent, needsSandbox } from '../../course/content.js';
import { createComposer } from '../../course/composer.js';
import * as B from '../../course/blocks.js';
import { optimizeFile } from '../../course/images.js';

export async function uploadCourseFile(courseId, file) {
  file = await optimizeFile(file);  // smaller images, text and graph values kept sharp
  if (file.size > 50 * 1024 * 1024) throw new Error('File is larger than 50 MB.');
  const safe = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
  const path = `${courseId}/${Date.now().toString(36)}-${safe}`;
  const { error } = await sb.storage.from('course-media').upload(path, file, { contentType: file.type || undefined, upsert: false, cacheControl: '31536000' });
  if (error) throw new Error(error.message);
  return sb.storage.from('course-media').getPublicUrl(path).data.publicUrl;
}

// Light formatting so pasted / composer HTML is readable in code view.
function pretty(html) {
  return String(html || '')
    .replace(/>\s*(<(?:p|h[1-6]|div|ul|ol|li|figure|table|thead|tbody|tr|details|blockquote|hr|section|pre)\b)/gi, '>\n$1')
    .replace(/^\n+/, '');
}

export default async function pageEdit(root, { params, session }) {
  const pg = await q(sb.from('course_pages').select('*').eq('id', params.id).maybeSingle());
  if (!pg) throw new Error('Page not found.');
  const [course, chapters] = await Promise.all([
    q(sb.from('courses').select('id, title, created_by').eq('id', pg.course_id).single()),
    q(sb.from('course_chapters').select('id, title').eq('course_id', pg.course_id).order('sort_order')),
  ]);
  const canEdit = session.profile.role === 'admin' || course.created_by === session.user.id;
  const draftKey = `pp-draft:${pg.id}`;

  let html = pg.content || '';
  let mode = pg.editor === 'code' || needsSandbox(html) ? 'code' : 'composer';
  let dirty = false;
  let composer = null; let codeTa = null; let previewHandle = null;

  const status = h('span', { class: 'save-status muted small' }, 'All changes saved');
  const setDirty = (v) => {
    dirty = v;
    status.textContent = v ? '● Unsaved changes' : 'All changes saved ✓';
    status.classList.toggle('unsaved', v);
    if (v) try { localStorage.setItem(draftKey, JSON.stringify({ html: currentHtml(), at: Date.now(), base: pg.updated_at })); } catch { /* full */ }
  };
  const saveDraft = debounce(() => setDirty(true), 400);

  function currentHtml() {
    if (mode === 'composer' && composer) return composer.getHtml();
    if (mode === 'code' && codeTa) return codeTa.value;
    return html;
  }

  // ---------- Header ----------
  const titleIn = h('input', { class: 'title-input', value: pg.title, placeholder: 'Page title', oninput: () => setDirty(true) });
  const kindSel = select(kindOptions, pg.kind, { onchange: () => setDirty(true) });
  const minIn = h('input', { type: 'number', min: 1, max: 300, value: pg.minutes ?? '', placeholder: 'min', class: 'min-input', oninput: () => setDirty(true) });
  const chapSel = select(chapters.map((c) => ({ value: c.id, label: c.title })), pg.chapter_id, { onchange: () => setDirty(true) });
  const pubIn = h('input', { type: 'checkbox', checked: pg.published, onchange: () => setDirty(true) });
  const saveBtn = h('button', { class: 'btn', onclick: () => save() }, 'Save');

  async function save() {
    if (!canEdit) return;
    const content = currentHtml();
    html = content;
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    try {
      const row = await q(sb.from('course_pages').update({
        title: titleIn.value.trim() || 'Untitled page', kind: kindSel.value, minutes: minIn.value ? Number(minIn.value) : null,
        chapter_id: chapSel.value, published: pubIn.checked, content, editor: mode === 'code' ? 'code' : 'composer',
      }).eq('id', pg.id).select('updated_at').single());
      pg.updated_at = row.updated_at;
      localStorage.removeItem(draftKey);
      setDirty(false);
      toast('Page saved');
    } catch (e) { errorToast(e); } finally { saveBtn.disabled = false; saveBtn.textContent = 'Save'; }
  }

  const onKey = (e) => {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onLeave); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  };
  const onLeave = (e) => { if (root.isConnected && dirty) { e.preventDefault(); e.returnValue = ''; } };
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', onLeave);

  // ---------- Modes ----------
  const body = h('div', { class: 'editor-body' });
  const tabs = h('div', { class: 'tabs editor-tabs' });
  const modeNote = h('span', { class: 'mode-note small' });

  function drawTabs() {
    tabs.replaceChildren(
      ...[['composer', '✏️ Composer'], ['code', '</> Code'], ['preview', '👁 Preview']].map(([m, l]) => h('button', { class: `tab ${mode === m ? 'on' : ''}`, onclick: () => switchTo(m) }, l)),
      h('span', { class: 'tb-grow' }), modeNote);
    const sand = needsSandbox(currentHtml());
    modeNote.replaceChildren(sand
      ? h('span', { class: 'badge info', title: 'This page has its own code, so it runs in a safe sandbox. Its scripts cannot see student logins.' }, '🛡 Custom code: runs in a sandbox')
      : h('span', { class: 'badge good', title: 'Plain content: follows the universal style and theme.' }, '✓ Standard page'));
  }

  function switchTo(next) {
    if (next === mode) return;
    const cur = currentHtml();
    if (next === 'composer' && needsSandbox(cur)) {
      const m = modal('This page has custom code', h('div', { class: 'stack' },
        h('p', 'It contains scripts, <style> tags or a whole HTML document, so it can only be edited in Code view. The composer would remove that code.'),
        h('p', { class: 'muted small' }, 'Tip: put interactive pieces that need scripts on their own page, and keep notes pages in the composer.'),
        h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Stay in Code view'))));
      return;
    }
    html = cur;
    mode = next;
    draw();
  }

  function codeToolbar() {
    const snippets = {
      '': '＋ Insert snippet…', hero: '🌟 Title banner', tip: '💡 Key idea', exam: '🎯 Exam tip', warn: '⚠️ Common mistake', real: '🌍 Real life', fact: '🤯 Did you know?',
      formula: '∑ Formula card', example: '✍️ Worked example', quiz: '⚡ Quick check', poll: '📊 Poll', cards: '🃏 Flashcards', reveal: '👀 Reveal', cols: '▥ Two columns', table: '▦ Table', video: '▶️ YouTube', sim: '🧪 Simulation',
    };
    const sel = select(Object.entries(snippets).map(([value, label]) => ({ value, label })), '');
    sel.onchange = () => {
      const k = sel.value; sel.value = '';
      const map = { hero: () => B.hero(), tip: () => B.callout('tip'), exam: () => B.callout('exam'), warn: () => B.callout('warn'), real: () => B.callout('real'), fact: () => B.callout('fact'), formula: () => B.formula(), example: () => B.example(), quiz: () => B.quiz(), poll: () => B.poll(), cards: () => B.flashcards(), reveal: () => B.reveal(), cols: () => B.cols(), table: () => B.table() };
      if (k === 'video' || k === 'sim') {
        const url = h('input', { required: true, placeholder: 'https://…' });
        const f = h('form', { class: 'stack' }, field(k === 'video' ? 'YouTube link' : 'Simulation link', url), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
        const m = modal('Insert embed', f);
        f.onsubmit = (e) => { e.preventDefault(); const out = B.embed(url.value, { kind: k }); if (out) { m.close(); insertAtCursor(out.replace('<p><br></p>', '')); } };
        return;
      }
      if (map[k]) insertAtCursor(map[k]().replace(/<p><br><\/p>$/, ''));
    };
    const file = h('input', { type: 'file', accept: 'image/*,video/mp4,application/pdf', hidden: true });
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      try {
        toast('Uploading…');
        const url = await uploadCourseFile(course.id, f);
        insertAtCursor(f.type.startsWith('image/') ? B.image(url, { wrap: 'center', width: 70 }).replace('<p><br></p>', '')
          : f.type.startsWith('video/') ? `<div class="pp-embed"><video src="${url}" controls playsinline></video></div>` : `<a href="${url}">${B.esc(f.name)}</a>`);
      } catch (e) { errorToast(e); }
      file.value = '';
    };
    return h('div', { class: 'ctoolbar' }, sel, h('button', { class: 'tb', type: 'button', onclick: () => file.click() }, '⬆ Upload image / file'), file,
      h('span', { class: 'tb-grow' }),
      h('button', { class: 'tb', type: 'button', onclick: () => helpBox() }, '❓ How to paste a PowerPoint'));
  }

  function helpBox() {
    modal('Turning slides into a page', h('div', { class: 'stack' },
      h('ol', { class: 'steps' },
        h('li', 'Convert the slides to HTML outside the portal (for example an AI tool, or PowerPoint “Save as web page”).'),
        h('li', 'Open the .html file in a text editor, copy everything, and paste it here in Code view.'),
        h('li', 'Images in the HTML must be online links (https://…). Upload local images with “Upload image / file” and paste their link in.'),
        h('li', 'Scripts, styles and whole HTML documents are allowed. They run in a safe sandbox: they cannot see anyone’s login.')),
      h('p', { class: 'muted small' }, 'Use the classes pp-callout pp-tip, pp-formula, pp-quiz, etc. (see “Insert snippet”) to get the universal look and the interactive blocks.')), { wide: true });
  }

  function insertAtCursor(text) {
    const ta = codeTa; const s = ta.selectionStart; const e = ta.selectionEnd;
    ta.setRangeText(`\n${text}\n`, s, e, 'end'); ta.focus(); ta.dispatchEvent(new Event('input'));
  }

  function draw() {
    previewHandle?.destroy(); previewHandle = null;
    composer = null; codeTa = null;
    drawTabs();
    if (mode === 'composer') {
      composer = createComposer(html, { onChange: () => { saveDraft(); }, uploadImage: (f) => uploadCourseFile(course.id, f) });
      clear(body).append(composer.el);
    } else if (mode === 'code') {
      codeTa = h('textarea', { class: 'code-area', spellcheck: 'false', value: pretty(html), placeholder: 'Paste or write HTML here…' });
      const prev = h('div', { class: 'code-preview' });
      const render = () => {
        previewHandle?.destroy();
        previewHandle = renderContent(codeTa.value, { preview: true });
        prev.replaceChildren(previewHandle.el);
        drawTabs();
      };
      const later = debounce(render, 700);
      codeTa.addEventListener('input', () => { saveDraft(); later(); });
      codeTa.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') { e.preventDefault(); codeTa.setRangeText('  ', codeTa.selectionStart, codeTa.selectionEnd, 'end'); }
      });
      clear(body).append(codeToolbar(), h('div', { class: 'code-split' }, codeTa, h('div', { class: 'code-preview-wrap' }, h('div', { class: 'muted small code-preview-label' }, 'Live preview'), prev)));
      render();
    } else {
      previewHandle = renderContent(html, { preview: true });
      clear(body).append(h('div', { class: 'preview-pane' },
        h('header', { class: 'page-title' }, h('h1', titleIn.value)), previewHandle.el));
    }
  }

  // ---------- Draft restore ----------
  let draftBanner = null;
  try {
    const d = JSON.parse(localStorage.getItem(draftKey) || 'null');
    if (d && d.html !== html && d.html) {
      draftBanner = h('div', { class: 'note draft-note' }, `You have unsaved changes from ${new Date(d.at).toLocaleString()}. `,
        h('button', { class: 'btn small', onclick: () => { html = d.html; mode = needsSandbox(html) ? 'code' : mode; draftBanner.remove(); draw(); setDirty(true); } }, 'Restore them'), ' ',
        h('button', { class: 'btn small ghost', onclick: () => { localStorage.removeItem(draftKey); draftBanner.remove(); } }, 'Discard'));
    }
  } catch { /* ignore */ }

  clear(root).append(
    h('div', { class: 'editor-top' },
      h('a', { href: `#/staff/courses/${course.id}`, class: 'back-link' }, `← ${course.title}`),
      h('div', { class: 'editor-head' },
        titleIn,
        h('div', { class: 'editor-actions' }, status,
          h('a', { class: 'btn ghost', href: `#/staff/learn/page/${pg.id}`, onclick: (e) => { if (dirty && !confirm('You have unsaved changes. Open the preview anyway?')) e.preventDefault(); } }, '👁 Student view'),
          canEdit ? saveBtn : null)),
      h('div', { class: 'editor-meta' },
        h('label', 'Type ', kindSel), h('label', 'Chapter ', chapSel), h('label', '⏱ ', minIn, ' min'),
        h('label', { class: 'check inline' }, pubIn, ' Published'))),
    !canEdit ? h('div', { class: 'note' }, 'Read only: only the course creator and the admin can change this page.') : null,
    draftBanner, tabs, body);
  draw();
  if (!canEdit) saveBtn.disabled = true;
}
