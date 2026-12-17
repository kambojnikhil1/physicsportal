-- =====================================================================
-- Optional Phase 1.5 migration: Public Practice & Worksheet Generator
-- Run this in Supabase SQL Editor if you want logged-out visitors and
-- students to practice directly from your imported question bank while
-- still protecting answers on active assigned tests.
-- =====================================================================

-- Allow reading syllabus chapters & paper codes for practice filters.
grant select on public.chapters, public.papers to anon;
drop policy if exists chapters_anon_select on public.chapters;
create policy chapters_anon_select on public.chapters for select to anon using (true);
drop policy if exists papers_anon_select on public.papers;
create policy papers_anon_select on public.papers for select to anon using (true);

-- Safe RPC returning active questions for practice / worksheet generation.
-- Excludes any question belonging to an unrevealed assignment for the caller.
create or replace function public.get_practice_bank(
  p_level public.course_level default null,
  p_chapter text default null,
  p_type public.question_type default null,
  p_difficulty int default null,
  p_limit int default 200
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lim int := greatest(1, least(coalesce(p_limit, 200), 300));
  v_chapters jsonb;
  v_questions jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(c) order by c.sort_order, c.code), '[]'::jsonb)
    into v_chapters
    from public.chapters c;

  select coalesce(jsonb_agg(qrow), '[]'::jsonb)
    into v_questions
    from (
      select
        q.id, q.source_ref, q.type, q.stem, q.options, q.answer,
        q.mark_scheme, q.marks, q.chapter_code, q.topic, q.difficulty,
        q.level, q.images, q.explanation, q.answer_layout
      from public.questions q
      where q.is_active = true
        and (p_level is null or q.level = p_level)
        and (p_chapter is null or q.chapter_code = p_chapter)
        and (p_type is null or q.type = p_type)
        and (p_difficulty is null or q.difficulty = p_difficulty)
        and (
          v_uid is null
          or public.is_staff()
          or not exists (
            select 1
            from public.test_questions tq
            join public.assignments a on a.test_id = tq.test_id
            join public.tests t on t.id = tq.test_id
            where tq.question_id = q.id
              and (
                a.student_id = v_uid
                or exists (select 1 from public.batch_students bs where bs.batch_id = a.batch_id and bs.student_id = v_uid)
              )
              and (
                t.reveal_answers = 'never'
                or (t.reveal_answers = 'after_due' and a.due_at is not null and a.due_at >= now())
              )
          )
        )
      order by q.created_at desc, q.source_ref
      limit v_lim
    ) qrow;

  return jsonb_build_object('chapters', v_chapters, 'questions', v_questions);
end $$;

grant execute on function public.get_practice_bank(
  public.course_level, text, public.question_type, int, int
) to anon, authenticated;
