import { sb, q, rpc, imageUrl } from '../../supa.js';
import { optimizeFile } from '../../course/images.js';
import {
  h, clear, card, pageHead, modal, field, select, formData, toast, errorToast, confirmBox,
  levelLabel, levelOptions, DIFFICULTY, badge, debounce, add } from '../../ui.js';
import { renderQuestion, snippet, noShuffleReason } from '../../render.js';
import { flagDialog, countsFor } from '../../flags.js';

const PAGE = 25;

export async function loadLookups() {
  const [chapters, papers] = await Promise.all([
    q(sb.from('chapters').select('*').order('sort_order')),
    q(sb.from('papers').select('id, code, title, year, session').order('year', { ascending: false }).order('code')),
  ]);
  return { chapters, papers };
}

const NO_SQL = /bulk_update_questions|question_tags|Could not find the function|schema cache/i;
const sqlHint = (e) => (NO_SQL.test(e.message) ? new Error('Run SQL 0021 (supabase/migrations/0021_insights.sql) in Supabase to switch this on.') : e);

// Shared filter bar + paged list. Used here and in the test builder.
// opts: {onPick(question) -> adds to a test, pickedIds:Set, admin,
//        bulk: true -> tick boxes and bulk actions (admin question bank)}
export function questionBrowser(look, opts = {}) {
  const f = { text: '', paper: '', chapter: '', type: '', difficulty: '', level: '', active: 'true', tag: '' };
  let page = 0;
  let lastCount = 0;
  let pageIds = [];
  const chosen = new Set();
  const listBox = h('div');
  const pager = h('div', { class: 'pager' });
  const bulkBar = h('div', { class: 'bulk-bar', hidden: true });

  function applyFilters(qry) {
    if (f.paper) qry = qry.eq('paper_id', f.paper);
    if (f.chapter) qry = qry.eq('chapter_code', f.chapter);
    if (f.type) qry = qry.eq('type', f.type);
    if (f.difficulty) qry = qry.eq('difficulty', Number(f.difficulty));
    if (f.level === 'none') qry = qry.is('level', null);
    else if (f.level) {
      // A class also sees chapters it revises (e.g. IGCSE 2 revises blocks 1-3).
      const codes = look.chapters.filter((c) => (c.levels || []).includes(f.level)).map((c) => `"${c.code}"`);
      qry = codes.length ? qry.or(`level.eq.${f.level},chapter_code.in.(${codes.join(',')})`) : qry.eq('level', f.level);
    }
    if (f.active) qry = qry.eq('is_active', f.active === 'true');
    if (f.text) {
      const t = `%${f.text.replace(/[%,()]/g, ' ')}%`;
      qry = /^\d{4}\//.test(f.text) ? qry.ilike('source_ref', t) : qry.ilike('stem', t);
    }
    if (f.tag === '__none') qry = qry.eq('tags', '{}');
    else if (f.tag) qry = qry.contains('tags', [f.tag]);
    return qry;
  }

  async function run() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    const qry = applyFilters(sb.from('questions')
      .select('id, source_ref, type, stem, options, answer, marks, chapter_code, difficulty, level, images, is_active, question_number, mark_scheme, explanation, shuffle_choices, dup_key, tags, paper:papers(code)', { count: 'exact' })
      .order('created_at', { ascending: false }).order('source_ref').order('question_number'));
    const { data, error, count } = await qry.range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) { errorToast(error); return; }
    lastCount = count || 0;
    pageIds = data.map((r) => r.id);
    drawBulk();
    clear(listBox);
    if (!data.length) listBox.append(h('div', { class: 'empty' }, 'No questions match.'));
    const nodes = new Map(data.map((row) => [row.id, rowNode(row)]));
    for (const n of nodes.values()) listBox.append(n);
    // Student reports on these questions (migration 0019): a ⚑ badge with the open count.
    countsFor([...nodes.keys()]).then((counts) => {
      for (const [id, c] of counts) {
        nodes.get(id)?.querySelector('.q-row-meta')?.append(h('a', {
          class: `badge flag-count ${c.open ? 'bad' : ''}`, href: `#/staff/flags?q=${id}`, onclick: (e) => e.stopPropagation(),
          title: `${c.open} open report(s), ${c.total} in total`,
        }, `⚑ ${c.open ? c.open : c.total}${c.open ? ' open' : ''}`));
      }
    });
    markRepeats(data, nodes);
    clear(pager).append(
      h('span', { class: 'muted small' }, `${count} question${count === 1 ? '' : 's'}`),
      h('button', { class: 'btn ghost small', disabled: page === 0 || null, onclick: () => { page--; run(); } }, '‹ Prev'),
      h('span', { class: 'small' }, `Page ${page + 1} of ${Math.max(1, Math.ceil(count / PAGE))}`),
      h('button', { class: 'btn ghost small', disabled: (page + 1) * PAGE >= count || null, onclick: () => { page++; run(); } }, 'Next ›'));
  }

  // The same question printed in another paper has the same dup_key. It is kept in
  // both papers, but a test, worksheet or practice set never uses both copies.
  async function markRepeats(rows, nodes) {
    const keys = [...new Set(rows.map((r) => r.dup_key).filter(Boolean))];
    if (!keys.length) return;
    const { data: copies } = await sb.from('questions').select('id, dup_key, source_ref, paper:papers(code)').in('dup_key', keys);
    for (const row of rows) {
      const others = (copies || []).filter((c) => c.dup_key === row.dup_key && c.id !== row.id).map((c) => c.source_ref || c.paper?.code || 'another question');
      if (others.length) {
        nodes.get(row.id)?.querySelector('.q-row-meta')?.append(h('span', { class: 'badge info', title: `Same question as ${others.join(', ')}. Only one copy is used in a test, worksheet or practice set.` },
          `Repeated: also in ${others.join(', ')}`));
      }
    }
  }

  function rowNode(row) {
    const picked = opts.pickedIds?.has(row.id);
    const tick = opts.bulk ? h('input', { type: 'checkbox', class: 'q-row-tick', checked: chosen.has(row.id), 'aria-label': 'Select question',
      onclick: (e) => e.stopPropagation(),
      onchange: (e) => { if (e.target.checked) chosen.add(row.id); else chosen.delete(row.id); e.target.closest('.q-row').classList.toggle('chosen', e.target.checked); drawBulk(); } }) : null;
    return h('div', { class: `q-row ${row.is_active ? '' : 'inactive'} ${chosen.has(row.id) ? 'chosen' : ''}` },
      tick,
      h('div', { class: 'q-row-main', onclick: () => opts.onOpen ? opts.onOpen(row, run) : null },
        h('div', { class: 'q-row-meta' },
          badge(row.type === 'mcq' ? 'MCQ' : 'Structured', row.type === 'mcq' ? 'info' : 'warn'),
          row.chapter_code ? badge(row.chapter_code) : null,
          row.difficulty ? badge(DIFFICULTY[row.difficulty]) : null,
          row.level ? badge(levelLabel(row.level)) : null,
          h('span', { class: 'muted small' }, row.source_ref || row.paper?.code || ''),
          h('span', { class: 'muted small' }, `${row.marks} mk`),
          row.images?.length ? h('span', { class: 'muted small' }, '🖼') : null,
          row.is_active ? null : badge('Hidden', 'bad'),
          (row.tags || []).map((t) => h('button', { type: 'button', class: 'tag-chip', title: `Show only “${t}”`,
            onclick: (e) => { e.stopPropagation(); tagInput.value = t; f.tag = t; page = 0; run(); } }, `#${t}`))),
        h('div', { class: 'q-row-text' }, snippet(row.stem))),
      opts.onPick ? h('button', { class: `btn small ${picked ? 'ghost' : ''}`, disabled: picked || null, onclick: (e) => {
        e.stopPropagation(); opts.onPick(row); e.target.disabled = true; e.target.textContent = 'Added'; e.target.classList.add('ghost');
      } }, picked ? 'Added' : '+ Add') : null);
  }

  // ---------- Tag filter ----------
  const tagList = h('datalist', { id: `tags-${Math.random().toString(36).slice(2)}` });
  const tagInput = h('input', { type: 'search', placeholder: 'Tag', list: tagList.id, class: 'tag-filter', 'aria-label': 'Filter by tag',
    // Picking from the list (or clearing) filters at once; a typed tag filters on Enter.
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); f.tag = e.target.value.trim(); page = 0; run(); } },
    oninput: debounce((e) => { const v = e.target.value.trim(); if ((!v || knownTags.has(v)) && v !== f.tag) { f.tag = v; page = 0; run(); } }, 300) });
  const knownTags = new Set();
  const loadTags = () => rpc('question_tags').then((tags) => {
    knownTags.clear();
    clear(tagList).append([h('option', { value: '__none' }, 'No tags'), ...(tags || []).map((t) => { knownTags.add(t.tag); return h('option', { value: t.tag }, `${t.tag} (${t.n})`); })]);
    knownTags.add('__none');
  }).catch(() => { /* before SQL 0021: free-typed tags still filter */ });
  loadTags();

  // ---------- Bulk actions (admin) ----------
  function drawBulk() {
    if (!opts.bulk) return;
    const onPage = pageIds.filter((id) => chosen.has(id)).length;
    bulkBar.hidden = false;
    clear(bulkBar).append(
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pageIds.length > 0 && onPage === pageIds.length,
        indeterminate: onPage > 0 && onPage < pageIds.length, disabled: !pageIds.length || null,
        onchange: (e) => {
          pageIds.forEach((id) => (e.target.checked ? chosen.add(id) : chosen.delete(id)));
          listBox.querySelectorAll('.q-row-tick').forEach((t) => { t.checked = e.target.checked; t.closest('.q-row').classList.toggle('chosen', e.target.checked); });
          drawBulk();
        } }), 'This page'),
      chosen.size ? h('strong', `${chosen.size} selected`) : h('span', { class: 'muted small' }, 'Tick questions to change many at once'),
      lastCount > chosen.size && lastCount <= 5000 ? h('button', { type: 'button', class: 'link small', onclick: selectAllMatching }, `Select all ${lastCount} matching`) : null,
      chosen.size ? h('button', { type: 'button', class: 'link small', onclick: () => { chosen.clear(); run(); } }, 'Clear') : null,
      h('span', { class: 'bulk-grow' }),
      chosen.size ? [
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => bulk({ is_active: false }, 'Hidden') }, 'Hide'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => bulk({ is_active: true }, 'Shown') }, 'Show'),
        select([{ value: '', label: 'More changes…' }, { value: 'chapter', label: 'Set chapter' }, { value: 'difficulty', label: 'Set difficulty' },
          { value: 'level', label: 'Set level' }, { value: 'add_tag', label: 'Add a tag' }, { value: 'remove_tag', label: 'Remove a tag' }], '',
        { class: 'small-select', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) bulkDialog(v); } }),
      ] : null);
  }

  async function selectAllMatching() {
    try {
      // The server returns at most 1000 rows at a time.
      for (let from = 0; ; from += 1000) {
        const ids = await q(applyFilters(sb.from('questions').select('id')).order('id').range(from, from + 999));
        ids.forEach((r) => chosen.add(r.id));
        if (ids.length < 1000) break;
      }
      run();
    } catch (e) { errorToast(e); }
  }

  async function bulk(changes, done) {
    const n = chosen.size;
    if (changes.is_active === false && !(await confirmBox(`Hide ${n} question(s)? Hidden questions stay in existing tests but cannot be added to new ones or practised.`, { okText: 'Hide' }))) return false;
    try {
      const changed = await rpc('bulk_update_questions', { p_ids: [...chosen], p_changes: changes });
      toast(`${done}: ${changed} question${changed === 1 ? '' : 's'}`);
      if ('add_tags' in changes || 'remove_tags' in changes) loadTags();
      run();
      return true;
    } catch (e) { errorToast(sqlHint(e)); return false; }
  }

  function bulkDialog(kind) {
    let input; let title; let make;
    if (kind === 'chapter') {
      title = 'Set chapter';
      input = select([{ value: '', label: '— no chapter —' }, ...look.chapters.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }))], '');
      make = () => [{ chapter_code: input.value || null }, 'Chapter set'];
    } else if (kind === 'difficulty') {
      title = 'Set difficulty';
      input = select([{ value: '', label: '— not set —' }, { value: '1', label: 'Easy' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Hard' }], '2');
      make = () => [{ difficulty: input.value ? Number(input.value) : null }, 'Difficulty set'];
    } else if (kind === 'level') {
      title = 'Set level';
      input = select(levelOptions('— no level —'), '');
      make = () => [{ level: input.value || null }, 'Level set'];
    } else {
      const adding = kind === 'add_tag';
      title = adding ? 'Add a tag' : 'Remove a tag';
      input = h('input', { list: tagList.id, placeholder: 'e.g. needs-figure, revision, hard', required: true, maxlength: 60 });
      make = () => {
        const tags = input.value.split(',').map((t) => t.trim()).filter((t) => t && t !== '__none');
        if (!tags.length) { toast('Type a tag', 'err'); return null; }
        return [adding ? { add_tags: tags } : { remove_tags: tags }, adding ? 'Tag added' : 'Tag removed'];
      };
    }
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const m2 = make(); if (!m2) return;
      if (await bulk(...m2)) m.close();
    } },
    h('p', { class: 'muted' }, `Applies to the ${chosen.size} selected question(s).`),
    field(title, input, kind.endsWith('tag') ? 'Several tags: separate with commas.' : null),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Apply')));
    const m = modal(title, form);
    input.focus();
  }

  const set = (k) => (e) => { f[k] = e.target.value; page = 0; run(); };
  const bar = h('div', { class: 'filters' },
    h('input', { type: 'search', placeholder: 'Search text or paper ref', oninput: debounce((e) => { f.text = e.target.value.trim(); page = 0; run(); }, 350) }),
    select([{ value: '', label: 'All papers' }, ...look.papers.map((p) => ({ value: p.id, label: p.code }))], '', { onchange: set('paper') }),
    select([{ value: '', label: 'All chapters' }, ...look.chapters.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }))], '', { onchange: set('chapter') }),
    select([{ value: '', label: 'Any type' }, { value: 'mcq', label: 'MCQ' }, { value: 'structured', label: 'Structured' }], '', { onchange: set('type') }),
    select([{ value: '', label: 'Any difficulty' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], '', { onchange: set('difficulty') }),
    select([{ value: '', label: 'Any level' }, ...levelOptions().slice(1), { value: 'none', label: 'No level set' }], '', { onchange: set('level') }),
    h('span', { class: 'tag-filter-wrap' }, tagInput, tagList),
    opts.admin ? select([{ value: 'true', label: 'Visible' }, { value: 'false', label: 'Hidden' }, { value: '', label: 'Visible + hidden' }], 'true', { onchange: set('active') }) : null);

  run();
  return { el: h('div', bar, bulkBar, listBox, pager), refresh: run };
}

export default async function questions(root, { session, query }) {
  const admin = session.profile.role === 'admin';
  const look = await loadLookups();

  const browser = questionBrowser(look, { admin, bulk: admin, onOpen: (row, refresh) => preview(row, refresh) });

  function preview(row, refresh) {
    const body = h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, [row.source_ref, row.paper?.code, row.chapter_code && look.chapters.find((c) => c.code === row.chapter_code)?.name].filter(Boolean).join(' · ')),
      renderQuestion(row, { showKey: true, schemeOpen: true }),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: () => flag(row) }, 'Flag a problem'),
        admin ? h('button', { class: 'btn', onclick: () => { m.close(); editQuestion(row, refresh); } }, 'Edit') : null));
    const m = modal('Question', body, { wide: true });
  }

  const flag = (row) => flagDialog(row, { place: 'bank', label: row.source_ref || row.paper?.code || 'Question bank' });

  async function editQuestion(row, refresh) {
    const full = row?.id ? await q(sb.from('questions').select('*').eq('id', row.id).single()) : null;
    questionEditor(full, look, () => (refresh || browser.refresh)());
  }

  function bulkLevel() {
    const chosen = h('div', { class: 'check-list tall' }, look.chapters.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: c.code }), `${c.code} ${c.name}`)));
    const lvl = select(levelOptions('No level'), 'igcse1');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const codes = [...chosen.querySelectorAll('input:checked')].map((i) => i.value);
      if (!codes.length) return toast('Pick at least one chapter', 'err');
      try {
        const level = lvl.value || null;
        await q(sb.from('questions').update({ level }).in('chapter_code', codes));
        await q(sb.from('chapters').update({ levels: level ? [level] : [] }).in('code', codes));
        toast(`Level set for ${codes.length} chapter(s)`); m.close(); browser.refresh();
      } catch (err) { errorToast(err); }
    } },
    h('p', { class: 'muted' }, 'Set the class level for every question in the chosen chapters, e.g. tick the chapters you teach in Sec 3 and choose IGCSE 1.'),
    field('Level', lvl), field('Chapters', chosen),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Apply')));
    const m = modal('Set level by chapter', form, { wide: true });
  }

  add(root, 
    pageHead('Question bank', admin ? 'Browse, add and edit questions, answers, figures, chapters and difficulty.' : 'Browse questions. Use “Flag a problem” to report an issue.',
      admin ? h('button', { class: 'btn ghost', onclick: bulkLevel }, 'Set level by chapter') : null,
      admin ? h('button', { class: 'btn', onclick: () => editQuestion(null) }, '+ New question') : null),
    card(null, browser.el));

  // Opened from a report: #/staff/questions?q=<id> (admin: &edit=1 opens the editor).
  const openId = query?.get('q');
  if (openId) {
    try {
      const row = await q(sb.from('questions').select('*, paper:papers(code)').eq('id', openId).single());
      if (admin && query.get('edit') === '1') editQuestion(row); else preview(row, browser.refresh);
    } catch (e) { errorToast(e); }
  }
}

// ---------- Editor (admin) ----------
export function questionEditor(qn, look, onSaved, presetPaper = null) {
  const isNew = !qn;
  qn = qn || { type: 'mcq', stem: '', options: ['A', 'B', 'C', 'D'].map((l) => ({ label: l, text: '' })), answer: '', marks: 1, mark_scheme: [], images: [], difficulty: 2, is_active: true, paper_id: presetPaper };
  let images = [...(qn.images || [])];
  const previewBox = h('div', { class: 'preview-box' });
  const shuffleHint = h('span');

  const opts = h('div', { class: 'stack small-gap' });
  const optRow = (o) => h('div', { class: 'opt-edit' }, h('input', { class: 'opt-l', value: o.label, size: 2 }), h('input', { class: 'opt-t', value: o.text, placeholder: 'Option text' }),
    h('button', { class: 'icon-btn', type: 'button', title: 'Remove', onclick: (e) => { e.target.closest('.opt-edit').remove(); updatePreview(); } }, '✕'));
  (qn.options || []).forEach((o) => opts.append(optRow(o)));
  const readOpts = () => [...opts.querySelectorAll('.opt-edit')].map((r) => ({ label: r.querySelector('.opt-l').value.trim(), text: r.querySelector('.opt-t').value })).filter((o) => o.label);

  const scheme = h('textarea', { name: 'scheme', rows: 5, placeholder: 'One line per part:  part | marks | accepted answer\n(a) | B1 | acceleration AND velocity' });
  scheme.value = (qn.mark_scheme || []).map((r) => `${r.part || ''} | ${r.marks || ''} | ${r.answer || ''}`).join('\n');
  const readScheme = () => scheme.value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p.some(Boolean))
    .map(([part, marks, ...rest]) => ({ part: part || '', marks: marks || '', answer: rest.join(' | ') }));

  const imgList = h('div', { class: 'img-list' });
  const drawImgs = () => {
    clear(imgList).append(images.map((im, i) => h('div', { class: 'img-item' },
      h('img', { src: imgSrc(im.path) }),
      h('select', { onchange: (e) => { im.placeholder = e.target.value; updatePreview(); } },
        ['{{figure}}', '{{f1}}', '{{f2}}', '{{f3}}', 'full-question'].map((p) => h('option', { value: p, selected: im.placeholder === p }, p))),
      h('button', { class: 'icon-btn', type: 'button', title: 'Remove image', onclick: () => { images.splice(i, 1); drawImgs(); updatePreview(); } }, '✕'))));
  };
  const imgSrc = (path) => imageUrl(path);
  const upload = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/svg+xml,image/webp', multiple: true, onchange: async (e) => {
    for (const original of e.target.files) {
      const file = await optimizeFile(original);  // smaller picture, text and lines kept sharp
      const path = `custom/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error } = await sb.storage.from('question-images').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });
      if (error) { errorToast(error); continue; }
      const dims = await new Promise((res) => { const im = new Image(); im.onload = () => res({ width: im.naturalWidth, height: im.naturalHeight }); im.onerror = () => res({}); im.src = URL.createObjectURL(file); });
      images.push({ path, placeholder: '{{figure}}', ...dims });
    }
    e.target.value = ''; drawImgs(); updatePreview();
  } });

  const typeSel = select([{ value: 'mcq', label: 'Multiple choice' }, { value: 'structured', label: 'Structured (marked by teacher)' }], qn.type, { name: 'type' });
  const form = h('form', { class: 'editor', onsubmit: save, oninput: debounce(() => updatePreview(), 300) },
    h('div', { class: 'grid-3' },
      field('Type', typeSel),
      field('Paper', select([{ value: '', label: '— none —' }, ...look.papers.map((p) => ({ value: p.id, label: p.code }))], qn.paper_id || '', { name: 'paper_id' })),
      field('Question no.', h('input', { name: 'question_number', type: 'number', min: 0, value: qn.question_number ?? '' }))),
    field('Question text', h('textarea', { name: 'stem', rows: 7, required: true, value: qn.stem }),
      'Put {{figure}} where an image goes and \\( ... \\) around maths. Tables imported from the bank are kept as they are.'),
    h('div', { class: 'mcq-only' }, h('div', { class: 'field-label' }, 'Options'), opts,
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => { const n = readOpts().length; opts.append(optRow({ label: String.fromCharCode(65 + n), text: '' })); } }, '+ Option'),
      h('div', { class: 'grid-2' },
        field('Correct answer', h('input', { name: 'answer', value: qn.answer || '', size: 3, placeholder: 'e.g. B' })),
        field('Choice order in tests & quizzes', select([
          { value: '', label: 'Automatic' },
          { value: 'never', label: 'Always keep this order' },
          { value: 'always', label: 'Always shuffle' },
        ], qn.shuffle_choices === false ? 'never' : qn.shuffle_choices === true ? 'always' : '', { name: 'shuffle_choices' }), shuffleHint))),
    h('div', { class: 'structured-only' }, field('Mark scheme', scheme)),
    h('div', { class: 'grid-3' },
      field('Marks', h('input', { name: 'marks', type: 'number', min: 0, step: '0.5', value: qn.marks ?? 1, required: true })),
      field('Chapter', select([{ value: '', label: '— none —' }, ...look.chapters.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }))], qn.chapter_code || '', { name: 'chapter_code' })),
      field('Difficulty', select([{ value: '', label: '—' }, { value: 1, label: 'Easy' }, { value: 2, label: 'Medium' }, { value: 3, label: 'Hard' }], qn.difficulty ?? '', { name: 'difficulty' }))),
    h('div', { class: 'grid-3' },
      field('Level', select(levelOptions(), qn.level || '', { name: 'level' })),
      field('Topic (optional)', h('input', { name: 'topic', value: qn.topic || '' })),
      field('Tags (comma separated)', h('input', { name: 'tags', value: (qn.tags || []).join(', ') }))),
    field('Images', h('div', imgList, upload)),
    field('Explanation / worked solution (optional)', h('textarea', { name: 'explanation', rows: 3, value: qn.explanation || '' })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', checked: qn.is_active }), 'Visible (untick to hide from test building)'),
    h('div', { class: 'actions split' },
      isNew ? h('span') : h('button', { class: 'btn ghost danger-text', type: 'button', onclick: del }, 'Delete'),
      h('button', { class: 'btn', type: 'submit' }, isNew ? 'Create question' : 'Save changes')));

  const syncType = () => { form.classList.toggle('is-structured', typeSel.value === 'structured'); };
  typeSel.addEventListener('change', syncType);
  syncType();
  drawImgs();

  function current() {
    const d = formData(form);
    return {
      type: d.type, paper_id: d.paper_id || null, question_number: d.question_number === '' ? null : Number(d.question_number),
      stem: d.stem, options: d.type === 'mcq' ? readOpts() : [], answer: d.type === 'mcq' ? (d.answer || '').trim().toUpperCase() || null : null,
      mark_scheme: d.type === 'structured' ? readScheme() : [], marks: Number(d.marks || 0),
      chapter_code: d.chapter_code || null, difficulty: d.difficulty ? Number(d.difficulty) : null, level: d.level || null,
      topic: d.topic || null, tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
      images, explanation: d.explanation || null, is_active: d.is_active,
      shuffle_choices: d.shuffle_choices === 'never' ? false : d.shuffle_choices === 'always' ? true : null,
    };
  }
  function updatePreview() {
    try {
      const c = current();
      const why = noShuffleReason({ ...c, shuffle_choices: null });
      shuffleHint.textContent = c.shuffle_choices === false ? 'Choices always appear as A, B, C, D here.'
        : c.shuffle_choices === true ? (why ? `Careful: automatic would keep the order because ${why}.` : 'Choices are shuffled for each student.')
          : why ? `Keeps its order: ${why}.` : 'Choices are shuffled for each student (A–D letters are re-lettered on screen; marking uses the real answer).';
    } catch (_) { /* ignore */ }
    try { clear(previewBox).append(h('div', { class: 'muted small' }, 'Preview'), renderQuestion({ id: 'preview', ...current() }, { showKey: true, schemeOpen: true })); } catch (_) { /* ignore */ }
  }
  async function save(e) {
    e.preventDefault();
    const row = current();
    if (row.type === 'mcq' && row.answer && !row.options.some((o) => o.label === row.answer)) return toast('The correct answer must match one of the option letters', 'err');
    try {
      if (isNew) await q(sb.from('questions').insert(row));
      else await q(sb.from('questions').update(row).eq('id', qn.id));
      toast('Question saved'); m.close(); onSaved?.();
    } catch (err) { errorToast(err); }
  }
  async function del() {
    if (!(await confirmBox('Delete this question permanently? If it is used in a test, hide it instead.', { danger: true, okText: 'Delete' }))) return;
    try { await q(sb.from('questions').delete().eq('id', qn.id)); toast('Deleted'); m.close(); onSaved?.(); } catch (err) {
      errorToast(/foreign key|violates/i.test(err.message) ? new Error('This question is used in a test. Untick “Visible” to hide it instead.') : err);
    }
  }
  const m = modal(isNew ? 'New question' : `Edit ${qn.source_ref || 'question'}`, h('div', { class: 'editor-layout' }, form, previewBox), { wide: true });
  updatePreview();
}
