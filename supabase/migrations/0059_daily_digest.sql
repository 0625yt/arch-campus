-- 아침 한 줄 알림: 사용자가 고른 시각(한국 시간 6~11시)에 하루 한 번 복습·마감 요약을 보낸다.
--
-- 접근 모델: 0056·0058처럼 서버(service_role)만 읽고 쓴다. 설정 API는 세션의 owner_id만 사용한다.
-- 전송은 기존 1분 예약(/api/internal/push-reminders)이 일정 알림 다음에 함께 처리하므로 새 예약이 없다.
-- 잠금 화면에는 개수만 보내고 과목명·일정 제목은 보내지 않는다(본문은 서버 코드가 만든다).

create table public.daily_digest_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  send_hour smallint not null default 8 check (send_hour between 6 and 11),
  updated_at timestamptz not null default now()
);
alter table public.daily_digest_settings enable row level security;
revoke all on public.daily_digest_settings from anon, authenticated;
grant all on public.daily_digest_settings to service_role;

create table public.daily_digest_deliveries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  digest_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  available_at timestamptz not null default now(),
  leased_at timestamptz,
  lease_token uuid,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (subscription_id, digest_date)
);
create index daily_digest_due_idx on public.daily_digest_deliveries(available_at)
  where status in ('pending', 'sending');
create index daily_digest_owner_idx on public.daily_digest_deliveries(owner_id);
alter table public.daily_digest_deliveries enable row level security;
revoke all on public.daily_digest_deliveries from anon, authenticated;
grant all on public.daily_digest_deliveries to service_role;

create function public.claim_daily_digests(p_owner_id uuid default null)
returns setof public.daily_digest_deliveries
language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp := now() at time zone 'Asia/Seoul';
begin
  delete from public.daily_digest_deliveries where digest_date < (local_now::date - 30)
    and (p_owner_id is null or owner_id = p_owner_id);

  -- Only inside the chosen hour: a missed hour is skipped instead of sent late.
  insert into public.daily_digest_deliveries (owner_id, subscription_id, digest_date)
  select s.owner_id, p.id, local_now::date
  from public.daily_digest_settings s
  join public.push_subscriptions p on p.owner_id = s.owner_id
  where s.enabled and extract(hour from local_now)::int = s.send_hour
    and (p_owner_id is null or s.owner_id = p_owner_id)
    -- Filter existing rows before the limit so later subscriptions are never starved.
    and not exists (select 1 from public.daily_digest_deliveries d
      where d.subscription_id = p.id and d.digest_date = local_now::date)
  order by s.owner_id, p.id
  limit 500
  on conflict (subscription_id, digest_date) do nothing;

  update public.daily_digest_deliveries d set status = 'failed', lease_token = null
  where d.status in ('pending', 'sending')
    and (p_owner_id is null or d.owner_id = p_owner_id)
    and (d.digest_date < local_now::date
      or (d.attempts >= 3 and d.leased_at < now() - interval '2 minutes')
      or not exists (select 1 from public.daily_digest_settings s
        where s.owner_id = d.owner_id and s.enabled));

  return query
  with candidates as (
    select d.id from public.daily_digest_deliveries d
    where (p_owner_id is null or d.owner_id = p_owner_id) and d.attempts < 3
      and d.available_at <= now()
      and (d.status = 'pending' or (d.status = 'sending' and d.leased_at < now() - interval '2 minutes'))
    order by d.available_at, d.id limit 20 for update skip locked
  ) update public.daily_digest_deliveries d set status = 'sending',
    attempts = d.attempts + 1, leased_at = now(), lease_token = gen_random_uuid()
  from candidates c where d.id = c.id returning d.*;
end;
$$;

create function public.finish_daily_digest(
  p_id uuid, p_owner_id uuid, p_lease_token uuid, p_outcome text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome not in ('sent', 'skipped', 'retry', 'failed') then
    raise exception 'Invalid digest outcome';
  end if;
  update public.daily_digest_deliveries set
    status = case when p_outcome = 'retry' and attempts < 3 then 'pending'
      when p_outcome = 'retry' then 'failed' else p_outcome end,
    available_at = now() + interval '1 minute', lease_token = null,
    sent_at = case when p_outcome = 'sent' then now() else null end
  where id = p_id and owner_id = p_owner_id and lease_token = p_lease_token and status = 'sending';
  return found;
end;
$$;

revoke all on function public.claim_daily_digests(uuid) from public, anon, authenticated;
revoke all on function public.finish_daily_digest(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_daily_digests(uuid) to service_role;
grant execute on function public.finish_daily_digest(uuid, uuid, uuid, text) to service_role;
