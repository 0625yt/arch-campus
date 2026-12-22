-- Keep the AI cost of material chat answers after the chat is deleted.
--
-- Problem: chat_messages holds the cost of each assistant answer, and the monthly
-- usage / budget / admin RPCs (0030, 0031, 0047) sum it directly. Deleting a chat
-- thread or its material cascades the messages away, so money already spent
-- disappeared from the month and could be spent again.
--
-- Fix: before an assistant row with usage is deleted, copy only its accounting
-- fields (no message text, citations or file names) into generations, which is the
-- immutable usage ledger those RPCs already read. The chat row itself is gone after
-- the delete, so nothing is counted twice. The copy is marked usage_only so the
-- study activity feed does not list it as something the student can reopen.
--
-- Account deletion: when auth.users is deleted the cascade removes the user row
-- first, so the copy is skipped (there is no account left to bill, and generations
-- would cascade away anyway).

create or replace function public.archive_chat_message_usage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Every assistant row is one AI call, even at zero cost, so call counts stay too.
  if old.role <> 'assistant' then
    return old;
  end if;
  if not exists (select 1 from auth.users u where u.id = old.owner_id) then
    return old;
  end if;

  insert into public.generations (
    owner_id, tool, model_id, model_provider, status,
    input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens,
    cost_usd, payload, created_at
  ) values (
    old.owner_id,
    'chat',
    coalesce(old.model_id, 'unknown'),
    case
      when old.model_id like 'claude%' or old.model_id like 'anthropic/%' then 'anthropic'
      when old.model_id like 'gemini%' or old.model_id like 'google/%' then 'google'
      else null
    end,
    'ok',
    old.input_tokens, old.output_tokens, old.cache_read_tokens, old.cache_creation_tokens,
    old.cost_usd,
    -- usage_only keeps the row out of the study activity feed (src/lib/data/activity.ts).
    jsonb_build_object('archived_chat_message', true, 'usage_only', true),
    -- Keep the original time so the cost stays in the month it was spent.
    old.created_at
  );
  return old;
end;
$$;

revoke all on function public.archive_chat_message_usage() from public, anon, authenticated;

drop trigger if exists chat_messages_archive_usage on public.chat_messages;
create trigger chat_messages_archive_usage
before delete on public.chat_messages
for each row
when (old.role = 'assistant')
execute function public.archive_chat_message_usage();

-- The archived copy is an already-settled cost: it must not consume the active
-- budget reservations a second time (0031 trigger on generations insert).
drop trigger if exists generations_consume_ai_budget_reservation on public.generations;
create trigger generations_consume_ai_budget_reservation
after insert on public.generations
for each row
when (new.cost_usd > 0 and not (new.payload ? 'archived_chat_message'))
execute function public.consume_ai_budget_reservation();

comment on function public.archive_chat_message_usage() is
  '자료 챗 답변 행이 지워지기 전에 비용·토큰만 generations(tool=chat)로 옮겨 월 사용량이 줄지 않게 한다. 본문은 옮기지 않는다.';
