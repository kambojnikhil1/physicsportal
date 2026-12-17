// Staff: all courses, create a new one.
import { sb, q } from '../../supa.js';
import { h, add, pageHead, modal, field, levelLabel, formData, badge, COHORTS, cohortBadge } from '../../ui.js';
import { LEVELS } from '../../config.js';
import { coverStyle, COVERS, ICONS } from '../../course/data.js';

export function courseForm(c = {}, onSave) {
  let icon = c.icon || '⚛'; let color = c.color || 'cyan';
  const iconRow = h('div', { class: 'pick-row' });
  const colorRow = h('div', { class: 'pick-row' });
  const drawPicks = () => {
    iconRow.replaceChildren(...ICONS.map((i) => h('button', { type: 'button', class: `pick ${i === icon ? 'on' : ''}`, onclick: () => { icon = i; drawPicks(); } }, i)));
    colorRow.replaceChildren(...Object.keys(COVERS).map((k) => h('button', { type: 'button', class: `pick swatch ${k === color ? 'on' : ''}`, style: coverStyle(k), title: k, onclick: () => { color = k; drawPicks(); } })));
  };
  drawPicks();
  const err = h('div', { class: 'form-error' });
  const form = h('form', { class: 'stack' },
    field('Course title', h('input', { name: 'title', required: true, value: c.title || '', placeholder: 'e.g. IGCSE Physics: Motion, Forces & Energy' })),
    field('Subtitle', h('input', { name: 'subtitle', value: c.subtitle || '', placeholder: 'One line students see on the card' })),
    field('Description', h('textarea', { name: 'description', rows: 3, value: c.description || '' })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which classes see it'),
      h('div', { class: 'chips-select' }, LEVELS.map((l) => h('label', { class: 'check inline' },
        h('input', { type: 'checkbox', name: `lvl_${l.value}`, checked: (c.levels || []).includes(l.value) }), l.label)))),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which groups see it'),
      h('div', { class: 'chips-select' }, COHORTS.map((g) => h('label', { class: 'check inline' },
        h('input', { type: 'checkbox', name: `grp_${g.value}`, checked: (c.cohorts || ['bw', 'general']).includes(g.value) }),
        g.value === 'bw' ? 'BW (school classes)' : 'General (people who signed up)')))),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Icon'), iconRow),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Cover colour'), colorRow),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'published', checked: !!c.published }), 'Published (students in those classes can see it)'),
    err,
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, c.id ? 'Save' : 'Create course')));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(form);
    const row = {
      title: d.title.trim(), subtitle: d.subtitle.trim() || null, description: d.description.trim() || null,
      levels: LEVELS.filter((l) => d[`lvl_${l.value}`]).map((l) => l.value), icon, color, published: d.published,
    };
    // Only send groups once the database has them (migration 0017).
    const groups = COHORTS.map((g) => g.value).filter((g) => d[`grp_${g}`]);
    if ('cohorts' in c || groups.length < COHORTS.length) row.cohorts = groups;
    try { await onSave(row); } catch (ex) { err.textContent = ex.message; }
  };
  return form;
}

export default async function courses(root, { session }) {
  const [list, chapters, pages] = await Promise.all([
    q(sb.from('courses').select('*, creator:profiles!courses_created_by_fkey(full_name)').order('sort_order').order('created_at')),
    q(sb.from('course_chapters').select('id, course_id')),
    q(sb.from('course_pages').select('id, course_id, published')),
  ]);
  const newCourse = () => {
    const m = modal('New course', courseForm({ levels: [] }, async (row) => {
      const created = await q(sb.from('courses').insert({ ...row, created_by: session.user.id }).select().single());
      m.close();
      location.hash = `#/staff/courses/${created.id}`;
    }), { wide: false });
  };
  add(root,
    pageHead('Courses', 'Build courses like Canvas: chapters, pages with notes, simulations, videos and quick checks.',
      session.profile.role === 'admin' ? h('a', { class: 'btn ghost', href: '#/staff/course-style' }, '🎨 Course style') : null,
      h('a', { class: 'btn ghost', href: '#/staff/courses/import-pack' }, '📦 Ready-made courses'),
      h('a', { class: 'btn ghost', href: '#/staff/courses/import-canvas' }, '⬇ Import from Canvas'),
      h('button', { class: 'btn', onclick: newCourse }, '+ New course')),
    list.length ? h('div', { class: 'course-grid' }, list.map((c) => {
      const pg = pages.filter((p) => p.course_id === c.id);
      return h('a', { class: 'course-card', href: `#/staff/courses/${c.id}` },
        h('div', { class: 'course-cover', style: coverStyle(c.color) },
          h('span', { class: 'course-icon' }, c.icon),
          h('div', { class: 'course-levels' }, (c.levels || []).map((l) => h('span', levelLabel(l).replace(/ \(.*\)/, ''))))),
        h('div', { class: 'course-body' },
          h('h3', c.title, c.published ? badge('Published', 'good') : badge('Draft', 'warn')),
          c.cohorts ? h('div', { class: 'course-groups' }, c.cohorts.length ? c.cohorts.map(cohortBadge) : badge('No group sees it', 'bad')) : null,
          c.subtitle ? h('p', { class: 'muted small' }, c.subtitle) : null,
          h('div', { class: 'course-meta' },
            h('span', { class: 'muted small' }, `${chapters.filter((x) => x.course_id === c.id).length} chapters · ${pg.length} pages`),
            h('span', { class: 'muted small' }, c.creator?.full_name || ''))));
    })) : h('div', { class: 'card empty-state' },
      h('div', { class: 'empty-emoji' }, '🚀'),
      h('h2', 'Create your first course'),
      h('p', { class: 'muted' }, 'A course holds chapters, and each chapter holds pages. Pages can be written in the composer or pasted as HTML (for example a PowerPoint saved as a web page).'),
      h('button', { class: 'btn', onclick: newCourse }, '+ New course')));
}
