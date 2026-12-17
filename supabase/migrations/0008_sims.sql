-- 0008: built-in simulators (sims/*.html) with missions that earn points.
--
--   sim_missions   the list of missions and their points (seeded below; one row
--                  per mission in sims/catalog.js). Only these earn points.
--   sim_progress   one row per student per mission: best score, tries, when first done.
--
-- Students write only through record_sim_mission(). Sim points join the course
-- total in my_course_points() when the mission was done on a page of that course.
-- Safe to run more than once.

create table if not exists public.sim_missions (
  sim      text not null,
  mission  text not null,
  title    text not null,
  points   int  not null default 10 check (points between 0 and 100),
  primary key (sim, mission)
);

create table if not exists public.sim_progress (
  student_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  sim            text not null,
  mission        text not null,
  best_score     int  not null default 0,
  tries          int  not null default 1,
  points         int  not null default 0,
  page_id        uuid references public.course_pages (id) on delete set null,
  course_id      uuid references public.courses (id) on delete set null,
  first_done_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (student_id, sim, mission),
  foreign key (sim, mission) references public.sim_missions (sim, mission) on delete cascade
);
create index if not exists sim_progress_course_idx on public.sim_progress (course_id, student_id);

insert into public.sim_missions (sim, mission, title, points) values
  ('motion-graphs', 'steady', 'Steady speed', 10),
  ('motion-graphs', 'match1', 'Graph Match 1', 10),
  ('motion-graphs', 'match2', 'Graph Match 2', 10),
  ('motion-graphs', 'match3', 'Graph Match 3', 10),
  ('motion-graphs', 'myst-a', 'Mystery car: acceleration', 10),
  ('motion-graphs', 'myst-d', 'Mystery car: distance', 10)
on conflict (sim, mission) do update set title = excluded.title, points = excluded.points;

alter table public.sim_missions enable row level security;
alter table public.sim_progress enable row level security;
drop policy if exists sim_missions_select on public.sim_missions;
drop policy if exists sim_progress_select on public.sim_progress;
create policy sim_missions_select on public.sim_missions for select to authenticated using (true);
create policy sim_progress_select on public.sim_progress for select to authenticated using (public.can_view_student(student_id));

-- A student finished a mission. Returns {points, first}: points are given once, on the first finish.
create or replace function public.record_sim_mission(p_sim text, p_mission text, p_score int, p_page uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_points int; v_course uuid; v_first boolean;
  v_score int := greatest(0, least(100, coalesce(p_score, 100)));
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(public.my_role()::text, '') <> 'student' then return jsonb_build_object('points', 0, 'first', false, 'staff', true); end if;
  select points into v_points from public.sim_missions where sim = p_sim and mission = p_mission;
  if v_points is null then raise exception 'Unknown simulator mission'; end if;
  if p_page is not null then
    if not public.can_view_page(p_page) then raise exception 'Page not found'; end if;
    select course_id into v_course from public.course_pages where id = p_page;
  end if;

  v_first := not exists (select 1 from public.sim_progress where student_id = auth.uid() and sim = p_sim and mission = p_mission);
  insert into public.sim_progress as sp (student_id, sim, mission, best_score, points, page_id, course_id)
  values (auth.uid(), p_sim, p_mission, v_score, v_points, p_page, v_course)
  on conflict (student_id, sim, mission) do update
    set best_score = greatest(sp.best_score, excluded.best_score),
        tries = sp.tries + 1,
        page_id = coalesce(sp.page_id, excluded.page_id),
        course_id = coalesce(sp.course_id, excluded.course_id),
        updated_at = now();
  return jsonb_build_object('points', case when v_first then v_points else 0 end, 'first', v_first);
end $$;

-- Missions I have finished in one simulator: ["steady", "match1", ...]
create or replace function public.my_sim_missions(p_sim text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(mission order by mission), '[]'::jsonb)
  from public.sim_progress where student_id = auth.uid() and sim = p_sim
$$;

-- Course points now include simulator missions done on that course's pages.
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
    'sim_points', coalesce((select sum(points) from public.sim_progress where student_id = auth.uid() and course_id = p_course), 0),
    'best', coalesce((select jsonb_object_agg(chapter_id, jsonb_build_object('score', score, 'total', total, 'points', points)) from best), '{}'::jsonb),
    'practice', coalesce((select jsonb_object_agg(chapter_id, jsonb_build_object('tried', tried, 'correct', right_now)) from prac), '{}'::jsonb))
$$;

grant select on public.sim_missions, public.sim_progress to authenticated;
grant all on public.sim_missions, public.sim_progress to service_role;
revoke all on public.sim_missions, public.sim_progress from anon;
revoke execute on function public.record_sim_mission(text, text, int, uuid), public.my_sim_missions(text) from anon, public;
grant execute on function public.record_sim_mission(text, text, int, uuid), public.my_sim_missions(text) to authenticated, service_role;

notify pgrst, 'reload schema';
