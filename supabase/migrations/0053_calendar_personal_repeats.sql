begin;

alter table public.events
  add column repeat_group_id uuid,
  add column repeat_index smallint,
  add constraint events_repeat_pair check (
    (repeat_group_id is null and repeat_index is null)
    or (repeat_group_id is not null and repeat_index is not null
      and repeat_index between 0 and 365 and kind <> 'class' and recurrence_rule is null)
  );

create unique index events_repeat_group_idx
  on public.events (owner_id, repeat_group_id, repeat_index)
  where repeat_group_id is not null;

-- Materialized occurrences remain ordinary calendar events for reminders and iCalendar.
-- A stable index defines "following", even after an individual occurrence has moved.
create function public.change_calendar_repeat(
  p_owner uuid, p_event uuid, p_scope text, p_delete boolean, p_patch jsonb
) returns integer
language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  selected public.events%rowtype;
  shift_by interval := interval '0 seconds';
  new_duration interval;
  affected integer;
begin
  if p_scope is null or p_scope not in ('this', 'following', 'all') then
    raise exception 'Invalid repeat scope' using errcode = '22023';
  end if;

  select * into selected from public.events
    where id = p_event and owner_id = p_owner and repeat_group_id is not null;
  if not found then return 0; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_owner::text || ':' || selected.repeat_group_id::text, 0)
  );
  select * into selected from public.events
    where id = p_event and owner_id = p_owner and repeat_group_id is not null;
  if not found then return 0; end if;

  if p_delete then
    delete from public.events e
      where e.owner_id = p_owner and e.repeat_group_id = selected.repeat_group_id
        and (p_scope = 'all' or (p_scope = 'following' and e.repeat_index >= selected.repeat_index)
          or e.id = selected.id);
  else
    if p_patch ? 'starts_at' then
      shift_by := (p_patch->>'starts_at')::timestamptz - selected.starts_at;
    end if;
    if p_patch ? 'ends_at' then
      new_duration := (p_patch->>'ends_at')::timestamptz - (selected.starts_at + shift_by);
      if new_duration <= interval '0 seconds' or new_duration > interval '366 days' then
        raise exception 'Invalid event duration' using errcode = '22023';
      end if;
    end if;
    update public.events e set
      starts_at = e.starts_at + shift_by,
      ends_at = case when p_patch ? 'ends_at' then e.starts_at + shift_by + new_duration
        else e.ends_at + shift_by end,
      title = case when p_patch ? 'title' then p_patch->>'title' else e.title end,
      notes = case when p_patch ? 'notes' then p_patch->>'notes' else e.notes end,
      all_day = case when p_patch ? 'all_day' then (p_patch->>'all_day')::boolean else e.all_day end,
      confirmed = case when p_patch ? 'confirmed' then (p_patch->>'confirmed')::boolean else e.confirmed end,
      weight_percent = case when p_patch ? 'weight_percent' then (p_patch->>'weight_percent')::numeric else e.weight_percent end,
      color = case when p_patch ? 'color' then p_patch->>'color' else e.color end,
      location = case when p_patch ? 'location' then p_patch->>'location' else e.location end,
      reminder_minutes = case when p_patch ? 'reminder_minutes' then (p_patch->>'reminder_minutes')::integer else e.reminder_minutes end
      where e.owner_id = p_owner and e.repeat_group_id = selected.repeat_group_id
        and (p_scope = 'all' or (p_scope = 'following' and e.repeat_index >= selected.repeat_index)
          or e.id = selected.id);
  end if;
  get diagnostics affected = row_count;
  return affected;
end;
$$;

create function public.find_saved_calendar_events(p_owner uuid, p_query text)
returns table (id uuid)
language sql stable security invoker set search_path = '' as $$
  select e.id
  from public.events e
  left join public.courses c on c.id = e.course_id and c.owner_id = p_owner
  where e.owner_id = p_owner
    and char_length(trim(p_query)) between 1 and 100
    and not exists (
      select 1
      from pg_catalog.regexp_split_to_table(pg_catalog.lower(trim(p_query)), '[[:space:]]+') as term
      where pg_catalog.strpos(
        pg_catalog.lower(pg_catalog.concat_ws(' ', e.title, c.name, e.location)), term
      ) = 0
    )
  order by (e.starts_at >= now()) desc, case when e.starts_at >= now() then e.starts_at end asc,
    e.starts_at desc, e.id
  limit 51;
$$;

revoke all on function public.change_calendar_repeat(uuid, uuid, text, boolean, jsonb)
  from public, anon, authenticated;
revoke all on function public.find_saved_calendar_events(uuid, text)
  from public, anon, authenticated;
grant execute on function public.change_calendar_repeat(uuid, uuid, text, boolean, jsonb)
  to service_role;
grant execute on function public.find_saved_calendar_events(uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
