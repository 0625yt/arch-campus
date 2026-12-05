begin;

alter table public.materials
  add column study_period text check (study_period in ('midterm', 'final'));

create function public.list_course_material_library(p_owner uuid, p_course uuid)
returns table (
  id uuid, title text, type text, page_count int, uploaded_at timestamptz, course_id uuid,
  has_summary boolean, study_period text, job_status text
)
language sql stable security invoker set search_path = '' as $$
  select m.id, m.title, m.type, m.page_count, m.uploaded_at, m.course_id,
    coalesce(jsonb_typeof(m.summary_payload) = 'object', false), m.study_period, j.status
  from public.materials m
  left join lateral (
    select status from public.jobs
    where owner_id = p_owner and material_id = m.id
      and tool = case when m.type = 'exam' then 'quiz' else 'summarize' end
    order by created_at desc, id desc limit 1
  ) j on true
  where m.owner_id = p_owner and m.course_id = p_course and m.type <> 'syllabus'
  order by m.uploaded_at desc, m.id;
$$;

create function public.clear_semester_courses(p_owner uuid, p_year int, p_term text, p_ids uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare ids uuid[];
declare affected integer;
begin
  select array_agg(id) into ids from (
    select id from public.courses
    where owner_id = p_owner and category = 'semester' and not archived
      and semester_year = p_year and semester_term = p_term and id = any(p_ids)
    order by id for update
  ) locked;
  if ids is null then return 0; end if;
  delete from public.events where owner_id = p_owner and kind = 'class' and course_id = any(ids);
  delete from public.courses where owner_id = p_owner and id = any(ids);
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.list_course_material_library(uuid, uuid) from public, anon, authenticated;
revoke all on function public.clear_semester_courses(uuid, int, text, uuid[]) from public, anon, authenticated;
grant execute on function public.list_course_material_library(uuid, uuid) to service_role;
grant execute on function public.clear_semester_courses(uuid, int, text, uuid[]) to service_role;

create function public.edit_course_material_selection(
  p_owner uuid, p_course uuid, p_period text, p_ids uuid[], p_delete boolean
) returns table(id uuid, storage_path text, original_storage_path text, upload_sources jsonb)
language plpgsql security invoker set search_path = '' as $$
begin
  if p_period not in ('all','midterm','final','unassigned') or (not p_delete and p_period = 'all') or p_period is null then
    raise exception 'Invalid study period' using errcode = '22023';
  end if;
  if p_delete then
    return query delete from public.materials m
      where m.owner_id = p_owner and m.course_id = p_course and m.type <> 'syllabus' and m.id = any(p_ids)
        and (p_period = 'all' or (p_period = 'unassigned' and m.study_period is null) or m.study_period = p_period)
      returning m.id, m.storage_path, m.original_storage_path, m.upload_sources;
  else
    return query update public.materials m set study_period = nullif(p_period, 'unassigned')
      where m.owner_id = p_owner and m.course_id = p_course and m.type <> 'syllabus' and m.id = any(p_ids)
      returning m.id, null::text, null::text, '[]'::jsonb;
  end if;
end;
$$;
revoke all on function public.edit_course_material_selection(uuid,uuid,text,uuid[],boolean) from public, anon, authenticated;
grant execute on function public.edit_course_material_selection(uuid,uuid,text,uuid[],boolean) to service_role;

alter table public.events add column repeat_frequency text,
  add column repeat_until date,
  add constraint events_repeat_settings_pair check (
    (repeat_frequency is null and repeat_until is null) or
    (repeat_group_id is not null and repeat_until is not null and repeat_frequency is not null
      and repeat_frequency in ('daily','weekly','biweekly','monthly','yearly'))
  );

-- Restore settings for existing series when their surviving indexed dates still reveal the cadence.
with indexed as (
  select owner_id, repeat_group_id, repeat_index, (starts_at at time zone 'Asia/Seoul')::date as day,
    first_value(repeat_index) over w as first_index,
    first_value((starts_at at time zone 'Asia/Seoul')::date) over w as first_day
  from public.events
  where repeat_group_id is not null
  window w as (partition by owner_id, repeat_group_id order by repeat_index)
), inferred as (
  select owner_id, repeat_group_id, max(day) as until,
    case
      when bool_and(day = first_day + (repeat_index - first_index)) then 'daily'
      when bool_and(day = first_day + (repeat_index - first_index) * 7) then 'weekly'
      when bool_and(day = first_day + (repeat_index - first_index) * 14) then 'biweekly'
      when first_index = 0 and bool_and(day = (first_day + (repeat_index - first_index) * interval '1 month')::date) then 'monthly'
      when first_index = 0 and bool_and(day = (first_day + (repeat_index - first_index) * interval '1 year')::date) then 'yearly'
    end as frequency
  from indexed group by owner_id, repeat_group_id, first_index having count(*) > 1
)
update public.events e set repeat_until = i.until, repeat_frequency = i.frequency
from inferred i where i.frequency is not null and e.owner_id = i.owner_id and e.repeat_group_id = i.repeat_group_id;

create function public.reschedule_calendar_repeat(
  p_owner uuid, p_event uuid, p_version timestamptz, p_frequency text, p_until date,
  p_dates jsonb, p_patch jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare selected public.events%rowtype;
declare previous_ids uuid[];
declare new_group uuid;
declare prior_last date;
declare new_count int;
begin
  if jsonb_typeof(p_dates) is distinct from 'array' or jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'Invalid repeat data' using errcode = '22023';
  end if;
  new_count := jsonb_array_length(p_dates);
  if (p_frequency is null and (p_until is not null or new_count <> 1))
    or (p_frequency is not null and (p_until is null or p_frequency not in ('daily','weekly','biweekly','monthly','yearly') or new_count not between 2 and 366)) then
    raise exception 'Invalid repeat interval' using errcode = '22023';
  end if;
  select * into selected from public.events where id = p_event and owner_id = p_owner;
  if not found or selected.kind = 'class' or selected.recurrence_rule is not null then return 0; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_owner::text || ':' || coalesce(selected.repeat_group_id, selected.id)::text, 0)
  );
  select * into selected from public.events where id = p_event and owner_id = p_owner for update;
  if not found then return 0; end if;
  if selected.updated_at is distinct from p_version then
    raise exception 'Calendar event changed' using errcode = '40001';
  end if;

  if selected.repeat_group_id is not null then
    select array_agg(id order by repeat_index) into previous_ids from public.events
      where owner_id = p_owner and repeat_group_id = selected.repeat_group_id and repeat_index >= selected.repeat_index;
    select max((starts_at at time zone 'Asia/Seoul')::date) into prior_last from public.events
      where owner_id = p_owner and repeat_group_id = selected.repeat_group_id and repeat_index < selected.repeat_index;
    update public.events set repeat_until = prior_last
      where owner_id = p_owner and repeat_group_id = selected.repeat_group_id and repeat_index < selected.repeat_index
        and repeat_frequency is not null;
  else
    previous_ids := array[selected.id];
  end if;

  new_group := case when p_frequency is not null then selected.id end;
  -- Clearing the old keys first also handles gaps without transient unique-index collisions.
  update public.events set repeat_group_id = null, repeat_index = null,
    repeat_frequency = null, repeat_until = null
  where owner_id = p_owner and id = any(previous_ids) and repeat_group_id = new_group;
  with dates as (
    select item, ord::int as pos from pg_catalog.jsonb_array_elements(p_dates) with ordinality j(item, ord)
  )
  update public.events e set
    starts_at = (d.item->>'startsAt')::timestamptz,
    ends_at = (d.item->>'endsAt')::timestamptz,
    repeat_group_id = new_group,
    repeat_index = case when new_group is not null then d.pos - 1 end,
    repeat_frequency = p_frequency,
    repeat_until = p_until,
    title = case when p_patch ? 'title' then p_patch->>'title' else e.title end,
    notes = case when p_patch ? 'notes' then p_patch->>'notes' else e.notes end,
    all_day = case when p_patch ? 'all_day' then (p_patch->>'all_day')::boolean else e.all_day end,
    confirmed = case when p_patch ? 'confirmed' then (p_patch->>'confirmed')::boolean else e.confirmed end,
    weight_percent = case when p_patch ? 'weight_percent' then (p_patch->>'weight_percent')::numeric else e.weight_percent end,
    color = case when p_patch ? 'color' then p_patch->>'color' else e.color end,
    location = case when p_patch ? 'location' then p_patch->>'location' else e.location end,
    reminder_minutes = case when p_patch ? 'reminder_minutes' then (p_patch->>'reminder_minutes')::integer else e.reminder_minutes end
  from dates d where e.owner_id = p_owner and e.id = previous_ids[d.pos];

  if array_length(previous_ids, 1) > new_count then
    delete from public.events where owner_id = p_owner and id = any(previous_ids[new_count+1:]);
  elsif array_length(previous_ids, 1) < new_count then
    select * into selected from public.events where id = p_event and owner_id = p_owner;
    insert into public.events (
      owner_id, course_id, source_material_id, kind, title, notes, starts_at, ends_at,
      all_day, weight_percent, confidence, confirmed, color, location, reminder_minutes,
      repeat_group_id, repeat_index, repeat_frequency, repeat_until
    )
    select p_owner, selected.course_id, selected.source_material_id, selected.kind, selected.title,
      selected.notes, (d.item->>'startsAt')::timestamptz, (d.item->>'endsAt')::timestamptz,
      selected.all_day, selected.weight_percent, selected.confidence, selected.confirmed,
      selected.color, selected.location, selected.reminder_minutes,
      new_group, d.ord - 1, p_frequency, p_until
    from pg_catalog.jsonb_array_elements(p_dates) with ordinality d(item, ord)
    where d.ord > array_length(previous_ids, 1);
  end if;
  return new_count;
end;
$$;

revoke all on function public.reschedule_calendar_repeat(uuid, uuid, timestamptz, text, date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.reschedule_calendar_repeat(uuid, uuid, timestamptz, text, date, jsonb, jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
