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

export default async function requests(root, { session, query }) {
  const f = { status: 'active', kind: query?.get('kind') || '' };
  const listBox = h('div');

  async function load() {
    clear(listBox).append(h('div', { class: 'loading' }, 'Loading…'));
    let qry = sb.from('requests').select(`*, who:profiles!requests_created_by_fkey(id, full_name, role, student_code),
      responder:profiles!requests_responded_by_fkey(full_name), test:tests(id, title), paper:papers(code),
      attempt:attempts(id, score, max_score, test_id, test:tests(title))`).order('created_at', { ascending: false }).limit(200);
    if (f.status === 'active') qry = qry.in('status', ['open', 'in_review']); else if (f.status) qry = qry.eq('status', f.status);
    if (f.kind) qry = qry.eq('kind', f.kind);

    const [reqRows, dbGuestFlags, localGuestFlags] = await Promise.all([
      q(qry),
      (!f.kind || f.kind === 'question')
        ? (async () => {
            try {
              let gq = sb.from('guest_question_flags').select('*').order('created_at', { ascending: false }).limit(100);
              if (f.status === 'active') gq = gq.in('status', ['open', 'in_review']);
              else if (f.status) gq = gq.eq('status', f.status);
              const { data } = await gq;
              return data || [];
            } catch (_) { return []; }
          })()
        : Promise.resolve([]),
      (!f.kind || f.kind === 'question')
        ? fetch(`/api/flags${f.status ? `?status=${encodeURIComponent(f.status)}` : ''}`)
            .then((r) => (r.ok ? r.json() : { flags: [] }))
            .then((d) => d.flags || [])
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const items = [
      ...reqRows.map((r) => ({ _source: 'request', ...r })),
      ...dbGuestFlags.map((g) => ({
        _source: 'db_guest',
        id: g.id,
        kind: 'question',
        status: g.status,
        subject: g.source_ref || 'Guest question flag',
        question_id: g.question_id,
        message: g.message,
        response: g.response,
        created_at: g.created_at,
        who: { full_name: 'Guest visitor', role: 'guest' },
      })),
      ...localGuestFlags.map((g) => ({
        _source: 'local_guest',
        id: g.id,
        kind: 'question',
        status: g.status,
        subject: g.sourceRef || g.questionId || 'Practice flag',
        question_id: /^[0-9a-f]{8}-/i.test(g.questionId || '') ? g.questionId : null,
        message: g.message,
        response: g.response,
        created_at: g.createdAt,
        who: { full_name: 'Guest visitor', role: 'guest' },
      })),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    clear(listBox).append(items.length ? items.map(item) : h('div', { class: 'empty' }, 'No requests or flags here.'));
    document.dispatchEvent(new CustomEvent('flagschanged'));
  }

  function item(r) {
    const status = select(STATUS_OPTS, r.status);
    const resp = h('textarea', { rows: 2, placeholder: r._source === 'request' ? 'Reply to the student (they will see this)' : 'Resolution note (internal)', value: r.response || '' });
    const testId = r.attempt?.test_id || r.test?.id;
    const testTitle = r.attempt?.test?.title || r.test?.title;
    return h('div', { class: `request ${r.status}` },
      h('div', { class: 'request-head' },
        h('div', h('strong', r.who?.full_name || '—'),
          r.who?.role && r.who.role !== 'student' ? badge(r.who.role, r.who.role === 'guest' ? 'warn' : '') : null,
          ' · ', requestKindLabel(r.kind)),
        h('div', statusBadge(r.status), h('span', { class: 'muted small' }, ` ${fmtDate(r.created_at)}`))),
      h('div', { class: 'request-ctx muted small' },
        r.subject ? h('span', r.subject) : null,
        testTitle ? h('span', `Test: ${testTitle}`) : null,
        r.attempt ? h('a', { href: `#/staff/attempts/${r.attempt.id}` }, `Attempt score ${r.attempt.score ?? '—'}/${r.attempt.max_score ?? '—'}`) : null,
        r.paper ? h('span', `Paper: ${r.paper.code}`) : null,
        r.question_id ? h('button', { class: 'link small', onclick: () => showQuestion(r.question_id) }, 'View question') : null),
      h('p', { class: 'pre request-msg' }, r.message),
      h('div', { class: 'request-reply' }, resp,
        h('div', { class: 'actions split' },
          h('div', { class: 'actions' }, status,
            r._source === 'request' && r.kind === 'retest' && testId && r.who?.role === 'student'
              ? h('button', { class: 'btn ghost small', onclick: () => assignDialog({ id: testId, title: testTitle }, async () => {
                status.value = 'resolved';
                if (!resp.value) resp.value = 'Retest granted. You can find it on your home page.';
              }, session, { studentId: r.who.id, note: 'Retest' }) }, 'Grant retest…') : null),
          h('button', { class: 'btn small', onclick: async () => {
            try {
              if (r._source === 'request') {
                await q(sb.from('requests').update({ status: status.value, response: resp.value.trim() || null }).eq('id', r.id));
              } else if (r._source === 'db_guest') {
                await q(sb.from('guest_question_flags').update({
                  status: status.value, response: resp.value.trim() || null,
                  responded_by: session.user.id, responded_at: new Date().toISOString(),
                }).eq('id', r.id));
              } else {
                const res = await fetch(`/api/flags/${encodeURIComponent(r.id)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ status: status.value, response: resp.value.trim() }),
                });
                if (!res.ok) throw new Error('Could not update flag');
              }
              toast('Updated');
              load();
            } catch (e) { errorToast(e); }
          } }, 'Save reply'))),
      r.responded_at ? h('div', { class: 'muted small' }, `Last answered by ${r.responder?.full_name || 'staff'} · ${fmtDate(r.responded_at)}`) : null);
  }

  async function showQuestion(qid) {
    try {
      const qq = await q(sb.from('questions').select('*').eq('id', qid).single());
      modal(qq.source_ref || 'Question', renderQuestion(qq, { showKey: true, schemeOpen: true }), { wide: true });
    } catch (e) { errorToast(e); }
  }

  add(root,
    pageHead('Feedback, Flags & Retest Queue', 'Retest requests, score reviews, and flagged question errors from students, teachers, and guests.'),
    card(null, h('div', { class: 'filters' },
      select([{ value: 'active', label: 'Open + in review' }, ...STATUS_OPTS, { value: '', label: 'All' }], 'active', { onchange: (e) => { f.status = e.target.value; load(); } }),
      select([{ value: '', label: 'All types' }, ...REQUEST_KINDS], f.kind, { onchange: (e) => { f.kind = e.target.value; load(); } })),
    listBox));
  await load();
}
