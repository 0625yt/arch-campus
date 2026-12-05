-- The rollup is for operations only. Views run with owner privileges by default.
alter view public.audit_log_daily set (security_invoker = true);
revoke all on table public.audit_log_daily from public, anon, authenticated, service_role;
grant select on table public.audit_log_daily to service_role;

-- Job mutations and AI accounting must always come from the application server.
-- Keep authenticated reads for the owner's UI and Supabase Realtime.
drop policy if exists jobs_modify_own on public.jobs;
drop policy if exists generations_insert_own on public.generations;
revoke all on table public.jobs, public.generations, public.audit_log from public, anon, authenticated, service_role;
grant select on table public.jobs, public.generations, public.audit_log to authenticated;
grant select, insert, update, delete on table public.jobs, public.generations, public.audit_log to service_role;

notify pgrst, 'reload schema';
