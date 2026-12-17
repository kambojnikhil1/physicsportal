// Shared data helpers for courses (student view, staff preview and builder).
import { sb, q, rpc } from '../supa.js';
import { h } from '../ui.js';

export const KINDS = {
  notes: { icon: '📘', label: 'Notes' },
  simulation: { icon: '🧪', label: 'Simulation' },
  video: { icon: '🎬', label: 'Video' },
  practice: { icon: '✏️', label: 'Practice' },
  quiz: { icon: '⚡', label: 'Quiz' },
};
export const kindOptions = Object.entries(KINDS).map(([value, k]) => ({ value, label: `${k.icon} ${k.label}` }));

// Course cover gradients
export const COVERS = {
  cyan: ['#0ea5e9', '#6366f1'],
  violet: ['#8b5cf6', '#ec4899'],
  amber: ['#f59e0b', '#ef4444'],
  green: ['#10b981', '#0ea5e9'],
  rose: ['#f43f5e', '#a855f7'],
  galaxy: ['#312e81', '#db2777'],
  ocean: ['#0f766e', '#1d4ed8'],
  sunset: ['#f97316', '#7c3aed'],
};
export const coverStyle = (c) => {
  const [a, b] = COVERS[c] || COVERS.cyan;
  return { background: `radial-gradient(circle at 80% 15%, rgba(255,255,255,.28), transparent 45%), linear-gradient(135deg, ${a}, ${b})` };
};
export const ICONS = ['⚛', '🚀', '🪐', '🌌', '⚡', '🧲', '💡', '🔭', '🌊', '🔥', '❄️', '🎢', '⚙️', '🔋', '☢️', '🌍', '🌞', '🎯', '🧪', '📡'];

// Links differ for students and for staff previewing as a student.
export function paths(session) {
  const staff = session.profile.role !== 'student';
  return {
    preview: staff,
    courses: staff ? '#/staff/courses' : '#/me/courses',
    course: (id) => (staff ? `#/staff/learn/${id}` : `#/me/courses/${id}`),
    page: (id) => (staff ? `#/staff/learn/page/${id}` : `#/me/pages/${id}`),
    practice: (id) => (staff ? `#/staff/learn/practice/${id}` : `#/me/practice/${id}`),
    quiz: (id) => (staff ? `#/staff/learn/quiz/${id}` : `#/me/quiz/${id}`),
  };
}

export async function loadCourseTree(courseId, userId) {
  const [course, chapters, pages, progress] = await Promise.all([
    q(sb.from('courses').select('*').eq('id', courseId).maybeSingle()),
    q(sb.from('course_chapters').select('*').eq('course_id', courseId).order('sort_order').order('created_at')),
    q(sb.from('course_pages').select('id, chapter_id, title, kind, minutes, published, sort_order, updated_at').eq('course_id', courseId).order('sort_order').order('created_at')),
    userId ? q(sb.from('page_progress').select('page_id, status, updated_at').eq('course_id', courseId).eq('student_id', userId)) : [],
  ]);
  if (!course) throw new Error('Course not found, or it is not open to you yet.');
  const prog = new Map(progress.map((p) => [p.page_id, p]));
  const chs = chapters.map((c) => ({ ...c, pages: pages.filter((p) => p.chapter_id === c.id) }));
  const flat = chs.flatMap((c) => c.pages.map((p) => ({ ...p, chapter: c })));
  return { course, chapters: chs, pages: flat, progress: prog };
}

export function stats(pages, progress) {
  const total = pages.length;
  const done = pages.filter((p) => progress.get(p.id)?.status === 'done').length;
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}

// Next page to study: first started-but-not-done, else first not done.
export function nextPage(pages, progress) {
  const lastSeen = [...progress.values()].filter((p) => p.status !== 'done').sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
  return (lastSeen && pages.find((p) => p.id === lastSeen.page_id)) || pages.find((p) => progress.get(p.id)?.status !== 'done') || null;
}

export const setProgress = (pageId, status) => rpc('set_page_progress', { p_page: pageId, p_status: status });

export function progressBar(pct, { label = true, big = false } = {}) {
  return h('div', { class: `pbar ${big ? 'big' : ''}` },
    h('div', { class: 'pbar-track' }, h('div', { class: 'pbar-fill', style: { width: `${pct}%` } })),
    label ? h('span', { class: 'pbar-label' }, `${pct}%`) : null);
}

export function progressRing(pct, size = 92) {
  const r = 40; const c = 2 * Math.PI * r;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.classList.add('pring');
  svg.innerHTML = `<circle cx="50" cy="50" r="${r}" class="pring-track"/><circle cx="50" cy="50" r="${r}" class="pring-fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/><text x="50" y="55" text-anchor="middle">${pct}%</text>`;
  return svg;
}

export function statusIcon(st) {
  if (st === 'done') return h('span', { class: 'pstat done', title: 'Completed' }, '✓');
  if (st === 'started') return h('span', { class: 'pstat started', title: 'In progress' }, '');
  return h('span', { class: 'pstat', title: 'Not started' }, '');
}

// Past paper question counts and my points (needs migration 0006; empty if not run yet).
export async function pyqInfo(courseId) {
  try {
    const [counts, points] = await Promise.all([rpc('pyq_counts', { p_course: courseId }), rpc('my_course_points', { p_course: courseId })]);
    return { counts: counts || {}, points: points || { quiz_points: 0, practice_points: 0, best: {}, practice: {} } };
  } catch (e) {
    console.warn('PYQ not available:', e.message);
    return { counts: {}, points: { quiz_points: 0, practice_points: 0, best: {}, practice: {} } };
  }
}
