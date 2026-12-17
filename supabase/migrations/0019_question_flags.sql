-- =====================================================================
-- 0019: Flag a question / report an error.
-- Run once in the Supabase SQL Editor after 0001-0018. Safe to run again.
--
-- Every question a student sees (tests, test reviews, topic quizzes,
-- chapter PYQ practice, the Practice zone) has a "Report a problem"
-- button. The student picks what is wrong and can describe it. Staff
-- (admin and teachers) see a bell with the number of new reports and a
-- "Flagged questions" inbox grouped by question, so repeat reports on the
-- same question show up together. Each report is open, fixed or dismissed.
--
-- Rules:
--   * Only logged-in users can report, and only through flag_question().
--     Nobody writes to the table directly. anon gets nothing.
--   * Students see only their own reports (and the staff note on them).
--   * One open report per person per question: reporting it again updates
--     the same report instead of adding a new one.
--   * Limits for students: 10 reports an hour, 30 a day, and the whole site
--     takes at most 500 student reports a day (a spam cap with no captcha).
--   * Teachers see every report (questions are one shared bank), but the
--     student's name only for students they can already see.
-- =====================================================================

create table if not exists public.question_flags (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.questions (id) on delete cascade,
  created_by   uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  reason       text not null check (reason in ('answer', 'typo', 'figure', 'unclear', 'syllabus', 'other')),
  message      text not null default '' check (length(message) <= 1000),
  place        text not null default 'other' check (place in ('test', 'review', 'quiz', 'pyq', 'practice', 'bank', 'other')),
  place_label  text check (length(place_label) <= 200),
  attempt_id   uuid references public.attempts (id) on delete set null,
  status       text not null default 'open' check (status in ('open', 'fixed', 'dismissed')),
  staff_note   text check (length(staff_note) <= 1000),
  handled_by   uuid references public.profiles (id) on delete set null,
  handled_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists question_flags_question_idx on public.question_flags (question_id, status);
create index if not exists question_flags_status_idx on public.question_flags (status, created_at desc);
create index if not exists question_flags_mine_idx on public.question_flags (created_by, created_at desc);
create unique index if not exists question_flags_one_open
  on public.question_flags (created_by, question_id) where status = 'open';

-- When each staff member last opened the inbox (for the "new" count on the bell).
create table if not exists public.question_flag_seen (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  seen_at  timestamptz not null default now()
);

alter table public.question_flags     enable row level security;
alter table public.question_flag_seen enable row level security;

drop policy if exists question_flags_select on public.question_flags;
create policy question_flags_select on public.question_flags for select to authenticated
  using (created_by = auth.uid() or public.is_staff());
drop policy if exists question_flags_admin_delete on public.question_flags;
create policy question_flags_admin_delete on public.question_flags for delete to authenticated
  using (public.is_admin());
-- No insert/update policies: writes go through the functions below.

-- ---------- Report a question ---------------------------------------
create or replace function public.flag_question(
  p_question uuid, p_reason text, p_message text default '',
  p_place text default 'other', p_place_label text default null, p_attempt uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_staff boolean := public.is_staff();
  v_msg text := left(trim(coalesce(p_message, '')), 1000);
  v_label text := nullif(left(trim(coalesce(p_place_label, '')), 200), '');
  v_place text := coalesce(nullif(p_place, ''), 'other');
  v_attempt uuid := null;
  v_id uuid;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid and is_active) then
    raise exception 'Please log in to report a question.';
  end if;
  if p_reason is null or p_reason not in ('answer', 'typo', 'figure', 'unclear', 'syllabus', 'other') then
    raise exception 'Please choose what is wrong with the question.';
  end if;
  if v_place not in ('test', 'review', 'quiz', 'pyq', 'practice', 'bank', 'other') then v_place := 'other'; end if;
  if p_reason = 'other' and length(v_msg) < 5 then
    raise exception 'Please describe the problem in a few words.';
  end if;
  if not exists (select 1 from public.questions where id = p_question) then
    raise exception 'Question not found.';
  end if;
  if p_attempt is not null and exists (select 1 from public.attempts where id = p_attempt and student_id = v_uid) then
    v_attempt := p_attempt;
  end if;

  -- Already reported and still open: update that report.
  update public.question_flags
     set reason = p_reason, message = v_msg,
         place = case when v_place = 'other' then place else v_place end,
         place_label = coalesce(v_label, place_label), attempt_id = coalesce(v_attempt, attempt_id),
         updated_at = now()
   where created_by = v_uid and question_id = p_question and status = 'open'
   returning id into v_id;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'updated', true);
  end if;

  if not v_staff then
    if (select count(*) from public.question_flags where created_by = v_uid and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'You have reported 10 questions in the last hour. Please wait a little before reporting more.';
    end if;
    if (select count(*) from public.question_flags where created_by = v_uid and created_at > now() - interval '1 day') >= 30 then
      raise exception 'You have reported 30 questions today. Please wait until tomorrow, or tell your teacher directly.';
    end if;
    if (select count(*) from public.question_flags f join public.profiles p on p.id = f.created_by
         where f.created_at > now() - interval '1 day' and p.role = 'student') >= 500 then
      raise exception 'The portal has had a lot of reports today. Please try again tomorrow.';
    end if;
  end if;

  insert into public.question_flags (question_id, created_by, reason, message, place, place_label, attempt_id)
  values (p_question, v_uid, p_reason, v_msg, v_place, v_label, v_attempt)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'updated', false);
end $$;

-- ---------- Staff: change status (one report or all on a question) --
create or replace function public.set_question_flags(p_ids uuid[], p_status text, p_note text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.is_staff() then raise exception 'Only staff can update reports.'; end if;
  if p_status not in ('open', 'fixed', 'dismissed') then raise exception 'Unknown status.'; end if;
  -- Reopening must not break "one open report per person per question".
  update public.question_flags f
     set status = p_status,
         staff_note = coalesce(nullif(left(trim(coalesce(p_note, '')), 1000), ''), f.staff_note),
         handled_by = case when p_status = 'open' then null else auth.uid() end,
         handled_at = case when p_status = 'open' then null else now() end,
         updated_at = now()
   where f.id = any (p_ids)
     and (p_status <> 'open' or not exists (
           select 1 from public.question_flags o
            where o.created_by = f.created_by and o.question_id = f.question_id and o.status = 'open' and o.id <> f.id));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- Staff: bell numbers -------------------------------------
create or replace function public.question_flag_alerts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_seen timestamptz;
begin
  if not public.is_staff() then return jsonb_build_object('open', 0, 'new', 0); end if;
  select seen_at into v_seen from public.question_flag_seen where user_id = auth.uid();
  return jsonb_build_object(
    'open', (select count(*) from public.question_flags where status = 'open'),
    'new', (select count(*) from public.question_flags where status = 'open'
             and created_by <> auth.uid() and created_at > coalesce(v_seen, '-infinity'::timestamptz)),
    'latest', (select max(created_at) from public.question_flags where status = 'open' and created_by <> auth.uid()));
end $$;

create or replace function public.mark_question_flags_seen()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then return; end if;
  insert into public.question_flag_seen (user_id, seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set seen_at = excluded.seen_at;
end $$;

-- ---------- grants ----------------------------------------------------
grant select on public.question_flags to authenticated;
grant delete on public.question_flags to authenticated;  -- admin only, by policy
revoke insert, update on public.question_flags from authenticated;
revoke all on public.question_flags, public.question_flag_seen from anon;
revoke all on public.question_flag_seen from authenticated;
grant all on public.question_flags, public.question_flag_seen to service_role;

revoke execute on function public.flag_question(uuid, text, text, text, text, uuid),
  public.set_question_flags(uuid[], text, text), public.question_flag_alerts(),
  public.mark_question_flags_seen() from public, anon;
grant execute on function public.flag_question(uuid, text, text, text, text, uuid),
  public.set_question_flags(uuid[], text, text), public.question_flag_alerts(),
  public.mark_question_flags_seen() to authenticated;
