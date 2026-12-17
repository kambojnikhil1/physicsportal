// Ready-made content blocks (HTML snippets) used by the composer's Insert
// menu, the code view's snippet menu and the page templates.
import { youTubeId } from './content.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CALLOUTS = {
  tip: { icon: '💡', title: 'Key idea' },
  exam: { icon: '🎯', title: 'Exam tip' },
  warn: { icon: '⚠️', title: 'Common mistake' },
  real: { icon: '🌍', title: 'Physics in real life' },
  fact: { icon: '🤯', title: 'Did you know?' },
  def: { icon: '📖', title: 'Definition' },
};

export function callout(kind = 'tip', body = 'Write the idea here.') {
  const c = CALLOUTS[kind] || CALLOUTS.tip;
  return `<div class="pp-callout pp-${kind}"><p class="pp-callout-title">${c.icon} ${c.title}</p><p>${body}</p></div><p><br></p>`;
}

export const formula = (tex = 'v = \\frac{s}{t}', note = 'v = speed (m/s), s = distance (m), t = time (s)') =>
  `<div class="pp-formula"><p>$$${tex}$$</p><small>${note}</small></div><p><br></p>`;

export const example = () => `<div class="pp-example"><p class="pp-example-title">✍️ Worked example</p><p>A car travels 120 m in 8 s. Find its average speed.</p><ol class="pp-steps"><li>Write the equation: $v = s / t$</li><li>Substitute: $v = 120 / 8$</li><li>Answer with units: $v = 15$ m/s</li></ol></div><p><br></p>`;

export const steps = () => '<ol class="pp-steps"><li>First step</li><li>Second step</li><li>Third step</li></ol><p><br></p>';

export function quiz({ question = 'Which quantity is a vector?', options = ['Speed', 'Velocity', 'Mass', 'Time'], answer = 1, explain = 'Velocity has both size and direction.' } = {}) {
  return `<div class="pp-quiz" data-answer="${Number(answer) || 0}"><p class="pp-q">${esc(question)}</p><ol class="pp-options">${options.map((o) => `<li>${esc(o)}</li>`).join('')}</ol>${explain ? `<p class="pp-explain">${esc(explain)}</p>` : ''}</div><p><br></p>`;
}

export function poll({ question = 'How confident do you feel about this topic?', options = ['😎 I could teach it', '🙂 Mostly fine', '🤔 A bit unsure', '😵 Lost'] } = {}) {
  const key = `poll-${Math.random().toString(36).slice(2, 8)}`;
  return `<div class="pp-poll" data-poll="${key}"><p class="pp-q">${esc(question)}</p><ol class="pp-options">${options.map((o) => `<li>${esc(o)}</li>`).join('')}</ol></div><p><br></p>`;
}

export function flashcards(cards = [['Speed', 'Distance travelled per unit time', ['Scalar: no direction', 'speed = distance / time, in m/s']], ['Velocity', 'Speed in a given direction', ['Vector: has direction', 'Can change even when speed is constant (going round a bend)']], ['Acceleration', 'Change in velocity per unit time', ['a = Δv / t, in m/s²', 'Negative acceleration is deceleration']]]) {
  const more = (d) => (d && d.length ? `<ul class="pp-more">${d.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `<div class="pp-cards">${cards.map(([f, b, d]) => `<div class="pp-flip"><div class="pp-flip-inner"><div class="pp-front"><p>${esc(f)}</p></div><div class="pp-back"><p>${esc(b)}</p>${more(d)}</div></div></div>`).join('')}</div><p><br></p>`;
}

export const reveal = (q = 'Show answer', a = 'The answer goes here.') => `<details class="pp-reveal"><summary>${esc(q)}</summary><p>${esc(a)}</p></details><p><br></p>`;

export const cols = () => '<div class="pp-cols"><div><h3>Left</h3><p>Text in the left column.</p></div><div><h3>Right</h3><p>Text in the right column.</p></div></div><p><br></p>';

export const table = (r = 3, c = 3) => `<table><thead><tr>${Array.from({ length: c }, (_, i) => `<th>Heading ${i + 1}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: r - 1 }, () => `<tr>${Array.from({ length: c }, () => '<td>…</td>').join('')}</tr>`).join('')}</tbody></table><p><br></p>`;

export const divider = () => '<hr><p><br></p>';

export const hero = (title = 'Chapter title', sub = 'One line that makes students curious.') =>
  `<div class="pp-hero"><span class="pp-badge">New topic</span><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><p><br></p>`;

export function image(url, { alt = '', caption = '', wrap = 'center', width = 60 } = {}) {
  const w = wrap === 'full' ? 100 : width;
  return `<figure class="pp-fig pp-img-${wrap}" style="width:${w}%"><img src="${esc(url)}" alt="${esc(alt)}">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>${wrap === 'center' || wrap === 'full' ? '<p><br></p>' : ''}`;
}

// Turn a pasted link or embed code into an embeddable https URL.
export function embedUrl(input) {
  let s = String(input || '').trim();
  const m = s.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  if (m) s = m[1];
  if (!/^https:\/\//i.test(s)) return null;
  const yt = youTubeId(s);
  if (yt) {
    const t = s.match(/[?&](?:t|start)=(\d+)/);
    return `https://www.youtube-nocookie.com/embed/${yt}?rel=0${t ? `&start=${t[1]}` : ''}`;
  }
  let x;
  if ((x = s.match(/phet\.colorado\.edu\/[a-z_-]+\/simulations?\/([\w-]+)/i)) && !/\/sims\//.test(s)) return `https://phet.colorado.edu/sims/html/${x[1]}/latest/${x[1]}_all.html`;
  if ((x = s.match(/geogebra\.org\/(?:m|classic|calculator)\/(\w+)/i))) return `https://www.geogebra.org/material/iframe/id/${x[1]}`;
  if ((x = s.match(/vimeo\.com\/(\d+)/i)) && !/player\.vimeo/.test(s)) return `https://player.vimeo.com/video/${x[1]}`;
  if (/desmos\.com\/calculator\/\w+/i.test(s) && !/embed/.test(s)) return `${s.split('?')[0]}?embed`;
  if (/docs\.google\.com\/presentation\/d\//.test(s)) return s.replace(/\/(edit|pub|view)(\?.*)?$/, '/embed');
  return s;
}

export function embed(url, { kind = 'sim', ratio = '' , label = '' } = {}) {
  const src = embedUrl(url);
  if (!src) return null;
  const isVideo = /youtube|vimeo/.test(src);
  const cls = ['pp-embed', isVideo ? 'pp-video' : kind === 'sim' ? 'pp-sim' : '', ratio ? `pp-ratio-${ratio}` : ''].filter(Boolean).join(' ');
  return `<div class="${cls}"><iframe src="${esc(src)}" allowfullscreen loading="lazy"></iframe></div>${label ? `<p class="pp-embed-label">${esc(label)}</p>` : ''}<p><br></p>`;
}

// A built-in portal simulator (sims/<id>.html); content.js/widgets.js turn it into a live frame.
export function lab(sim, { preset = {}, missions = [] } = {}) {
  const p = Object.keys(preset).length ? ` data-preset="${esc(JSON.stringify(preset))}"` : '';
  const m = missions.length ? ` data-missions="${esc(missions.join(','))}"` : '';
  return `<div class="pp-lab" data-sim="${esc(sim.id)}" data-title="${esc(sim.title)}"${p}${m}><p>${esc(sim.icon)} ${esc(sim.title)}<small>Interactive simulator · opens here for students</small></p></div><p><br></p>`;
}

// A written (exam-style) task: students type/draw, upload photos, or hand in on paper; teachers mark it.
// content.js turns it into the live submission box (js/course/written.js).
export function writtenTask({ title = 'Your answers', marks = '', key = '' } = {}) {
  const k = key || `task-${Math.random().toString(36).slice(2, 8)}`;
  const m = Number(marks) > 0 ? ` data-marks="${Number(marks)}"` : '';
  return `<div class="pp-task" data-task="${esc(k)}"${m} data-title="${esc(title)}"><p>✍️ ${esc(title)}${Number(marks) > 0 ? ` · ${Number(marks)} marks` : ''}<small>Written task · students type, draw or upload photos here</small></p></div><p><br></p>`;
}

export const keyTerm = (t = 'key term') => `<span class="pp-key">${esc(t)}</span>&nbsp;`;

// ---------- Page templates --------------------------------------------------
const clean = (html) => html.replace(/<p><br><\/p>/g, '');
export const TEMPLATES = {
  blank: { label: 'Blank page', html: () => '<h2>Heading</h2><p>Start writing…</p>' },
  notes: {
    label: 'Notes page (starter layout)',
    html: (title) => clean(`${hero(title, 'What will we discover today?')}<h2>Learning objectives</h2><ul><li>Define …</li><li>Use the equation …</li><li>Describe …</li></ul><h2>The big idea</h2><p>Explain the idea in simple words. Highlight each ${keyTerm('key term')}as it appears.</p>${callout('tip', 'Summarise the idea in one sentence.')}${formula()}${example()}${callout('exam', 'What examiners look for here.')}<h2>Check your understanding</h2>${quiz()}${reveal('Why is speed a scalar?', 'Speed has size (magnitude) only, no direction.')}`),
  },
  showcase: {
    label: 'Showcase of every block (to learn from)',
    html: (title) => clean(`${hero(title, 'Every block you can use, in one page. Delete what you do not need.')}<h2>Callouts</h2>${Object.keys(CALLOUTS).map((k) => callout(k, 'Short, punchy text works best.')).join('')}<h2>Formula card</h2>${formula('F = ma', 'F = resultant force (N), m = mass (kg), a = acceleration (m/s²)')}<h2>Worked example</h2>${example()}<h2>Flashcards</h2>${flashcards()}<h2>Quick check</h2>${quiz()}<h2>Class poll</h2>${poll()}<h2>Reveal</h2>${reveal()}<h2>Two columns</h2>${cols()}<h2>Table</h2>${table()}<h2>Simulation</h2>${embed('https://phet.colorado.edu/sims/html/projectile-motion/latest/projectile-motion_all.html', { label: 'Try it: change the angle and launch speed' })}`),
  },
  code: { label: 'Paste HTML (e.g. a PowerPoint exported as a web page)', html: () => '', code: true },
};
