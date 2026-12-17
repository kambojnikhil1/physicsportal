-- =====================================================================
-- Physics Portal: Phase 1 schema
-- Accounts, roles, batches, question bank, tests, assignments,
-- attempts, comments, feedback/retest requests, activity log.
--
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Every table has Row Level Security on. Students can never write
-- scores, profiles or attempts directly: they go through the
-- security-definer functions at the bottom of this file.
-- =====================================================================

-- ---------- Types ----------------------------------------------------
create type public.user_role      as enum ('admin', 'teacher', 'student');
create type public.course_level   as enum ('igcse1', 'igcse2', 'as', 'a2');
create type public.question_type  as enum ('mcq', 'structured');
create type public.attempt_status as enum ('in_progress', 'submitted', 'marked');
create type public.request_kind   as enum ('retest', 'score_review', 'question', 'paper', 'marking', 'portal', 'other');
create type public.request_status as enum ('open', 'in_review', 'resolved', 'declined');

-- ---------- Generic helpers ------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Profiles (one per auth user) -----------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          public.user_role not null default 'student',
  full_name     text not null default '',
  username      text unique,
  email         text,
  student_code  text,                       -- roll number / admission no.
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------- Role helpers (security definer so RLS can call them) -----
create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid() and is_active), false)
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role in ('admin', 'teacher') from public.profiles where id = auth.uid() and is_active), false)
$$;

-- ---------- Batches (classes) ----------------------------------------
create table public.batches (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  level          public.course_level not null,
  academic_year  text not null default to_char(now(), 'YYYY'),
  archived       boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (name, academic_year)
);

create table public.batch_students (
  batch_id    uuid not null references public.batches (id) on delete cascade,
  student_id  uuid not null references public.profiles (id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (batch_id, student_id)
);
create index on public.batch_students (student_id);

create table public.batch_teachers (
  batch_id    uuid not null references public.batches (id) on delete cascade,
  teacher_id  uuid not null references public.profiles (id) on delete cascade,
  primary key (batch_id, teacher_id)
);
create index on public.batch_teachers (teacher_id);

create or replace function public.teaches_batch(p_batch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.batch_teachers where batch_id = p_batch and teacher_id = auth.uid())
$$;

create or replace function public.teaches_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.batch_teachers t
    join public.batch_students s on s.batch_id = t.batch_id
    where t.teacher_id = auth.uid() and s.student_id = p_student)
$$;

create or replace function public.in_batch(p_batch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.batch_students where batch_id = p_batch and student_id = auth.uid())
$$;

-- Can the current user see/act on this student? (admin: all, teacher: own batches, student: self)
create or replace function public.can_view_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_student = auth.uid() or public.is_admin()
      or (public.my_role() = 'teacher' and public.teaches_student(p_student))
$$;

create or replace function public.can_manage_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.my_role() = 'teacher' and public.teaches_student(p_student))
$$;

-- ---------- Syllabus & question bank ---------------------------------
create table public.chapters (
  code        text primary key,               -- e.g. P1 .. P25, A1 .. A25
  name        text not null,
  block       text,
  course      text not null default 'IGCSE',  -- 'IGCSE' | 'AS & A Level'
  levels      public.course_level[] not null default '{}', -- which classes teach it (editable)
  sort_order  int not null default 0
);

create table public.papers (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,          -- e.g. 0625/21/M/J/25 or a custom name
  title         text not null default '',
  syllabus_code text,
  paper_number  text,
  variant       text,
  year          int,
  session       text,
  level         public.course_level,
  total_marks   numeric,
  notes         text,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);

create table public.questions (
  id             uuid primary key default gen_random_uuid(),
  source_ref     text unique,                   -- id from the imported bank, e.g. 0625/21/M/J/25-2
  paper_id       uuid references public.papers (id) on delete set null,
  question_number int,
  type           public.question_type not null default 'mcq',
  stem           text not null,                 -- text with {{figure}}, {{f1}}, {{tbl:..}} and \( LaTeX \)
  answer_layout  text,                          -- printable answer-space markup (structured only)
  options        jsonb not null default '[]',   -- [{label, text}]
  answer         text,                          -- MCQ key, e.g. 'B'
  mark_scheme    jsonb not null default '[]',   -- [{part, marks, answer}]
  marks          numeric not null default 1,
  chapter_code   text references public.chapters (code) on update cascade on delete set null,
  topic          text,
  tags           text[] not null default '{}',
  difficulty     smallint check (difficulty between 1 and 3),  -- 1 easy, 2 medium, 3 hard
  level          public.course_level,           -- editable: igcse1/igcse2/as/a2
  images         jsonb not null default '[]',   -- [{path, placeholder, width, height}]
  explanation    text,
  is_active      boolean not null default true,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.questions (paper_id);
create index on public.questions (chapter_code);
create trigger questions_touch before update on public.questions
  for each row execute function public.touch_updated_at();

-- ---------- Tests, assignments, attempts -----------------------------
create table public.tests (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  description         text,
  level               public.course_level,
  time_limit_minutes  int check (time_limit_minutes is null or time_limit_minutes > 0),
  shuffle_questions   boolean not null default false,
  reveal_answers      text not null default 'after_due' check (reveal_answers in ('never', 'after_submit', 'after_due')),
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger tests_touch before update on public.tests
  for each row execute function public.touch_updated_at();

create table public.test_questions (
  test_id      uuid not null references public.tests (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete restrict,
  position     int not null default 0,
  marks        numeric,                          -- null = use question.marks
  primary key (test_id, question_id)
);

create table public.assignments (
  id            uuid primary key default gen_random_uuid(),
  test_id       uuid not null references public.tests (id) on delete cascade,
  batch_id      uuid references public.batches (id) on delete cascade,
  student_id    uuid references public.profiles (id) on delete cascade,
  open_at       timestamptz not null default now(),
  due_at        timestamptz,
  max_attempts  int not null default 1 check (max_attempts > 0),
  note          text,
  assigned_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  check ((batch_id is null) <> (student_id is null))   -- exactly one target
);
create index on public.assignments (batch_id);
create index on public.assignments (student_id);

create or replace function public.assigned_to_me(p_assignment uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assignments a
    where a.id = p_assignment
      and (a.student_id = auth.uid()
           or exists (select 1 from public.batch_students s where s.batch_id = a.batch_id and s.student_id = auth.uid())))
$$;

create or replace function public.test_assigned_to_me(p_test uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assignments a
    where a.test_id = p_test
      and (a.student_id = auth.uid()
           or exists (select 1 from public.batch_students s where s.batch_id = a.batch_id and s.student_id = auth.uid())))
$$;

create table public.attempts (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  test_id        uuid not null references public.tests (id) on delete cascade,
  student_id     uuid not null references public.profiles (id) on delete cascade,
  attempt_no     int not null default 1,
  status         public.attempt_status not null default 'in_progress',
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  answers        jsonb not null default '{}',   -- {question_id: "B" | "free text"}
  item_scores    jsonb not null default '{}',   -- {question_id: marks awarded}
  score          numeric,
  max_score      numeric,
  marked_by      uuid references public.profiles (id) on delete set null,
  marked_at      timestamptz,
  unique (assignment_id, student_id, attempt_no)
);
create index on public.attempts (student_id);
create index on public.attempts (test_id);

-- ---------- Comments, requests, activity ------------------------------
create table public.comments (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.profiles (id) on delete cascade,
  attempt_id          uuid references public.attempts (id) on delete cascade,
  author_id           uuid references public.profiles (id) on delete set null default auth.uid(),
  body                text not null check (length(trim(body)) > 0),
  visible_to_student  boolean not null default true,
  created_at          timestamptz not null default now()
);
create index on public.comments (student_id);

create table public.requests (
  id            uuid primary key default gen_random_uuid(),
  created_by    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  kind          public.request_kind not null,
  attempt_id    uuid references public.attempts (id) on delete set null,
  test_id       uuid references public.tests (id) on delete set null,
  question_id   uuid references public.questions (id) on delete set null,
  paper_id      uuid references public.papers (id) on delete set null,
  subject       text,
  message       text not null check (length(trim(message)) > 0),
  status        public.request_status not null default 'open',
  response      text,
  responded_by  uuid references public.profiles (id) on delete set null,
  responded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on public.requests (created_by);
create index on public.requests (status);
create trigger requests_touch before update on public.requests
  for each row execute function public.touch_updated_at();

create table public.activity_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete cascade,  -- whose history this is
  actor_id    uuid references public.profiles (id) on delete set null,  -- who did it
  action      text not null,
  details     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index on public.activity_log (user_id, created_at desc);

create or replace function public.log_activity(p_user uuid, p_action text, p_details jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_log (user_id, actor_id, action, details)
  values (p_user, auth.uid(), p_action, coalesce(p_details, '{}'))
$$;
revoke execute on function public.log_activity(uuid, text, jsonb) from public, anon, authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.batches         enable row level security;
alter table public.batch_students  enable row level security;
alter table public.batch_teachers  enable row level security;
alter table public.chapters        enable row level security;
alter table public.papers          enable row level security;
alter table public.questions       enable row level security;
alter table public.tests           enable row level security;
alter table public.test_questions  enable row level security;
alter table public.assignments     enable row level security;
alter table public.attempts        enable row level security;
alter table public.comments        enable row level security;
alter table public.requests        enable row level security;
alter table public.activity_log    enable row level security;

-- Nothing is readable without logging in.
revoke all on all tables in schema public from anon;

-- profiles: everyone sees themselves and staff names; staff see their students; only admins write.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or role in ('admin', 'teacher') or public.can_view_student(id));
create policy profiles_admin_insert on public.profiles for insert to authenticated with check (public.is_admin());
create policy profiles_admin_update on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy profiles_admin_delete on public.profiles for delete to authenticated using (public.is_admin() and id <> auth.uid());

-- batches
create policy batches_select on public.batches for select to authenticated
  using (public.is_admin() or public.teaches_batch(id) or public.in_batch(id));
create policy batches_admin_all on public.batches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy batch_students_select on public.batch_students for select to authenticated
  using (public.is_admin() or public.teaches_batch(batch_id) or student_id = auth.uid());
create policy batch_students_admin_all on public.batch_students for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy batch_teachers_select on public.batch_teachers for select to authenticated
  using (public.is_admin() or teacher_id = auth.uid());
create policy batch_teachers_admin_all on public.batch_teachers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- syllabus and papers: readable by everyone logged in; admin writes.
create policy chapters_select on public.chapters for select to authenticated using (true);
create policy chapters_admin_all on public.chapters for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy papers_select on public.papers for select to authenticated using (true);
create policy papers_admin_all on public.papers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- questions: staff only (students get questions WITHOUT answers through get_attempt_paper()).
create policy questions_staff_select on public.questions for select to authenticated using (public.is_staff());
create policy questions_admin_all on public.questions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- tests: staff read all; students read tests assigned to them; admin writes all, teachers write their own.
create policy tests_select on public.tests for select to authenticated
  using (public.is_staff() or public.test_assigned_to_me(id));
create policy tests_insert on public.tests for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid());
create policy tests_update on public.tests for update to authenticated
  using (public.is_admin() or (public.is_staff() and created_by = auth.uid()))
  with check (public.is_admin() or (public.is_staff() and created_by = auth.uid()));
create policy tests_delete on public.tests for delete to authenticated
  using (public.is_admin() or (public.is_staff() and created_by = auth.uid()));

create policy test_questions_select on public.test_questions for select to authenticated using (public.is_staff());
create policy test_questions_write on public.test_questions for all to authenticated
  using (public.is_admin() or exists (select 1 from public.tests t where t.id = test_id and t.created_by = auth.uid() and public.is_staff()))
  with check (public.is_admin() or exists (select 1 from public.tests t where t.id = test_id and t.created_by = auth.uid() and public.is_staff()));

-- assignments
create policy assignments_select on public.assignments for select to authenticated
  using (public.is_admin()
         or (public.my_role() = 'teacher' and (assigned_by = auth.uid() or public.teaches_batch(batch_id) or public.teaches_student(student_id)))
         or public.assigned_to_me(id));
create policy assignments_insert on public.assignments for insert to authenticated
  with check (assigned_by = auth.uid() and (public.is_admin()
         or (public.my_role() = 'teacher' and (public.teaches_batch(batch_id) or public.teaches_student(student_id)))));
create policy assignments_update on public.assignments for update to authenticated
  using (public.is_admin() or (public.is_staff() and assigned_by = auth.uid()))
  with check (public.is_admin() or (public.my_role() = 'teacher' and assigned_by = auth.uid()
         and (public.teaches_batch(batch_id) or public.teaches_student(student_id))));
create policy assignments_delete on public.assignments for delete to authenticated
  using (public.is_admin() or (public.is_staff() and assigned_by = auth.uid()));

-- attempts: students read their own; staff mark (update) their students' attempts; nobody but RPCs insert.
create policy attempts_select on public.attempts for select to authenticated using (public.can_view_student(student_id));
create policy attempts_staff_update on public.attempts for update to authenticated
  using (public.can_manage_student(student_id)) with check (public.can_manage_student(student_id));
create policy attempts_admin_delete on public.attempts for delete to authenticated using (public.is_admin());

-- comments
create policy comments_select on public.comments for select to authenticated
  using (public.can_manage_student(student_id) or (student_id = auth.uid() and visible_to_student));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.can_manage_student(student_id));
create policy comments_update on public.comments for update to authenticated
  using (public.is_admin() or (author_id = auth.uid() and public.is_staff()))
  with check (public.is_admin() or (author_id = auth.uid() and public.can_manage_student(student_id)));
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_admin() or (author_id = auth.uid() and public.is_staff()));

-- requests: anyone can file their own (open, no response); staff handle them.
create policy requests_select on public.requests for select to authenticated
  using (created_by = auth.uid() or public.can_manage_student(created_by)
         or (public.is_admin()));
create policy requests_insert on public.requests for insert to authenticated
  with check (created_by = auth.uid() and status = 'open' and response is null and responded_by is null);
create policy requests_staff_update on public.requests for update to authenticated
  using (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_student(created_by)))
  with check (public.is_admin() or (public.my_role() = 'teacher' and public.teaches_student(created_by)));
create policy requests_admin_delete on public.requests for delete to authenticated using (public.is_admin());

-- activity: you see your own; staff see their students'. Written only by triggers.
create policy activity_select on public.activity_log for select to authenticated using (public.can_view_student(user_id));

-- =====================================================================
-- Triggers: new users, activity history
-- =====================================================================

-- A profile is created for every new auth user. The role comes from
-- app_metadata, which only the service key (the admin-users function)
-- can set, so nobody can sign themselves up as an admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
begin
  v_role := case new.raw_app_meta_data ->> 'role'
              when 'admin' then 'admin'::public.user_role
              when 'teacher' then 'teacher'::public.user_role
              else 'student'::public.user_role end;
  insert into public.profiles (id, role, full_name, username, email)
  values (new.id, v_role,
          coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          nullif(new.raw_app_meta_data ->> 'username', ''),
          new.email)
  on conflict (id) do nothing;
  insert into public.activity_log (user_id, actor_id, action) values (new.id, auth.uid(), 'account_created');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.trg_attempt_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select title into v_title from public.tests where id = new.test_id;
  if tg_op = 'INSERT' then
    perform public.log_activity(new.student_id, 'test_started', jsonb_build_object('attempt_id', new.id, 'test', v_title));
  elsif new.status is distinct from old.status and new.status = 'submitted' then
    perform public.log_activity(new.student_id, 'test_submitted', jsonb_build_object('attempt_id', new.id, 'test', v_title, 'score', new.score, 'max', new.max_score));
  elsif new.status = 'marked' and (old.status is distinct from 'marked' or new.score is distinct from old.score) then
    perform public.log_activity(new.student_id, 'test_marked', jsonb_build_object('attempt_id', new.id, 'test', v_title, 'score', new.score, 'max', new.max_score));
  end if;
  return new;
end $$;
create trigger attempts_activity after insert or update on public.attempts
  for each row execute function public.trg_attempt_activity();

create or replace function public.trg_comment_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.visible_to_student then
    perform public.log_activity(new.student_id, 'comment_added', jsonb_build_object('comment_id', new.id, 'attempt_id', new.attempt_id));
  end if;
  return new;
end $$;
create trigger comments_activity after insert on public.comments
  for each row execute function public.trg_comment_activity();

create or replace function public.trg_request_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.created_by, 'request_created', jsonb_build_object('request_id', new.id, 'kind', new.kind));
  elsif new.status is distinct from old.status or new.response is distinct from old.response then
    perform public.log_activity(new.created_by, 'request_updated', jsonb_build_object('request_id', new.id, 'kind', new.kind, 'status', new.status));
  end if;
  return new;
end $$;
create trigger requests_activity after insert or update on public.requests
  for each row execute function public.trg_request_activity();

create or replace function public.trg_assignment_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select title into v_title from public.tests where id = new.test_id;
  if new.student_id is not null then
    perform public.log_activity(new.student_id, 'test_assigned', jsonb_build_object('assignment_id', new.id, 'test', v_title, 'due_at', new.due_at));
  else
    insert into public.activity_log (user_id, actor_id, action, details)
    select s.student_id, auth.uid(), 'test_assigned', jsonb_build_object('assignment_id', new.id, 'test', v_title, 'due_at', new.due_at)
    from public.batch_students s where s.batch_id = new.batch_id;
  end if;
  return new;
end $$;
create trigger assignments_activity after insert on public.assignments
  for each row execute function public.trg_assignment_activity();

-- Request responses are stamped with who answered and when.
create or replace function public.trg_request_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.response is distinct from old.response or new.status is distinct from old.status then
    new.responded_by := auth.uid();
    new.responded_at := now();
  end if;
  -- the original request text cannot be changed by staff
  new.created_by := old.created_by;
  new.message := old.message;
  new.kind := old.kind;
  return new;
end $$;
create trigger requests_stamp before update on public.requests
  for each row execute function public.trg_request_stamp();

-- Marking stamps who marked and recomputes the total from item scores.
create or replace function public.trg_attempt_mark_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.item_scores is distinct from old.item_scores then
    select coalesce(sum((v)::numeric), 0) into new.score from jsonb_each_text(new.item_scores) as e(k, v) where v ~ '^-?[0-9.]+$';
  end if;
  if new.status = 'marked' and (old.status is distinct from 'marked' or new.score is distinct from old.score) and auth.uid() is not null
     and auth.uid() <> new.student_id then
    new.marked_by := auth.uid();
    new.marked_at := now();
  end if;
  -- identity columns are fixed
  new.student_id := old.student_id;
  new.assignment_id := old.assignment_id;
  new.test_id := old.test_id;
  new.answers := case when auth.uid() = old.student_id then new.answers else old.answers end;
  return new;
end $$;
create trigger attempts_mark_stamp before update on public.attempts
  for each row execute function public.trg_attempt_mark_stamp();

-- =====================================================================
-- Student-facing functions (the only way students touch attempts)
-- =====================================================================

-- Start (or resume) an attempt on an assignment.
create or replace function public.start_attempt(p_assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments%rowtype;
  v_existing uuid;
  v_count int;
  v_max numeric;
  v_id uuid;
begin
  if auth.uid() is null or public.my_role() <> 'student' then
    raise exception 'Only students can take tests';
  end if;
  if not public.assigned_to_me(p_assignment) then
    raise exception 'This test is not assigned to you';
  end if;
  select * into a from public.assignments where id = p_assignment;
  if a.open_at > now() then raise exception 'This test has not opened yet'; end if;
  if a.due_at is not null and a.due_at < now() then raise exception 'The deadline for this test has passed'; end if;

  select id into v_existing from public.attempts
   where assignment_id = p_assignment and student_id = auth.uid() and status = 'in_progress'
   order by attempt_no desc limit 1;
  if v_existing is not null then return v_existing; end if;

  select count(*) into v_count from public.attempts where assignment_id = p_assignment and student_id = auth.uid();
  if v_count >= a.max_attempts then raise exception 'You have used all your attempts for this test'; end if;

  select coalesce(sum(coalesce(tq.marks, q.marks)), 0) into v_max
    from public.test_questions tq join public.questions q on q.id = tq.question_id
   where tq.test_id = a.test_id;

  insert into public.attempts (assignment_id, test_id, student_id, attempt_no, max_score)
  values (p_assignment, a.test_id, auth.uid(), v_count + 1, v_max)
  returning id into v_id;
  return v_id;
end $$;

-- Whether answers may be shown for an attempt.
create or replace function public.answers_revealed(p_attempt uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when public.is_staff() then true
    when at.status = 'in_progress' then false
    when t.reveal_answers = 'after_submit' then true
    when t.reveal_answers = 'after_due' then (a.due_at is null or a.due_at < now())
    else false end
  from public.attempts at
  join public.tests t on t.id = at.test_id
  join public.assignments a on a.id = at.assignment_id
  where at.id = p_attempt
$$;

-- The paper for an attempt. Answers and mark schemes are only included once revealed.
create or replace function public.get_attempt_paper(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_reveal boolean;
  v_deadline timestamptz;
  v_result jsonb;
begin
  select * into at from public.attempts where id = p_attempt;
  if not found or not public.can_view_student(at.student_id) then
    raise exception 'Attempt not found';
  end if;
  v_reveal := public.answers_revealed(p_attempt);

  select case when t.time_limit_minutes is null then a.due_at
              else least(coalesce(a.due_at, 'infinity'::timestamptz), at.started_at + make_interval(mins => t.time_limit_minutes)) end
    into v_deadline
    from public.tests t join public.assignments a on a.id = at.assignment_id where t.id = at.test_id;

  select jsonb_build_object(
    'attempt', jsonb_build_object('id', at.id, 'status', at.status, 'started_at', at.started_at,
                                  'submitted_at', at.submitted_at, 'answers', at.answers,
                                  'item_scores', case when at.status = 'marked' or v_reveal then at.item_scores else '{}'::jsonb end,
                                  'score', at.score, 'max_score', at.max_score, 'attempt_no', at.attempt_no,
                                  'deadline', v_deadline),
    'test', jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description,
                               'time_limit_minutes', t.time_limit_minutes),
    'revealed', v_reveal,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options,
               'images', q.images, 'marks', coalesce(tq.marks, q.marks),
               'chapter_code', q.chapter_code,
               'answer', case when v_reveal then q.answer end,
               'mark_scheme', case when v_reveal then q.mark_scheme end,
               'explanation', case when v_reveal then q.explanation end)
             order by case when t.shuffle_questions then md5(at.id::text || q.id::text) else lpad(tq.position::text, 8, '0') end)
        from public.test_questions tq join public.questions q on q.id = tq.question_id
       where tq.test_id = t.id), '[]'::jsonb))
  into v_result
  from public.tests t where t.id = at.test_id;
  return v_result;
end $$;

-- Autosave answers while the attempt is open.
create or replace function public.save_attempt_answers(p_attempt uuid, p_answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.attempts set answers = coalesce(p_answers, '{}')
   where id = p_attempt and student_id = auth.uid() and status = 'in_progress';
  if not found then raise exception 'This attempt is closed'; end if;
end $$;

-- Submit: MCQs are marked automatically on the server; structured
-- questions wait for a teacher to mark them.
create or replace function public.submit_attempt(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_limit int;
  v_due timestamptz;
  v_scores jsonb := '{}';
  v_needs_marking boolean := false;
  v_total numeric := 0;
  r record;
begin
  select * into at from public.attempts where id = p_attempt and student_id = auth.uid() for update;
  if not found then raise exception 'Attempt not found'; end if;
  if at.status <> 'in_progress' then raise exception 'This attempt was already submitted'; end if;

  select t.time_limit_minutes, a.due_at into v_limit, v_due
    from public.tests t join public.assignments a on a.id = at.assignment_id where t.id = at.test_id;
  -- 2 minute grace for slow connections
  if v_limit is not null and now() > at.started_at + make_interval(mins => v_limit + 2) then
    p_answers := at.answers;  -- too late: keep only what was autosaved in time
  end if;
  if v_due is not null and now() > v_due + interval '2 minutes' then
    p_answers := at.answers;
  end if;
  p_answers := coalesce(p_answers, '{}');

  for r in
    select q.id, q.type, q.answer, coalesce(tq.marks, q.marks) as marks
      from public.test_questions tq join public.questions q on q.id = tq.question_id
     where tq.test_id = at.test_id
  loop
    if r.type = 'mcq' and r.answer is not null then
      if upper(trim(coalesce(p_answers ->> r.id::text, ''))) = upper(trim(r.answer)) then
        v_scores := v_scores || jsonb_build_object(r.id::text, r.marks);
        v_total := v_total + r.marks;
      else
        v_scores := v_scores || jsonb_build_object(r.id::text, 0);
      end if;
    else
      v_needs_marking := true;
    end if;
  end loop;

  update public.attempts
     set answers = p_answers,
         item_scores = v_scores,
         score = v_total,
         status = case when v_needs_marking then 'submitted'::public.attempt_status else 'marked'::public.attempt_status end,
         submitted_at = now()
   where id = p_attempt;

  return jsonb_build_object('score', v_total, 'max_score', at.max_score, 'needs_marking', v_needs_marking);
end $$;

grant execute on function public.start_attempt(uuid), public.get_attempt_paper(uuid),
  public.save_attempt_answers(uuid, jsonb), public.submit_attempt(uuid, jsonb),
  public.answers_revealed(uuid) to authenticated;
revoke execute on function public.start_attempt(uuid), public.get_attempt_paper(uuid),
  public.save_attempt_answers(uuid, jsonb), public.submit_attempt(uuid, jsonb),
  public.answers_revealed(uuid) from anon;

-- Staff overview of every student's assignments (one row per student per assignment).
create or replace view public.assignment_roster with (security_invoker = true) as
select a.id as assignment_id, a.test_id, a.due_at, a.open_at, a.max_attempts, a.batch_id,
       coalesce(a.student_id, bs.student_id) as student_id
from public.assignments a
left join public.batch_students bs on bs.batch_id = a.batch_id;

-- =====================================================================
-- Storage: question images (public read, admin write)
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('question-images', 'question-images', true)
on conflict (id) do nothing;

create policy "question images admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'question-images' and public.is_admin());
create policy "question images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'question-images' and public.is_admin());
create policy "question images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'question-images' and public.is_admin());
