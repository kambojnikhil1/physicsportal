-- More portal simulators: radioactivity, thermal, light and optics, circuits.
-- Adds their missions to the list that earns points (10 each, first finish only).
-- Needs 0008_sims.sql first. Safe to run more than once.
insert into public.sim_missions (sim, mission, title, points) values
  ('radioactivity', 'bg', 'Background count', 10),
  ('radioactivity', 'half', 'Mystery half-life', 10),
  ('radioactivity', 'pen', 'Identify the sources', 10),
  ('radioactivity', 'field', 'Radiation in a field', 10),
  ('thermal', 'curve', 'Ice to steam', 10),
  ('thermal', 'latent', 'Latent heat of fusion', 10),
  ('thermal', 'shc', 'Find c of the mystery metal', 10),
  ('optics', 'snell', 'Refractive index', 10),
  ('optics', 'critical', 'Critical angle', 10),
  ('optics', 'same', 'Same-size image', 10),
  ('optics', 'magnify', 'Magnifying glass', 10),
  ('optics', 'maze1', 'Laser Maze 1', 10),
  ('optics', 'maze2', 'Laser Maze 2', 10),
  ('optics', 'maze3', 'Laser Maze 3', 10),
  ('circuits', 'series', 'Series lamps', 10),
  ('circuits', 'parallel', 'Parallel lamps', 10),
  ('circuits', 'ohm', 'Mystery resistor', 10),
  ('circuits', 'night', 'Night light', 10),
  ('circuits', 'fuse', 'Blow a fuse', 10)
on conflict (sim, mission) do update set title = excluded.title, points = excluded.points;
