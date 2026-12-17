// Universal "Flag / Report Error" button + Staff Notification Bell.
// Works during live tests, attempt reviews, guest/student practice, and question bank.
import { sb, configured, q, rpc } from '../supa.js';
import { h, modal, field, select, toast, errorToast } from '../ui.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const FLAG_REASONS = [
  { value: 'wrong_key', label: 'Wrong answer key / mark scheme' },
  { value: 'typo', label: 'Typo or unclear wording' },
  { value: 'missing_figure', label: 'Missing or broken figure / table' },
  { value: 'wrong_topic', label: 'Wrong chapter or level' },
  { value: 'other', label: 'Other issue' },
];

export function flagQuestionButton(question, opts = {}) {
  const label = opts.label || '⚑ Flag question error';
  return h('button', {
    class: 'link small flag-btn',
    type: 'button',
    onclick: () => openFlagModal(question, opts),
  }, label);
}

export function openFlagModal(question, { session = null, testId = null, attemptId = null, testTitle = '', number = null, context = 'practice' } = {}) {
  const reason = select(FLAG_REASONS, 'wrong_key');
  const desc = h('textarea', {
    rows: 4,
    required: true,
    minlength: 3,
    placeholder: 'Describe what is wrong with this question (e.g. option C should be correct, missing diagram, wrong unit)…',
  });

  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      const text = desc.value.trim();
      if (text.length < 3) {
        toast('Please describe the issue briefly.', 'err');
        return;
      }
      const reasonLabel = FLAG_REASONS.find((r) => r.value === reason.value)?.label || reason.value;
      const fullMessage = `[${reasonLabel}] ${text}`;
      const isUuid = UUID_RE.test(String(question?.id || ''));
      const subjectParts = [
        testTitle || (context === 'practice' ? 'Practice question' : 'Question'),
        number ? `Q${number}` : null,
        question?.source_ref || null,
      ].filter(Boolean);

      try {
        if (session?.user?.id && configured && sb && isUuid) {
          await q(sb.from('requests').insert({
            kind: 'question',
            question_id: question.id,
            test_id: UUID_RE.test(String(testId || '')) ? testId : null,
            attempt_id: UUID_RE.test(String(attemptId || '')) ? attemptId : null,
            subject: subjectParts.join(' · ').slice(0, 140),
            message: fullMessage,
            created_by: session.user.id,
          }));
        } else {
          let savedToDb = false;
          if (configured && sb && isUuid) {
            try {
              await rpc('report_question_issue', {
                p_question_id: question.id,
                p_source_ref: question.source_ref || subjectParts.join(' · '),
                p_reason: reason.value,
                p_message: fullMessage,
              });
              savedToDb = true;
            } catch (_) { /* fall back to local server endpoint */ }
          }
          if (!savedToDb) {
            const res = await fetch('/api/flags', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                questionId: String(question?.id || ''),
                sourceRef: question?.source_ref || subjectParts.join(' · '),
                reason: reason.value,
                message: fullMessage,
                context,
              }),
            });
            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err.error || 'Could not send flag');
            }
          }
        }
        toast('Question flagged — teachers and admin have been notified.');
        m.close();
        document.dispatchEvent(new CustomEvent('flagschanged'));
      } catch (err) {
        errorToast(err);
      }
    },
  },
  h('p', { class: 'muted small' }, `Reporting: ${question?.source_ref || (number ? `Question ${number}` : 'Question')}`),
  field('Issue type', reason),
  field('Description', desc),
  h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'submit' }, 'Submit flag')));

  const m = modal('Flag error in question', form);
}

// Fetch count of open requests + question flags for staff notification badge.
export async function fetchOpenNotificationCount() {
  let total = 0;
  let flags = 0;

  if (configured && sb) {
    try {
      const [reqRes, gfRes] = await Promise.allSettled([
        sb.from('requests').select('id, kind', { count: 'exact' }).in('status', ['open', 'in_review']),
        sb.from('guest_question_flags').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_review']),
      ]);
      if (reqRes.status === 'fulfilled' && !reqRes.value.error) {
        const rows = reqRes.value.data || [];
        total += reqRes.value.count ?? rows.length;
        flags += rows.filter((r) => r.kind === 'question' || r.kind === 'paper').length;
      }
      if (gfRes.status === 'fulfilled' && !gfRes.value.error) {
        const gfCount = gfRes.value.count ?? 0;
        total += gfCount;
        flags += gfCount;
      }
    } catch (_) { /* ignore */ }
  }

  try {
    const res = await fetch('/api/flags?status=active');
    if (res.ok) {
      const data = await res.json();
      const localCount = Array.isArray(data.flags) ? data.flags.length : 0;
      total += localCount;
      flags += localCount;
    }
  } catch (_) { /* ignore */ }

  return { total, flags };
}

export function staffNotificationBell() {
  const countBadge = h('span', { class: 'notif-badge', style: { display: 'none' } }, '0');
  const btn = h('a', {
    href: '#/staff/requests',
    class: 'icon-btn notif-bell',
    title: 'Notifications: open requests & question flags',
    'aria-label': 'Open notifications',
  }, '🔔', countBadge);

  let timer = 0;
  async function refresh() {
    if (!document.body.contains(btn)) {
      clearInterval(timer);
      document.removeEventListener('flagschanged', refresh);
      return;
    }
    const { total, flags } = await fetchOpenNotificationCount();
    if (total > 0) {
      countBadge.textContent = total > 99 ? '99+' : String(total);
      countBadge.style.display = 'inline-grid';
      btn.title = `${total} open request(s) (${flags} question flag${flags === 1 ? '' : 's'})`;
      btn.classList.toggle('has-alerts', true);
    } else {
      countBadge.style.display = 'none';
      btn.title = 'No open flags or requests';
      btn.classList.remove('has-alerts');
    }
  }

  document.addEventListener('flagschanged', refresh);
  timer = setInterval(refresh, 45000);
  refresh();
  return { el: btn, refresh };
}
