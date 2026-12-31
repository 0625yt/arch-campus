-- 강의 녹음을 문제·복습·질문에 쓰기 위한 자료 연결, 그리고 중단된 받아쓰기의 시간 예약 유지.
--
-- 1) material_id: 받아쓰기 글을 담은 materials 행 하나. 문제 만들기와 AI 질문은 자료 단위로
--    움직이므로, 강의 하나가 자료 하나를 갖는다. 자료를 지우면 연결만 풀리고 다음에 다시 만든다.
-- 2) 0065의 남은 틈: 함수가 받아쓰는 도중 강제로 꺼지면 예약한 분이 8분 뒤 사라졌다. 이제 그
--    녹음은 다시 시도하거나 지울 때까지 이번 달 사용량으로 센다. 다시 시도하면 자기 몫은
--    빼고 세므로 학생이 두 번 내지 않는다. 비용이 끝없이 늘지 않게 세 번 꺼지면 멈춘다.
--    이미 generations에 청구분을 남긴 실행은 예약으로 다시 세지 않는다.
-- 3) delete_lecture_recording: 처리권 확인, 녹음 삭제, 받아쓰기 자료 삭제를 한 트랜잭션에서 한다.
--    거절된 삭제가 자료에 달린 질문 대화를 먼저 지우는 일이 없게 한다.

alter table public.lecture_recordings
  add column material_id uuid references public.materials(id) on delete set null,
  add column stalled_runs smallint not null default 0 check (stalled_runs >= 0);

create unique index lecture_recordings_material_idx
  on public.lecture_recordings (material_id)
  where material_id is not null;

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
        -- Running now, or killed mid-call this month: the provider may have billed it.
        and r.processing_started_at >= least(p_stale_before, p_month_start)
        and r.id is distinct from p_exclude_recording
        -- A run that already logged its bill is in the sum above.
        and not exists (
          select 1
          from public.generations g
          where g.owner_id = r.owner_id
            and g.tool = 'lecture-transcribe'
            and g.created_at >= r.processing_started_at
            and g.payload->>'recordingId' = r.id::text
            and jsonb_typeof(g.payload->'billedSeconds') = 'number'
            and (g.payload->>'billedSeconds')::numeric > 0
        )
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
  v_stalled boolean;
  v_stalled_runs integer;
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

  select r.duration_seconds,
         r.status = 'processing' and r.stage = 'transcribing',
         r.stalled_runs
    into v_duration, v_stalled, v_stalled_runs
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

  -- Each killed run may have been billed, so the same recording gets three runs at most.
  if v_stalled and v_stalled_runs >= 2 then
    return query select 'stalled'::text, null::timestamptz, null::integer;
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
      stalled_runs = case when v_stalled then v_stalled_runs + 1 else v_stalled_runs end,
      processing_started_at = v_now,
      updated_at = v_now
  where id = p_recording_id and owner_id = p_owner_id;

  return query select 'claimed'::text, v_now, v_used;
end;
$$;

create function public.delete_lecture_recording(
  p_owner_id uuid,
  p_recording_id uuid,
  p_stale_before timestamptz
)
returns table (
  result text,
  was_transcribing boolean,
  duration_seconds integer,
  processing_started_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.lecture_recordings%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- A claim on this recording waits for this lock, or is seen here as a live run.
  select * into v_row
  from public.lecture_recordings r
  where r.id = p_recording_id and r.owner_id = p_owner_id
  for update;

  if not found then
    return query select 'missing'::text, false, null::integer, null::timestamptz;
    return;
  end if;
  if v_row.status = 'processing' and v_row.processing_started_at >= p_stale_before then
    return query select 'busy'::text, false, null::integer, null::timestamptz;
    return;
  end if;

  delete from public.lecture_recordings r where r.id = v_row.id;
  delete from public.materials m
  where m.id = v_row.material_id and m.owner_id = p_owner_id;

  return query select
    'deleted'::text,
    v_row.status = 'processing' and v_row.stage is not distinct from 'transcribing',
    v_row.duration_seconds,
    v_row.processing_started_at;
end;
$$;

revoke all on function public.delete_lecture_recording(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.delete_lecture_recording(uuid, uuid, timestamptz)
  to service_role;

comment on function public.delete_lecture_recording(uuid, uuid, timestamptz) is
  'service_role 전용. 처리 중이 아닌 녹음과 그 받아쓰기 자료를 함께 지운다.';
comment on column public.lecture_recordings.material_id is
  '받아쓰기 글을 담은 자료. 문제·복습·AI 질문이 이 자료를 쓴다.';
comment on column public.lecture_recordings.stalled_runs is
  '받아쓰는 도중 서버 함수가 꺼진 뒤 다시 시작한 횟수.';

notify pgrst, 'reload schema';
