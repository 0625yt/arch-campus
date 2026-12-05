create table public.operation_incidents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('job_failure', 'upload_failure', 'job_report', 'upload_report')),
  request_id uuid,
  -- Preserve context when the original material or job is deleted.
  job_id uuid,
  material_id uuid,
  material_title text,
  filename text,
  related_materials text[] not null default '{}',
  tool text not null,
  stage text,
  attempt integer,
  error_message text check (length(error_message) <= 1600),
  user_note text check (length(user_note) <= 1000),
  status text not null default 'new' check (status in ('new', 'reviewing', 'resolved')),
  occurred_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check ((source in ('upload_failure', 'upload_report')) = (job_id is null)),
  check ((source in ('job_failure', 'upload_failure')) = (request_id is null)),
  unique (owner_id, request_id)
);

alter table public.operation_incidents enable row level security;
revoke all on table public.operation_incidents from public, anon, authenticated, service_role;
grant select, insert, update (status, reviewed_at) on table public.operation_incidents to service_role;

create index operation_incidents_recent_idx on public.operation_incidents (occurred_at desc, id desc);
create index operation_incidents_job_idx
  on public.operation_incidents (job_id, source, occurred_at desc) where job_id is not null;

-- Store a bounded diagnostic message without credential values or signed URLs.
create function public.operation_incident_error(p_error text)
returns text
language sql immutable strict
set search_path = ''
as $$
  select left(
    regexp_replace(
      regexp_replace(
        regexp_replace(p_error, 'https?://[^[:space:]<>"]+', '[URL]', 'gi'),
        '(Bearer[[:space:]]+)[^[:space:],;"<>]+', '\1[가림]', 'gi'
      ),
      '(api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|authorization|password|secret|token|apikey)["'']?[[:space:]]*[:=][[:space:]]*["'']?[^[:space:],;"''<>]+',
      '\1=[가림]', 'gi'
    ),
    1600
  );
$$;

revoke all on function public.operation_incident_error(text) from public, anon, authenticated;
grant execute on function public.operation_incident_error(text) to service_role;

create function public.sanitize_operation_incident()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.error_message := public.operation_incident_error(new.error_message);
  new.user_note := left(public.operation_incident_error(new.user_note), 1000);
  return new;
end;
$$;

revoke all on function public.sanitize_operation_incident() from public, anon, authenticated;
grant execute on function public.sanitize_operation_incident() to service_role;

create trigger operation_incident_sanitize
before insert on public.operation_incidents
for each row execute function public.sanitize_operation_incident();

create function public.operation_incident_related_materials(p_job public.jobs)
returns text[]
language sql stable
set search_path = ''
as $$
  with refs as (
    select value
    from jsonb_each(case when jsonb_typeof(p_job.input_params) = 'object'
      then p_job.input_params else '{}'::jsonb end) v(key, value)
    where key in ('materialIds', 'extraMaterialIds') and jsonb_typeof(value) = 'array'
  ),
  ids as (
    select distinct case
      when item ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then item::uuid
    end as id
    from refs, lateral jsonb_array_elements_text(refs.value) as item
  )
  select array(
    select left(coalesce(m.original_filename, m.title), 300)
    from ids join public.materials m on m.id = ids.id
    where m.owner_id = p_job.owner_id and m.id is distinct from p_job.material_id
    order by m.title, m.id limit 8
  );
$$;

revoke all on function public.operation_incident_related_materials(public.jobs)
  from public, anon, authenticated;
grant execute on function public.operation_incident_related_materials(public.jobs) to service_role;

create function public.bound_failed_job_checkpoint_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.checkpoint_message := left(new.checkpoint_message, 500);
  return new;
end;
$$;

revoke all on function public.bound_failed_job_checkpoint_message() from public, anon, authenticated;
grant execute on function public.bound_failed_job_checkpoint_message() to service_role;

-- BEFORE triggers run by name. Bound the preview assigned by jobs_status_checkpoint
-- before its column constraint is checked, while keeping the diagnostic message for the log.
create trigger jobs_status_checkpoint_limit
before update of status, retry_count on public.jobs
for each row when (new.status = 'error')
execute function public.bound_failed_job_checkpoint_message();

create function public.capture_operation_job_failure()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  failed_job public.jobs;
  failure_stage text;
  failure_message text;
  failure_at timestamptz;
begin
  -- Direct client updates under jobs RLS are not trusted worker events.
  if current_user in ('anon', 'authenticated') then return null; end if;

  if tg_op = 'UPDATE' then
    if new.retry_count > old.retry_count and new.status = 'pending'
      and old.status in ('pending', 'running') then
      failed_job := old;
      failure_stage := old.checkpoint_stage;
      failure_message := '작업이 중단돼 자동 재시도를 시작했어요.';
      failure_at := clock_timestamp();
    elsif new.status = 'error' and
      (old.status <> 'error' or old.retry_count <> new.retry_count
        or old.error_message is distinct from new.error_message) then
      failed_job := new;
      failure_stage := case when old.status <> 'error' then nullif(old.checkpoint_stage, 'queued') end;
    end if;
  elsif new.status = 'error' then
    failed_job := new;
  end if;

  if failed_job.id is null then return null; end if;

  insert into public.operation_incidents (
    owner_id, source, job_id, material_id, material_title, filename, related_materials, tool, stage,
    attempt, error_message, occurred_at
  )
  select failed_job.owner_id, 'job_failure', failed_job.id, m.id, left(m.title, 300),
    left(m.original_filename, 300), public.operation_incident_related_materials(failed_job),
    failed_job.tool, failure_stage, failed_job.retry_count + 1,
    coalesce(failure_message, failed_job.error_message),
    coalesce(failure_at, failed_job.finished_at, clock_timestamp())
  from (select 1) as entry
  left join public.materials m on m.id = failed_job.material_id and m.owner_id = failed_job.owner_id;

  return null;
end;
$$;

revoke all on function public.capture_operation_job_failure() from public, anon, authenticated;
grant execute on function public.capture_operation_job_failure() to service_role;

create trigger jobs_operation_failure
after insert or update of status, retry_count, error_message on public.jobs
for each row execute function public.capture_operation_job_failure();

-- Recover the failure information still present on jobs at migration time.
insert into public.operation_incidents (
  owner_id, source, job_id, material_id, material_title, filename, related_materials, tool, stage,
  attempt, error_message, occurred_at
)
select j.owner_id, 'job_failure', j.id, m.id, left(m.title, 300),
  left(m.original_filename, 300), public.operation_incident_related_materials(j), j.tool,
  (
    select checkpoint->>'stage'
    from jsonb_array_elements(j.checkpoint_history) with ordinality as h(checkpoint, position)
    where checkpoint->>'stage' not in ('failed', 'completed', 'cancelled')
    order by position desc limit 1
  ),
  j.retry_count + 1, j.error_message,
  coalesce(j.finished_at, j.checkpoint_updated_at)
from public.jobs j
left join public.materials m on m.id = j.material_id and m.owner_id = j.owner_id
where j.status = 'error';

notify pgrst, 'reload schema';
