-- 0009: result reports and solved papers for online tests.
--
-- Each test now has three release settings the teacher chooses:
--   report_release   when the student sees their score/report:
--                    after_submit | after_due | after_marking | manual
--   report_detail    what the report shows: full (per-question right/wrong and
--                    topic breakdown) | score_only (total only)
--   reveal_answers   when the solved paper (correct answers, mark scheme,
--                    explanations) is shown: never | after_submit | after_due |
--                    after_marking | manual
-- "manual" waits for the teacher to press "Release results" on the assignment
-- (assignments.results_released_at).
--
-- The rules are enforced here, in the database: students can no longer read the
-- attempts table directly (it holds scores and per-question marks). They read
-- their attempts through my_attempts() and get_attempt_paper(), which hide
-- anything not yet released. Staff see everything, as before.
--
-- Safe to run more than once.

-- ---------- Settings ---------------------------------------------------
alter table public.tests add column if not exists report_release text not null default 'after_submit';
alter table public.tests add column if not exists report_detail  text not null default 'full';
alter table public.tests drop constraint if exists tests_report_release_check;
alter table public.tests add constraint tests_report_release_check
  check (report_release in ('after_submit', 'after_due', 'after_marking', 'manual'));
alter table public.tests drop constraint if exists tests_report_detail_check;
alter table public.tests add constraint tests_report_detail_check
  check (report_detail in ('full', 'score_only'));
alter table public.tests drop constraint if exists tests_reveal_answers_check;
alter table public.tests add constraint tests_reveal_answers_check
  check (reveal_answers in ('never', 'after_submit', 'after_due', 'after_marking', 'manual'));

alter table public.assignments add column if not exists results_released_at timestamptz;

-- ---------- Release rules ---------------------------------------------
-- Has a release rule been reached for this attempt?
create or replace function public.release_reached(p_rule text, p_status public.attempt_status,
                                                  p_due timestamptz, p_released timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select case
    when p_status = 'in_progress' then false
    when p_rule = 'after_submit'  then true
    when p_rule = 'after_due'     then p_due is null or p_due < now()
    when p_rule = 'after_marking' then p_status = 'marked'
    when p_rule = 'manual'        then p_released is not null and p_released <= now()
    else false end
$$;

-- What the current user may see of an attempt.
-- {report, detail, solutions, report_rule, solutions_rule, due_at, released_at}
create or replace function public.attempt_release(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  t public.tests%rowtype;
  a public.assignments%rowtype;
  v_used int;
  v_report boolean;
  v_solutions boolean;
begin
  select * into at from public.attempts where id = p_attempt;
  if not found or not public.can_view_student(at.student_id) then return null; end if;
  select * into t from public.tests where id = at.test_id;
  select * into a from public.assignments where id = at.assignment_id;

  if public.is_staff() then
    v_report := true; v_solutions := true;
  else
    v_report := public.release_reached(t.report_release, at.status, a.due_at, a.results_released_at);
    v_solutions := public.release_reached(t.reveal_answers, at.status, a.due_at, a.results_released_at);
    -- "Straight after submitting" must not hand out answers while the student
    -- can still take the test again: wait for the last attempt or the deadline.
    if v_solutions and t.reveal_answers = 'after_submit' then
      select count(*) into v_used from public.attempts where assignment_id = at.assignment_id and student_id = at.student_id;
      v_solutions := v_used >= a.max_attempts or (a.due_at is not null and a.due_at < now());
    end if;
    -- Solutions show right and wrong, so they include the full report.
    if v_solutions then v_report := true; end if;
  end if;

  return jsonb_build_object(
    'report', v_report,
    'detail', case when v_solutions or public.is_staff() then 'full' else t.report_detail end,
    'solutions', v_solutions,
    'report_rule', t.report_release,
    'detail_rule', t.report_detail,
    'solutions_rule', t.reveal_answers,
    'due_at', a.due_at,
    'released_at', a.results_released_at,
    'max_attempts', a.max_attempts);
end $$;

-- Kept for older code: true when the solved paper may be shown.
create or replace function public.answers_revealed(p_attempt uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((public.attempt_release(p_attempt) ->> 'solutions')::boolean, false)
$$;

-- ---------- The paper, report data and solutions ------------------------
create or replace function public.get_attempt_paper(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_rel jsonb;
  v_report boolean;
  v_full boolean;
  v_sol boolean;
  v_deadline timestamptz;
  v_result jsonb;
begin
  select * into at from public.attempts where id = p_attempt;
  if not found or not public.can_view_student(at.student_id) then
    raise exception 'Attempt not found';
  end if;
  v_rel := public.attempt_release(p_attempt);
  v_report := (v_rel ->> 'report')::boolean;
  v_full := v_report and v_rel ->> 'detail' = 'full';
  v_sol := (v_rel ->> 'solutions')::boolean;

  select case when t.time_limit_minutes is null then a.due_at
              else least(coalesce(a.due_at, 'infinity'::timestamptz), at.started_at + make_interval(mins => t.time_limit_minutes)) end
    into v_deadline
    from public.tests t join public.assignments a on a.id = at.assignment_id where t.id = at.test_id;

  select jsonb_build_object(
    'attempt', jsonb_build_object('id', at.id, 'status', at.status, 'started_at', at.started_at,
                                  'submitted_at', at.submitted_at, 'answers', at.answers,
                                  'item_scores', case when v_full then at.item_scores else '{}'::jsonb end,
                                  'score', case when v_report then at.score end,
                                  'max_score', at.max_score, 'attempt_no', at.attempt_no,
                                  'marked_at', at.marked_at, 'deadline', v_deadline),
    'test', jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description,
                               'time_limit_minutes', t.time_limit_minutes, 'level', t.level),
    'student', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'student_code', p.student_code)
                  from public.profiles p where p.id = at.student_id),
    'class', (select b.name from public.assignments a join public.batches b on b.id = a.batch_id where a.id = at.assignment_id),
    'release', v_rel,
    'revealed', v_sol,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options,
               'images', q.images, 'marks', coalesce(tq.marks, q.marks),
               'chapter_code', q.chapter_code, 'chapter_name', c.name, 'topic', q.topic,
               'answer', case when v_sol then q.answer end,
               'mark_scheme', case when v_sol then q.mark_scheme end,
               'explanation', case when v_sol then q.explanation end)
             order by case when t.shuffle_questions then md5(at.id::text || q.id::text) else lpad(tq.position::text, 8, '0') end)
        from public.test_questions tq
        join public.questions q on q.id = tq.question_id
        left join public.chapters c on c.code = q.chapter_code
       where tq.test_id = t.id), '[]'::jsonb))
  into v_result
  from public.tests t where t.id = at.test_id;
  return v_result;
end $$;

-- ---------- Student's own attempts (scores only once released) ---------
create or replace function public.my_attempts()
returns table (id uuid, assignment_id uuid, test_id uuid, test_title text, attempt_no int,
               status public.attempt_status, started_at timestamptz, submitted_at timestamptz,
               score numeric, max_score numeric, report_ready boolean, solutions_ready boolean)
language sql stable security definer set search_path = '' as $$
  select at.id, at.assignment_id, at.test_id, t.title, at.attempt_no, at.status, at.started_at, at.submitted_at,
         case when (r ->> 'report')::boolean then at.score end, at.max_score,
         (r ->> 'report')::boolean, (r ->> 'solutions')::boolean
    from public.attempts at
    join public.tests t on t.id = at.test_id
    cross join lateral (select public.attempt_release(at.id) as r) rel
   where at.student_id = auth.uid()
   order by at.started_at desc
$$;

-- ---------- Submit: same marking, but the score is only returned once released
create or replace function public.submit_attempt(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_limit int;
  v_due timestamptz;
  v_scores jsonb := '{}';
  v_needs_marking boolean := false;
  v_total numeric := 0;
  v_rel jsonb;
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

  v_rel := public.attempt_release(p_attempt);
  return jsonb_build_object(
    'score', case when (v_rel ->> 'report')::boolean then v_total end,
    'max_score', at.max_score, 'needs_marking', v_needs_marking,
    'report', (v_rel ->> 'report')::boolean, 'solutions', (v_rel ->> 'solutions')::boolean);
end $$;

-- ---------- Teacher: release (or hold back) results for an assignment ----
create or replace function public.release_assignment_results(p_assignment uuid, p_release boolean default true)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments%rowtype;
  v_at timestamptz;
begin
  select * into a from public.assignments where id = p_assignment;
  if not found then raise exception 'Assignment not found'; end if;
  if not (public.is_admin() or (public.my_role() = 'teacher'
          and (a.assigned_by = auth.uid() or public.teaches_batch(a.batch_id) or public.teaches_student(a.student_id)))) then
    raise exception 'Only this class''s teachers can release its results';
  end if;
  v_at := case when p_release then now() end;
  update public.assignments set results_released_at = v_at where id = p_assignment;
  return v_at;
end $$;

-- ---------- Close the side doors ---------------------------------------
-- Students read attempts only through the functions above.
drop policy if exists attempts_select on public.attempts;
create policy attempts_select on public.attempts for select to authenticated
  using (public.is_staff() and public.can_view_student(student_id));

-- The activity history no longer copies scores (students can read it).
create or replace function public.trg_attempt_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select title into v_title from public.tests where id = new.test_id;
  if tg_op = 'INSERT' then
    perform public.log_activity(new.student_id, 'test_started', jsonb_build_object('attempt_id', new.id, 'test', v_title));
  elsif new.status is distinct from old.status and new.status = 'submitted' then
    perform public.log_activity(new.student_id, 'test_submitted', jsonb_build_object('attempt_id', new.id, 'test', v_title));
  elsif new.status = 'marked' and old.status = 'in_progress' then
    perform public.log_activity(new.student_id, 'test_submitted', jsonb_build_object('attempt_id', new.id, 'test', v_title));
  elsif new.status = 'marked' and (old.status is distinct from 'marked' or new.score is distinct from old.score) then
    perform public.log_activity(new.student_id, 'test_marked', jsonb_build_object('attempt_id', new.id, 'test', v_title));
  end if;
  return new;
end $$;

-- ---------- Privileges ---------------------------------------------------
grant select, insert, update, delete on public.tests, public.assignments to authenticated;
grant execute on function public.attempt_release(uuid), public.answers_revealed(uuid),
  public.get_attempt_paper(uuid), public.my_attempts(), public.submit_attempt(uuid, jsonb),
  public.release_assignment_results(uuid, boolean),
  public.release_reached(text, public.attempt_status, timestamptz, timestamptz) to authenticated;
revoke execute on function public.attempt_release(uuid), public.answers_revealed(uuid),
  public.get_attempt_paper(uuid), public.my_attempts(), public.submit_attempt(uuid, jsonb),
  public.release_assignment_results(uuid, boolean),
  public.release_reached(text, public.attempt_status, timestamptz, timestamptz) from public, anon;

notify pgrst, 'reload schema';
