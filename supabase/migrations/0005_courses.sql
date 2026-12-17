-- =====================================================================
-- Courses (Canvas-style notes)
--   courses -> course_chapters -> course_pages
--   page_progress   : which pages each student has opened / completed
--   poll_votes      : answers to polls placed on pages
--   portal_settings : universal content style (headings, fonts, ...)
--   storage bucket  : course-media (images, GIFs, files used on pages)
-- Run once in the Supabase SQL Editor after 0001-0004. Safe to re-run.
-- =====================================================================

create table if not exists public.courses (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  subtitle     text,
  description  text,
  levels       public.course_level[] not null default '{}',  -- which classes see it
  icon         text not null default '⚛',
  color        text not null default 'cyan',                 -- cover gradient
  published    boolean not null default false,
  sort_order   int not null default 0,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.course_chapters (
  id             uuid primary key default gen_random_uuid(),
  course_id      uuid not null references public.courses (id) on delete cascade,
  title          text not null,
  summary        text,
  syllabus_code  text references public.chapters (code) on delete set null,  -- optional link to P1..P25 / A1..
  published      boolean not null default true,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now()
);
create index if not exists course_chapters_course_idx on public.course_chapters (course_id, sort_order);

create table if not exists public.course_pages (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,  -- filled from the chapter
  chapter_id  uuid not null references public.course_chapters (id) on delete cascade,
  title       text not null,
  kind        text not null default 'notes' check (kind in ('notes', 'simulation', 'video', 'practice', 'quiz')),
  content     text not null default '',
  editor      text not null default 'composer' check (editor in ('composer', 'code')),
  minutes     int,
  published   boolean not null default true,
  sort_order  int not null default 0,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists course_pages_chapter_idx on public.course_pages (chapter_id, sort_order);
create index if not exists course_pages_course_idx on public.course_pages (course_id);

create table if not exists public.page_progress (
  student_id    uuid not null references public.profiles (id) on delete cascade,
  page_id       uuid not null references public.course_pages (id) on delete cascade,
  course_id     uuid not null references public.courses (id) on delete cascade,
  status        text not null check (status in ('started', 'done')),
  first_seen    timestamptz not null default now(),
  completed_at  timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (student_id, page_id)
);
create index if not exists page_progress_course_idx on public.page_progress (course_id, student_id);

create table if not exists public.poll_votes (
  page_id     uuid not null references public.course_pages (id) on delete cascade,
  poll_key    text not null,
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  choice      smallint not null,
  created_at  timestamptz not null default now(),
  primary key (page_id, poll_key, user_id)
);

create table if not exists public.portal_settings (
  key         text primary key,
  value       jsonb not null default '{}',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);
insert into public.portal_settings (key, value) values ('content_style', '{}') on conflict (key) do nothing;

-- ---------- Triggers ---------------------------------------------------
drop trigger if exists courses_touch on public.courses;
create trigger courses_touch before update on public.courses
  for each row execute function public.touch_updated_at();

create or replace function public.course_page_defaults()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.course_id := (select course_id from public.course_chapters where id = new.chapter_id);
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.updated_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists course_pages_defaults on public.course_pages;
create trigger course_pages_defaults before insert or update on public.course_pages
  for each row execute function public.course_page_defaults();

-- ---------- Access helpers ----------------------------------------------
-- Staff see every course. Students see published courses for the level of
-- any (not archived) class they are in.
create or replace function public.can_view_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() or exists (
    select 1 from public.courses c
    join public.batches b on b.level = any (c.levels) and not b.archived
    join public.batch_students s on s.batch_id = b.id and s.student_id = auth.uid()
    where c.id = p_course and c.published)
$$;

-- Admin edits every course; a teacher edits the courses they created.
create or replace function public.can_edit_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.is_staff()
    and exists (select 1 from public.courses where id = p_course and created_by = auth.uid()))
$$;

-- Can the current user read this page (published, in a published chapter, in a course they see)?
create or replace function public.can_view_page(p_page uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.course_pages p
    join public.course_chapters ch on ch.id = p.chapter_id
    where p.id = p_page and public.can_view_course(p.course_id)
      and (public.is_staff() or (p.published and ch.published)))
$$;

-- ---------- Row Level Security -------------------------------------------
alter table public.courses          enable row level security;
alter table public.course_chapters  enable row level security;
alter table public.course_pages     enable row level security;
alter table public.page_progress    enable row level security;
alter table public.poll_votes       enable row level security;
alter table public.portal_settings  enable row level security;

drop policy if exists courses_select on public.courses;
drop policy if exists courses_insert on public.courses;
drop policy if exists courses_update on public.courses;
drop policy if exists courses_delete on public.courses;
create policy courses_select on public.courses for select to authenticated using (public.can_view_course(id));
create policy courses_insert on public.courses for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid());
create policy courses_update on public.courses for update to authenticated
  using (public.can_edit_course(id)) with check (public.can_edit_course(id));
create policy courses_delete on public.courses for delete to authenticated using (public.can_edit_course(id));

drop policy if exists course_chapters_select on public.course_chapters;
drop policy if exists course_chapters_write on public.course_chapters;
create policy course_chapters_select on public.course_chapters for select to authenticated
  using (public.can_view_course(course_id) and (published or public.is_staff()));
create policy course_chapters_write on public.course_chapters for all to authenticated
  using (public.can_edit_course(course_id)) with check (public.can_edit_course(course_id));

drop policy if exists course_pages_select on public.course_pages;
drop policy if exists course_pages_write on public.course_pages;
create policy course_pages_select on public.course_pages for select to authenticated
  using (public.can_view_page(id));
create policy course_pages_write on public.course_pages for all to authenticated
  using (public.can_edit_course(course_id))
  with check (public.can_edit_course((select c.course_id from public.course_chapters c where c.id = chapter_id)));

-- Progress and votes are written only through the functions below.
drop policy if exists page_progress_select on public.page_progress;
create policy page_progress_select on public.page_progress for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists poll_votes_select on public.poll_votes;
create policy poll_votes_select on public.poll_votes for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists portal_settings_select on public.portal_settings;
drop policy if exists portal_settings_admin on public.portal_settings;
create policy portal_settings_select on public.portal_settings for select to authenticated using (true);
create policy portal_settings_admin on public.portal_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Functions used by the app ---------------------------------------
-- p_status: 'started' (page opened; never downgrades), 'done', or 'undone'.
create or replace function public.set_page_progress(p_page uuid, p_status text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_course uuid; v_title text; v_new text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_status not in ('started', 'done', 'undone') then raise exception 'Bad status'; end if;
  if public.my_role() <> 'student' then return null; end if;  -- staff previews are not tracked
  if not public.can_view_page(p_page) then raise exception 'Page not found'; end if;
  select course_id, title into v_course, v_title from public.course_pages where id = p_page;
  v_new := case when p_status = 'done' then 'done' else 'started' end;

  insert into public.page_progress as pp (student_id, page_id, course_id, status, completed_at)
  values (auth.uid(), p_page, v_course, v_new, case when v_new = 'done' then now() end)
  on conflict (student_id, page_id) do update
    set status = case when p_status = 'started' then pp.status else excluded.status end,
        completed_at = case when p_status = 'started' then pp.completed_at else excluded.completed_at end,
        updated_at = now();

  if p_status = 'done' then
    perform public.log_activity(auth.uid(), 'page_completed', jsonb_build_object('page_id', p_page, 'page', v_title));
  end if;
  return (select status from public.page_progress where student_id = auth.uid() and page_id = p_page);
end $$;

create or replace function public.poll_results(p_page uuid, p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.can_view_page(p_page) then jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(choice, n) from (
        select choice, count(*) n from public.poll_votes where page_id = p_page and poll_key = p_key group by choice) t), '{}'::jsonb),
    'mine', (select choice from public.poll_votes where page_id = p_page and poll_key = p_key and user_id = auth.uid()))
  end
$$;

create or replace function public.poll_vote(p_page uuid, p_key text, p_choice int)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not public.can_view_page(p_page) then raise exception 'Page not found'; end if;
  if p_choice < 0 or p_choice > 20 or length(p_key) > 80 then raise exception 'Bad vote'; end if;
  insert into public.poll_votes (page_id, poll_key, user_id, choice) values (p_page, p_key, auth.uid(), p_choice)
  on conflict (page_id, poll_key, user_id) do update set choice = excluded.choice, created_at = now();
  return public.poll_results(p_page, p_key);
end $$;

-- ---------- Storage: course media (public read, staff write) -----------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-media', 'course-media', true, 52428800)
on conflict (id) do nothing;

drop policy if exists "course media read" on storage.objects;
drop policy if exists "course media staff insert" on storage.objects;
drop policy if exists "course media staff update" on storage.objects;
drop policy if exists "course media staff delete" on storage.objects;
create policy "course media read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'course-media');
create policy "course media staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-media' and public.is_staff());
create policy "course media staff update" on storage.objects for update to authenticated
  using (bucket_id = 'course-media' and public.is_staff());
create policy "course media staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'course-media' and public.is_staff());

-- ---------- Privileges (new Supabase projects need these spelled out) --------
grant select, insert, update, delete on public.courses, public.course_chapters, public.course_pages,
  public.page_progress, public.poll_votes, public.portal_settings to authenticated;
grant all on public.courses, public.course_chapters, public.course_pages,
  public.page_progress, public.poll_votes, public.portal_settings to service_role;
revoke all on public.courses, public.course_chapters, public.course_pages,
  public.page_progress, public.poll_votes, public.portal_settings from anon;
grant execute on function public.can_view_course(uuid), public.can_edit_course(uuid), public.can_view_page(uuid),
  public.set_page_progress(uuid, text), public.poll_results(uuid, text), public.poll_vote(uuid, text, int)
  to authenticated, service_role;
revoke execute on function public.set_page_progress(uuid, text), public.poll_results(uuid, text),
  public.poll_vote(uuid, text, int) from anon, public;
