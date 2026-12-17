// Admin/teacher: post notices (announcements) to students.
// Admin: everyone, any class or student. Teacher: own classes and students (enforced in the database).
import { sb, q, rpc } from '../../supa.js';
import {
  h, clear, add, pageHead, card, modal, field, select, toast, errorToast, confirmBox, fmtDate,
  toLocalInput, fromLocalInput, badge, debounce, cohortBadge } from '../../ui.js';
import { KINDS, PRIORITIES, DISPLAYS, SELECT, kindOf, sortNotices, ticker } from '../../notices.js';

const SHOW = [
  { value: 'live', label: 'Showing now' }, { value: 'scheduled', label: 'Scheduled' },
  { value: 'ended', label: 'Ended' }, { value: '', label: 'All' },
];
const PRI_BADGE = { urgent: ['Urgent', 'bad'], important: ['Important', 'warn'] };

function phase(n, now = Date.now()) {
  if (new Date(n.starts_at).getTime() > now) return 'scheduled';
  if (n.expires_at && new Date(n.expires_at).getTime() <= now) return 'ended';
  return 'live';
}

export default async function notices(root, { session }) {
  const admin = session.profile.role === 'admin';
  const f = { show: 'live' };
  const listBox = h('div');
  const previewBox = h('div');
  let data = { list: [], targets: [], batches: [], students: [], assignments: [] };

  async function load() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    try {
      const [list, targets, batches, students, assignments] = await Promise.all([
        q(sb.from('announcements').select(`${SELECT}, created_by, reads:announcement_reads(count)`).order('starts_at', { ascending: false }).limit(300)),
        q(sb.from('announcement_targets').select('announcement_id, batch_id, student_id')),
        q(sb.from('batches').select('*').eq('archived', false).order('name')),
        q(sb.from('profiles').select('id, full_name, student_code').eq('role', 'student').eq('is_active', true).order('full_name')),
        q(sb.from('assignments').select('id, due_at, open_at, batch_id, student_id, test:tests(title), batch:batches(name), student:profiles!assignments_student_id_fkey(full_name)')
          .order('created_at', { ascending: false }).limit(200)),
      ]);
      data = { list: sortNotices(list), targets, batches, students, assignments };
      draw();
    } catch (e) {
      clear(listBox).append(h('div', { class: 'card error-card' }, h('h2', 'Notices are not set up yet'),
        h('p', 'Run supabase/migrations/0006_announcements.sql in the Supabase SQL editor, then reload this page.'),
        h('p', { class: 'muted small' }, e.message)));
    }
  }

  const batchName = (id) => data.batches.find((b) => b.id === id)?.name || 'a class';
  const studentName = (id) => data.students.find((s) => s.id === id)?.full_name || 'a student';
  function audienceText(n) {
    if (n.audience === 'everyone') return 'Everyone (BW + General)';
    if (n.audience === 'bw') return 'All BW students';
    if (n.audience === 'general') return 'All General students';
    const t = data.targets.filter((x) => x.announcement_id === n.id);
    const names = [...t.filter((x) => x.batch_id).map((x) => batchName(x.batch_id)), ...t.filter((x) => x.student_id).map((x) => studentName(x.student_id))];
    return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ') || '—';
  }
  const canEdit = (n) => admin || n.created_by === session.user.id;

  function draw() {
    const now = Date.now();
    const live = data.list.filter((n) => phase(n, now) === 'live' && n.display !== 'list');
    clear(previewBox).append(live.length
      ? card('Banner preview', h('p', { class: 'muted small' }, 'Students see the notices meant for them scroll across the top of every page. This shows all live banner notices you can see.'), ticker(live))
      : null);
    const rows = data.list.filter((n) => !f.show || phase(n, now) === f.show);
    clear(listBox).append(rows.length ? h('div', { class: 'notices' }, rows.map((n) => item(n, now)))
      : h('div', { class: 'empty' }, f.show === 'live' ? 'No notices showing right now. Post one with "New notice".' : 'Nothing here.'));
  }

  function item(n, now) {
    const k = kindOf(n.kind);
    const p = phase(n, now);
    const pri = PRI_BADGE[n.priority];
    const reads = n.reads?.[0]?.count ?? 0;
    return h('article', { class: `notice pri-${n.priority}` },
      h('div', { class: 'notice-icon', 'aria-hidden': 'true' }, k.icon),
      h('div', { class: 'notice-main' },
        h('div', { class: 'notice-head' }, h('h3', n.title),
          badge(p === 'live' ? 'Showing' : p === 'scheduled' ? 'Scheduled' : 'Ended', p === 'live' ? 'good' : p === 'scheduled' ? 'info' : ''),
          pri ? badge(pri[0], pri[1]) : null, n.display === 'blink' ? badge('Blinking') : n.display === 'list' ? badge('List only') : null,
          n.pinned ? badge('📌 Pinned') : null),
        h('div', { class: 'muted small' }, `${k.label} · To: ${audienceText(n)} · `,
          p === 'scheduled' ? `Starts ${fmtDate(n.starts_at)}` : `From ${fmtDate(n.starts_at)}`,
          n.expires_at ? ` · ${p === 'ended' ? 'ended' : 'until'} ${fmtDate(n.expires_at)}` : ' · no end date',
          ` · by ${n.author?.full_name || '—'} · read by ${reads}`),
        n.body ? h('p', { class: 'pre notice-body' }, n.body) : null,
        n.assignment ? h('div', { class: 'small' }, '📝 Linked test: ', h('a', { href: `#/staff/assignments/${n.assignment.id}` }, n.assignment.test?.title || 'Test'),
          n.assignment.due_at ? ` (due ${fmtDate(n.assignment.due_at)})` : '') : null,
        canEdit(n) ? h('div', { class: 'actions left' },
          h('button', { class: 'btn ghost small', onclick: () => edit(n) }, 'Edit'),
          h('button', { class: 'btn ghost small', onclick: () => edit({ ...n, id: null, _orig: n.id, starts_at: null, expires_at: null }) }, 'Duplicate'),
          p !== 'ended' ? h('button', { class: 'btn ghost small', onclick: () => endNow(n) }, 'End now') : null,
          h('button', { class: 'btn ghost small danger-text', onclick: () => del(n) }, 'Delete')) : null));
  }

  async function endNow(n) {
    try {
      // Scheduled notices that never started are pulled back by ending them at their own start (+1 s).
      const end = new Date(Math.max(Date.now(), new Date(n.starts_at).getTime() + 1000)).toISOString();
      await q(sb.from('announcements').update({ expires_at: end }).eq('id', n.id));
      toast('Notice ended'); load();
    } catch (e) { errorToast(e); }
  }

  async function del(n) {
    if (!(await confirmBox(`Delete the notice "${n.title}"? Students will no longer see it.`, { okText: 'Delete', danger: true }))) return;
    try { await q(sb.from('announcements').delete().eq('id', n.id)); toast('Deleted'); load(); } catch (e) { errorToast(e); }
  }

  // ---------- Create / edit form ----------
  function edit(n = null) {
    const srcId = n?.id || n?._orig;  // _orig: duplicating another notice
    const t = srcId ? data.targets.filter((x) => x.announcement_id === srcId) : [];
    const chosenB = new Set(t.filter((x) => x.batch_id).map((x) => x.batch_id));
    const chosenS = new Set(t.filter((x) => x.student_id).map((x) => x.student_id));

    const title = h('input', { name: 'title', required: true, maxlength: 140, value: n?.title || '', placeholder: 'e.g. Test on Forces this Friday' });
    const body = h('textarea', { name: 'body', rows: 4, maxlength: 4000, placeholder: 'Details (optional): chapters, what to bring, page numbers…' }, n?.body || '');
    const kind = select(KINDS.map((k) => ({ value: k.value, label: `${k.icon} ${k.label}` })), n?.kind || 'general');
    const priority = select(PRIORITIES, n?.priority || 'normal');
    const display = select(DISPLAYS, n?.display || 'ticker');
    const GROUPS = ['bw', 'general', 'everyone'];
    const audOpts = [...(admin ? [{ value: 'bw', label: 'All BW students' }, { value: 'general', label: 'All General students' },
      { value: 'everyone', label: 'Everyone (BW + General)' }] : []),
      { value: 'batches', label: admin ? 'Chosen classes' : 'My classes (choose)' }, { value: 'students', label: 'Chosen students' }];
    const startAud = GROUPS.includes(n?.audience) ? n.audience : chosenS.size && !chosenB.size ? 'students' : 'batches';
    const audience = select(audOpts, startAud);

    const batchList = h('div', { class: 'check-list' }, data.batches.length
      ? data.batches.map((b) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: chosenB.has(b.id), onchange: (e) => (e.target.checked ? chosenB.add(b.id) : chosenB.delete(b.id)) }), b.name, ' ', cohortBadge(b.cohort)))
      : h('span', { class: 'muted small' }, admin ? 'No classes yet.' : 'You have not been given any classes yet.'));
    const search = h('input', { type: 'search', placeholder: 'Search students…' });
    const studentList = h('div', { class: 'check-list tall' });
    const drawStudents = () => {
      const term = search.value.trim().toLowerCase();
      const rows = data.students.filter((s) => !term || `${s.full_name} ${s.student_code || ''}`.toLowerCase().includes(term));
      clear(studentList).append(rows.length ? rows.map((s) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: chosenS.has(s.id), onchange: (e) => (e.target.checked ? chosenS.add(s.id) : chosenS.delete(s.id)) }),
        s.full_name, s.student_code ? h('span', { class: 'muted small' }, ` (${s.student_code})`) : null))
        : h('span', { class: 'muted small' }, 'No students found.'));
    };
    search.addEventListener('input', debounce(drawStudents, 150));
    drawStudents();
    const batchBox = field('Classes', batchList);
    const studentBox = h('div', field('Students', h('div', { class: 'stack small-gap' }, search, studentList)));
    const syncAud = () => {
      batchBox.hidden = audience.value !== 'batches';
      studentBox.hidden = audience.value !== 'students';
    };
    audience.addEventListener('change', syncAud);
    syncAud();

    const asgLabel = (a) => `${a.test?.title || 'Test'} — ${a.batch?.name || a.student?.full_name || ''}${a.due_at ? ` — due ${fmtDate(a.due_at)}` : ''}`;
    const assignment = select([{ value: '', label: 'None' }, ...data.assignments.map((a) => ({ value: a.id, label: asgLabel(a) }))], n?.assignment_id || '');
    const startsAt = h('input', { type: 'datetime-local', value: toLocalInput(n?.starts_at || new Date()) });
    const expiresAt = h('input', { type: 'datetime-local', value: toLocalInput(n?.expires_at) });
    const quick = (label, fn) => h('button', { type: 'button', class: 'btn ghost small', onclick: () => { const v = fn(); if (v) expiresAt.value = toLocalInput(v); } }, label);
    const fromStart = (ms) => new Date((fromLocalInput(startsAt.value) ? new Date(fromLocalInput(startsAt.value)).getTime() : Date.now()) + ms);
    const linkedDue = () => data.assignments.find((a) => a.id === assignment.value)?.due_at;
    const dueBtn = quick('When the test closes', () => linkedDue() || (toast('Pick a linked test with a due date first', 'err'), null));
    assignment.addEventListener('change', () => {
      const a = data.assignments.find((x) => x.id === assignment.value);
      dueBtn.hidden = !a?.due_at;
      if (!a) return;
      if (kind.value === 'general') kind.value = 'test';
      if (!title.value.trim()) title.value = `${a.test?.title || 'Test'}${a.due_at ? ` (due ${fmtDate(a.due_at)})` : ''}`;
      if (a.batch_id && audience.value === 'batches' && !chosenB.size && data.batches.some((b) => b.id === a.batch_id)) {
        chosenB.add(a.batch_id);
        batchList.querySelectorAll('input').forEach((i, ix) => { i.checked = chosenB.has(data.batches[ix].id); });
      }
      if (a.due_at && !expiresAt.value) expiresAt.value = toLocalInput(a.due_at);
    });
    dueBtn.hidden = !linkedDue();
    const linkUrl = h('input', { type: 'url', value: n?.link_url || '', placeholder: 'https://… (optional: notes, video, worksheet)' });
    const pinned = h('input', { type: 'checkbox', checked: !!n?.pinned });

    const saveBtn = h('button', { class: 'btn', type: 'submit' }, n?.id ? 'Save' : 'Post notice');
    const form = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      const aud = audience.value;
      if (aud === 'batches' && !chosenB.size) { toast('Choose at least one class', 'err'); return; }
      if (aud === 'students' && !chosenS.size) { toast('Choose at least one student', 'err'); return; }
      const s = fromLocalInput(startsAt.value) || new Date().toISOString();
      const x = fromLocalInput(expiresAt.value);
      if (x && new Date(x) <= new Date(s)) { toast('"Hide after" must be later than "Show from"', 'err'); return; }
      const payload = {
        id: n?.id || null, title: title.value.trim(), body: body.value, kind: kind.value, priority: priority.value,
        display: display.value, audience: GROUPS.includes(aud) ? aud : 'targets',
        batch_ids: aud === 'batches' ? [...chosenB] : [], student_ids: aud === 'students' ? [...chosenS] : [],
        assignment_id: assignment.value || null, link_url: linkUrl.value.trim() || null,
        starts_at: s, expires_at: x, pinned: pinned.checked,
      };
      saveBtn.disabled = true;
      try {
        await rpc('save_announcement', { p: payload });
        toast(n?.id ? 'Notice saved' : 'Notice posted'); m.close(); load();
      } catch (err) { errorToast(err); saveBtn.disabled = false; }
    } },
    field('Title', title, 'Shown in the scrolling banner, so keep it short.'),
    field('Message', body),
    h('div', { class: 'grid-3' }, field('Type', kind), field('Priority', priority), field('Show as', display)),
    field('Send to', audience),
    batchBox, studentBox,
    field('Link to an assigned test', assignment, 'Optional. Students get a button that takes them to the test.'),
    field('Extra link', linkUrl),
    h('div', { class: 'grid-2' },
      field('Show from', startsAt),
      field('Hide after', h('div', { class: 'stack small-gap' }, expiresAt,
        h('div', { class: 'actions left' }, quick('+1 day', () => fromStart(864e5)), quick('+1 week', () => fromStart(7 * 864e5)), dueBtn,
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => { expiresAt.value = ''; } }, 'No end'))))),
    h('label', { class: 'check' }, pinned, 'Pin to the top of the list'),
    h('div', { class: 'actions' }, saveBtn));
    const m = modal(n?.id ? 'Edit notice' : 'New notice', form, { wide: true });
  }

  const show = select(SHOW, f.show, { onchange: (e) => { f.show = e.target.value; draw(); } });
  add(root,
    pageHead('Notices', admin ? 'Announcements for students: upcoming tests, homework, reminders.' : 'Announcements for students in your classes.',
      show, h('button', { class: 'btn', onclick: () => edit() }, '+ New notice')),
    previewBox, listBox);
  await load();
}
