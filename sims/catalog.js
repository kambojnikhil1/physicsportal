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
];

export const BLOCKS = {
  1: 'Motion, forces and energy', 2: 'Thermal physics', 3: 'Waves',
  4: 'Electricity and magnetism', 5: 'Nuclear physics', 6: 'Space physics',
};

export const simById = (id) => SIMS.find((s) => s.id === id) || null;
