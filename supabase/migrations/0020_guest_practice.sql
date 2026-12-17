-- =====================================================================
-- 0020: Visitors without an account: guest practice and guest worksheets,
--       plus answer-key worksheets for staff.
-- Run once in the Supabase SQL Editor after 0001-0019. Safe to run again.
--
-- Guests (not logged in) get exactly four functions and nothing else:
--   guest_catalog    topics and papers with question COUNTS only
--   guest_questions  up to 20 questions per call, WITHOUT answers or mark schemes
--   guest_check      checks ONE multiple choice answer, then shows that one key
--   guest_scheme     the mark scheme of ONE written question
-- Every guest call is counted per visitor (hashed IP address, the address
-- itself is never stored) and in total per day, with limits in
-- portal_settings 'guest'. Nothing a guest does is saved.
-- Questions that are in a test still running (or a new test not yet set)
-- never reach guests, nor do their reprints in other papers.
-- Answer keys for whole worksheets are for staff only (worksheet_questions).
-- =====================================================================

-- ---------- Settings (admin can change these in the table editor) ----------
insert into public.portal_settings (key, value) values ('guest', jsonb_build_object(
  'open', true,               -- false = switch guest practice and guest worksheets off
  'per_call', 20,             -- most questions one call can return
  'sets_ip_hour', 30,  'sets_ip_day', 120,  'sets_all_day', 6000,      -- question lists served
  'checks_ip_hour', 200, 'checks_ip_day', 600, 'checks_all_day', 30000, -- MCQ answers checked
  'schemes_ip_hour', 40, 'schemes_ip_day', 120, 'schemes_all_day', 3000, -- written mark schemes shown
  'views_ip_hour', 120, 'views_ip_day', 600, 'views_all_day', 20000))  -- topic lists loaded
on conflict (key) do nothing;

-- Usage counters: one row per visitor hash, kind and hour. '*' = everyone.
create table if not exists public.guest_usage (
  bucket  text not null,
  kind    text not null,
  hour    timestamptz not null,
  n       int not null default 0,
  primary key (bucket, kind, hour)
);
create index if not exists guest_usage_hour_idx on public.guest_usage (hour);
alter table public.guest_usage enable row level security;
revoke all on public.guest_usage from anon, authenticated;
grant all on public.guest_usage to service_role;

-- Hash of the caller's IP address (Supabase puts the real one in cf-connecting-ip).
create or replace function public.guest_bucket()
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_headers jsonb; v_ip text;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then v_headers := null;
  end;
  v_ip := coalesce(nullif(v_headers ->> 'cf-connecting-ip', ''), nullif(split_part(v_headers ->> 'x-forwarded-for', ',', 1), ''), 'unknown');
  return md5(trim(v_ip) || '|pp-guest-0019');
end $$;

-- Counts p_n uses of p_kind ('sets', 'checks', 'schemes', 'views')
-- or raises a friendly error when a limit is reached.
create or replace function public.guest_take(p_kind text, p_n int default 1)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s jsonb := coalesce((select value from public.portal_settings where key = 'guest'), '{}'::jsonb);
  v_b text := public.guest_bucket();
  v_hour timestamptz := date_trunc('hour', now());
  v_h int; v_d int; v_all int;
begin
  if coalesce((s ->> 'open')::boolean, true) = false then
    raise exception 'Practice without an account is switched off right now. Please log in.';
  end if;
  if p_kind not in ('sets', 'checks', 'schemes', 'views') then raise exception 'Bad kind'; end if;
  select coalesce(sum(n) filter (where hour = v_hour), 0), coalesce(sum(n), 0) into v_h, v_d
    from public.guest_usage where bucket = v_b and kind = p_kind and hour > now() - interval '24 hours';
  select coalesce(sum(n), 0) into v_all
    from public.guest_usage where bucket = '*' and kind = p_kind and hour > now() - interval '24 hours';
  if v_all + p_n > coalesce((s ->> (p_kind || '_all_day'))::int, 1000) then
    raise exception 'Guest practice is very busy today. Please log in, or try again tomorrow.';
  end if;
  if v_d + p_n > coalesce((s ->> (p_kind || '_ip_day'))::int, 100) then
    raise exception 'You have reached today''s limit for practice without an account. Log in (or sign up free) to keep going.';
  end if;
  if v_h + p_n > coalesce((s ->> (p_kind || '_ip_hour'))::int, 20) then
    raise exception 'That is a lot of practice! Please wait a little while, or log in to keep going.';
  end if;
  insert into public.guest_usage as u (bucket, kind, hour, n) values (v_b, p_kind, v_hour, p_n), ('*', p_kind, v_hour, p_n)
  on conflict (bucket, kind, hour) do update set n = u.n + excluded.n;
  if random() < 0.02 then delete from public.guest_usage where hour < now() - interval '3 days'; end if;
end $$;

-- Reprint groups (questions.dup_key) that guests must not see: in a test with
-- an assignment that is still open (or closed less than a day ago), in a test
-- someone is taking right now, or in a test made in the last 60 days that has
-- not been set yet.
create or replace function public.guest_locked_keys()
returns table (dup_key text) language sql stable security definer set search_path = '' as $$
  select distinct q.dup_key
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    join public.tests t on t.id = tq.test_id
   where exists (select 1 from public.assignments a where a.test_id = t.id and (a.due_at is null or a.due_at > now() - interval '1 day'))
      or exists (select 1 from public.attempts at where at.test_id = t.id and at.status = 'in_progress')
      or (not exists (select 1 from public.assignments a where a.test_id = t.id) and t.created_at > now() - interval '60 days')
$$;

create or replace function public.guest_question_locked(p_question uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.questions q join public.guest_locked_keys() k on k.dup_key = q.dup_key where q.id = p_question)
$$;

-- ---------- Guest: what can be practised ----------------------------------
-- Counts only. No question text, no answers.
create or replace function public.guest_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.guest_take('views');
  with locked as (select dup_key from public.guest_locked_keys()),
  qs as (
    select distinct on (q.dup_key, q.type) q.id, q.type, q.chapter_code, q.paper_id
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
       and not exists (select 1 from locked l where l.dup_key = q.dup_key)
     order by q.dup_key, q.type, p.year desc nulls last, p.code desc)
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
                        from qs where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
    'per_call', coalesce((select (value ->> 'per_call')::int from public.portal_settings where key = 'guest'), 20))
  into v;
  return v;
end $$;

-- ---------- Guest: a short list of questions, no answers ---------------------
-- p_kind 'mcq' | 'written'; p_exclude = ids already seen this visit (so "new"
-- questions come next). Random order unless p_order = 'paper'.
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
           where q0.is_active
             and (case when p_kind = 'mcq' then q0.type = 'mcq' and q0.answer is not null else q0.type <> 'mcq' end)
           order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
    where public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
      and (coalesce(cardinality(p_chapters), 0) = 0 or q.chapter_code = any (p_chapters))
      and (coalesce(cardinality(p_papers), 0) = 0 or p.code = any (p_papers))
      and (coalesce(cardinality(p_years), 0) = 0 or p.year = any (p_years))
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (coalesce(cardinality(p_exclude), 0) = 0 or q.id <> all (p_exclude))
      and not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key)
  ) x
  where x.rn <= v_lim;
  return v;
end $$;

-- ---------- Guest: check one MCQ answer -------------------------------------
create or replace function public.guest_check(p_question uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.questions%rowtype;
begin
  if p_choice is null or length(p_choice) > 3 then raise exception 'Pick an answer'; end if;
  select * into q from public.questions where id = p_question and is_active and type = 'mcq' and answer is not null;
  if not found or public.guest_question_locked(q.id) then raise exception 'Question not found'; end if;
  if not exists (select 1 from jsonb_array_elements(q.options) o where o ->> 'label' = upper(trim(p_choice))) then
    raise exception 'Pick one of the answers';
  end if;
  perform public.guest_take('checks');
  return jsonb_build_object('correct', upper(trim(p_choice)) = upper(trim(q.answer)), 'answer', q.answer, 'explanation', q.explanation);
end $$;

-- ---------- Guest: mark scheme of one written question ----------------------
create or replace function public.guest_scheme(p_question uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.questions%rowtype;
begin
  select * into q from public.questions where id = p_question and is_active and type <> 'mcq';
  if not found or public.guest_question_locked(q.id) then raise exception 'Question not found'; end if;
  perform public.guest_take('schemes');
  return jsonb_build_object('mark_scheme', q.mark_scheme, 'explanation', q.explanation, 'marks', q.marks);
end $$;

-- ---------- Staff: worksheet with answer key ----------------------------------
-- Same filters as practice; returns full questions (answers + mark schemes).
-- p_kind 'mcq' | 'written' | 'mix'.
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
             where q0.is_active
               and (p_kind = 'mix' or (case when p_kind = 'mcq' then q0.type = 'mcq' else q0.type <> 'mcq' end))
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
      where public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
        and (coalesce(cardinality(p_chapters), 0) = 0 or q.chapter_code = any (p_chapters))
        and (coalesce(cardinality(p_papers), 0) = 0 or p.code = any (p_papers))
        and (coalesce(cardinality(p_years), 0) = 0 or p.year = any (p_years))
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (coalesce(cardinality(p_exclude), 0) = 0 or q.id <> all (p_exclude))
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 20), 1), 100)
  ), '[]'::jsonb);
end $$;

-- Topic list for staff worksheets (all levels, counts include questions in tests).
create or replace function public.worksheet_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Staff only'; end if;
  return (
    with qs as (
      select distinct on (q.dup_key, q.type) q.id, q.type, q.chapter_code, q.paper_id
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
       order by q.dup_key, q.type, p.year desc nulls last, p.code desc)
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
                          from qs where qs.paper_id = p.id) x on x.mcq + x.written > 0), '[]'::jsonb),
      'per_call', 100));
end $$;

-- ---------- Grants -------------------------------------------------------------
revoke execute on function public.guest_bucket(), public.guest_take(text, int), public.guest_locked_keys(),
  public.guest_question_locked(uuid), public.guest_catalog(text[]),
  public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.guest_check(uuid, text), public.guest_scheme(uuid),
  public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.worksheet_catalog(text[])
  from public, anon, authenticated;
-- Guests (and logged-in users, e.g. students making a question-only worksheet).
grant execute on function public.guest_catalog(text[]),
  public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.guest_check(uuid, text), public.guest_scheme(uuid) to anon, authenticated;
-- Staff worksheets (the functions check is_staff themselves).
grant execute on function public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.worksheet_catalog(text[]) to authenticated;
grant execute on function public.guest_bucket(), public.guest_take(text, int), public.guest_locked_keys(),
  public.guest_question_locked(uuid), public.guest_catalog(text[]),
  public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.guest_check(uuid, text), public.guest_scheme(uuid),
  public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]),
  public.worksheet_catalog(text[]) to service_role;
-- practice_level_ok (from 0018) is used inside these functions; they run as
-- their owner, so anon still needs no direct access to it.

notify pgrst, 'reload schema';
