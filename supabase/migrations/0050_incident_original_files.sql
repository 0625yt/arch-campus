-- Reference private objects already stored by the upload flow.
alter table public.materials
  add column upload_sources jsonb not null default '[]'
  check (jsonb_typeof(upload_sources) = 'array' and jsonb_array_length(upload_sources) <= 10);

alter table public.operation_incidents
  add column source_files jsonb not null default '[]'
  check (jsonb_typeof(source_files) = 'array' and jsonb_array_length(source_files) <= 20);

create function public.capture_incident_source_files()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  with job_refs as (
    select j.material_id, j.input_params
    from public.jobs j
    where j.id = new.job_id and j.owner_id = new.owner_id
  ),
  material_ids as (
    select material_id as id, 0 as priority from job_refs
    union
    select case when item ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then item::uuid end, 1
    from job_refs
    cross join lateral jsonb_each(case when jsonb_typeof(input_params) = 'object'
      then input_params else '{}'::jsonb end) p(key, value)
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(value) = 'array'
      then value else '[]'::jsonb end) as item
    where key in ('materialIds', 'extraMaterialIds')
  ),
  files as (
    select m.id, m.title, min(material_ids.priority) as priority,
      case when jsonb_array_length(m.upload_sources) > 0 then m.upload_sources
        else jsonb_build_array(jsonb_build_object(
          'storagePath', coalesce(m.original_storage_path, m.storage_path),
          'filename', left(coalesce(m.original_filename, m.title), 300)
        ))
      end as originals
    from material_ids
    join public.materials m on m.id = material_ids.id and m.owner_id = new.owner_id
    group by m.id
  ),
  bounded as (
    select f.id, f.title, f.priority, file.entry, file.position
    from files f
    cross join lateral jsonb_array_elements(f.originals) with ordinality as file(entry, position)
    where left(file.entry->>'storagePath', 37) = new.owner_id::text || '/'
      and jsonb_typeof(file.entry->'filename') = 'string'
    order by f.priority, f.title, f.id, file.position
    limit 20
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'storagePath', entry->>'storagePath', 'filename', left(entry->>'filename', 300), 'materialId', id
  ) order by priority, title, id, position), '[]'::jsonb)
  into new.source_files
  from bounded;
  return new;
end;
$$;

revoke all on function public.capture_incident_source_files() from public, anon, authenticated;
grant execute on function public.capture_incident_source_files() to service_role;

create trigger operation_incident_source_files
before insert on public.operation_incidents
for each row when (new.source = 'job_failure')
execute function public.capture_incident_source_files();

notify pgrst, 'reload schema';
