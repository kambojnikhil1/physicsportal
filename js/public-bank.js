// Shared loader for Guest Practice mode and the Topic-wise Worksheet Generator.
// Uses live Supabase data for staff or when 0019_public_practice_and_flags.sql is installed,
// and gracefully falls back to a built-in curated Physics bank so guests can
// practice and teachers can build worksheets immediately without logging in.
import { sb, configured, q, rpc } from './supa.js';

export const BUILTIN_CHAPTERS = [
  { code: 'P1', name: 'Motion, Forces & Momentum', block: 'Block 1: Mechanics', course: 'IGCSE', levels: ['igcse1', 'igcse2'], sort_order: 1 },
  { code: 'P2', name: 'Work, Energy & Power', block: 'Block 1: Mechanics', course: 'IGCSE', levels: ['igcse1', 'igcse2'], sort_order: 2 },
  { code: 'P3', name: 'Thermal Physics', block: 'Block 2: Thermal', course: 'IGCSE', levels: ['igcse1', 'igcse2'], sort_order: 3 },
  { code: 'P4', name: 'Waves, Light & Sound', block: 'Block 3: Waves', course: 'IGCSE', levels: ['igcse2'], sort_order: 4 },
  { code: 'P5', name: 'Electricity & Magnetism', block: 'Block 4: Electricity', course: 'IGCSE', levels: ['igcse2'], sort_order: 5 },
  { code: 'P6', name: 'Nuclear Physics', block: 'Block 5: Atomic', course: 'IGCSE', levels: ['igcse2'], sort_order: 6 },
  { code: 'A1', name: 'Kinematics, Dynamics & Equilibrium', block: 'AS Mechanics', course: 'AS & A Level', levels: ['as'], sort_order: 7 },
  { code: 'A2', name: 'Waves, Superposition & Diffraction', block: 'AS Waves', course: 'AS & A Level', levels: ['as'], sort_order: 8 },
  { code: 'A3', name: 'DC Circuits & Electric Fields', block: 'AS Electricity', course: 'AS & A Level', levels: ['as'], sort_order: 9 },
  { code: 'A4', name: 'Gravitational & Magnetic Fields', block: 'A2 Fields', course: 'AS & A Level', levels: ['a2'], sort_order: 10 },
  { code: 'A5', name: 'Simple Harmonic Motion & Resonance', block: 'A2 Oscillations', course: 'AS & A Level', levels: ['a2'], sort_order: 11 },
  { code: 'A6', name: 'Quantum & Medical Physics', block: 'A2 Quantum', course: 'AS & A Level', levels: ['a2'], sort_order: 12 },
];

export const BUILTIN_QUESTIONS = [
  {
    id: 'demo-p1-1', source_ref: 'IGCSE/P1/01', type: 'mcq', chapter_code: 'P1', level: 'igcse1', difficulty: 1, marks: 1,
    stem: 'A cyclist accelerates uniformly from rest to a speed of \\( 12\\text{ m s}^{-1} \\) in \\( 4.0\\text{ s} \\). What is the distance travelled during this time?',
    options: [
      { label: 'A', text: '\\( 3.0\\text{ m} \\)' },
      { label: 'B', text: '\\( 24\\text{ m} \\)' },
      { label: 'C', text: '\\( 48\\text{ m} \\)' },
      { label: 'D', text: '\\( 96\\text{ m} \\)' },
    ],
    answer: 'B',
    explanation: 'Average speed is \\( \\frac{0 + 12}{2} = 6.0\\text{ m s}^{-1} \\). Distance \\( s = \\bar{v}t = 6.0 \\times 4.0 = 24\\text{ m} \\).',
  },
  {
    id: 'demo-p1-2', source_ref: 'IGCSE/P1/02', type: 'mcq', chapter_code: 'P1', level: 'igcse1', difficulty: 2, marks: 1,
    stem: 'A block of mass \\( 4.0\\text{ kg} \\) is pulled across a rough horizontal floor by a horizontal force of \\( 18\\text{ N} \\). Its acceleration is \\( 3.0\\text{ m s}^{-2} \\). What is the magnitude of the frictional force acting on the block?',
    options: [
      { label: 'A', text: '\\( 6.0\\text{ N} \\)' },
      { label: 'B', text: '\\( 12\\text{ N} \\)' },
      { label: 'C', text: '\\( 15\\text{ N} \\)' },
      { label: 'D', text: '\\( 30\\text{ N} \\)' },
    ],
    answer: 'A',
    explanation: 'Resultant force \\( F_{\\text{net}} = ma = 4.0 \\times 3.0 = 12\\text{ N} \\). Friction \\( f = 18 - 12 = 6.0\\text{ N} \\).',
  },
  {
    id: 'demo-p1-3', source_ref: 'IGCSE/P1/03', type: 'structured', chapter_code: 'P1', level: 'igcse1', difficulty: 2, marks: 4,
    stem: 'A car of mass \\( 1200\\text{ kg} \\) travels at \\( 20\\text{ m s}^{-1} \\).\n(a) Calculate its momentum.\n(b) The car brakes and comes to rest in \\( 5.0\\text{ s} \\). Calculate the average braking force acting on the car.',
    mark_scheme: [
      { part: '(a)', marks: 'B1', answer: '\\( p = mv = 1200 \\times 20 = 24\\,000\\text{ kg m s}^{-1} \\) (or N s)' },
      { part: '(b)', marks: 'M1', answer: '\\( F = \\frac{\\Delta p}{\\Delta t} = \\frac{24\\,000}{5.0} \\)' },
      { part: '(b)', marks: 'A1', answer: '\\( 4800\\text{ N} \\)' },
      { part: '(b)', marks: 'C1', answer: 'Correct unit (N) and clear working shown' },
    ],
    explanation: 'Use \\( p = mv \\) for momentum and Newton’s second law in impulse form \\( F = \\frac{\\Delta p}{\\Delta t} \\).',
  },
  {
    id: 'demo-p2-1', source_ref: 'IGCSE/P2/01', type: 'mcq', chapter_code: 'P2', level: 'igcse1', difficulty: 1, marks: 1,
    stem: 'A motor lifts a load of weight \\( 600\\text{ N} \\) vertically through a height of \\( 5.0\\text{ m} \\) in \\( 12\\text{ s} \\). What is the useful output power of the motor?',
    options: [
      { label: 'A', text: '\\( 250\\text{ W} \\)' },
      { label: 'B', text: '\\( 1440\\text{ W} \\)' },
      { label: 'C', text: '\\( 3000\\text{ W} \\)' },
      { label: 'D', text: '\\( 36\\,000\\text{ W} \\)' },
    ],
    answer: 'A',
    explanation: 'Work done \\( W = Fd = 600 \\times 5.0 = 3000\\text{ J} \\). Power \\( P = \\frac{W}{t} = \\frac{3000}{12} = 250\\text{ W} \\).',
  },
  {
    id: 'demo-p2-2', source_ref: 'IGCSE/P2/02', type: 'structured', chapter_code: 'P2', level: 'igcse1', difficulty: 2, marks: 3,
    stem: 'A ball of mass \\( 0.50\\text{ kg} \\) is dropped from rest from a height of \\( 3.2\\text{ m} \\). Take \\( g = 10\\text{ m s}^{-2} \\) and ignore air resistance.\n(a) Calculate the gravitational potential energy lost by the ball.\n(b) Calculate the speed of the ball just before it hits the ground.',
    mark_scheme: [
      { part: '(a)', marks: 'B1', answer: '\\( \\Delta E_p = mgh = 0.50 \\times 10 \\times 3.2 = 16\\text{ J} \\)' },
      { part: '(b)', marks: 'M1', answer: '\\( \\frac{1}{2}mv^2 = 16 \\Rightarrow v = \\sqrt{\\frac{2 \\times 16}{0.50}} \\)' },
      { part: '(b)', marks: 'A1', answer: '\\( 8.0\\text{ m s}^{-1} \\)' },
    ],
    explanation: 'By conservation of mechanical energy, lost gravitational potential energy converts into kinetic energy.',
  },
  {
    id: 'demo-p3-1', source_ref: 'IGCSE/P3/01', type: 'mcq', chapter_code: 'P3', level: 'igcse1', difficulty: 2, marks: 1,
    stem: 'A fixed mass of gas is compressed at constant temperature so that its volume is halved. Which row correctly describes what happens to the gas molecules and the pressure?',
    options: [
      { label: 'A', text: 'Average speed increases; pressure halves' },
      { label: 'B', text: 'Average speed stays constant; pressure doubles' },
      { label: 'C', text: 'Average speed doubles; pressure doubles' },
      { label: 'D', text: 'Average speed stays constant; pressure halves' },
    ],
    answer: 'B',
    explanation: 'Constant temperature means constant average kinetic energy and speed. Halving volume doubles collision frequency with the walls, so pressure doubles (Boyle’s law).',
  },
  {
    id: 'demo-p4-1', source_ref: 'IGCSE/P4/01', type: 'mcq', chapter_code: 'P4', level: 'igcse2', difficulty: 1, marks: 1,
    stem: 'A water wave has a frequency of \\( 5.0\\text{ Hz} \\) and a wavelength of \\( 0.40\\text{ m} \\). What is the speed of the wave?',
    options: [
      { label: 'A', text: '\\( 0.080\\text{ m s}^{-1} \\)' },
      { label: 'B', text: '\\( 2.0\\text{ m s}^{-1} \\)' },
      { label: 'C', text: '\\( 5.4\\text{ m s}^{-1} \\)' },
      { label: 'D', text: '\\( 12.5\\text{ m s}^{-1} \\)' },
    ],
    answer: 'B',
    explanation: 'Using the wave equation \\( v = f\\lambda = 5.0 \\times 0.40 = 2.0\\text{ m s}^{-1} \\).',
  },
  {
    id: 'demo-p4-2', source_ref: 'IGCSE/P4/02', type: 'mcq', chapter_code: 'P4', level: 'igcse2', difficulty: 2, marks: 1,
    stem: 'Light enters a glass block of refractive index \\( 1.50 \\) from air with an angle of incidence of \\( 30^\\circ \\). What is the angle of refraction inside the glass?',
    options: [
      { label: 'A', text: '\\( 19.5^\\circ \\)' },
      { label: 'B', text: '\\( 20.0^\\circ \\)' },
      { label: 'C', text: '\\( 45.0^\\circ \\)' },
      { label: 'D', text: '\\( 48.6^\\circ \\)' },
    ],
    answer: 'A',
    explanation: 'Snell’s law: \\( n = \\frac{\\sin i}{\\sin r} \\Rightarrow \\sin r = \\frac{\\sin 30^\\circ}{1.50} = \\frac{0.50}{1.50} = 0.333 \\Rightarrow r = 19.5^\\circ \\).',
  },
  {
    id: 'demo-p5-1', source_ref: 'IGCSE/P5/01', type: 'mcq', chapter_code: 'P5', level: 'igcse2', difficulty: 1, marks: 1,
    stem: 'Two resistors of resistance \\( 6.0\\,\\Omega \\) and \\( 3.0\\,\\Omega \\) are connected in parallel across a \\( 12\\text{ V} \\) battery. What is the total current drawn from the battery?',
    options: [
      { label: 'A', text: '\\( 1.3\\text{ A} \\)' },
      { label: 'B', text: '\\( 2.0\\text{ A} \\)' },
      { label: 'C', text: '\\( 4.0\\text{ A} \\)' },
      { label: 'D', text: '\\( 6.0\\text{ A} \\)' },
    ],
    answer: 'D',
    explanation: 'Combined resistance \\( R = \\frac{6 \\times 3}{6 + 3} = 2.0\\,\\Omega \\). Total current \\( I = \\frac{V}{R} = \\frac{12}{2.0} = 6.0\\text{ A} \\).',
  },
  {
    id: 'demo-p5-2', source_ref: 'IGCSE/P5/02', type: 'structured', chapter_code: 'P5', level: 'igcse2', difficulty: 2, marks: 3,
    stem: 'An electric kettle is rated at \\( 2.2\\text{ kW},\\; 230\\text{ V} \\).\n(a) Calculate the normal operating current of the kettle.\n(b) Suggest a suitable fuse rating (3 A, 5 A, or 13 A) and explain your choice.',
    mark_scheme: [
      { part: '(a)', marks: 'M1', answer: '\\( I = \\frac{P}{V} = \\frac{2200}{230} \\)' },
      { part: '(a)', marks: 'A1', answer: '\\( 9.57\\text{ A} \\) (accept 9.6 A)' },
      { part: '(b)', marks: 'B1', answer: '13 A fuse; must be just above normal current (9.6 A) so it does not blow during normal use' },
    ],
    explanation: 'Power \\( P = IV \\). Choose the lowest standard fuse rating higher than the operating current.',
  },
  {
    id: 'demo-p6-1', source_ref: 'IGCSE/P6/01', type: 'mcq', chapter_code: 'P6', level: 'igcse2', difficulty: 2, marks: 1,
    stem: 'A radioactive sample has a half-life of \\( 6.0\\text{ hours} \\). Initially its corrected count rate is \\( 640\\text{ counts min}^{-1} \\). What is the corrected count rate after \\( 18\\text{ hours} \\)?',
    options: [
      { label: 'A', text: '\\( 40\\text{ counts min}^{-1} \\)' },
      { label: 'B', text: '\\( 80\\text{ counts min}^{-1} \\)' },
      { label: 'C', text: '\\( 160\\text{ counts min}^{-1} \\)' },
      { label: 'D', text: '\\( 213\\text{ counts min}^{-1} \\)' },
    ],
    answer: 'B',
    explanation: '\\( 18\\text{ hours} = 3 \\) half-lives. Count rate halves three times: \\( 640 \\rightarrow 320 \\rightarrow 160 \\rightarrow 80\\text{ counts min}^{-1} \\).',
  },
  {
    id: 'demo-a1-1', source_ref: 'AS/A1/01', type: 'mcq', chapter_code: 'A1', level: 'as', difficulty: 2, marks: 1,
    stem: 'A projectile is launched from level ground with initial speed \\( 25\\text{ m s}^{-1} \\) at an angle of \\( 30^\\circ \\) above the horizontal. Taking \\( g = 9.81\\text{ m s}^{-2} \\) and ignoring air resistance, what is the maximum height reached?',
    options: [
      { label: 'A', text: '\\( 4.0\\text{ m} \\)' },
      { label: 'B', text: '\\( 8.0\\text{ m} \\)' },
      { label: 'C', text: '\\( 23.9\\text{ m} \\)' },
      { label: 'D', text: '\\( 31.9\\text{ m} \\)' },
    ],
    answer: 'B',
    explanation: 'Vertical component \\( u_y = 25\\sin 30^\\circ = 12.5\\text{ m s}^{-1} \\). At maximum height \\( v_y = 0 \\), so \\( H = \\frac{u_y^2}{2g} = \\frac{12.5^2}{2 \\times 9.81} \\approx 7.96\\text{ m} \\approx 8.0\\text{ m} \\).',
  },
  {
    id: 'demo-a1-2', source_ref: 'AS/A1/02', type: 'structured', chapter_code: 'A1', level: 'as', difficulty: 3, marks: 4,
    stem: 'A stone is thrown horizontally at \\( 14\\text{ m s}^{-1} \\) from the top of a vertical cliff of height \\( 45\\text{ m} \\). Taking \\( g = 9.81\\text{ m s}^{-2} \\):\n(a) Find the time taken to reach the sea below.\n(b) Calculate the horizontal distance travelled before hitting the water.',
    mark_scheme: [
      { part: '(a)', marks: 'M1', answer: '\\( s_y = \\frac{1}{2}gt^2 \\Rightarrow 45 = 0.5 \\times 9.81 \\times t^2 \\)' },
      { part: '(a)', marks: 'A1', answer: '\\( t = 3.03\\text{ s} \\)' },
      { part: '(b)', marks: 'M1', answer: '\\( s_x = u_x t = 14 \\times 3.03 \\)' },
      { part: '(b)', marks: 'A1', answer: '\\( 42.4\\text{ m} \\)' },
    ],
    explanation: 'Horizontal and vertical motions are independent; vertical acceleration is \\( g \\) and horizontal velocity remains constant.',
  },
  {
    id: 'demo-a2-1', source_ref: 'AS/A2/01', type: 'mcq', chapter_code: 'A2', level: 'as', difficulty: 2, marks: 1,
    stem: 'Monochromatic light of wavelength \\( 600\\text{ nm} \\) is incident normally on a diffraction grating having \\( 500\\text{ lines mm}^{-1} \\). What is the angle of the first-order maximum?',
    options: [
      { label: 'A', text: '\\( 17.5^\\circ \\)' },
      { label: 'B', text: '\\( 36.9^\\circ \\)' },
      { label: 'C', text: '\\( 1.7^\\circ \\)' },
      { label: 'D', text: '\\( 53.1^\\circ \\)' },
    ],
    answer: 'A',
    explanation: 'Grating spacing \\( d = \\frac{10^{-3}}{500} = 2.0 \\times 10^{-6}\\text{ m} \\). Using \\( d\\sin\\theta = n\\lambda \\): \\( \\sin\\theta = \\frac{1 \\times 600 \\times 10^{-9}}{2.0 \\times 10^{-6}} = 0.30 \\Rightarrow \\theta = 17.5^\\circ \\).',
  },
  {
    id: 'demo-a3-1', source_ref: 'AS/A3/01', type: 'mcq', chapter_code: 'A3', level: 'as', difficulty: 2, marks: 1,
    stem: 'A cell of EMF \\( 6.0\\text{ V} \\) and internal resistance \\( 0.50\\,\\Omega \\) is connected across a \\( 2.5\\,\\Omega \\) load resistor. What is the terminal potential difference across the cell?',
    options: [
      { label: 'A', text: '\\( 1.0\\text{ V} \\)' },
      { label: 'B', text: '\\( 2.0\\text{ V} \\)' },
      { label: 'C', text: '\\( 5.0\\text{ V} \\)' },
      { label: 'D', text: '\\( 6.0\\text{ V} \\)' },
    ],
    answer: 'C',
    explanation: 'Current \\( I = \\frac{E}{R + r} = \\frac{6.0}{2.5 + 0.50} = 2.0\\text{ A} \\). Terminal p.d. \\( V = E - Ir = 6.0 - 2.0(0.50) = 5.0\\text{ V} \\).',
  },
  {
    id: 'demo-a4-1', source_ref: 'A2/A4/01', type: 'mcq', chapter_code: 'A4', level: 'a2', difficulty: 2, marks: 1,
    stem: 'A satellite orbits Earth in a circular orbit of radius \\( r \\). If it is moved to a higher circular orbit of radius \\( 4r \\), by what factor does its orbital period change?',
    options: [
      { label: 'A', text: '\\( 2 \\)' },
      { label: 'B', text: '\\( 4 \\)' },
      { label: 'C', text: '\\( 8 \\)' },
      { label: 'D', text: '\\( 16 \\)' },
    ],
    answer: 'C',
    explanation: 'By Kepler’s third law, \\( T^2 \\propto r^3 \\). When \\( r \\) increases by a factor of 4, \\( T \\) increases by \\( 4^{3/2} = 8 \\).',
  },
  {
    id: 'demo-a5-1', source_ref: 'A2/A5/01', type: 'mcq', chapter_code: 'A5', level: 'a2', difficulty: 2, marks: 1,
    stem: 'A particle undergoes simple harmonic motion with amplitude \\( 0.040\\text{ m} \\) and angular frequency \\( 15\\text{ rad s}^{-1} \\). What is its maximum speed?',
    options: [
      { label: 'A', text: '\\( 0.60\\text{ m s}^{-1} \\)' },
      { label: 'B', text: '\\( 1.20\\text{ m s}^{-1} \\)' },
      { label: 'C', text: '\\( 9.0\\text{ m s}^{-1} \\)' },
      { label: 'D', text: '\\( 375\\text{ m s}^{-1} \\)' },
    ],
    answer: 'A',
    explanation: 'Maximum speed in SHM is \\( v_{\\max} = \\omega x_0 = 15 \\times 0.040 = 0.60\\text{ m s}^{-1} \\).',
  },
  {
    id: 'demo-a6-1', source_ref: 'A2/A6/01', type: 'structured', chapter_code: 'A6', level: 'a2', difficulty: 3, marks: 3,
    stem: 'Ultraviolet light of wavelength \\( 240\\text{ nm} \\) strikes a clean zinc plate whose work function is \\( 4.30\\text{ eV} \\).\n(a) Calculate the photon energy in eV.\n(b) Find the maximum kinetic energy of the emitted photoelectrons in eV.',
    mark_scheme: [
      { part: '(a)', marks: 'M1', answer: '\\( E = \\frac{hc}{\\lambda} = \\frac{6.63\\times 10^{-34} \\times 3.00\\times 10^8}{240\\times 10^{-9}} = 8.29\\times 10^{-19}\\text{ J} \\)' },
      { part: '(a)', marks: 'A1', answer: '\\( E = \\frac{8.29\\times 10^{-19}}{1.60\\times 10^{-19}} = 5.18\\text{ eV} \\)' },
      { part: '(b)', marks: 'B1', answer: '\\( E_{k,\\max} = hf - \\Phi = 5.18 - 4.30 = 0.88\\text{ eV} \\)' },
    ],
    explanation: 'Use Einstein’s photoelectric equation \\( hf = \\Phi + E_{k,\\max} \\) and convert Joules to electron-volts by dividing by \\( 1.60\\times 10^{-19}\\text{ J eV}^{-1} \\).',
  },
];

let cachedBank = null;

export function invalidateBankCache() {
  cachedBank = null;
}

export async function loadPublicBank(session = null) {
  if (cachedBank && cachedBank.userId === (session?.user?.id || null)) {
    return cachedBank;
  }

  const isStaff = ['admin', 'teacher'].includes(session?.profile?.role);

  if (configured && sb) {
    // Staff can read full active questions directly via RLS.
    if (isStaff) {
      try {
        const [chapters, questions] = await Promise.all([
          q(sb.from('chapters').select('*').order('sort_order')),
          q(sb.from('questions')
            .select('id, source_ref, type, stem, options, answer, mark_scheme, marks, chapter_code, topic, difficulty, level, images, explanation, answer_layout')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(400)),
        ]);
        if (questions.length) {
          cachedBank = { chapters, questions, source: 'supabase', userId: session?.user?.id || null };
          return cachedBank;
        }
      } catch (_) { /* fall back below */ }
    } else {
      // Guest or student: try safe public RPC (requires 0004_public_practice.sql).
      try {
        const data = await rpc('get_practice_bank', { p_limit: 300 });
        if (data?.questions?.length) {
          cachedBank = {
            chapters: data.chapters?.length ? data.chapters : BUILTIN_CHAPTERS,
            questions: data.questions,
            source: 'supabase',
            userId: session?.user?.id || null,
          };
          return cachedBank;
        }
      } catch (_) { /* 0004_public_practice.sql not applied yet — use built-in curated bank */ }
    }
  }

  cachedBank = {
    chapters: BUILTIN_CHAPTERS,
    questions: BUILTIN_QUESTIONS,
    source: 'builtin',
    userId: session?.user?.id || null,
  };
  return cachedBank;
}

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
