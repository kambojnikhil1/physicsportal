// Builds the public pages that search engines can read (real addresses, no login):
//   guide/  notes/  simulators/  papers/  questions/  css/content.css  sitemap.xml  404.html
//   node tools/build-site.mjs
// Sources: content/guide/*.html, content/src/**, content/papers.json (facts
// only), content/questions.json (own explanations, never the question text), sims/catalog.js, sims/theory.js. Run it again after changing
// any of them, or js/course/style.js. Never edit the generated folders by hand.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const SITE = 'https://kambojnikhil1.github.io/physicsportal/'; // change here if you get your own domain
const NAME = 'Physics Portal';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const katex = createRequire(import.meta.url)('../vendor/katex/katex.min.js');
const { SIMS, CATS, SIM_LEVELS } = await import('../sims/catalog.js');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const text = (html) => unesc(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '').replace(/[,;:.]$/, '')}…`);
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Formulas are drawn here, once, so the page needs no formula script.
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$/g;
const math = (html) => html.split(/(<script[\s\S]*?<\/script>|<[^>]+>)/).map((part, i) => (i % 2 ? part : part.replace(MATH, (all, a, b, c, d) =>
  katex.renderToString(unesc(a ?? b ?? c ?? d), { displayMode: a !== undefined || b !== undefined, throwOnError: true })))).join('');

// ---------- Page shell ----------
const urls = [];
const NAV = [['', 'Home'], ['#/dashboard', 'Dashboard'], ['simulators/', 'Simulators'], ['#/practice', 'Practice'], ['#/worksheet', 'Question papers'], ['notes/', 'Notes'], ['papers/', 'Past papers'], ['questions/', 'Questions explained'], ['guide/', 'Exam guide']];
const THEME = "try{var t=JSON.parse(localStorage.getItem('pp-theme')||'{}'),d=document.documentElement;['theme','accent','size'].forEach(function(k){if(t[k])d.dataset[k]=t[k]})}catch(e){}";
const ICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>⚛</text></svg>";

function page(path, { title, h1 = title, desc, body, crumbs = [], type = 'Article', wide = false, active = '', plain = false }) {
  const up = '../'.repeat(path.split('/').length - 1);
  const html = math(body.replaceAll('{{up}}', up));
  const url = SITE + path.replace(/index\.html$/, '');
  const trail = [['', 'Home'], ...crumbs];
  const data = [{ '@context': 'https://schema.org', '@type': type, [type === 'Article' ? 'headline' : 'name']: h1, description: desc, url, inLanguage: 'en', isAccessibleForFree: true,
    publisher: { '@type': 'Organization', name: NAME, url: SITE }, image: `${SITE}img/share.jpg` },
  { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [...trail.map(([p, n], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + p })), { '@type': 'ListItem', position: trail.length + 1, name: h1, item: url }] }];
  const out = `<!DOCTYPE html>
<html lang="en" data-theme="space" data-accent="cyan" data-size="m" data-root="${up}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ${NAME}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="${type === 'Article' ? 'article' : 'website'}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}img/share.jpg"><meta property="og:site_name" content="${NAME}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#050816">
<script>${THEME}</script>
<link rel="icon" href="${ICON}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&display=swap">
${html.includes('class="katex') ? `<link rel="stylesheet" href="${up}vendor/katex/katex.min.css">\n` : ''}<link rel="stylesheet" href="${up}css/app.css">
<link rel="stylesheet" href="${up}css/content.css">
<link rel="stylesheet" href="${up}css/site.css">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script type="module" src="${up}js/site.js"></script>
</head>
<body class="st">
<a class="st-skip" href="#main">Skip to the page</a>
<header class="st-top"><a class="brand" href="${up || './'}"><span class="logo">⚛</span>${NAME}</a>
<nav class="st-nav" aria-label="Main">${NAV.map(([h, l]) => `<a href="${up}${h || ''}"${h && active === h ? ' class="on" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
<button class="st-theme" type="button" aria-label="Light or dark">☀️</button></header>
<main id="main" class="st-main${wide ? ' wide' : ''}">
${plain ? '' : `<nav class="st-crumbs" aria-label="You are here">${trail.map(([p, n]) => `<a href="${up}${p}">${esc(n)}</a>`).join(' › ')}</nav>`}
${html}
</main>
<footer class="st-foot"><nav>${NAV.slice(1).map(([h, l]) => `<a href="${up}${h}">${l}</a>`).join('')}<a href="${up}#/about">About</a></nav>
<p>Free to use. ${NAME} is independent and is not run or approved by Cambridge International. Cambridge names are used only to say which course a page is for.</p></footer>
</body>
</html>
`;
  mkdirSync(join(root, dirname(path)), { recursive: true });
  writeFileSync(join(root, path), out);
  if (path !== '404.html') urls.push(url);
}
const tiles = (list) => `<div class="st-tiles">${list.map((t) => `<a class="st-tile" href="${t.href}">${t.img ? `<img src="${t.img}" alt="" loading="lazy" width="320" height="200">` : t.icon ? `<span class="ico">${t.icon}</span>` : ''}<strong>${esc(t.title)}</strong>${t.line ? `<small>${esc(t.line)}</small>` : ''}</a>`).join('')}</div>`;
const step = (prev, next) => `<nav class="st-step" aria-label="More pages">${prev ? `<a href="${prev.href}"><small>← Before</small>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="next" href="${next.href}"><small>Next →</small>${esc(next.title)}</a>` : '<span></span>'}</nav>`;
const cta = (icon, title, line, buttons) => `<aside class="st-cta"><span class="ico">${icon}</span><div><strong>${title}</strong><p>${line}</p></div><p class="btns">${buttons.map(([href, l], i) => `<a class="btn${i ? ' ghost' : ''}" href="${href}">${l}</a>`).join('')}</p></aside>`;
const meta = (raw) => { const m = raw.match(/^\s*<!--\s*(\{[\s\S]*?\})\s*-->/); return [JSON.parse(m[1]), raw.slice(m[0].length).trim()]; };

for (const d of ['guide', 'notes', 'simulators', 'papers', 'questions']) rmSync(join(root, d), { recursive: true, force: true });

// ---------- How everything links together ----------
// IGCSE chapter number -> the practice topics that belong to it
const PRACTICE = { 1.1: 'P1', 1.2: 'P2', 1.3: 'P3', 1.4: 'P1', 1.5: 'P3,P4,P5', 1.6: 'P3', 1.7: 'P6,P7,P8', 1.8: 'P5', 2.1: 'P9', 2.2: 'P10', 2.3: 'P11', 3.1: 'P14', 3.2: 'P13', 3.3: 'P15', 3.4: 'P12', 4.1: 'P16', 4.2: 'P17,P18', 4.3: 'P19', 4.4: 'P20,P21', 5.1: 'P22', 5.2: 'P23', 6.1: 'P24', 6.2: 'P25' };
const simChapters = (s) => s.place.chapters.map((c) => (c === '4.5' ? '4.4' : c)); // the notes put 4.5 inside 4.4
const simHref = (s) => `{{up}}simulators/${s.id}.html`;
const simTile = (s) => ({ href: simHref(s), img: `{{up}}img/sims/${s.id}.webp`, title: s.title, line: s.line });

// ---------- Notes ----------
const COURSES = [
  { dir: 'igcse-sec3-revision', out: 'igcse', name: 'IGCSE Physics 0625', cards: true },
  { dir: 'igcse-sec4-revision', out: 'igcse', name: 'IGCSE Physics 0625', cards: true },
  { dir: '9702-as', out: 'as-level', name: 'AS Level Physics 9702' },
  { dir: '9702-a2', out: 'a-level', name: 'A Level Physics 9702' },
];
const notes = []; const seen = new Set();
for (const c of COURSES) for (const ch of JSON.parse(read('content', 'src', c.dir, 'course.json')).chapters) {
  const num = ch.match || ch.title.match(/^[\d.]+/)[0];
  const chSlug = ch.dir.replace(/^[\d-]+/, '');
  for (const f of readdirSync(join(root, 'content', 'src', c.dir, ch.dir)).filter((x) => x.endsWith('.html')).sort()) {
    const [info, body] = meta(read('content', 'src', c.dir, ch.dir, f));
    const part = f.replace(/^\d+-|\.html$/g, '').replace('summary-revision', 'revision-cards');
    const slug = part.startsWith(chSlug) ? part : `${chSlug}-${part}`;
    const path = `notes/${c.out}/${slug}.html`;
    if (seen.has(path)) throw new Error(`Two notes pages want ${path}`); seen.add(path);
    const cards = part === 'revision-cards';
    const h1 = text(body.match(/<h1>([\s\S]*?)<\/h1>/)?.[1] || info.title);
    const topic = ch.title.replace(/^[\d.]+\s*/, '');
    notes.push({ ...c, num, chapter: ch.title, topic, path, cards, body, h1: cards ? `${topic}: revision cards` : h1, number: info.title.match(/^[\d.]+/)?.[0] || num,
      desc: cards ? `Free ${c.name} revision cards for ${topic}: ${text(body.match(/<\/h1><p>([\s\S]*?)<\/p>/)?.[1] || '')} Flip, test yourself and practise exam questions.` : `${text(body.match(/<\/h1><p>([\s\S]*?)<\/p>/)?.[1] || h1)} Free ${c.name} notes with diagrams, worked examples and quick checks.` });
  }
}
const simsFor = (n) => SIMS.filter((s) => simChapters(s).includes(n.num));
for (const out of ['igcse', 'as-level', 'a-level']) {
  const list = notes.filter((n) => n.out === out);
  list.forEach((n, i) => {
    const go = (x) => x && { href: x.path.split('/').pop(), title: x.h1 };
    const sims = simsFor(n); const pr = PRACTICE[n.num];
    const same = list.filter((x) => x.chapter === n.chapter && x !== n);
    page(n.path, { active: 'notes/', title: `${n.h1} | ${n.name}`.replace(' Physics ', ' '), h1: n.h1, desc: cut(n.desc), type: 'LearningResource', crumbs: [['notes/', 'Notes'], [`notes/#${out}`, n.name]],
      body: `<div class="page-body"><article class="pp-content">${n.body}</article></div>`
        + (same.length ? `<section class="st-sec"><h2>More on ${esc(n.topic.toLowerCase())}</h2><ul class="st-links">${same.map((x) => `<li><a href="${x.path.split('/').pop()}">${esc(x.h1)}</a></li>`).join('')}</ul></section>` : '')
        + (sims.length ? `<section class="st-sec"><h2>See it move</h2>${tiles(sims.map(simTile))}</section>` : '')
        + (pr ? cta('🎯', `Practise ${esc(n.topic)}`, 'Past paper questions, marked at once. No account needed.', [[`{{up}}#/practice?chapter=${pr}`, 'Start practising'], ['{{up}}papers/', 'Past papers']])
          : cta('📝', 'Turn notes into marks', 'See how structured questions are marked, then try one.', [['{{up}}guide/mark-schemes.html', 'How marking works'], ['{{up}}guide/command-words.html', 'Command words']]))
        + step(go(list[i - 1]), go(list[i + 1])) });
  });
}
const noteList = (out, title, intro) => {
  const list = notes.filter((n) => n.out === out); const chapters = [...new Set(list.map((n) => n.chapter))];
  return `<section class="st-sec" id="${out}"><h2>${title}</h2><p>${intro}</p><div class="st-chapters">${chapters.map((c) => `<div><h3>${esc(c)}</h3><ul>${list.filter((n) => n.chapter === c).map((n) => `<li><a href="${n.path.replace('notes/', '')}">${esc(n.cards ? 'Revision cards' : n.h1)}</a></li>`).join('')}</ul></div>`).join('')}</div></section>`;
};
page('notes/index.html', { active: 'notes/', wide: true, type: 'CollectionPage', title: 'Free Cambridge Physics notes: IGCSE 0625, AS and A Level 9702', h1: 'Notes', desc: 'Free Cambridge Physics notes and flip cards for IGCSE 0625, AS and A Level 9702: diagrams you can move, worked examples and quick checks.',
  body: `<h1>Physics notes that move</h1><p class="st-lead">Short pages, live diagrams, worked examples and quick checks. Jump to <a href="#igcse">IGCSE</a>, <a href="#as-level">AS Level</a> or <a href="#a-level">A Level</a>.</p>
<label class="st-search">Find a topic <input type="search" data-find=".st-chapters > div" placeholder="e.g. momentum"></label>`
    + noteList('igcse', 'IGCSE Physics 0625', 'Flip cards for every topic. Say the answer, then flip.') + noteList('as-level', 'AS Level Physics 9702', 'Full notes for topics 1 to 11.') + noteList('a-level', 'A Level Physics 9702', 'Full notes for topics 12 to 25.')
    + cta('🧭', 'New to Cambridge exams?', 'Learn how the papers and the marking work first.', [['{{up}}guide/', 'Open the exam guide']]) });

// ---------- Simulators ----------
const box = { window: {} }; vm.runInNewContext(read('sims', 'theory.js'), box);
const theory = box.window.SimTheory;
const levelName = (l) => SIM_LEVELS.find(([k]) => k === l)?.[1] || l;
for (const s of SIMS) {
  const rows = []; const used = new Set();
  for (const list of Object.values(theory[s.id] || {})) for (const [what, formula, note] of list) if (!used.has(what + formula)) { used.add(what + formula); rows.push(`<dt>${what}</dt><dd><span class="st-formula">${formula}</span>${note ? `<small>${note}</small>` : ''}</dd>`); }
  const near = notes.filter((n) => simChapters(s).includes(n.num) && (n.out === 'igcse' ? s.levels.includes('igcse') : true)).slice(0, 8);
  const codes = simChapters(s).map((c) => PRACTICE[c]).filter(Boolean).join(',');
  const others = SIMS.filter((x) => x.cat === s.cat && x !== s).slice(0, 4);
  const levels = s.levels.map(levelName).join(', ').replace(/, ([^,]*)$/, ' and $1');
  page(`simulators/${s.id}.html`, { active: 'simulators/', wide: true, type: 'LearningResource', title: `${s.title}: free physics simulator`, h1: s.title, desc: cut(`${s.line}. ${s.blurb} Free, for ${levels}.`), crumbs: [['simulators/', 'Simulators']],
    body: `<h1><span class="em">${s.icon}</span> ${esc(s.title)}</h1><p class="st-lead">${esc(s.blurb)}</p>
<div class="page-body"><div class="pp-content st-lab"><div class="pp-lab" data-sim="${s.id}" data-title="${esc(s.title)}"><p>${s.icon} ${esc(s.title)}<small>The simulator opens here.</small></p></div></div></div>
<div class="st-two"><section><h2>Try these challenges</h2><ol class="st-tasks">${s.missions.map((m) => `<li>${esc(m.title)}</li>`).join('')}</ol><p class="muted">For ${levels}. Topic: ${esc(s.chapter)}.</p></section>${rows.length ? `<section><h2>The physics behind it</h2><dl class="st-theory">${rows.join('')}</dl></section>` : ''}</div>
${near.length ? `<section class="st-sec"><h2>Read about it</h2><ul class="st-links">${near.map((n) => `<li><a href="{{up}}${n.path}">${esc(n.h1)}</a> <small class="muted">${n.name.replace(/ Physics.*/, '')}</small></li>`).join('')}</ul></section>` : ''}
${codes ? cta('🎯', 'Now try exam questions', 'Past paper questions on the same topic, marked at once.', [[`{{up}}#/practice?chapter=${codes}`, 'Practise this topic']]) : cta('🧠', 'Get more from it', 'Predict first, then test. That is how ideas stick.', [['{{up}}guide/understand-physics.html', 'How to understand physics']])}
${others.length ? `<section class="st-sec"><h2>More like this</h2>${tiles(others.map(simTile))}</section>` : ''}` });
}
page('simulators/index.html', { active: 'simulators/', wide: true, type: 'CollectionPage', title: 'Free physics simulators for IGCSE and A Level', h1: 'Simulators', desc: `${SIMS.length} free interactive physics simulators for IGCSE, AS and A Level: motion, forces, waves, circuits, magnetism, atoms and space. No account, no download.`,
  body: `<h1>Physics simulators</h1><p class="st-lead">${SIMS.length} labs you can play with, right in your browser. Drag things, break things, see why. No account needed.</p>${CATS.map((c) => `<section class="st-sec"><h2>${c.icon} ${esc(c.label)}</h2>${tiles(SIMS.filter((s) => s.cat === c.id).map(simTile))}</section>`).join('')}` });

// ---------- Past papers (facts and links only, never question text) ----------
const P = JSON.parse(read('content', 'papers.json'));
const KIND = { 2: { name: 'Multiple Choice (Extended)', time: '45 minutes', min: 45, marks: 40, weight: '30%', q: '40 multiple-choice questions', tip: ['Do the ones you can see at once. Come back for the long ones.', 'Cross out two wrong options before you guess. No marks are taken away for a wrong answer.', 'Leave five minutes to check units and the questions with the word NOT.'] },
  4: { name: 'Theory (Extended)', time: '1 hour 15 minutes', min: 75, marks: 80, weight: '50%', q: 'Short-answer and structured questions', tip: ['Write the equation, then the numbers, then the unit. The working can win marks by itself.', 'The number in brackets is the number of points to make.', 'If part (a) goes wrong, still do part (b). Your value can be carried forward.'] } };
const MONTH = { 'May/June': 'May/June', 'Oct/Nov': 'October/November', 'Feb/Mar': 'February/March' };
const Q = JSON.parse(read('content', 'questions.json'));
const chapterNote = {}; for (const [num, codes] of Object.entries(PRACTICE)) for (const c of codes.split(',')) chapterNote[c] ||= notes.find((n) => n.out === 'igcse' && n.num === num);
const paperFile = (code) => `${code.toLowerCase().replace(/\/([a-z])\/([a-z])\//, '-$1$2-').replace(/\//g, '-')}.html`;
const paperPath = (p) => paperFile(p.code);
const topicPath = (c) => `${slugOf(P.chapters[c])}.html`;
const qPath = (q) => paperFile(q.paper).replace('.html', `-q${q.n}.html`);
const bars = (topics, unit) => { const max = Math.max(...Object.values(topics)); return `<div class="st-bars">${Object.entries(topics).map(([c, n]) => `<div style="--v:${Math.round((100 * n) / max)}%"><span><a href="{{up}}${chapterNote[c].path}">${esc(P.chapters[c])}</a></span><b>${n}${unit || ''}</b></div>`).join('')}</div>`; };
const words = (list) => list.join(', ').replace(/, ([^,]*)$/, ' and $1');
const questionList = (p) => {
  const own = Q.questions.filter((q) => q.paper === p.code);
  if (own.length) return `<h2>Every question, explained</h2><ol class="st-links">${own.map((q) => `<li><a href="{{up}}questions/${qPath(q)}">${esc(q.title)}</a> <small class="muted">${q.marks} marks</small></li>`).join('')}</ol>`;
  if (!Q.mcq[p.code]) return '';
  return `<h2>Question by question</h2><p>Got one wrong? Find its number and go to that topic.</p><ol class="st-qmap">${Q.mcq[p.code].map((c) => `<li><a href="{{up}}questions/${topicPath(c)}">${esc(P.chapters[c])}</a></li>`).join('')}</ol>`;
};
for (const p of P.papers) {
  if (!MONTH[p.series]) throw new Error(`Unknown exam series: ${p.series}`);
  const k = KIND[p.paper]; const when = `${MONTH[p.series]} ${p.year}`; const top = Object.entries(p.topics).filter(([, n]) => n >= (p.paper === 2 ? 3 : 2)).slice(0, 3).map(([c]) => P.chapters[c].toLowerCase()); const some = Object.keys(p.topics).slice(0, 3).map((c) => P.chapters[c].toLowerCase());
  const series = P.papers.filter((x) => x.year === p.year && x.series === p.series && x !== p); const same = P.papers.filter((x) => x.paper === p.paper && x !== p && x.series === p.series && x.year !== p.year);
  const link = (x) => `<li><a href="${paperPath(x)}">${x.code}</a></li>`;
  page(`papers/${paperPath(p)}`, { active: 'papers/', type: 'LearningResource', title: `${p.code} IGCSE Physics Paper ${p.paper}, ${when}: topics and practice`, h1: `IGCSE Physics ${p.code}`, desc: cut(`IGCSE Physics 0625 Paper ${p.variant} ${when}: ${top.length > 1 ? `most questions on ${words(top)}. ` : `questions on ${words(some)} and more. `}See the topics, time plan and tips, and practise it free with instant marking.`), crumbs: [['papers/', 'Past papers']],
    body: `<h1>IGCSE Physics ${p.code}</h1><p class="st-lead">Paper ${p.paper}, variant ${p.variant[1]}, from the ${when} series. ${top.length > 1 ? `The topics that came up most were ${words(top)}.` : `Its questions covered ${Object.keys(p.topics).length} topics, such as ${words(some)}.`}</p>
${cta('🎯', 'Practise this paper', p.paper === 2 ? 'Answer the questions in order, up to 20 at a time without an account, with instant marking.' : 'Try the questions, then compare with the marking points.', [[`{{up}}#/practice?paper=${p.code}`, 'Start'], ['{{up}}#/worksheet', 'Make a printed paper']])}
<h2>At a glance</h2><table class="st-facts"><tbody><tr><th>Style</th><td>${k.name}: ${k.q.toLowerCase()}</td></tr><tr><th>Time</th><td>${k.time}</td></tr><tr><th>Marks</th><td>${k.marks} (${k.weight} of the IGCSE)</td></tr><tr><th>Pace</th><td>About ${Math.round((k.min * 60) / k.marks)} seconds a mark. Aim for mark ${k.marks / 2} by ${Math.floor(k.min / 2)} minutes.</td></tr></tbody></table>
${some.length ? `<h2>What it asked about</h2><p>Number of questions for each topic. Tap a topic to revise it.${p.paper === 2 && !Q.mcq[p.code] ? ` This counts the ${Object.values(p.topics).reduce((a, b) => a + b, 0)} questions from this paper that are in our bank.` : ''}</p>${bars(p.topics)}` : ''}
${questionList(p)}
<h2>How to use this paper</h2><ol>${k.tip.map((t) => `<li>${t}</li>`).join('')}</ol>
<p>After you finish, mark it strictly. Our guide shows <a href="{{up}}guide/mark-schemes.html">how to read a mark scheme</a>. The official papers and mark schemes are on the <a href="https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-igcse-physics-0625/past-papers/" rel="noopener">Cambridge website</a>.</p>
<div class="st-two">${series.length ? `<section><h2>Same series</h2><ul class="st-links">${series.map(link).join('')}</ul></section>` : ''}${same.length ? `<section><h2>Other years</h2><ul class="st-links">${same.map(link).join('')}</ul></section>` : ''}</div>` });
}
const total = (n) => { const t = {}; for (const p of P.papers.filter((x) => x.paper === n)) for (const [c, v] of Object.entries(p.topics)) t[c] = (t[c] || 0) + v; return Object.fromEntries(Object.entries(t).sort((a, b) => b[1] - a[1])); };
const t2 = total(2); const n2 = P.papers.filter((p) => p.paper === 2 && Object.keys(p.topics).length).length;
const years = [...new Set(P.papers.map((p) => p.year))].sort((a, b) => b - a);
page('papers/index.html', { active: 'papers/', wide: true, type: 'CollectionPage', title: 'IGCSE Physics 0625 past papers by topic, with free practice', h1: 'Past papers', desc: `IGCSE Physics 0625 past papers from ${years.at(-1)} to ${years[0]}: which topics each paper asked about, which come up most, and free practice with instant marking.`,
  body: `<h1>IGCSE Physics past papers</h1><p class="st-lead">Open a paper to see what it asked about, how to pace it, and practise it free.</p>
${years.map((y) => `<section class="st-sec"><h2>${y}</h2>${['Feb/Mar', 'May/June', 'Oct/Nov'].map((s) => { const l = P.papers.filter((p) => p.year === y && p.series === s); return l.length ? `<h3>${MONTH[s]}</h3><p class="st-chips">${l.map((p) => `<a href="${paperPath(p)}"><b>Paper ${p.variant}</b> ${p.paper === 2 ? 'Multiple choice' : 'Theory'}</a>`).join('')}</p>` : ''; }).join('')}</section>`).join('')}
<section class="st-sec st-narrow"><h2>Which topics come up most?</h2><p>We counted every multiple-choice question in ${n2} Paper 2 exams. Topics are not equal, so your revision time should not be either.</p>${bars(t2)}<p>Use this to order your revision, not to skip topics: any topic can appear. <a href="{{up}}guide/revision-plan.html">Build a plan</a>.</p></section>` });

// ---------- Questions explained: one page per topic and one per theory question ----------
const numOf = {}; for (const [num, codes] of Object.entries(PRACTICE)) for (const c of codes.split(',')) numOf[c] ||= num;
const simsOf = (c) => SIMS.filter((s) => simChapters(s).includes(numOf[c]));
const paperName = (code) => { const p = P.papers.find((x) => x.code === code); return `Paper ${p.variant}, ${MONTH[p.series]} ${p.year}`; };
const official = '<a href="https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-igcse-physics-0625/past-papers/" rel="noopener">Cambridge website</a>';
const qItem = (q) => `<li><a href="${qPath(q)}">${esc(q.title)}</a> <small class="muted">${q.paper} Q${q.n} · ${q.marks} marks</small></li>`;
const codes = Object.keys(Q.topics);
codes.forEach((c, i) => {
  const t = Q.topics[c]; const name = P.chapters[c]; const mine = Q.questions.filter((q) => q.topic === c); const note = chapterNote[c]; const sims = simsOf(c);
  const where = Object.entries(Q.mcq).map(([code, list]) => [code, list.flatMap((x, k) => (x === c ? [k + 1] : []))]).filter(([, l]) => l.length);
  const at = (x) => x && { href: topicPath(x), title: `${P.chapters[x]} questions` };
  page(`questions/${topicPath(c)}`, { active: 'questions/', type: 'LearningResource', title: `${name}: IGCSE Physics questions explained`, h1: `${name}: questions explained`, desc: cut(`IGCSE Physics 0625 ${name} questions: what examiners ask, a worked example, common mistakes, a quick check and every past paper question number.`), crumbs: [['questions/', 'Questions explained']],
    body: `<div class="page-body"><article class="pp-content"><h1>${esc(name)}</h1><p class="st-lead">${esc(t.lead)}</p>
<h2>What you will be asked to do</h2><ul>${t.ideas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<div class="pp-formula">${t.eq.map(esc).join('<br>')}</div>
<h2>Watch one being solved</h2><div class="pp-example"><p class="pp-example-title">Our example</p><p><strong>${esc(t.ex[0])}</strong></p><ol>${t.ex[1].map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
<h2>Where marks get lost</h2><ul>${t.slips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<h2>Quick check</h2><div class="pp-quiz" data-answer="${t.quiz[2]}"><p class="pp-q">${esc(t.quiz[0])}</p><ol class="pp-options">${t.quiz[1].map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p class="pp-explain">${esc(t.quiz[3])}</p></div></article></div>
${cta('🎯', `Practise ${esc(name.toLowerCase())}`, 'Real past paper questions, marked at once. No account needed.', [[`{{up}}#/practice?chapter=${c}`, 'Start practising'], [`{{up}}${note.path}`, 'Revision cards']])}
${mine.length ? `<section class="st-sec"><h2>Theory questions explained</h2><ul class="st-links">${mine.map(qItem).join('')}</ul></section>` : ''}
${where.length ? `<section class="st-sec"><h2>Find it in past papers</h2><p>Multiple-choice question numbers on this topic.</p><table class="st-facts st-where"><tbody>${where.map(([code, l]) => `<tr><th><a href="{{up}}papers/${paperFile(code)}">${code}</a></th><td>${l.map((n) => `Q${n}`).join(', ')}</td></tr>`).join('')}</tbody></table></section>` : ''}
${sims.length ? `<section class="st-sec"><h2>See it move</h2>${tiles(sims.map(simTile))}</section>` : ''}${step(at(codes[i - 1]), at(codes[i + 1]))}` });
});
Q.questions.forEach((q, i) => {
  const name = P.chapters[q.topic]; const near = (x) => (x && x.paper === q.paper ? { href: qPath(x), title: `Q${x.n}: ${x.title}` } : null); const sims = simsOf(q.topic).slice(0, 3);
  const like = Q.questions.filter((x) => x.topic === q.topic && x !== q);
  const parts = q.how.map((line) => { const m = line.match(/^\(([a-z])\)\s*/); return m ? `<h3>Part (${m[1]})</h3><p>${esc(line.slice(m[0].length))}</p>` : `<p>${esc(line)}</p>`; }).join('');
  page(`questions/${qPath(q)}`, { active: 'questions/', type: 'LearningResource', title: `${q.title} (${q.paper} Q${q.n} explained)`, h1: q.title, desc: cut(`${q.paper} question ${q.n} explained step by step. ${q.about} With the mistakes that lose marks.`), crumbs: [['questions/', 'Questions explained'], [`papers/${paperFile(q.paper)}`, q.paper]],
    body: `<div class="page-body"><article class="pp-content"><p class="st-kicker">IGCSE Physics ${q.paper} · Question ${q.n} · ${q.marks} marks</p><h1>${esc(q.title)}</h1><p class="st-lead">${esc(q.about)}</p>
<div class="pp-callout pp-tip"><p class="pp-callout-title">💡 Try it first</p><p>Open the question in <a href="{{up}}#/practice?paper=${q.paper}">Practice</a>, or find ${paperName(q.paper)} on the ${official}. Then come back and compare. You have about ${Math.round((q.marks * 75) / 80)} minutes for ${q.marks} marks.</p></div>
<h2>How to think about it</h2>${parts}
<div class="pp-callout pp-warn"><p class="pp-callout-title">⚠️ Where marks get lost</p><ul>${q.slips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
<p class="muted">This is our own explanation, not the official mark scheme. Main topic: <a href="${topicPath(q.topic)}">${esc(name)}</a>.</p></article></div>
${cta('🎯', 'Do one more like this', `More ${esc(name.toLowerCase())} questions, marked at once.`, [[`{{up}}#/practice?chapter=${q.topic}`, 'Practise'], [topicPath(q.topic), 'Topic page']])}
${like.length ? `<section class="st-sec"><h2>Similar questions</h2><ul class="st-links">${like.map(qItem).join('')}</ul></section>` : ''}
${sims.length ? `<section class="st-sec"><h2>See it move</h2>${tiles(sims.map(simTile))}</section>` : ''}${step(near(Q.questions[i - 1]), near(Q.questions[i + 1]))}` });
});
page('questions/index.html', { active: 'questions/', wide: true, type: 'CollectionPage', title: 'IGCSE Physics questions explained, by topic and paper', h1: 'Questions explained', desc: `IGCSE Physics 0625 past paper questions explained in plain English: ${codes.length} topics and ${Q.questions.length} theory questions, with common mistakes and free practice.`,
  body: `<h1>Questions explained</h1><p class="st-lead">Stuck on a question? Find it here, see how to think about it, and learn which mistakes cost marks.</p><label class="st-search">Find a question <input type="search" data-find=".st-find" placeholder="e.g. transformer"></label>
<section class="st-sec"><h2>By topic</h2><p class="st-chips">${codes.map((c) => `<a class="st-find" href="${topicPath(c)}"><b>${esc(P.chapters[c])}</b></a>`).join('')}</p></section>
<section class="st-sec"><h2>Theory questions by paper</h2>${[...new Set(Q.questions.map((q) => q.paper))].map((code) => `<h3><a href="{{up}}papers/${paperFile(code)}">${code}</a></h3><ul class="st-links">${Q.questions.filter((q) => q.paper === code).map((q) => `<li class="st-find">Q${q.n} <a href="${qPath(q)}">${esc(q.title)}</a></li>`).join('')}</ul>`).join('')}</section>` });

// ---------- Guide ----------
const guides = readdirSync(join(root, 'content', 'guide')).filter((f) => f.endsWith('.html')).sort().map((f) => { const [info, body] = meta(read('content', 'guide', f)); return { ...info, body }; });
const topicsJson = JSON.stringify(Object.keys(PRACTICE).map((num) => { const n = notes.find((x) => x.out === 'igcse' && x.num === num); const s = SIMS.find((x) => simChapters(x).includes(num)); return { t: n.topic, n: n.path, p: PRACTICE[num], s: s?.id }; })).replace(/</g, '\\u003c');
guides.forEach((g, i) => {
  const at = (x) => x && { href: `${x.slug}.html`, title: x.title };
  const more = guides.filter((x) => x !== g && x !== guides[i + 1] && x !== guides[i - 1]).sort((a, b) => ((guides.indexOf(a) - i + 20) % 20) - ((guides.indexOf(b) - i + 20) % 20)).slice(0, 4);
  page(`guide/${g.slug}.html`, { active: 'guide/', title: g.seo, h1: g.title, desc: cut(g.desc), crumbs: [['guide/', 'Exam guide']],
    body: `<div class="page-body"><article class="pp-content st-guide"><p class="st-kicker">Exam guide · ${i + 1} of ${guides.length}</p><h1><span class="em">${g.icon}</span> ${esc(g.title)}</h1>${g.body.replace('<div data-w="plan"></div>', () => `<div data-w="plan"><script type="application/json">${topicsJson}</script></div>`)}</article></div>${step(at(guides[i - 1]), at(guides[i + 1]))}<section class="st-sec"><h2>Keep exploring</h2>${tiles(more.map((x) => ({ href: `${x.slug}.html`, icon: x.icon, title: x.title, line: x.card })))}</section>` });
});
page('guide/index.html', { active: 'guide/', wide: true, type: 'CollectionPage', title: 'Cambridge Physics exam guide: IGCSE 0625 and A Level 9702', h1: 'Exam guide', desc: 'A friendly guide to Cambridge IGCSE and A Level Physics: the papers, command words, mark schemes, practical skills and how to score higher. Free and interactive.',
  body: `<h1>The Cambridge Physics guide</h1><p class="st-lead">How the course works, what examiners look for, and how to get more marks from what you already know. Short pages with things to play with.</p>${tiles(guides.map((x) => ({ href: `${x.slug}.html`, icon: x.icon, title: x.title, line: x.card })))}${cta('⏱️', 'Exam soon?', 'Start with these two.', [['score-higher.html', 'Score higher'], ['revision-plan.html', 'Make a plan']])}` });

// ---------- Shared files ----------
const { contentCss } = await import('../js/course/style.js').catch(() => ({}));
let css;
if (contentCss) css = contentCss(); else { // style.js imports the database client, which Node cannot load: read it without that line
  const src = read('js', 'course', 'style.js').replace(/^import .*supa\.js.*$/m, 'const sb = null;');
  css = (await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`)).contentCss();
}
writeFileSync(join(root, 'css', 'content.css'), `/* GENERATED by tools/build-site.mjs from js/course/style.js. Do not edit. */\n${css.trim()}\n`);
page('404.html', { title: 'Page not found', desc: 'This page has moved or does not exist.', plain: true, body: `<h1>This page drifted off into space</h1><p class="st-lead">The link may be old. Try one of these.</p>${tiles([{ href: '{{up}}', icon: '🏠', title: 'Home' }, { href: '{{up}}simulators/', icon: '🧪', title: 'Simulators' }, { href: '{{up}}notes/', icon: '📚', title: 'Notes' }, { href: '{{up}}guide/', icon: '🧭', title: 'Exam guide' }])}` });
{ // GitHub shows 404.html at any address, so its links must be complete
  const f = join(root, '404.html'); const base = new URL(SITE).pathname;
  writeFileSync(f, readFileSync(f, 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<base href="${base}">\n<meta name="robots" content="noindex">`).replace(/<link rel="canonical"[^>]*>\n/, ''));
}
writeFileSync(join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[SITE, ...urls].map((u) => `<url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);

// ---------- Check every link between the pages ----------
const { existsSync } = await import('node:fs'); let bad = 0;
for (const u of urls) {
  const file = u.slice(SITE.length).replace(/(^|\/)$/, '$1index.html'); const html = read(file);
  for (const [, href] of html.matchAll(/(?:href|src)="([^"#][^"]*)"/g)) {
    if (/^(https?:|data:|mailto:)/.test(href)) continue;
    let t = join(dirname(file), href.replace(/[?#].*$/, '')); if (/\/$|^\.$/.test(t) || href.replace(/#.*/, '').endsWith('/')) t = join(t, 'index.html');
    if (!existsSync(join(root, t))) { bad += 1; console.log(`Broken link in ${file}: ${href}`); }
  }
}
console.log(`${urls.length} pages: ${guides.length} guides, ${notes.length} notes, ${SIMS.length} simulators, ${P.papers.length} papers, ${Q.questions.length + codes.length} question pages. Broken links: ${bad}`);
if (bad) process.exitCode = 1;
