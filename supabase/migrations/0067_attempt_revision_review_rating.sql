-- Two lost-write fixes found in the 12/23 full review.
--
-- 1) quiz_attempts.revision
--    Before: saving an answer read the attempt's results, merged the new answer in the
--    server, and wrote the whole array back. Two tabs on the same attempt, or an answer
--    save overlapping "정답 인정" (self-assessment), could each read the same array and the
--    later write erased the other's answer.
--    Now: every write bumps revision and only succeeds if revision is still the value it
--    read (compare-and-set). The loser reads again and merges on top. Existing rows start
--    at 0, so nothing has to be backfilled.
--
-- 2) apply_review_rating()
--    Before: rating a review card updated review_cards, then inserted review_logs in a
--    second request. If the log insert failed the API said "failed" although the card had
--    already moved, and pressing again applied the rating twice. Two ratings at once could
--    also both start from the same card state.
--    Now: the card update and its log row are one transaction, and the update only applies
--    if the card is still in the state the server scheduled from (updated_at unchanged, or
--    the card still absent). Otherwise it returns null and the server reads again.
--
-- 3) update_course_and_classes()
--    Before: editing a course's time, name or room from home changed only the course. The
--    calendar reads class times from events, so it kept the old times.
--    Now: the course edit and its class events change in one transaction, under a lock on
--    the course row. With new weekly times (p_rows; a save that resends the same schedule
--    sends none, so single classes moved or cancelled on the calendar stay), class events from p_from on that are
--    not in the new times are removed and missing ones added; classes whose time did not
--    change keep their row (and their own reminder). Classes before p_from keep the time they
--    were held at. A new name retitles every class of the course; a new room moves upcoming
--    classes that showed the old room. If the course's schedule is no longer the one the
--    server built p_rows from, nothing changes and 'conflict' comes back so it can rebuild.

alter table public.quiz_attempts
  add column if not exists revision integer not null default 0;

create or replace function public.apply_review_rating(
  p_owner_id uuid,
  p_quiz_id uuid,
  p_question_id integer,
  p_expected_updated_at timestamptz,
  p_card jsonb,
  p_log jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card_id uuid;
begin
  if p_expected_updated_at is null then
    insert into public.review_cards (
      owner_id, quiz_id, question_id, due_at, stability, difficulty, scheduled_days,
      learning_steps, reps, lapses, state, last_review_at, updated_at
    ) values (
      p_owner_id, p_quiz_id, p_question_id,
      (p_card->>'due_at')::timestamptz,
      (p_card->>'stability')::double precision,
      (p_card->>'difficulty')::double precision,
      (p_card->>'scheduled_days')::integer,
      (p_card->>'learning_steps')::integer,
      (p_card->>'reps')::integer,
      (p_card->>'lapses')::integer,
      (p_card->>'state')::smallint,
      (p_card->>'last_review_at')::timestamptz,
      (p_card->>'updated_at')::timestamptz
    )
    on conflict (owner_id, quiz_id, question_id) do nothing
    returning id into v_card_id;
  else
    update public.review_cards set
      due_at = (p_card->>'due_at')::timestamptz,
      stability = (p_card->>'stability')::double precision,
      difficulty = (p_card->>'difficulty')::double precision,
      scheduled_days = (p_card->>'scheduled_days')::integer,
      learning_steps = (p_card->>'learning_steps')::integer,
      reps = (p_card->>'reps')::integer,
      lapses = (p_card->>'lapses')::integer,
      state = (p_card->>'state')::smallint,
      last_review_at = (p_card->>'last_review_at')::timestamptz,
      updated_at = (p_card->>'updated_at')::timestamptz
    where owner_id = p_owner_id and quiz_id = p_quiz_id and question_id = p_question_id
      and updated_at = p_expected_updated_at
    returning id into v_card_id;
  end if;

  -- Someone else changed the card first: the caller re-reads and schedules again.
  if v_card_id is null then
    return null;
  end if;

  insert into public.review_logs (
    owner_id, card_id, rating, previous_state, previous_due_at, reviewed_at,
    scheduled_days, stability, difficulty
  ) values (
    p_owner_id, v_card_id,
    (p_log->>'rating')::smallint,
    (p_log->>'previous_state')::smallint,
    (p_log->>'previous_due_at')::timestamptz,
    (p_log->>'reviewed_at')::timestamptz,
    (p_log->>'scheduled_days')::integer,
    (p_log->>'stability')::double precision,
    (p_log->>'difficulty')::double precision
  );
  return v_card_id;
end;
$$;

revoke all on function public.apply_review_rating(uuid, uuid, integer, timestamptz, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_review_rating(uuid, uuid, integer, timestamptz, jsonb, jsonb)
  to service_role;

comment on function public.apply_review_rating(uuid, uuid, integer, timestamptz, jsonb, jsonb) is
  'service_role 전용. 복습 카드 갱신과 복습 기록 저장을 한 번에. 카드가 읽은 뒤 바뀌었으면 null.';

create or replace function public.update_course_and_classes(
  p_owner_id uuid,
  p_course_id uuid,
  p_patch jsonb,
  p_expected_schedule jsonb,
  p_from timestamptz,
  p_rows jsonb
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course public.courses%rowtype;
  v_name text;
  v_location text;
begin
  select * into v_course from public.courses
    where id = p_course_id and owner_id = p_owner_id
    for update;
  if not found then
    return 'not_found';
  end if;
  -- The server decided from p_expected_schedule whether the weekly times change (p_rows)
  -- or stay (null, so moved or cancelled single classes are kept). If another save changed
  -- the schedule since, that decision is stale.
  if p_patch ? 'schedule' and v_course.schedule is distinct from p_expected_schedule then
    return 'conflict';
  end if;

  update public.courses set
    name = case when p_patch ? 'name' then p_patch->>'name' else name end,
    professor = case when p_patch ? 'professor' then p_patch->>'professor' else professor end,
    location = case when p_patch ? 'location' then p_patch->>'location' else location end,
    color = case when p_patch ? 'color' then p_patch->>'color' else color end,
    target_grade = case when p_patch ? 'target_grade' then p_patch->>'target_grade'
      else target_grade end,
    credits = case when p_patch ? 'credits' then (p_patch->>'credits')::numeric else credits end,
    grade = case when p_patch ? 'grade' then p_patch->>'grade' else grade end,
    schedule = case when p_patch ? 'schedule' then
        case when jsonb_typeof(p_patch->'schedule') = 'null' then null else p_patch->'schedule' end
      else schedule end
  where id = p_course_id and owner_id = p_owner_id
  returning name, location into v_name, v_location;

  if p_rows is not null then
    delete from public.events e
    where e.owner_id = p_owner_id and e.course_id = p_course_id and e.kind = 'class'
      and e.starts_at >= p_from
      and not exists (
        select 1 from jsonb_array_elements(p_rows) r
        where (r->>'starts_at')::timestamptz = e.starts_at
          and (r->>'ends_at')::timestamptz is not distinct from e.ends_at
      );
    insert into public.events (
      owner_id, course_id, source_material_id, kind, title, notes, starts_at, ends_at,
      all_day, confidence, confirmed, reminder_minutes
    )
    select distinct on ((r->>'starts_at')::timestamptz, (r->>'ends_at')::timestamptz)
      p_owner_id, p_course_id, nullif(r->>'source_material_id', '')::uuid, 'class',
      v_name, r->>'notes', (r->>'starts_at')::timestamptz, (r->>'ends_at')::timestamptz,
      false, 1, true, (r->>'reminder_minutes')::integer
    from jsonb_array_elements(p_rows) r
    where (r->>'starts_at')::timestamptz >= p_from
      and not exists (
        select 1 from public.events e
        where e.owner_id = p_owner_id and e.course_id = p_course_id and e.kind = 'class'
          and e.starts_at = (r->>'starts_at')::timestamptz
          and e.ends_at is not distinct from (r->>'ends_at')::timestamptz
      );
  end if;

  if v_name is distinct from v_course.name then
    update public.events set title = v_name
    where owner_id = p_owner_id and course_id = p_course_id and kind = 'class';
  end if;
  if v_location is distinct from v_course.location then
    update public.events set notes = v_location
    where owner_id = p_owner_id and course_id = p_course_id and kind = 'class'
      and starts_at >= p_from and notes is not distinct from v_course.location;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.update_course_and_classes(uuid, uuid, jsonb, jsonb, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_course_and_classes(uuid, uuid, jsonb, jsonb, timestamptz, jsonb)
  to service_role;

comment on function public.update_course_and_classes(uuid, uuid, jsonb, jsonb, timestamptz, jsonb) is
  'service_role 전용. 과목 수정과 캘린더 수업 일정 맞추기를 한 번에. 시간표가 읽은 뒤 바뀌었으면 conflict.';

notify pgrst, 'reload schema';
