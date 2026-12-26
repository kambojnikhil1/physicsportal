-- =====================================================================
-- 0024: One kind of account, the "learner".
--
--   * No more student / teacher choice. Everyone who signs up is a learner and
--     can use everything: courses, simulators, practice, the question paper
--     maker (with answers) and class slides. Only the admin controls are kept back.
--   * Visitors without an account can use the question paper maker too:
--     20 questions at a time, no answers, counted with the other guest limits.
--   * "Brainworks" is the only special group. The admin can put ANY learner in
--     a Brainworks class (bw_add) and take them out again (bw_remove).
--   * bw_report: one small call that gives the whole Brainworks page
--     (tests, written work, course pages, simulator missions, last visit).
--     Practice scores are NOT in it: learners are told those stay private.
--
-- NOTHING IS DELETED. Every account, class, test, mark and progress row stays.
--   - profiles.kind (0023) stays in the table but nothing reads it any more.
--   - Old "General" classes stay; new sign-ups no longer go into them.
--   - Staff accounts (role 'teacher' or 'admin') keep working as before.
--
-- Run once in the Supabase SQL Editor after 0001-0023. Safe to run again.
-- Run it BEFORE the new website version goes live. (The old website keeps
-- working after it.) The public-signup Edge Function does not need a change.
-- =====================================================================

-- ---------- 1. A learner is any active account ---------------------------
create or replace function public.is_learner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and role = 'student')
$$;

-- Old "teacher" sign-ups can now be in a class like everyone else.
drop trigger if exists batch_student_not_teacher on public.batch_students;
drop function if exists public.trg_batch_student_not_teacher();

-- Every published course that is open to everyone, plus the courses of my class.
create or replace function public.can_view_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff()
    or (public.is_learner() and exists (
      select 1 from public.courses c
       where c.id = p_course and c.published
         and ('general' = any (c.cohorts)
              or exists (select 1 from public.batches b join public.batch_students s on s.batch_id = b.id
                          where s.student_id = auth.uid() and not b.archived
                            and b.level = any (c.levels) and b.cohort = any (c.cohorts)))))
$$;

-- Notices: "everyone", my class, me, "Brainworks", or "General" (= not in Brainworks).
create or replace function public.announcement_for_me(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.announcements a where a.id = p_ann
         and (a.audience = 'everyone'
              or (a.audience = 'bw' and 'bw' = any (public.student_cohorts(auth.uid())))
              or (a.audience = 'general' and public.is_learner() and not ('bw' = any (public.student_cohorts(auth.uid()))))))
      or exists (
        select 1 from public.announcement_targets t
        where t.announcement_id = p_ann
          and (t.student_id = auth.uid()
               or exists (select 1 from public.batch_students s where s.batch_id = t.batch_id and s.student_id = auth.uid())))
$$;

create or replace function public.can_upload_task_file()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or (public.is_learner()
    and (select count(*) from storage.objects o
          where o.bucket_id = 'task-uploads' and o.owner_id = auth.uid()::text
            and o.created_at > now() - interval '1 day') < 60)
$$;

create or replace function public.request_class_join(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_learner() then raise exception 'Only learners join classes with a code.'; end if;
  if (select count(*) from public.class_join_requests where student_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have asked to join several classes today. Please wait for an answer.';
  end if;
  return public.file_join_request(auth.uid(), p_code);
end $$;

-- As in 0023, without the General class after a "no".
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
  end if;
end $$;

-- ---------- 2. Sign-up: always a learner ----------------------------------
-- Same five values as before, so the Edge Function keeps working. p_level and
-- p_kind are ignored: every level is open to everyone.
create or replace function public.signup_finish(p_user uuid, p_ip_hash text, p_level text, p_code text, p_kind text default 'student')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- The role is always 'student': nobody becomes staff by signing up.
  update public.profiles set self_signup = true, role = 'student' where id = p_user;
  update public.signup_log set ok = true
   where id = (select max(id) from public.signup_log where ip_hash = p_ip_hash and not ok);
  perform public.log_activity(p_user, 'signed_up', jsonb_build_object('with_code', coalesce(p_code, '') <> ''));
  if coalesce(trim(p_code), '') <> '' then return public.file_join_request(p_user, p_code); end if;
  return jsonb_build_object('status', 'open');
end $$;

-- ---------- 3. Question paper maker for everyone ----------------------------
-- As in 0023, but every learner gets it, and visitors get it without answers.
create or replace function public.paper_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_staff boolean := public.is_staff();
begin
  if auth.uid() is null then perform public.guest_take('views'); end if;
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
      'per_call', case when auth.uid() is null then 20 else 60 end,
      'left', case when v_staff or auth.uid() is null then null else greatest(0,
                 coalesce((select (value ->> 'questions_day')::int from public.portal_settings where key = 'papers'), 500)
                 - coalesce((select u.n from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date), 0)) end));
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

  if not v_staff and not v_guest and v_n > 0 then
    update public.paper_usage set n = n + v_n where user_id = auth.uid() and day = current_date;
    delete from public.paper_usage where user_id = auth.uid() and day < current_date - 7;
  end if;
  return v;
end $$;

-- Nothing uses the old kinds of account any more.
drop function if exists public.is_general_teacher();
drop function if exists public.is_general_user();

-- ---------- 4. Brainworks -------------------------------------------------
-- Put learners in a Brainworks class. Leaves an old General class first,
-- because one learner is never in both.
create or replace function public.bw_add(p_batch uuid, p_students uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_n int;
begin
  if not public.is_admin() then raise exception 'Only the admin can add learners to Brainworks.'; end if;
  if public.batch_cohort(p_batch) is distinct from 'bw' then raise exception 'Choose a Brainworks class.'; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.profiles where id = any (p_students) and role = 'student';
  delete from public.batch_students s using public.batches b
   where s.batch_id = b.id and b.cohort = 'general' and s.student_id = any (v_ids);
  insert into public.batch_students (batch_id, student_id) select p_batch, x from unnest(v_ids) x on conflict do nothing;
  get diagnostics v_n = row_count;
  update public.class_join_requests set status = 'approved', decided_by = auth.uid(), decided_at = now()
   where batch_id = p_batch and student_id = any (v_ids) and status = 'pending';
  return v_n;
end $$;

-- Take a learner out of one class. Their account, tests and marks stay.
create or replace function public.bw_remove(p_batch uuid, p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change Brainworks classes.'; end if;
  if public.batch_cohort(p_batch) is distinct from 'bw' then raise exception 'Choose a Brainworks class.'; end if;
  delete from public.batch_students where batch_id = p_batch and student_id = p_student;
end $$;

-- One row per learner and class. p_from / p_to limit the dates (empty = always).
create or replace function public.bw_report(p_batch uuid default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  f timestamptz := coalesce(p_from::timestamptz, '-infinity');
  t timestamptz := coalesce((p_to + 1)::timestamptz, 'infinity');
begin
  if not public.is_admin() then raise exception 'Only the admin can see Brainworks reports.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'login', p.username, 'code', p.student_code, 'active', p.is_active,
        'batch', b.id, 'class', b.name, 'level', b.level,
        'tests', a.n, 'avg', a.avg, 'tests_list', a.list, 'set', st.n, 'missed', st.missed,
        'written', w.n, 'written_avg', w.avg, 'pages', g.n, 'missions', m.n,
        'last', greatest(a.last, w.last, g.last, m.last)) order by b.name, p.full_name)
      from public.batches b
      join public.batch_students s on s.batch_id = b.id
      join public.profiles p on p.id = s.student_id
      -- Each test counts once, with its best finished attempt.
      left join lateral (
        select count(*) n, round(avg(x.pct), 1) avg, max(x.at) last,
               jsonb_agg(jsonb_build_object('title', x.title, 'pct', x.pct, 'at', x.at) order by x.at desc) list
          from (select distinct on (k.assignment_id) te.title, round(100 * k.score / nullif(k.max_score, 0), 1) pct, coalesce(k.submitted_at, k.started_at) at
                  from public.attempts k join public.tests te on te.id = k.test_id
                 where k.student_id = p.id and k.status <> 'in_progress' and coalesce(k.submitted_at, k.started_at) >= f and coalesce(k.submitted_at, k.started_at) < t
                 order by k.assignment_id, k.score / nullif(k.max_score, 0) desc nulls last) x) a on true
      left join lateral (
        select count(*) n, count(*) filter (where z.due_at < now() and not exists (
                 select 1 from public.attempts k where k.assignment_id = z.id and k.student_id = p.id and k.status <> 'in_progress')) missed
          from public.assignments z
         where (z.batch_id = b.id or z.student_id = p.id) and z.open_at <= now() and z.open_at >= f and z.open_at < t) st on true
      left join lateral (
        select count(*) n, round(avg(100 * u.score / nullif(u.total, 0)) filter (where u.status = 'marked'), 1) avg, max(u.submitted_at) last
          from public.task_submissions u where u.student_id = p.id and u.status in ('submitted', 'marked') and u.submitted_at >= f and u.submitted_at < t) w on true
      left join lateral (
        select count(*) filter (where v.status = 'done') n, max(v.updated_at) last
          from public.page_progress v where v.student_id = p.id and v.updated_at >= f and v.updated_at < t) g on true
      left join lateral (
        select count(*) n, max(v.updated_at) last
          from public.sim_progress v where v.student_id = p.id and v.updated_at >= f and v.updated_at < t) m on true
     where b.cohort = 'bw' and not b.archived and (p_batch is null or b.id = p_batch)), '[]'::jsonb);
end $$;

-- ---------- 5. Privileges --------------------------------------------------
revoke execute on function public.is_learner(), public.bw_add(uuid, uuid[]), public.bw_remove(uuid, uuid), public.bw_report(uuid, date, date),
  public.signup_finish(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.is_learner(), public.bw_add(uuid, uuid[]), public.bw_remove(uuid, uuid), public.bw_report(uuid, date, date) to authenticated;
grant execute on function public.paper_catalog(text[]),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[]) to anon, authenticated;
grant execute on function public.is_learner(), public.signup_finish(uuid, text, text, text, text), public.paper_catalog(text[]),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[]) to service_role;

notify pgrst, 'reload schema';

-- Good to know: staff accounts that are left. If someone here only needs what a
-- learner has, change the role to Learner under Users in the portal.
select full_name, username, role, is_active from public.profiles where role <> 'student' order by role, full_name;
