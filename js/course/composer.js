// Visual page composer (WYSIWYG). Edits "standard" pages: no scripts or
// <style> tags (those pages are edited in code view). The editing area uses
// the universal content style, so it looks like what students will see.
import { h, modal, field, select, toast, errorToast } from '../ui.js';
import { sanitize, renderMath } from './content.js';
import * as B from './blocks.js';
import { renderDiagrams, DIAGRAMS, DIAGRAM_LABELS } from './diagrams.js';
import { SIMS, simById } from '../../sims/catalog.js';

const BLOCK_SEL = 'figure, .pp-dia, .pp-embed, .pp-lab, .pp-task, .pp-quiz, .pp-poll, .pp-cards, .pp-callout, .pp-formula, .pp-example, details, table, .pp-cols, .pp-hero, hr, img';

export function createComposer(html, { onChange, uploadImage }) {
  const area = h('div', { class: 'pp-content composer-area', contenteditable: 'true', spellcheck: 'true' });
  const blockbar = h('div', { class: 'blockbar', hidden: true });
  let saved = null; let selected = null;

  // ---------- Selection ----------
  const inArea = (n) => n && (n === area || area.contains(n));
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && inArea(s.anchorNode)) { saved = s.getRangeAt(0).cloneRange(); syncState(); }
  });
  function restore() {
    area.focus({ preventScroll: true });
    const s = getSelection();
    if (saved && inArea(saved.startContainer)) { s.removeAllRanges(); s.addRange(saved); }
    else if (!s.rangeCount || !inArea(s.anchorNode)) { const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  }
  const changed = () => onChange?.();
  function exec(cmd, val = null) { restore(); document.execCommand(cmd, false, val); changed(); syncState(); }
  // Insert block HTML after the top-level element holding the caret (replaces an empty line).
  function insert(htmlStr) {
    if (!htmlStr) return;
    restore();
    const s = getSelection();
    let top = s.anchorNode;
    while (top && top.parentNode !== area) top = top.parentNode;
    const tpl = document.createElement('template');
    tpl.innerHTML = htmlStr;
    const nodes = [...tpl.content.childNodes];
    if (!top || top === area) area.append(tpl.content);
    else if (top.nodeType === 1 && top.matches('p') && !top.textContent.trim() && !top.querySelector('img,iframe')) top.replaceWith(tpl.content);
    else top.after(tpl.content);
    prepare();
    const last = nodes.reverse().find((n) => n.isConnected) || area.lastChild;
    const r = document.createRange();
    let after = last?.nextElementSibling;
    if (last && last.nodeType === 1 && last.matches('p') && !last.textContent.trim()) after = last;
    if (after && after.matches('p')) { r.setStart(after, 0); } else if (last) { r.setStartAfter(last); }
    r.collapse(true); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange();
    (nodes.find((n) => n.nodeType === 1) || last)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    changed();
  }

  // Editing helpers that are removed again when saving.
  function prepare() {
    area.querySelectorAll('.pp-embed, .pp-lab, .pp-dia, .pp-task').forEach((e) => e.setAttribute('contenteditable', 'false'));
    renderDiagrams(area);
    area.querySelectorAll('details').forEach((d) => { d.open = true; });
    area.querySelectorAll('.pp-quiz').forEach(markAnswer);
    // Always leave an empty line at the end so you can keep typing after a block.
    const lastEl = area.lastElementChild;
    if (!lastEl || !lastEl.matches('p') || lastEl.textContent.trim()) area.append(h('p', h('br')));
  }
  function markAnswer(quiz) {
    const a = parseInt(quiz.dataset.answer, 10) || 0;
    quiz.querySelectorAll('.pp-options > li').forEach((li, i) => li.classList.toggle('pp-is-answer', i === a));
  }

  function setHtml(s) {
    area.innerHTML = sanitize(s);
    if (!area.innerHTML.trim()) area.innerHTML = '<p><br></p>';
    prepare(); pick(null);
  }
  function getHtml() {
    const c = area.cloneNode(true);
    c.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'));
    c.querySelectorAll('.pp-dia').forEach((d) => { d.innerHTML = ''; });
    c.querySelectorAll('.pp-selected').forEach((e) => e.classList.remove('pp-selected'));
    c.querySelectorAll('.pp-is-answer').forEach((e) => e.classList.remove('pp-is-answer'));
    c.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
    c.querySelectorAll('[class=""]').forEach((e) => e.removeAttribute('class'));
    c.querySelectorAll('p').forEach((p) => { if (!p.textContent.trim() && !p.querySelector('img,iframe,video,br + br')) p.remove(); });
    return c.innerHTML.trim();
  }

  // ---------- Toolbar ----------
  const fmt = select([
    { value: 'p', label: 'Paragraph' }, { value: 'h1', label: 'Title (H1)' }, { value: 'h2', label: 'Heading (H2)' },
    { value: 'h3', label: 'Subheading (H3)' }, { value: 'h4', label: 'Small heading (H4)' }, { value: 'blockquote', label: 'Quote' }, { value: 'pre', label: 'Code' },
  ], 'p', { class: 'tb-format', title: 'Text style (set once in Course style)' });
  fmt.onchange = () => exec('formatBlock', fmt.value);

  const btn = (label, title, fn, cls = '') => h('button', { type: 'button', class: `tb ${cls}`, title, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  const stateBtns = {};
  const sb = (cmd, label, title) => (stateBtns[cmd] = btn(label, title, () => exec(cmd)));

  function syncState() {
    for (const [cmd, b] of Object.entries(stateBtns)) { try { b.classList.toggle('on', document.queryCommandState(cmd)); } catch { /* ignore */ } }
    try {
      const v = String(document.queryCommandValue('formatBlock') || 'p').toLowerCase().replace(/[<>]/g, '');
      fmt.value = ['h1', 'h2', 'h3', 'h4', 'blockquote', 'pre'].includes(v) ? v : 'p';
    } catch { /* ignore */ }
  }

  function linkDialog() {
    const url = h('input', { type: 'url', placeholder: 'https://…', required: true });
    const f = h('form', { class: 'stack' }, field('Link address', url), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Add link')));
    const m = modal('Add link', f);
    f.onsubmit = (e) => { e.preventDefault(); m.close(); exec('createLink', url.value.trim()); };
  }

  function keyTerm() {
    restore();
    const s = getSelection();
    const text = s.toString();
    if (text) document.execCommand('insertHTML', false, `<span class="pp-key">${B.esc(text)}</span>`);
    else document.execCommand('insertHTML', false, B.keyTerm());
    changed();
  }

  const toolbar = h('div', { class: 'ctoolbar' },
    fmt,
    h('span', { class: 'tb-sep' }),
    sb('bold', h('b', 'B'), 'Bold (Ctrl+B)'), sb('italic', h('i', 'I'), 'Italic (Ctrl+I)'), sb('underline', h('u', 'U'), 'Underline (Ctrl+U)'),
    sb('superscript', h('span', 'x', h('sup', '2')), 'Superscript (e.g. m/s²)'), sb('subscript', h('span', 'x', h('sub', '2')), 'Subscript (e.g. v₀)'),
    btn('🔑', 'Highlight as key term', keyTerm),
    h('span', { class: 'tb-sep' }),
    sb('insertUnorderedList', '•≡', 'Bullet list'), sb('insertOrderedList', '1≡', 'Numbered list'),
    btn('⟸', 'Align left', () => exec('justifyLeft')), btn('≡', 'Centre', () => exec('justifyCenter')),
    btn('🔗', 'Link', linkDialog), btn('⌫', 'Clear formatting', () => exec('removeFormat')),
    h('span', { class: 'tb-sep' }),
    btn('↶', 'Undo (Ctrl+Z)', () => exec('undo')), btn('↷', 'Redo (Ctrl+Y)', () => exec('redo')),
    h('span', { class: 'tb-grow' }),
    btn('＋ Insert', 'Insert images, videos, simulations, quizzes…', (e) => insertMenu(e.currentTarget), 'tb-insert'));

  // ---------- Insert menu ----------
  const ITEMS = [
    ['🖼️', 'Image', 'Upload or link; wrap text around it', imageDialog],
    ['▶️', 'YouTube video', 'Paste a YouTube link', () => embedDialog('video')],
    ['🚀', 'Portal simulator', 'Our own sims with missions and points', () => simDialog()],
    ['🧪', 'Simulation', 'PhET, GeoGebra, Desmos or any web page', () => embedDialog('sim')],
    ['💡', 'Key idea', 'Callout box', () => insert(B.callout('tip'))],
    ['🎯', 'Exam tip', 'Callout box', () => insert(B.callout('exam'))],
    ['⚠️', 'Common mistake', 'Callout box', () => insert(B.callout('warn'))],
    ['🌍', 'Real life', 'Callout box', () => insert(B.callout('real'))],
    ['🤯', 'Did you know?', 'Callout box', () => insert(B.callout('fact'))],
    ['📖', 'Definition', 'Callout box', () => insert(B.callout('def'))],
    ['📈', 'Interactive diagram', 'Live graph or diagram with sliders', diagramDialog],
    ['∑', 'Formula card', 'Equation with KaTeX', formulaDialog],
    ['✍️', 'Worked example', 'Numbered solution steps', () => insert(B.example())],
    ['⚡', 'Quick check', 'Multiple choice with instant feedback', () => quizDialog()],
    ['✍️', 'Written task', 'Exam-style answers: type, draw, photo or paper; you mark it', () => taskDialog()],
    ['📊', 'Class poll', 'Students vote, see live results', () => pollDialog()],
    ['🃏', 'Flashcards', 'Tap to flip', flashDialog],
    ['👀', 'Reveal answer', 'Click to show', () => insert(B.reveal('Show answer', 'The answer goes here.'))],
    ['🌟', 'Title banner', 'Big glowing chapter header', () => insert(B.hero('Chapter title'))],
    ['▥', 'Two columns', 'Side by side', () => insert(B.cols())],
    ['▦', 'Table', '3 × 3, edit in place', () => insert(B.table())],
    ['🔢', 'Steps', 'Numbered steps list', () => insert(B.steps())],
    ['➖', 'Divider', 'Glowing line', () => insert(B.divider())],
    ['</>', 'HTML snippet', 'Paste a bit of HTML (no scripts)', htmlDialog],
  ];
  function insertMenu(anchor) {
    document.querySelector('.insert-pop')?.remove();
    const pop = h('div', { class: 'insert-pop' }, ITEMS.map(([icon, label, desc, fn]) => h('button', {
      type: 'button', class: 'insert-item', onmousedown: (e) => e.preventDefault(),
      onclick: () => { pop.remove(); fn(); },
    }, h('span', { class: 'insert-icon' }, icon), h('span', h('strong', label), h('small', desc)))));
    const r = anchor.getBoundingClientRect();
    pop.style.top = `${r.bottom + 6 + scrollY}px`;
    pop.style.left = `${Math.max(8, Math.min(r.right - 560, innerWidth - 570)) + scrollX}px`;
    document.body.append(pop);
    const off = (e) => { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); document.removeEventListener('mousedown', off); } };
    setTimeout(() => document.addEventListener('mousedown', off), 0);
  }

  // ---------- Dialogs ----------
  function wrapPicker(value = 'center') {
    let v = value;
    const row = h('div', { class: 'seg' });
    const opts = [['left', '◧ Text right'], ['center', '▣ Centre'], ['right', '◨ Text left'], ['full', '▬ Full width']];
    const draw = () => row.replaceChildren(...opts.map(([k, l]) => h('button', { type: 'button', class: `seg-btn ${v === k ? 'on' : ''}`, onclick: () => { v = k; draw(); } }, l)));
    draw();
    return { el: row, get: () => v };
  }

  function imageDialog() {
    const file = h('input', { type: 'file', accept: 'image/*' });
    const url = h('input', { type: 'url', placeholder: 'https://… (image or GIF link)' });
    const alt = h('input', { placeholder: 'Describe the image (for screen readers)' });
    const cap = h('input', { placeholder: 'Optional caption, e.g. Fig 1: forces on a car' });
    const width = h('input', { type: 'range', min: 20, max: 100, value: 50 });
    const wl = h('span', { class: 'muted small' }, '50%');
    width.oninput = () => { wl.textContent = `${width.value}%`; };
    const wrap = wrapPicker('right');
    const err = h('div', { class: 'form-error' });
    const go = h('button', { class: 'btn' }, 'Insert image');
    const f = h('form', { class: 'stack' },
      field('Upload from your computer', file, 'PNG, JPG, GIF, SVG or WebP.'),
      field('…or paste an image link', url),
      field('Text wrapping', wrap.el),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Width ', wl), width),
      h('div', { class: 'grid-2' }, field('Alt text', alt), field('Caption', cap)),
      err, h('div', { class: 'actions' }, go));
    const m = modal('Insert image', f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      let src = url.value.trim();
      try {
        if (file.files[0]) { go.disabled = true; go.textContent = 'Uploading…'; src = await uploadImage(file.files[0]); }
        if (!/^https:\/\//.test(src)) throw new Error('Choose a file or paste an https:// link.');
        m.close();
        insert(B.image(src, { alt: alt.value, caption: cap.value, wrap: wrap.get(), width: Number(width.value) }));
      } catch (ex) { err.textContent = ex.message; go.disabled = false; go.textContent = 'Insert image'; }
    };
  }

  function embedDialog(kind) {
    const url = h('input', { required: true, placeholder: kind === 'video' ? 'https://www.youtube.com/watch?v=…' : 'https://phet.colorado.edu/en/simulations/…' });
    const label = h('input', { placeholder: kind === 'video' ? 'Optional, e.g. Watch: Newton’s first law' : 'Optional, e.g. Try it: change the angle' });
    const ratio = select([{ value: '', label: 'Widescreen 16:9' }, { value: '43', label: 'Classic 4:3' }, { value: 'tall', label: 'Square' }], kind === 'sim' ? '43' : '');
    const err = h('div', { class: 'form-error' });
    const f = h('form', { class: 'stack' },
      field(kind === 'video' ? 'YouTube link' : 'Simulation link or embed code', url,
        kind === 'video' ? 'Any YouTube link works (watch, share, shorts). Add &t=90 to start at 1:30.' : 'PhET, GeoGebra, Desmos, Google Slides, Vimeo or any page that allows embedding. You can also paste an <iframe> embed code.'),
      h('div', { class: 'grid-2' }, field('Label under it', label), field('Shape', ratio)),
      err, h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
    const m = modal(kind === 'video' ? 'Insert YouTube video' : 'Insert simulation', f);
    f.onsubmit = (e) => {
      e.preventDefault();
      const out = B.embed(url.value, { kind, ratio: ratio.value, label: label.value.trim() });
      if (!out) { err.textContent = 'Paste a link that starts with https://'; return; }
      m.close(); insert(out);
    };
  }

  // Built-in simulator: choose the sim, its starting values and which missions to show.
  function simDialog(existing) {
    let cur = existing ? { sim: existing.dataset.sim, preset: (() => { try { return JSON.parse(existing.dataset.preset || '{}'); } catch { return {}; } })(), missions: (existing.dataset.missions || '').split(',').filter(Boolean) }
      : { sim: SIMS[0].id, preset: {}, missions: [] };
    const pickSim = select(SIMS.map((x) => ({ value: x.id, label: `${x.icon} ${x.title} · ${x.chapter}` })), cur.sim);
    const body = h('div', { class: 'stack' });
    const err = h('div', { class: 'form-error' });
    let inputs = {}; let boxes = [];
    function draw() {
      const sim = simById(pickSim.value) || SIMS[0];
      inputs = {}; boxes = [];
      const allOn = !cur.missions.length || cur.sim !== sim.id;
      body.replaceChildren(
        h('p', { class: 'muted small' }, sim.blurb),
        h('div', { class: 'grid-2' }, sim.params.map((p) => {
          const v = cur.sim === sim.id && cur.preset[p.key] !== undefined ? String(cur.preset[p.key]) : '';
          const input = p.type === 'select'
            ? select([{ value: '', label: 'Default' }, ...p.options.map(([value, label]) => ({ value, label }))], v)
            : h('input', { type: 'number', min: p.min, max: p.max, step: p.step, value: v, placeholder: `Default ${p.placeholder ?? ''}`.trim() });
          inputs[p.key] = { p, input };
          return field(p.label, input);
        })),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Missions students see (each earns points once)'),
          h('div', { class: 'stack', style: { gap: '.3rem' } }, sim.missions.map((m) => {
            const cb = h('input', { type: 'checkbox', checked: allOn || cur.missions.includes(m.id) });
            boxes.push([m.id, cb]);
            return h('label', { class: 'check' }, cb, ` ${m.title} `, h('span', { class: 'muted small' }, `${m.points} pts`));
          }))));
    }
    pickSim.onchange = draw; draw();
    const f = h('form', { class: 'stack' }, field('Simulator', pickSim), body, err,
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, existing ? 'Update' : 'Insert')));
    const m = modal(existing ? 'Simulator settings' : 'Insert a portal simulator', f);
    f.onsubmit = (e) => {
      e.preventDefault();
      const sim = simById(pickSim.value);
      const preset = {};
      for (const [k, { p, input }] of Object.entries(inputs)) {
        const raw = String(input.value).trim(); if (!raw) continue;
        if (p.type === 'number') {
          const n = Number(raw);
          if (!Number.isFinite(n) || n < p.min || n > p.max) { err.textContent = `${p.label}: use a number from ${p.min} to ${p.max}.`; return; }
          preset[k] = n;
        } else preset[k] = raw;
      }
      const chosen = boxes.filter(([, cb]) => cb.checked).map(([id]) => id);
      const out = B.lab(sim, { preset, missions: chosen.length === sim.missions.length ? [] : chosen });
      m.close();
      if (existing) { existing.outerHTML = out.replace(/<p><br><\/p>$/, ''); prepare(); changed(); pick(null); } else insert(out);
    };
  }

  function formulaDialog() {
    const tex = h('input', { value: 'E_k = \\frac{1}{2}mv^2', required: true });
    const note = h('input', { value: 'E_k = kinetic energy (J), m = mass (kg), v = speed (m/s)' });
    const prev = h('div', { class: 'formula-prev' });
    const draw = () => { prev.textContent = `$$${tex.value}$$`; renderMath(prev); };
    tex.oninput = draw; draw();
    const f = h('form', { class: 'stack' }, field('Equation (LaTeX)', tex, 'Examples: F = ma   \\frac{a}{b}   v^2   \\Delta   \\lambda   \\times 10^{3}'), prev, field('What each symbol means', note),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
    const m = modal('Formula card', f);
    f.onsubmit = (e) => { e.preventDefault(); m.close(); insert(B.formula(B.esc(tex.value), B.esc(note.value))); };
  }

  function optionRows(values, correct) {
    const box = h('div', { class: 'opt-rows' });
    const add = (v = '', isRight = false) => {
      const row = h('div', { class: 'opt-row' },
        correct !== undefined ? h('input', { type: 'radio', name: 'right', checked: isRight, title: 'Correct answer' }) : null,
        h('input', { value: v, placeholder: 'Option' }),
        h('button', { type: 'button', class: 'icon-btn', onclick: () => row.remove() }, '✕'));
      box.append(row);
    };
    values.forEach((v, i) => add(v, i === correct));
    return { el: h('div', box, h('button', { type: 'button', class: 'link', onclick: () => add() }, '+ Add option')),
      values: () => [...box.querySelectorAll('.opt-row')].map((r) => ({ text: r.querySelector('input:not([type=radio])').value.trim(), right: r.querySelector('input[type=radio]')?.checked })).filter((o) => o.text) };
  }

  function quizDialog(existing) {
    const d = existing ? {
      question: existing.querySelector('.pp-q')?.textContent || '',
      options: [...existing.querySelectorAll('.pp-options > li')].map((li) => li.textContent),
      answer: parseInt(existing.dataset.answer, 10) || 0,
      explain: existing.querySelector('.pp-explain')?.textContent || '',
    } : { question: '', options: ['', '', '', ''], answer: 0, explain: '' };
    const qn = h('textarea', { rows: 2, value: d.question, required: true, placeholder: 'e.g. A ball is thrown upwards. At the top, its acceleration is…' });
    const opts = optionRows(d.options, d.answer);
    const ex = h('textarea', { rows: 2, value: d.explain, placeholder: 'Shown after answering: why the right answer is right' });
    const err = h('div', { class: 'form-error' });
    const f = h('form', { class: 'stack' }, field('Question', qn, 'You can use maths like $v = u + at$.'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Options (tick the correct one)'), opts.el),
      field('Explanation', ex), err, h('div', { class: 'actions' }, h('button', { class: 'btn' }, existing ? 'Update' : 'Insert')));
    const m = modal(existing ? 'Edit quick check' : 'Quick check', f, { wide: false });
    f.onsubmit = (e) => {
      e.preventDefault();
      const o = opts.values();
      if (o.length < 2) { err.textContent = 'Add at least two options.'; return; }
      const answer = Math.max(0, o.findIndex((x) => x.right));
      const out = B.quiz({ question: qn.value.trim(), options: o.map((x) => x.text), answer, explain: ex.value.trim() });
      m.close();
      if (existing) { existing.outerHTML = out.replace(/<p><br><\/p>$/, ''); prepare(); changed(); pick(null); } else insert(out);
    };
  }

  function pollDialog(existing) {
    const d = existing ? { question: existing.querySelector('.pp-q')?.textContent, options: [...existing.querySelectorAll('.pp-options > li')].map((li) => li.textContent.replace(/^\d+%/, '')) }
      : { question: 'How confident do you feel about this topic?', options: ['😎 I could teach it', '🙂 Mostly fine', '🤔 A bit unsure', '😵 Lost'] };
    const qn = h('input', { value: d.question, required: true });
    const opts = optionRows(d.options);
    const f = h('form', { class: 'stack' }, field('Question', qn), h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Choices'), opts.el),
      h('p', { class: 'muted small' }, 'Students see the class results after voting. Votes are anonymous to students; staff can see totals.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, existing ? 'Update' : 'Insert')));
    const m = modal('Class poll', f);
    f.onsubmit = (e) => {
      e.preventDefault();
      const o = opts.values().map((x) => x.text);
      if (o.length < 2) return;
      m.close();
      if (existing) {
        existing.querySelector('.pp-q').textContent = qn.value.trim();
        existing.querySelector('.pp-options').innerHTML = o.map((x) => `<li>${B.esc(x)}</li>`).join('');
        changed();
      } else insert(B.poll({ question: qn.value.trim(), options: o }));
    };
  }

  function flashDialog() {
    const ta = h('textarea', { rows: 6, value: 'Speed | Distance travelled per unit time\nVelocity | Speed in a given direction\nAcceleration | Change in velocity per unit time' });
    const f = h('form', { class: 'stack' }, field('One card per line: front | back', ta), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
    const m = modal('Flashcards', f);
    f.onsubmit = (e) => {
      e.preventDefault();
      const cards = ta.value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((c) => c[0]);
      m.close(); insert(B.flashcards(cards.map((c) => [c[0], c[1] || ''])));
    };
  }

  function taskDialog(existing) {
    const title = h('input', { value: existing?.dataset.title || 'Your answers', required: true });
    const marks = h('input', { type: 'number', min: 1, max: 500, value: existing?.dataset.marks || '', placeholder: 'e.g. 16' });
    const f = h('form', { class: 'stack' }, field('Heading on the answer box', title), field('Total marks', marks, 'Optional. You can also set it when marking.'),
      h('p', { class: 'muted small' }, 'Students type (with a drawing pad), upload photos of handwritten work, or say they handed it in on paper. You mark it under Written work.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, existing ? 'Update' : 'Insert')));
    const m = modal('Written task', f);
    f.onsubmit = (e) => {
      e.preventDefault(); m.close();
      if (existing) {
        const out = B.writtenTask({ title: title.value.trim(), marks: marks.value, key: existing.dataset.task || 'main' }).replace(/<p><br><\/p>$/, '');
        existing.outerHTML = out; prepare(); changed(); pick(null);
      } else insert(B.writtenTask({ title: title.value.trim(), marks: marks.value }));
    };
  }

  function diagramDialog() {
    const kind = select(DIAGRAMS.map((d) => ({ value: d, label: DIAGRAM_LABELS[d] || d })), DIAGRAMS[0]);
    const title = h('input', { placeholder: 'Title shown above it (optional)' });
    const f = h('form', { class: 'stack' }, field('Diagram', kind), field('Title', title), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
    const m = modal('Interactive diagram', f);
    f.onsubmit = (e) => {
      e.preventDefault(); m.close();
      insert(`<div class="pp-dia" data-dia="${B.esc(kind.value)}"${title.value.trim() ? ` data-title="${B.esc(title.value.trim())}"` : ''}></div><p><br></p>`);
    };
  }

  function htmlDialog() {
    const ta = h('textarea', { rows: 8, class: 'mono', placeholder: '<p>Your HTML…</p>' });
    const f = h('form', { class: 'stack' }, field('HTML', ta, 'Scripts and <style> are removed here. For pages with their own code, use Code view.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Insert')));
    const m = modal('Insert HTML', f, { wide: true });
    f.onsubmit = (e) => { e.preventDefault(); m.close(); insert(sanitize(ta.value)); };
  }

  // ---------- Selected block toolbar ----------
  function pick(el) {
    area.querySelectorAll('.pp-selected').forEach((x) => x.classList.remove('pp-selected'));
    selected = el;
    if (!el) { blockbar.hidden = true; return; }
    el.classList.add('pp-selected');
    drawBlockbar();
  }

  function topBlock(el) {
    if (el.tagName === 'IMG' && !el.closest('figure')) return el;
    return el.closest('figure, .pp-dia, .pp-embed, .pp-lab, .pp-quiz, .pp-poll, .pp-cards, .pp-callout, .pp-formula, .pp-example, details, table, .pp-cols, .pp-hero');
  }

  function move(dir) {
    const el = selected; if (!el) return;
    const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
    if (!sib) return;
    if (dir < 0) sib.before(el); else sib.after(el);
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    changed();
  }

  function drawBlockbar() {
    const el = selected;
    const kids = [];
    const label = el.matches('figure, img') ? '🖼️ Image' : el.matches('.pp-dia') ? '📈 Diagram' : el.matches('.pp-lab') ? '🚀 Simulator' : el.matches('.pp-embed') ? (el.matches('.pp-video') ? '▶️ Video' : '🧪 Embed')
      : el.matches('.pp-quiz') ? '⚡ Quick check' : el.matches('.pp-poll') ? '📊 Poll' : el.matches('.pp-callout') ? '💬 Callout'
        : el.matches('table') ? '▦ Table' : el.matches('details') ? '👀 Reveal' : el.matches('.pp-cards') ? '🃏 Flashcards' : '▣ Block';
    kids.push(h('strong', { class: 'bb-label' }, label));

    if (el.matches('figure, img')) {
      const fig = el.matches('figure') ? el : null;
      const target = fig || el;
      const cur = ['left', 'right', 'center', 'full'].find((k) => target.classList.contains(`pp-img-${k}`)) || 'center';
      const setWrap = (k) => {
        ['left', 'right', 'center', 'full'].forEach((x) => target.classList.remove(`pp-img-${x}`));
        target.classList.add(`pp-img-${k}`);
        if (k === 'full') target.style.width = '100%';
        target.classList.add('pp-fig'); changed(); drawBlockbar();
      };
      kids.push(h('div', { class: 'seg' }, [['left', '◧', 'Image left, text wraps on the right'], ['center', '▣', 'Centre, no wrap'], ['right', '◨', 'Image right, text wraps on the left'], ['full', '▬', 'Full width']].map(([k, icon, t]) =>
        h('button', { type: 'button', class: `seg-btn ${cur === k ? 'on' : ''}`, title: t, onclick: () => setWrap(k) }, icon))));
      const w = parseInt(target.style.width, 10) || 100;
      const range = h('input', { type: 'range', min: 15, max: 100, value: w, title: 'Width', class: 'bb-range' });
      const wl = h('span', { class: 'small muted' }, `${w}%`);
      range.oninput = () => { target.style.width = `${range.value}%`; wl.textContent = `${range.value}%`; changed(); };
      kids.push(h('label', { class: 'bb-width' }, 'Width', range, wl));
      if (fig) {
        const hasCap = !!fig.querySelector('figcaption');
        kids.push(h('button', { type: 'button', class: 'tb', title: 'Caption', onclick: () => {
          if (hasCap) fig.querySelector('figcaption').remove(); else fig.append(h('figcaption', 'Caption'));
          changed(); drawBlockbar();
        } }, hasCap ? 'Remove caption' : '+ Caption'));
        kids.push(h('button', { type: 'button', class: `tb ${fig.classList.contains('pp-img-frame') ? 'on' : ''}`, title: 'White card behind the image (good for diagrams on dark theme)', onclick: () => { fig.classList.toggle('pp-img-frame'); changed(); drawBlockbar(); } }, '⬜ Frame'));
      }
      const img = el.matches('img') ? el : el.querySelector('img');
      kids.push(h('button', { type: 'button', class: 'tb', title: 'Alt text', onclick: () => {
        const input = h('input', { value: img?.alt || '' });
        const f = h('form', { class: 'stack' }, field('Describe the image', input), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save')));
        const m = modal('Alt text', f);
        f.onsubmit = (e) => { e.preventDefault(); img.alt = input.value; m.close(); changed(); };
      } }, 'Alt'));
    }
    if (el.matches('.pp-embed')) {
      const cur = el.classList.contains('pp-ratio-43') ? '43' : el.classList.contains('pp-ratio-tall') ? 'tall' : '';
      kids.push(h('div', { class: 'seg' }, [['', '16:9'], ['43', '4:3'], ['tall', '1:1']].map(([k, t]) => h('button', { type: 'button', class: `seg-btn ${cur === k ? 'on' : ''}`, onclick: () => {
        el.classList.remove('pp-ratio-43', 'pp-ratio-tall'); if (k) el.classList.add(`pp-ratio-${k}`); changed(); drawBlockbar();
      } }, t))));
      const w = parseInt(el.style.width, 10) || 100;
      kids.push(h('div', { class: 'seg' }, [100, 75, 50].map((p) => h('button', { type: 'button', class: `seg-btn ${w === p ? 'on' : ''}`, onclick: () => { el.style.width = p === 100 ? '' : `${p}%`; changed(); drawBlockbar(); } }, `${p}%`))));
      const src = el.querySelector('iframe')?.getAttribute('src');
      if (src) kids.push(h('a', { class: 'tb', href: src, target: '_blank', rel: 'noopener' }, 'Open ↗'));
    }
    if (el.matches('.pp-quiz')) {
      const opts = [...el.querySelectorAll('.pp-options > li')];
      const a = parseInt(el.dataset.answer, 10) || 0;
      kids.push(h('span', { class: 'small' }, 'Correct:'), h('div', { class: 'seg' }, opts.map((_, i) => h('button', { type: 'button', class: `seg-btn ${a === i ? 'on' : ''}`, onclick: () => { el.dataset.answer = String(i); markAnswer(el); changed(); drawBlockbar(); } }, String.fromCharCode(65 + i)))));
      kids.push(h('button', { type: 'button', class: 'tb', onclick: () => quizDialog(el) }, '✏️ Edit'));
    }
    if (el.matches('.pp-task')) kids.push(h('button', { type: 'button', class: 'tb', onclick: () => taskDialog(el) }, '✏️ Settings'));
    if (el.matches('.pp-lab')) kids.push(h('button', { type: 'button', class: 'tb', onclick: () => simDialog(el) }, '✏️ Settings'));
    if (el.matches('.pp-poll')) kids.push(h('button', { type: 'button', class: 'tb', onclick: () => pollDialog(el) }, '✏️ Edit'));
    if (el.matches('.pp-callout')) {
      const cur = Object.keys(B.CALLOUTS).find((k) => el.classList.contains(`pp-${k}`)) || 'tip';
      const s = select(Object.entries(B.CALLOUTS).map(([k, c]) => ({ value: k, label: `${c.icon} ${c.title}` })), cur, { class: 'bb-select' });
      s.onchange = () => {
        Object.keys(B.CALLOUTS).forEach((k) => el.classList.remove(`pp-${k}`));
        el.classList.add(`pp-${s.value}`);
        const t = el.querySelector('.pp-callout-title'); const c = B.CALLOUTS[s.value];
        if (t && Object.values(B.CALLOUTS).some((x) => t.textContent.trim() === `${x.icon} ${x.title}`)) t.textContent = `${c.icon} ${c.title}`;
        changed();
      };
      kids.push(s);
    }
    if (el.matches('table')) {
      kids.push(h('button', { type: 'button', class: 'tb', onclick: () => {
        const tb = el.tBodies[0] || el; const last = tb.rows[tb.rows.length - 1];
        const row = last ? last.cloneNode(true) : h('tr'); row.querySelectorAll('td,th').forEach((c) => { c.textContent = '…'; }); tb.append(row); changed();
      } }, '+ Row'));
      kids.push(h('button', { type: 'button', class: 'tb', onclick: () => {
        [...el.rows].forEach((r, i) => r.append(h(i === 0 && el.tHead ? 'th' : 'td', '…'))); changed();
      } }, '+ Column'));
    }
    kids.push(h('span', { class: 'tb-grow' }),
      h('button', { type: 'button', class: 'tb', title: 'Move up', onclick: () => move(-1) }, '↑'),
      h('button', { type: 'button', class: 'tb', title: 'Move down', onclick: () => move(1) }, '↓'),
      h('button', { type: 'button', class: 'tb danger', title: 'Delete block', onclick: () => { el.remove(); pick(null); changed(); } }, '🗑 Delete'),
      h('button', { type: 'button', class: 'tb', title: 'Done', onclick: () => pick(null) }, '✕'));
    blockbar.replaceChildren(...kids);
    blockbar.hidden = false;
  }

  area.addEventListener('click', (e) => {
    const b = topBlock(e.target);
    if (b && (b !== selected)) pick(b);
    else if (!b) pick(null);
  });
  area.addEventListener('input', () => { changed(); });
  area.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected && selected.matches('.pp-embed, figure, img') && getSelection().isCollapsed && !selected.contains(getSelection().anchorNode)) {
      e.preventDefault(); selected.remove(); pick(null); changed();
    }
  });

  // ---------- Paste & drop ----------
  async function uploadAndInsert(file) {
    try { toast('Uploading image…'); const src = await uploadImage(file); insert(B.image(src, { wrap: 'center', width: 70 })); } catch (e) { errorToast(e); }
  }
  area.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    const img = [...(cd?.files || [])].find((f) => f.type.startsWith('image/'));
    if (img) { e.preventDefault(); uploadAndInsert(img); return; }
    const html = cd?.getData('text/html');
    if (html) {
      e.preventDefault();
      // Keep structure, drop Word/PowerPoint styling so the universal style applies.
      const tmp = document.createElement('div');
      tmp.innerHTML = sanitize(html.replace(/<!--[\s\S]*?-->/g, ''));
      tmp.querySelectorAll('*').forEach((n) => {
        n.removeAttribute('style'); n.removeAttribute('id'); n.removeAttribute('lang');
        const cls = [...n.classList].filter((c) => c.startsWith('pp-'));
        if (cls.length) n.className = cls.join(' '); else n.removeAttribute('class');
      });
      tmp.querySelectorAll('span, font, o\\:p').forEach((n) => { if (!n.attributes.length) n.replaceWith(...n.childNodes); });
      insert(tmp.innerHTML);
    }
  });
  area.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (!f) return;
    e.preventDefault();
    const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (r) { saved = r; }
    uploadAndInsert(f);
  });

  setHtml(html);
  const el = h('div', { class: 'composer' }, toolbar, blockbar, h('div', { class: 'composer-page' }, area),
    h('p', { class: 'muted small composer-hint' }, 'Tip: type maths between $ signs, e.g. $F = ma$ or $$E = mc^2$$. It shows as a formula for students. Paste a screenshot to upload it. Headings follow the universal Course style.'));
  return { el, getHtml, setHtml, focus: () => area.focus() };
}
