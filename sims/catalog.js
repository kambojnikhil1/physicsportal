// Built-in simulators: what the composer offers and what the "Sim lab" lists.
// Each sim is sims/<id>.html. Mission ids and points must match the
// sim_missions rows in supabase/migrations/0008_sims.sql (the database
// only awards points for missions listed there).
export const SIMS = [
  {
    id: 'motion-graphs',
    title: 'Motion graphs lab',
    icon: '🚗',
    chapter: '1.2 Motion',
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
];

export const simById = (id) => SIMS.find((s) => s.id === id) || null;
