-- =====================================================================
-- 0014: shuffled tests and no repeated questions.
-- Run once in the Supabase SQL Editor after 0001-0013. Safe to run again.
--
--  1. Answer choices are shuffled for each student (tests, topic quizzes,
--     PYQ practice). The shuffle happens on screen only: every choice keeps
--     its real letter, so saving and marking on the server are unchanged.
--     questions.shuffle_choices: null = automatic (the portal keeps the order
--     when the choices are tied to a diagram or to an order), false = never,
--     true = always. tests.shuffle_choices turns it off for one test.
--  2. Question order is shuffled in every test (new default, and switched on
--     for existing tests that nobody is in the middle of).
--  3. The same question never appears twice in a test or topic quiz. A
--     question reprinted in another paper (same text, choices and answer)
--     counts as the same question: questions.dup_key finds them.
--  The last statement lists tests that ALREADY contain a repeated question,
--  so you can remove one copy in the test editor (it is marked there too).
-- =====================================================================

-- ---------- 1. Columns ------------------------------------------------------
alter table public.questions add column if not exists shuffle_choices boolean;
comment on column public.questions.shuffle_choices is
  'Answer choice order in tests/quizzes: null = automatic, false = never shuffle, true = always shuffle';

alter table public.tests add column if not exists shuffle_choices boolean not null default true;
alter table public.tests alter column shuffle_questions set default true;
update public.tests t set shuffle_questions = true
 where not t.shuffle_questions
   and not exists (select 1 from public.attempts a where a.test_id = t.id and a.status = 'in_progress');

-- Same question = same words (ignoring spaces, punctuation and case), same choices, same answer.
create or replace function public.question_dup_key(p_stem text, p_options jsonb, p_answer text)
returns text language sql immutable set search_path = '' as $$
  select md5(regexp_replace(lower(coalesce(p_stem, '') || '|' ||
    coalesce((select string_agg(coalesce(o ->> 'text', ''), '|' order by ord)
                from jsonb_array_elements(case when jsonb_typeof(p_options) = 'array' then p_options else '[]'::jsonb end)
                     with ordinality as x(o, ord)), '') || '|' || coalesce(p_answer, '')), '[^a-z0-9|]+', '', 'g'))
$$;
alter table public.questions add column if not exists dup_key text
  generated always as (public.question_dup_key(stem, options, answer)) stored;
create index if not exists questions_dup_key_idx on public.questions (dup_key);

-- ---------- 3. No repeats inside a test ---------------------------------------
create or replace function public.trg_test_question_no_repeat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ref text;
begin
  select coalesce(q2.source_ref, 'a question already in it') into v_ref
    from public.questions q1
    join public.test_questions tq on tq.test_id = new.test_id and tq.question_id <> new.question_id
    join public.questions q2 on q2.id = tq.question_id and q2.dup_key = q1.dup_key
   where q1.id = new.question_id
   limit 1;
  if v_ref is not null then
    raise exception 'This question is already in the test (it is the same as %)', v_ref;
  end if;
  return new;
end $$;
drop trigger if exists test_questions_no_repeat on public.test_questions;
create trigger test_questions_no_repeat before insert or update of question_id on public.test_questions
  for each row execute function public.trg_test_question_no_repeat();

-- ---------- Student-facing question data now carries shuffle_choices ----------
create or replace function public.pyq_public(q public.questions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
    'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
    'shuffle_choices', q.shuffle_choices,
    'paper', (select p.code from public.papers p where p.id = q.paper_id),
    'year', (select p.year from public.papers p where p.id = q.paper_id))
$$;

-- Same as 0009, plus shuffle_choices on the test and on each question.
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
                               'time_limit_minutes', t.time_limit_minutes, 'level', t.level,
                               'shuffle_choices', t.shuffle_choices),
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
               'shuffle_choices', q.shuffle_choices,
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

-- ---------- PYQ practice / topic quiz: one copy of each question ----------------
-- Counts and lists skip reprints (the newest paper's copy is kept).
create or replace function public.pyq_counts(p_course uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(ch.id, (
      select count(distinct q.dup_key) from public.questions q
      where q.is_active and q.type = 'mcq' and q.answer is not null
        and q.chapter_code = any (array_remove(ch.syllabus_codes || ch.syllabus_code, null)))), '{}'::jsonb)
  from public.course_chapters ch
  where ch.course_id = p_course and public.can_view_course(p_course) and (ch.published or public.is_staff())
$$;

-- Same as 0012, minus reprints.
create or replace function public.pyq_questions(p_chapter uuid, p_filter text default 'all', p_difficulty int default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_codes text[] := public.chapter_codes(p_chapter);
begin
  if v_codes is null then raise exception 'Chapter not found'; end if;
  return coalesce((
    select jsonb_agg(public.pyq_public(q) || jsonb_build_object('mine',
             case when pp.question_id is null then null else jsonb_build_object('choice', pp.choice, 'correct', pp.correct) end)
           order by p.year desc nulls last, p.code, q.question_number)
    from (select distinct on (q0.dup_key) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
           where q0.is_active and q0.type = 'mcq' and q0.answer is not null and q0.chapter_code = any (v_codes)
           order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.pyq_practice pp on pp.question_id = q.id and pp.student_id = auth.uid()
    where not public.question_locked_for_me(q.id)
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (p_filter = 'all' or (p_filter = 'new' and pp.question_id is null) or (p_filter = 'wrong' and pp.correct = false))
  ), '[]'::jsonb);
end $$;

-- Same as 0012: random questions, but never two copies of one question.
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
      select id from (
        select distinct on (q.dup_key) q.id, random() as r
          from public.questions q
         where q.is_active and q.type = 'mcq' and q.answer is not null and q.chapter_code = any (v_codes)
           and not public.question_locked_for_me(q.id)
         order by q.dup_key, random()) one_each
      order by r limit least(greatest(coalesce(p_size, 20), 5), 40)) t;
    if v_ids is null then raise exception 'No past paper MCQs are linked to this topic yet'; end if;
    insert into public.topic_quizzes (student_id, chapter_id, course_id, question_ids, total)
    values (auth.uid(), p_chapter, (select course_id from public.course_chapters where id = p_chapter), v_ids, cardinality(v_ids))
    returning * into v_quiz;
  end if;
  return jsonb_build_object('quiz_id', v_quiz.id, 'started_at', v_quiz.started_at, 'answers', v_quiz.answers,
    'questions', (select jsonb_agg(public.pyq_public(q) order by array_position(v_quiz.question_ids, q.id))
                  from public.questions q where q.id = any (v_quiz.question_ids)));
end $$;

-- ---------- Permissions (logged-in users only, as in 0012) ---------------------
revoke execute on function public.question_dup_key(text, jsonb, text) from public, anon;
revoke execute on function public.trg_test_question_no_repeat() from public, anon, authenticated;
revoke execute on function public.pyq_public(public.questions) from public, anon;
revoke execute on function public.get_attempt_paper(uuid) from public, anon;
revoke execute on function public.pyq_counts(uuid) from public, anon;
revoke execute on function public.pyq_questions(uuid, text, int) from public, anon;
revoke execute on function public.start_topic_quiz(uuid, int) from public, anon;
grant execute on function public.question_dup_key(text, jsonb, text), public.pyq_public(public.questions),
  public.get_attempt_paper(uuid), public.pyq_counts(uuid), public.pyq_questions(uuid, text, int),
  public.start_topic_quiz(uuid, int) to authenticated;

notify pgrst, 'reload schema';

-- ---------- Report: tests that already hold the same question twice --------------
select t.title as test, string_agg(coalesce(q.source_ref, q.id::text), ', ' order by q.source_ref) as same_question
  from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  join public.questions q on q.id = tq.question_id
 group by t.id, t.title, q.dup_key
having count(*) > 1
 order by t.title;
