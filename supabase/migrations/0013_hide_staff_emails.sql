-- =====================================================================
-- 0013: students can no longer read email addresses.
--   Before: any logged-in user could read the email column of every
--   profile they can see, so students could find the admin's and the
--   teachers' email addresses through the database.
--   Now: nobody reads profiles.email directly. profile_emails() returns
--   emails to staff (for the people they can see) and to each user for
--   their own account only.
-- Run AFTER the site update that comes with it is live (the old site
-- asks for every column and would stop loading). Safe to run again.
-- =====================================================================
revoke select on public.profiles from authenticated;
grant select (id, role, full_name, username, student_code, is_active, created_at, updated_at)
  on public.profiles to authenticated;

-- {id, email} for the given profiles (or all visible ones when p_ids is null).
create or replace function public.profile_emails(p_ids uuid[] default null)
returns table (id uuid, email text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.email
    from public.profiles p
   where (p_ids is null or p.id = any (p_ids))
     and (p.id = auth.uid()
          or public.is_admin()
          or (public.is_staff() and (p.role in ('admin', 'teacher') or public.can_view_student(p.id))))
$$;
revoke execute on function public.profile_emails(uuid[]) from public, anon;
grant execute on function public.profile_emails(uuid[]) to authenticated, service_role;

notify pgrst, 'reload schema';
