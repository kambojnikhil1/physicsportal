-- =====================================================================
-- 0017: public sign-up, with BW and General classes kept apart.
--
--   * Every class (batch) now belongs to a group ("cohort"):
--       bw      = your school classes (all existing classes)
--       general = classes for people who sign up on their own
--     A student can never be in a BW class and a General class at once.
--   * Four General classes are made (Sec 3, Sec 4, AS, A Level). People
--     who sign up choose their level and land in the General class for it.
--   * Sign-up never puts anyone in a BW class and never makes staff.
--     To reach a BW class a student needs the class's join code AND a
--     teacher/admin must approve the request.
--   * Sign-up goes only through the "public-signup" Edge Function
--     (captcha + rate limits). Supabase's own "Allow new users to sign up"
--     stays OFF.
--   * Courses get "Who can see it: BW / General". Existing courses are
--     open to both (General students see every course for their level);
--     untick General on a course to keep it for BW only.
--   * Notices: "All BW students", "All General students" or "Everyone".
--   * Abuse limits: join-code guesses, requests, uploads per day.
--
-- Run once in the Supabase SQL Editor after 0001-0016. Safe to run again.
-- =====================================================================

-- ---------- 1. Classes: cohort, join code, sign-up class --------------
alter table public.batches add column if not exists cohort text not null default 'bw';
alter table public.batches drop constraint if exists batches_cohort_check;
alter table public.batches add constraint batches_cohort_check check (cohort in ('bw', 'general'));
-- Join code: students type it to ask to join (a teacher still approves).
alter table public.batches add column if not exists join_code text;
alter table public.batches drop constraint if exists batches_join_code_check;
alter table public.batches add constraint batches_join_code_check check (join_code is null or join_code ~ '^[A-Z0-9]{6,12}$');
create unique index if not exists batches_join_code_key on public.batches (join_code) where join_code is not null;
-- The General class new sign-ups of that level are put in.
alter table public.batches add column if not exists signup_open boolean not null default false;
alter table public.batches drop constraint if exists batches_signup_general_check;
alter table public.batches add constraint batches_signup_general_check check (not signup_open or cohort = 'general');

-- Profiles: who signed up on their own.
alter table public.profiles add column if not exists self_signup boolean not null default false;
grant select (self_signup) on public.profiles to authenticated;

-- General classes, one per level (only made if no General class of that level exists).
insert into public.batches (name, level, cohort, signup_open)
select v.name, v.level::public.course_level, 'general', true
  from (values ('General Sec 3', 'igcse1'), ('General Sec 4', 'igcse2'),
               ('General AS (Sec 5)', 'as'), ('General A Level (Sec 6)', 'a2')) v(name, level)
 where not exists (select 1 from public.batches b where b.cohort = 'general' and b.level = v.level::public.course_level)
on conflict (name, academic_year) do nothing;

create or replace function public.batch_cohort(p_batch uuid)
returns text language sql stable security definer set search_path = '' as $$
  select cohort from public.batches where id = p_batch
$$;

-- Cohorts of the classes a student is in (empty if none).
create or replace function public.student_cohorts(p_student uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.cohort), '{}')
    from public.batch_students s join public.batches b on b.id = s.batch_id
   where s.student_id = p_student
$$;

-- ---------- 2. Never mix: one cohort per student ----------------------
create or replace function public.trg_batch_student_one_cohort()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_cohort text := (select cohort from public.batches where id = new.batch_id);
begin
  if exists (select 1 from public.batch_students s join public.batches b on b.id = s.batch_id
              where s.student_id = new.student_id and b.cohort <> v_cohort) then
    raise exception 'This student is in a % class. Remove them from it first: BW and General students are kept apart.',
      case when v_cohort = 'bw' then 'General' else 'BW' end;
  end if;
  return new;
end $$;
drop trigger if exists batch_student_one_cohort on public.batch_students;
create trigger batch_student_one_cohort before insert or update on public.batch_students
  for each row execute function public.trg_batch_student_one_cohort();

-- A class with students cannot switch cohort (that would mix them).
create or replace function public.trg_batch_cohort_locked()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.cohort <> old.cohort and exists (select 1 from public.batch_students where batch_id = old.id) then
    raise exception 'Move the students out before changing this class between BW and General.';
  end if;
  return new;
end $$;
drop trigger if exists batch_cohort_locked on public.batches;
create trigger batch_cohort_locked before update of cohort on public.batches
  for each row execute function public.trg_batch_cohort_locked();

-- ---------- 3. Courses: which cohorts see them ------------------------
alter table public.courses add column if not exists cohorts text[];
update public.courses set cohorts = '{bw,general}' where cohorts is null;   -- existing: both groups
alter table public.courses alter column cohorts set default '{bw,general}';
alter table public.courses alter column cohorts set not null;
alter table public.courses drop constraint if exists courses_cohorts_check;
alter table public.courses add constraint courses_cohorts_check check (cohorts <@ array['bw', 'general']::text[]);

create or replace function public.can_view_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or exists (
    select 1 from public.courses c
    join public.batches b on b.level = any (c.levels) and b.cohort = any (c.cohorts) and not b.archived
    join public.batch_students s on s.batch_id = b.id and s.student_id = auth.uid()
    where c.id = p_course and c.published)
$$;

-- ---------- 4. Notices: BW / General / everyone -----------------------
alter table public.announcements drop constraint if exists announcements_audience_check;
-- Notices sent to "everyone" before this were for school students.
update public.announcements set audience = 'bw' where audience = 'everyone';
alter table public.announcements add constraint announcements_audience_check
  check (audience in ('everyone', 'bw', 'general', 'targets'));

create or replace function public.announcement_for_me(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.announcements a where a.id = p_ann
         and (a.audience = 'everyone'
              or (a.audience in ('bw', 'general') and a.audience = any (public.student_cohorts(auth.uid())))))
      or exists (
        select 1 from public.announcement_targets t
        where t.announcement_id = p_ann
          and (t.student_id = auth.uid()
               or exists (select 1 from public.batch_students s where s.batch_id = t.batch_id and s.student_id = auth.uid())))
$$;

-- Only the admin sends to a whole group (save_announcement checks 'everyone' itself).
create or replace function public.trg_announcement_group_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.audience <> 'targets' and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only the admin can post to a whole group of students.';
  end if;
  return new;
end $$;
drop trigger if exists announcement_group_admin on public.announcements;
create trigger announcement_group_admin before insert or update of audience on public.announcements
  for each row execute function public.trg_announcement_group_admin();

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_admin()
    or (public.my_role() = 'teacher' and (created_by = auth.uid() or audience <> 'targets' or public.announcement_reaches_my_students(id)))
    or (public.my_role() = 'student' and starts_at <= now() and (expires_at is null or expires_at > now())
        and public.announcement_for_me(id)));

-- ---------- 5. Join requests (join code + approval) --------------------
create table if not exists public.class_join_requests (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles (id) on delete cascade,
  batch_id    uuid not null references public.batches (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  note        text check (note is null or length(note) <= 300),
  created_at  timestamptz not null default now(),
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz
);
create unique index if not exists class_join_requests_one_pending
  on public.class_join_requests (student_id, batch_id) where status = 'pending';
create index if not exists class_join_requests_batch_idx on public.class_join_requests (batch_id, status);
alter table public.class_join_requests enable row level security;

drop policy if exists class_join_requests_select on public.class_join_requests;
create policy class_join_requests_select on public.class_join_requests for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or (public.my_role() = 'teacher' and public.teaches_batch(batch_id)));
-- Written only through the functions below.

-- Wrong join codes typed (to stop guessing).
create table if not exists public.join_code_tries (
  user_id     uuid not null,
  created_at  timestamptz not null default now()
);
create index if not exists join_code_tries_idx on public.join_code_tries (user_id, created_at desc);
alter table public.join_code_tries enable row level security;

-- Staff and students can see that someone signed up (staff need it for approvals).
-- The person asking is shown to the teacher even before they are in the class.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or role in ('admin', 'teacher') or public.can_view_student(id)
         or (public.is_staff() and exists (
               select 1 from public.class_join_requests r
                where r.student_id = profiles.id and r.status = 'pending'
                  and (public.is_admin() or public.teaches_batch(r.batch_id)))));

-- Make a code: 8 letters/digits without look-alikes (no 0/O, 1/I/L).
create or replace function public.new_join_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..8 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.batches where join_code = c);
  end loop;
  return c;
end $$;

-- Staff: make / replace / remove a class's join code.
create or replace function public.set_join_code(p_batch uuid, p_on boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_batch(p_batch))) then
    raise exception 'Only this class''s teachers can change its join code.';
  end if;
  v := case when p_on then public.new_join_code() end;
  update public.batches set join_code = v where id = p_batch;
  return v;
end $$;

-- Internal: file a request for a code (used by sign-up and by logged-in students).
create or replace function public.file_join_request(p_student uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_b public.batches;
begin
  if (select count(*) from public.join_code_tries where user_id = p_student and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many wrong codes today. Please try again tomorrow, or ask your teacher.';
  end if;
  select * into v_b from public.batches where join_code = v_code and v_code <> '' and not archived;
  if v_b.id is null then
    insert into public.join_code_tries (user_id) values (p_student);
    raise exception 'That join code was not recognised. Check it with your teacher.';
  end if;
  if exists (select 1 from public.batch_students where batch_id = v_b.id and student_id = p_student) then
    return jsonb_build_object('status', 'member', 'class', v_b.name);
  end if;
  insert into public.class_join_requests (student_id, batch_id) values (p_student, v_b.id)
    on conflict (student_id, batch_id) where status = 'pending' do nothing;
  return jsonb_build_object('status', 'pending', 'class', v_b.name);
end $$;

-- Logged-in student: "I have a join code".
create or replace function public.request_class_join(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'student' then raise exception 'Only students join classes with a code.'; end if;
  if (select count(*) from public.class_join_requests where student_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You have asked to join several classes today. Please wait for your teacher.';
  end if;
  return public.file_join_request(auth.uid(), p_code);
end $$;

-- Staff: approve or decline. Approving into a BW class takes the student out
-- of General classes (and the other way round), so the two never mix.
create or replace function public.decide_join_request(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.class_join_requests; v_cohort text;
begin
  select * into r from public.class_join_requests where id = p_id for update;
  if r.id is null or r.status <> 'pending' then raise exception 'That request was already handled.'; end if;
  if not (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_batch(r.batch_id))) then
    raise exception 'Only this class''s teachers can decide.';
  end if;
  update public.class_join_requests set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_approve then
    v_cohort := public.batch_cohort(r.batch_id);
    delete from public.batch_students s using public.batches b
     where s.batch_id = b.id and s.student_id = r.student_id and b.cohort <> v_cohort;
    insert into public.batch_students (batch_id, student_id) values (r.batch_id, r.student_id) on conflict do nothing;
    perform public.log_activity(r.student_id, 'joined_class', jsonb_build_object('batch_id', r.batch_id));
  elsif not exists (select 1 from public.batch_students where student_id = r.student_id)
        and exists (select 1 from public.profiles where id = r.student_id and self_signup) then
    -- Declined and in no class: put them in the General class for that level.
    insert into public.batch_students (batch_id, student_id)
    select g.id, r.student_id from public.batches g
     where g.cohort = 'general' and g.signup_open and not g.archived
       and g.level = (select level from public.batches where id = r.batch_id)
     order by g.academic_year desc, g.created_at desc limit 1
    on conflict do nothing;
  end if;
end $$;

-- ---------- 6. Sign-up (called only by the public-signup Edge Function) ----
insert into public.portal_settings (key, value)
values ('signup', '{"open": true, "per_ip_hour": 5, "per_ip_day": 15, "per_hour": 40, "per_day": 200}')
on conflict (key) do nothing;

create table if not exists public.signup_log (
  id          bigserial primary key,
  ip_hash     text not null,
  ok          boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists signup_log_ip_idx on public.signup_log (ip_hash, created_at desc);
create index if not exists signup_log_time_idx on public.signup_log (created_at desc);
alter table public.signup_log enable row level security;
-- No policies: only the service key (the Edge Function) touches it.

-- Is sign-up allowed for this visitor right now? Returns an error message or null.
-- p_with_code: a valid join code was given (school students at school share one
-- internet address, so the per-address limit is 4x higher for them).
create or replace function public.signup_check(p_ip_hash text, p_with_code boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare
  s jsonb := coalesce((select value from public.portal_settings where key = 'signup'), '{}');
  m int := case when p_with_code then 4 else 1 end;
begin
  if not coalesce((s->>'open')::boolean, false) then return 'Sign-up is closed right now.'; end if;
  insert into public.signup_log (ip_hash) values (p_ip_hash);
  if (select count(*) from public.signup_log where ip_hash = p_ip_hash and created_at > now() - interval '1 hour')
       > m * coalesce((s->>'per_ip_hour')::int, 5)
  or (select count(*) from public.signup_log where ip_hash = p_ip_hash and created_at > now() - interval '1 day')
       > m * coalesce((s->>'per_ip_day')::int, 15) then
    return 'Too many sign-ups from this internet connection. Please try again later.';
  end if;
  if (select count(*) from public.signup_log where ok and created_at > now() - interval '1 hour') >= coalesce((s->>'per_hour')::int, 40)
  or (select count(*) from public.signup_log where ok and created_at > now() - interval '1 day') >= coalesce((s->>'per_day')::int, 200) then
    return 'Lots of people are signing up right now. Please try again in an hour.';
  end if;
  return null;
end $$;

-- Is this join code real (no request filed)? Used before an account is made.
create or replace function public.join_code_class(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'level', level, 'cohort', cohort)
    from public.batches
   where join_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) and not archived
$$;

-- After the account is made: mark it, then put it in a General class or file
-- a join request. Never touches BW membership or the role.
create or replace function public.signup_finish(p_user uuid, p_ip_hash text, p_level text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_level public.course_level := p_level::public.course_level;
  v_g public.batches;
  v_req jsonb;
begin
  update public.profiles set self_signup = true, role = 'student' where id = p_user;
  update public.signup_log set ok = true
   where id = (select max(id) from public.signup_log where ip_hash = p_ip_hash and not ok);
  perform public.log_activity(p_user, 'signed_up', jsonb_build_object('level', p_level, 'with_code', coalesce(p_code, '') <> ''));

  if coalesce(trim(p_code), '') <> '' then
    v_req := public.file_join_request(p_user, p_code);
    return v_req;
  end if;

  select * into v_g from public.batches
   where cohort = 'general' and signup_open and not archived and level = v_level
   order by academic_year desc, created_at desc limit 1;
  if v_g.id is null then return jsonb_build_object('status', 'no_class'); end if;
  insert into public.batch_students (batch_id, student_id) values (v_g.id, p_user) on conflict do nothing;
  return jsonb_build_object('status', 'joined', 'class', v_g.name);
end $$;

-- Staff can see sign-up numbers (not addresses).
create or replace function public.signup_stats()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then jsonb_build_object(
    'last_hour', (select count(*) from public.signup_log where ok and created_at > now() - interval '1 hour'),
    'last_day', (select count(*) from public.signup_log where ok and created_at > now() - interval '1 day'),
    'blocked_day', (select count(*) from public.signup_log where not ok and created_at > now() - interval '1 day'),
    'total', (select count(*) from public.profiles where self_signup)) end
$$;

-- ---------- 7. Abuse limits for accounts anyone can now make -----------
-- Requests: at most 10 a day per student.
create or replace function public.trg_requests_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() and (select count(*) from public.requests
        where created_by = new.created_by and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent 10 requests today. Please wait until tomorrow.';
  end if;
  return new;
end $$;
drop trigger if exists requests_limit on public.requests;
create trigger requests_limit before insert on public.requests
  for each row execute function public.trg_requests_limit();

-- Uploads for written work: only students in a class (or staff), 60 files a day.
create or replace function public.can_upload_task_file()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or (
    exists (select 1 from public.batch_students s join public.batches b on b.id = s.batch_id
             where s.student_id = auth.uid() and not b.archived)
    and (select count(*) from storage.objects o
          where o.bucket_id = 'task-uploads' and o.owner_id = auth.uid()::text
            and o.created_at > now() - interval '1 day') < 60)
$$;
drop policy if exists "task uploads insert" on storage.objects;
create policy "task uploads insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'task-uploads' and public.task_file_owner(name) = auth.uid() and public.can_upload_task_file());

-- ---------- 8. Privileges ---------------------------------------------
grant select on public.class_join_requests to authenticated;
grant all on public.class_join_requests, public.join_code_tries, public.signup_log to service_role;
revoke all on public.class_join_requests from anon;
revoke all on public.join_code_tries, public.signup_log from anon, authenticated;
grant usage, select on sequence public.signup_log_id_seq to service_role;

revoke execute on function public.batch_cohort(uuid), public.student_cohorts(uuid),
  public.trg_batch_student_one_cohort(), public.trg_batch_cohort_locked(), public.trg_announcement_group_admin(),
  public.new_join_code(), public.set_join_code(uuid, boolean), public.file_join_request(uuid, text),
  public.request_class_join(text), public.decide_join_request(uuid, boolean),
  public.signup_check(text, boolean), public.join_code_class(text), public.signup_finish(uuid, text, text, text),
  public.signup_stats(), public.trg_requests_limit(), public.can_upload_task_file()
  from public, anon;
-- Logged-in users
grant execute on function public.batch_cohort(uuid), public.student_cohorts(uuid), public.set_join_code(uuid, boolean),
  public.request_class_join(text), public.decide_join_request(uuid, boolean), public.signup_stats(),
  public.can_upload_task_file() to authenticated;
-- Internal or Edge-Function-only
revoke execute on function public.file_join_request(uuid, text), public.signup_check(text, boolean),
  public.join_code_class(text), public.signup_finish(uuid, text, text, text), public.new_join_code(),
  public.trg_batch_student_one_cohort(), public.trg_batch_cohort_locked(), public.trg_announcement_group_admin(),
  public.trg_requests_limit()
  from authenticated;
grant execute on all functions in schema public to service_role;

notify pgrst, 'reload schema';
