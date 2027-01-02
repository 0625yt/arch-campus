-- 공유 학사일정이 없는 학교는 학생이 공식 일정을 올리고, 관리자가 확인하면 같은 학교 학생에게 보인다.
--
-- 접근 모델: 서버(service_role)만 읽고 쓴다. 제출 API는 세션의 user id만 쓴다.
-- 올린 파일은 저장하지 않고 읽어 낸 일정만 남긴다.

create table public.university_calendar_submissions (
  id uuid primary key default gen_random_uuid(),
  university_id text not null references public.universities (id) on delete cascade,
  academic_year smallint not null check (academic_year between 2020 and 2100),
  submitted_by uuid references public.profiles (id) on delete set null,
  source_url text check (source_url like 'https://%'),
  source_kind text not null check (source_kind in ('url', 'file')),
  events jsonb not null check (jsonb_typeof(events) = 'array' and jsonb_array_length(events) > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index university_calendar_submissions_one_pending
  on public.university_calendar_submissions (submitted_by, university_id, academic_year)
  where status = 'pending';
create index university_calendar_submissions_review
  on public.university_calendar_submissions (status, university_id, academic_year);

alter table public.university_calendar_submissions enable row level security;
revoke all on public.university_calendar_submissions from public, anon, authenticated;
grant select, insert, update, delete on public.university_calendar_submissions to service_role;
-- 0049 only granted reads on the shared tables; approval writes them.
grant insert, update on public.university_calendar_feeds to service_role;
grant insert on public.university_academic_events to service_role;

-- A replacement gets a new id, so an approval never applies to events the admin did not see.
create function public.replace_calendar_submission(
  p_university_id text,
  p_academic_year smallint,
  p_user_id uuid,
  p_source_url text,
  p_source_kind text,
  p_events jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || p_university_id || p_academic_year::text, 0)
  );
  delete from public.university_calendar_submissions
  where submitted_by = p_user_id and university_id = p_university_id
    and academic_year = p_academic_year and status = 'pending';
  insert into public.university_calendar_submissions
    (university_id, academic_year, submitted_by, source_url, source_kind, events)
  values (p_university_id, p_academic_year, p_user_id, p_source_url, p_source_kind, p_events)
  returning id into new_id;
  return new_id;
end;
$$;

-- Returns 'ok', 'not_found' (gone or already reviewed) or 'no_source' (no https page to cite).
-- Pending submissions with the same events are one review item and are decided together.
create function public.review_calendar_submission(
  p_id uuid,
  p_reviewer uuid,
  p_approve boolean
) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  target public.university_calendar_submissions;
  homepage_url text;
  feed_url text;
begin
  select * into target from public.university_calendar_submissions
  where id = p_id and status = 'pending' for update;
  if not found then
    return 'not_found';
  end if;

  if p_approve then
    select homepage into homepage_url from public.universities where id = target.university_id;
    feed_url := coalesce(target.source_url, case when homepage_url like 'https://%' then homepage_url end);
    if feed_url is null then
      return 'no_source';
    end if;

    -- A homepage fallback never overwrites a calendar address that is already there.
    insert into public.university_calendar_feeds (university_id, academic_year, source_url)
    values (target.university_id, target.academic_year, feed_url)
    on conflict (university_id, academic_year) do update
    set source_url = coalesce(target.source_url, public.university_calendar_feeds.source_url),
        checked_at = now();

    insert into public.university_academic_events
      (university_id, academic_year, starts_on, ends_on, title)
    select target.university_id, target.academic_year, (e->>'start')::date, (e->>'end')::date, e->>'title'
    from jsonb_array_elements(target.events) as e
    on conflict do nothing;
  end if;

  update public.university_calendar_submissions
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = p_reviewer,
      reviewed_at = now()
  where status = 'pending' and university_id = target.university_id
    and academic_year = target.academic_year and events = target.events;
  return 'ok';
end;
$$;

revoke all on function public.replace_calendar_submission(text, smallint, uuid, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.review_calendar_submission(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.replace_calendar_submission(text, smallint, uuid, text, text, jsonb)
  to service_role;
grant execute on function public.review_calendar_submission(uuid, uuid, boolean) to service_role;
