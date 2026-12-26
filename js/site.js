// Runs on the public pages with their own address (guide/, notes/, simulators/,
// papers/). No login, no database. The pages are built by tools/build-site.mjs.
import { enhance } from './course/widgets.js';

const root = document.documentElement;
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v); }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const btn = (label, onclick, cls = '') => h('button', { type: 'button', className: `stw-b ${cls}`, onclick }, label);
const put = (el, ...kids) => { el.replaceChildren(...kids.flat().filter(Boolean)); return el; };

// ---------- Theme ----------
const tb = document.querySelector('.st-theme');
const icon = () => { tb.textContent = root.dataset.theme === 'light' ? '🌌' : '☀️'; };
icon();
tb.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'light' ? 'space' : 'light'; icon();
  try { localStorage.setItem('pp-theme', JSON.stringify({ ...JSON.parse(localStorage.getItem('pp-theme') || '{}'), theme: root.dataset.theme })); } catch { /* private mode */ }
  document.dispatchEvent(new CustomEvent('themechange'));
});
document.querySelector('.st-nav .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });

// ---------- Quizzes, flip cards, simulators, diagrams ----------
// Missions done here count in this visit's dashboard, as in js/course/content.js.
const KEY = 'pp-guest-sims';
const done = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
enhance(document, { guest: true, simProgress: async (s) => done()[s] || [],
  simDone: async (s, m) => { const a = done(); a[s] = [...new Set([...(a[s] || []), String(m)])]; try { sessionStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } return { points: 0 }; } });
if (document.querySelector('.pp-dia')) import('./course/diagrams.js').then((m) => m.renderDiagrams(document));

// ---------- Search boxes ----------
const finder = (items, input, empty) => input.addEventListener('input', () => {
  const t = input.value.trim().toLowerCase(); let n = 0;
  items().forEach((set) => { const ok = set.some((el) => el.textContent.toLowerCase().includes(t)); set.forEach((el) => { el.hidden = !ok; }); if (ok) n += 1; });
  if (empty) empty.textContent = t && !n ? 'Nothing found. Try a shorter word.' : '';
});
document.querySelectorAll('[data-find]').forEach((i) => finder(() => [...document.querySelectorAll(i.dataset.find)].map((x) => [x]), i));

// ---------- Tools in the guide: <div data-w="name">, some with JSON inside ----------
const PAPERS = [
  { id: 'c', label: 'IGCSE Core', list: [['Paper 1', 'Multiple choice', 45, 40, 30], ['Paper 3', 'Theory', 75, 80, 50], ['Paper 5 or 6', 'Practical skills', 60, 40, 20]], note: 'Grades C to G. Paper 5 lasts 75 minutes, Paper 6 lasts 60.' },
  { id: 'e', label: 'IGCSE Extended', list: [['Paper 2', 'Multiple choice', 45, 40, 30], ['Paper 4', 'Theory', 75, 80, 50], ['Paper 5 or 6', 'Practical skills', 60, 40, 20]], note: 'Grades A* to G. Paper 5 lasts 75 minutes, Paper 6 lasts 60.' },
  { id: 's', label: 'AS Level', list: [['Paper 1', 'Multiple choice', 75, 40, 31], ['Paper 2', 'Structured', 75, 60, 46], ['Paper 3', 'Lab skills', 120, 40, 23]], note: 'Take these alone, or keep going to the full A Level.' },
  { id: 'a', label: 'Full A Level', list: [['Paper 1', 'Multiple choice', 75, 40, 15.5], ['Paper 2', 'Structured', 75, 60, 23], ['Paper 3', 'Lab skills', 120, 40, 11.5], ['Paper 4', 'A Level structured', 120, 100, 38.5], ['Paper 5', 'Planning and analysis', 75, 30, 11.5]], note: 'Papers 1 to 3 make AS. Papers 4 and 5 finish the A Level, in the same year or a year later.' },
];
const tabs = (list, pick, row = h('div', { className: 'stw-row stw-ask' })) => {
  const show = (i) => { [...row.children].forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', j === i); }); pick(list[i]); };
  row.append(...list.map((x, i) => btn(x.label, () => show(i)))); show(0); return row;
};
const TOOLS = {
  route(box) {
    const out = h('div');
    box.append(h('h3', {}, 'Which papers will you sit?'), tabs(PAPERS, (p) => put(out,
      h('div', { className: 'stw-cards' }, p.list.map(([n, s, t, m, w]) => h('div', {}, h('b', {}, n), s, h('div', { className: 'stw-num' }, `${w}%`), h('span', { className: 'stw-dim' }, `${t} min · ${m} marks`)))),
      h('p', { className: 'stw-dim' }, p.note))), out);
  },
  pace(box) {
    const list = [['IGCSE Paper 1 or 2', 45, 40], ['IGCSE Paper 3 or 4', 75, 80], ['IGCSE Paper 5', 75, 40], ['IGCSE Paper 6', 60, 40], ['9702 Paper 1', 75, 40], ['9702 Paper 2', 75, 60], ['9702 Paper 4', 120, 100], ['9702 Paper 5', 75, 30]].map(([label, min, marks]) => ({ label, min, marks }));
    const out = h('div'); const bar = h('i'); const say = h('p', { className: 'stw-say', role: 'status' }); let p; let t0 = 0; let timer;
    const stop = () => { clearInterval(timer); timer = 0; bar.style.width = '0'; go.textContent = '▶ Start'; };
    const plan = () => { stop(); say.textContent = `${p.min} minutes for ${p.marks} marks: about ${Math.round((p.min * 60) / p.marks)} seconds each.`;
      put(out, h('p', { className: 'stw-dim' }, `Checkpoints if you keep 5 minutes to check: ${[0.25, 0.5, 0.75, 1].map((f) => `mark ${Math.round(p.marks * f)} by ${Math.round((p.min - 5) * f)} min`).join(' · ')}`)); };
    const tick = () => { const m = (Date.now() - t0) / 6e4; const f = Math.min(1, m / (p.min - 5)); bar.style.width = `${f * 100}%`;
      say.textContent = m >= p.min ? 'Time is up. Pens down!' : f >= 1 ? `Checking time. ${Math.ceil(p.min - m)} min left.` : `${Math.floor(m)}:${String(Math.floor((m % 1) * 60)).padStart(2, '0')} gone. You should be near mark ${Math.round(f * p.marks)}.`; if (m >= p.min) { clearInterval(timer); timer = 0; go.textContent = '▶ Start'; } };
    const go = btn('▶ Start', () => { if (timer) plan(); else { t0 = Date.now(); timer = setInterval(tick, 500); tick(); go.textContent = '■ Stop'; } }, 'main');
    box.append(h('h3', {}, 'Pace coach'), tabs(list, (x) => { p = x; plan(); }), say, h('div', { className: 'stw-prog' }, bar), out, h('div', { className: 'stw-row' }, go));
  },
  sort(box, d) {
    let i = 0; let right = 0; const say = h('p', { className: 'stw-say' }); const note = h('p', { className: 'stw-note', role: 'status' }); const row = h('div', { className: 'stw-row' });
    const ask = () => { if (i >= d.items.length) { say.textContent = `${right} out of ${d.items.length}. ${right === d.items.length ? 'Perfect!' : 'Nice try. Go again?'}`; note.textContent = ''; put(row, btn('↻ Play again', () => { i = 0; right = 0; ask(); }, 'main')); return; }
      const [q, a, why] = d.items[i]; say.textContent = q; note.textContent = `${i + 1} of ${d.items.length}`;
      put(row, d.groups.map((g, k) => btn(g, () => { const ok = k === a; right += ok; [...row.children].forEach((b, j) => { b.disabled = true; if (j === a) b.classList.add('good'); else if (j === k) b.classList.add('bad'); }); note.textContent = `${ok ? '✓' : '✗'} ${why}`; i += 1; row.append(btn('Next →', ask, 'main')); row.lastChild.focus(); }))); };
    box.append(h('h3', {}, d.title), h('p', { className: 'stw-dim' }, d.ask), say, row, note); ask();
  },
  examiner(box, d) {
    const out = h('div');
    const show = (i) => { const x = d[i]; const res = h('div', { role: 'status' });
      const row = h('div', { className: 'stw-row' }, Array.from({ length: x.max + 1 }, (_, m) => btn(`${m}`, () => { [...row.children].forEach((b, j) => { b.disabled = true; if (j === x.got) b.classList.add('good'); else if (j === m) b.classList.add('bad'); });
        put(res, h('p', {}, h('strong', {}, m === x.got ? '✓ You agree with our mark. ' : `We would give ${x.got}. `), x.why), h('ul', {}, x.scheme.map((s) => h('li', {}, s))), btn(i + 1 < d.length ? 'Next answer →' : '↻ Start again', () => show((i + 1) % d.length), 'main')); })));
      put(out, h('p', { className: 'stw-dim' }, `Answer ${i + 1} of ${d.length}`), h('div', { className: 'stw-paper' }, h('strong', {}, x.q), h('em', {}, x.a)), h('p', {}, h('strong', {}, 'How many marks?')), row, res); };
    box.append(h('h3', {}, '🧑‍⚖️ You are the examiner'), out); show(0);
  },
  grade(box) {
    const sets = [{ label: 'IGCSE Extended', rows: [['Paper 2', 40, 30], ['Paper 4', 80, 50], ['Paper 5 or 6', 40, 20]] }, { label: 'IGCSE Core', rows: [['Paper 1', 40, 30], ['Paper 3', 80, 50], ['Paper 5 or 6', 40, 20]] }, { label: 'AS Level', rows: [['Paper 1', 40, 31], ['Paper 2', 60, 46], ['Paper 3', 40, 23]] }, { label: 'A Level', rows: [['Paper 1', 40, 15.5], ['Paper 2', 60, 23], ['Paper 3', 40, 11.5], ['Paper 4', 100, 38.5], ['Paper 5', 30, 11.5]] }];
    const out = h('div');
    box.append(h('h3', {}, 'Mark finder'), tabs(sets, (s) => {
      const v = s.rows.map(([, m]) => Math.round(m * 0.6)); const sum = h('p', { className: 'stw-num' }); const tip = h('p', { role: 'status' });
      const calc = () => { sum.textContent = `${Math.round(s.rows.reduce((t, [, m, w], i) => t + (v[i] / m) * w, 0))}%`;
        const best = s.rows.map(([n, m, w], i) => ({ n, gain: ((m - v[i]) / m) * w })).sort((a, b) => b.gain - a.gain)[0];
        tip.textContent = best.gain < 0.5 ? 'Full marks. Wow.' : `Most room to grow: ${best.n}. It still has ${best.gain.toFixed(0)}% of your total waiting.`; };
      put(out, s.rows.map(([n, m, w], i) => { const o = h('b', {}, `${v[i]} / ${m}`); return h('label', { className: 'rng' }, h('span', {}, `${n} (${w}%)`), h('input', { type: 'range', min: 0, max: m, value: v[i], oninput: (e) => { v[i] = +e.target.value; o.textContent = `${v[i]} / ${m}`; calc(); } }), o); }), sum, tip); calc();
    }), out);
  },
  filter(box) {
    box.className = ''; const dl = box.nextElementSibling; const note = h('p', { className: 'stw-dim', role: 'status' }); const input = h('input', { type: 'search', className: 'stw-filter', placeholder: 'Type a word', ariaLabel: 'Search the list' });
    finder(() => [...dl.querySelectorAll('dt')].map((x) => [x, x.nextElementSibling]), input, note); box.append(input, note);
  },
  plan(box, topics) {
    const up = root.dataset.root || ''; const weak = new Set(); let weeks = 6; const out = h('div');
    const link = (t) => h('li', {}, h('a', { href: up + t.n }, t.t), ' · ', h('a', { href: `${up}#/practice?chapter=${t.p}` }, 'practise'), t.s ? [' · ', h('a', { href: `${up}simulators/${t.s}.html` }, 'simulator')] : null);
    const make = () => {
      const order = [...topics.filter((t) => weak.has(t)), ...topics.filter((t) => !weak.has(t))]; const study = Math.max(1, weeks - Math.max(1, Math.round(weeks / 4)));
      const plan = Array.from({ length: weeks }, () => []); order.forEach((t, i) => plan[Math.floor((i * study) / order.length)].push(t));
      const again = [...weak]; const rest = weeks - study;
      put(out, plan.map((l, w) => h('div', { className: 'stw-week' }, h('b', {}, `Week ${w + 1}`), w < study ? h('ul', {}, l.map(link)) : h('ul', {},
        again.filter((_, i) => i % rest === w - study).map((t) => h('li', {}, 'Again: ', h('a', { href: `${up}#/practice?chapter=${t.p}` }, t.t))),
        h('li', {}, h('a', { href: `${up}papers/` }, 'One full past paper, timed and marked')), h('li', {}, 'Read your mistake book')))), h('div', { className: 'stw-row stw-ask' }, btn('🖨 Print my plan', () => window.print())));
    };
    box.append(h('h3', {}, 'IGCSE Physics planner'), h('div', { className: 'stw-ask' }, h('p', {}, 'How many weeks do you have?'), tabs([2, 4, 6, 8, 12].map((n) => ({ label: `${n} weeks`, n })), (x) => { weeks = x.n; make(); }),
      h('p', {}, 'Tap the topics that worry you:'), h('div', { className: 'stw-row' }, topics.map((t) => { const b = btn(t.t, () => { weak.has(t) ? weak.delete(t) : weak.add(t); b.classList.toggle('on', weak.has(t)); b.setAttribute('aria-pressed', weak.has(t)); make(); }); return b; }))), out);
  },
};
document.querySelectorAll('[data-w]').forEach((el) => {
  const raw = el.querySelector('script'); const data = raw ? JSON.parse(raw.textContent) : null; raw?.remove();
  el.classList.add('stw'); TOOLS[el.dataset.w]?.(el, data);
});
