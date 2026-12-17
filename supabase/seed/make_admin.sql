-- Make an existing login the Admin.
-- 1) Create the user first: Supabase dashboard > Authentication > Users > Add user (tick Auto Confirm).
-- 2) Put that email below and run this in the SQL editor.
update public.profiles
   set role = 'admin', full_name = 'Your Name'
 where email = 'you@example.com';

-- Check:
select id, email, role, full_name from public.profiles where role = 'admin';
