// Universal content style: one set of rules (fonts, headings, images,
// callouts...) that every course page follows. Admin edits it on the
// "Course style" page; it is stored in portal_settings('content_style').
import { sb } from '../supa.js';

export const FONTS = [
  { name: 'Space Grotesk', kind: 'Modern, techy' },
  { name: 'Inter', kind: 'Clean, very readable' },
  { name: 'Poppins', kind: 'Friendly, rounded' },
  { name: 'Outfit', kind: 'Geometric' },
  { name: 'Lexend', kind: 'Designed for easy reading' },
  { name: 'Sora', kind: 'Futuristic' },
  { name: 'Manrope', kind: 'Modern sans' },
  { name: 'Nunito', kind: 'Soft, rounded' },
  { name: 'Atkinson Hyperlegible', kind: 'Extra legible' },
  { name: 'Orbitron', kind: 'Sci-fi (headings only)' },
  { name: 'Exo 2', kind: 'Sci-fi' },
  { name: 'Merriweather', kind: 'Classic serif' },
  { name: 'Roboto Slab', kind: 'Slab serif' },
];

export const COLOR_OPTIONS = [
  { value: 'gradient', label: 'Glow gradient' },
  { value: 'accent', label: 'Accent colour' },
  { value: 'accent2', label: 'Second accent' },
  { value: 'ink', label: 'Text colour' },
  { value: 'custom', label: 'Custom colour' },
];

export const DEFAULT_STYLE = {
  headingFont: 'Space Grotesk',
  bodyFont: 'Inter',
  applyToPortal: true,      // use the same fonts in the whole portal
  baseSize: 17,             // px
  lineHeight: 1.7,
  width: 'medium',          // narrow | medium | wide
  h1Size: 2.3, h1Color: 'gradient', h1Custom: '#38bdf8',
  h2Size: 1.6, h2Color: 'accent', h2Custom: '#a78bfa', h2Deco: 'bar',   // none | bar | underline | glow
  h3Size: 1.22, h3Color: 'ink', h3Custom: '#fbbf24', h3Upper: false,
  imageRadius: 14, imageShadow: true, imageFrame: false,                // frame = white card behind diagrams
  calloutStyle: 'glass',    // glass | solid | bar
  keyTerm: 'highlight',     // highlight | underline | pill
  tableStyle: 'striped',    // striped | lined | boxed
};

// Text column (in rem, so it grows with the reader's text size; 1rem = 15px at the default size).
// Diagrams, simulators, banners and side-by-side blocks may go WIDE_EXTRA wider when the screen has room.
const WIDTHS = { narrow: '48rem', medium: '57rem', wide: '72rem' };
const WIDE_EXTRA = '14rem';
// --pp-zoom (set by the portal on very large screens) scales text and widths together.

let current = { ...DEFAULT_STYLE };
export const getStyle = () => current;

function colorOf(mode, custom) {
  if (mode === 'accent') return 'var(--accent)';
  if (mode === 'accent2') return 'var(--accent-2)';
  if (mode === 'ink') return 'var(--ink)';
  if (mode === 'custom') return /^#[0-9a-f]{3,8}$/i.test(custom || '') ? custom : 'var(--accent)';
  return null; // gradient
}

function headingRule(sel, mode, custom, extra = '') {
  const c = colorOf(mode, custom);
  return c
    ? `${sel}{color:${c};${extra}}`
    : `${sel}{background:linear-gradient(90deg,var(--ink) 15%,var(--accent) 100%);-webkit-background-clip:text;background-clip:text;color:transparent;${extra}}`;
}

const fam = (f, fallback = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif') => `"${String(f).replace(/"/g, '')}",${fallback}`;

export function fontsHref(style = current) {
  const names = [...new Set([style.headingFont, style.bodyFont])].filter((n) => FONTS.some((f) => f.name === n));
  if (!names.length) return null;
  return `https://fonts.googleapis.com/css2?${names.map((n) => `family=${n.replace(/ /g, '+')}:wght@400;500;600;700`).join('&')}&display=swap`;
}

// CSS for page content. scope: '.pp-content' (inside the portal) or 'body' (inside a sandboxed page frame).
export function contentCss(input = current, scope = '.pp-content') {
  const s = { ...DEFAULT_STYLE, ...(input || {}) };
  const S = scope;
  const r = Number(s.imageRadius) || 0;
  const measure = `calc(${WIDTHS[s.width] || WIDTHS.medium} * var(--pp-zoom, 1))`;
  const wide = `calc((${WIDTHS[s.width] || WIDTHS.medium} + ${WIDE_EXTRA}) * var(--pp-zoom, 1))`;
  // Wide blocks break out of the text column, up to the width of their container
  // (.page-body in the portal; the frame itself in a sandboxed page).
  const wideIn = scope === 'body' ? 'html' : '.page-body';
  const wideSel = ['.pp-dia', 'figure.pp-diagram', '.pp-cols', '.pp-cards', '.pp-gallery', '.pp-embed'];
  const h2Deco = {
    none: '',
    bar: `padding-left:.7em;border-left:4px solid var(--accent);`,
    underline: `padding-bottom:.25em;border-bottom:2px solid color-mix(in srgb,var(--accent) 45%,transparent);`,
    glow: `text-shadow:0 0 18px color-mix(in srgb,var(--accent) 45%,transparent);`,
  }[s.h2Deco] || '';
  const callout = {
    glass: `background:color-mix(in srgb,var(--c) 11%,transparent);border:1px solid color-mix(in srgb,var(--c) 35%,transparent);`,
    solid: `background:color-mix(in srgb,var(--c) 22%,var(--panel-solid,#111836));border:1px solid transparent;`,
    bar: `background:var(--raised,rgba(255,255,255,.04));border:1px solid var(--line);border-left:5px solid var(--c);`,
  }[s.calloutStyle] || '';
  const keyTerm = {
    highlight: `background:linear-gradient(transparent 55%,color-mix(in srgb,var(--accent) 35%,transparent) 55%);font-weight:600;`,
    underline: `border-bottom:2px dotted var(--accent);font-weight:600;`,
    pill: `background:var(--accent-soft);color:var(--accent);padding:0 .4em;border-radius:99px;font-weight:600;`,
  }[s.keyTerm] || '';
  const table = {
    striped: `${S} tbody tr:nth-child(odd) td{background:var(--raised,rgba(255,255,255,.04))}`,
    lined: `${S} td,${S} th{border-bottom:1px solid var(--line)}`,
    boxed: `${S} td,${S} th{border:1px solid var(--line)}`,
  }[s.tableStyle] || '';

  return `
${S}{--pp-measure:${measure};--pp-wide:${wide};font-family:${fam(s.bodyFont)};font-size:calc(${(Number(s.baseSize) || 17) / 15} * 1rem * var(--pp-zoom, 1));line-height:${Number(s.lineHeight) || 1.7};color:var(--ink);max-width:var(--pp-measure);margin:0 auto;overflow-wrap:break-word}
${scope === 'body' ? '' : `body{--pp-wide:${wide}}`}
${wideSel.map((x) => `${wideIn} ${S} > ${x}`).join(',')}{margin-left:calc(50% - min(var(--pp-wide), 100cqw) / 2);margin-right:calc(50% - min(var(--pp-wide), 100cqw) / 2)}
${S}::after{content:"";display:block;clear:both}
${S}{--pa:var(--accent);--pb:var(--accent-2);--pc:#f59e0b}
${S} .pp-callout,${S} .pp-formula,${S} .pp-example,${S} .pp-quiz,${S} .pp-poll,${S} details.pp-reveal,${S} table,${S} .pp-cards,${S} .pp-cols,${S} blockquote,${S} pre{display:flow-root}
${S} table{display:table}
${S} .pp-cols{display:grid}
${S} .pp-cards{display:grid}
${S} h1,${S} h2,${S} h3,${S} h4{font-family:${fam(s.headingFont)};line-height:1.2;letter-spacing:-.015em;margin:1.4em 0 .55em}
${S} > :first-child{margin-top:0}
${headingRule(`${S} h1`, s.h1Color, s.h1Custom, `font-size:${s.h1Size}em;font-weight:700;`)}
${headingRule(`${S} h2`, s.h2Color, s.h2Custom, `font-size:${s.h2Size}em;font-weight:700;${h2Deco}`)}
${headingRule(`${S} h3`, s.h3Color, s.h3Custom, `font-size:${s.h3Size}em;font-weight:600;${s.h3Upper ? 'text-transform:uppercase;letter-spacing:.06em;' : ''}`)}
${S} h4{font-size:1.05em}
${S} p{margin:0 0 .9em}
${S} a{color:var(--accent);text-underline-offset:3px}
${S} ul,${S} ol{padding-left:1.4em;margin:0 0 1em}
${S} li{margin:.25em 0}
${S} li::marker{color:var(--accent)}
${S} hr{border:0;height:1px;margin:2em 0;background:linear-gradient(90deg,transparent,var(--accent),transparent)}
${S} blockquote{margin:1.2em 0;padding:.6em 1.1em;border-left:4px solid var(--accent-2);background:var(--raised,rgba(255,255,255,.04));border-radius:0 10px 10px 0;font-style:italic}
${S} code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em;background:var(--accent-soft);padding:.1em .35em;border-radius:5px}
${S} pre{background:rgba(0,0,0,.35);color:#e7ecff;padding:1em;border-radius:10px;overflow:auto;font-size:.88em}
${S} pre code{background:none;padding:0}
${S} sub,${S} sup{line-height:0}
${S} table{border-collapse:collapse;width:100%;margin:1em 0;font-size:.95em}
${S} th{background:var(--accent-soft);color:var(--ink);text-align:left;font-weight:700}
${S} td,${S} th{padding:.5em .75em;vertical-align:top}
${table}
${S} .pp-key{${keyTerm}}
${S} img{max-width:100%;height:auto;border-radius:${r}px;${s.imageShadow ? 'box-shadow:0 10px 30px rgba(0,0,0,.28);' : ''}${s.imageFrame ? 'background:#fff;padding:8px;' : ''}}
${S} figure{margin:1.2em 0}
${S} figure img{display:block;width:100%}
${S} figcaption{font-size:.85em;color:var(--muted);text-align:center;margin-top:.5em}
${S} .pp-fig{width:100%}
${S} .pp-img-left{float:left;margin:.3em 1.4em .8em 0;max-width:60%}
${S} .pp-img-right{float:right;margin:.3em 0 .8em 1.4em;max-width:60%}
${S} .pp-img-center{margin-left:auto;margin-right:auto}
${S} .pp-img-full{width:100% !important}
${S} .pp-img-frame img{background:#fff;padding:8px}
${S} figure.pp-fig img{cursor:zoom-in}
${S} figure.pp-fig figcaption{font-style:italic;line-height:1.45}
${S} .pp-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:1em 1.2em;margin:1.3em 0;align-items:start}
${S} .pp-gallery > figure{margin:0;max-width:none !important;float:none}
${S} .pp-table{overflow-x:auto;margin:1em 0;-webkit-overflow-scrolling:touch}
${S} .pp-table > table{margin:0}
${S} .pp-embed.pp-doc{background:#fff}
${S} .pp-embed{position:relative;width:100%;margin:1.3em auto;border-radius:${Math.max(r, 10)}px;overflow:hidden;background:#000;box-shadow:0 0 0 1px var(--line),0 12px 34px rgba(0,0,0,.3)}
${S} .pp-embed::before{content:"";display:block;padding-top:56.25%}
${S} .pp-embed.pp-ratio-43::before{padding-top:75%}
${S} .pp-embed.pp-ratio-tall::before{padding-top:100%}
${S} .pp-embed iframe,${S} .pp-embed video{position:absolute;inset:0;width:100%;height:100%;border:0}
${S} .pp-embed.pp-sim{box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 55%,transparent),0 0 30px color-mix(in srgb,var(--accent) 25%,transparent)}
${S} .pp-lab{margin:1.3em 0;border-radius:${Math.max(r, 10)}px;overflow:hidden;background:var(--panel,#0a1430);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 55%,transparent),0 0 30px color-mix(in srgb,var(--accent) 20%,transparent)}
${S} .pp-lab-bar{display:flex;align-items:center;gap:.6em;padding:.45em .6em .45em .9em;font-size:.85em;font-weight:700;background:color-mix(in srgb,var(--accent) 14%,transparent)}
${S} .pp-lab-name{margin-right:auto}
${S} .pp-lab-fs{font:inherit;font-weight:700;min-height:36px;padding:0 .9em;border-radius:9px;border:1px solid color-mix(in srgb,var(--accent) 50%,transparent);background:transparent;color:inherit;cursor:pointer}
${S} .pp-lab-frame{display:block;width:100%;border:0;background:transparent}
${S} .pp-lab:fullscreen,${S} .pp-lab.pp-lab-max{position:fixed;inset:0;z-index:9999;margin:0;border-radius:0;display:flex;flex-direction:column;background:var(--bg,#070d1f)}
${S} .pp-lab:fullscreen .pp-lab-frame,${S} .pp-lab.pp-lab-max .pp-lab-frame{flex:1;height:auto !important}
${S} .pp-lab > p{margin:0;padding:1.4em 1em;text-align:center;font-weight:700}
${S} .pp-lab > p small{display:block;font-weight:500;opacity:.75}
${S} .pp-task{margin:1.3em 0;border:2px dashed color-mix(in srgb,var(--accent) 55%,transparent);border-radius:${Math.max(r, 10)}px;background:color-mix(in srgb,var(--accent) 7%,transparent)}
${S} .pp-task > p{margin:0;padding:1.2em 1em;text-align:center;font-weight:700}
${S} .pp-task > p small{display:block;font-weight:500;opacity:.75}
${S} .pp-embed-label{font-size:.8em;font-weight:700;color:var(--accent);margin:-.6em 0 1.2em;text-align:center;letter-spacing:.04em;text-transform:uppercase}
${S} .pp-callout{--c:var(--info,#60a5fa);${callout}border-radius:14px;padding:.9em 1.15em;margin:1.2em 0}
${S} .pp-callout > :last-child{margin-bottom:0}
${S} .pp-callout-title{font-family:${fam(s.headingFont)};font-weight:700;color:var(--c);margin:0 0 .35em !important;font-size:1.02em}
${S} .pp-tip{--c:#38bdf8} ${S} .pp-exam{--c:#fbbf24} ${S} .pp-warn{--c:#fb7185} ${S} .pp-real{--c:#34d399} ${S} .pp-fact{--c:#c084fc} ${S} .pp-def{--c:#60a5fa}
${S} .pp-formula{text-align:center;margin:1.4em auto;padding:1.1em 1.4em;border-radius:16px;font-size:1.25em;max-width:34em;background:radial-gradient(ellipse at top,color-mix(in srgb,var(--accent) 16%,transparent),transparent 75%),var(--raised,rgba(255,255,255,.04));border:1px solid color-mix(in srgb,var(--accent) 40%,transparent)}
${S} .pp-formula .katex-display{overflow-x:auto;overflow-y:hidden;padding:.1em 0}
${S} .pp-formula small{display:block;font-size:.62em;color:var(--muted);margin-top:.5em}
${S} .pp-example{border:1px dashed color-mix(in srgb,var(--accent-2) 60%,transparent);border-radius:14px;padding:1em 1.2em;margin:1.3em 0}
${S} .pp-dia{display:flow-root;margin:1.4em 0;padding:1em 1.1em .9em;border-radius:16px;border:1px solid color-mix(in srgb,var(--accent) 30%,transparent);background:var(--raised,rgba(255,255,255,.04))}
${S} .pp-dia:empty::before{content:"📈 Interactive diagram: " attr(data-dia);color:var(--muted);font-size:.9em}
${S} .pp-dia .pd-title{font-family:${fam(s.headingFont)};font-weight:700;margin:0 0 .5em !important;color:var(--ink)}
${S} .pp-dia .pd-title::before{content:"📈 ";}
${S} .pd-svg{display:block;width:100%;height:auto;max-height:70vh;font-family:inherit;touch-action:none;user-select:none}
${S} .pd-svg text{fill:var(--ink)}
${S} .pd-tick{font-size:11px;fill:var(--muted) !important}
${S} .pd-label{font-size:13px;font-weight:700}
${S} .pd-big{font-size:17px;font-weight:800}
${S} .pd-grid line{stroke:var(--line);stroke-width:1;opacity:.7}
${S} .pd-axis{stroke:var(--muted);stroke-width:1.5}
${S} .pd-line{stroke-width:2;fill:none;stroke-linecap:round}
${S} .pd-thick{stroke-width:3.2}
${S} .pd-curve{stroke-width:3;fill:none;stroke-linejoin:round}
${S} .pd-a{stroke:var(--pa)} ${S} .pd-b{stroke:var(--pb)} ${S} .pd-c{stroke:var(--pc)} ${S} .pd-ink{stroke:var(--ink)} ${S} .pd-muted{stroke:var(--muted)} ${S} .pd-good{stroke:#22c55e} ${S} .pd-bad{stroke:#ef4444}
${S} .pd-fill-a{fill:var(--pa) !important} ${S} .pd-fill-b{fill:var(--pb) !important} ${S} .pd-fill-c{fill:var(--pc) !important} ${S} .pd-fill-ink{fill:var(--ink) !important} ${S} .pd-fill-muted{fill:var(--muted) !important} ${S} .pd-fill-good{fill:#22c55e !important} ${S} .pd-fill-bad{fill:#ef4444 !important}
${S} .pd-area{fill:color-mix(in srgb,var(--pa) 28%,transparent);stroke:none}
${S} .pd-ring{fill:color-mix(in srgb,var(--pa) 10%,transparent);stroke:var(--line)} ${S} .pd-ring2{fill:color-mix(in srgb,var(--pa) 20%,transparent);stroke:var(--line)}
${S} .pd-dot{fill:var(--pc);stroke:var(--panel-solid,#111836);stroke-width:1.5}
${S} .pd-ball{fill:var(--pc);stroke:var(--ink);stroke-width:1.5}
${S} .pd-body{fill:color-mix(in srgb,var(--muted) 25%,transparent);stroke:var(--muted)} ${S} .pd-body2{fill:color-mix(in srgb,var(--pb) 22%,transparent);stroke:var(--pb)}
${S} .pd-scale{stroke:var(--ink);stroke-width:1.2}
${S} .pd-ground{stroke:var(--muted);stroke-width:2}
${S} .pd-grab{fill:transparent;stroke-width:2.5;cursor:grab;stroke-dasharray:3 3} ${S} .pd-grab-a{stroke:var(--pa)} ${S} .pd-grab-b{stroke:var(--pb)} ${S} .pd-grab:active{cursor:grabbing}
${S} .pd-ctrls{display:flex;flex-wrap:wrap;gap:.5em 1.2em;align-items:center;margin:.7em 0 .2em;font-size:.88em}
${S} .pd-slider{display:grid;grid-template-columns:auto minmax(5em,1fr) auto;align-items:center;gap:.55em;flex:1 1 21em;min-width:min(100%,19em)}
${S} .pd-sl-name{color:var(--muted);max-width:9.5em;line-height:1.25}
${S} .pd-slider input{width:100%;accent-color:var(--accent);margin:0}
${S} .pd-slider output{font-weight:700;min-width:5.5em;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
${S} .pd-btn{font:inherit;font-size:.95em;padding:.35em .9em;border-radius:99px;border:1px solid var(--line);background:var(--panel-solid,#111836);color:var(--ink);cursor:pointer}
${S} .pd-btn:hover{border-color:var(--accent)} ${S} .pd-primary{background:var(--accent);color:var(--accent-ink,#04111f);border-color:transparent;font-weight:700}
${S} .pd-select{font:inherit;font-size:.95em;padding:.35em .6em;border-radius:8px;border:1px solid var(--line);background:var(--panel-solid,#111836);color:var(--ink)}
${S} .pd-toggle{display:flex;align-items:center;gap:.4em;cursor:pointer;color:var(--muted)} ${S} .pd-toggle input{accent-color:var(--accent)}
${S} .pd-read{display:flex;flex-wrap:wrap;gap:.4em;margin:.5em 0 .2em}
${S} .pd-chip{font-size:.82em;padding:.25em .7em;border-radius:99px;background:var(--panel-solid,#111836);border:1px solid var(--line);font-variant-numeric:tabular-nums}
${S} .pd-chip b{font-weight:600;color:var(--muted)} ${S} .pd-chip-a{border-color:var(--pa)} ${S} .pd-chip-b{border-color:var(--pb)} ${S} .pd-chip-c{border-color:var(--pc)}
${S} .pd-note{font-size:.84em;color:var(--muted);margin:.5em 0 0 !important}
${S} .pd-calc{display:grid;grid-template-columns:repeat(auto-fit,minmax(8.5em,1fr));gap:.6em;font-size:.9em}
${S} .pd-calc label{display:flex;flex-direction:column;gap:.2em;color:var(--muted)}
${S} .pd-calc input{font:inherit;padding:.35em .5em;border-radius:8px;border:1px solid var(--line);background:var(--panel-solid,#111836);color:var(--ink)}
${S} .pd-calc-out{margin-top:.8em;display:grid;gap:.25em;font-size:.92em}
${S} .pd-calc-out > div{display:flex;justify-content:space-between;gap:1em;padding:.3em .6em;border-radius:8px;background:var(--panel-solid,#111836)}
${S} .pd-calc-out span{color:var(--muted)} ${S} .pd-calc-final{border:1px solid var(--accent)}
${S} .pp-diagram{margin:1.3em auto;text-align:center} ${S} .pp-diagram svg{max-width:100%;height:auto}
${S} .pp-diagram svg text{fill:var(--ink);font-family:inherit} ${S} .pp-diagram figcaption{text-align:center}
${S} .pp-summary{border-radius:14px;padding:.9em 1.2em;margin:1.4em 0;background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 12%,transparent),transparent);border:1px solid color-mix(in srgb,var(--accent) 35%,transparent)}
${S} .pp-summary > :last-child{margin-bottom:0}
${S} .pp-objectives{border-left:4px solid var(--accent);padding:.4em 1em;margin:0 0 1.4em;background:var(--raised,rgba(255,255,255,.04));border-radius:0 12px 12px 0}
${S} .pp-objectives > :last-child{margin-bottom:0}
${S} .pp-example-title{font-family:${fam(s.headingFont)};font-weight:700;color:var(--accent-2);margin:0 0 .4em !important}
${S} ol.pp-steps{list-style:none;counter-reset:st;padding-left:0}
${S} ol.pp-steps > li{counter-increment:st;position:relative;padding-left:2.6em;margin:.7em 0}
${S} ol.pp-steps > li::before{content:counter(st);position:absolute;left:0;top:-.05em;width:1.8em;height:1.8em;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:.9em;background:var(--accent);color:var(--accent-ink,#04111f)}
${S} .pp-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.4em;margin:1em 0}
${S} .pp-cols > div > :last-child{margin-bottom:0}
@media (max-width:640px){${S} table{font-size:.88em;hyphens:auto} ${S} td,${S} th{padding:.45em .5em} ${S} > table{display:block;overflow-x:auto;width:100%} ${S} .pp-cols{grid-template-columns:1fr} ${S} .pp-img-left,${S} .pp-img-right{float:none;max-width:100%;width:100% !important;margin:1em 0}}
${S} details.pp-reveal{margin:1em 0;border:1px solid var(--line);border-radius:12px;background:var(--raised,rgba(255,255,255,.04));overflow:hidden}
${S} details.pp-reveal > summary{cursor:pointer;padding:.7em 1em;font-weight:700;color:var(--accent);list-style:none}
${S} details.pp-reveal > summary::before{content:"👀 ";}
${S} details.pp-reveal[open] > summary{border-bottom:1px solid var(--line)}
${S} details.pp-reveal > :not(summary){padding:0 1em}
${S} details.pp-reveal > :nth-child(2){padding-top:.8em}
${S} .pp-quiz,${S} .pp-poll{margin:1.4em 0;padding:1.1em 1.2em;border-radius:16px;border:1px solid color-mix(in srgb,var(--accent) 35%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 10%,transparent),color-mix(in srgb,var(--accent-2) 8%,transparent))}
${S} .pp-quiz::before{content:"⚡ Quick check";display:block;font-size:.75em;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--accent);margin-bottom:.4em}
${S} .pp-poll::before{content:"📊 Class poll";display:block;font-size:.75em;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--accent-2);margin-bottom:.4em}
${S} .pp-q{font-weight:600;margin:0 0 .7em !important}
${S} .pp-options{list-style:none;padding:0;margin:0;display:grid;gap:.5em}
${S} .pp-options > li{position:relative;margin:0;padding:.6em .9em .6em 2.6em;border:1px solid var(--line);border-radius:11px;background:var(--panel-solid,#111836);cursor:pointer;transition:transform .12s,border-color .12s,background .12s;counter-increment:opt}
${S} .pp-options{counter-reset:opt}
${S} .pp-options > li::before{content:counter(opt,upper-alpha);position:absolute;left:.75em;top:.55em;width:1.45em;height:1.45em;border-radius:50%;display:grid;place-items:center;font-size:.8em;font-weight:800;background:var(--accent-soft);color:var(--accent)}
${S} .pp-options > li:hover{border-color:var(--accent);transform:translateX(3px)}
${S} .pp-options > li.pp-correct{border-color:#22c55e;background:color-mix(in srgb,#22c55e 18%,var(--panel-solid,#111836))}
${S} .pp-options > li.pp-correct::before{content:"✓";background:#22c55e;color:#fff}
${S} .pp-options > li.pp-wrong{border-color:#ef4444;background:color-mix(in srgb,#ef4444 15%,var(--panel-solid,#111836));animation:pp-shake .35s}
${S} .pp-options > li.pp-wrong::before{content:"✗";background:#ef4444;color:#fff}
${S} .pp-answered .pp-options > li{cursor:default;transform:none}
${S} .pp-explain{display:none;margin:.8em 0 0 !important;padding:.6em .9em;border-radius:10px;background:var(--raised,rgba(255,255,255,.04));font-size:.95em}
${S} .pp-answered .pp-explain{display:block}
${S} .pp-explain::before{content:"💡 ";}
${S} .pp-retry{margin-top:.7em;font:inherit;font-size:.85em;padding:.35em .9em;border-radius:99px;border:1px solid var(--line);background:transparent;color:var(--accent);cursor:pointer}
${S} .pp-poll .pp-options > li::after{content:"";position:absolute;left:0;top:0;bottom:0;width:var(--pct,0%);background:color-mix(in srgb,var(--accent-2) 22%,transparent);border-radius:11px;transition:width .5s;z-index:0}
${S} .pp-poll .pp-options > li > *{position:relative;z-index:1}
${S} .pp-poll .pp-options > li.pp-mine{border-color:var(--accent-2)}
${S} .pp-poll-pct{float:right;font-weight:700;color:var(--accent-2);position:relative;z-index:1}
${S} .pp-poll-note{font-size:.8em;color:var(--muted);margin-top:.6em}
${S} .pp-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:1.1em;margin:1.2em 0}
${S} .pp-flip{--rx:0deg;--ry:0deg;--flip:0deg;--mx:50%;--my:50%;position:relative;perspective:1000px;min-height:170px;cursor:pointer;margin:0;outline:none;border-radius:18px}
${S} .pp-flip-inner{position:relative;width:100%;height:100%;min-height:170px;transition:transform .75s cubic-bezier(.3,1.35,.45,1);transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(calc(var(--ry) + var(--flip)))}
${S} .pp-flip.pp-flipped{--flip:180deg}
${S} .pp-flip:focus-visible .pp-front,${S} .pp-flip:focus-visible .pp-back{box-shadow:0 0 0 3px var(--accent)}
${S} .pp-front,${S} .pp-back{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:18px;padding:1.2em 1.1em;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;overflow:hidden;box-shadow:0 10px 30px -14px color-mix(in srgb,var(--accent) 70%,transparent)}
${S} .pp-front{color:#fff;background:radial-gradient(circle at 18% 12%,rgba(255,255,255,.28),transparent 38%),radial-gradient(circle at 90% 95%,color-mix(in srgb,var(--accent-2) 75%,transparent),transparent 55%),linear-gradient(140deg,var(--accent),color-mix(in srgb,var(--accent-2) 80%,var(--accent)));font-family:${fam(s.headingFont)};font-weight:800;font-size:1.18em;letter-spacing:-.01em;text-shadow:0 1px 2px rgba(0,0,0,.25);filter:hue-rotate(calc(var(--i,0) * 7deg))}
${S} .pp-front::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at var(--mx) var(--my),rgba(255,255,255,.35),transparent 45%);opacity:0;transition:opacity .3s;pointer-events:none}
${S} .pp-flip:hover .pp-front::before{opacity:1}
${S} .pp-front::after{content:"tap to flip ↻";position:absolute;bottom:.7em;font-size:.6em;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.8);text-shadow:none}
${S} .pp-front p{margin:0}
${S} .pp-front small,${S} .pp-front .pp-hint{display:block;font-size:.65em;font-weight:500;opacity:.85;margin-top:.5em}
${S} .pp-back{transform:rotateY(180deg);background:linear-gradient(160deg,color-mix(in srgb,var(--accent) 10%,var(--panel-solid,#111836)),var(--panel-solid,#111836) 60%);border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);align-items:stretch;text-align:left;justify-content:flex-start;font-size:.95em}
${S} .pp-back > p:first-child{font-weight:650;font-size:1.04em;color:var(--ink);margin:0 0 .5em;padding-bottom:.5em;border-bottom:1px dashed color-mix(in srgb,var(--accent) 40%,transparent)}
${S} .pp-back p{margin:0 0 .4em}
${S} .pp-more{list-style:none;margin:.2em 0 0;padding:0;font-size:.9em;color:var(--muted)}
${S} .pp-more li{position:relative;padding-left:1.3em;margin:.3em 0;line-height:1.45}
${S} .pp-more li::before{content:"✦";position:absolute;left:0;top:0;color:var(--accent-2)}
${S} .pp-front > :last-child,${S} .pp-back > :last-child{margin-bottom:0}
${S} .pp-flip[data-n] .pp-front .pp-num{position:absolute;top:.7em;left:.8em;font-size:.6em;font-weight:800;padding:.15em .55em;border-radius:99px;background:rgba(255,255,255,.22)}
${S} .pp-qcard .pp-front{filter:none;background:radial-gradient(circle at 18% 12%,rgba(255,255,255,.25),transparent 38%),radial-gradient(circle at 90% 95%,rgba(251,191,36,.45),transparent 50%),linear-gradient(140deg,color-mix(in srgb,var(--accent-2) 85%,#1e1b4b),#db2777);font-size:1em;font-weight:700}
${S} .pp-qcard .pp-front::after{content:"think, then flip ↻"}
${S} .pp-qcard .pp-back > p:first-child::before{content:"✅ ";}
${S} .pp-flip.pp-known .pp-back{border-color:#22c55e;box-shadow:0 0 0 2px color-mix(in srgb,#22c55e 55%,transparent),0 10px 30px -14px #22c55e}
${S} .pp-flip.pp-known::after{content:"✓";position:absolute;top:-.45em;right:-.45em;z-index:3;width:1.6em;height:1.6em;border-radius:50%;display:grid;place-items:center;background:#22c55e;color:#fff;font-weight:900;font-size:.85em;animation:pp-pop .45s cubic-bezier(.3,1.6,.5,1)}
${S} .pp-flip.pp-again::after{content:"↻";position:absolute;top:-.45em;right:-.45em;z-index:3;width:1.6em;height:1.6em;border-radius:50%;display:grid;place-items:center;background:var(--pc);color:#fff;font-weight:900;font-size:.85em;animation:pp-pop .45s cubic-bezier(.3,1.6,.5,1)}
${S} .pp-mark{display:flex;gap:.4em;margin-top:auto;padding-top:.7em}
${S} .pp-mark button{flex:1;font:inherit;font-size:.78em;font-weight:700;border-radius:99px;padding:.35em .5em;cursor:pointer;border:1px solid var(--line);background:transparent;color:var(--ink);transition:transform .15s,background .2s}
${S} .pp-mark button:hover{transform:translateY(-1px)}
${S} .pp-mark .pp-yes{border-color:#22c55e;color:#16a34a}
${S} .pp-mark .pp-no{border-color:var(--pc);color:var(--pc)}
${S} .pp-deckbar{display:flex;flex-wrap:wrap;align-items:center;gap:.6em;margin:1.2em 0 -.4em;font-size:.85em}
${S} .pp-deckbar button{font:inherit;font-weight:700;border-radius:99px;padding:.35em .9em;cursor:pointer;border:1px solid var(--line);background:var(--panel-solid,#111836);color:var(--ink)}
${S} .pp-deckbar button:hover{border-color:var(--accent);color:var(--accent)}
${S} .pp-deckprog{flex:1 1 12em;display:flex;align-items:center;gap:.6em;color:var(--muted);font-weight:600}
${S} .pp-deckprog span.bar{flex:1;height:8px;border-radius:99px;background:color-mix(in srgb,var(--muted) 22%,transparent);overflow:hidden}
${S} .pp-deckprog span.bar i{display:block;height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--accent),#22c55e);transition:width .5s cubic-bezier(.3,1.3,.5,1)}
${S} .pp-cards.pp-anim .pp-flip{opacity:0;transform:translateY(18px) scale(.96)}
${S} .pp-cards.pp-anim .pp-flip.pp-in{opacity:1;transform:none;transition:opacity .5s ease,transform .6s cubic-bezier(.3,1.4,.5,1);transition-delay:calc(var(--i,0) * 70ms)}
${S} .pp-deckdone{margin:.6em 0 0;font-weight:800;color:#16a34a;animation:pp-pop .5s cubic-bezier(.3,1.6,.5,1)}
@keyframes pp-pop{0%{transform:scale(.3);opacity:0}100%{transform:scale(1);opacity:1}}
@media (prefers-reduced-motion: reduce){${S} .pp-flip-inner{transition:none}${S} .pp-cards.pp-anim .pp-flip{opacity:1;transform:none}}
${S} .pp-hero{position:relative;overflow:hidden;border-radius:20px;padding:1.6em 1.6em 1.4em;margin:0 0 1.5em;background:radial-gradient(circle at 85% 20%,color-mix(in srgb,var(--accent-2) 35%,transparent),transparent 55%),radial-gradient(circle at 10% 90%,color-mix(in srgb,var(--accent) 30%,transparent),transparent 55%),var(--panel-solid,#111836);border:1px solid var(--line)}
${S} .pp-hero h1{margin:0 0 .3em}
${S} .pp-hero + *{margin-top:.4em}
${S} .pp-hero p{margin:0;color:var(--muted);font-size:1.05em}
${S} .pp-badge{display:inline-block;font-size:.75em;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:.2em .7em;border-radius:99px;background:var(--accent-soft);color:var(--accent);margin-bottom:.6em}
@keyframes pp-shake{25%{transform:translateX(-5px)}50%{transform:translateX(5px)}75%{transform:translateX(-3px)}}
`;
}

// Theme variables to copy into a sandboxed page frame so it matches the portal.
export const THEME_VARS = ['--fs', '--pp-zoom', '--bg', '--panel', '--panel-solid', '--raised', '--ink', '--muted', '--line', '--accent', '--accent-2', '--accent-ink', '--accent-soft', '--good', '--bad', '--warn', '--info'];
export function themeVarsCss() {
  const cs = getComputedStyle(document.body || document.documentElement);  // body: reading-mode zoom lives there
  const vars = THEME_VARS.map((v) => `${v}:${cs.getPropertyValue(v).trim()}`).join(';');
  return `:root{${vars};color-scheme:${document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}}`;
}

function ensureFontLink(style) {
  const href = fontsHref(style);
  let link = document.getElementById('pp-content-fonts');
  if (!href) { link?.remove(); return; }
  if (!link) { link = document.createElement('link'); link.id = 'pp-content-fonts'; link.rel = 'stylesheet'; document.head.append(link); }
  if (link.getAttribute('href') !== href) link.href = href;
}

// Put the style into the portal page (for .pp-content) and, if chosen, use the fonts everywhere.
export function applyStyle(style = current) {
  current = { ...DEFAULT_STYLE, ...(style || {}) };
  ensureFontLink(current);
  let el = document.getElementById('pp-content-style');
  if (!el) { el = document.createElement('style'); el.id = 'pp-content-style'; document.head.append(el); }
  el.textContent = contentCss(current, '.pp-content');
  const root = document.documentElement.style;
  if (current.applyToPortal) {
    root.setProperty('--font-display', fam(current.headingFont));
    root.setProperty('--font', fam(current.bodyFont));
  } else {
    root.removeProperty('--font-display');
    root.removeProperty('--font');
  }
  document.dispatchEvent(new CustomEvent('contentstylechange', { detail: current }));
}

// Load once after sign in. Fails quietly if the courses migration has not been run yet.
export async function loadStyle() {
  try {
    const { data, error } = await sb.from('portal_settings').select('value').eq('key', 'content_style').maybeSingle();
    if (error) throw error;
    applyStyle(data?.value || {});
  } catch (e) {
    console.warn('Content style not loaded:', e.message || e);
    applyStyle(DEFAULT_STYLE);
  }
  return current;
}

export async function saveStyle(style) {
  const value = { ...DEFAULT_STYLE, ...style };
  const { data: u } = await sb.auth.getUser();
  const { error } = await sb.from('portal_settings').upsert({ key: 'content_style', value, updated_at: new Date().toISOString(), updated_by: u?.user?.id });
  if (error) throw new Error(error.message);
  applyStyle(value);
  return value;
}
