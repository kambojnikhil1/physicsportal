-- =====================================================================
-- Coded figures, batch 1: 22 question figures redrawn as small SVG files.
-- The new files live in the website itself (img/figures/), so they load
-- with the page and stay sharp at any zoom. Each figure keeps its old
-- storage path in "orig_path", so revert_coded_figures.sql puts it back.
-- Run in the Supabase SQL Editor after the website update is published.
-- Safe to run again. Only the listed figures change.
-- =====================================================================
with coded(name) as (values
  ('0625_21_M_J_25-1'),
  ('0625_21_M_J_25-16'),
  ('0625_21_M_J_25-27'),
  ('0625_21_M_J_25-2_fcard2'),
  ('0625_21_M_J_25-33'),
  ('0625_21_O_N_25-19'),
  ('0625_21_O_N_25-28'),
  ('0625_22_F_M_25-1'),
  ('0625_22_F_M_25-3'),
  ('0625_22_F_M_25-39'),
  ('0625_22_F_M_25-5'),
  ('0625_22_M_J_24-2'),
  ('0625_22_M_J_25-18'),
  ('0625_22_M_J_25-21'),
  ('0625_22_M_J_25-27'),
  ('0625_22_M_J_25-29'),
  ('0625_22_M_J_25-3'),
  ('0625_22_M_J_25-31'),
  ('0625_22_O_N_25-28'),
  ('0625_23_M_J_25-31_fcard2'),
  ('0625_23_O_N_23-2'),
  ('0625_23_O_N_23-3')
)
update public.questions q
   set images = (
     select jsonb_agg(
              case when regexp_replace(e ->> 'path', '^.*/|\.(png|svg)$', '', 'g') in (select name from coded)
                     and coalesce(e ->> 'path', '') not like 'site:%'
                   then e || jsonb_build_object('path', 'site:img/figures/' || regexp_replace(e ->> 'path', '^.*/|\.(png|svg)$', '', 'g') || '.svg',
                                                'orig_path', e ->> 'path')
                   else e end
              order by ord)
       from jsonb_array_elements(q.images) with ordinality as x(e, ord))
 where jsonb_typeof(q.images) = 'array'
   and exists (select 1 from jsonb_array_elements(q.images) e
                where regexp_replace(e ->> 'path', '^.*/|\.(png|svg)$', '', 'g') in (select name from coded)
                  and coalesce(e ->> 'path', '') not like 'site:%')
returning q.source_ref as question_updated;
