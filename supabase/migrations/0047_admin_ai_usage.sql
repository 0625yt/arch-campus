create index if not exists generations_created_owner_idx
  on public.generations (created_at, owner_id);
create index if not exists chat_messages_ai_created_owner_idx
  on public.chat_messages (created_at, owner_id) where role = 'assistant';

-- The application writes these rows with service_role. Client sessions can read
-- their own history under RLS, but cannot create or alter accounting records.
revoke insert, update, delete, truncate on public.generations, public.chat_messages
  from public, anon, authenticated;
drop policy if exists generations_insert_own on public.generations;
drop policy if exists chat_messages_own on public.chat_messages;
create policy chat_messages_select_own on public.chat_messages
  for select to authenticated using (auth.uid() = owner_id);

create or replace function public.get_admin_ai_usage(
  p_start timestamptz,
  p_end timestamptz,
  p_query text,
  p_offset integer,
  p_limit integer
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with usage_rows as (
    select owner_id, input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, cost_usd
    from public.generations
    where created_at >= p_start and created_at < p_end
    union all
    select owner_id, input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, cost_usd
    from public.chat_messages
    where role = 'assistant' and created_at >= p_start and created_at < p_end
  ), account_usage as (
    select owner_id, count(*) as calls,
      coalesce(sum(input_tokens), 0) as input_tokens,
      coalesce(sum(output_tokens), 0) as output_tokens,
      coalesce(sum(cache_read_tokens), 0) as cache_read_tokens,
      coalesce(sum(cache_creation_tokens), 0) as cache_creation_tokens,
      coalesce(sum(cost_usd), 0) as cost_usd
    from usage_rows
    group by owner_id
  ), filtered as (
    select u.id, u.email, p.display_name,
      coalesce(a.calls, 0) as calls,
      coalesce(a.input_tokens, 0) as input_tokens,
      coalesce(a.output_tokens, 0) as output_tokens,
      coalesce(a.cache_read_tokens, 0) as cache_read_tokens,
      coalesce(a.cache_creation_tokens, 0) as cache_creation_tokens,
      coalesce(a.cost_usd, 0) as cost_usd
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join account_usage a on a.owner_id = u.id
    where coalesce(p_query, '') = ''
      or strpos(lower(coalesce(u.email, '')), lower(p_query)) > 0
      or strpos(lower(coalesce(p.display_name, '')), lower(p_query)) > 0
      or u.id::text = p_query
  ), page_accounts as (
    select * from filtered
    order by cost_usd desc, calls desc, id
    offset greatest(p_offset, 0)
    limit least(greatest(p_limit, 1), 100)
  )
  select jsonb_build_object(
    'total_accounts', (select count(*) from auth.users),
    'matching_accounts', (select count(*) from filtered),
    'totals', (
      select jsonb_build_object(
        'active_accounts', count(*),
        'calls', coalesce(sum(calls), 0),
        'input_tokens', coalesce(sum(input_tokens), 0),
        'output_tokens', coalesce(sum(output_tokens), 0),
        'cache_read_tokens', coalesce(sum(cache_read_tokens), 0),
        'cache_creation_tokens', coalesce(sum(cache_creation_tokens), 0),
        'cost_usd', coalesce(sum(cost_usd), 0)
      )
      from account_usage
    ),
    'accounts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.cost_usd desc, a.calls desc, a.id)
      from page_accounts a
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_admin_ai_usage(timestamptz, timestamptz, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_admin_ai_usage(timestamptz, timestamptz, text, integer, integer)
  to service_role;

notify pgrst, 'reload schema';
