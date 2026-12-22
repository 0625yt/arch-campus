-- Reserve monthly transcription minutes atomically.
--
-- Before: the API read this month's used minutes, then claimed the recording in a
-- separate statement. Two different recordings started at the same moment both saw
-- the same remaining minutes, so the monthly limit could be exceeded. The usage sum
-- was also done in the app over at most 2,000 rows.
--
-- Now: one service_role function takes a per-user lock, sums billed seconds
-- (generations, tool lecture-transcribe, payload.billedSeconds) plus recordings that
-- are being transcribed right now, and claims the recording only if it fits. The
-- in-flight recording counts as reserved while it is transcribing: the worker writes
-- its generations row (also for timeouts and late failures) before it moves the stage
-- away from 'transcribing', and a live run cannot be deleted (API returns 409).
-- Remaining gap: a function killed mid-call stops counting after the stale cutoff.

create or replace function public.lecture_seconds_used(
  p_owner_id uuid,
  p_month_start timestamptz,
  p_stale_before timestamptz,
  p_exclude_recording uuid default null
)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((
      select sum(greatest((g.payload->>'billedSeconds')::numeric, 0))
      from public.generations g
      where g.owner_id = p_owner_id
        and g.tool = 'lecture-transcribe'
        and g.created_at >= p_month_start
        and jsonb_typeof(g.payload->'billedSeconds') = 'number'
    ), 0)
    + coalesce((
      select sum(r.duration_seconds)
      from public.lecture_recordings r
      where r.owner_id = p_owner_id
        and r.status = 'processing'
        and r.stage = 'transcribing'
        and r.processing_started_at >= p_stale_before
        and r.id is distinct from p_exclude_recording
    ), 0);
$$;

create or replace function public.claim_lecture_transcription(
  p_owner_id uuid,
  p_recording_id uuid,
  p_month_start timestamptz,
  p_limit_minutes integer,
  p_stale_before timestamptz
)
returns table (
  result text,
  claimed_at timestamptz,
  used_minutes integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duration integer;
  v_used integer;
  -- Millisecond precision so the app's ISO string round-trips exactly.
  v_now timestamptz := date_trunc('milliseconds', now());
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_limit_minutes < 0 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;

  -- One claim at a time per user, across all of their recordings.
  perform pg_advisory_xact_lock(hashtextextended('lecture-minutes:' || p_owner_id::text, 0));

  select r.duration_seconds into v_duration
  from public.lecture_recordings r
  where r.id = p_recording_id
    and r.owner_id = p_owner_id
    and (
      r.status in ('uploading', 'error')
      or (r.status = 'processing' and r.processing_started_at < p_stale_before)
    )
  for update;

  if not found then
    return query select 'busy'::text, null::timestamptz, null::integer;
    return;
  end if;

  -- A stale run of this same recording is being replaced, so it is not counted twice.
  v_used := ceil(
    public.lecture_seconds_used(p_owner_id, p_month_start, p_stale_before, p_recording_id) / 60.0
  )::integer;

  if ceil(v_duration / 60.0) > greatest(p_limit_minutes - v_used, 0) then
    return query select 'limit'::text, null::timestamptz, v_used;
    return;
  end if;

  update public.lecture_recordings
  set status = 'processing',
      stage = 'transcribing',
      error_message = null,
      processing_started_at = v_now,
      updated_at = v_now
  where id = p_recording_id and owner_id = p_owner_id;

  return query select 'claimed'::text, v_now, v_used;
end;
$$;

revoke all on function public.lecture_seconds_used(uuid, timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.lecture_seconds_used(uuid, timestamptz, timestamptz, uuid)
  to service_role;
revoke all on function public.claim_lecture_transcription(uuid, uuid, timestamptz, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.claim_lecture_transcription(uuid, uuid, timestamptz, integer, timestamptz)
  to service_role;

comment on function public.claim_lecture_transcription(uuid, uuid, timestamptz, integer, timestamptz) is
  'service_role 전용. 사용자별 잠금 안에서 이번 달 받아쓰기 사용량(청구+진행 중)을 세고, 한도 안이면 녹음 처리권을 잡는다.';

notify pgrst, 'reload schema';
