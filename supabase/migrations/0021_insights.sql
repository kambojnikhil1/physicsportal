-- =====================================================================
-- 0021: Question insights.
-- Run once in the Supabase SQL Editor after 0001-0020. Safe to run again.
--
--  1. Question bank (admin): tag list for the tag filter, and bulk changes
--     to many questions at once (hide / show, chapter, difficulty, level,
--     add or remove a tag).
--  2. Practice (students): "Mistakes from my tests" and weak topics.
--     A test question counts as a mistake when the student lost marks on
--     it in their latest graded attempt AND that attempt's full report is
--     already released to them (the same rule as their result report, so
--     nothing shows early). It drops off the list once they get it right
--     in Practice after the test.
--
-- Question-level analytics on the assignment page and "Forgot password"
-- on the login card need no SQL.
-- =====================================================================

-- ---------- 1. Question bank --------------------------------------------------
-- Every tag in the bank with how many questions use it (staff only).
create or replace function public.question_tags()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_staff() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('tag', t, 'n', n) order by lower(t))
      from (select t, count(*) n from public.questions q, unnest(q.tags) t
             where trim(t) <> '' group by t) x), '[]'::jsonb) end
$$;

-- Bulk change (admin only). p_changes holds only the keys to change:
--   is_active (bool), chapter_code (text or null), difficulty (1-3 or null),
--   level (course level or null), add_tags (text[]), remove_tags (text[])
-- Returns how many questions changed.
create or replace function public.bulk_update_questions(p_ids uuid[], p_changes jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_add text[];
  v_remove text[];
  v_n int;
begin
  if not public.is_admin() then raise exception 'Only the admin can change questions'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then return 0; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Pick at most 5000 questions at a time'; end if;
  if jsonb_typeof(coalesce(p_changes, 'null'::jsonb)) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'Nothing to change';
  end if;
  if p_changes ? 'chapter_code' and p_changes ->> 'chapter_code' is not null
     and not exists (select 1 from public.chapters where code = p_changes ->> 'chapter_code') then
    raise exception 'Unknown chapter %', p_changes ->> 'chapter_code';
  end if;
  if p_changes ? 'difficulty' and p_changes ->> 'difficulty' is not null
     and (p_changes ->> 'difficulty') not in ('1', '2', '3') then
    raise exception 'Difficulty must be 1, 2 or 3';
  end if;

  select coalesce(array_agg(distinct trim(t)) filter (where trim(t) <> ''), '{}') into v_add
    from jsonb_array_elements_text(case when jsonb_typeof(p_changes -> 'add_tags') = 'array' then p_changes -> 'add_tags' else '[]' end) t;
  select coalesce(array_agg(distinct lower(trim(t))) filter (where trim(t) <> ''), '{}') into v_remove
    from jsonb_array_elements_text(case when jsonb_typeof(p_changes -> 'remove_tags') = 'array' then p_changes -> 'remove_tags' else '[]' end) t;
  if exists (select 1 from unnest(v_add) t where length(t) > 60) then raise exception 'Tags can be at most 60 characters'; end if;

  update public.questions q set
    is_active    = case when p_changes ? 'is_active' then coalesce((p_changes ->> 'is_active')::boolean, q.is_active) else q.is_active end,
    chapter_code = case when p_changes ? 'chapter_code' then p_changes ->> 'chapter_code' else q.chapter_code end,
    difficulty   = case when p_changes ? 'difficulty' then (p_changes ->> 'difficulty')::smallint else q.difficulty end,
    level        = case when p_changes ? 'level' then (p_changes ->> 'level')::public.course_level else q.level end,
    tags         = case when cardinality(v_add) + cardinality(v_remove) = 0 then q.tags else (
                     select coalesce(array_agg(z.t order by z.ord), '{}')
                       from (select distinct on (lower(u.t)) u.t, u.ord
                               from unnest(q.tags || v_add) with ordinality u(t, ord)
                              where trim(u.t) <> '' and not (lower(trim(u.t)) = any (v_remove))
                              order by lower(u.t), u.ord) z) end
   where q.id = any (p_ids);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- 2. Mistakes from tests ----------------------------------------------
-- The caller's test questions, one row per question (reprints counted once,
-- latest graded attempt wins), only from attempts whose full report they can
-- already see. fixed = got it right in Practice after that test.
create or replace function public.my_test_items()
returns table (dup_key text, question_id uuid, qtype text, chapter_code text, got numeric, out_of numeric,
               submitted_at timestamptz, test_title text, fixed boolean)
language sql stable security definer set search_path = '' as $$
  with seen as (
    select at.id, at.test_id, at.item_scores, coalesce(at.submitted_at, at.started_at) submitted_at
      from public.attempts at
      cross join lateral (select public.attempt_release(at.id) r) rel
     where at.student_id = auth.uid() and at.status <> 'in_progress'
       and coalesce((rel.r ->> 'report')::boolean, false) and rel.r ->> 'detail' = 'full'),
  items as (
    select distinct on (q.dup_key) q.dup_key, q.id, q.type::text qtype, q.chapter_code,
           (s.item_scores ->> q.id::text)::numeric got, coalesce(tq.marks, q.marks) out_of,
           s.submitted_at, t.title
      from seen s
      join public.tests t on t.id = s.test_id
      join public.test_questions tq on tq.test_id = s.test_id
      join public.questions q on q.id = tq.question_id
     where (s.item_scores ->> q.id::text) ~ '^-?[0-9]+(\.[0-9]+)?$'
     order by q.dup_key, s.submitted_at desc)
  select i.dup_key, i.id, i.qtype, i.chapter_code, i.got, i.out_of, i.submitted_at, i.title,
         exists (select 1 from public.practice_mcq pm join public.questions q2 on q2.id = pm.question_id
                  where pm.student_id = auth.uid() and q2.dup_key = i.dup_key and pm.correct and pm.updated_at > i.submitted_at)
      or exists (select 1 from public.practice_written pw join public.questions q2 on q2.id = pw.question_id
                  where pw.student_id = auth.uid() and q2.dup_key = i.dup_key and pw.done
                    and pw.self_score is not null and pw.self_score >= pw.total and pw.updated_at > i.submitted_at)
    from items i
$$;

-- What the Practice page shows: mistakes still to fix and the weakest topics.
-- Weak topics mix test questions (marks got / marks available) with
-- Practice MCQs (right now or not); only topics with 3+ questions count.
create or replace function public.practice_test_review()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.practice_guard();
  with ti as (select * from public.my_test_items()),
  todo as (
    select ti.* from ti
     where ti.got < ti.out_of and not ti.fixed
       and exists (select 1 from public.questions q where q.dup_key = ti.dup_key and q.is_active
                     and (case when ti.qtype = 'mcq' then q.type = 'mcq' and q.answer is not null else q.type <> 'mcq' end))),
  pieces as (
    select ti.chapter_code, ti.got / nullif(ti.out_of, 0) frac, 'test' src from ti where ti.out_of > 0
    union all
    select q.chapter_code, case when pm.correct then 1 else 0 end, 'practice'
      from public.practice_mcq pm join public.questions q on q.id = pm.question_id
     where pm.student_id = auth.uid()),
  topics as (
    select p.chapter_code, avg(p.frac) score, count(*) n,
           count(*) filter (where p.src = 'test') n_test, avg(p.frac) filter (where p.src = 'test') test_score,
           count(*) filter (where p.src = 'practice') n_practice, avg(p.frac) filter (where p.src = 'practice') practice_score
      from pieces p where p.chapter_code is not null group by p.chapter_code having count(*) >= 3)
  select jsonb_build_object(
    'mcq', (select count(*) from todo where qtype = 'mcq'),
    'written', (select count(*) from todo where qtype <> 'mcq'),
    'tested', (select count(*) from ti),
    'weak_topics', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.chapter_code, 'name', c.name, 'score', round(t.score, 3), 'n', t.n,
                 'n_test', t.n_test, 'test_score', round(t.test_score, 3), 'n_practice', t.n_practice,
                 'practice_score', round(t.practice_score, 3),
                 'to_fix', (select count(*) from todo where todo.chapter_code = t.chapter_code))
             order by t.score, t.n desc)
        from (select * from topics where score < 0.7 order by score, n desc limit 6) t
        join public.chapters c on c.code = t.chapter_code), '[]'::jsonb))
  into v;
  return v;
end $$;

-- Same as 0018, plus p_filter = 'test_wrong' (mistakes from tests, not fixed
-- yet) and 'from_test' on each question: {got, out_of, test} from that test.
create or replace function public.practice_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_filter text default 'all', p_order text default 'paper', p_seed text default '', p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tests jsonb := '{}'::jsonb;
begin
  perform public.practice_guard();
  if p_kind not in ('mcq', 'written') then raise exception 'Bad kind'; end if;
  if p_filter = 'test_wrong' then
    select coalesce(jsonb_object_agg(ti.dup_key, jsonb_build_object('got', ti.got, 'out_of', ti.out_of, 'test', ti.test_title)), '{}'::jsonb)
      into v_tests
      from public.my_test_items() ti
     where ti.got < ti.out_of and not ti.fixed;
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.rn)
    from (
      select public.pyq_public(q) || jsonb_build_object(
               'answer_layout', q.answer_layout,
               'chapter_name', c.name,
               'from_test', v_tests -> q.dup_key,
               'mine', case
                 when p_kind = 'mcq' and pm.question_id is not null then jsonb_build_object('choice', pm.choice, 'correct', pm.correct, 'tries', pm.tries)
                 when p_kind = 'written' and pw.question_id is not null then jsonb_build_object('done', pw.done, 'mode', pw.mode, 'self_score', pw.self_score, 'total', pw.total)
               end) j,
             row_number() over (order by
               case when p_order = 'random' then md5(coalesce(p_seed, '') || q.id::text) end,
               p.year desc nulls last, p.code, q.question_number) rn
      from (select distinct on (q0.dup_key) q0.*
              from public.questions q0
              left join public.papers p0 on p0.id = q0.paper_id
             where q0.is_active
               and (case when p_kind = 'mcq' then q0.type = 'mcq' and q0.answer is not null else q0.type <> 'mcq' end)
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
      left join public.practice_mcq pm on p_kind = 'mcq' and pm.question_id = q.id and pm.student_id = auth.uid()
      left join public.practice_written pw on p_kind = 'written' and pw.question_id = q.id and pw.student_id = auth.uid()
      where public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
        and (coalesce(cardinality(p_chapters), 0) = 0 or q.chapter_code = any (p_chapters))
        and (coalesce(cardinality(p_papers), 0) = 0 or p.code = any (p_papers))
        and (coalesce(cardinality(p_years), 0) = 0 or p.year = any (p_years))
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (p_filter = 'all'
             or (p_filter = 'new' and coalesce(pm.question_id, pw.question_id) is null)
             or (p_filter = 'wrong' and (pm.correct = false or (pw.done and pw.self_score is not null and pw.self_score < pw.total)))
             or (p_filter = 'right' and (pm.correct or (pw.done and pw.self_score >= pw.total)))
             or (p_filter = 'test_wrong' and v_tests ? q.dup_key))
        and not public.question_locked_for_me(q.id)
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 200), 1), 500)
  ), '[]'::jsonb);
end $$;

-- ---------- grants ----------------------------------------------------------
revoke execute on function public.question_tags(), public.bulk_update_questions(uuid[], jsonb),
  public.my_test_items(), public.practice_test_review() from public, anon;
grant execute on function public.question_tags(), public.bulk_update_questions(uuid[], jsonb),
  public.practice_test_review() to authenticated, service_role;
-- Only called from inside the functions above.
revoke execute on function public.my_test_items() from authenticated;
grant execute on function public.my_test_items() to service_role;

notify pgrst, 'reload schema';
