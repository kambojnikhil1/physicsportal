-- =====================================================================
-- Phase 1.6 upgrades: Concurrency safety, batch renumbering & guest flags
-- Run in Supabase SQL Editor to enable DB-backed guest question flags,
-- atomic test renumbering, and race-free attempt starts.
-- =====================================================================

-- 1. Prevent concurrent double-click race condition in start_attempt()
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

  perform pg_advisory_xact_lock(hashtext(p_assignment::text || ':' || auth.uid()::text));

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

-- 2. Single-call batch renumbering for test_questions
create or replace function public.renumber_test_questions(p_test_id uuid, p_question_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or exists (
    select 1 from public.tests t where t.id = p_test_id and t.created_by = auth.uid() and public.is_staff()
  )) then
    raise exception 'Not permitted to reorder this test';
  end if;

  update public.test_questions tq
     set position = ord.pos
    from unnest(p_question_ids) with ordinality as ord(qid, pos)
   where tq.test_id = p_test_id and tq.question_id = ord.qid;
end $$;
grant execute on function public.renumber_test_questions(uuid, uuid[]) to authenticated;

-- 3. Guest question flags table + safe public RPC
create table if not exists public.guest_question_flags (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid references public.questions (id) on delete set null,
  source_ref  text,
  reason      text not null default 'other',
  message     text not null check (length(trim(message)) between 3 and 2000),
  status      public.request_status not null default 'open',
  response    text,
  responded_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.guest_question_flags enable row level security;
grant select, update, delete on public.guest_question_flags to authenticated;
drop policy if exists guest_flags_staff_select on public.guest_question_flags;
create policy guest_flags_staff_select on public.guest_question_flags for select to authenticated using (public.is_staff());
drop policy if exists guest_flags_staff_update on public.guest_question_flags;
create policy guest_flags_staff_update on public.guest_question_flags for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists guest_flags_admin_delete on public.guest_question_flags;
create policy guest_flags_admin_delete on public.guest_question_flags for delete to authenticated using (public.is_admin());

create or replace function public.report_question_issue(
  p_question_id uuid default null,
  p_source_ref text default null,
  p_reason text default 'other',
  p_message text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_msg text := trim(coalesce(p_message, ''));
begin
  if length(v_msg) < 3 or length(v_msg) > 2000 then
    raise exception 'Please provide a description (3-2000 characters)';
  end if;
  insert into public.guest_question_flags (question_id, source_ref, reason, message)
  values (p_question_id, left(trim(coalesce(p_source_ref, '')), 120), left(trim(coalesce(p_reason, 'other')), 40), v_msg)
  returning id into v_id;
  return v_id;
end $$;
grant execute on function public.report_question_issue(uuid, text, text, text) to anon, authenticated;
