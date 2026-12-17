// Staff: course builder. Chapters (modules) and their pages; drag to reorder.
import { sb, q } from '../../supa.js';
import { h, add, clear, modal, field, select, errorToast, toast, confirmBox, badge, levelLabel, fmtDate, table } from '../../ui.js';
import { loadCourseTree, coverStyle, KINDS, kindOptions, progressBar, stats } from '../../course/data.js';
import { TEMPLATES } from '../../course/blocks.js';
import { courseForm } from './courses.js';
import { SIMS } from '../../../sims/catalog.js';
import { planSims, applyPlan, newPageTitle } from '../../course/place-sims.js';
import { topicsForCourse } from '../../course/syllabus.js';

export default async function courseEdit(root, { params, session, query }) {
  let tree;
  let tab = query.get('tab') || 'content';
  const reload = async () => { tree = await loadCourseTree(params.id, null); draw(); };
  const canEdit = () => session.profile.role === 'admin' || tree.course.created_by === session.user.id;

  async function renumber(rows) {
    await Promise.all(rows.map((r, i) => q(sb.from(r.table).update(r.patch ? { ...r.patch, sort_order: i } : { sort_order: i }).eq('id', r.id))));
  }

  // ---------- Chapters & pages ----------
  async function addChapter(title) {
    await q(sb.from('course_chapters').insert({ course_id: tree.course.id, title, sort_order: tree.chapters.length }));
    await reload();
  }

  function newPage(ch) {
    const err = h('div', { class: 'form-error' });
    const titleIn = h('input', { name: 'title', required: true, placeholder: 'e.g. Speed and velocity' });
    const kindSel = select(kindOptions, 'notes', { name: 'kind' });
    const tplSel = select(Object.entries(TEMPLATES).map(([value, t]) => ({ value, label: t.label })), 'notes', { name: 'tpl' });
    const form = h('form', { class: 'stack' },
      field('Page title', titleIn), h('div', { class: 'grid-2' }, field('Type', kindSel), field('Start from', tplSel)),
      err, h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Create and open editor')));
    const m = modal(`New page in “${ch.title}”`, form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const t = TEMPLATES[tplSel.value];
      try {
        const pg = await q(sb.from('course_pages').insert({
          course_id: tree.course.id, chapter_id: ch.id, title: titleIn.value.trim(), kind: kindSel.value,
          content: t.html(titleIn.value.trim()), editor: t.code ? 'code' : 'composer', sort_order: ch.pages.length, published: false,
        }).select('id').single());
        m.close();
        location.hash = `#/staff/pages/${pg.id}/edit`;
      } catch (ex) { err.textContent = ex.message; }
    };
  }

  let syllabus = null;
  async function pickTopics(ch) {
    syllabus = syllabus || await q(sb.from('chapters').select('code, name, block, sort_order').order('sort_order'));
    const topics = topicsForCourse(tree.course.levels, syllabus);
    const alevel = topics.some((c) => /^A/.test(c.code));
    const cur = new Set([...(ch.syllabus_codes || []), ...(ch.syllabus_code ? [ch.syllabus_code] : [])]);
    const blocks = [...new Set(topics.map((c) => c.block || 'Other'))];
    const form = h('form', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Students get “Practice PYQs” and a 20-question “Topic quiz” using past paper MCQs from the topics you tick.'),
      alevel ? h('p', { class: 'muted small' }, 'Cambridge AS & A Level Physics (9702) topics. Practice appears for students once 9702 past-paper questions tagged with these topics are in the question bank.') : null,
      h('div', { class: 'topic-pick' }, blocks.map((b) => h('fieldset', h('legend', b),
        topics.filter((c) => (c.block || 'Other') === b).map((c) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', name: c.code, checked: cur.has(c.code) }), h('strong', c.code), ' ', c.name))))),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save topics')));
    const m = modal(`Past paper topics for “${ch.title}”`, form, { wide: true });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const codes = [...form.querySelectorAll('input:checked')].map((x) => x.name);
      try {
        await q(sb.from('course_chapters').update({ syllabus_codes: codes, syllabus_code: null }).eq('id', ch.id));
        m.close(); toast('Topics saved'); reload();
      } catch (ex) { errorToast(new Error(/syllabus_codes/.test(ex.message) ? 'Run the SQL file 0007_pyq.sql in Supabase first.' : ex.message)); }
    };
  }

  const rename = (current, label) => new Promise((resolve) => {
    const input = h('input', { value: current, required: true });
    const form = h('form', { class: 'stack' }, field(label, input), h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save')));
    const m = modal('Rename', form, { onClose: () => resolve(null) });
    form.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); m.close(); resolve(v || null); };
  });

  const toggle = (on, onChange, labels = ['Published', 'Hidden']) => h('button', {
    class: `switch ${on ? 'on' : ''}`, type: 'button', title: on ? 'Visible to students. Click to hide.' : 'Hidden from students. Click to publish.',
    onclick: (e) => { e.stopPropagation(); e.preventDefault(); onChange(!on); },
  }, h('span', { class: 'switch-knob' }), h('span', { class: 'switch-text' }, on ? labels[0] : labels[1]));

  // Drag and drop (pages between/within chapters, chapters within course)
  let drag = null;
  function dropIndicator(el, before) {
    root.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    if (el) el.classList.add(before ? 'drop-before' : 'drop-after');
  }

  function pageRow(p, ch) {
    const row = h('li', { class: 'b-page', draggable: canEdit() ? 'true' : 'false', 'data-id': p.id },
      canEdit() ? h('span', { class: 'grip', title: 'Drag to move' }, '⋮⋮') : null,
      h('span', { class: 'kind-icon', title: KINDS[p.kind]?.label }, KINDS[p.kind]?.icon || '📄'),
      h('a', { class: 'b-page-title', href: `#/staff/pages/${p.id}/edit` }, p.title),
      p.minutes ? h('span', { class: 'muted small' }, `${p.minutes} min`) : null,
      h('span', { class: 'muted small hide-sm' }, `edited ${fmtDate(p.updated_at, false)}`),
      canEdit() ? toggle(p.published, async (v) => { await q(sb.from('course_pages').update({ published: v }).eq('id', p.id)); reload(); }) : badge(p.published ? 'Published' : 'Draft', p.published ? 'good' : 'warn'),
      h('a', { class: 'icon-btn', href: `#/staff/learn/page/${p.id}`, title: 'Preview as student' }, '👁'),
      canEdit() ? h('button', { class: 'icon-btn', title: 'Delete page', onclick: async () => {
        if (!(await confirmBox(`Delete the page “${p.title}”? Student progress on it is removed too.`, { okText: 'Delete', danger: true }))) return;
        await q(sb.from('course_pages').delete().eq('id', p.id)); toast('Page deleted'); reload();
      } }, '🗑') : null);
    row.addEventListener('dragstart', (e) => { drag = { type: 'page', id: p.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); row.classList.add('dragging'); e.stopPropagation(); });
    row.addEventListener('dragend', () => { row.classList.remove('dragging'); dropIndicator(null); });
    row.addEventListener('dragover', (e) => {
      if (drag?.type !== 'page') return;
      e.preventDefault(); e.stopPropagation();
      const r = row.getBoundingClientRect();
      dropIndicator(row, e.clientY < r.top + r.height / 2);
    });
    row.addEventListener('drop', (e) => {
      if (drag?.type !== 'page') return;
      e.preventDefault(); e.stopPropagation();
      const r = row.getBoundingClientRect();
      movePage(drag.id, ch, ch.pages.indexOf(p) + (e.clientY < r.top + r.height / 2 ? 0 : 1));
    });
    return row;
  }

  async function movePage(pageId, toCh, index) {
    dropIndicator(null);
    const moving = tree.pages.find((x) => x.id === pageId);
    if (!moving) return;
    const list = toCh.pages.filter((x) => x.id !== pageId);
    const oldIdx = toCh.pages.findIndex((x) => x.id === pageId);
    const at = oldIdx !== -1 && oldIdx < index ? index - 1 : index;
    list.splice(at, 0, moving);
    try {
      await renumber(list.map((x) => ({ table: 'course_pages', id: x.id, patch: x.id === pageId && moving.chapter_id !== toCh.id ? { chapter_id: toCh.id } : null })));
      await reload();
    } catch (e) { errorToast(e); }
  }

  function chapterBox(ch, i) {
    const s = stats(ch.pages, new Map());
    const list = h('ol', { class: 'b-pages' }, ch.pages.map((p) => pageRow(p, ch)));
    list.addEventListener('dragover', (e) => { if (drag?.type === 'page') { e.preventDefault(); if (!ch.pages.length) list.classList.add('drop-into'); } });
    list.addEventListener('dragleave', () => list.classList.remove('drop-into'));
    list.addEventListener('drop', (e) => { if (drag?.type === 'page') { e.preventDefault(); list.classList.remove('drop-into'); movePage(drag.id, ch, ch.pages.length); } });
    const box = h('section', { class: 'b-chapter', 'data-id': ch.id },
      h('header', { class: 'b-chapter-head', draggable: canEdit() ? 'true' : 'false' },
        canEdit() ? h('span', { class: 'grip', title: 'Drag to reorder chapters' }, '⋮⋮') : null,
        h('span', { class: 'module-num' }, String(i + 1)),
        h('div', { class: 'b-chapter-title' }, h('strong', ch.title), h('span', { class: 'muted small' }, ` · ${s.total} page${s.total === 1 ? '' : 's'}`)),
        (() => {
          const codes = [...(ch.syllabus_codes || []), ...(ch.syllabus_code ? [ch.syllabus_code] : [])];
          return canEdit() ? h('button', { class: `topic-chip ${codes.length ? 'on' : ''}`, title: 'Past paper topics for PYQ practice and quiz', onclick: () => pickTopics(ch).catch(errorToast) },
            codes.length ? `📝 PYQ: ${codes.join(', ')}` : '📝 Link PYQ topics')
            : codes.length ? h('span', { class: 'topic-chip on' }, `📝 PYQ: ${codes.join(', ')}`) : null;
        })(),
        canEdit() ? toggle(ch.published, async (v) => { await q(sb.from('course_chapters').update({ published: v }).eq('id', ch.id)); reload(); }, ['Visible', 'Hidden']) : null,
        canEdit() ? h('div', { class: 'row-actions' },
          h('button', { class: 'btn small', onclick: () => newPage(ch) }, '+ Page'),
          h('button', { class: 'icon-btn', title: 'Rename chapter', onclick: async () => {
            const v = await rename(ch.title, 'Chapter name'); if (!v) return;
            await q(sb.from('course_chapters').update({ title: v }).eq('id', ch.id)); reload();
          } }, '✏️'),
          h('button', { class: 'icon-btn', title: 'Delete chapter', onclick: async () => {
            if (!(await confirmBox(`Delete the chapter “${ch.title}” and its ${ch.pages.length} page(s)? This cannot be undone.`, { okText: 'Delete', danger: true }))) return;
            await q(sb.from('course_chapters').delete().eq('id', ch.id)); toast('Chapter deleted'); reload();
          } }, '🗑')) : null),
      list,
      !ch.pages.length ? h('p', { class: 'muted small b-empty' }, canEdit() ? 'No pages yet. Add one, or drag a page here.' : 'No pages yet.') : null);
    const head = box.firstChild;
    head.addEventListener('dragstart', (e) => { drag = { type: 'chapter', id: ch.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ch.id); box.classList.add('dragging'); });
    head.addEventListener('dragend', () => { box.classList.remove('dragging'); dropIndicator(null); });
    box.addEventListener('dragover', (e) => {
      if (drag?.type !== 'chapter') return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      dropIndicator(box, e.clientY < r.top + r.height / 2);
    });
    box.addEventListener('drop', async (e) => {
      if (drag?.type !== 'chapter') return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const before = e.clientY < r.top + r.height / 2;
      const order = tree.chapters.filter((x) => x.id !== drag.id);
      const at = order.indexOf(ch) + (before ? 0 : 1);
      order.splice(at, 0, tree.chapters.find((x) => x.id === drag.id));
      dropIndicator(null);
      try { await renumber(order.map((x) => ({ table: 'course_chapters', id: x.id }))); await reload(); } catch (ex) { errorToast(ex); }
    });
    return box;
  }

  // ---------- Place simulators ----------
  async function placeSimsDialog() {
    const pages = await q(sb.from('course_pages').select('id, chapter_id, title, kind, content, sort_order').eq('course_id', tree.course.id));
    const plan = planSims(SIMS, tree.chapters, pages);
    const todo = plan.filter((r) => r.action === 'add' || r.action === 'new');
    const boxes = new Map();
    const rows = plan.map((r) => {
      const cb = h('input', { type: 'checkbox', checked: r.action === 'add' || r.action === 'new', disabled: !(r.action === 'add' || r.action === 'new') });
      boxes.set(r, cb);
      const what = r.action === 'add' ? ['Add to the top of ', h('strong', r.page.title)]
        : r.action === 'new' ? ['New page ', h('strong', newPageTitle(r.sim, r.chapter)), ` in ${r.chapter.title}`, r.before ? `, before “${r.before.title}”` : ', at the end']
          : r.action === 'there' ? ['Already on ', h('strong', r.page.title)] : ['No matching chapter in this course'];
      return h('label', { class: 'check place-row' }, cb, h('span', { class: 'place-icon' }, r.sim.icon), h('span', h('strong', r.sim.title), h('br'), h('span', { class: 'muted small' }, ...what)));
    });
    const go = h('button', { class: 'btn', disabled: !todo.length }, todo.length ? 'Place the ticked simulators' : 'Nothing to place');
    const f = h('form', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Each simulator goes to the page that fits it best: the chapter with the same number or topic, and its "Simulator" page if there is one. What is already on a page stays below the simulator. Untick any you do not want.'),
      h('div', { class: 'stack', style: { gap: '.5rem' } }, rows), h('div', { class: 'actions' }, go));
    const m = modal('Place simulators in this course', f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const chosen = plan.filter((r) => boxes.get(r)?.checked && !boxes.get(r).disabled);
      if (!chosen.length) return;
      go.disabled = true; go.textContent = 'Placing…';
      try {
        const res = await applyPlan(chosen, { sb, q, courseId: tree.course.id, pages });
        m.close();
        toast(`Done: ${res.added} added to pages, ${res.created} new page${res.created === 1 ? '' : 's'}`);
        reload();
      } catch (ex) { errorToast(ex); go.disabled = false; go.textContent = 'Try again'; }
    };
  }

  // ---------- Progress tab ----------
  async function progressTab(el) {
    const levels = tree.course.levels || [];
    if (!levels.length) { el.append(h('p', { class: 'muted' }, 'Choose which classes see this course (Edit details) to track their progress.')); return; }
    const batches = (await q(sb.from('batches').select('*').in('level', levels).eq('archived', false)))
      .filter((b) => !tree.course.cohorts || tree.course.cohorts.includes(b.cohort || 'bw'));
    const members = batches.length ? await q(sb.from('batch_students').select('batch_id, student:profiles(id, full_name, username)').in('batch_id', batches.map((b) => b.id))) : [];
    const prog = await q(sb.from('page_progress').select('student_id, page_id, status, updated_at').eq('course_id', tree.course.id));
    let quizzes = [];
    let sims = [];
    try { sims = await q(sb.from('sim_progress').select('student_id, points').eq('course_id', tree.course.id)); } catch { /* 0008 not run */ }
    try { quizzes = await q(sb.from('topic_quizzes').select('student_id, chapter_id, score, total, points, submitted_at').eq('course_id', tree.course.id).not('submitted_at', 'is', null)); } catch { /* 0006 not run */ }
    const live = tree.pages.filter((p) => p.published && p.chapter.published);
    const liveIds = new Set(live.map((p) => p.id));
    const rows = new Map();
    for (const m of members) {
      if (!m.student) continue;
      const r = rows.get(m.student.id) || { ...m.student, classes: [], done: 0, last: null };
      r.classes.push(batches.find((b) => b.id === m.batch_id)?.name);
      rows.set(m.student.id, r);
    }
    for (const p of prog) {
      const r = rows.get(p.student_id); if (!r) continue;
      if (p.status === 'done' && liveIds.has(p.page_id)) r.done++;
      if (!r.last || p.updated_at > r.last) r.last = p.updated_at;
    }
    for (const r of rows.values()) {
      const best = new Map();
      for (const x of quizzes.filter((z) => z.student_id === r.id)) if (!best.has(x.chapter_id) || x.points > best.get(x.chapter_id).points) best.set(x.chapter_id, x);
      r.quizPts = [...best.values()].reduce((a, x) => a + x.points, 0);
      r.quizzes = quizzes.filter((z) => z.student_id === r.id).length;
      const mine = sims.filter((z) => z.student_id === r.id);
      r.sims = mine.length; r.simPts = mine.reduce((t, z) => t + (z.points || 0), 0);
      for (const x of best.values()) if (!r.last || x.submitted_at > r.last) r.last = x.submitted_at;
    }
    const list = [...rows.values()].sort((a, b) => b.done - a.done || String(a.full_name).localeCompare(b.full_name));
    el.append(
      h('p', { class: 'muted small' }, `${live.length} published pages. Students in: ${batches.map((b) => b.name).join(', ') || 'no classes yet'}.`),
      table([
        { label: 'Student', render: (r) => h('a', { href: `#/staff/students/${r.id}` }, r.full_name || r.username) },
        { label: 'Class', render: (r) => r.classes.join(', ') },
        { label: 'Progress', render: (r) => h('div', { style: { minWidth: '160px' } }, progressBar(live.length ? Math.round((r.done / live.length) * 100) : 0)) },
        { label: 'Pages done', render: (r) => `${r.done} / ${live.length}` },
        { label: 'Quiz points', render: (r) => (r.quizzes ? `⭐ ${r.quizPts} (${r.quizzes} quiz${r.quizzes === 1 ? '' : 'zes'})` : '—') },
        { label: 'Sim missions', render: (r) => (r.sims ? `🚀 ${r.sims} (${r.simPts} pts)` : '—') },
        { label: 'Last active', render: (r) => (r.last ? fmtDate(r.last) : '—') },
      ], list, { empty: 'No students in these classes yet.' }));
  }

  // ---------- Draw ----------
  function draw() {
    const c = tree.course;
    const body = h('div');
    clear(root).append(
      h('a', { href: '#/staff/courses', class: 'back-link' }, '← Courses'),
      h('section', { class: 'b-hero' },
        h('div', { class: 'b-hero-icon', style: coverStyle(c.color) }, c.icon),
        h('div', { class: 'b-hero-text' },
          h('h1', c.title),
          h('div', { class: 'muted small' }, c.published ? badge('Published', 'good') : badge('Draft: students cannot see it', 'warn'),
            ' ', (c.levels || []).map((l) => badge(levelLabel(l), 'info')))),
        h('div', { class: 'actions' },
          h('a', { class: 'btn ghost', href: `#/staff/learn/${c.id}` }, '👁 Preview as student'),
          canEdit() ? h('button', { class: 'btn ghost', title: 'Put each portal simulator on the best page of this course', onclick: () => placeSimsDialog().catch(errorToast) }, '🚀 Place simulators') : null,
          canEdit() ? h('button', { class: 'btn ghost', onclick: () => {
            const m = modal('Course details', courseForm(c, async (row) => { await q(sb.from('courses').update(row).eq('id', c.id)); m.close(); toast('Saved'); reload(); }));
          } }, '⚙ Edit details') : null,
          canEdit() ? h('button', { class: 'icon-btn', title: 'Delete course', onclick: async () => {
            if (!(await confirmBox(`Delete the whole course “${c.title}” with all chapters and pages? This cannot be undone.`, { okText: 'Delete course', danger: true }))) return;
            await q(sb.from('courses').delete().eq('id', c.id)); toast('Course deleted'); location.hash = '#/staff/courses';
          } }, '🗑') : null)),
      !canEdit() ? h('div', { class: 'note' }, 'You can view this course. Only its creator and the admin can change it.') : null,
      h('div', { class: 'tabs' },
        ['content', 'progress'].map((t) => h('button', { class: `tab ${tab === t ? 'on' : ''}`, onclick: () => { tab = t; draw(); } }, t === 'content' ? '📚 Chapters & pages' : '📈 Student progress'))),
      body);
    if (tab === 'progress') { progressTab(body).catch(errorToast); return; }
    add(body,
      tree.chapters.length ? h('div', { class: 'b-chapters' }, tree.chapters.map(chapterBox))
        : h('div', { class: 'card empty-state' }, h('div', { class: 'empty-emoji' }, '🧭'), h('p', { class: 'muted' }, 'Start by adding a chapter, e.g. “1. Motion”.')),
      canEdit() ? (() => {
        const input = h('input', { placeholder: 'New chapter name, e.g. 2. Forces and motion', required: true });
        const f = h('form', { class: 'b-add-chapter' }, input, h('button', { class: 'btn' }, '+ Add chapter'));
        f.onsubmit = async (e) => { e.preventDefault(); try { await addChapter(input.value.trim()); } catch (ex) { errorToast(ex); } };
        return f;
      })() : null);
  }

  await reload();
}
