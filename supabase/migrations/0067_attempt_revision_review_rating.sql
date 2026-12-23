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

notify pgrst, 'reload schema';
