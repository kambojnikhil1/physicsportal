// Built-in simulators: what the composer offers, what the Simulators tab lists,
// and where "Place simulators" puts them in a course (place: chapter numbers
// and words to look for in chapter and page titles).
// Each sim is sims/<id>.html. Mission ids and points must match the
// sim_missions rows in supabase/migrations/0008_sims.sql (the database
// only awards points for missions listed there).
export const SIMS = [
  {
    id: 'motion-graphs',
    title: 'Motion graphs lab',
    icon: '🚗',
    chapter: '1.2 Motion',
    block: 1,
    place: { chapters: ['1.2'], words: ['motion graph', 'graphs of motion', 'kinematics', 'motion'] },
    blurb: 'Drive a car and watch its distance–time and velocity–time graphs draw live. Gradient and area tools, a Graph Match game and a mystery car to analyse.',
    params: [
      { key: 'mode', label: 'Opens on', type: 'select', options: [['drive', 'Drive'], ['match', 'Graph Match game'], ['mystery', 'Mystery car']] },
      { key: 'u', label: 'Starting speed (m/s)', type: 'number', min: 0, max: 10, step: 0.5, placeholder: '0' },
      { key: 'a', label: 'Acceleration (m/s²)', type: 'number', min: -3, max: 3, step: 0.5, placeholder: '1' },
      { key: 'level', label: 'Graph Match level', type: 'select', options: [['1', 'Level 1'], ['2', 'Level 2'], ['3', 'Level 3']] },
    ],
    missions: [
      { id: 'steady', title: 'Steady speed', points: 10 },
      { id: 'match1', title: 'Graph Match 1', points: 10 },
      { id: 'match2', title: 'Graph Match 2', points: 10 },
      { id: 'match3', title: 'Graph Match 3', points: 10 },
      { id: 'myst-a', title: 'Mystery car: acceleration', points: 10 },
      { id: 'myst-d', title: 'Mystery car: distance', points: 10 },
    ],
  },
  {
    id: 'radioactivity',
    title: 'Radioactivity lab',
    icon: '☢️',
    chapter: '5.2 Radioactivity',
    block: 5,
    place: { chapters: ['5.2'], words: ['half life', 'half-life', 'radioactiv', 'radiation', 'decay', 'nuclear'] },
    blurb: 'Watch nuclei decay and hear the Geiger–Müller tube click. Find a half-life from your own graph, test alpha, beta and gamma with paper, aluminium and lead, and see how fields bend them.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['half', 'Half-life'], ['pen', 'Penetration'], ['field', 'Fields']] },
    ],
    missions: [
      { id: 'bg', title: 'Background count', points: 10 },
      { id: 'half', title: 'Mystery half-life', points: 10 },
      { id: 'pen', title: 'Identify the sources', points: 10 },
      { id: 'field', title: 'Radiation in a field', points: 10 },
    ],
  },
  {
    id: 'thermal',
    title: 'Thermal lab',
    icon: '🔥',
    chapter: '2.2 Thermal properties and temperature',
    block: 2,
    place: { chapters: ['2.2'], words: ['specific heat', 'heating curve', 'melting', 'thermal propert', 'temperature', 'thermal'] },
    blurb: 'Heat ice until it boils away and watch the flat parts of the heating curve. Then run the specific heat capacity practical with a joulemeter, with and without insulation.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['curve', 'Heating curve'], ['shc', 'Specific heat']] },
    ],
    missions: [
      { id: 'curve', title: 'Ice to steam', points: 10 },
      { id: 'latent', title: 'Latent heat of fusion', points: 10 },
      { id: 'shc', title: 'Find c of the mystery metal', points: 10 },
    ],
  },
  {
    id: 'optics',
    title: 'Light and optics lab',
    icon: '🔦',
    chapter: '3.2 Light',
    block: 3,
    place: { chapters: ['3.2'], words: ['bending light', 'refraction', 'lenses', 'lens', 'light', 'reflection'] },
    blurb: 'Bend a laser through glass blocks, a semicircular block and a prism (with white light). Build lens ray diagrams, and solve the Laser Maze with mirrors.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['refr', 'Refraction'], ['lens', 'Lenses'], ['maze', 'Laser Maze']] },
    ],
    missions: [
      { id: 'snell', title: 'Refractive index', points: 10 },
      { id: 'critical', title: 'Critical angle', points: 10 },
      { id: 'same', title: 'Same-size image', points: 10 },
      { id: 'magnify', title: 'Magnifying glass', points: 10 },
      { id: 'maze1', title: 'Laser Maze 1', points: 10 },
      { id: 'maze2', title: 'Laser Maze 2', points: 10 },
      { id: 'maze3', title: 'Laser Maze 3', points: 10 },
    ],
  },
  {
    id: 'circuits',
    title: 'Circuit builder',
    icon: '⚡',
    chapter: '4.3 Electrical circuits',
    block: 4,
    place: { chapters: ['4.3', '4.2'], words: ['circuit', 'series', 'parallel', 'resistance', 'ohm', 'electrical'] },
    blurb: 'Build circuits on a grid with cells, lamps, resistors, switches, meters, diodes, fuses, LDRs and thermistors. Real currents flow, lamps glow and fuses blow. Puzzles to solve.',
    params: [
      { key: 'start', label: 'Opens with', type: 'select', options: [['series', 'A simple circuit'], ['blank', 'An empty board']] },
    ],
    missions: [
      { id: 'series', title: 'Series lamps', points: 10 },
      { id: 'parallel', title: 'Parallel lamps', points: 10 },
      { id: 'ohm', title: 'Mystery resistor', points: 10 },
      { id: 'night', title: 'Night light', points: 10 },
      { id: 'fuse', title: 'Blow a fuse', points: 10 },
    ],
  },
  {
    id: 'forces',
    title: 'Forces lab',
    icon: '🏋️',
    chapter: '1.5 Forces',
    block: 1,
    place: { chapters: ['1.5'], words: ["hooke", 'forces and motion', 'spring', 'resultant', 'friction', 'force'] },
    blurb: "Hang masses on springs and plot your own Hooke's law graph (past the limit too). Push boxes with and without friction and watch F = ma happen.",
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['spring', "Hooke's law"], ['motion', 'Forces and motion']] },
    ],
    missions: [
      { id: 'hooke', title: 'Mystery spring', points: 10 },
      { id: 'limit', title: 'Past the limit', points: 10 },
      { id: 'steady', title: 'Steady speed', points: 10 },
      { id: 'fma', title: 'Mystery mass', points: 10 },
    ],
  },
  {
    id: 'collisions',
    title: 'Collisions lab',
    icon: '💥',
    chapter: '1.6 Momentum',
    block: 1,
    place: { chapters: ['1.6'], words: ['collision', 'momentum', 'impulse'] },
    blurb: 'Crash carts on an air track: bouncy, sticky or exploding apart. Momentum bars before and after, kinetic energy, a target game and a mystery cart.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['elastic', 'Bouncy'], ['sticky', 'Sticky'], ['explode', 'Explosion']] },
    ],
    missions: [
      { id: 'stop', title: 'Dead stop', points: 10 },
      { id: 'target', title: 'Target game', points: 10 },
      { id: 'explode', title: 'Mystery cart', points: 10 },
    ],
  },
  {
    id: 'energy',
    title: 'Energy skate park',
    icon: '🛹',
    chapter: '1.7 Energy, work and power',
    block: 1,
    place: { chapters: ['1.7'], words: ['skate', 'energy', 'work', 'power'] },
    blurb: 'Drop a skater on a track (or build your own). Live energy bars and graph for kinetic, gravitational and thermal energy, with friction you can turn up.',
    params: [
      { key: 'track', label: 'Opens with', type: 'select', options: [['u', 'Half-pipe'], ['hills', 'Two hills'], ['ramp', 'Ramp'], ['valley', 'Flat valley']] },
    ],
    missions: [
      { id: 'speed', title: 'Speed at the bottom', points: 10 },
      { id: 'same', title: 'Back to the same height', points: 10 },
      { id: 'thermal', title: 'Where did it go?', points: 10 },
      { id: 'fast', title: 'Speed demon', points: 10 },
    ],
  },
  {
    id: 'density',
    title: 'Density and pressure lab',
    icon: '⚖️',
    chapter: '1.4 Density · 1.8 Pressure',
    block: 1,
    place: { chapters: ['1.4', '1.8'], words: ['density', 'float', 'pressure'] },
    blurb: 'Weigh objects and find their volume by displacement, see what floats in which liquid, and measure liquid pressure with depth (with squirting holes).',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['density', 'Density'], ['pressure', 'Liquid pressure']] },
    ],
    missions: [
      { id: 'density', title: 'Mystery stone', points: 10 },
      { id: 'float', title: 'Float or sink?', points: 10 },
      { id: 'liquid', title: 'Mystery liquid', points: 10 },
    ],
  },
  {
    id: 'particles',
    title: 'Particles lab',
    icon: '🫧',
    chapter: '2.1 Kinetic particle model of matter',
    block: 2,
    place: { chapters: ['2.1'], words: ['states of matter', 'brownian', 'gas', 'particle', 'kinetic'] },
    blurb: 'Heat ice to steam and watch the particles. Squash and heat a gas and plot its pressure (careful, the lid can blow!). Follow a smoke particle’s Brownian motion.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['states', 'States of matter'], ['gas', 'Gas pressure'], ['brown', 'Brownian motion']] },
    ],
    missions: [
      { id: 'states', title: 'Solid → liquid → gas', points: 10 },
      { id: 'boyle', title: 'Squash the gas', points: 10 },
      { id: 'heat', title: 'Heat the gas', points: 10 },
      { id: 'brown', title: 'Brownian motion', points: 10 },
    ],
  },
  {
    id: 'waves',
    title: 'Waves lab',
    icon: '🌊',
    chapter: '3.1 General properties of waves · 3.4 Sound',
    block: 3,
    place: { chapters: ['3.1', '3.4'], words: ['wave on a string', 'ripple', 'waves', 'sound'] },
    blurb: 'A wave on a string with a ruler and timer, a ripple tank (diffraction, interference, refraction) and a sound tab with a real tone, an oscilloscope and a match-the-note game.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['string', 'Wave on a string'], ['ripple', 'Ripple tank'], ['sound', 'Sound']] },
    ],
    missions: [
      { id: 'speed', title: 'Mystery string', points: 10 },
      { id: 'standing', title: 'Standing wave', points: 10 },
      { id: 'diffract', title: 'Spread it out', points: 10 },
      { id: 'pitch', title: 'Match the note', points: 10 },
    ],
  },
  {
    id: 'orbits',
    title: 'Orbits lab',
    icon: '🪐',
    chapter: '6.1 The Earth and the Solar System',
    block: 6,
    place: { chapters: ['6.1'], words: ['solar system', 'orbit', 'moon', 'earth'] },
    blurb: 'Fire a satellite from a mountain into orbit (or out of Earth’s gravity), explore the planets’ orbits and speeds, and run the Moon through its phases.',
    params: [
      { key: 'tab', label: 'Opens on', type: 'select', options: [['launch', 'Launch a satellite'], ['solar', 'Solar System'], ['moon', 'Moon phases']] },
    ],
    missions: [
      { id: 'circle', title: 'Perfect circle', points: 10 },
      { id: 'escape', title: 'Escape!', points: 10 },
      { id: 'speed', title: 'Earth’s orbital speed', points: 10 },
      { id: 'phases', title: 'Phases of the Moon', points: 10 },
    ],
  },
];

export const BLOCKS = {
  1: 'Motion, forces and energy', 2: 'Thermal physics', 3: 'Waves',
  4: 'Electricity and magnetism', 5: 'Nuclear physics', 6: 'Space physics',
};

export const simById = (id) => SIMS.find((s) => s.id === id) || null;
