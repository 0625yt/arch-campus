-- 저녁 복습 알림: 아침 한 줄과 별도로, 고른 저녁 시각(한국 시간 17~23시)에 그날 복습이 남아 있을 때만 한 번 보낸다.
--
-- 접근 모델은 0059와 같다. 서버(service_role)만 읽고 쓰고, 설정 API는 세션의 owner_id만 쓴다.
-- 전송도 같은 1분 예약이 처리한다. 한 구독·한 날짜에 아침(morning)과 저녁(review)이 한 행씩 생긴다.
-- 잠금 화면에는 남은 문제 수만 보낸다(본문은 서버 코드가 만든다).

alter table public.daily_digest_settings
  add column review_enabled boolean not null default false,
  add column review_hour smallint not null default 21 check (review_hour between 17 and 23);

alter table public.daily_digest_deliveries
  add column kind text not null default 'morning' check (kind in ('morning', 'review'));
alter table public.daily_digest_deliveries
  drop constraint daily_digest_deliveries_subscription_id_digest_date_key;
alter table public.daily_digest_deliveries
  add constraint daily_digest_deliveries_subscription_date_kind_key
  unique (subscription_id, digest_date, kind);

create or replace function public.claim_daily_digests(p_owner_id uuid default null)
returns setof public.daily_digest_deliveries
language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp := now() at time zone 'Asia/Seoul';
  local_hour int := extract(hour from local_now)::int;
begin
  delete from public.daily_digest_deliveries where digest_date < (local_now::date - 30)
    and (p_owner_id is null or owner_id = p_owner_id);

  -- Only inside the chosen hour: a missed hour is skipped instead of sent late.
  insert into public.daily_digest_deliveries (owner_id, subscription_id, digest_date, kind)
  select s.owner_id, p.id, local_now::date, k.kind
  from public.daily_digest_settings s
  join public.push_subscriptions p on p.owner_id = s.owner_id
  cross join lateral (
    select 'morning'::text as kind where s.enabled and local_hour = s.send_hour
    union all
    select 'review'::text where s.review_enabled and local_hour = s.review_hour
  ) k
  where (p_owner_id is null or s.owner_id = p_owner_id)
    -- Filter existing rows before the limit so later subscriptions are never starved.
    and not exists (select 1 from public.daily_digest_deliveries d
      where d.subscription_id = p.id and d.digest_date = local_now::date and d.kind = k.kind)
  order by s.owner_id, p.id, k.kind
  limit 500
  on conflict (subscription_id, digest_date, kind) do nothing;

  update public.daily_digest_deliveries d set status = 'failed', lease_token = null
  where d.status in ('pending', 'sending')
    and (p_owner_id is null or d.owner_id = p_owner_id)
    and (d.digest_date < local_now::date
      or (d.attempts >= 3 and d.leased_at < now() - interval '2 minutes')
      or not exists (select 1 from public.daily_digest_settings s
        where s.owner_id = d.owner_id
          and case d.kind when 'review' then s.review_enabled else s.enabled end));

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

revoke all on function public.claim_daily_digests(uuid) from public, anon, authenticated;
grant execute on function public.claim_daily_digests(uuid) to service_role;
