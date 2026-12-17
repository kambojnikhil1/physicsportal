// Admin: universal course style. One place to set fonts, headings, images,
// callouts, etc. Changes apply to every course page (and, if chosen, the portal fonts).
import { h, clear, select, errorToast, toast, pageHead, confirmBox } from '../../ui.js';
import { FONTS, COLOR_OPTIONS, DEFAULT_STYLE, applyStyle, saveStyle, loadStyle } from '../../course/style.js';
import { renderContent } from '../../course/content.js';
import * as B from '../../course/blocks.js';

const DIAGRAM = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#0b1230"/><g stroke="#38bdf8" stroke-width="3" fill="none"><path d="M20 170 Q160 -40 300 170"/></g><circle cx="160" cy="65" r="10" fill="#fbbf24"/><g fill="#e7ecff" font-family="sans-serif" font-size="14"><text x="20" y="190">launch</text><text x="135" y="40">max height</text></g><path d="M160 80 v40" stroke="#fb7185" stroke-width="3"/><text x="168" y="115" fill="#fb7185" font-family="sans-serif" font-size="13">weight</text></svg>')}`;

const SAMPLE = `${B.hero('Projectile motion', 'Why does a basketball follow a curve?')}
<h2>The big idea</h2>
<figure class="pp-fig pp-img-right" style="width:42%"><img src="${DIAGRAM}" alt="Path of a projectile"><figcaption>Fig 1: the path is a parabola</figcaption></figure>
<p>A <span class="pp-key">projectile</span> is any object that moves only under the force of gravity once it is launched. Its horizontal velocity stays the same, while its vertical velocity changes at $9.8\\ \\text{m/s}^2$.</p>
<p>This is why the path curves: the object keeps moving sideways at a steady rate while gravity pulls it down faster and faster. Text wraps neatly around the image on the right.</p>
<h3>Key equations</h3>
${B.formula('s = ut + \\tfrac{1}{2}at^2', 's = displacement (m), u = initial velocity (m/s), a = acceleration (m/s²), t = time (s)')}
${B.callout('tip', 'Split the motion into horizontal and vertical parts and solve them separately.')}
${B.callout('exam', 'Always state the direction you take as positive.')}
${B.callout('warn', 'At the top of the path the velocity is not zero, only its vertical part is.')}
${B.example()}
<h2>Check yourself</h2>
${B.quiz({ question: 'At the highest point of its path, a projectile has…', options: ['zero velocity', 'zero acceleration', 'zero vertical velocity', 'zero horizontal velocity'], answer: 2, explain: 'Only the vertical velocity is zero; gravity still acts and the horizontal velocity is unchanged.' })}
${B.flashcards([['Projectile', 'Object moving under gravity alone'], ['Trajectory', 'The path a projectile follows']])}
<table><thead><tr><th>Quantity</th><th>Horizontal</th><th>Vertical</th></tr></thead><tbody><tr><td>Velocity</td><td>constant</td><td>changes</td></tr><tr><td>Acceleration</td><td>0</td><td>9.8 m/s² down</td></tr></tbody></table>`;

export default async function courseStyle(root) {
  const saved = { ...(await loadStyle()) };
  let draft = { ...saved };
  let isSaved = true;
  const preview = h('div', { class: 'style-preview' });
  const status = h('span', { class: 'muted small' }, 'Saved');

  const update = (patch) => {
    draft = { ...draft, ...patch };
    isSaved = false; status.textContent = '● Not saved yet (preview only)';
    applyStyle(draft);
    drawPreview();
  };
  const leave = () => {
    if (root.isConnected) return;
    window.removeEventListener('hashchange', leave);
    if (!isSaved) applyStyle(saved);
  };
  window.addEventListener('hashchange', leave);

  let handle = null;
  function drawPreview() { handle?.destroy(); handle = renderContent(SAMPLE, { preview: true }); preview.replaceChildren(handle.el); }

  // ---------- Controls ----------
  const fontSel = (key) => {
    const s = select(FONTS.map((f) => ({ value: f.name, label: `${f.name} · ${f.kind}` })), draft[key]);
    s.onchange = () => update({ [key]: s.value });
    return s;
  };
  const range = (key, min, max, step, unit = '') => {
    const out = h('span', { class: 'small muted' }, `${draft[key]}${unit}`);
    const r = h('input', { type: 'range', min, max, step, value: draft[key] });
    r.oninput = () => { out.textContent = `${r.value}${unit}`; update({ [key]: Number(r.value) }); };
    return h('div', { class: 'range-row' }, r, out);
  };
  const seg = (key, opts) => {
    const row = h('div', { class: 'seg' });
    const drawSeg = () => row.replaceChildren(...opts.map(([v, l]) => h('button', { type: 'button', class: `seg-btn ${draft[key] === v ? 'on' : ''}`, onclick: () => { update({ [key]: v }); drawSeg(); } }, l)));
    drawSeg();
    return row;
  };
  const check = (key, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!draft[key], onchange: (e) => update({ [key]: e.target.checked }) }), label);
  const colorCtl = (mode, custom) => {
    const pick = h('input', { type: 'color', value: draft[custom], class: 'color-pick', oninput: (e) => update({ [custom]: e.target.value }) });
    const s = select(COLOR_OPTIONS, draft[mode]);
    const sync = () => { pick.hidden = s.value !== 'custom'; };
    s.onchange = () => { update({ [mode]: s.value }); sync(); };
    sync();
    return h('div', { class: 'color-row' }, s, pick);
  };
  const row = (label, ctl, hint) => h('div', { class: 'style-row' }, h('div', { class: 'style-label' }, label, hint ? h('small', { class: 'hint' }, hint) : null), ctl);
  const group = (title, ...rows) => h('section', { class: 'style-group' }, h('h3', title), ...rows);

  function controls() {
    return h('div', { class: 'style-controls' },
      group('Fonts',
        row('Headings', fontSel('headingFont')),
        row('Body text', fontSel('bodyFont')),
        row('Text size', range('baseSize', 14, 22, 1, 'px')),
        row('Line spacing', range('lineHeight', 1.3, 2.1, 0.05)),
        row('Use these fonts everywhere', check('applyToPortal', 'Whole portal, not just course pages'))),
      group('Headings',
        row('Title (H1) size', range('h1Size', 1.6, 3.4, 0.05, 'em')), row('Title colour', colorCtl('h1Color', 'h1Custom')),
        row('Heading (H2) size', range('h2Size', 1.2, 2.4, 0.05, 'em')), row('Heading colour', colorCtl('h2Color', 'h2Custom')),
        row('Heading decoration', seg('h2Deco', [['none', 'None'], ['bar', 'Side bar'], ['underline', 'Underline'], ['glow', 'Glow']])),
        row('Subheading (H3) size', range('h3Size', 1, 1.8, 0.02, 'em')), row('Subheading colour', colorCtl('h3Color', 'h3Custom')),
        row('Subheading capitals', check('h3Upper', 'UPPERCASE subheadings'))),
      group('Layout & images',
        row('Page width', seg('width', [['narrow', 'Narrow'], ['medium', 'Medium'], ['wide', 'Wide']])),
        row('Image corners', range('imageRadius', 0, 28, 1, 'px')),
        row('Image effects', h('div', check('imageShadow', 'Soft shadow'), check('imageFrame', 'White card behind every image')), 'The white card helps black-line diagrams on the dark theme.')),
      group('Blocks',
        row('Callout boxes', seg('calloutStyle', [['glass', 'Glass'], ['solid', 'Solid'], ['bar', 'Side bar']])),
        row('Key terms', seg('keyTerm', [['highlight', 'Highlighter'], ['underline', 'Dotted'], ['pill', 'Pill']])),
        row('Tables', seg('tableStyle', [['striped', 'Striped'], ['lined', 'Lines'], ['boxed', 'Grid']]))));
  }

  const saveBtn = h('button', { class: 'btn', onclick: async () => {
    saveBtn.disabled = true;
    try { const v = await saveStyle(draft); Object.assign(saved, v); isSaved = true; status.textContent = 'Saved ✓ Applied to every course page'; toast('Course style saved for everyone'); } catch (e) { errorToast(e); } finally { saveBtn.disabled = false; }
  } }, 'Save for everyone');
  const resetBtn = h('button', { class: 'btn ghost', onclick: async () => {
    if (!(await confirmBox('Reset every style setting to the default?', { okText: 'Reset' }))) return;
    draft = { ...DEFAULT_STYLE }; update({}); drawAll();
  } }, 'Reset to default');

  function drawAll() {
    clear(root).append(
      pageHead('Course style', 'Set headings, fonts and blocks once. Every course page follows these rules automatically, for every student.', status, resetBtn, saveBtn),
      h('div', { class: 'style-layout' }, controls(), h('div', { class: 'style-preview-wrap' }, h('div', { class: 'muted small code-preview-label' }, 'Live preview (sample page)'), preview)));
    drawPreview();
  }
  drawAll();
}
