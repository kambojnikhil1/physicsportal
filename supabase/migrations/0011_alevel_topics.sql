-- 0011: Cambridge AS & A Level Physics (9702) topics for tagging past-paper questions
-- and course chapters (codes A1..A25, plus AP1/AP2 for practical skills).
-- Safe to run more than once: existing rows are left as they are.
insert into public.chapters (code, name, block, course, levels, sort_order) values
  ('A1', 'Physical quantities and units', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 100),
  ('A2', 'Kinematics', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 101),
  ('A3', 'Dynamics', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 102),
  ('A4', 'Forces, density and pressure', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 103),
  ('A5', 'Work, energy and power', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 104),
  ('A6', 'Deformation of solids', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 105),
  ('A7', 'Waves', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 106),
  ('A8', 'Superposition', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 107),
  ('A9', 'Electricity', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 108),
  ('A10', 'D.C. circuits', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 109),
  ('A11', 'Particle physics', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 110),
  ('AP1', 'AS Level practical skills', 'AS Level', 'AS & A Level', '{as,a2}'::public.course_level[], 111),
  ('A12', 'Motion in a circle', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 112),
  ('A13', 'Gravitational fields', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 113),
  ('A14', 'Temperature', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 114),
  ('A15', 'Ideal gases', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 115),
  ('A16', 'Thermodynamics', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 116),
  ('A17', 'Oscillations', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 117),
  ('A18', 'Electric fields', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 118),
  ('A19', 'Capacitance', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 119),
  ('A20', 'Magnetic fields', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 120),
  ('A21', 'Alternating currents', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 121),
  ('A22', 'Quantum physics', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 122),
  ('A23', 'Nuclear physics', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 123),
  ('A24', 'Medical physics', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 124),
  ('A25', 'Astronomy and cosmology', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 125),
  ('AP2', 'A Level practical skills', 'A Level', 'AS & A Level', '{a2}'::public.course_level[], 126)
on conflict (code) do nothing;
