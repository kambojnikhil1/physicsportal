-- =====================================================================
-- 0023: Teacher and student accounts for everyone, kept apart from BW.
--
--   * People can now sign up as a STUDENT or as a TEACHER.
--   * A teacher who signs up is an independent user. In the database the
--     account has the same rights as a student (role 'student') plus the mark
--     kind = 'teacher'. So it can never see other people, tests, results,
--     the question bank pages or any staff page. It only gets its own
--     profile, its own progress, and the question paper maker.
--   * Staff (role 'teacher' or 'admin') are still made only by the admin.
--   * General students and teachers can open every published course that is
--     open to General, for all classes, not only one level.
--   * Only the admin puts students in BW classes: approving a join request
--     for a BW class and making its join code are now for the admin only.
--   * Question paper maker: paper_catalog and paper_questions. Questions in a
--     test that is still running never reach teachers who signed up, and
--     there is a daily limit (portal_settings 'papers').
--
-- Run once in the Supabase SQL Editor after 0001-0022. Safe to run again.
-- Then deploy the new code of the "public-signup" Edge Function.
-- =====================================================================

-- ---------- 1. Kind of account ----------------------------------------
alter table public.profiles add column if not exists kind text not null default 'student';
alter table public.profiles drop constraint if exists profiles_kind_check;
alter table public.profiles add constraint profiles_kind_check check (kind in ('student', 'teacher'));
grant select (kind) on public.profiles to authenticated;
-- Only the admin can change a profile (policy profiles_admin_update, 0001).

-- Signed up as a teacher (not staff).
create or replace function public.is_general_teacher()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and is_active and role = 'student' and kind = 'teacher')
$$;

-- Independent user: signed up on their own (or in a General class) and not in a BW class.
create or replace function public.is_general_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.is_active and p.role = 'student'
       and not ('bw' = any (public.student_cohorts(p.id)))
       and (p.kind = 'teacher' or p.self_signup or 'general' = any (public.student_cohorts(p.id))))
$$;

-- ---------- 2. Courses: General users see all levels --------------------
create or replace function public.can_view_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff()
    or exists (
      select 1 from public.courses c
      join public.batches b on b.level = any (c.levels) and b.cohort = any (c.cohorts) and not b.archived
      join public.batch_students s on s.batch_id = b.id and s.student_id = auth.uid()
      where c.id = p_course and c.published)
    or (exists (select 1 from public.courses c where c.id = p_course and c.published and 'general' = any (c.cohorts))
        and public.is_general_user())
$$;

-- Notices to "All General students" also reach General students without a class.
create or replace function public.announcement_for_me(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.announcements a where a.id = p_ann
         and (a.audience = 'everyone'
              or (a.audience in ('bw', 'general') and a.audience = any (public.student_cohorts(auth.uid())))
              or (a.audience = 'general' and public.is_general_user() and not public.is_general_teacher())))
      or exists (
        select 1 from public.announcement_targets t
        where t.announcement_id = p_ann
          and (t.student_id = auth.uid()
               or exists (select 1 from public.batch_students s where s.batch_id = t.batch_id and s.student_id = auth.uid())))
$$;

-- Photos of written work: General students without a class too (same daily limit).
create or replace function public.can_upload_task_file()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or (
    (exists (select 1 from public.batch_students s join public.batches b on b.id = s.batch_id
              where s.student_id = auth.uid() and not b.archived)
     or (public.is_general_user() and not public.is_general_teacher()))
    and (select count(*) from storage.objects o
          where o.bucket_id = 'task-uploads' and o.owner_id = auth.uid()::text
            and o.created_at > now() - interval '1 day') < 60)
$$;

-- ---------- 3. Only the admin adds students to BW -----------------------
create or replace function public.trg_batch_student_not_teacher()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = new.student_id and kind = 'teacher') then
    raise exception 'This is a teacher account. It cannot be put in a class.';
  end if;
  return new;
end $$;
drop trigger if exists batch_student_not_teacher on public.batch_students;
create trigger batch_student_not_teacher before insert or update on public.batch_students
  for each row execute function public.trg_batch_student_not_teacher();

create or replace function public.set_join_code(p_batch uuid, p_on boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_batch(p_batch)
                                and public.batch_cohort(p_batch) = 'general')) then
    raise exception 'Only the admin can change the join code of this class.';
  end if;
  v := case when p_on then public.new_join_code() end;
  update public.batches set join_code = v where id = p_batch;
  return v;
end $$;

create or replace function public.request_class_join(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'student' or public.is_general_teacher() then
    raise exception 'Only students join classes with a code.';
  end if;
  if (select count(*) from public.class_join_requests where student_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have asked to join several classes today. Please wait for an answer.';
  end if;
  return public.file_join_request(auth.uid(), p_code);
end $$;

-- As in 0017, but a BW request is decided by the admin only.
create or replace function public.decide_join_request(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.class_join_requests; v_cohort text;
begin
  select * into r from public.class_join_requests where id = p_id for update;
  if r.id is null or r.status <> 'pending' then raise exception 'That request was already handled.'; end if;
  v_cohort := public.batch_cohort(r.batch_id);
  if not (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_batch(r.batch_id) and v_cohort = 'general')) then
    raise exception 'Only the admin can add students to this class.';
  end if;
  update public.class_join_requests set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_approve then
    delete from public.batch_students s using public.batches b
     where s.batch_id = b.id and s.student_id = r.student_id and b.cohort <> v_cohort;
    insert into public.batch_students (batch_id, student_id) values (r.batch_id, r.student_id) on conflict do nothing;
    perform public.log_activity(r.student_id, 'joined_class', jsonb_build_object('batch_id', r.batch_id));
  elsif not exists (select 1 from public.batch_students where student_id = r.student_id)
        and exists (select 1 from public.profiles where id = r.student_id and self_signup) then
    insert into public.batch_students (batch_id, student_id)
    select g.id, r.student_id from public.batches g
     where g.cohort = 'general' and g.signup_open and not g.archived
       and g.level = (select level from public.batches where id = r.batch_id)
     order by g.academic_year desc, g.created_at desc limit 1
    on conflict do nothing;
  end if;
end $$;

-- ---------- 4. Sign-up: student or teacher -----------------------------
-- p_kind is new; the old Edge Function (four values) keeps working.
-- p_level may be empty: "all classes" (no General class, still sees every course).
drop function if exists public.signup_finish(uuid, text, text, text);
create or replace function public.signup_finish(p_user uuid, p_ip_hash text, p_level text, p_code text, p_kind text default 'student')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := case when p_kind = 'teacher' then 'teacher' else 'student' end;
  v_level public.course_level := nullif(trim(p_level), '')::public.course_level;
  v_g public.batches;
begin
  -- The role is always 'student': nobody becomes staff by signing up.
  update public.profiles set self_signup = true, role = 'student', kind = v_kind where id = p_user;
  update public.signup_log set ok = true
   where id = (select max(id) from public.signup_log where ip_hash = p_ip_hash and not ok);
  perform public.log_activity(p_user, 'signed_up',
    jsonb_build_object('kind', v_kind, 'level', p_level, 'with_code', coalesce(p_code, '') <> ''));

  if v_kind = 'teacher' then return jsonb_build_object('status', 'teacher'); end if;
  if coalesce(trim(p_code), '') <> '' then return public.file_join_request(p_user, p_code); end if;
  if v_level is null then return jsonb_build_object('status', 'open'); end if;

  select * into v_g from public.batches
   where cohort = 'general' and signup_open and not archived and level = v_level
   order by academic_year desc, created_at desc limit 1;
  if v_g.id is null then return jsonb_build_object('status', 'open'); end if;
  insert into public.batch_students (batch_id, student_id) values (v_g.id, p_user) on conflict do nothing;
  return jsonb_build_object('status', 'joined', 'class', v_g.name);
end $$;

-- ---------- 5. Question paper maker -------------------------------------
insert into public.portal_settings (key, value) values ('papers', jsonb_build_object(
  'open', true,              -- false = teachers who signed up get no questions
  'answers', true,           -- false = they get questions without answers and mark schemes
  'questions_day', 500))     -- most questions one of them can load in a day
on conflict (key) do nothing;

-- One small row per teacher and day.
create table if not exists public.paper_usage (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  day      date not null default current_date,
  n        int not null default 0,
  primary key (user_id, day)
);
alter table public.paper_usage enable row level security;
revoke all on public.paper_usage from anon, authenticated;
grant all on public.paper_usage to service_role;
-- No policies: only the functions below touch it.

create or replace function public.paper_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_staff boolean := public.is_staff();
begin
  if not v_staff and not public.is_general_teacher() then raise exception 'Only teachers can use the question paper maker.'; end if;
  return (
    with locked as (select k.dup_key from public.guest_locked_keys() k where not v_staff),
    qs as (
      select distinct on (q.dup_key, q.type) q.id, q.type, q.chapter_code, q.paper_id
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
         and not exists (select 1 from locked l where l.dup_key = q.dup_key)
       order by q.dup_key, q.type, p.year desc nulls last, p.code desc)
    select jsonb_build_object(
      'chapters', coalesce((
        select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
                 'mcq', x.mcq, 'written', x.written) order by c.sort_order, c.code)
          from public.chapters c
          join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type <> 'mcq') written
                          from qs where qs.chapter_code = c.code) x on x.mcq + x.written > 0), '[]'::jsonb),
      'years', coalesce((select jsonb_agg(y order by y desc) from (
                 select distinct p.year y from qs join public.papers p on p.id = qs.paper_id where p.year is not null) z), '[]'::jsonb),
      'left', case when v_staff then null else greatest(0,
                 coalesce((select (value ->> 'questions_day')::int from public.portal_settings where key = 'papers'), 500)
                 - coalesce((select u.n from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date), 0)) end));
end $$;

-- Questions for a paper: filters, search in the question text, or p_ids.
create or replace function public.paper_questions(
  p_kind text default 'mix', p_levels text[] default null, p_chapters text[] default null, p_years int[] default null,
  p_difficulty int default null, p_search text default null, p_order text default 'random', p_seed text default '',
  p_limit int default 20, p_exclude uuid[] default null, p_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff boolean := public.is_staff();
  s jsonb := coalesce((select value from public.portal_settings where key = 'papers'), '{}'::jsonb);
  v_answers boolean := v_staff or coalesce((s ->> 'answers')::boolean, true);
  v_max int := case when v_staff then 100 else 60 end;
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), v_max);
  v_find text := nullif(trim(coalesce(p_search, '')), '');
  v_left int; v_n int; v jsonb;
begin
  if not v_staff and not public.is_general_teacher() then raise exception 'Only teachers can use the question paper maker.'; end if;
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
           where q0.is_active
             and (p_kind = 'mix' or (case when p_kind = 'mcq' then q0.type = 'mcq' else q0.type <> 'mcq' end))
             and (coalesce(cardinality(p_ids), 0) = 0 or q0.id = any (p_ids))
           order by q0.dup_key, q0.type, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
    where public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
      and (coalesce(cardinality(p_chapters), 0) = 0 or q.chapter_code = any (p_chapters))
      and (coalesce(cardinality(p_years), 0) = 0 or p.year = any (p_years))
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (v_find is null or q.stem ilike v_find or q.topic ilike v_find or p.code ilike v_find)
      and (coalesce(cardinality(p_exclude), 0) = 0 or q.id <> all (p_exclude))
      and (v_staff or not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key))
  ) x
  where x.rn <= v_lim;

  if not v_staff and v_n > 0 then
    update public.paper_usage set n = n + v_n where user_id = auth.uid() and day = current_date;
    delete from public.paper_usage where user_id = auth.uid() and day < current_date - 7;
  end if;
  return v;
end $$;

-- ---------- 6. Privileges ----------------------------------------------
revoke execute on function public.is_general_teacher(), public.is_general_user(), public.trg_batch_student_not_teacher(),
  public.signup_finish(uuid, text, text, text, text), public.paper_catalog(text[]),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.is_general_teacher(), public.is_general_user(), public.paper_catalog(text[]),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[]) to authenticated;
grant execute on function public.is_general_teacher(), public.is_general_user(), public.trg_batch_student_not_teacher(),
  public.signup_finish(uuid, text, text, text, text), public.paper_catalog(text[]),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[]) to service_role;

notify pgrst, 'reload schema';
