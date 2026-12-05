alter table public.operation_incidents
  add column recovery_requested_at timestamptz,
  add column recovery_requested_by uuid references auth.users(id) on delete set null,
  add column recovery_completed_at timestamptz;

create unique index operation_incidents_recovery_once
  on public.operation_incidents (job_id) where recovery_requested_at is not null;

create function public.can_recover_incident(i public.operation_incidents, j public.jobs)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(
    i.status <> 'resolved' and i.source in ('job_failure', 'job_report') and i.attempt = 1
    and i.stage in ('generating-summary', 'generating-quiz', 'extracting-exam')
    and i.job_id = j.id and i.owner_id = j.owner_id
    and j.status = 'error' and j.retry_count = 0 and j.tool in ('summarize','quiz')
    and public.operation_incident_error(j.error_message) = i.error_message
    and (i.error_message ~* '(timeout|timed out|deadline exceeded|gateway timeout|service unavailable|temporarily unavailable|overloaded)'
      or i.error_message ~* '(http|status(code)?|error code)[ :="]+(429|500|502|503|504)\M')
    and exists (select 1 from public.materials m where m.id = j.material_id
      and m.owner_id = j.owner_id and nullif(btrim(m.full_text), '') is not null)
    and not exists (select 1 from public.jobs newer
      where newer.material_id = j.material_id and newer.owner_id = j.owner_id
        and newer.tool = j.tool and newer.id <> j.id
        and (newer.status in ('pending', 'running') or newer.created_at > j.created_at)),
    false
  );
$$;

create function public.get_incident_recovery_states(p_ids uuid[])
returns table (incident_id uuid, recovery_state text, checkpoint_stage text)
language sql stable set search_path = ''
as $$
  select i.id,
    case
      when i.recovery_completed_at is not null then 'completed'
      when i.recovery_requested_at is not null then case j.status
        when 'pending' then 'queued' when 'running' then 'running' else 'failed' end
      when public.can_recover_incident(i,j) then 'available'
      else 'unavailable'
    end,
    case when i.recovery_requested_at is not null then j.checkpoint_stage end
  from public.operation_incidents i
  left join public.jobs j on j.id = i.job_id and j.owner_id = i.owner_id
  where i.id = any(p_ids);
$$;

create function public.request_incident_recovery(p_incident_id uuid, p_admin_id uuid)
returns table (outcome text, job_id uuid, owner_id uuid)
language plpgsql set search_path = ''
as $$
declare
  incident public.operation_incidents;
  failed_job public.jobs;
  requested_at timestamptz := clock_timestamp();
begin
  select * into incident from public.operation_incidents i where i.id = p_incident_id;
  if not found then return query select 'missing'::text, null::uuid, null::uuid; return; end if;

  select * into failed_job from public.jobs j
  where j.id = incident.job_id and j.owner_id = incident.owner_id for update;
  if not found then return query select 'unavailable'::text, null::uuid, null::uuid; return; end if;

  select * into incident from public.operation_incidents i where i.id = p_incident_id for update;
  if incident.recovery_requested_at is not null then
    return query select 'already_requested'::text, null::uuid, null::uuid;
    return;
  end if;
  if not public.can_recover_incident(incident, failed_job) then
    return query select 'unavailable'::text, null::uuid, null::uuid;
    return;
  end if;

  begin
    update public.jobs j set status = 'pending', retry_count = 1,
      started_at = requested_at, finished_at = null, error_message = null
    where j.id = failed_job.id and j.owner_id = failed_job.owner_id;
    update public.operation_incidents i set status = 'reviewing', reviewed_at = requested_at,
      recovery_requested_at = requested_at, recovery_requested_by = p_admin_id
    where i.id = p_incident_id;
  exception when unique_violation then
    return query select 'unavailable'::text, null::uuid, null::uuid;
    return;
  end;
  return query select 'queued'::text, failed_job.id, failed_job.owner_id;
end;
$$;

create function public.complete_incident_recovery()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then return null; end if;
  update public.operation_incidents i set status = 'resolved', reviewed_at = clock_timestamp(),
    recovery_completed_at = clock_timestamp()
  where i.job_id = new.id and i.owner_id = new.owner_id
    and i.recovery_requested_at is not null and i.recovery_completed_at is null;
  return null;
end;
$$;

create trigger jobs_complete_incident_recovery
after update of status on public.jobs
for each row when (old.status <> 'done' and new.status = 'done' and new.retry_count = 1
  and jsonb_typeof(new.result) = 'object')
execute function public.complete_incident_recovery();

-- A scheduler can pick up a request if the HTTP invocation ends before it starts.
create or replace function public.claim_stale_material_job_for_worker(p_owner_id uuid default null)
returns setof public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  candidate public.jobs%rowtype;
begin
  select j.* into candidate from public.jobs j
  join public.operation_incidents i on i.job_id = j.id and i.owner_id = j.owner_id
  where j.status = 'pending' and j.retry_count = 1
    and i.recovery_requested_at is not null
    and (p_owner_id is null or j.owner_id = p_owner_id)
    and j.started_at < clock_timestamp() - interval '30 seconds'
  order by j.started_at, j.id limit 1 for update of j skip locked;
  if found then
    return query update public.jobs set started_at = clock_timestamp() where id = candidate.id returning *;
    return;
  end if;

  select * into candidate from public.jobs
  where status in ('pending', 'running') and tool in ('summarize', 'quiz')
    and (p_owner_id is null or owner_id = p_owner_id)
    and coalesce(started_at, created_at) < clock_timestamp() - interval '8 minutes'
  order by created_at, id limit 1 for update skip locked;
  if not found then return; end if;
  if candidate.retry_count = 0 then
    return query update public.jobs set status = 'pending', retry_count = 1,
      started_at = clock_timestamp(), finished_at = null, error_message = null
    where id = candidate.id returning *;
  else
    return query update public.jobs set status = 'error', finished_at = clock_timestamp(),
      error_message = '자동 재시도도 중단됐어요. 자료를 확인하고 다시 실행해 주세요.'
    where id = candidate.id returning *;
  end if;
end;
$$;

revoke all on function public.can_recover_incident(public.operation_incidents, public.jobs),
  public.get_incident_recovery_states(uuid[]), public.request_incident_recovery(uuid, uuid),
  public.complete_incident_recovery() from public, anon, authenticated;
grant execute on function public.can_recover_incident(public.operation_incidents, public.jobs),
  public.get_incident_recovery_states(uuid[]), public.request_incident_recovery(uuid, uuid),
  public.complete_incident_recovery() to service_role;
grant update (recovery_requested_at, recovery_requested_by, recovery_completed_at)
  on public.operation_incidents to service_role;

notify pgrst, 'reload schema';
