import { sb, q, rpc, addEmails } from '../../supa.js';
import {
  h, clear, card, pageHead, table, modal, field, select, formData, toast, errorToast, confirmBox,
  levelLabel, levelOptions, badge, debounce, add, cohortBadge } from '../../ui.js';

export default async function batches(root, { session }) {
  const admin = session.profile.role === 'admin';
  const listBox = h('div');
  let data = { batches: [], students: [], teachers: [], people: [] };
  let showArchived = false;
  let group = '';

  async function load() {
    const [b, s, t, p] = await Promise.all([
      q(sb.from('batches').select('*').order('academic_year', { ascending: false }).order('name')),
      q(sb.from('batch_students').select('batch_id, student_id')),
      q(sb.from('batch_teachers').select('batch_id, teacher_id')),
      sb.from('profiles').select('id, full_name, role, student_code, username, is_active').order('full_name').then((r) => { if (r.error) throw new Error(r.error.message); return r.data; }).then(addEmails),
    ]);
    data = { batches: b, students: s, teachers: t, people: p };
    draw();
  }

  const name = (id) => data.people.find((p) => p.id === id)?.full_name || '—';

  function draw() {
    const rows = data.batches.filter((b) => (showArchived || !b.archived) && (!group || (b.cohort || 'bw') === group));
    clear(listBox).append(table([
      { label: 'Class', render: (b) => h('div', h('strong', b.name), b.archived ? badge('Archived') : null) },
      { label: 'Group', render: (b) => cohortBadge(b.cohort) },
      { label: 'Level', render: (b) => levelLabel(b.level) },
      { label: 'Year', key: 'academic_year' },
      { label: 'Learners', render: (b) => data.students.filter((x) => x.batch_id === b.id).length },
      { label: 'Teachers', render: (b) => data.teachers.filter((x) => x.batch_id === b.id).map((x) => name(x.teacher_id)).join(', ') || '—' },
      { label: 'Join code', render: (b) => (b.join_code ? h('code', b.join_code) : h('span', { class: 'muted' }, '—')) },
    ], rows, { empty: admin ? 'No classes yet. Add your first class.' : 'You have not been given any classes yet.', onRow: openBatch }));
  }

  function editBatch(b = null) {
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      const row = { name: d.name.trim(), level: d.level, academic_year: d.academic_year.trim(), archived: d.archived === true };
      if (!b) row.cohort = 'bw';   // new classes are Brainworks classes
      try {
        if (b) await q(sb.from('batches').update(row).eq('id', b.id));
        else await q(sb.from('batches').insert(row));
        toast('Saved'); m.close(); load();
      } catch (err) { errorToast(err); }
    } },
    field('Class name', h('input', { name: 'name', required: true, value: b?.name || '', placeholder: 'e.g. Sec3 A' })),
    h('div', { class: 'grid-2' },
      field('Level', select(levelOptions('Choose…').slice(1), b?.level || 'igcse1', { name: 'level', required: true })),
      field('Academic year', h('input', { name: 'academic_year', required: true, value: b?.academic_year || String(new Date().getFullYear()) }))),
    b ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'archived', checked: b.archived }), 'Archived (hide from lists, keep records)') : null,
    h('div', { class: 'actions split' },
      b ? h('button', { class: 'btn ghost danger-text', type: 'button', onclick: () => delBatch(b) }, 'Delete class') : h('span'),
      h('button', { class: 'btn', type: 'submit' }, b ? 'Save' : 'Create class')));
    const m = modal(b ? `Edit ${b.name}` : 'New class', form);
  }

  async function delBatch(b) {
    if (!(await confirmBox(`Delete the class "${b.name}"? Students stay, but tests assigned to this class and their attempts are deleted. Archiving keeps everything.`, { okText: 'Delete', danger: true }))) return;
    try { await q(sb.from('batches').delete().eq('id', b.id)); toast('Class deleted'); document.querySelector('.modal-back')?.remove(); load(); } catch (e) { errorToast(e); }
  }

  function openBatch(b) {
    const members = () => data.students.filter((x) => x.batch_id === b.id).map((x) => data.people.find((p) => p.id === x.student_id)).filter(Boolean);
    const teachers = () => data.teachers.filter((x) => x.batch_id === b.id).map((x) => data.people.find((p) => p.id === x.teacher_id)).filter(Boolean);
    const body = h('div', { class: 'stack' });

    function drawBody() {
      clear(body).append(
        h('p', { class: 'muted' }, cohortBadge(b.cohort), ` ${levelLabel(b.level)} · ${b.academic_year}`),
        joinCodeBox(),
        h('h3', `Teachers (${teachers().length})`),
        h('div', { class: 'chips' }, teachers().map((t) => h('span', { class: 'chip' }, t.full_name,
          admin ? h('button', { class: 'chip-x', title: 'Remove', onclick: () => removeLink('batch_teachers', 'teacher_id', t.id) }, '×') : null)),
          !teachers().length ? h('span', { class: 'muted small' }, 'None') : null),
        admin ? adder('teacher') : null,
        h('h3', `Learners (${members().length})`),
        table([
          { label: 'Name', render: (p) => h('a', { href: `#/staff/students/${p.id}` }, p.full_name) },
          { label: 'Code', key: 'student_code' },
          { label: 'Login', render: (p) => p.username || p.email },
          admin ? { label: '', class: 'right', render: (p) => h('button', { class: 'btn ghost small', onclick: () => removeLink('batch_students', 'student_id', p.id) }, 'Remove') } : null,
        ].filter(Boolean), members(), { empty: 'No learners in this class yet.' }),
        admin ? adder('student') : null,
        admin ? h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => { m.close(); editBatch(b); } }, 'Edit class details')) : null);
    }

    function joinCodeBox() {
      const setCode = async (on) => {
        if (!on && !(await confirmBox('Turn off the join code? Nobody new can ask to join with it.', { okText: 'Turn off' }))) return;
        try {
          b.join_code = await rpc('set_join_code', { p_batch: b.id, p_on: on });
          toast(on ? 'New join code made' : 'Join code turned off'); drawBody(); draw();
        } catch (e) { errorToast(e); }
      };
      return h('div', { class: 'join-code-box' },
        h('div', h('strong', 'Join code '),
          b.join_code ? h('code', { class: 'join-code' }, b.join_code) : h('span', { class: 'muted' }, 'none'),
          h('div', { class: 'muted small' }, b.join_code
            ? 'Students type this when they sign up (or on their Profile page). The admin approves each one under Sign-ups.'
            : 'Make a code if students should ask to join this class themselves. The admin approves each request.')),
        h('div', { class: 'row-actions' },
          b.join_code ? h('button', { class: 'btn ghost small', onclick: () => navigator.clipboard?.writeText(b.join_code).then(() => toast('Copied')) }, 'Copy') : null,
          !admin && b.cohort !== 'general' ? null : h('button', { class: 'btn ghost small', onclick: () => setCode(true) }, b.join_code ? 'New code' : 'Make code'),
          b.join_code && (admin || b.cohort === 'general') ? h('button', { class: 'btn ghost small danger-text', onclick: () => setCode(false) }, 'Turn off') : null));
    }

    function adder(role) {
      const inClass = (role === 'teacher' ? teachers() : members()).map((p) => p.id);
      const bw = (b.cohort || 'bw') === 'bw';   // any learner can be added (bw_add leaves an old General class first)
      const cohortOf = (id) => data.batches.find((x) => x.id === id)?.cohort || 'bw';
      const otherGroup = (pid) => data.students.some((x) => x.student_id === pid && cohortOf(x.batch_id) !== (b.cohort || 'bw'));
      const pool = data.people.filter((p) => p.is_active && (role === 'teacher' ? ['teacher', 'admin'].includes(p.role) : p.role === 'student' && (bw || !otherGroup(p.id))) && !inClass.includes(p.id));
      const list = h('div', { class: 'check-list tall' });
      const search = h('input', { type: 'search', placeholder: `Find ${role === 'student' ? 'learner' : role}s to add`, oninput: debounce(() => fill(search.value)) });
      const fill = (t = '') => {
        clear(list);
        const lc = t.toLowerCase();
        for (const p of pool.filter((x) => !lc || [x.full_name, x.student_code, x.username].some((v) => (v || '').toLowerCase().includes(lc)))) {
          list.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', value: p.id }), p.full_name, p.student_code ? h('span', { class: 'muted small' }, ` ${p.student_code}`) : null));
        }
        if (!list.children.length) list.append(h('span', { class: 'muted small' }, pool.length ? 'No match.' : `No other ${role === 'student' ? 'learner' : role}s to add.`));
      };
      fill();
      return h('details', { class: 'adder' }, h('summary', `+ Add ${role === 'student' ? 'learner' : role}s`), search, list,
        h('button', { class: 'btn small', onclick: async () => {
          const ids = [...list.querySelectorAll('input:checked')].map((i) => i.value);
          if (!ids.length) return;
          const tbl = role === 'teacher' ? 'batch_teachers' : 'batch_students';
          const col = role === 'teacher' ? 'teacher_id' : 'student_id';
          try {
            if (role === 'student' && bw) await rpc('bw_add', { p_batch: b.id, p_students: ids });
            else await q(sb.from(tbl).insert(ids.map((id) => ({ batch_id: b.id, [col]: id }))));
            data[role === 'teacher' ? 'teachers' : 'students'].push(...ids.map((id) => ({ batch_id: b.id, [col]: id })));
            toast(`Added ${ids.length}`); drawBody(); draw();
          } catch (e) { errorToast(e); }
        } }, 'Add selected'));
    }

    async function removeLink(tbl, col, id) {
      try {
        await q(sb.from(tbl).delete().eq('batch_id', b.id).eq(col, id));
        const key = tbl === 'batch_teachers' ? 'teachers' : 'students';
        data[key] = data[key].filter((x) => !(x.batch_id === b.id && x[col] === id));
        drawBody(); draw();
      } catch (e) { errorToast(e); }
    }

    drawBody();
    const m = modal(b.name, body, { wide: true });
  }

  add(root, 
    pageHead(admin ? 'Classes' : 'My classes', admin ? 'Brainworks classes. Add any learner to a class; reports are under Brainworks.' : 'Classes you teach.',
      h('label', { class: 'check inline' }, h('input', { type: 'checkbox', onchange: (e) => { showArchived = e.target.checked; draw(); } }), 'Show archived'),
      select([{ value: '', label: 'All classes' }, { value: 'bw', label: 'Brainworks classes' }, { value: 'general', label: 'Old General classes' }], '',
        { onchange: (e) => { group = e.target.value; draw(); }, 'aria-label': 'Group' }),
      admin ? h('button', { class: 'btn', onclick: () => editBatch() }, '+ New class') : null),
    card(null, listBox));
  await load();
}
