// Cambridge International AS & A Level Physics (9702) topic list, used to tag
// course chapters for past-paper (PYQ) practice. Codes A1..A25 match the
// `chapters` table (see migration 0011_alevel_topics.sql); questions in the
// bank use the same codes in questions.chapter_code.
export const TOPICS_9702 = [
  ['A1', 'Physical quantities and units', 'AS Level'],
  ['A2', 'Kinematics', 'AS Level'],
  ['A3', 'Dynamics', 'AS Level'],
  ['A4', 'Forces, density and pressure', 'AS Level'],
  ['A5', 'Work, energy and power', 'AS Level'],
  ['A6', 'Deformation of solids', 'AS Level'],
  ['A7', 'Waves', 'AS Level'],
  ['A8', 'Superposition', 'AS Level'],
  ['A9', 'Electricity', 'AS Level'],
  ['A10', 'D.C. circuits', 'AS Level'],
  ['A11', 'Particle physics', 'AS Level'],
  ['AP1', 'AS Level practical skills', 'AS Level'],
  ['A12', 'Motion in a circle', 'A Level'],
  ['A13', 'Gravitational fields', 'A Level'],
  ['A14', 'Temperature', 'A Level'],
  ['A15', 'Ideal gases', 'A Level'],
  ['A16', 'Thermodynamics', 'A Level'],
  ['A17', 'Oscillations', 'A Level'],
  ['A18', 'Electric fields', 'A Level'],
  ['A19', 'Capacitance', 'A Level'],
  ['A20', 'Magnetic fields', 'A Level'],
  ['A21', 'Alternating currents', 'A Level'],
  ['A22', 'Quantum physics', 'A Level'],
  ['A23', 'Nuclear physics', 'A Level'],
  ['A24', 'Medical physics', 'A Level'],
  ['A25', 'Astronomy and cosmology', 'A Level'],
  ['AP2', 'A Level practical skills', 'A Level'],
].map(([code, name, block], i) => ({ code, name, block, sort_order: 100 + i }));

export const is9702Code = (code) => /^AP?\d+$/.test(String(code || ''));

// Topics to offer for a course: AS / A Level courses get the 9702 list,
// IGCSE courses get the IGCSE chapters from the question bank.
export function topicsForCourse(levels, dbRows) {
  const lv = levels || [];
  const alevel = lv.length > 0 && lv.every((l) => l === 'as' || l === 'a2');
  if (!alevel) return dbRows.filter((c) => !is9702Code(c.code));
  const byCode = new Map(dbRows.filter((c) => is9702Code(c.code)).map((c) => [c.code, c]));
  return TOPICS_9702.map((t) => ({ ...t, ...(byCode.get(t.code) ? { name: byCode.get(t.code).name || t.name } : {}) }));
}
