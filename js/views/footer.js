import { h } from '../ui.js';
import { PORTAL_NAME } from '../config.js';

export function siteFooter() {
  return h('footer', { class: 'site-footer no-print' },
    h('span', { class: 'muted small' }, `${PORTAL_NAME} · IGCSE, AS & A Level Physics`),
    h('nav', { class: 'footer-links', 'aria-label': 'Footer links' },
      h('a', { href: '#/practice', class: 'small' }, 'Practice'),
      h('a', { href: '#/simulators', class: 'small' }, 'Simulators'),
      h('a', { href: '#/generator', class: 'footer-gen-link', title: 'For teachers: create topic-wise printable worksheets' }, 'Test Generator')));
}
