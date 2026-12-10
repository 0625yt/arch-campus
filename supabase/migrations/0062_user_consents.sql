-- Records which terms/privacy version each user agreed to, and the age check.
-- One row per (user, version): a new version adds a row, earlier agreements stay as evidence.
create table if not exists public.user_consents (
  owner_id uuid not null references auth.users(id) on delete cascade,
  consent_version text not null,
  terms_agreed boolean not null,
  privacy_agreed boolean not null,
  age_14_or_older boolean not null,
  agreed_at timestamptz not null default now(),
  primary key (owner_id, consent_version),
  constraint user_consents_required check (terms_agreed and privacy_agreed and age_14_or_older)
);

-- Only the server (service role) reads or writes consent records; no client policy on purpose.
alter table public.user_consents enable row level security;
revoke all on public.user_consents from anon, authenticated, public;
grant select, insert, update on public.user_consents to service_role;

-- Uploads go through server-issued signed upload URLs (after the consent check), which do not
-- need these policies. Dropping them stops direct client uploads that would skip that check.
drop policy if exists "materials_storage_insert_own" on storage.objects;
drop policy if exists "materials_storage_update_own" on storage.objects;

-- Access records (IP, browser) are kept for one year, as the privacy policy states.
-- pg_cron is installed on production; cron.schedule replaces a job with the same name.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'audit-log-retention',
      '17 18 * * *',
      $job$delete from public.audit_log where created_at < now() - interval '1 year'$job$
    );
  else
    raise warning 'pg_cron not installed; audit-log-retention job not scheduled';
  end if;
end
$do$;
