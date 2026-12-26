// Public homepage: what physics is, about the teacher, curiosity, how to
// use the portal, FAQ, feedback and contact. Shown to logged-out visitors
// at the site root, and to everyone after login under #/welcome.
import { sb } from '../supa.js';
import { h, clear, toast, errorToast } from '../ui.js';
import { PORTAL_NAME, TURNSTILE_SITE_KEY } from '../config.js';
import { toggleButton, current as themePrefs } from '../theme.js';
import { SIMS } from '../../sims/catalog.js';
import { LINKS } from './public.js';

// ---------- Editable content -------------------------------------------
// Change the words here; the layout picks them up automatically.
const TEACHER = {
  name: 'Nikhil Kamboj',
  role: 'Physics teacher · M.Sc. Physics · forever a student',
  photo: 'img/nikhil.jpg',
  bio: [
    'Before I am a teacher, I am a student of physics. On paper, I hold a Master\'s in Physics—yet strangely, the more of it I learned, the more clearly I saw how little I truly know. Physics turns out to be an ocean with no far shore.',
    'Over my years in the classroom, I have managed to scoop up a few drops (and spilled a couple along the way). My goal isn\'t to have you memorize equations, but to help you see how the universe actually works—one clear, intuitive concept at a time. This portal is where I share those drops with you through curated notes, targeted practice, and real-world examples, so you can start filling your own bucket.',
    'Dive in, explore what you need, and with luck, one day you will come back and explain to me the parts I still don\'t understand.',
  ],
  classes: [
    ['IGCSE 1', 'Sec 3'], ['IGCSE 2', 'Sec 4'], ['AS Level', 'Sec 5'], ['A Level', 'Sec 6'],
  ],
};
const PHONE = '+91 8193989452';
const PHONE_DIGITS = '918193989452';

const BRANCHES = [
  ['🚀', 'Motion, forces & energy', 'Why a car skids, how a rocket climbs, where energy goes when you brake.'],
  ['🔥', 'Thermal physics', 'Why metal feels colder than wood, how fridges work, what temperature really measures.'],
  ['🌊', 'Waves', 'Sound, light, rainbows, Wi‑Fi and earthquakes all follow the same few rules.'],
  ['⚡', 'Electricity & magnetism', 'From the phone charger in your bag to the generators lighting up a city.'],
  ['☢️', 'Nuclear physics', 'What is inside an atom, why some atoms decay, and how the Sun shines.'],
  ['🪐', 'Space physics', 'How stars are born and die, and how we know the Universe is expanding.'],
];

const QUOTES = [
  ['The important thing is not to stop questioning.', 'Albert Einstein'],
  ['Look up at the stars and not down at your feet. Be curious.', 'Stephen Hawking'],
  ['Nothing in life is to be feared, it is only to be understood.', 'Marie Curie'],
  ['I have no special talents. I am only passionately curious.', 'Albert Einstein'],
];

const PUZZLES = [
  ['On the Moon, an astronaut drops a hammer and a feather together. Which lands first?', 'They land at the same time. With no air there is no air resistance, so both fall with the same acceleration. An Apollo 15 astronaut did exactly this on camera.'],
  ['Why does a spoon in a glass of water look bent?', 'Light changes speed when it passes from water into air, so it bends (refraction). Your brain assumes light travels in straight lines, so the spoon appears to be somewhere it is not.'],
  ['Birds sit on high-voltage power lines all day. Why are they not hurt?', 'Both feet are on the same wire, so there is almost no potential difference across the bird and almost no current flows through it. Touch the ground or a second wire and it is a different story.'],
  ['Why is the sky blue, but sunsets are red and orange?', 'Air scatters short (blue) wavelengths far more than long (red) ones. At sunset, sunlight crosses much more air, so most of the blue is scattered away before it reaches you.'],
  ['Could you hear an explosion in space?', 'No. Sound is a longitudinal wave that needs particles to pass the vibration along. Space is almost a perfect vacuum, so there is nothing to carry it.'],
  ['Astronauts on the ISS feel weightless, yet gravity there is about 90% as strong as on Earth. How?', 'They are in free fall. The station and everyone inside are falling around the Earth together, so nothing presses on anything else. That is why they float.'],
  ['A metal bench and a wooden bench are both at 10 °C. Why does the metal one feel colder?', 'Metal is a much better thermal conductor, so it carries heat away from your skin faster. Your skin senses heat flow, not temperature.'],
  ['How do we know what stars billions of kilometres away are made of?', 'Each element absorbs and emits light at its own exact wavelengths. The dark lines in a star\'s spectrum are a fingerprint of the elements in its outer layers.'],
  ['Why do you shiver when you step out of a pool on a windy day?', 'Water evaporating from your skin takes energy with it (latent heat). The wind carries the vapour away, so evaporation and cooling speed up.'],
  ['Why does a hot-air balloon rise?', 'Hot air is less dense than the cooler air around it. The upthrust from the surrounding air is bigger than the balloon\'s weight, so it goes up.'],
];

const STEPS = [
  ['🔑', 'Get your login', 'Sign up free: one account for everyone, learner or teacher. In a Brainworks class? Add your class code.'],
  ['🧭', 'Log in and look around', 'Your dashboard has your courses, practice and progress. In a Brainworks class it also shows your tests and what is due.'],
  ['📚', 'Learn from the notes', 'Open the courses to read notes, watch videos and play with simulations. Every level is open to everyone.'],
  ['📝', 'Take tests and practice', 'Multiple choice answers are marked instantly. Written answers come with a mark scheme.'],
  ['🔍', 'Review your mistakes', 'Open any finished attempt to see the correct answers, comments and where you lost marks.'],
  ['💬', 'Ask for help', 'Use Requests to ask for a retest, a re-mark or help with a question. You will get a reply in the portal.'],
];

const FAQ = [
  ['I forgot my password. What do I do?', `Ask your teacher to reset it. If you signed up on your own, write to ${PHONE} with your username.`],
  ['I don\'t have an account yet.', `You can use the simulators and practice questions without one. For your own account, press Sign up. It is free.`],
  ['I am a teacher. What can I do here?', 'Everything, with the same free account as everyone else: every course as notes or full-screen slides, all simulators, and a question paper maker: your school\'s name, logo, header and footer, past paper questions or your own, answers and mark schemes, then print, PDF or Word.'],
  ['Can I use the portal without an account?', 'Yes. Every simulator, the notes, the past paper practice and the question paper maker are free to use with no sign-up. Nothing is saved, so your score is gone when you close the tab. Log in to keep scores, streaks and mission points.'],
  ['Who can see my marks?', 'Only you, and your teacher if you are in a Brainworks class. Other people can never see your results.'],
  ['Can I use the portal on my phone?', 'Yes. It works in any modern browser on phones, tablets and computers. Nothing to install.'],
  ['I think a question was marked wrong.', 'Open the attempt and raise a request (Score review). Your teacher will look at it and reply.'],
  ['Can I retake a test?', 'You can request a retest from the Requests page. Your teacher decides if it is allowed.'],
  ['How do I change the colours or make the text bigger?', 'Tap the sun / galaxy button for light or space mode. Under My account you can also choose an accent colour and text size.'],
  ['Where do I find notes and videos?', 'Open Notes at the top of the page. With an account, Courses also has videos, quick checks and your progress.'],
];

// ---------- Small building blocks ---------------------------------------
const motionOff = () => themePrefs().motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const section = (id, eyebrow, title, ...kids) => h('section', { class: 'hp-section', id: `hp-${id}` },
  h('div', { class: 'hp-eyebrow' }, eyebrow), h('h2', { class: 'hp-title' }, title), ...kids);

// The teacher's photo, large, with the same moving border. Click or Esc closes it.
function openPhoto(e) {
  const from = e.currentTarget;
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); from.focus(); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  const x = h('button', { type: 'button', class: 'pp-zoom-x', 'aria-label': 'Close' }, '✕');
  const box = h('div', { class: 'pp-zoom hp-photo', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Photo of ${TEACHER.name}`, onclick: close },
    h('div', { class: 'hp-avatar big' }, h('img', { src: TEACHER.photo, alt: `Photo of ${TEACHER.name}` })),
    h('div', { class: 'pp-zoom-cap' }, TEACHER.name), x);
  document.body.append(box);
  document.addEventListener('keydown', onKey);
  x.focus();
}

function atom() {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const orbit = (rot, secs, delay) => el('g', { transform: `rotate(${rot} 200 200)` },
    el('ellipse', { class: 'hp-orbit', cx: 200, cy: 200, rx: 165, ry: 58 }),
    motionOff()
      ? el('circle', { class: 'hp-electron', r: 8, cx: delay ? 35 : 365, cy: 200 })
      : el('circle', { class: 'hp-electron', r: 8 },
        el('animateMotion', { dur: `${secs}s`, begin: `-${delay}s`, repeatCount: 'indefinite', path: 'M365,200 A165,58 0 1,1 35,200 A165,58 0 1,1 365,200' })));
  return el('svg', { class: 'hp-atom', viewBox: '0 0 400 400', 'aria-hidden': 'true' },
    el('defs', {}, el('radialGradient', { id: 'hpNucleus' },
      el('stop', { offset: '0%', 'stop-color': '#fff' }), el('stop', { offset: '45%', 'stop-color': 'var(--accent)' }),
      el('stop', { offset: '100%', 'stop-color': 'var(--accent-2)' }))),
    orbit(0, 3.2, 0), orbit(60, 4.1, 1.3), orbit(120, 3.6, 2.2),
    el('circle', { class: 'hp-nucleus', cx: 200, cy: 200, r: 26, fill: 'url(#hpNucleus)' }));
}

// Live wave: sliders for frequency and wavelength, v = fλ updates.
function waveLab() {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 600, H = 160;
  const path = document.createElementNS(NS, 'path'); path.setAttribute('class', 'hp-wave-path');
  const axis = document.createElementNS(NS, 'line');
  Object.entries({ x1: 0, y1: H / 2, x2: W, y2: H / 2, class: 'hp-wave-axis' }).forEach(([k, v]) => axis.setAttribute(k, v));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'hp-wave'); svg.setAttribute('aria-hidden', 'true');
  svg.append(axis, path);
  const f = h('input', { type: 'range', min: '0.5', max: '4', step: '0.5', value: '1', 'aria-label': 'Frequency' });
  const lam = h('input', { type: 'range', min: '0.5', max: '3', step: '0.25', value: '1.5', 'aria-label': 'Wavelength' });
  const fOut = h('b'); const lOut = h('b'); const vOut = h('b', { class: 'hp-v' });
  const metresPerPx = 6 / W; // the strip shows 6 m of wave
  let t0 = performance.now();
  const draw = (now) => {
    const t = motionOff() ? 0 : (now - t0) / 1000;
    const fv = +f.value, lv = +lam.value;
    fOut.textContent = `${fv} Hz`; lOut.textContent = `${lv} m`; vOut.textContent = `${(fv * lv).toFixed(2)} m/s`;
    let d = '';
    for (let x = 0; x <= W; x += 4) {
      const y = H / 2 - 55 * Math.sin(2 * Math.PI * (x * metresPerPx / lv - fv * t * 0.35));
      d += `${x ? 'L' : 'M'}${x},${y.toFixed(1)}`;
    }
    path.setAttribute('d', d);
    if (svg.isConnected && !motionOff()) requestAnimationFrame(draw);
  };
  const kick = () => requestAnimationFrame(draw);
  f.addEventListener('input', kick); lam.addEventListener('input', kick);
  requestAnimationFrame(function wait() { if (svg.isConnected) draw(performance.now()); else requestAnimationFrame(wait); });
  return h('div', { class: 'hp-lab' },
    h('div', { class: 'hp-lab-head' }, h('span', { class: 'hp-chip' }, '🧪 Try it'), h('span', 'Change the frequency and wavelength. Watch the wave speed.')),
    svg,
    h('div', { class: 'hp-lab-controls' },
      h('label', h('span', 'Frequency f = ', fOut), f),
      h('label', h('span', 'Wavelength λ = ', lOut), lam),
      h('div', { class: 'hp-lab-result' }, h('span', 'Wave speed  v = f λ = '), vOut)));
}

function puzzleCard() {
  const day = Math.floor(Date.now() / 86400000);
  let i = day % PUZZLES.length;
  const q = h('p', { class: 'hp-puzzle-q' }); const a = h('p', { class: 'hp-puzzle-a' });
  const reveal = h('button', { class: 'btn small', type: 'button' }, 'Reveal the answer');
  const show = () => { q.textContent = PUZZLES[i][0]; a.textContent = PUZZLES[i][1]; a.hidden = true; reveal.hidden = false; };
  reveal.addEventListener('click', () => { a.hidden = false; reveal.hidden = true; });
  const next = h('button', { class: 'btn ghost small', type: 'button', onclick: () => { i = (i + 1) % PUZZLES.length; show(); } }, 'Another one →');
  show();
  return h('div', { class: 'hp-card hp-puzzle' },
    h('div', { class: 'hp-chip' }, '🤔 Question of the day'), q, a, h('div', { class: 'hp-row' }, reveal, next));
}

function quoteRotator() {
  let i = Math.floor(Math.random() * QUOTES.length);
  const text = h('blockquote', { class: 'hp-quote-text' }); const who = h('cite');
  const show = () => { text.textContent = `“${QUOTES[i][0]}”`; who.textContent = `— ${QUOTES[i][1]}`; };
  show();
  const box = h('figure', { class: 'hp-card hp-quote' }, text, who);
  const tick = setInterval(() => {
    if (!box.isConnected) { clearInterval(tick); return; }
    box.classList.add('fade'); setTimeout(() => { i = (i + 1) % QUOTES.length; show(); box.classList.remove('fade'); }, 350);
  }, 7000);
  return box;
}

function feedbackForm(session) {
  const err = h('div', { class: 'form-error', role: 'alert' });
  const name = h('input', { name: 'name', maxlength: 80, placeholder: 'Optional', value: session?.profile?.full_name || '' });
  const cls = h('select', { name: 'class_label' }, ['', 'IGCSE 1 (Sec 3)', 'IGCSE 2 (Sec 4)', 'AS Level (Sec 5)', 'A Level (Sec 6)', 'Parent', 'Other']
    .map((v) => h('option', { value: v }, v || 'Optional')));
  const kind = h('select', { name: 'kind' }, [['idea', '💡 Idea or suggestion'], ['content', '📚 Notes / question issue'], ['bug', '🐞 Something is broken'], ['praise', '🌟 Something I liked'], ['other', '✉️ Other']]
    .map(([v, l]) => h('option', { value: v }, l)));
  const contact = h('input', { name: 'contact', maxlength: 120, placeholder: 'Optional: email or phone if you want a reply' });
  const msg = h('textarea', { name: 'message', rows: 4, required: true, maxlength: 2000, placeholder: 'What would make this portal better for you?' });
  // Hidden from people (and screen readers); simple bots fill every box, so a value here means spam.
  const trap = h('input', { name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true',
    style: { position: 'absolute', left: '-9999px', width: '1px', height: '1px', opacity: '0' } });
  const shownAt = Date.now();
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Send feedback');
  const form = h('form', { class: 'hp-feedback', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    if (msg.value.trim().length < 3) { err.textContent = 'Please write a little more.'; return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    const thanks = () => form.replaceChildren(h('div', { class: 'hp-thanks' }, h('div', { class: 'hp-thanks-icon' }, '🚀'),
      h('h3', 'Thank you!'), h('p', { class: 'muted' }, 'Your feedback has been sent. Every message is read.')));
    if (trap.value || Date.now() - shownAt < 2500) { thanks(); return; }  // bot: pretend it worked
    try {
      const { error } = await sb.from('site_feedback').insert({
        name: name.value.trim() || null, class_label: cls.value || null, kind: kind.value,
        contact: contact.value.trim() || null, message: msg.value.trim(),
      });
      if (error) throw error;
      thanks();
      toast('Feedback sent');
    } catch (ex) {
      errorToast(ex); err.textContent = /wait a few minutes|full for today/i.test(ex?.message || '') ? ex.message : 'Could not send right now. Please try again, or message on Telegram / Viber.';
      btn.disabled = false; btn.textContent = 'Send feedback';
    }
  } },
  h('div', { class: 'hp-grid-2' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Your name'), name),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Class'), cls)),
  h('div', { class: 'hp-grid-2' },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Type'), kind),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Reply to'), contact)),
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Message'), msg),
  trap, err, btn);
  return form;
}

// ---------- Page ----------------------------------------------------------
function page({ session, embedded }) {
  const isStudent = session?.profile?.role === 'student';
  const portalHome = session ? (isStudent ? '#/me' : '#/staff') : '#/dashboard';
  const ctaLabel = session ? 'Go to my dashboard' : 'Open the dashboard';

  const hero = h('section', { class: 'hp-hero' },
    h('div', { class: 'hp-hero-text' },
      h('div', { class: 'hp-eyebrow' }, 'IGCSE · AS · A Level Physics'),
      h('h1', { class: 'hp-hero-title' }, 'Physics is the ', h('span', { class: 'hp-grad' }, 'rulebook'), ' of the universe.'),
      h('p', { class: 'hp-lead' }, 'Learn the rules, test yourself, and see how they explain everything from a falling apple to an exploding star.'),
      h('div', { class: 'hp-row' },
        h('a', { class: 'btn', href: portalHome }, ctaLabel),
        !session && TURNSTILE_SITE_KEY ? h('a', { class: 'btn ghost', href: '#/signup' }, 'Create a free account') : null,
        h('a', { class: 'btn ghost', href: '#hp-free', 'data-scroll': '' }, 'Try it free ↓'))),
    h('div', { class: 'hp-hero-art' }, atom(),
      ['F = ma', 'E = mc²', 'v = fλ', 'V = IR'].map((f, n) => h('span', { class: `hp-float f${n}` }, f))));

  const free = section('free', '00 · Free for everyone', 'Jump straight in, no account needed',
    h('p', { class: 'hp-lead' }, 'Play with the simulators, read the notes and practise real past paper questions right now. Nothing is saved until you log in.'),
    h('div', { class: 'hp-free' },
      h('a', { class: 'hp-card hp-free-card', href: '#/sims' },
        h('div', { class: 'hp-free-icon' }, '🧪'), h('h3', 'Simulators'),
        h('p', `${SIMS.length} interactive labs and games: 3D labs for motors, transformers, stars, lasers and more. Each has missions to try.`),
        h('div', { class: 'hp-free-tags' }, SIMS.slice(0, 6).map((x) => h('span', `${x.icon} ${x.title}`))),
        h('span', { class: 'hp-free-go' }, 'Open the simulators →')),
      h('a', { class: 'hp-card hp-free-card', href: '#/practice' },
        h('div', { class: 'hp-free-icon' }, '🎯'), h('h3', 'Practice'),
        h('p', 'Past paper questions by topic or by year. Multiple choice answers are checked instantly; written questions show the mark scheme.'),
        h('div', { class: 'hp-free-tags' }, ['By topic', 'By year & paper', 'Easy · Medium · Hard', 'Mark schemes'].map((t) => h('span', t))),
        h('span', { class: 'hp-free-go' }, 'Start practising →')),
      h('a', { class: 'hp-card hp-free-card', href: 'notes/' },
        h('div', { class: 'hp-free-icon' }, '📚'), h('h3', 'Notes'),
        h('p', 'IGCSE, AS and A Level notes with interactive diagrams, worked examples, flip cards and quick checks.'),
        h('span', { class: 'hp-free-go' }, 'Read the notes →')),
      h('a', { class: 'hp-card hp-free-card', href: 'guide/' },
        h('div', { class: 'hp-free-icon' }, '🧭'), h('h3', 'Cambridge exam guide'),
        h('p', 'How the papers work, what command words really ask for, how mark schemes give marks, and how to score more.'),
        h('span', { class: 'hp-free-go' }, 'Read the guide →'))));

  const what = section('what', '01 · The big idea', 'What is physics?',
    h('p', { class: 'hp-lead' }, 'Physics is the study of matter, energy and how they interact, from the smallest particles to the whole Universe. Physicists ask “why?” and “how much?”, then test their answers with experiments and maths.'),
    h('div', { class: 'hp-branches' }, BRANCHES.map(([icon, title, text]) => h('div', { class: 'hp-card hp-branch', tabindex: '0' },
      h('div', { class: 'hp-branch-icon' }, icon), h('h3', title), h('p', text)))),
    waveLab());

  const about = section('about', '02 · Your teacher', `Meet ${TEACHER.name}`,
    h('div', { class: 'hp-about' },
      h('div', { class: 'hp-avatar' }, TEACHER.photo
        ? h('button', { type: 'button', class: 'hp-avatar-btn', title: 'See the photo larger', 'aria-label': 'See the photo larger', onclick: openPhoto },
          h('img', { src: TEACHER.photo, alt: `Photo of ${TEACHER.name}`, onerror: (e) => e.target.parentElement.replaceWith(TEACHER.name.split(' ').map((w) => w[0]).join('')) }))
        : TEACHER.name.split(' ').map((w) => w[0]).join('')),
      h('div', { class: 'hp-about-text' },
        h('div', { class: 'hp-about-role' }, TEACHER.role),
        TEACHER.bio.map((p) => h('p', p)),
        h('div', { class: 'hp-classes' }, TEACHER.classes.map(([lvl, sec]) => h('span', { class: 'hp-class' }, h('b', lvl), sec))))));

  const curious = section('curious', '03 · Stay curious', 'Every great discovery started with a question',
    h('p', { class: 'hp-lead' }, 'You do not need to be a genius to be good at physics. You need to notice things, ask why, and not give up when the first answer is wrong. Here is something to wonder about today.'),
    h('div', { class: 'hp-grid-2 hp-curious' }, puzzleCard(), quoteRotator()));

  const how = section('how', '04 · Getting started', 'How to use the portal',
    h('ol', { class: 'hp-steps' }, STEPS.map(([icon, title, text], n) => h('li', { class: 'hp-card hp-step' },
      h('div', { class: 'hp-step-num' }, String(n + 1).padStart(2, '0')), h('div', { class: 'hp-step-icon' }, icon),
      h('h3', title), h('p', text)))));

  const faq = section('faq', '05 · Questions', 'Frequently asked questions',
    h('div', { class: 'hp-faq' }, FAQ.map(([q, a]) => h('details', { class: 'hp-card' }, h('summary', q), h('p', a)))));

  const feedback = section('feedback', '06 · Feedback', 'Help make this portal better',
    h('div', { class: 'hp-grid-2 hp-feedback-wrap' },
      h('div',
        h('p', { class: 'hp-lead' }, 'Found a mistake in a question? Have an idea for a feature? Something you loved? Tell us. You can send this without logging in.'),
        isStudent && session.profile.cohort === 'bw' ? h('p', { class: 'muted' }, 'Need help with a specific test or mark? Use ', h('a', { href: '#/me/requests' }, 'Requests'), ' instead, so your teacher can reply to you in the portal.') : null),
      h('div', { class: 'hp-card' }, feedbackForm(session))));

  const contact = section('contact', '07 · Contact', 'Get in touch',
    h('p', { class: 'hp-lead' }, 'For accounts, class questions or anything else, message on Telegram or Viber.'),
    h('div', { class: 'hp-contact' },
      h('a', { class: 'hp-card hp-contact-card tg', href: `https://t.me/+${PHONE_DIGITS}`, target: '_blank', rel: 'noopener' },
        h('div', { class: 'hp-contact-icon' }, '✈️'), h('div', h('b', 'Telegram'), h('span', PHONE))),
      h('a', { class: 'hp-card hp-contact-card vb', href: `viber://chat?number=%2B${PHONE_DIGITS}` },
        h('div', { class: 'hp-contact-icon' }, '📞'), h('div', h('b', 'Viber'), h('span', PHONE)))),
    h('p', { class: 'muted small' }, 'Please include your name and class in your first message.'));

  const footer = h('footer', { class: 'hp-footer' },
    h('span', h('span', { class: 'logo' }, '⚛'), ` ${PORTAL_NAME}`),
    h('span', { class: 'pub-footer-links' }, LINKS.slice(2).map(([href, label]) => h('a', { href }, label)), h('a', { href: 'papers/' }, 'Past papers')),
    h('span', { class: 'muted' }, `Made with curiosity by ${TEACHER.name}`));

  const body = h('div', { class: `hp ${embedded ? 'embedded' : ''}` }, hero, free, what, about, curious, how, faq, feedback, contact, footer);

  // In-page links scroll smoothly instead of changing the route.
  body.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#hp-"]');
    if (!a) return;
    e.preventDefault();
    document.getElementById(a.getAttribute('href').slice(1))?.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth' });
  });
  // Fade sections in as they scroll into view.
  if (!motionOff() && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { threshold: 0.08 });
    body.querySelectorAll('.hp-section').forEach((s) => { s.classList.add('reveal'); io.observe(s); });
  }
  return body;
}

// Logged-out landing page with its own top bar.
export function renderLanding(root) {
  const nav = h('nav', { class: 'hp-nav pub-nav' }, LINKS.map(([href, label]) => h('a', { href, class: href === '#/' ? 'on' : '' }, label)), h('a', { href: '#hp-about' }, 'About'));
  const bar = h('header', { class: 'hp-topbar' },
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo' }, '⚛'), PORTAL_NAME),
    nav,
    h('div', { class: 'hp-row' }, toggleButton(),
      TURNSTILE_SITE_KEY ? h('a', { class: 'btn ghost small', href: '#/signup' }, 'Sign up') : null,
      h('a', { class: 'btn small', href: '#/login' }, 'Log in')));
  const content = page({ session: null, embedded: false });
  bar.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#hp-"]');
    if (!a) return;
    e.preventDefault();
    document.getElementById(a.getAttribute('href').slice(1))?.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth' });
  });
  clear(root).append(h('div', { class: 'hp-page' }, bar, content));
  window.scrollTo(0, 0);
}

// Route view for logged-in users (#/welcome).
export default function view(container, { session }) {
  container.append(page({ session, embedded: true }));
}
