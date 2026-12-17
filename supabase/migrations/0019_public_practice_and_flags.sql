-- =====================================================================
-- 0019: Public Guest Practice, Worksheet Generator, Guest Question Flags,
--       Batched Test Reordering, and Concurrent Attempt Lock.
-- Run in Supabase SQL Editor after 0001-0018. Safe to run again.
-- =====================================================================

-- 1. Safe public practice + worksheet bank RPC (works for anon + authenticated).
-- Excludes inactive questions and questions locked in an active student test.
create or replace function public.get_practice_bank(p_limit int default 300)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 300), 1), 500);
  v_chapters jsonb;
  v_questions jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(c) order by c.sort_order, c.code), '[]'::jsonb)
    into v_chapters
    from public.chapters c;

  select coalesce(jsonb_agg(row_data order by yr desc nulls last, src_ref asc), '[]'::jsonb)
    into v_questions
    from (
      select
        p.year as yr,
        coalesce(q.source_ref, '') as src_ref,
        jsonb_build_object(
          'id', q.id,
          'source_ref', q.source_ref,
          'type', q.type,
          'stem', q.stem,
          'options', q.options,
          'answer', q.answer,
          'mark_scheme', q.mark_scheme,
          'marks', q.marks,
          'chapter_code', q.chapter_code,
          'topic', q.topic,
          'difficulty', q.difficulty,
          'level', q.level,
          'images', q.images,
          'explanation', q.explanation,
          'answer_layout', q.answer_layout
        ) as row_data
      from public.questions q
      left join public.papers p on p.id = q.paper_id
      where q.is_active = true
        and (q.type <> 'mcq' or q.answer is not null)
        and not public.question_locked_for_me(q.id)
      order by q.created_at desc, q.source_ref asc
      limit v_limit
    ) sub;

  return jsonb_build_object(
    'chapters', v_chapters,
    'questions', v_questions
  );
end $$;

grant execute on function public.get_practice_bank(int) to anon, authenticated;

-- 2. Serialize concurrent start_attempt() calls per assignment + student
create or replace function public.start_attempt(p_assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments%rowtype;
  v_existing uuid;
  v_count int;
  v_max numeric;
  v_id uuid;
begin
  -- Serialize concurrent start requests for the same student & assignment
  perform pg_advisory_xact_lock(hashtext(p_assignment::text || ':' || coalesce(auth.uid()::text, '')));

  -- my_role() is null for a disabled account, so compare with coalesce.
  if auth.uid() is null or coalesce(public.my_role()::text, '') <> 'student' then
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

grant execute on function public.start_attempt(uuid) to authenticated;

-- 3. Batched renumbering of test questions in one RPC call
create or replace function public.renumber_test_questions(p_test_id uuid, p_question_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Staff only';
  end if;
  select created_by into v_owner from public.tests where id = p_test_id;
  if not found then
    raise exception 'Test not found';
  end if;
  if not public.is_admin() and v_owner <> auth.uid() then
    raise exception 'Only the test author or an admin can reorder questions';
  end if;

  update public.test_questions tq
     set position = ord.pos
    from unnest(p_question_ids) with ordinality as ord(qid, pos)
   where tq.test_id = p_test_id
     and tq.question_id = ord.qid;
end $$;

grant execute on function public.renumber_test_questions(uuid, uuid[]) to authenticated;

-- 4. Guest / public question error flags so teachers & admins get notifications
create table if not exists public.guest_question_flags (
  id uuid primary key default gen_random_uuid(),
  question_id uuid references public.questions(id) on delete set null,
  source_ref text,
  reason text not null default 'other',
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'declined')),
  response text,
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz,
  sender_hash text,
  created_at timestamptz not null default now()
);

create index if not exists guest_question_flags_status_idx on public.guest_question_flags (status, created_at desc);

alter table public.guest_question_flags enable row level security;

drop policy if exists gf_staff_select on public.guest_question_flags;
drop policy if exists gf_staff_update on public.guest_question_flags;
create policy gf_staff_select on public.guest_question_flags for select to authenticated using (public.is_staff());
create policy gf_staff_update on public.guest_question_flags for update to authenticated using (public.is_staff()) with check (public.is_staff());

create or replace function public.report_question_issue(
  p_question_id uuid default null,
  p_source_ref text default null,
  p_reason text default 'other',
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg text := trim(coalesce(p_message, ''));
  v_headers jsonb;
  v_ip text;
  v_hash text;
  v_id uuid;
begin
  if length(v_msg) < 3 or length(v_msg) > 2000 then
    raise exception 'Please describe the error (3–2000 characters).';
  end if;

  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then v_headers := null;
  end;
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', split_part(v_headers ->> 'x-forwarded-for', ',', 1), auth.uid()::text, 'unknown');
  v_hash := md5(trim(v_ip) || to_char(now(), 'YYYY-MM-DD') || 'pp-flag');

  if (select count(*) from public.guest_question_flags where sender_hash = v_hash and created_at > now() - interval '15 minutes') >= 10 then
    raise exception 'Too many flags sent just now. Please wait a few minutes.';
  end if;

  insert into public.guest_question_flags (question_id, source_ref, reason, message, sender_hash)
  values (p_question_id, left(trim(coalesce(p_source_ref, '')), 140), left(coalesce(p_reason, 'other'), 40), v_msg, v_hash)
  returning id into v_id;

  return v_id;
end $$;

grant execute on function public.report_question_issue(uuid, text, text, text) to anon, authenticated;
