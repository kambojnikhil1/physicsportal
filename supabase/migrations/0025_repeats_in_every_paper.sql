-- =====================================================================
-- 0025: Repeated questions stay in every paper they were set in.
-- Run once in the Supabase SQL Editor after 0001-0024. Safe to run again.
--
-- Cambridge often prints the same question in two variants (Paper 21 and
-- Paper 22). The bank keeps both. questions.dup_key (0015) is the marker: the
-- two copies have the same dup_key, so a test, worksheet, practice set or
-- question paper never has the same question twice.
--
-- Before this file the extra copy was dropped BEFORE the paper / year filter,
-- so Paper 21 on its own came out with questions missing. Now:
--   * the filters run first, then one copy of each question is kept;
--   * each paper is counted with all of its own questions, and topics still
--     count a repeated question once;
--   * "skip these questions" also skips their copies in other papers;
--   * practice remembers a question the student did in the other paper;
--   * a question in a test that is running is locked in every paper.
-- The functions are the ones from 0012, 0018, 0020, 0021 and 0024 with only
-- those changes.
-- =====================================================================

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
              left join public.chapters c0 on c0.code = q0.chapter_code
             where q0.is_active
               and (case when p_kind = 'mcq' then q0.type = 'mcq' and q0.answer is not null else q0.type <> 'mcq' end)
               and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
               and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
               and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
               and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
               and (p_difficulty is null or q0.difficulty = p_difficulty)
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
      left join lateral (select a.* from public.practice_mcq a join public.questions qa on qa.id = a.question_id
                          where p_kind = 'mcq' and a.student_id = auth.uid() and qa.dup_key = q.dup_key
                          order by a.updated_at desc limit 1) pm on true
      left join lateral (select a.* from public.practice_written a join public.questions qa on qa.id = a.question_id
                          where p_kind = 'written' and a.student_id = auth.uid() and qa.dup_key = q.dup_key and qa.type = q.type
                          order by a.done desc, a.updated_at desc limit 1) pw on true
        where (p_filter = 'all'
             or (p_filter = 'new' and coalesce(pm.question_id, pw.question_id) is null)
             or (p_filter = 'wrong' and (pm.correct = false or (pw.done and pw.self_score is not null and pw.self_score < pw.total)))
             or (p_filter = 'right' and (pm.correct or (pw.done and pw.self_score >= pw.total)))
             or (p_filter = 'test_wrong' and v_tests ? q.dup_key))
        and not public.question_locked_for_me(q.id)
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 200), 1), 500)
  ), '[]'::jsonb);
end $$;

create or replace function public.guest_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_order text default 'random', p_seed text default '', p_limit int default 10, p_exclude uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_max int := coalesce((select (value ->> 'per_call')::int from public.portal_settings where key = 'guest'), 20);
  v_lim int := least(greatest(coalesce(p_limit, 10), 1), v_max);
  v jsonb;
begin
  if p_kind not in ('mcq', 'written') then raise exception 'Bad kind'; end if;
  if coalesce(cardinality(p_exclude), 0) > 600 or coalesce(cardinality(p_chapters), 0) > 60
     or coalesce(cardinality(p_papers), 0) > 100 or coalesce(cardinality(p_years), 0) > 30 then
    raise exception 'Too many choices';
  end if;
  perform public.guest_take('sets');
  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb) into v
  from (
    select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
             'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
             'shuffle_choices', q.shuffle_choices, 'answer_layout', q.answer_layout,
             'paper', p.code, 'year', p.year, 'chapter_name', c.name) j,
           row_number() over (order by
             case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
             p.year desc nulls last, p.code, q.question_number) rn
    from (select distinct on (q0.dup_key) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
            left join public.chapters c0 on c0.code = q0.chapter_code
           where q0.is_active
             and (case when p_kind = 'mcq' then q0.type = 'mcq' and q0.answer is not null else q0.type <> 'mcq' end)
             and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
             and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
             and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
             and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
             and (p_difficulty is null or q0.difficulty = p_difficulty)
           order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
      where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
      and not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key)
  ) x
  where x.rn <= v_lim;
  return v;
end $$;

create or replace function public.worksheet_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_order text default 'random', p_seed text default '', p_limit int default 20, p_exclude uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Only teachers can make worksheets with answers.'; end if;
  if p_kind not in ('mcq', 'written', 'mix') then raise exception 'Bad kind'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.rn)
    from (
      select to_jsonb(q) - 'created_by' - 'dup_key' || jsonb_build_object('paper', p.code, 'year', p.year, 'chapter_name', c.name) j,
             row_number() over (order by
               case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
               p.year desc nulls last, p.code, q.question_number) rn
      from (select distinct on (q0.dup_key) q0.*
              from public.questions q0
              left join public.papers p0 on p0.id = q0.paper_id
              left join public.chapters c0 on c0.code = q0.chapter_code
             where q0.is_active
               and (p_kind = 'mix' or (case when p_kind = 'mcq' then q0.type = 'mcq' else q0.type <> 'mcq' end))
               and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
               and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
               and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
               and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
               and (p_difficulty is null or q0.difficulty = p_difficulty)
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
        where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 20), 1), 100)
  ), '[]'::jsonb);
end $$;

create or replace function public.paper_questions(
  p_kind text default 'mix', p_levels text[] default null, p_chapters text[] default null, p_years int[] default null,
  p_difficulty int default null, p_search text default null, p_order text default 'random', p_seed text default '',
  p_limit int default 20, p_exclude uuid[] default null, p_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff boolean := public.is_staff();
  s jsonb := coalesce((select value from public.portal_settings where key = 'papers'), '{}'::jsonb);
  v_guest boolean := auth.uid() is null;
  v_answers boolean := v_staff or (not v_guest and coalesce((s ->> 'answers')::boolean, true));
  v_max int := case when v_staff then 100 when v_guest then 20 else 60 end;
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), v_max);
  v_find text := nullif(trim(coalesce(p_search, '')), '');
  v_left int; v_n int; v jsonb;
begin
  if v_guest then perform public.guest_take('sets'); end if;
  if not v_guest and not v_staff and public.my_role() is null then raise exception 'This account is switched off.'; end if;
  if p_kind not in ('mcq', 'written', 'mix') then raise exception 'Bad kind'; end if;
  if coalesce(cardinality(p_exclude), 0) > 1000 or coalesce(cardinality(p_chapters), 0) > 100
     or coalesce(cardinality(p_years), 0) > 50 or coalesce(cardinality(p_ids), 0) > 100 or length(coalesce(v_find, '')) > 80 then
    raise exception 'Too many choices';
  end if;
  if v_find is not null then
    v_find := '%' || replace(replace(replace(v_find, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  if not v_staff then
    if not coalesce((s ->> 'open')::boolean, true) then raise exception 'The question paper maker is switched off right now.'; end if;
  end if;
  if not v_staff and not v_guest then
    -- Lock today's row first, so two calls at once cannot both use the same allowance.
    insert into public.paper_usage (user_id, day, n) values (auth.uid(), current_date, 0) on conflict (user_id, day) do nothing;
    select coalesce((s ->> 'questions_day')::int, 500) - u.n into v_left
      from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date for update;
    if v_left <= 0 then raise exception 'You have loaded a lot of questions today. Please come back tomorrow for more.'; end if;
    v_lim := least(v_lim, v_left);
  end if;

  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb), count(*) into v, v_n
  from (
    select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
             'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
             'shuffle_choices', q.shuffle_choices, 'answer_layout', q.answer_layout, 'paper', p.code, 'year', p.year, 'chapter_name', c.name)
           || case when v_answers then jsonb_build_object('answer', q.answer, 'mark_scheme', q.mark_scheme, 'explanation', q.explanation)
                   else '{}'::jsonb end j,
           row_number() over (order by
             case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
             p.year desc nulls last, p.code, q.question_number) rn
    from (select distinct on (q0.dup_key, q0.type) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
            left join public.chapters c0 on c0.code = q0.chapter_code
           where q0.is_active
             and (p_kind = 'mix' or (case when p_kind = 'mcq' then q0.type = 'mcq' else q0.type <> 'mcq' end))
             and (coalesce(cardinality(p_ids), 0) = 0 or q0.id = any (p_ids))
             and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
             and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
             and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
             and (p_difficulty is null or q0.difficulty = p_difficulty)
             and (v_find is null or q0.stem ilike v_find or q0.topic ilike v_find or p0.code ilike v_find)
           order by q0.dup_key, q0.type, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
      where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
      and (v_staff or not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key))
  ) x
  where x.rn <= v_lim;

  if not v_staff and not v_guest and v_n > 0 then
    update public.paper_usage set n = n + v_n where user_id = auth.uid() and day = current_date;
    delete from public.paper_usage where user_id = auth.uid() and day < current_date - 7;
  end if;
  return v;
end $$;

create or replace function public.practice_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.practice_guard();
  with every_q as (  -- every question, repeats included (used for the paper counts)
    select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id, q.difficulty
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)),
  qs as (       -- one copy of each repeated question (used for the topic counts)
    select distinct on (e.dup_key, e.type) e.*
      from every_q e left join public.papers p on p.id = e.paper_id
     order by e.dup_key, e.type, p.year desc nulls last, p.code desc),
  mine_m as (select distinct on (a.dup_key) a.dup_key, pm.correct
               from public.practice_mcq pm join public.questions a on a.id = pm.question_id
              where pm.student_id = auth.uid() order by a.dup_key, pm.updated_at desc),
  mine_w as (select distinct a.dup_key
               from public.practice_written pw join public.questions a on a.id = pw.question_id
              where pw.student_id = auth.uid() and pw.done)
  select jsonb_build_object(
    'my_levels', to_jsonb(public.practice_my_levels()),
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
               'levels', to_jsonb(c.levels), 'mcq', x.mcq, 'written', x.written, 'tried', x.tried, 'correct', x.right_now, 'done', x.done)
             order by c.sort_order, c.code)
        from public.chapters c
        join lateral (
          select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written,
                 count(mm.dup_key) tried, count(*) filter (where mm.correct) right_now, count(mw.dup_key) done
            from qs left join mine_m mm on mm.dup_key = qs.dup_key and qs.type = 'mcq' left join mine_w mw on mw.dup_key = qs.dup_key and qs.type <> 'mcq'
           where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
    'papers', coalesce((
      select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
               'variant', p.variant, 'mcq', x.mcq, 'written', x.written, 'tried', x.tried)
             order by p.year desc nulls last, p.code)
        from public.papers p
        join lateral (
          select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written, count(mm.dup_key) tried
            from every_q qs left join mine_m mm on mm.dup_key = qs.dup_key and qs.type = 'mcq' where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
    'stats', public.practice_stats())
  into v;
  return v;
end $$;

create or replace function public.guest_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.guest_take('views');
  with locked as (select dup_key from public.guest_locked_keys()),
  every_q as (  -- every question, repeats included (used for the paper counts)
    select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
       and not exists (select 1 from locked l where l.dup_key = q.dup_key)),
  qs as (       -- one copy of each repeated question (used for the topic counts)
    select distinct on (e.dup_key, e.type) e.*
      from every_q e left join public.papers p on p.id = e.paper_id
     order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
  select jsonb_build_object(
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
               'levels', to_jsonb(c.levels), 'mcq', x.mcq, 'written', x.written) order by c.sort_order, c.code)
        from public.chapters c
        join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                        from qs where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
    'papers', coalesce((
      select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
               'variant', p.variant, 'mcq', x.mcq, 'written', x.written) order by p.year desc nulls last, p.code)
        from public.papers p
        join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                        from every_q qs where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
    'per_call', coalesce((select (value ->> 'per_call')::int from public.portal_settings where key = 'guest'), 20))
  into v;
  return v;
end $$;

create or replace function public.worksheet_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Staff only'; end if;
  return (
    with every_q as (  -- every question, repeats included (used for the paper counts)
      select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)),
    qs as (       -- one copy of each repeated question (used for the topic counts)
      select distinct on (e.dup_key, e.type) e.*
        from every_q e left join public.papers p on p.id = e.paper_id
       order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
    select jsonb_build_object(
      'chapters', coalesce((
        select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
                 'mcq', x.mcq, 'written', x.written) order by c.sort_order, c.code)
          from public.chapters c
          join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                          from qs where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
      'papers', coalesce((
        select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
                 'variant', p.variant, 'mcq', x.mcq, 'written', x.written) order by p.year desc nulls last, p.code)
          from public.papers p
          join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                          from every_q qs where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
      'per_call', 100));
end $$;

create or replace function public.paper_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_staff boolean := public.is_staff();
begin
  if auth.uid() is null then perform public.guest_take('views'); end if;
  return (
    with locked as (select k.dup_key from public.guest_locked_keys() k where not v_staff),
    every_q as (  -- every question, repeats included (used for the paper counts)
      select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
         and not exists (select 1 from locked l where l.dup_key = q.dup_key)),
    qs as (       -- one copy of each repeated question (used for the topic counts)
      select distinct on (e.dup_key, e.type) e.*
        from every_q e left join public.papers p on p.id = e.paper_id
       order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
    select jsonb_build_object(
      'chapters', coalesce((
        select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
                 'mcq', x.mcq, 'written', x.written) order by c.sort_order, c.code)
          from public.chapters c
          join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                          from qs where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
      'years', coalesce((select jsonb_agg(y order by y desc) from (
                 select distinct p.year y from every_q qs join public.papers p on p.id = qs.paper_id where p.year is not null) z), '[]'::jsonb),
      'per_call', case when auth.uid() is null then 20 else 60 end,
      'left', case when v_staff or auth.uid() is null then null else greatest(0,
                 coalesce((select (value ->> 'questions_day')::int from public.portal_settings where key = 'papers'), 500)
                 - coalesce((select u.n from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date), 0)) end));
end $$;

create or replace function public.question_locked_for_me(p_question uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not public.is_staff() and exists (
    select 1
      from public.test_questions tq
      join public.attempts at on at.test_id = tq.test_id and at.student_id = auth.uid()
      join public.assignments a on a.id = at.assignment_id
     where tq.question_id in (select r.id from public.questions r
                              where r.dup_key = (select me.dup_key from public.questions me where me.id = p_question))
       and (at.status = 'in_progress'
            or ((a.due_at is null or a.due_at > now())
                and (select count(*) from public.attempts x
                      where x.assignment_id = a.id and x.student_id = auth.uid()) < a.max_attempts)))
$$;

notify pgrst, 'reload schema';
