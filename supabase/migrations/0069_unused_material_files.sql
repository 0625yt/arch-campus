-- Files in the materials bucket that nothing in the app can open any more.
--
-- Before: a file stayed forever when registration never finished (closed tab, failed insert),
-- when a delete reached the database but not Storage, or when a merge finished after its
-- material was deleted. It was on no screen but still counted in owner_storage_bytes (0066).
--
-- Now: this function lists those files and the API deletes them through the Storage API when
-- UNUSED_FILE_CLEANUP=on. The function itself only reads. A file is listed only if ALL hold:
--   1. Its name is one the upload flow makes: <owner>/<uuid>[-merged][.ext]. Assignment PDFs
--      (assignment-<uuid>.pdf) are left out: a draft kept only on a student's device can still
--      point at one, and the server cannot see that.
--   2. It has not been written for 7 days. Registration refuses files older than 6 days
--      (assertRegistrableUploads in src/lib/storage.ts), so a file on this list can no longer
--      become a material between reading the list and deleting. Keep the two numbers apart.
--   3. No material row has its uuid as id, and no material points at it (displayed file,
--      original before conversion, files that were merged).
--   4. No failure report still needs it: reports of uploads that never became a material keep
--      their file until resolved, reports of a material keep it while that material exists.

create function public.unused_material_files(p_limit integer default 100)
returns table (name text, size_bytes bigint, uploaded_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with candidates as (
    select o.name, o.metadata, o.created_at,
      lower(substring(o.name from 38 for 36)) as file_id
    from storage.objects o
    where o.bucket_id = 'materials'
      and o.name ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(-merged)?([.][^/]*)?$'
      and greatest(o.created_at, o.updated_at) < now() - interval '7 days'
  ),
  in_use as (
    select m.storage_path as path from public.materials m where m.storage_path is not null
    union all
    select m.original_storage_path from public.materials m where m.original_storage_path is not null
    union all
    select source.entry->>'storagePath'
    from public.materials m
    cross join lateral jsonb_array_elements(m.upload_sources) as source(entry)
    union all
    select file.entry->>'storagePath'
    from public.operation_incidents i
    cross join lateral jsonb_array_elements(i.source_files) as file(entry)
    where (file.entry->>'materialId' is null and i.status <> 'resolved')
      or exists (
        select 1 from public.materials m where m.id::text = lower(file.entry->>'materialId')
      )
  )
  select c.name,
    case when jsonb_typeof(c.metadata->'size') = 'number'
      then greatest((c.metadata->>'size')::numeric, 0)::bigint else 0 end,
    c.created_at
  from candidates c
  where not exists (select 1 from public.materials m where m.id::text = c.file_id)
    and not exists (select 1 from in_use u where u.path = c.name)
  order by c.created_at, c.name
  limit least(greatest(coalesce(p_limit, 100), 1), 1000);
$$;

revoke all on function public.unused_material_files(integer) from public, anon, authenticated;
grant execute on function public.unused_material_files(integer) to service_role;

comment on function public.unused_material_files(integer) is
  'service_role 전용, 읽기만 함. materials 버킷에서 어느 자료·신고도 가리키지 않는 오래된 파일 목록.';

notify pgrst, 'reload schema';
