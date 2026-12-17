-- =====================================================================
-- Written tasks (exam-style questions on course pages)
--   task_submissions : one row per student per task on a page. Students
--                      type (with drawings), upload photos of handwritten
--                      work, or say they handed it in on paper. Teachers
--                      mark: score, total, comment, status.
--   storage bucket   : task-uploads (private). Files live under
--                      <student id>/<page id>/..., readable by the student
--                      and by staff who manage that student.
-- Students write only through save_written_task(); staff through
-- mark_written_task(). Run once in the Supabase SQL Editor after 0001-0012.
-- Safe to re-run.
-- =====================================================================

create table if not exists public.task_submissions (
  id            uuid primary key default gen_random_uuid(),
  page_id       uuid not null references public.course_pages (id) on delete cascade,
  task_key      text not null default 'main',
  course_id     uuid references public.courses (id) on delete cascade,  -- filled from the page
  student_id    uuid not null references public.profiles (id) on delete cascade,
  mode          text check (mode in ('typed', 'photo', 'offline')),
  answer_html   text not null default '',
  files         jsonb not null default '[]',     -- [{ "path": "...", "name": "...", "w": 0, "h": 0 }]
  status        text not null default 'draft'
                check (status in ('draft', 'submitted', 'incomplete', 'not_submitted', 'marked')),
  score         numeric(6, 2),
  total         numeric(6, 2),
  comment       text,
  submitted_at  timestamptz,
  marked_at     timestamptz,
  marked_by     uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (page_id, task_key, student_id)
);
create index if not exists task_submissions_student_idx on public.task_submissions (student_id, updated_at desc);
create index if not exists task_submissions_page_idx on public.task_submissions (page_id, task_key);
create index if not exists task_submissions_course_idx on public.task_submissions (course_id, status);

create or replace function public.task_submission_defaults()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.course_id := (select course_id from public.course_pages where id = new.page_id);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists task_submissions_defaults on public.task_submissions;
create trigger task_submissions_defaults before insert or update on public.task_submissions
  for each row execute function public.task_submission_defaults();

alter table public.task_submissions enable row level security;
-- Students see their own rows; teachers see their students; admin sees all.
drop policy if exists task_submissions_select on public.task_submissions;
create policy task_submissions_select on public.task_submissions for select to authenticated
  using (public.can_view_student(student_id));
drop policy if exists task_submissions_admin_delete on public.task_submissions;
create policy task_submissions_admin_delete on public.task_submissions for delete to authenticated
  using (public.is_admin());

-- ---------- Student: save a draft, submit, or take a submission back ----------
-- p_action: 'save' (draft; a submitted answer stays submitted), 'submit', 'unsubmit'.
create or replace function public.save_written_task(
  p_page uuid, p_key text, p_mode text, p_answer text, p_files jsonb, p_action text default 'save')
returns public.task_submissions language plpgsql security definer set search_path = '' as $$
declare
  v_row public.task_submissions;
  v_old public.task_submissions;
  v_status text;
  v_title text;
  f jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_role() <> 'student' then raise exception 'Only students submit written work'; end if;
  if not public.can_view_page(p_page) then raise exception 'Page not found'; end if;
  if p_action not in ('save', 'submit', 'unsubmit') then raise exception 'Bad action'; end if;
  if p_mode is not null and p_mode not in ('typed', 'photo', 'offline') then raise exception 'Bad mode'; end if;
  p_key := coalesce(nullif(trim(p_key), ''), 'main');
  if length(p_key) > 80 then raise exception 'Bad task'; end if;
  if length(coalesce(p_answer, '')) > 400000 then raise exception 'Your answer is too long. Try fewer or smaller drawings.'; end if;
  p_files := coalesce(p_files, '[]'::jsonb);
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) > 30 then raise exception 'Too many files (30 at most)'; end if;
  for f in select * from jsonb_array_elements(p_files) loop
    if coalesce(f->>'path', '') not like auth.uid()::text || '/%' then raise exception 'Bad file'; end if;
  end loop;

  select * into v_old from public.task_submissions
   where page_id = p_page and task_key = p_key and student_id = auth.uid();
  if found and v_old.status = 'marked' then
    raise exception 'Your teacher has already marked this. Ask them to reopen it if you need to change it.';
  end if;

  v_status := case
    when p_action = 'submit' then 'submitted'
    when p_action = 'unsubmit' then 'draft'
    when v_old.status in ('submitted', 'incomplete') then v_old.status
    else 'draft' end;

  insert into public.task_submissions as t (page_id, task_key, student_id, mode, answer_html, files, status, submitted_at)
  values (p_page, p_key, auth.uid(), p_mode, coalesce(p_answer, ''), p_files, v_status,
          case when p_action = 'submit' then now() end)
  on conflict (page_id, task_key, student_id) do update
    set mode = excluded.mode, answer_html = excluded.answer_html, files = excluded.files,
        status = v_status,
        submitted_at = case when p_action = 'submit' then now() when p_action = 'unsubmit' then null else t.submitted_at end
  returning * into v_row;

  if p_action = 'submit' then
    select title into v_title from public.course_pages where id = p_page;
    perform public.log_activity(auth.uid(), 'task_submitted',
      jsonb_build_object('page_id', p_page, 'page', v_title, 'mode', p_mode));
  end if;
  return v_row;
end $$;

-- ---------- Staff: mark, set status, record work handed in on paper ----------
-- p_status: draft | submitted | incomplete | not_submitted | marked. p_mode 'offline' records paper work.
create or replace function public.mark_written_task(
  p_page uuid, p_key text, p_student uuid, p_status text,
  p_score numeric default null, p_total numeric default null, p_comment text default null, p_mode text default null)
returns public.task_submissions language plpgsql security definer set search_path = '' as $$
declare
  v_row public.task_submissions;
  v_title text;
begin
  if not public.is_staff() then raise exception 'Staff only'; end if;
  if not public.can_manage_student(p_student) then raise exception 'You do not teach this student'; end if;
  if not exists (select 1 from public.course_pages where id = p_page) then raise exception 'Page not found'; end if;
  if p_status not in ('draft', 'submitted', 'incomplete', 'not_submitted', 'marked') then raise exception 'Bad status'; end if;
  if p_mode is not null and p_mode not in ('typed', 'photo', 'offline') then raise exception 'Bad mode'; end if;
  if p_score is not null and p_score < 0 then raise exception 'Score cannot be negative'; end if;
  if p_total is not null and p_total <= 0 then raise exception 'Total marks must be more than 0'; end if;
  if p_score is not null and p_total is not null and p_score > p_total then raise exception 'Score is more than the total'; end if;
  p_key := coalesce(nullif(trim(p_key), ''), 'main');

  insert into public.task_submissions as t (page_id, task_key, student_id, mode, status, score, total, comment,
                                            submitted_at, marked_at, marked_by)
  values (p_page, p_key, p_student, p_mode, p_status, p_score, p_total, nullif(trim(p_comment), ''),
          case when p_status in ('submitted', 'marked') then now() end,
          case when p_status = 'marked' then now() end,
          case when p_status = 'marked' then auth.uid() end)
  on conflict (page_id, task_key, student_id) do update
    set status = excluded.status, score = excluded.score, total = excluded.total, comment = excluded.comment,
        mode = coalesce(excluded.mode, t.mode),
        submitted_at = coalesce(t.submitted_at, case when excluded.status in ('submitted', 'marked') then now() end),
        marked_at = case when excluded.status = 'marked' then now() else null end,
        marked_by = case when excluded.status = 'marked' then auth.uid() else null end
  returning * into v_row;

  if p_status = 'marked' then
    select title into v_title from public.course_pages where id = p_page;
    perform public.log_activity(p_student, 'task_marked',
      jsonb_build_object('page_id', p_page, 'page', v_title, 'score', p_score, 'max', p_total));
  end if;
  return v_row;
end $$;

-- ---------- Staff: class list for one task (students who can see the course) ----------
create or replace function public.written_task_roster(p_page uuid, p_key text default 'main')
returns jsonb language sql stable security definer set search_path = '' as $$
  with pg as (select p.id, p.course_id, c.levels from public.course_pages p join public.courses c on c.id = p.course_id where p.id = p_page),
  kids as (
    select s.student_id, string_agg(distinct b.name, ', ') as classes, array_agg(distinct b.id) as batch_ids
    from pg join public.batches b on b.level = any (pg.levels) and not b.archived
    join public.batch_students s on s.batch_id = b.id
    group by s.student_id
    union
    select t.student_id, null, null from public.task_submissions t where t.page_id = p_page
  ),
  ppl as (
    select student_id, max(classes) as classes, max(batch_ids) as batch_ids
    from kids group by student_id
  )
  select case when public.is_staff() then coalesce(jsonb_agg(jsonb_build_object(
      'student_id', pr.id, 'full_name', pr.full_name, 'username', pr.username, 'student_code', pr.student_code,
      'classes', ppl.classes, 'batch_ids', to_jsonb(ppl.batch_ids), 'submission', to_jsonb(t)
    ) order by pr.full_name), '[]'::jsonb) end
  from ppl
  join public.profiles pr on pr.id = ppl.student_id and pr.role = 'student' and pr.is_active
  left join public.task_submissions t on t.page_id = p_page and t.task_key = coalesce(nullif(trim(p_key), ''), 'main') and t.student_id = pr.id
  where public.can_manage_student(pr.id)
$$;

-- ---------- Storage: task uploads (private) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-uploads', 'task-uploads', false, 15728640,
        array['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

-- First folder of the object name is the student's id.
create or replace function public.task_file_owner(p_name text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then return null;
end $$;

create or replace function public.task_file_marked(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.task_submissions t
    where t.student_id = public.task_file_owner(p_name) and t.status = 'marked'
      and (t.files @> jsonb_build_array(jsonb_build_object('path', p_name)) or position(p_name in t.answer_html) > 0))
$$;

drop policy if exists "task uploads read" on storage.objects;
drop policy if exists "task uploads insert" on storage.objects;
drop policy if exists "task uploads delete" on storage.objects;
create policy "task uploads read" on storage.objects for select to authenticated
  using (bucket_id = 'task-uploads' and public.can_view_student(public.task_file_owner(name)));
create policy "task uploads insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'task-uploads' and public.task_file_owner(name) = auth.uid());
create policy "task uploads delete" on storage.objects for delete to authenticated
  using (bucket_id = 'task-uploads' and (public.is_admin() or (public.task_file_owner(name) = auth.uid()
    -- marked work stays as the teacher saw it
    and not public.task_file_marked(name))));

-- ---------- Privileges ----------
grant select, delete on public.task_submissions to authenticated;
grant all on public.task_submissions to service_role;
revoke all on public.task_submissions from anon;
revoke execute on function public.save_written_task(uuid, text, text, text, jsonb, text),
  public.mark_written_task(uuid, text, uuid, text, numeric, numeric, text, text),
  public.written_task_roster(uuid, text) from anon, public;
grant execute on function public.save_written_task(uuid, text, text, text, jsonb, text),
  public.mark_written_task(uuid, text, uuid, text, numeric, numeric, text, text),
  public.written_task_roster(uuid, text), public.task_file_owner(text), public.task_file_marked(text) to authenticated, service_role;
