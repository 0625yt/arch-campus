-- Records which terms/privacy version each user agreed to, and the age check.
create table public.user_consents (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  consent_version text not null,
  terms_agreed boolean not null,
  privacy_agreed boolean not null,
  age_14_or_older boolean not null,
  agreed_at timestamptz not null default now(),
  constraint user_consents_required check (terms_agreed and privacy_agreed and age_14_or_older)
);

alter table public.user_consents enable row level security;
revoke all on public.user_consents from anon, authenticated, public;
grant select on public.user_consents to authenticated;
grant select, insert, update on public.user_consents to service_role;

create policy "user_consents_select_own" on public.user_consents
  for select to authenticated using ((select auth.uid()) = owner_id);

-- Access records (IP, browser) are kept for one year, as the privacy policy states.
-- Scheduled only where pg_cron is installed; elsewhere the job is skipped.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'audit-log-retention',
      '17 18 * * *',
      $job$delete from public.audit_log where created_at < now() - interval '1 year'$job$
    );
  else
    raise notice 'pg_cron not installed; audit-log-retention job not scheduled';
  end if;
end
$do$;
