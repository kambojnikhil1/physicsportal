-- Puts every coded figure back to its original picture (undoes coded_figures_*.sql).
update public.questions q
   set images = (
     select jsonb_agg(case when e ? 'orig_path' then (e - 'orig_path') || jsonb_build_object('path', e ->> 'orig_path') else e end order by ord)
       from jsonb_array_elements(q.images) with ordinality as x(e, ord))
 where jsonb_typeof(q.images) = 'array'
   and exists (select 1 from jsonb_array_elements(q.images) e where e ? 'orig_path')
returning q.source_ref as question_reverted;
