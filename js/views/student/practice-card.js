// Big "Practice" banner at the top of the student home page.
import { rpc } from '../../supa.js';
import { h } from '../../ui.js';

export function practiceCard() {
  const stats = h('div', { class: 'px-home-stats' });
  const el = h('section', { class: 'px-home' },
    h('div', { class: 'px-home-glow', 'aria-hidden': 'true' }),
    h('div', { class: 'px-home-main' },
      h('div', { class: 'px-kicker' }, '🎯 Practice zone'),
      h('h2', 'Practise past paper questions'),
      h('p', 'MCQs and exam-style questions by topic or by year. Instant feedback, and the score stays just for you.'),
      stats,
      h('div', { class: 'px-home-btns' },
        h('a', { class: 'btn px-home-go', href: '#/me/practice?go=quick' }, '⚡ Quick 10'),
        h('a', { class: 'btn ghost', href: '#/me/practice' }, '📚 Choose topics or years'),
        h('a', { class: 'btn ghost', href: '#/me/practice?go=written' }, '✍️ Written question'))));
  rpc('practice_stats').then((s) => {
    if (!s) return;
    const item = (icon, v, label) => h('span', { class: 'px-home-stat' }, icon, ' ', h('strong', String(v)), ` ${label}`);
    stats.replaceChildren(...[
      item('🔥', s.streak || 0, s.streak === 1 ? 'day streak' : 'days streak'),
      item('✅', s.answered || 0, 'answered'),
      s.answered ? item('🎯', `${Math.round(((s.correct || 0) / s.answered) * 100)}%`, 'right') : null,
      s.to_redo ? h('a', { class: 'px-home-stat link', href: '#/me/practice?go=mistakes' }, '🔁 ', h('strong', String(s.to_redo)), ' to fix') : null].filter(Boolean));
  }).catch(() => { /* before SQL 0018: banner still links to Practice */ });
  return el;
}
