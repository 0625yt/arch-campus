create table public.assignment_workspaces (
  owner_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('projects', 'drafts') or scope ~ '^chat:[0-9a-f-]{36}$'),
  id uuid not null,
  title text not null check (char_length(title) <= 180),
  version bigint not null,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 1800000),
  primary key (owner_id, scope, id)
);

create index assignment_workspaces_recent
  on public.assignment_workspaces (owner_id, scope, version desc, id);

alter table public.assignment_workspaces enable row level security;
revoke all on public.assignment_workspaces from anon, authenticated, public;
grant all on public.assignment_workspaces to service_role;

create function public.save_assignment_workspace(
  p_owner uuid, p_scope text, p_id uuid, p_title text, p_version bigint, p_snapshot jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  -- Serialize creation for the account quota and updates for multi-device retries.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 0));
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

revoke execute on function public.save_assignment_workspace(uuid, text, uuid, text, bigint, jsonb)
  from anon, authenticated, public;
grant execute on function public.save_assignment_workspace(uuid, text, uuid, text, bigint, jsonb)
  to service_role;

alter table public.events add column assignment_project_id uuid;
