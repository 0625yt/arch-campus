begin;

create table public.tool_conversations (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (
    tool in ('assignment-chat','assignment','presentation','report-structure','report-checklist','exam-cram','book-review')
    or tool ~ '^custom:[[:xdigit:]-]{36}$'
  ),
  title text not null check (length(title) between 1 and 100),
  job_id uuid unique references public.jobs(id) on delete set null,
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 8),
  plan jsonb check (plan is null or jsonb_typeof(plan) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index tool_conversations_owner_tool_recent on public.tool_conversations(owner_id, tool, updated_at desc, id desc);

create table public.tool_conversation_turns (
  id uuid primary key,
  thread_id uuid not null,
  owner_id uuid not null,
  mode text not null check (mode in ('chat','finish')),
  prompt text not null check (length(prompt) between 1 and 3800),
  state text not null default 'answering' check (state in ('answering','done','error')),
  reply jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (thread_id, owner_id) references public.tool_conversations(id, owner_id) on delete cascade
);
create index tool_conversation_turns_order on public.tool_conversation_turns(thread_id, created_at, id);
create unique index tool_conversation_one_active on public.tool_conversation_turns(thread_id) where state = 'answering';

alter table public.tool_conversations enable row level security;
alter table public.tool_conversation_turns enable row level security;
revoke all on public.tool_conversations, public.tool_conversation_turns from public, anon, authenticated;
grant all on public.tool_conversations, public.tool_conversation_turns to service_role;

create function public.start_tool_conversation_turn(
  p_owner uuid, p_tool text, p_thread uuid, p_turn uuid, p_mode text, p_prompt text
) returns text
language plpgsql security invoker set search_path = '' as $$
declare current_turn public.tool_conversation_turns%rowtype;
begin
  insert into public.tool_conversations(id, owner_id, tool, title)
    values(p_thread, p_owner, p_tool, left(regexp_replace(trim(p_prompt), '[[:space:]]+', ' ', 'g'), 88))
    on conflict(id) do nothing;
  perform 1 from public.tool_conversations where id = p_thread and owner_id = p_owner and tool = p_tool for update;
  if not found then return 'missing'; end if;
  update public.tool_conversation_turns set state = 'error', updated_at = now()
    where thread_id = p_thread and state = 'answering' and updated_at < now() - interval '3 minutes';
  select * into current_turn from public.tool_conversation_turns where id = p_turn;
  if found then
    if current_turn.thread_id <> p_thread or current_turn.prompt <> p_prompt or current_turn.mode <> p_mode
      then return 'conflict'; end if;
    if current_turn.state = 'done' then return 'done'; end if;
    if current_turn.state = 'answering' then return 'busy'; end if;
  end if;
  if exists(select 1 from public.tool_conversation_turns where thread_id = p_thread and state = 'answering')
    then return 'busy'; end if;
  if current_turn.id is not null then
    update public.tool_conversation_turns set state = 'answering', updated_at = now() where id = p_turn;
  else
    insert into public.tool_conversation_turns(id, thread_id, owner_id, mode, prompt)
      values(p_turn, p_thread, p_owner, p_mode, p_prompt);
  end if;
  update public.tool_conversations set updated_at = now() where id = p_thread;
  return 'started';
end;
$$;

create function public.finish_tool_conversation_turn(
  p_owner uuid, p_thread uuid, p_turn uuid, p_reply jsonb, p_plan jsonb, p_files jsonb
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.tool_conversations where id = p_thread and owner_id = p_owner for update;
  if not found then return false; end if;
  update public.tool_conversation_turns
    set state = case when p_reply is null then 'error' else 'done' end, reply = p_reply, updated_at = now()
    where id = p_turn and thread_id = p_thread and owner_id = p_owner and state = 'answering';
  if not found then return false; end if;
  update public.tool_conversations set plan = coalesce(p_plan, plan), files = coalesce(p_files, files), updated_at = now()
    where id = p_thread;
  return true;
end;
$$;

create function public.tool_conversation_key(job_tool text, input jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when job_tool in ('presentation','report-structure') and input->>'conversationTool' = 'assignment' then 'assignment'
    when job_tool in ('presentation','report-structure','book-review') then job_tool
    when job_tool in ('report-checklist','wizard-assignment') then 'report-checklist'
    when job_tool = 'wizard-cram' then 'exam-cram'
    else null end;
$$;

create function public.record_tool_job_conversation() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare key text;
begin
  key := public.tool_conversation_key(new.tool, new.input_params);
  if key is not null then
    insert into public.tool_conversations(id, owner_id, tool, title, job_id, created_at, updated_at)
    values(new.id, new.owner_id, key, left(coalesce(nullif(trim(coalesce(new.input_params->>'topic',
      new.input_params->>'assignmentTitle', new.input_params->>'subject', new.input_params->>'bookTitle')), ''), '생성 요청'), 88),
      new.id, new.created_at, new.created_at);
  end if;
  return new;
end;
$$;

create trigger tool_job_conversation after insert on public.jobs
for each row execute function public.record_tool_job_conversation();

insert into public.tool_conversations(id, owner_id, tool, title, job_id, created_at, updated_at)
select j.id, j.owner_id, keys.tool, left(coalesce(nullif(trim(coalesce(j.input_params->>'topic',
  j.input_params->>'assignmentTitle', j.input_params->>'subject', j.input_params->>'bookTitle')), ''), '생성 요청'), 88),
  j.id, j.created_at, coalesce(j.finished_at, j.created_at)
from public.jobs j cross join lateral (select public.tool_conversation_key(j.tool, j.input_params) as tool) keys
where keys.tool is not null on conflict do nothing;

revoke all on function public.start_tool_conversation_turn(uuid,text,uuid,uuid,text,text),
  public.finish_tool_conversation_turn(uuid,uuid,uuid,jsonb,jsonb,jsonb),
  public.tool_conversation_key(text,jsonb), public.record_tool_job_conversation() from public, anon, authenticated;
grant execute on function public.start_tool_conversation_turn(uuid,text,uuid,uuid,text,text),
  public.finish_tool_conversation_turn(uuid,uuid,uuid,jsonb,jsonb,jsonb),
  public.tool_conversation_key(text,jsonb), public.record_tool_job_conversation() to service_role;
notify pgrst, 'reload schema';
commit;
