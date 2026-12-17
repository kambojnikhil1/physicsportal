-- =====================================================================
-- 0012: security hardening (from the December 2026 security review).
-- Run once in the Supabase SQL Editor after 0001-0011. Safe to run again.
--
--  1. Practice and topic quizzes no longer hand out the answer to a
--     question that is in a test the student is taking right now (or may
--     still re-take). Before this, a student could open the PYQ practice
--     in another tab during a timed test and get every answer.
--  2. Test autosave stops when time is up (time limit or deadline, plus the
--     same 2-minute grace as submitting). Before this, a student could keep
--     saving answers after the timer ran out and then submit.
--  3. Size caps on answers, quiz answers and student requests.
--  4. Disabled (inactive) students cannot start tests.
--  5. Homepage feedback form: limited to 5 messages per sender per 10
--     minutes and 300 per day in total, so it cannot be flooded.
--  6. Logged-out visitors can no longer call any database function.
--  7. Old activity-history rows no longer carry test scores (0009 stopped
--     writing them; this removes the ones written before).
--  8. Question-images bucket only accepts pictures, up to 10 MB.
-- =====================================================================

-- ---------- 1. Answers locked while a test that uses them is live -------
-- True when the current student has the question in a test they are taking
-- now, or in a test they have submitted but may still take again before the
-- deadline. Staff are never locked. (Questions of tests a student has not
-- opened yet are not hidden: that would tell them which questions are coming.)
create or replace function public.question_locked_for_me(p_question uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not public.is_staff() and exists (
    select 1
      from public.test_questions tq
      join public.attempts at on at.test_id = tq.test_id and at.student_id = auth.uid()
      join public.assignments a on a.id = at.assignment_id
     where tq.question_id = p_question
       and (at.status = 'in_progress'
            or ((a.due_at is null or a.due_at > now())
                and (select count(*) from public.attempts x
                      where x.assignment_id = a.id and x.student_id = auth.uid()) < a.max_attempts)))
$$;

create or replace function public.pyq_questions(p_chapter uuid, p_filter text default 'all', p_difficulty int default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_codes text[] := public.chapter_codes(p_chapter);
begin
  if v_codes is null then raise exception 'Chapter not found'; end if;
  return coalesce((
    select jsonb_agg(public.pyq_public(q) || jsonb_build_object('mine',
             case when pp.question_id is null then null else jsonb_build_object('choice', pp.choice, 'correct', pp.correct) end)
           order by p.year desc nulls last, p.code, q.question_number)
    from public.questions q
    left join public.papers p on p.id = q.paper_id
    left join public.pyq_practice pp on pp.question_id = q.id and pp.student_id = auth.uid()
    where q.is_active and q.type = 'mcq' and q.answer is not null and q.chapter_code = any (v_codes)
      and not public.question_locked_for_me(q.id)
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (p_filter = 'all' or (p_filter = 'new' and pp.question_id is null) or (p_filter = 'wrong' and pp.correct = false))
  ), '[]'::jsonb);
end $$;

create or replace function public.pyq_check(p_chapter uuid, p_question uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_codes text[] := public.chapter_codes(p_chapter);
  q public.questions%rowtype;
  v_ok boolean; v_first boolean; v_new boolean;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if v_codes is null then raise exception 'Chapter not found'; end if;
  if length(coalesce(p_choice, '')) > 20 then raise exception 'Bad answer'; end if;
  select * into q from public.questions where id = p_question and is_active and type = 'mcq' and chapter_code = any (v_codes);
  if not found then raise exception 'Question not found'; end if;
  if public.question_locked_for_me(q.id) then
    raise exception 'This question is in a test you are taking. Practise it after the test.';
  end if;
  v_ok := upper(trim(coalesce(p_choice, ''))) = upper(trim(q.answer));
  insert into public.pyq_practice as pp (student_id, question_id, chapter_id, choice, correct, first_correct)
  values (auth.uid(), q.id, p_chapter, p_choice, v_ok, v_ok)
  on conflict (student_id, question_id) do update
    set choice = excluded.choice, correct = excluded.correct, tries = pp.tries + 1, updated_at = now()
  returning (xmax = 0), first_correct into v_new, v_first;
  return jsonb_build_object('correct', v_ok, 'answer', q.answer, 'explanation', q.explanation,
    'point', v_new and v_first);
end $$;

create or replace function public.start_topic_quiz(p_chapter uuid, p_size int default 20)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_codes text[] := public.chapter_codes(p_chapter);
  v_quiz public.topic_quizzes%rowtype;
  v_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if v_codes is null then raise exception 'Chapter not found'; end if;
  select * into v_quiz from public.topic_quizzes
   where student_id = auth.uid() and chapter_id = p_chapter and submitted_at is null and started_at > now() - interval '2 hours'
   order by started_at desc limit 1;
  if not found then
    select array_agg(id) into v_ids from (
      select q.id from public.questions q
      where q.is_active and q.type = 'mcq' and q.answer is not null and q.chapter_code = any (v_codes)
        and not public.question_locked_for_me(q.id)
      order by random() limit least(greatest(coalesce(p_size, 20), 5), 40)) t;
    if v_ids is null then raise exception 'No past paper MCQs are linked to this topic yet'; end if;
    insert into public.topic_quizzes (student_id, chapter_id, course_id, question_ids, total)
    values (auth.uid(), p_chapter, (select course_id from public.course_chapters where id = p_chapter), v_ids, cardinality(v_ids))
    returning * into v_quiz;
  end if;
  return jsonb_build_object('quiz_id', v_quiz.id, 'started_at', v_quiz.started_at, 'answers', v_quiz.answers,
    'questions', (select jsonb_agg(public.pyq_public(q) order by array_position(v_quiz.question_ids, q.id))
                  from public.questions q where q.id = any (v_quiz.question_ids)));
end $$;

create or replace function public.submit_topic_quiz(p_quiz uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_quiz public.topic_quizzes%rowtype;
  v_score int; v_points int; v_results jsonb; v_title text;
begin
  if pg_column_size(p_answers) > 20000 then raise exception 'Too much data'; end if;
  select * into v_quiz from public.topic_quizzes where id = p_quiz and student_id = auth.uid() for update;
  if not found then raise exception 'Quiz not found'; end if;
  if v_quiz.submitted_at is not null then raise exception 'This quiz was already submitted'; end if;
  -- A question that joined one of the student's live tests after the quiz began
  -- is marked as usual, but its answer is not shown yet.
  select count(*) filter (where upper(trim(coalesce(p_answers ->> q.id::text, ''))) = upper(trim(q.answer))),
         jsonb_agg(public.pyq_public(q) || jsonb_build_object(
                     'answer', case when lk.locked then null else q.answer end,
                     'explanation', case when lk.locked then null else q.explanation end,
                     'choice', p_answers ->> q.id::text) order by array_position(v_quiz.question_ids, q.id))
    into v_score, v_results
  from public.questions q
  cross join lateral (select public.question_locked_for_me(q.id) as locked) lk
  where q.id = any (v_quiz.question_ids);
  v_points := v_score * 5 + case when v_score = v_quiz.total and v_quiz.total >= 10 then 25 else 0 end;
  update public.topic_quizzes set answers = coalesce(p_answers, '{}'), score = v_score, points = v_points, submitted_at = now()
   where id = p_quiz;
  select title into v_title from public.course_chapters where id = v_quiz.chapter_id;
  perform public.log_activity(auth.uid(), 'topic_quiz', jsonb_build_object('chapter', v_title, 'score', v_score, 'max', v_quiz.total, 'points', v_points));
  return jsonb_build_object('score', v_score, 'total', v_quiz.total, 'points', v_points, 'results', v_results);
end $$;

-- ---------- 2 + 3. Autosave stops when time is up; size caps -------------
create or replace function public.save_attempt_answers(p_attempt uuid, p_answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_limit int;
  v_due timestamptz;
begin
  if pg_column_size(p_answers) > 200000 then raise exception 'Your answers are too long to save'; end if;
  select * into at from public.attempts where id = p_attempt and student_id = auth.uid() and status = 'in_progress';
  if not found then raise exception 'This attempt is closed'; end if;
  select t.time_limit_minutes, a.due_at into v_limit, v_due
    from public.tests t join public.assignments a on a.id = at.assignment_id where t.id = at.test_id;
  -- same 2 minute grace as submit_attempt
  if (v_limit is not null and now() > at.started_at + make_interval(mins => v_limit + 2))
     or (v_due is not null and now() > v_due + interval '2 minutes') then
    raise exception 'Time is up: answers can no longer be changed';
  end if;
  update public.attempts set answers = coalesce(p_answers, '{}') where id = p_attempt;
end $$;

-- submit_attempt (0009) is unchanged apart from refusing oversized answers.
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'submit_attempt_0009') then
    alter function public.submit_attempt(uuid, jsonb) rename to submit_attempt_0009;
  end if;
end $$;
revoke execute on function public.submit_attempt_0009(uuid, jsonb) from public, anon, authenticated;
create or replace function public.submit_attempt(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if pg_column_size(p_answers) > 200000 then raise exception 'Your answers are too long to save'; end if;
  return public.submit_attempt_0009(p_attempt, p_answers);
end $$;

alter table public.requests drop constraint if exists requests_message_length;
alter table public.requests add constraint requests_message_length
  check (length(message) <= 4000 and (subject is null or length(subject) <= 200)) not valid;

-- ---------- 4. Disabled students cannot start tests ----------------------
create or replace function public.start_attempt(p_assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments%rowtype;
  v_existing uuid;
  v_count int;
  v_max numeric;
  v_id uuid;
begin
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

-- ---------- 5. Feedback form flood protection ----------------------------
-- Only a one-way hash of the sender's network address (salted with the day)
-- is kept, so the admin never sees anyone's IP address.
alter table public.site_feedback add column if not exists sender_hash text;

create or replace function public.trg_site_feedback_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_headers jsonb;
  v_ip text;
begin
  if public.is_admin() then return new; end if;
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then v_headers := null;
  end;
  v_ip := coalesce(v_headers ->> 'cf-connecting-ip', split_part(v_headers ->> 'x-forwarded-for', ',', 1), auth.uid()::text, 'unknown');
  new.sender_hash := md5(trim(v_ip) || to_char(now(), 'YYYY-MM-DD') || 'pp-feedback');
  new.is_read := false;
  new.created_at := now();
  if (select count(*) from public.site_feedback
       where sender_hash = new.sender_hash and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'You have sent several messages just now. Please wait a few minutes and try again.';
  end if;
  if (select count(*) from public.site_feedback where created_at > now() - interval '1 day') >= 300 then
    raise exception 'The feedback box is full for today. Please try again tomorrow, or message on Telegram / Viber.';
  end if;
  return new;
end $$;
drop trigger if exists site_feedback_limit on public.site_feedback;
create trigger site_feedback_limit before insert on public.site_feedback
  for each row execute function public.trg_site_feedback_limit();
create index if not exists site_feedback_sender_idx on public.site_feedback (sender_hash, created_at desc);

-- ---------- 6. Logged-out visitors call no functions ----------------------
-- (Logged-out visitors only send homepage feedback, which needs no function call.)
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from anon;
-- Internal-only helpers stay closed to logged-in users too.
revoke execute on function public.log_activity(uuid, text, jsonb) from authenticated;
revoke execute on function public.submit_attempt_0009(uuid, jsonb) from authenticated;
revoke execute on function public.trg_site_feedback_limit() from authenticated;

-- ---------- 7. Old activity rows: drop copied scores ----------------------
update public.activity_log
   set details = details - 'score' - 'max'
 where action in ('test_submitted', 'test_marked') and (details ? 'score' or details ? 'max');

-- ---------- 8. Question images: pictures only, 10 MB max ------------------
update storage.buckets
   set allowed_mime_types = array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'],
       file_size_limit = 10485760
 where id = 'question-images';

notify pgrst, 'reload schema';
