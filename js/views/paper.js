// Question paper maker (#/worksheet), for everyone. Visitors without an account
// get 20 questions at a time and no answers (SQL 0024).
// Left: choose questions, arrange, header and footer, format, save.
// Right: the real pages. Print / PDF, Word file, class slides.
// Staff can give a paper as an online test, or open a test here to print it
// (js/paper/online.js). Addresses: ?new=1, ?open=<saved paper>, ?tab=save, and for
// staff ?test=<test>, ?past=<past paper>.
// Papers and school formats stay in this browser (js/paper/model.js); the
// database only hands out questions (SQL 0023: paper_catalog, paper_questions).
import { rpc } from '../supa.js';
import { h, add, clear, errorToast, toast, select, modal, confirmBox, debounce, fmtDate, field } from '../ui.js';
import { LEVELS } from '../config.js';
import { renderQuestion, snippet, inlineHtml } from '../render.js';
import { fileName } from '../course/export.js';
import { FONTS, SIZES, FIELDS, PRESETS, newPaper, fixPaper, store, fromBank, questions, total, hasAnswers, versioned, mark } from '../paper/model.js';
import { buildPages, printPages, richHtml, pageMm } from '../paper/pages.js';

const blockName = (b) => String(b || 'Other').replace(/^Block \d+:\s*/, '');
// renderQuestion does not know the paper maker's **bold** and __underline__.
const drawn = (q, o) => { const el = renderQuestion(q, o); el.querySelectorAll('*').forEach((n) => { [...n.childNodes].forEach((t) => { if (t.nodeType !== 3 || !/\*\*.+?\*\*|__.+?__/.test(t.nodeValue)) return; const s = h('span'); t.nodeValue.split(/(\*\*.+?\*\*|__.+?__)/).forEach((x) => s.append(/^\*\*.+\*\*$/.test(x) ? h('b', x.slice(2, -2)) : /^__.+__$/.test(x) ? h('u', x.slice(2, -2)) : x)); t.replaceWith(s); }); }); return el; };
const missingFn = (e) => /paper_|schema cache|Could not find/i.test(e.message);

function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, style: { display: 'none' } });
  document.body.append(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
// A picture file -> small data URL, so it fits in this browser and in saved files.
async function shrink(file, max, type = 'image/png') {
  if (!/^image\//.test(file.type)) throw new Error('Choose a picture file.');
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth || max, im.naturalHeight || max)); const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((im.naturalWidth || max) * k)); c.height = Math.max(1, Math.round((im.naturalHeight || max) * k));
    const g = c.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(im, 0, 0, c.width, c.height);
    return { url: c.toDataURL(type, 0.86), w: c.width, h: c.height };
  } catch { throw new Error('This picture could not be opened.'); } finally { URL.revokeObjectURL(url); }
}

export default async function paperMaker(root, { session, query }) {
  const guest = !session?.user;
  const staff = !guest && session.profile.role !== 'student';
  const db = store(guest ? 'guest' : session.user.id);
  const f = { kind: 'mix', levels: [], chapters: [], years: [], diff: '', search: '', count: 10, order: 'random' };
  let cat; let old = false; let hits = null; let tab = query?.get('tab') === 'save' ? 'save' : 'find'; let part = 'paper'; let left = null;

  async function loadCat() {
    try { cat = await rpc('paper_catalog', { p_levels: f.levels }); left = cat.left; } catch (e) {
      if (!missingFn(e) || !staff) throw e;
      old = true; cat = await rpc('worksheet_catalog', { p_levels: f.levels });   // before SQL 0023: no search
      cat.years = [...new Set((cat.papers || []).map((x) => x.year).filter(Boolean))].sort((a, b) => b - a);
    }
  }
  try { await loadCat(); } catch (e) {
    add(root, h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🛠️'), h('h2', 'The question paper maker is almost ready'),
      h('p', { class: 'muted' }, missingFn(e) ? 'It switches on once the site owner runs the latest database update (SQL 0024).' : e.message)));
    return;
  }
  async function fetchQs(o = {}) {
    const a = { p_kind: f.kind, p_levels: f.levels, p_chapters: f.chapters, p_years: f.years, p_difficulty: f.diff ? Number(f.diff) : null, p_order: f.order,
      p_seed: `${Date.now()}:${Math.random()}`, p_limit: o.limit || f.count, p_exclude: questions(paper).map((q) => q.id).filter((i) => /^[0-9a-f-]{36}$/.test(i)).concat(o.exclude || []) };
    const rows = old ? await rpc('worksheet_questions', { ...a, p_papers: [], ...o.args }) : await rpc('paper_questions', { ...a, p_search: f.search.trim() || null, ...o.args });
    if (left !== null) left = Math.max(0, left - rows.length);
    return rows.map(fromBank);
  }

  const start = () => { const last = db.formats()[0]; return newPaper(PRESETS[0], last ? { fmt: last.fmt, info: last.info } : {}); };
  let paper; try { paper = fixPaper(db.draft()); } catch { paper = start(); }
  // Another paper is about to take the place of this one: keep unsaved work.
  function keepOld() {
    if (!paper.items.length || paper.seed === mark(paper)) return;
    const was = db.papers().find((x) => x.id === paper.id); if (was && mark(was) === mark(paper)) return;
    const n = paper.name || paper.info.title || 'Question paper';
    db.save({ ...paper, id: was ? newPaper().id : paper.id, name: was ? `${n} (not saved)` : n }); toast(`“${n}” was kept under My papers.`);
  }
  async function arrive() {
    const get = (k) => query?.get(k); let next = null;
    if (get('open')) { if (get('open') !== paper.id) { next = db.papers().find((x) => x.id === get('open')); if (!next) throw new Error('This paper is not in this browser.'); next = fixPaper(next); } } else if (get('new')) next = start();
    else if (staff && (get('test') || get('past'))) { const o = await import('../paper/online.js'); next = await (get('test') ? o.fromTest(get('test'), start()) : o.fromPast(get('past'), start())); } else return;
    if (next) { keepOld(); paper = next; db.saveDraft(paper); if (paper.items.length) tab = 'head'; }
  }
  try { await arrive(); } catch (e) { errorToast(e); }
  if (/\?/.test(location.hash)) history.replaceState(null, '', '#/worksheet');   // so a reload does not load it again

  const side = h('section', { class: 'card pm-side' }); const bar = h('div', { class: 'pm-bar' }); const view = h('div', { class: 'pm-view' }); const note = h('div');
  add(root, h('div', { class: 'page-head' }, h('div', h('h1', '📄 Question paper maker'),
    h('p', { class: 'muted' }, 'Pick past paper questions or write your own, set your school’s header and footer, then print or save as PDF or Word.')),
    staff ? h('div', { class: 'actions' }, h('a', { class: 'btn ghost', href: '#/staff/tests' }, '← Tests & papers')) : null),
  guest ? h('div', { class: 'px-guest-nudge' }, h('span', '🔓 Free to use. Your paper stays in this browser only. A free account adds the answers and mark schemes, and more questions a day.'), h('a', { class: 'btn small', href: '#/signup' }, 'Create a free account')) : null,
  h('div', { class: 'pm' }, side, h('div', bar, note, view)));

  // ---------- Pages ----------
  let job = 0; let zoom = 0;
  const keepDraft = debounce(() => db.saveDraft(paper), 500);
  const redraw = debounce(() => draw(), 260);
  function changed({ now = false, list = true } = {}) { keepDraft(); if (list && tab === 'arrange') drawSide(); drawBar(); if (now) draw(); else redraw(); }
  function fit() {
    const doc = view.querySelector('.pm-doc'); if (!doc) return;
    const w = (pageMm(paper.fmt)[0] / 25.4) * 96; const z = zoom || Math.min(1.25, (view.clientWidth - 12) / w); doc.style.zoom = String(z);
  }
  const ro = new ResizeObserver(() => fit()); ro.observe(view);
  async function draw() {
    const my = ++job; view.classList.add('pm-busy');
    try {
      const { el, count, long } = await buildPages(paper, { part, onGroup: part === 'paper' && paper.version === 'A' ? tools : null });
      if (my !== job) return;
      const top = view.scrollTop; clear(view).append(el); view.scrollTop = top; fit();
      bar.querySelector('.pm-count').textContent = `${questions(paper).length} questions · ${total(paper)} marks · ${count} page${count === 1 ? '' : 's'}`;
      clear(note).append(long.length ? h('p', { class: 'muted small' }, `Question ${long.join(', ')} is longer than one page, so it runs on to the next.`) : '');
    } catch (e) { if (my === job) errorToast(e); } finally { if (my === job) view.classList.remove('pm-busy'); }
  }
  function tools(g, node) {
    const b = (t, title, fn) => h('button', { type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); fn(); } }, t);
    const go = (t) => () => { tab = t; drawSide(); side.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    let kids;
    if (g.id === 'head' || g.id === 'instr') kids = [b('✎ Edit', 'Edit the heading', go('head'))];
    else if (g.i !== undefined) {
      kids = [b('✎', 'Edit', () => editItem(g.i)), b('▲', 'Move up', () => move(g.i, g.i - 1)), b('▼', 'Move down', () => move(g.i, g.i + 1)),
        g.q && !g.q.own ? b('↻', 'Swap for another like it', () => swap(g.i)) : null, b('✕', 'Remove', () => { paper.items.splice(g.i, 1); changed({ now: true }); })];
    } else return;
    node.append(h('div', { class: 'pm-tools' }, kids));
  }
  function move(i, j) { if (j < 0 || j >= paper.items.length) return; const [x] = paper.items.splice(i, 1); paper.items.splice(j, 0, x); changed({ now: true }); }
  async function swap(i) {
    const q = paper.items[i].q;
    try {
      const [n] = await fetchQs({ limit: 1, args: { p_kind: q.type === 'mcq' ? 'mcq' : 'written', p_chapters: q.chapter_code ? [q.chapter_code] : f.chapters, p_order: 'random', p_years: [], p_difficulty: null, ...(old ? {} : { p_search: null }) } });
      if (!n) { toast('No other question on this topic.', 'warn'); return; }
      paper.items[i] = { k: 'q', q: n }; changed({ now: true });
    } catch (e) { errorToast(e); }
  }

  // ---------- Top bar ----------
  const name = () => paper.info.title || 'Question paper';
  async function guard(fn) { if (!paper.items.length) { toast('Add some questions first.', 'warn'); return; } try { await fn(); } catch (e) { errorToast(e); } }
  const print = (parts) => guard(async () => { toast('Preparing the pages…'); const docs = []; for (const x of parts) docs.push((await buildPages(paper, { part: x })).el); await printPages(paper, docs, `${name()}${parts[0] === 'key' ? ' - answers' : ''}`); });
  const word = (key) => guard(async () => { toast('Making the Word file…'); const { paperDocx } = await import('../paper/word.js'); saveBlob(`${fileName(`${name()}${paper.version !== 'A' ? ` ${paper.version}` : ''}${key ? ' answers' : ''}`)}.docx`, await paperDocx(paper, { key })); toast('Saved. Open it in Word or Google Docs to edit.'); });
  function slides() {
    guard(async () => {
      const { present } = await import('../present.js'); let n = 0;
      const p = versioned(paper);
      present({ title: name(), slides: p.items.map((it) => {
        if (it.k === 'break') return null;
        if (it.k === 'section') return h('div', { class: 'ps-title' }, h('h1', it.title), h('p', it.note));
        if (it.k === 'text') return h('div', { html: richHtml(it.text) });
        n += 1; const q = { ...it.q, stem: it.q.stem.replace(/\n?\{\{(lines|space):\d+\}\}/g, '') };
        const box = h('div', { class: 'ps-q' }); const show = (k) => clear(box).append(drawn(q, { number: n, showKey: k, schemeOpen: true }), !k && (q.answer || q.mark_scheme?.length || q.explanation) ? h('button', { type: 'button', class: 'btn', onclick: () => { show(true); box.querySelectorAll('details').forEach((d) => { d.open = true; }); } }, 'Show the answer') : '');
        show(false); return box;
      }).filter(Boolean) });
    });
  }
  function drawBar() {
    const has = hasAnswers(paper);
    const keep = bar.querySelector('.pm-count')?.textContent || '';
    clear(bar).append(h('strong', { class: 'pm-count' }, keep), h('span', { class: 'grow' }),
      h('div', { class: 'px-seg small' }, [['paper', 'Paper'], ['key', 'Answers']].map(([k, l]) => h('button', { type: 'button', class: part === k ? 'on' : '', onclick: () => { part = k; drawBar(); draw(); } }, l))),
      select([{ value: 0, label: 'Fit' }, { value: 0.6, label: '60%' }, { value: 0.8, label: '80%' }, { value: 1, label: '100%' }, { value: 1.4, label: '140%' }], zoom, { 'aria-label': 'Zoom', onchange: (e) => { zoom = Number(e.target.value); fit(); } }),
      select(['A', 'B', 'C', 'D'].map((v) => ({ value: v, label: `Version ${v}` })), paper.version, { title: 'Versions B to D: same questions, multiple choice in another order', onchange: (e) => { paper.version = e.target.value; changed({ now: true }); if (paper.version !== 'A') toast('Shuffled version. Go back to Version A to edit.'); } }),
      h('button', { type: 'button', class: 'btn ghost', onclick: slides, title: 'Show the questions one by one on a big screen' }, '🖥 Present'),
      staff ? h('button', { type: 'button', class: 'btn ghost', title: 'Make an online test with these questions and assign it to a class', onclick: () => guard(async () => { await (await import('../paper/online.js')).giveOnline(paper, session); }) }, '💻 Give online') : null,
      h('button', { type: 'button', class: 'btn ghost', onclick: () => word(part === 'key') }, '⬇ Word'),
      h('button', { type: 'button', class: 'btn', onclick: () => print(part === 'key' ? ['key'] : paper.fmt.key && has ? ['paper', 'key'] : ['paper']) }, '🖨 Print / PDF'));
  }

  // ---------- Side panel ----------
  const TABS = [['find', '➕ Questions'], ['arrange', '↕ Arrange'], ['head', '🏫 Header & footer'], ['format', '🎨 Format'], ['save', '💾 Save']];
  function drawSide() {
    const top = side.scrollTop;
    clear(side).append(h('div', { class: 'pm-tabs', role: 'tablist' }, TABS.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : '', onclick: () => { tab = k; drawSide(); side.scrollTop = 0; } }, l))),
      h('div', { class: 'pm-tab' }, { find: findTab, arrange: arrangeTab, head: headTab, format: formatTab, save: saveTab }[tab]()));
    side.scrollTop = top;
  }
  const chip = (label, on, fn, title) => h('button', { type: 'button', class: `px-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), title, onclick: fn }, label);
  const flip = (list, v) => (list.includes(v) ? list.filter((z) => z !== v) : [...list, v]);

  function findTab() {
    const hasKind = (c) => (f.kind === 'mcq' ? c.mcq : f.kind === 'written' ? c.written : c.mcq + c.written);
    const groups = new Map(); (cat.chapters || []).filter(hasKind).forEach((c) => { const b = c.course === 'IGCSE' ? blockName(c.block) : (c.block || c.course); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(c); });
    const setLevel = async (l) => { f.levels = l; try { await loadCat(); } catch (e) { errorToast(e); } f.chapters = f.chapters.filter((c) => (cat.chapters || []).some((z) => z.code === c)); drawSide(); };
    const topics = h('div', { class: 'pm-topics' }, [...groups].map(([b, list]) => h('div', h('div', { class: 'px-block-name' }, b), h('div', { class: 'px-chips' }, list.map((c) => chip(`${c.code} ${c.name}`, f.chapters.includes(c.code), (e) => { f.chapters = flip(f.chapters, c.code); e.target.classList.toggle('on'); cnt.textContent = f.chapters.length ? `${f.chapters.length} picked` : 'none picked = all'; }, `${hasKind(c)} questions`))))));
    const cnt = h('small', { class: 'muted' }, f.chapters.length ? `${f.chapters.length} picked` : 'none picked = all');
    const found = h('div', { class: 'pm-found' });
    const go = async (auto) => {
      clear(found).append(h('div', { class: 'muted' }, 'Looking…'));
      try {
        const rows = await fetchQs();
        if (auto) { hits = null; rows.forEach((q) => paper.items.push({ k: 'q', q })); toast(rows.length ? `Added ${rows.length} question${rows.length === 1 ? '' : 's'}` : 'No more questions match these choices.', rows.length ? 'ok' : 'warn'); changed({ now: true }); } else hits = rows;
        drawHits();
      } catch (e) { clear(found); errorToast(e); }
    };
    const drawHits = () => {
      clear(found);
      if (left !== null && left < 100) found.append(h('p', { class: 'muted small' }, `You can load ${left} more questions today.`));
      if (!hits) return;
      if (!hits.length) { found.append(h('p', { class: 'muted' }, 'No question matches. Try fewer choices or another word.')); return; }
      found.append(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn small', onclick: () => { const used = new Set(questions(paper).map((q) => q.id)); hits.filter((q) => !used.has(q.id)).forEach((q) => paper.items.push({ k: 'q', q })); drawHits(); changed({ now: true }); } }, `Add all ${hits.length}`)));
      const used = new Set(questions(paper).map((q) => q.id));
      hits.forEach((q) => found.append(h('div', { class: `pm-hit ${used.has(q.id) ? 'used' : ''}` },
        h('div', { class: 'pm-hit-f muted small' }, h('b', q.type === 'mcq' ? 'MCQ' : 'Written'), `${q.marks} mark${Number(q.marks) === 1 ? '' : 's'}`, q.chapter_name || '', q.paper || ''),
        h('div', { class: 'pm-hit-t', html: inlineHtml(snippetText(q.stem)) }),
        h('div', { class: 'pm-hit-f' }, used.has(q.id) ? h('span', { class: 'muted small' }, '✓ In the paper')
          : h('button', { type: 'button', class: 'btn small', onclick: () => { paper.items.push({ k: 'q', q }); drawHits(); changed({ now: true }); } }, '+ Add'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => modal('Question', h('div', renderQuestion({ ...q, stem: q.stem.replace(/\n?\{\{(lines|space):\d+\}\}/g, '') }, { showKey: true })), { wide: true }) }, 'Look')))));
    };
    setTimeout(drawHits);
    return [h('h3', 'From the question bank'),
      h('div', { class: 'px-seg small' }, [['mix', 'All'], ['mcq', 'MCQ'], ['written', 'Written']].map(([k, l]) => h('button', { type: 'button', class: f.kind === k ? 'on' : '', onclick: () => { f.kind = k; drawSide(); } }, l))),
      h('div', { class: 'ws-row' }, h('div', { class: 'px-chips' }, chip('All levels', !f.levels.length, () => setLevel([])), LEVELS.map((l) => chip(l.label, f.levels.includes(l.value), () => setLevel(flip(f.levels, l.value)))))),
      h('div', { class: 'ws-row' }, h('span', { class: 'px-label' }, 'Topics '), cnt), topics,
      old ? null : field('Word in the question', h('input', { type: 'search', value: f.search, maxlength: 80, placeholder: 'e.g. transformer', oninput: (e) => { f.search = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); go(false); } } })),
      h('div', { class: 'pm-4' },
        field('Year', select([{ value: '', label: 'Any' }, ...(cat.years || []).map((y) => ({ value: y, label: String(y) }))], f.years[0] || '', { onchange: (e) => { f.years = e.target.value ? [Number(e.target.value)] : []; } })),
        field('Difficulty', select([{ value: '', label: 'Any' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], f.diff, { onchange: (e) => { f.diff = e.target.value; } })),
        field('How many', select([1, 5, 10, 15, 20, 30, 40, 60].filter((n) => n <= (cat.per_call || 60)).map((n) => ({ value: n, label: String(n) })), f.count, { onchange: (e) => { f.count = Number(e.target.value); } })),
        field('Order', select([{ value: 'random', label: 'Mixed' }, { value: 'paper', label: 'By paper' }], f.order, { onchange: (e) => { f.order = e.target.value; } }))),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => go(true) }, '✨ Add for me'), h('button', { type: 'button', class: 'btn ghost', onclick: () => go(false) }, '🔍 Show and choose')),
      found,
      h('h3', 'Your own'), h('div', { class: 'actions' }, addButtons())];
  }
  const snippetText = (s) => snippet(String(s).replace(/\{\{(lines|space):\d+\}\}|\*\*|__/g, ''), 400).replace(/\\[a-zA-Z]+\s?|[{}]/g, '');
  const addButtons = () => [['+ MCQ', () => editItem(-1, { k: 'q', q: blank('mcq') })], ['+ Written question', () => editItem(-1, { k: 'q', q: blank('structured') })], ['+ Section heading', () => editItem(-1, { k: 'section', title: 'Section A', note: '' })], ['+ Text', () => editItem(-1, { k: 'text', text: '' })], ['+ Page break', () => { paper.items.push({ k: 'break' }); changed({ now: true }); }]]
    .map(([l, fn]) => h('button', { type: 'button', class: 'btn ghost small', onclick: fn }, l));
  const blank = (type) => ({ id: `own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, own: true, type, stem: '', options: type === 'mcq' ? ['A', 'B', 'C', 'D'].map((label) => ({ label, text: '' })) : [], images: [], marks: type === 'mcq' ? 1 : 3, answer: null, mark_scheme: [], explanation: '' });

  function arrangeTab() {
    let n = 0; let from = null;
    const li = paper.items.map((it, i) => {
      const text = it.k === 'q' ? `${n += 1}. ${snippetText(it.q.stem).slice(0, 90)}` : it.k === 'section' ? it.title : it.k === 'text' ? `Text: ${it.text.slice(0, 60)}` : '— page break —';
      const b = (t, title, fn) => h('button', { type: 'button', title, 'aria-label': title, onclick: fn }, t);
      return h('li', { class: `pm-li ${it.k === 'section' ? 'sec' : ''}`, draggable: 'true',
        ondragstart: (e) => { from = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); e.currentTarget.classList.add('drag'); },
        ondragend: (e) => e.currentTarget.classList.remove('drag'), ondragover: (e) => { if (from !== null) { e.preventDefault(); e.currentTarget.classList.add('over'); } }, ondragleave: (e) => e.currentTarget.classList.remove('over'),
        ondrop: (e) => { e.preventDefault(); if (from !== null && from !== i) move(from, i); from = null; } },
      h('span', { title: text }, text), it.k === 'q' ? h('small', { class: 'muted' }, `${it.q.marks}m`) : null,
      b('▲', 'Move up', () => move(i, i - 1)), b('▼', 'Move down', () => move(i, i + 1)), it.k === 'break' ? null : b('✎', 'Edit', () => editItem(i)), b('✕', 'Remove', () => { paper.items.splice(i, 1); changed({ now: true }); }));
    });
    const qs = questions(paper);
    return [h('div', { class: 'actions' }, addButtons()),
      li.length ? h('ol', { class: 'pm-list', style: { marginTop: '.7rem' } }, li) : h('p', { class: 'muted' }, 'Nothing here yet. Add questions first.'),
      li.length ? h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost small', disabled: !(qs.some((q) => q.type === 'mcq') && qs.some((q) => q.type !== 'mcq')), title: 'Section A: multiple choice, Section B: written', onclick: () => {
          const rest = paper.items.filter((z) => z.k === 'text'); const m = paper.items.filter((z) => z.k === 'q' && z.q.type === 'mcq'); const w = paper.items.filter((z) => z.k === 'q' && z.q.type !== 'mcq'); const s = (a) => a.reduce((t, z) => t + Number(z.q.marks || 0), 0);
          paper.items = [...rest, { k: 'section', title: 'Section A', note: `Multiple choice · ${s(m)} marks` }, ...m, { k: 'section', title: 'Section B', note: `Written questions · ${s(w)} marks` }, ...w]; changed({ now: true });
        } }, 'Make Sections A and B'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: async () => { if (await confirmBox('Remove everything from this paper? Your header and format stay.', { okText: 'Remove all', danger: true })) { paper.items = []; changed({ now: true }); } } }, 'Clear all')) : null];
  }

  // Bound inputs
  const txt = (o, k, a = {}) => h(a.rows ? 'textarea' : 'input', { value: o[k], ...a, oninput: (e) => { o[k] = e.target.value; changed({ list: false }); } });
  const num = (o, k, min, max, step = 1) => h('input', { type: 'number', min, max, step, value: o[k], oninput: (e) => { const v = parseFloat(e.target.value); if (v >= min && v <= max) { o[k] = v; changed({ list: false }); } } });
  const sel = (o, k, opts, after) => select(opts.map(([value, label]) => ({ value, label })), o[k], { onchange: (e) => { const v = e.target.value; o[k] = typeof o[k] === 'number' ? Number(v) : v; changed({ now: true, list: false }); after?.(); } });
  const chk = (o, k, label) => h('label', h('input', { type: 'checkbox', checked: o[k] || null, onchange: (e) => { o[k] = e.target.checked; changed({ now: true, list: false }); } }), label);

  function headTab() {
    const { fmt, info } = paper;
    const three = (k) => h('div', { class: 'pm-3' }, ['Left', 'Centre', 'Right'].map((l, i) => field(l, txt(fmt[k], i, { maxlength: 120 }))));
    const logo = h('input', { type: 'file', accept: 'image/*', onchange: async (e) => { const x = e.target.files[0]; if (!x) return; try { fmt.logo = (await shrink(x, 420)).url; changed({ now: true }); drawSide(); } catch (er) { errorToast(er); } } });
    return [h('h3', 'School'),
      field('School name', txt(fmt, 'school', { maxlength: 140, placeholder: 'Your school’s name' })), field('Address or motto', txt(fmt, 'tagline', { maxlength: 200 })),
      h('div', { class: 'pm-logo-row' }, fmt.logo ? h('img', { src: fmt.logo, alt: 'Logo' }) : null, h('label', { class: 'btn ghost small' }, fmt.logo ? 'Change logo' : 'Add logo', Object.assign(logo, { hidden: true })), fmt.logo ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => { fmt.logo = ''; changed({ now: true }); drawSide(); } }, 'Remove') : null, fmt.logo ? h('label', { class: 'small' }, 'Height (mm) ', num(fmt, 'logoMm', 8, 45)) : null),
      h('div', { class: 'pm-2', style: { marginTop: '.6rem' } }, field('Heading style', sel(fmt, 'head', [['centre', 'Centred'], ['left', 'Left, title on the right'], ['box', 'In a box'], ['plain', 'Simple']])), h('div', { class: 'pm-checks' }, chk(fmt, 'showMeta', 'Show subject, class, time, marks'))),
      h('h3', 'This paper'), field('Title', txt(info, 'title', { maxlength: 160, placeholder: 'e.g. Mid-term examination' })),
      h('div', { class: 'pm-2' }, field('Subject', txt(info, 'subject', { maxlength: 60 })), field('Class', txt(info, 'cls', { maxlength: 60 })), field('Time', txt(info, 'time', { maxlength: 40 })), field('Date', txt(info, 'date', { maxlength: 40 })), field('Teacher', txt(info, 'teacher', { maxlength: 80 })), field('Maximum marks', txt(info, 'marks', { maxlength: 10, placeholder: `${total(paper)} (added up)` }))),
      field('Instructions (one on each line)', txt(info, 'instr', { rows: 5 })),
      h('h3', 'Students fill in'), h('div', { class: 'px-chips' }, Object.entries(FIELDS).map(([k, l]) => chip(l, fmt.fields.includes(k), () => { fmt.fields = Object.keys(FIELDS).filter((z) => (z === k ? !fmt.fields.includes(k) : fmt.fields.includes(z))); changed({ now: true }); drawSide(); }))),
      h('h3', 'Header on every page'), three('hdr'), h('div', { class: 'pm-checks' }, chk(fmt, 'hdrLine', 'Line under the header'), chk(fmt, 'hdrFirst', 'Also on the first page')),
      h('h3', 'Footer on every page'), three('ftr'), h('div', { class: 'pm-checks' }, chk(fmt, 'ftrLine', 'Line above the footer')),
      h('p', { class: 'pm-tokens' }, 'You can use: {page} {pages} {title} {school} {subject} {class} {date} {teacher} {version} {turn} ({turn} prints “[Turn over”).')];
  }
  function formatTab() {
    const { fmt } = paper;
    return [h('h3', 'Start from a ready format'), h('div', { class: 'pm-presets' },
      PRESETS.map((p) => h('button', { type: 'button', onclick: () => { const { school, tagline, logo, logoMm } = paper.fmt; const n = newPaper(p, { fmt: { school, tagline, logo, logoMm } }); paper.fmt = n.fmt; ['instr', 'time', 'title'].forEach((k) => { if (!paper.info[k] || PRESETS.some((z) => z.info[k] === paper.info[k])) paper.info[k] = n.info[k]; }); changed({ now: true }); drawSide(); } }, h('strong', p.name), h('small', p.note)))),
    h('h3', 'Page'), h('div', { class: 'pm-3' }, field('Paper', sel(fmt, 'size', Object.keys(SIZES).map((k) => [k, k]))), field('Columns', sel(fmt, 'cols', [[1, 'One'], [2, 'Two']])), field('Way up', select([{ value: '', label: 'Tall' }, { value: '1', label: 'Wide' }], fmt.landscape ? '1' : '', { onchange: (e) => { fmt.landscape = !!e.target.value; changed({ now: true, list: false }); } }))),
    h('div', { class: 'pm-4' }, field('Top (mm)', num(fmt, 'mt', 5, 50)), field('Bottom', num(fmt, 'mb', 5, 50)), field('Left', num(fmt, 'ml', 5, 50)), field('Right', num(fmt, 'mr', 5, 50))),
    h('div', { class: 'pm-checks' }, chk(fmt, 'border', 'Border round the page'), chk(fmt, 'colLine', 'Line between the two columns')), field('Watermark', txt(fmt, 'watermark', { maxlength: 30, placeholder: 'e.g. your school’s short name' })),
    h('h3', 'Text'), h('div', { class: 'pm-2' }, field('Font', sel(fmt, 'font', Object.entries(FONTS).map(([k, v]) => [k, v.label]))), field('Size (pt)', num(fmt, 'pt', 7, 20, 0.5)), field('Line spacing', num(fmt, 'line', 1, 2.5, 0.05)), field('Gap between questions (mm)', num(fmt, 'gap', 0, 40))),
    h('h3', 'Questions'), h('div', { class: 'pm-2' }, field('Numbers', sel(fmt, 'num', [['1', '1.'], ['1b', '1 (bold)'], ['Q', 'Q1'], ['Q.', 'Q1.'], [')', '1)']])), field('Choices', sel(fmt, 'opt', [['A', 'A'], ['A.', 'A.'], ['(a)', '(a)'], ['a)', 'a)']])), field('Choices in a row', sel(fmt, 'optCols', [['auto', 'Automatic'], ['1', '1'], ['2', '2'], ['4', '4']])), field('Marks', sel(fmt, 'marks', [['[]', '[3]'], ['()', '(3)'], ['word', '3 marks'], ['none', 'Hidden']]))),
    h('div', { class: 'pm-checks' }, chk(fmt, 'mcqMarks', 'Show marks on multiple choice too'), chk(fmt, 'total', 'Show totals (paper and long questions)'), chk(fmt, 'keep', 'Keep each question on one page'), chk(fmt, 'source', 'Show which past paper it is from')),
    h('h3', 'Space for answers'), h('div', { class: 'pm-3' }, field('Style', sel(fmt, 'lines', [['ruled', 'Lines'], ['dotted', 'Dotted lines'], ['blank', 'Empty space'], ['box', 'Box'], ['none', 'None']])), field('Line gap (mm)', num(fmt, 'lineMm', 5, 20, 0.5)), field('How much', sel(fmt, 'linesPer', [[0.5, 'Half'], [1, 'Normal'], [1.5, '1.5 ×'], [2, 'Double']]))),
    h('h3', 'Answers'), h('div', { class: 'pm-checks' }, chk(fmt, 'bubble', 'Add an answer sheet with circles (multiple choice)'), chk(fmt, 'key', 'Print the answers after the paper'), chk(fmt, 'keyScheme', 'Mark schemes in the answers'), chk(fmt, 'keyWhy', 'Explanations in the answers'))];
  }
  function saveTab() {
    const nm = h('input', { value: paper.name || paper.info.title, maxlength: 120, placeholder: 'Name of this paper' }); const fm = h('input', { maxlength: 60, placeholder: paper.fmt.school || 'e.g. My school, class tests' });
    const open = (p) => { paper = fixPaper(structuredClone(p)); part = 'paper'; changed({ now: true }); drawSide(); };
    const act = (fn) => () => { try { fn(); drawSide(); } catch (e) { errorToast(e); } };
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => { const x = e.target.files[0]; if (!x) return; try { if (x.size > 2e7) throw new Error('This file is too big.'); let j; try { j = JSON.parse(await x.text()); } catch { throw new Error('This is not a question paper file.'); } open(j); toast('Opened'); } catch (er) { errorToast(er); } } });
    return [h('h3', 'Save this paper'), h('div', { class: 'pm-saved' }, h('div', nm), h('button', { type: 'button', class: 'btn small', onclick: act(() => { paper.name = nm.value.trim() || name(); db.save(paper); toast('Saved in this browser'); }) }, 'Save')),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => saveBlob(`${fileName(name())}.json`, new Blob([JSON.stringify(paper)], { type: 'application/json' })) }, '⬇ Save as file'), h('label', { class: 'btn ghost small' }, '📂 Open a file', file),
        h('button', { type: 'button', class: 'btn ghost small', onclick: async () => { if (paper.items.length && !await confirmBox('Start a new paper? Save this one first if you need it.', { okText: 'Start new' })) return; const { fmt } = paper; const n = start(); paper = { ...n, fmt: structuredClone(fmt), info: { ...n.info, ...Object.fromEntries(['subject', 'teacher', 'instr', 'time'].map((k) => [k, paper.info[k]])) } }; hits = null; tab = 'find'; changed({ now: true }); drawSide(); } }, '＋ New paper')),
      h('p', { class: 'muted small' }, 'Papers are kept in this browser on this device. Use “Save as file” to move one to another computer.'),
      h('h3', 'My papers'), db.papers().length ? db.papers().map((p) => h('div', { class: 'pm-saved' }, h('div', h('strong', p.name || 'Paper'), h('div', { class: 'muted small' }, `${questions(p).length} questions · ${fmtDate(p.updated)}`)),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => open(p) }, 'Open'), h('button', { type: 'button', class: 'btn ghost small', title: 'Make a copy', onclick: () => { open({ ...p, id: '', name: `${p.name} (copy)` }); toast('This is a copy. Save it to keep it.'); } }, 'Copy'),
        h('button', { type: 'button', class: 'btn ghost small danger-text', onclick: async () => { if (await confirmBox(`Delete “${p.name}”?`, { okText: 'Delete', danger: true })) { db.remove(p.id); drawSide(); } } }, '✕'))) : h('p', { class: 'muted small' }, 'None yet.'),
      h('h3', 'My school formats'), h('p', { class: 'muted small' }, 'A format is your header, footer, logo, instructions and layout, without the questions. The newest one is used for each new paper.'),
      h('div', { class: 'pm-saved' }, h('div', fm), h('button', { type: 'button', class: 'btn small', onclick: act(() => { db.saveFormat(fm.value.trim() || paper.fmt.school || 'My format', paper); toast('Format saved'); }) }, 'Save format')),
      db.formats().map((z) => h('div', { class: 'pm-saved' }, h('div', h('strong', z.name)), h('button', { type: 'button', class: 'btn ghost small', onclick: () => { paper = fixPaper({ ...paper, fmt: structuredClone(z.fmt), info: { ...paper.info, ...z.info, title: paper.info.title || z.info.title } }); changed({ now: true }); toast('Format applied'); drawSide(); } }, 'Use'),
        h('button', { type: 'button', class: 'btn ghost small danger-text', onclick: act(() => db.removeFormat(z.name)) }, '✕')))];
  }

  // ---------- Edit one item (or add a new one, i = -1) ----------
  function editItem(i, fresh) {
    const it = structuredClone(fresh || paper.items[i]); let m;
    const done = () => { if (i < 0) paper.items.push(it); else paper.items[i] = it; m.close(); changed({ now: true }); };
    const ok = (check) => h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => { const bad = check?.(); if (bad) toast(bad, 'warn'); else done(); } }, i < 0 ? 'Add to the paper' : 'Save changes'));
    if (it.k === 'section') { m = modal('Section heading', h('div', { class: 'pm-edit' }, field('Heading', h('input', { value: it.title, maxlength: 200, oninput: (e) => { it.title = e.target.value; } })), field('Note under it', h('input', { value: it.note, maxlength: 400, placeholder: 'e.g. Answer any three questions.', oninput: (e) => { it.note = e.target.value; } })), ok())); return; }
    if (it.k === 'text') { m = modal('Text', h('div', { class: 'pm-edit' }, h('textarea', { rows: 6, value: it.text, oninput: (e) => { it.text = e.target.value; } }), h('p', { class: 'muted small' }, '**bold**, __underline__, maths between \\( and \\).'), ok(() => (it.text.trim() ? '' : 'Type some text first.')))); return; }
    const { q } = it; const prev = h('div', { class: 'pm-edit-prev' });
    const show = () => clear(prev).append(drawn({ ...q, stem: q.stem.replace(/\{\{lines:(\d+)\}\}/g, '($1 answer lines)').replace(/\{\{space:(\d+)\}\}/g, '($1 mm space)') }, { showKey: true, schemeOpen: true }));
    const live = debounce(show, 250);
    const stem = h('textarea', { rows: 9, value: q.stem.replace(/\x1f/g, ' ¦ ').replace(/\x1e/g, ' ¶ '), placeholder: 'Type the question…', oninput: () => { read(); live(); } });
    const read = () => { q.stem = stem.value.replace(/\{\{tbl:[\s\S]*?\}\}(?!\})/g, (t) => t.replace(/ ?¦ ?/g, '\x1f').replace(/ ?¶ ?/g, '\x1e')); };
    const ins = (s) => () => { stem.setRangeText(s, stem.selectionStart, stem.selectionEnd, 'end'); stem.focus(); read(); show(); };
    const pic = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => { const x = e.target.files[0]; if (!x) return; try { const s = await shrink(x, 1000, 'image/jpeg'); q.images = [...q.images, { path: s.url, placeholder: `{{f${q.images.length + 1}}}`, width: Math.min(420, s.w), height: s.h }]; ins(`\n{{f${q.images.length}}}\n`)(); } catch (er) { errorToast(er); } e.target.value = ''; } });
    const optBox = h('div');
    const drawOpts = () => clear(optBox).append(...q.options.map((o, k) => h('div', { class: 'pm-edit-opt' }, h('label', { title: 'Right answer' }, h('input', { type: 'radio', name: 'pm-key', checked: q.answer === o.label || null, onchange: () => { q.answer = o.label; show(); } }), ` ${o.label}`), h('input', { value: o.text, oninput: (e) => { o.text = e.target.value; live(); } }),
      h('button', { type: 'button', class: 'btn ghost small', 'aria-label': `Remove ${o.label}`, onclick: () => { const key = q.options.find((z) => z.label === q.answer); q.options.splice(k, 1); q.options.forEach((z, j) => { z.label = 'ABCDEFGH'[j]; }); q.answer = q.options.find((z) => z === key)?.label || null; drawOpts(); show(); } }, '✕'))),
    q.options.length < 8 ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => { q.options.push({ label: 'ABCDEFGH'[q.options.length], text: '' }); drawOpts(); } }, '+ Choice') : '');
    drawOpts();
    const scheme = h('textarea', { rows: 4, value: (q.mark_scheme || []).map((r) => [r.part, r.answer, r.marks].map((z) => String(z ?? '').replace(/\n/g, ' / ')).join(' | ')).join('\n'), placeholder: '(a) | force = mass × acceleration | 1', oninput: (e) => { q.mark_scheme = e.target.value.split('\n').filter((z) => z.trim()).map((z) => { const c = z.split('|').map((y) => y.trim()); return c.length === 1 ? { part: '', answer: c[0], marks: '' } : { part: c[0], answer: c.slice(1, c.length > 2 ? -1 : undefined).join(' | '), marks: c.length > 2 ? c[c.length - 1] : '' }; }); live(); } });
    const b = (l, fn, t) => h('button', { type: 'button', class: 'btn ghost small', title: t, onclick: fn }, l);
    m = modal(q.own ? 'Your question' : 'Edit the question', h('div', { class: 'pm-edit' },
      h('div', { class: 'pm-ins' }, b('x²', ins('\\(x^{2}\\)'), 'Maths'), b('fraction', ins('\\(\\frac{a}{b}\\)')), b('m/s²', ins('\\(\\mathrm{m/s^{2}}\\)')), b('Bold', ins('**bold**')), q.type === 'mcq' ? null : [b('[marks]', ins(' [2]'), 'Marks at the end of a line'), b('Answer lines', ins('\n{{lines:3}}\n')), b('Empty space', ins('\n{{space:40}}\n'), 'Space in mm, e.g. for a graph')], b('Table', ins('\n{{tbl:quantity ¦ unit ¶ force ¦ N ¶ energy ¦ J}}\n'), '¦ between cells, ¶ between rows'), h('label', { class: 'btn ghost small' }, '🖼 Picture', pic)),
      stem, q.type === 'mcq' ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Choices (mark the right one)'), optBox) : field('Mark scheme: part | answer | marks', scheme),
      h('div', { class: 'pm-2' }, field('Marks', h('input', { type: 'number', min: 0.5, max: 100, step: 0.5, value: q.marks, oninput: (e) => { q.marks = Math.max(0, Number(e.target.value)) || 1; live(); } })), field('Explanation (for the answers)', h('input', { value: q.explanation || '', oninput: (e) => { q.explanation = e.target.value; live(); } }))),
      h('div', { class: 'muted small' }, 'How it looks (with the answer)'), prev, ok(() => { read(); return q.stem.trim() ? '' : 'Type the question first.'; })), { wide: true });
    show();
  }

  drawSide(); drawBar(); draw();
}
