-- PYQ practice + topic quiz. Run after 0005_courses.sql. Safe to re-run.

-- =====================================================================
-- Past paper questions (PYQ) per course chapter
--   Each course chapter is linked to one or more syllabus topics (P1..P25).
--   Practice PYQ: one MCQ at a time, instant feedback, 1 point for a first-try correct answer.
--   Topic quiz: 20 random MCQs from those topics, marked on the server,
--   5 points per correct answer + 25 bonus for full marks (best quiz per chapter counts).
-- =====================================================================
alter table public.course_chapters add column if not exists syllabus_codes text[] not null default '{}';

create table if not exists public.pyq_practice (
  student_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  question_id    uuid not null references public.questions (id) on delete cascade,
  chapter_id     uuid references public.course_chapters (id) on delete set null,
  choice         text,
  correct        boolean not null,
  first_correct  boolean not null,
  tries          int not null default 1,
  updated_at     timestamptz not null default now(),
  primary key (student_id, question_id)
);
create index if not exists pyq_practice_chapter_idx on public.pyq_practice (chapter_id, student_id);

create table if not exists public.topic_quizzes (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  chapter_id    uuid not null references public.course_chapters (id) on delete cascade,
  course_id     uuid not null references public.courses (id) on delete cascade,
  question_ids  uuid[] not null,
  answers       jsonb not null default '{}',
  score         int,
  total         int not null,
  points        int,
  started_at    timestamptz not null default now(),
  submitted_at  timestamptz
);
create index if not exists topic_quizzes_student_idx on public.topic_quizzes (student_id, chapter_id);
create index if not exists topic_quizzes_course_idx on public.topic_quizzes (course_id);

alter table public.pyq_practice  enable row level security;
alter table public.topic_quizzes enable row level security;
drop policy if exists pyq_practice_select on public.pyq_practice;
drop policy if exists topic_quizzes_select on public.topic_quizzes;
create policy pyq_practice_select on public.pyq_practice for select to authenticated using (public.can_view_student(student_id));
create policy topic_quizzes_select on public.topic_quizzes for select to authenticated using (public.can_view_student(student_id));

-- Syllabus topic codes of a chapter, if the caller can see the chapter (else null).
create or replace function public.chapter_codes(p_chapter uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_remove(ch.syllabus_codes || ch.syllabus_code, null)
  from public.course_chapters ch
  where ch.id = p_chapter and public.can_view_course(ch.course_id) and (ch.published or public.is_staff())
$$;

-- Question as the student sees it (no answer key).
create or replace function public.pyq_public(q public.questions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
    'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
    'paper', (select p.code from public.papers p where p.id = q.paper_id),
    'year', (select p.year from public.papers p where p.id = q.paper_id))
$$;

-- How many MCQs each chapter of a course has: {chapter_id: n}
create or replace function public.pyq_counts(p_course uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(ch.id, (
      select count(*) from public.questions q
      where q.is_active and q.type = 'mcq' and q.answer is not null
        and q.chapter_code = any (array_remove(ch.syllabus_codes || ch.syllabus_code, null)))), '{}'::jsonb)
  from public.course_chapters ch
  where ch.course_id = p_course and public.can_view_course(p_course) and (ch.published or public.is_staff())
$$;

-- Practice list. p_filter: 'all' | 'new' (not tried) | 'wrong' (last answer wrong)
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
  select * into q from public.questions where id = p_question and is_active and type = 'mcq' and chapter_code = any (v_codes);
  if not found then raise exception 'Question not found'; end if;
  v_ok := upper(trim(coalesce(p_choice, ''))) = upper(trim(q.answer));
  insert into public.pyq_practice as pp (student_id, question_id, chapter_id, choice, correct, first_correct)
  values (auth.uid(), q.id, p_chapter, p_choice, v_ok, v_ok)
  on conflict (student_id, question_id) do update
    set choice = excluded.choice, correct = excluded.correct, tries = pp.tries + 1, updated_at = now()
  returning (xmax = 0), first_correct into v_new, v_first;
  return jsonb_build_object('correct', v_ok, 'answer', q.answer, 'explanation', q.explanation,
    'point', v_new and v_first);
end $$;

-- Start (or resume, within 2 hours) a 20-question quiz for a chapter.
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
  select * into v_quiz from public.topic_quizzes where id = p_quiz and student_id = auth.uid() for update;
  if not found then raise exception 'Quiz not found'; end if;
  if v_quiz.submitted_at is not null then raise exception 'This quiz was already submitted'; end if;
  select count(*) filter (where upper(trim(coalesce(p_answers ->> q.id::text, ''))) = upper(trim(q.answer))),
         jsonb_agg(public.pyq_public(q) || jsonb_build_object('answer', q.answer, 'explanation', q.explanation,
                     'choice', p_answers ->> q.id::text) order by array_position(v_quiz.question_ids, q.id))
    into v_score, v_results
  from public.questions q where q.id = any (v_quiz.question_ids);
  v_points := v_score * 5 + case when v_score = v_quiz.total and v_quiz.total >= 10 then 25 else 0 end;
  update public.topic_quizzes set answers = coalesce(p_answers, '{}'), score = v_score, points = v_points, submitted_at = now()
   where id = p_quiz;
  select title into v_title from public.course_chapters where id = v_quiz.chapter_id;
  perform public.log_activity(auth.uid(), 'topic_quiz', jsonb_build_object('chapter', v_title, 'score', v_score, 'max', v_quiz.total, 'points', v_points));
  return jsonb_build_object('score', v_score, 'total', v_quiz.total, 'points', v_points, 'results', v_results);
end $$;

-- My points and best quiz per chapter in a course.
create or replace function public.my_course_points(p_course uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (chapter_id) chapter_id, score, total, points
    from public.topic_quizzes where student_id = auth.uid() and course_id = p_course and submitted_at is not null
    order by chapter_id, points desc, submitted_at),
  prac as (
    select pp.chapter_id, count(*) filter (where pp.first_correct) pts, count(*) tried, count(*) filter (where pp.correct) right_now
    from public.pyq_practice pp join public.course_chapters ch on ch.id = pp.chapter_id
    where pp.student_id = auth.uid() and ch.course_id = p_course group by pp.chapter_id)
  select jsonb_build_object(
    'quiz_points', coalesce((select sum(points) from best), 0),
    'practice_points', coalesce((select sum(pts) from prac), 0),
    'best', coalesce((select jsonb_object_agg(chapter_id, jsonb_build_object('score', score, 'total', total, 'points', points)) from best), '{}'::jsonb),
    'practice', coalesce((select jsonb_object_agg(chapter_id, jsonb_build_object('tried', tried, 'correct', right_now)) from prac), '{}'::jsonb))
$$;

grant select on public.pyq_practice, public.topic_quizzes to authenticated;
grant all on public.pyq_practice, public.topic_quizzes to service_role;
revoke all on public.pyq_practice, public.topic_quizzes from anon;
revoke execute on function public.chapter_codes(uuid), public.pyq_public(public.questions), public.pyq_counts(uuid),
  public.pyq_questions(uuid, text, int), public.pyq_check(uuid, uuid, text), public.start_topic_quiz(uuid, int),
  public.submit_topic_quiz(uuid, jsonb), public.my_course_points(uuid) from anon, public;
grant execute on function public.chapter_codes(uuid), public.pyq_public(public.questions), public.pyq_counts(uuid),
  public.pyq_questions(uuid, text, int), public.pyq_check(uuid, uuid, text), public.start_topic_quiz(uuid, int),
  public.submit_topic_quiz(uuid, jsonb), public.my_course_points(uuid) to authenticated, service_role;

-- Make the API notice the new column and functions straight away.
notify pgrst, 'reload schema';
