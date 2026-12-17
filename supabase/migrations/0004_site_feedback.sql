-- =====================================================================
-- Feedback from the homepage.
-- Anyone (logged out or in) can SEND feedback; nobody but the admin can
-- READ it. Visitors cannot read, change or delete any row, including
-- their own. Run once in the Supabase SQL editor. Safe to run again.
-- =====================================================================
create table if not exists public.site_feedback (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references public.profiles (id) on delete set null default auth.uid(),
  name        text check (name is null or length(name) <= 80),
  class_label text check (class_label is null or length(class_label) <= 40),
  contact     text check (contact is null or length(contact) <= 120),
  kind        text not null default 'idea' check (kind in ('idea', 'bug', 'content', 'praise', 'other')),
  message     text not null check (length(trim(message)) between 3 and 2000),
  is_read     boolean not null default false
);
create index if not exists site_feedback_created_idx on public.site_feedback (created_at desc);

alter table public.site_feedback enable row level security;

drop policy if exists site_feedback_insert on public.site_feedback;
create policy site_feedback_insert on public.site_feedback
  for insert to anon, authenticated
  with check (is_read = false and (user_id is null or user_id = auth.uid()));

drop policy if exists site_feedback_admin_read on public.site_feedback;
create policy site_feedback_admin_read on public.site_feedback
  for select to authenticated using (public.is_admin());

drop policy if exists site_feedback_admin_update on public.site_feedback;
create policy site_feedback_admin_update on public.site_feedback
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists site_feedback_admin_delete on public.site_feedback;
create policy site_feedback_admin_delete on public.site_feedback
  for delete to authenticated using (public.is_admin());

-- Logged-out visitors may only insert into this one table.
grant usage on schema public to anon;
grant insert on public.site_feedback to anon;
grant select, insert, update, delete on public.site_feedback to authenticated;
