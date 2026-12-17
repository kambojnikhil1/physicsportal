-- Third wave of portal simulators: forces, collisions, energy skate park,
-- density and pressure, particles, waves, orbits.
-- Adds their missions to the list that earns points (10 each, first finish only).
-- Needs 0008_sims.sql first. Safe to run more than once.
insert into public.sim_missions (sim, mission, title, points) values
  ('forces', 'hooke', 'Mystery spring', 10),
  ('forces', 'limit', 'Past the limit', 10),
  ('forces', 'steady', 'Steady speed', 10),
  ('forces', 'fma', 'Mystery mass', 10),
  ('collisions', 'stop', 'Dead stop', 10),
  ('collisions', 'target', 'Target game', 10),
  ('collisions', 'explode', 'Mystery cart', 10),
  ('energy', 'speed', 'Speed at the bottom', 10),
  ('energy', 'same', 'Back to the same height', 10),
  ('energy', 'thermal', 'Where did it go?', 10),
  ('energy', 'fast', 'Speed demon', 10),
  ('density', 'density', 'Mystery stone', 10),
  ('density', 'float', 'Float or sink?', 10),
  ('density', 'liquid', 'Mystery liquid', 10),
  ('particles', 'states', 'Solid → liquid → gas', 10),
  ('particles', 'boyle', 'Squash the gas', 10),
  ('particles', 'heat', 'Heat the gas', 10),
  ('particles', 'brown', 'Brownian motion', 10),
  ('waves', 'speed', 'Mystery string', 10),
  ('waves', 'standing', 'Standing wave', 10),
  ('waves', 'diffract', 'Spread it out', 10),
  ('waves', 'pitch', 'Match the note', 10),
  ('orbits', 'circle', 'Perfect circle', 10),
  ('orbits', 'escape', 'Escape!', 10),
  ('orbits', 'speed', 'Earth’s orbital speed', 10),
  ('orbits', 'phases', 'Phases of the Moon', 10)
on conflict (sim, mission) do update set title = excluded.title, points = excluded.points;
