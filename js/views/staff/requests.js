import { sb, q } from '../../supa.js';
import {
  h, clear, card, pageHead, select, toast, errorToast, fmtDate, statusBadge, requestKindLabel, REQUEST_KINDS, badge, modal, add,
} from '../../ui.js';
import { renderQuestion } from '../../render.js';
import { assignDialog } from './test-edit.js';

const STATUS_OPTS = [
  { value: 'open', label: 'Open' },
  { value: 'in_review', label: 'In review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'declined', label: 'Declined' },
];

export default async function requests(root, { session }) {
  const f = { status: 'active', kind: '' };
  const listBox = h('div');

  async function loadGuestDbFlags() {
    if (!sb) return [];
    try {
      let qry = sb.from('guest_question_flags').select('*').order('created_at', { ascending: false }).limit(100);
      if (f.status === 'active') qry = qry.in('status', ['open', 'in_review']);
      else if (f.status) qry = qry.eq('status', f.status);
      const { data, error } = await qry;
      if (error || !data) return [];
      return data.map((gf) => ({
        ...gf,
        _source: 'guest_db',
        kind: 'question',
        subject: gf.source_ref || 'Guest question flag',
        who: { full_name: 'Guest visitor', role: 'guest' },
      }));
    } catch (_) { return []; }
  }

  async function loadLocalFlags() {
    try {
      const qs = f.status ? `?status=${encodeURIComponent(f.status)}` : '';
      const res = await fetch(`/api/flags${qs}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.flags || []).map((lf) => ({
        id: lf.id,
        _source: 'guest_local',
        kind: 'question',
        question_id: lf.questionId,
        subject: lf.sourceRef || `Guest (${lf.context || 'practice'})`,
        message: lf.message,
        status: lf.status,
        response: lf.response || '',
        created_at: lf.createdAt,
        who: { full_name: 'Guest visitor', role: 'guest' },
      }));
    } catch (_) { return []; }
  }

  async function load() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    let qry = sb.from('requests').select(`*, who:profiles!requests_created_by_fkey(id, full_name, role, student_code),
      responder:profiles!requests_responded_by_fkey(full_name), test:tests(id, title), paper:papers(code),
      attempt:attempts(id, score, max_score, test_id, test:tests(title))`).order('created_at', { ascending: false }).limit(200);
    if (f.status === 'active') qry = qry.in('status', ['open', 'in_review']); else if (f.status) qry = qry.eq('status', f.status);
    if (f.kind) qry = qry.eq('kind', f.kind);

    const includeGuestFlags = !f.kind || f.kind === 'question';
    const [portalRows, guestDbRows, localRows] = await Promise.all([
      q(qry),
      includeGuestFlags ? loadGuestDbFlags() : Promise.resolve([]),
      includeGuestFlags ? loadLocalFlags() : Promise.resolve([]),
    ]);

    const merged = [...portalRows, ...guestDbRows, ...localRows]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    clear(listBox).append(merged.length ? merged.map(item) : h('div', { class: 'empty' }, 'No requests or question flags here.'));
  }

  function item(r) {
    const status = select(STATUS_OPTS, r.status);
    const resp = h('textarea', {
      rows: 2,
      placeholder: r._source ? 'Internal resolution notes' : 'Reply to the student (they will see this)',
      value: r.response || '',
    });
    const testId = r.attempt?.test_id || r.test?.id;
    const testTitle = r.attempt?.test?.title || r.test?.title;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(r.question_id || ''));

    return h('div', { class: `request ${r.status}` },
      h('div', { class: 'request-head' },
        h('div', h('strong', r.who?.full_name || '—'), r.who?.role !== 'student' ? badge(r.who?.role || '') : null, ' · ', requestKindLabel(r.kind)),
        h('div', statusBadge(r.status), h('span', { class: 'muted small' }, ` ${fmtDate(r.created_at)}`))),
      h('div', { class: 'request-ctx muted small' },
        r.subject ? h('span', r.subject) : null,
        testTitle ? h('span', `Test: ${testTitle}`) : null,
        r.attempt ? h('a', { href: `#/staff/attempts/${r.attempt.id}` }, `Attempt score ${r.attempt.score ?? '—'}/${r.attempt.max_score ?? '—'}`) : null,
        r.paper ? h('span', `Paper: ${r.paper.code}`) : null,
        isUuid ? h('button', { class: 'link small', onclick: () => showQuestion(r.question_id) }, 'View question') : null),
      h('p', { class: 'pre request-msg' }, r.message),
      h('div', { class: 'request-reply' }, resp,
        h('div', { class: 'actions split' },
          h('div', { class: 'actions' }, status,
            !r._source && r.kind === 'retest' && testId && r.who?.role === 'student'
              ? h('button', { class: 'btn ghost small', onclick: () => assignDialog({ id: testId, title: testTitle }, async () => {
                status.value = 'resolved';
                if (!resp.value) resp.value = 'Retest granted. You can find it on your home page.';
              }, session, { studentId: r.who.id, note: 'Retest' }) }, 'Grant retest…') : null),
          h('button', { class: 'btn small', onclick: async () => {
            try {
              if (r._source === 'guest_db') {
                await q(sb.from('guest_question_flags').update({
                  status: status.value,
                  response: resp.value.trim() || null,
                  responded_by: session.user.id,
                  responded_at: new Date().toISOString(),
                }).eq('id', r.id));
              } else if (r._source === 'guest_local') {
                const res = await fetch(`/api/flags/${encodeURIComponent(r.id)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ status: status.value, response: resp.value.trim() }),
                });
                if (!res.ok) throw new Error('Could not update flag');
              } else {
                await q(sb.from('requests').update({ status: status.value, response: resp.value.trim() || null }).eq('id', r.id));
              }
              toast('Updated');
              document.dispatchEvent(new CustomEvent('flagschanged'));
              load();
            } catch (e) { errorToast(e); }
          } }, r._source ? 'Save status' : 'Save reply'))),
      r.responded_at ? h('div', { class: 'muted small' }, `Last answered by ${r.responder?.full_name || 'staff'} · ${fmtDate(r.responded_at)}`) : null);
  }

  async function showQuestion(qid) {
    try {
      const qq = await q(sb.from('questions').select('*').eq('id', qid).single());
      modal(qq.source_ref || 'Question', renderQuestion(qq, { showKey: true, schemeOpen: true }), { wide: true });
    } catch (e) { errorToast(e); }
  }

  add(root,
    pageHead('Feedback & retest queue', 'Retest requests, score reviews, and flagged question errors from students, guests, and teachers.'),
    card(null, h('div', { class: 'filters' },
      select([{ value: 'active', label: 'Open + in review' }, ...STATUS_OPTS, { value: '', label: 'All' }], 'active', { onchange: (e) => { f.status = e.target.value; load(); } }),
      select([{ value: '', label: 'All types' }, ...REQUEST_KINDS], '', { onchange: (e) => { f.kind = e.target.value; load(); } })),
    listBox));
  await load();
}
