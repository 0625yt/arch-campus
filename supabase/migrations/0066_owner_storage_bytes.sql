-- Total storage per account, for the per-account storage quota.
--
-- Before: uploads were checked per file (60MB) but nothing capped the total an account
-- could keep, so one account could fill the project's storage.
--
-- Now: the API sums the sizes Storage recorded for the account's own objects
-- (`<owner_id>/...` in materials and lecture-audio) before it hands out an upload URL or
-- stores a file. Orphan uploads that never became a material count too: they take space.
-- The range filter on name (text_pattern_ops operators) keeps this an index range scan on
-- Storage's name_prefix_search index instead of a scan of every object.

create or replace function public.owner_storage_bytes(p_owner_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(
    case
      when jsonb_typeof(o.metadata->'size') = 'number'
        then greatest((o.metadata->>'size')::numeric, 0)
      else 0
    end
  ), 0)::bigint
  from storage.objects o
  where o.bucket_id in ('materials', 'lecture-audio')
    and o.name operator(pg_catalog.~>=~) (p_owner_id::text || '/')
    and o.name operator(pg_catalog.~<~) (p_owner_id::text || '0');
$$;

revoke all on function public.owner_storage_bytes(uuid) from public, anon, authenticated;
grant execute on function public.owner_storage_bytes(uuid) to service_role;

comment on function public.owner_storage_bytes(uuid) is
  'service_role 전용. 계정이 materials·lecture-audio 버킷에 둔 파일 크기 합계(바이트). 저장 용량 한도 확인용.';

notify pgrst, 'reload schema';
