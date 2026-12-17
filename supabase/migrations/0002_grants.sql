-- =====================================================================
-- Table and function privileges for the API roles.
-- Newer Supabase projects no longer grant these automatically for new
-- tables, which shows up as "permission denied for table profiles".
-- Row Level Security (0001) still decides which ROWS each user can
-- see or change; these grants only let the roles reach the tables.
-- Safe to run more than once.
-- =====================================================================
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Internal helper: only triggers may write the activity log.
revoke execute on function public.log_activity(uuid, text, jsonb) from public, anon, authenticated;

-- Logged-out visitors get nothing.
revoke all on all tables in schema public from anon;

-- Same rules for anything created later in this schema.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
