// Human-readable activity history lines
export function activityText(a) {
  const d = a.details || {};
  const score = d.score !== undefined && d.score !== null ? ` (${d.score}/${d.max})` : '';
  switch (a.action) {
    case 'account_created': return 'Account created';
    case 'test_assigned': return `Test assigned: ${d.test || ''}${d.due_at ? ` · due ${new Date(d.due_at).toLocaleDateString()}` : ''}`;
    case 'test_started': return `Started test: ${d.test || ''}`;
    case 'test_submitted': return `Submitted test: ${d.test || ''}${score}`;
    case 'test_marked': return `Test marked: ${d.test || ''}${score}`;
    case 'topic_quiz': return `Topic quiz: ${d.chapter || ''}${score} · ${d.points ?? 0} points`;
    case 'task_submitted': return `Handed in written work: ${d.page || ''}`;
    case 'task_marked': return `Written work marked: ${d.page || ''}${score}`;
    case 'page_completed': return `Completed page: ${d.page || ''}`;
    case 'comment_added': return 'New teacher comment';
    case 'request_created': return `Sent a request (${String(d.kind || '').replace('_', ' ')})`;
    case 'request_updated': return `Request updated: ${String(d.status || '').replace('_', ' ')}`;
    default: return a.action.replace(/_/g, ' ');
  }
}
