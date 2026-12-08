create table public.assignment_project_deletions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  primary key (owner_id, id)
);

alter table public.assignment_project_deletions enable row level security;
revoke all on public.assignment_project_deletions from anon, authenticated, public;
grant select, insert on public.assignment_project_deletions to service_role;

create function public.delete_assignment_project(p_owner uuid, p_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- The save RPC takes the same lock so delayed saves cannot recreate this project.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 0));
  insert into public.assignment_project_deletions (owner_id, id)
    values (p_owner, p_id) on conflict do nothing;
  delete from public.assignment_workspaces
    where owner_id = p_owner and scope = 'projects' and id = p_id;
  update public.events set assignment_project_id = null
    where owner_id = p_owner and assignment_project_id = p_id;
end;
$$;

revoke execute on function public.delete_assignment_project(uuid, uuid)
  from anon, authenticated, public;
grant execute on function public.delete_assignment_project(uuid, uuid) to service_role;

create function public.unlink_deleted_assignment_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 0));
  if exists (
    select 1 from public.assignment_project_deletions
    where owner_id = new.owner_id and id = new.assignment_project_id
  ) then
    new.assignment_project_id := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.unlink_deleted_assignment_project() from anon, authenticated, public;
create trigger events_unlink_deleted_assignment_project
  before insert on public.events for each row
  when (new.assignment_project_id is not null)
  execute function public.unlink_deleted_assignment_project();

create or replace function public.save_assignment_workspace(
  p_owner uuid, p_scope text, p_id uuid, p_title text, p_version bigint, p_snapshot jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 0));
  if p_scope = 'projects' and exists (
    select 1 from public.assignment_project_deletions where owner_id = p_owner and id = p_id
  ) then
    raise exception 'assignment project deleted' using errcode = 'PT410';
  end if;
  if not exists (select 1 from public.assignment_workspaces
    where owner_id = p_owner and scope = p_scope and id = p_id)
    and (select count(*) from public.assignment_workspaces where owner_id = p_owner) >= 500
  then
    raise exception 'assignment workspace limit reached';
  end if;

  insert into public.assignment_workspaces (owner_id, scope, id, title, version, snapshot)
    values (p_owner, p_scope, p_id, p_title, p_version, p_snapshot)
    on conflict (owner_id, scope, id) do update
      set title = excluded.title, version = excluded.version, snapshot = excluded.snapshot
      where assignment_workspaces.version < excluded.version
         or (assignment_workspaces.version = excluded.version
             and assignment_workspaces.snapshot = excluded.snapshot);
  return found;
end;
$$;
