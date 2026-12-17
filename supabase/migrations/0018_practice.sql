-- =====================================================================
-- 0018: Practice, open to every student (BW and General).
-- Run once in the Supabase SQL Editor after 0001-0017. Safe to run again.
--
-- Students practise past paper questions by topic, by year and paper,
-- by level and difficulty:
--   * MCQs: one at a time, instant feedback.
--   * Written (structured) questions: type and draw, upload photos, or
--     say they did it on paper; then the mark scheme opens and they can
--     mark themselves.
-- Practice scores live only in these practice_* tables. Nothing here is
-- read by tests, results, reports, the gradebook or course points.
-- Answers are never handed out for a question that sits in a test the
-- student is taking now (question_locked_for_me, from 0012).
-- Students write only through the functions below.
-- =====================================================================

create table if not exists public.practice_mcq (
  student_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  question_id    uuid not null references public.questions (id) on delete cascade,
  choice         text,
  correct        boolean not null,
  first_correct  boolean not null,
  tries          int not null default 1,
  updated_at     timestamptz not null default now(),
  primary key (student_id, question_id)
);

create table if not exists public.practice_written (
  student_id   uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  question_id  uuid not null references public.questions (id) on delete cascade,
  mode         text not null default 'typed' check (mode in ('typed', 'photo', 'offline')),
  answer_html  text not null default '',
  files        jsonb not null default '[]',
  done         boolean not null default false,   -- finished: mark scheme is open to them
  self_score   numeric(6, 2),                    -- marks they gave themselves
  total        numeric(6, 2),
  done_at      timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (student_id, question_id)
);

-- One row per student per day they practised (for the streak and "today").
create table if not exists public.practice_days (
  student_id  uuid not null references public.profiles (id) on delete cascade,
  day         date not null,
  answered    int not null default 0,
  correct     int not null default 0,
  primary key (student_id, day)
);

alter table public.practice_mcq     enable row level security;
alter table public.practice_written enable row level security;
alter table public.practice_days    enable row level security;
drop policy if exists practice_mcq_select on public.practice_mcq;
drop policy if exists practice_written_select on public.practice_written;
drop policy if exists practice_days_select on public.practice_days;
create policy practice_mcq_select on public.practice_mcq for select to authenticated using (public.can_view_student(student_id));
create policy practice_written_select on public.practice_written for select to authenticated using (public.can_view_student(student_id));
create policy practice_days_select on public.practice_days for select to authenticated using (public.can_view_student(student_id));

-- ---------- helpers ----------------------------------------------------
-- Signed in and active.
create or replace function public.practice_guard()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and is_active) then
    raise exception 'Your account is disabled.';
  end if;
end $$;

-- Levels of the classes the caller is in.
create or replace function public.practice_my_levels()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.level::text), '{}')
    from public.batch_students s join public.batches b on b.id = s.batch_id and not b.archived
   where s.student_id = auth.uid()
$$;

-- Is a question in one of the levels? A question counts for a level when it
-- is tagged with it, or when its chapter is taught (or revised) at that level.
-- Empty / null list = every level.
create or replace function public.practice_level_ok(p_qlevel text, p_chlevels text[], p_levels text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(cardinality(p_levels), 0) = 0 or p_qlevel = any (p_levels) or coalesce(p_chlevels, '{}') && p_levels
$$;

-- ---------- what can be practised ---------------------------------------
-- Chapters and papers with question counts (reprints counted once), the
-- caller's class levels and their own practice stats.
create or replace function public.practice_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.practice_guard();
  with qs as (
    select distinct on (q.dup_key, q.type) q.id, q.type, q.chapter_code, q.paper_id, q.difficulty
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
     order by q.dup_key, q.type, p.year desc nulls last, p.code desc),
  mine_m as (select pm.question_id, pm.correct from public.practice_mcq pm where pm.student_id = auth.uid()),
  mine_w as (select pw.question_id from public.practice_written pw where pw.student_id = auth.uid() and pw.done)
  select jsonb_build_object(
    'my_levels', to_jsonb(public.practice_my_levels()),
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
               'levels', to_jsonb(c.levels), 'mcq', x.mcq, 'written', x.written, 'tried', x.tried, 'correct', x.right_now, 'done', x.done)
             order by c.sort_order, c.code)
        from public.chapters c
        join lateral (
          select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written,
                 count(mm.question_id) tried, count(*) filter (where mm.correct) right_now, count(mw.question_id) done
            from qs left join mine_m mm on mm.question_id = qs.id left join mine_w mw on mw.question_id = qs.id
           where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
    'papers', coalesce((
      select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
               'variant', p.variant, 'mcq', x.mcq, 'written', x.written, 'tried', x.tried)
             order by p.year desc nulls last, p.code)
        from public.papers p
        join lateral (
          select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written, count(mm.question_id) tried
            from qs left join mine_m mm on mm.question_id = qs.id where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
    'stats', public.practice_stats())
  into v;
  return v;
end $$;

-- The caller's own practice numbers.
create or replace function public.practice_stats()
returns jsonb language sql stable security definer set search_path = '' as $$
  with d as (select day, row_number() over (order by day desc)::int rn
               from public.practice_days where student_id = auth.uid() and answered > 0),
  top as (select max(day) last from d),
  run as (  -- consecutive days, ending today or yesterday
    select count(*) n from d, top where top.last >= current_date - 1 and d.day = top.last - (d.rn - 1))
  select jsonb_build_object(
    'answered', (select count(*) from public.practice_mcq where student_id = auth.uid()),
    'correct', (select count(*) from public.practice_mcq where student_id = auth.uid() and correct),
    'first_correct', (select count(*) from public.practice_mcq where student_id = auth.uid() and first_correct),
    'to_redo', (select count(*) from public.practice_mcq where student_id = auth.uid() and not correct),
    'written_done', (select count(*) from public.practice_written where student_id = auth.uid() and done),
    'today', coalesce((select answered from public.practice_days where student_id = auth.uid() and day = current_date), 0),
    'streak', coalesce((select n from run), 0))
$$;

-- ---------- question lists ----------------------------------------------
-- p_kind     : 'mcq' | 'written'
-- p_levels   : class levels (empty = all)
-- p_chapters : chapter codes (empty = all)
-- p_papers   : paper codes (empty = all)
-- p_years    : years (empty = all)
-- p_filter   : 'all' | 'new' (not tried) | 'wrong' (last answer wrong) | 'right'
-- p_order    : 'paper' (year, paper, number) | 'random' (stable for p_seed)
-- Reprints show once. Questions in a test the student is taking are left out.
create or replace function public.practice_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_filter text default 'all', p_order text default 'paper', p_seed text default '', p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.practice_guard();
  if p_kind not in ('mcq', 'written') then raise exception 'Bad kind'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.rn)
    from (
      select public.pyq_public(q) || jsonb_build_object(
               'answer_layout', q.answer_layout,
               'chapter_name', c.name,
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
             or (p_filter = 'right' and (pm.correct or (pw.done and pw.self_score >= pw.total))))
        and not public.question_locked_for_me(q.id)
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 200), 1), 500)
  ), '[]'::jsonb);
end $$;

-- Count today's practice.
create or replace function public.practice_tick(p_correct boolean)
returns void language sql security definer set search_path = '' as $$
  insert into public.practice_days as d (student_id, day, answered, correct)
  values (auth.uid(), current_date, 1, case when p_correct then 1 else 0 end)
  on conflict (student_id, day) do update
    set answered = d.answered + 1, correct = d.correct + case when p_correct then 1 else 0 end
$$;

-- ---------- MCQ check ----------------------------------------------------
create or replace function public.practice_check(p_question uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.questions%rowtype;
  v_ok boolean; v_first boolean; v_new boolean;
begin
  perform public.practice_guard();
  if length(coalesce(p_choice, '')) > 20 then raise exception 'Bad answer'; end if;
  select * into q from public.questions where id = p_question and is_active and type = 'mcq' and answer is not null;
  if not found then raise exception 'Question not found'; end if;
  if public.question_locked_for_me(q.id) then
    raise exception 'This question is in a test you are taking. Practise it after the test.';
  end if;
  v_ok := upper(trim(coalesce(p_choice, ''))) = upper(trim(q.answer));
  insert into public.practice_mcq as pm (student_id, question_id, choice, correct, first_correct)
  values (auth.uid(), q.id, p_choice, v_ok, v_ok)
  on conflict (student_id, question_id) do update
    set choice = excluded.choice, correct = excluded.correct, tries = pm.tries + 1, updated_at = now()
  returning (xmax = 0), first_correct into v_new, v_first;
  perform public.practice_tick(v_ok);
  return jsonb_build_object('correct', v_ok, 'answer', q.answer, 'explanation', q.explanation, 'first_time', v_new);
end $$;

-- ---------- written questions -------------------------------------------
-- Mark scheme of a written question, only once the caller has finished it.
create or replace function public.practice_scheme(p_question uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q public.questions%rowtype;
begin
  perform public.practice_guard();
  if not exists (select 1 from public.practice_written where student_id = auth.uid() and question_id = p_question and done) then
    raise exception 'Finish the question first.';
  end if;
  if public.question_locked_for_me(p_question) then
    raise exception 'This question is in a test you are taking. Practise it after the test.';
  end if;
  select * into q from public.questions where id = p_question;
  return jsonb_build_object('mark_scheme', q.mark_scheme, 'explanation', q.explanation, 'marks', q.marks);
end $$;

-- The caller's saved answer (to carry on later).
create or replace function public.practice_my_written(p_question uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(pw) - 'student_id' from public.practice_written pw where pw.student_id = auth.uid() and pw.question_id = p_question
$$;

-- p_action: 'save' (draft) | 'done' (finished: opens the mark scheme) | 'reopen'
create or replace function public.practice_save_written(p_question uuid, p_mode text, p_answer text, p_files jsonb, p_action text default 'save')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.questions%rowtype;
  v_row public.practice_written%rowtype;
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
  v_was boolean;
begin
  perform public.practice_guard();
  if p_mode not in ('typed', 'photo', 'offline') then raise exception 'Bad mode'; end if;
  if p_action not in ('save', 'done', 'reopen') then raise exception 'Bad action'; end if;
  if length(coalesce(p_answer, '')) > 200000 then raise exception 'Your answer is too long.'; end if;
  if jsonb_typeof(v_files) <> 'array' or jsonb_array_length(v_files) > 30 then raise exception 'Too many files'; end if;
  if exists (select 1 from jsonb_array_elements(v_files) f
             where f ->> 'path' is null or split_part(f ->> 'path', '/', 1) <> auth.uid()::text
                or split_part(f ->> 'path', '/', 2) <> 'practice') then
    raise exception 'Bad file';
  end if;
  select * into q from public.questions where id = p_question and is_active and type <> 'mcq';
  if not found then raise exception 'Question not found'; end if;
  if public.question_locked_for_me(q.id) then
    raise exception 'This question is in a test you are taking. Practise it after the test.';
  end if;
  select done into v_was from public.practice_written where student_id = auth.uid() and question_id = q.id;
  insert into public.practice_written as pw (student_id, question_id, mode, answer_html, files, done, total, done_at)
  values (auth.uid(), q.id, p_mode, coalesce(p_answer, ''), v_files, p_action = 'done', q.marks,
          case when p_action = 'done' then now() end)
  on conflict (student_id, question_id) do update
    set mode = excluded.mode, answer_html = excluded.answer_html, files = excluded.files,
        done = case p_action when 'done' then true when 'reopen' then false else pw.done end,
        done_at = case when p_action = 'done' then now() else pw.done_at end,
        total = excluded.total, updated_at = now()
  returning * into v_row;
  if p_action = 'done' and not coalesce(v_was, false) then perform public.practice_tick(true); end if;
  return (to_jsonb(v_row) - 'student_id')
    || case when v_row.done then jsonb_build_object('scheme', jsonb_build_object('mark_scheme', q.mark_scheme, 'explanation', q.explanation, 'marks', q.marks)) else '{}'::jsonb end;
end $$;

-- Marks the student gives themselves after reading the mark scheme.
create or replace function public.practice_self_mark(p_question uuid, p_score numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.practice_written%rowtype;
begin
  perform public.practice_guard();
  update public.practice_written
     set self_score = case when p_score is null then null else greatest(0, least(p_score, coalesce(total, p_score))) end, updated_at = now()
   where student_id = auth.uid() and question_id = p_question and done
  returning * into v_row;
  if not found then raise exception 'Finish the question first.'; end if;
  return to_jsonb(v_row) - 'student_id';
end $$;

-- ---------- grants ----------------------------------------------------------
grant select on public.practice_mcq, public.practice_written, public.practice_days to authenticated;
grant all on public.practice_mcq, public.practice_written, public.practice_days to service_role;
revoke all on public.practice_mcq, public.practice_written, public.practice_days from anon;

revoke execute on function public.practice_guard(), public.practice_my_levels(),
  public.practice_level_ok(text, text[], text[]), public.practice_catalog(text[]), public.practice_stats(),
  public.practice_questions(text, text[], text[], text[], int[], int, text, text, text, int),
  public.practice_tick(boolean), public.practice_check(uuid, text), public.practice_scheme(uuid),
  public.practice_my_written(uuid), public.practice_save_written(uuid, text, text, jsonb, text),
  public.practice_self_mark(uuid, numeric) from public, anon;
grant execute on function public.practice_catalog(text[]), public.practice_stats(),
  public.practice_questions(text, text[], text[], text[], int[], int, text, text, text, int),
  public.practice_check(uuid, text), public.practice_scheme(uuid), public.practice_my_written(uuid),
  public.practice_save_written(uuid, text, text, jsonb, text), public.practice_self_mark(uuid, numeric)
  to authenticated, service_role;
-- Helpers are only called from inside the functions above.
revoke execute on function public.practice_guard(), public.practice_my_levels(),
  public.practice_level_ok(text, text[], text[]), public.practice_tick(boolean) from authenticated;
grant execute on function public.practice_guard(), public.practice_my_levels(),
  public.practice_level_ok(text, text[], text[]), public.practice_tick(boolean) to service_role;

notify pgrst, 'reload schema';
