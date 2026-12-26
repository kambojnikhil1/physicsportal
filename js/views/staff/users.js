import { sb, q, adminUsers, PROFILE_COLS, addEmails } from '../../supa.js';
import {
  h, clear, card, pageHead, table, modal, field, select, formData, toast, errorToast, confirmBox,
  badge, randomPassword, parseCSV, toCSV, downloadText, debounce, levelLabel, add, cohortBadge } from '../../ui.js';
import { USERNAME_EMAIL_DOMAIN } from '../../config.js';

const ACCOUNT_TOOL_ERROR = 'The account tool on Supabase did not answer as expected. In Supabase > Edge Functions, check that "admin-users" holds the code from supabase/functions/admin-users/index.ts, then try again.';

const ROLE_OPTS = [{ value: 'student', label: 'Student' }, { value: 'teacher', label: 'Teacher' }, { value: 'admin', label: 'Admin' }];

export default async function users(root, { session }) {
  let batches = [];
  let links = { students: [], teachers: [] };
  let people = [];
  const filters = { role: '', batch: '', group: '', text: '' };
  const listBox = h('div');

  async function load() {
    [people, batches, links.students, links.teachers] = await Promise.all([
      sb.from('profiles').select(`${PROFILE_COLS}, self_signup, kind`).order('role').order('full_name')
        .then((r) => (r.error ? q(sb.from('profiles').select(`${PROFILE_COLS}, self_signup`).order('role').order('full_name')) : r.data)).then(addEmails),
      q(sb.from('batches').select('*').order('archived').order('name')),
      q(sb.from('batch_students').select('batch_id, student_id')),
      q(sb.from('batch_teachers').select('batch_id, teacher_id')),
    ]);
    draw();
  }

  const batchesOf = (p) => {
    const ids = p.role === 'teacher'
      ? links.teachers.filter((l) => l.teacher_id === p.id).map((l) => l.batch_id)
      : links.students.filter((l) => l.student_id === p.id).map((l) => l.batch_id);
    return batches.filter((b) => ids.includes(b.id));
  };
  const isGT = (p) => p.role === 'student' && p.kind === 'teacher';  // signed up as a teacher, not staff
  const loginOf = (p) => p.username || p.email || '—';

  function draw() {
    const t = filters.text.toLowerCase();
    const rows = people.filter((p) => (!filters.role || (filters.role === 'general_teacher' ? isGT(p) : p.role === filters.role && !isGT(p)))
      && (!filters.batch || batchesOf(p).some((b) => b.id === filters.batch))
      && (!filters.group || (filters.group === 'none' ? p.role === 'student' && !isGT(p) && !batchesOf(p).length
        : filters.group === 'self' ? p.self_signup : p.role === 'student' && batchesOf(p).some((b) => (b.cohort || 'bw') === filters.group)))
      && (!t || [p.full_name, p.username, p.email, p.student_code].some((v) => (v || '').toLowerCase().includes(t))));
    clear(listBox).append(
      h('p', { class: 'muted small' }, `${rows.length} of ${people.length} accounts`),
      table([
        { label: 'Name', render: (p) => h('div', h('strong', p.full_name || '(no name)'), p.is_active ? null : badge('Disabled', 'bad'),
          p.self_signup ? badge('Signed up', 'info') : null) },
        { label: 'Login', render: loginOf },
        { label: 'Role', render: (p) => (isGT(p) ? h('span', { class: 'role-tag', title: 'Signed up as a teacher: own progress and the question paper maker, no staff rights' }, 'general teacher') : h('span', { class: `role-tag ${p.role}` }, p.role)) },
        { label: 'Code', key: 'student_code' },
        { label: 'Classes', render: (p) => (batchesOf(p).length ? h('span', batchesOf(p).map((b) => h('span', { class: 'nowrap' }, b.name, ' ', p.role === 'student' ? cohortBadge(b.cohort) : null, ' '))) : '—') },
        { label: '', class: 'right', render: (p) => h('div', { class: 'row-actions' },
          p.role === 'student' ? h('a', { class: 'btn ghost small', href: `#/staff/students/${p.id}`, onclick: (e) => e.stopPropagation() }, 'Record') : null,
          h('button', { class: 'btn ghost small', onclick: (e) => { e.stopPropagation(); editUser(p); } }, 'Edit')) },
      ], rows, { empty: 'No accounts match.' }));
  }

  // ---------- Add one ----------
  function batchPicker(selected = [], role = 'student') {
    const box = h('div', { class: 'check-list' });
    for (const b of batches.filter((x) => !x.archived)) {
      box.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', value: b.id, checked: selected.includes(b.id) }), `${b.name} · ${levelLabel(b.level)}`));
    }
    if (!box.children.length) box.append(h('span', { class: 'muted small' }, 'No classes yet. Create them under Classes.'));
    box.dataset.role = role;
    return box;
  }
  const picked = (box) => [...box.querySelectorAll('input:checked')].map((i) => i.value);

  function addUser() {
    const pw = randomPassword(6);
    const bp = batchPicker();
    const result = h('div');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      try {
        const res = await adminUsers({ action: 'create', user: { ...d, batch_ids: picked(bp) } });
        if (!res?.user) throw new Error(ACCOUNT_TOOL_ERROR);
        toast(`Account created for ${res.user.full_name}`);
        clear(result).append(credentialsNote([{ ...res.user, password: d.password }]));
        form.querySelector('button[type=submit]').disabled = true;
        load();
      } catch (err) { errorToast(err); }
    } },
    field('Full name', h('input', { name: 'full_name', required: true })),
    h('div', { class: 'grid-2' },
      field('Role', select(ROLE_OPTS, 'student', { name: 'role' })),
      field('Student code (optional)', h('input', { name: 'student_code', placeholder: 'Roll / admission no.' }))),
    h('div', { class: 'grid-2' },
      field('Username', h('input', { name: 'username', placeholder: 'e.g. aarav.s', autocapitalize: 'none' }), 'For students without email'),
      field('or Email', h('input', { name: 'email', type: 'email', placeholder: 'name@example.com' }))),
    field('Starting password', h('input', { name: 'password', value: pw, required: true, minlength: 6 }), 'Share it with them. They can change it after logging in.'),
    field('Classes', bp),
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Create account')),
    result);
    modal('Add an account', form);
  }

  function credentialsNote(list) {
    const rows = list.filter((u) => u.ok !== false);
    if (!rows.length) return h('div');
    const csv = toCSV([['name', 'login', 'password'], ...rows.map((u) => [u.full_name, u.username || u.email, u.password])]);
    return h('div', { class: 'note good' },
      h('p', h('strong', 'Save these logins now. Passwords are not shown again.')),
      h('pre', { class: 'creds' }, rows.map((u) => `${u.full_name}  ·  ${u.username || u.email}  ·  ${u.password}`).join('\n')),
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => downloadText('new-logins.csv', csv) }, 'Download as CSV'));
  }

  // ---------- Bulk CSV ----------
  function bulkAdd() {
    const ta = h('textarea', { rows: 8, placeholder: 'full_name,username,email,role,student_code,class\nAarav Shah,aarav.s,,student,S301,Sec3 A\nMeera Iyer,,meera@example.com,student,S302,Sec3 A' });
    const out = h('div');
    const go = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const rows = parseCSV(ta.value.trim());
      if (rows.length < 2) return toast('Paste a header row and at least one person', 'err');
      const head = rows[0].map((c) => c.trim().toLowerCase());
      const col = (r, name) => (r[head.indexOf(name)] ?? '').trim();
      const users = rows.slice(1).map((r) => {
        const cls = col(r, 'class') || col(r, 'batch');
        const b = batches.find((x) => x.name.toLowerCase() === cls.toLowerCase());
        return {
          full_name: col(r, 'full_name') || col(r, 'name'),
          username: col(r, 'username'), email: col(r, 'email'),
          role: col(r, 'role') || 'student', student_code: col(r, 'student_code') || col(r, 'code'),
          password: col(r, 'password') || randomPassword(6),
          batch_ids: b ? [b.id] : [],
          _class: cls, _classFound: !cls || !!b,
        };
      });
      const missing = users.filter((u) => !u._classFound).map((u) => u._class);
      if (missing.length && !(await confirmBox(`These classes don't exist yet: ${[...new Set(missing)].join(', ')}. Create the accounts without a class?`))) return;
      go.disabled = true; go.textContent = `Creating ${users.length}…`;
      try {
        const { results } = await adminUsers({ action: 'bulk_create', users: users.map(({ _class, _classFound, ...u }) => u) });
        if (!Array.isArray(results)) throw new Error(ACCOUNT_TOOL_ERROR);
        const withPw = results.map((r, i) => ({ ...r, password: users[i].password }));
        const failed = withPw.filter((r) => !r.ok);
        clear(out).append(
          h('p', `${withPw.length - failed.length} created, ${failed.length} failed.`),
          failed.length ? h('ul', { class: 'errors' }, failed.map((f) => h('li', `${f.full_name || f.username || f.email}: ${f.error}`))) : null,
          credentialsNote(withPw));
        load();
      } catch (err) { errorToast(err); }
      go.disabled = false; go.textContent = 'Create accounts';
    } }, 'Create accounts');
    modal('Add many accounts from CSV', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'Paste rows from a spreadsheet as CSV. Columns: full_name, username or email, role (student/teacher/admin), student_code, class (must match a class name), password (optional: one is generated).'),
      h('p', { class: 'muted small' }, `Username logins work without email (stored as username@${USERNAME_EMAIL_DOMAIN}).`),
      ta, h('div', { class: 'actions' }, go), out), { wide: true });
  }

  // ---------- Edit ----------
  function editUser(p) {
    const bp = batchPicker(batchesOf(p).map((b) => b.id), p.role);
    const self = p.id === session.user.id;
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      const changes = {};
      if (d.full_name !== p.full_name) changes.full_name = d.full_name;
      if (d.role !== p.role) changes.role = d.role;
      if ((d.student_code || '') !== (p.student_code || '')) changes.student_code = d.student_code;
      if (d.is_active !== p.is_active) changes.is_active = d.is_active;
      if (d.username && d.username !== (p.username || '')) changes.username = d.username;
      if (d.email && d.email !== (p.email || '') && !d.email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) changes.email = d.email;
      try {
        if (Object.keys(changes).length) await adminUsers({ action: 'update', id: p.id, changes });
        await saveBatches(p.id, d.role, picked(bp));
        toast('Saved');
        m.close();
        load();
      } catch (err) { errorToast(err); }
    } },
    field('Full name', h('input', { name: 'full_name', value: p.full_name || '', required: true })),
    h('div', { class: 'grid-2' },
      field('Role', select(ROLE_OPTS, p.role, { name: 'role', disabled: self || null })),
      field('Student code', h('input', { name: 'student_code', value: p.student_code || '' }))),
    h('div', { class: 'grid-2' },
      field('Username', h('input', { name: 'username', value: p.username || '', autocapitalize: 'none' })),
      field('Email', h('input', { name: 'email', type: 'email', value: p.email || '' }))),
    field('Classes', bp),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_active', checked: p.is_active, disabled: self || null }), 'Account active (untick to block login)'),
    h('div', { class: 'actions split' },
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => resetPw(p) }, 'Reset password'),
        self ? null : h('button', { class: 'btn ghost danger-text', type: 'button', onclick: () => del(p) }, 'Delete')),
      h('button', { class: 'btn', type: 'submit' }, 'Save')));
    const m = modal(`Edit ${p.full_name || 'account'}`, form);
  }

  async function saveBatches(id, role, want) {
    const table_ = role === 'teacher' ? 'batch_teachers' : 'batch_students';
    const other = role === 'teacher' ? 'batch_students' : 'batch_teachers';
    const col = role === 'teacher' ? 'teacher_id' : 'student_id';
    const otherCol = role === 'teacher' ? 'student_id' : 'teacher_id';
    const have = (role === 'teacher' ? links.teachers : links.students).filter((l) => l[col] === id).map((l) => l.batch_id);
    const toAdd = want.filter((b) => !have.includes(b));
    const remove = have.filter((b) => !want.includes(b));
    if (toAdd.length) await q(sb.from(table_).insert(toAdd.map((b) => ({ batch_id: b, [col]: id }))));
    if (remove.length) await q(sb.from(table_).delete().eq(col, id).in('batch_id', remove));
    if (role === 'admin') { // admins aren't in classes as students
      await q(sb.from('batch_students').delete().eq('student_id', id));
    } else {
      await q(sb.from(other).delete().eq(otherCol, id));
    }
  }

  function resetPw(p) {
    const pw = randomPassword(6);
    const input = h('input', { value: pw, minlength: 6, required: true });
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await adminUsers({ action: 'set_password', id: p.id, password: input.value });
        toast(`New password for ${p.full_name}: ${input.value}`);
        clear(form).append(h('div', { class: 'note good' }, h('p', 'Password changed. Share it with them:'), h('pre', { class: 'creds' }, `${loginOf(p)}  ·  ${input.value}`)));
      } catch (err) { errorToast(err); }
    } }, field('New password', input), h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Set password')));
    modal(`Reset password: ${p.full_name}`, form);
  }

  async function del(p) {
    const ok = await confirmBox(`Delete ${p.full_name}'s account permanently? Their test attempts, comments and requests are deleted too. To keep their record, untick "Account active" instead.`, { okText: 'Delete permanently', danger: true });
    if (!ok) return;
    try {
      await adminUsers({ action: 'delete', id: p.id });
      toast('Account deleted');
      document.querySelector('.modal-back')?.remove();
      load();
    } catch (err) { errorToast(err); }
  }

  // ---------- Page ----------
  const roleSel = select([{ value: '', label: 'All roles' }, ...ROLE_OPTS, { value: 'general_teacher', label: 'General teacher (signed up)' }], '', { onchange: (e) => { filters.role = e.target.value; draw(); } });
  const batchSel = h('select', { onchange: (e) => { filters.batch = e.target.value; draw(); } });
  const groupSel = select([{ value: '', label: 'BW + General' }, { value: 'bw', label: 'BW students' }, { value: 'general', label: 'General students' },
    { value: 'self', label: 'Signed up themselves' }, { value: 'none', label: 'Students in no class' }], '', { onchange: (e) => { filters.group = e.target.value; draw(); } });
  const search = h('input', { type: 'search', placeholder: 'Search name, login, code', oninput: debounce((e) => { filters.text = e.target.value; draw(); }) });

  add(root, 
    pageHead('Users', 'Add, edit or remove student, teacher and admin accounts.',
      h('button', { class: 'btn ghost', onclick: bulkAdd }, 'Add from CSV'),
      h('button', { class: 'btn', onclick: addUser }, '+ Add account')),
    card(null, h('div', { class: 'filters' }, search, roleSel, groupSel, batchSel), listBox));
  await load();
  batchSel.append(h('option', { value: '' }, 'All classes'), ...batches.map((b) => h('option', { value: b.id }, `${b.name}${b.cohort === 'general' ? ' (General)' : ''}`)));
}
