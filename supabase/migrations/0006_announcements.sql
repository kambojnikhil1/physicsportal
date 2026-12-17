-- =====================================================================
-- Announcements (notices) from teachers to students.
--   * Admin can post to everyone, any class or any student.
--   * Teachers can post only to classes they teach or students in them.
--   * Students see notices aimed at them while they are live
--     (between starts_at and expires_at), and mark them read.
-- Run once in the Supabase SQL editor after 0001-0004 (and any 0005). Safe to run again.
-- =====================================================================

create table if not exists public.announcements (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (length(trim(title)) between 1 and 140),
  body           text check (body is null or length(body) <= 4000),
  kind           text not null default 'general'
                   check (kind in ('general', 'test', 'homework', 'reminder', 'event')),
  priority       text not null default 'normal' check (priority in ('normal', 'important', 'urgent')),
  display        text not null default 'ticker' check (display in ('ticker', 'blink', 'list')),
  audience       text not null default 'targets' check (audience in ('everyone', 'targets')),
  assignment_id  uuid references public.assignments (id) on delete set null,
  link_url       text check (link_url is null or link_url ~* '^https?://'),
  starts_at      timestamptz not null default now(),
  expires_at     timestamptz,
  pinned         boolean not null default false,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at)
);
create index if not exists announcements_live_idx on public.announcements (starts_at desc, expires_at);
drop trigger if exists announcements_touch on public.announcements;
create trigger announcements_touch before update on public.announcements
  for each row execute function public.touch_updated_at();

-- Who a notice is for (when audience = 'targets'): one row per class or student.
create table if not exists public.announcement_targets (
  id               uuid primary key default gen_random_uuid(),
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  batch_id         uuid references public.batches (id) on delete cascade,
  student_id       uuid references public.profiles (id) on delete cascade,
  check ((batch_id is null) <> (student_id is null))
);
create index if not exists announcement_targets_ann_idx on public.announcement_targets (announcement_id);
create index if not exists announcement_targets_batch_idx on public.announcement_targets (batch_id);
create index if not exists announcement_targets_student_idx on public.announcement_targets (student_id);

-- Read receipts (for the unread badge, and so teachers can see who read it).
create table if not exists public.announcement_reads (
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index if not exists announcement_reads_user_idx on public.announcement_reads (user_id);

-- ---------- Helpers ---------------------------------------------------
-- Is this notice aimed at me (ignoring dates)?
create or replace function public.announcement_for_me(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.announcements a where a.id = p_ann and a.audience = 'everyone')
      or exists (
        select 1 from public.announcement_targets t
        where t.announcement_id = p_ann
          and (t.student_id = auth.uid()
               or exists (select 1 from public.batch_students s where s.batch_id = t.batch_id and s.student_id = auth.uid())))
$$;

-- Does a teacher teach any class/student this notice is aimed at?
create or replace function public.announcement_reaches_my_students(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.announcement_targets t
    where t.announcement_id = p_ann
      and (public.teaches_batch(t.batch_id) or public.teaches_student(t.student_id)))
$$;

create or replace function public.can_manage_announcement(p_ann uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or (public.is_staff() and exists (select 1 from public.announcements a where a.id = p_ann and a.created_by = auth.uid()))
$$;

-- ---------- Row Level Security ---------------------------------------
alter table public.announcements        enable row level security;
alter table public.announcement_targets enable row level security;
alter table public.announcement_reads   enable row level security;

-- Staff: admin sees all; teachers see their own and anything aimed at their students.
-- Students: only live notices aimed at them.
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_admin()
    or (public.my_role() = 'teacher' and (created_by = auth.uid() or audience = 'everyone' or public.announcement_reaches_my_students(id)))
    or (public.my_role() = 'student' and starts_at <= now() and (expires_at is null or expires_at > now())
        and public.announcement_for_me(id)));

-- Writes go through save_announcement() below; direct edits allowed only to the author/admin.
drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid() and (audience = 'targets' or public.is_admin()));
drop policy if exists announcements_update on public.announcements;
create policy announcements_update on public.announcements for update to authenticated
  using (public.can_manage_announcement(id))
  with check (public.is_admin() or (public.is_staff() and created_by = auth.uid() and audience = 'targets'));
drop policy if exists announcements_delete on public.announcements;
create policy announcements_delete on public.announcements for delete to authenticated
  using (public.can_manage_announcement(id));

drop policy if exists announcement_targets_select on public.announcement_targets;
create policy announcement_targets_select on public.announcement_targets for select to authenticated
  using (public.is_admin() or public.can_manage_announcement(announcement_id)
         or public.teaches_batch(batch_id) or public.teaches_student(student_id));
drop policy if exists announcement_targets_write on public.announcement_targets;
create policy announcement_targets_write on public.announcement_targets for all to authenticated
  using (public.can_manage_announcement(announcement_id))
  with check (public.can_manage_announcement(announcement_id)
              and (public.is_admin() or public.teaches_batch(batch_id) or public.teaches_student(student_id)));

drop policy if exists announcement_reads_select on public.announcement_reads;
create policy announcement_reads_select on public.announcement_reads for select to authenticated
  using (user_id = auth.uid() or public.can_manage_announcement(announcement_id));
drop policy if exists announcement_reads_insert on public.announcement_reads;
create policy announcement_reads_insert on public.announcement_reads for insert to authenticated
  with check (user_id = auth.uid() and public.announcement_for_me(announcement_id));
drop policy if exists announcement_reads_delete on public.announcement_reads;
create policy announcement_reads_delete on public.announcement_reads for delete to authenticated
  using (user_id = auth.uid());

-- ---------- Save (create or edit) in one step -------------------------
-- p: {id?, title, body, kind, priority, display, audience, assignment_id,
--     link_url, starts_at, expires_at, pinned,
--     batch_ids: [uuid], student_ids: [uuid]}
create or replace function public.save_announcement(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id       uuid := nullif(p->>'id', '')::uuid;
  v_admin    boolean := public.is_admin();
  v_audience text := coalesce(nullif(p->>'audience', ''), 'targets');
  v_batches  uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p->'batch_ids', '[]'::jsonb))::uuid), '{}');
  v_students uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p->'student_ids', '[]'::jsonb))::uuid), '{}');
  b uuid;
begin
  if not public.is_staff() then raise exception 'Only teachers and the admin can post notices.'; end if;
  if v_audience = 'everyone' and not v_admin then raise exception 'Only the admin can post to every student.'; end if;
  if v_audience = 'targets' and cardinality(v_batches) + cardinality(v_students) = 0 then
    raise exception 'Choose at least one class or student.';
  end if;
  if not v_admin then
    foreach b in array v_batches loop
      if not public.teaches_batch(b) then raise exception 'You can only post to classes you teach.'; end if;
    end loop;
    foreach b in array v_students loop
      if not public.teaches_student(b) then raise exception 'You can only post to your own students.'; end if;
    end loop;
  end if;
  if nullif(p->>'assignment_id', '') is not null and not exists (
       select 1 from public.assignments a where a.id = (p->>'assignment_id')::uuid
         and (v_admin or a.assigned_by = auth.uid() or public.teaches_batch(a.batch_id) or public.teaches_student(a.student_id))) then
    raise exception 'That test assignment was not found.';
  end if;

  if v_id is null then
    insert into public.announcements (title, body, kind, priority, display, audience, assignment_id, link_url,
                                      starts_at, expires_at, pinned, created_by)
    values (trim(p->>'title'), nullif(trim(coalesce(p->>'body', '')), ''),
            coalesce(nullif(p->>'kind', ''), 'general'), coalesce(nullif(p->>'priority', ''), 'normal'),
            coalesce(nullif(p->>'display', ''), 'ticker'), v_audience,
            nullif(p->>'assignment_id', '')::uuid, nullif(trim(coalesce(p->>'link_url', '')), ''),
            coalesce(nullif(p->>'starts_at', '')::timestamptz, now()), nullif(p->>'expires_at', '')::timestamptz,
            coalesce((p->>'pinned')::boolean, false), auth.uid())
    returning id into v_id;
  else
    if not public.can_manage_announcement(v_id) then raise exception 'You can only edit your own notices.'; end if;
    update public.announcements set
      title = trim(p->>'title'), body = nullif(trim(coalesce(p->>'body', '')), ''),
      kind = coalesce(nullif(p->>'kind', ''), 'general'), priority = coalesce(nullif(p->>'priority', ''), 'normal'),
      display = coalesce(nullif(p->>'display', ''), 'ticker'), audience = v_audience,
      assignment_id = nullif(p->>'assignment_id', '')::uuid, link_url = nullif(trim(coalesce(p->>'link_url', '')), ''),
      starts_at = coalesce(nullif(p->>'starts_at', '')::timestamptz, starts_at),
      expires_at = nullif(p->>'expires_at', '')::timestamptz,
      pinned = coalesce((p->>'pinned')::boolean, false)
    where id = v_id;
    delete from public.announcement_targets where announcement_id = v_id;
  end if;

  if v_audience = 'targets' then
    insert into public.announcement_targets (announcement_id, batch_id)
      select v_id, x from unnest(v_batches) x;
    insert into public.announcement_targets (announcement_id, student_id)
      select v_id, x from unnest(v_students) x;
  end if;
  return v_id;
end $$;

-- Mark notices as read (ignores ones not aimed at me).
create or replace function public.mark_announcements_read(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  insert into public.announcement_reads (announcement_id, user_id)
  select x, auth.uid() from unnest(p_ids) x
  where auth.uid() is not null and public.announcement_for_me(x)
  on conflict do nothing
$$;

-- ---------- Privileges (new Supabase projects don't grant these) -------
grant select, insert, update, delete on public.announcements, public.announcement_targets, public.announcement_reads to authenticated;
grant all on public.announcements, public.announcement_targets, public.announcement_reads to service_role;
revoke execute on function public.save_announcement(jsonb) from public, anon;
revoke execute on function public.mark_announcements_read(uuid[]) from public, anon;
grant execute on function public.announcement_for_me(uuid), public.announcement_reaches_my_students(uuid),
  public.can_manage_announcement(uuid), public.save_announcement(jsonb), public.mark_announcements_read(uuid[])
  to authenticated, service_role;
