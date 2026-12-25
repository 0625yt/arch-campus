-- Per-plan monthly limits, enforced on the server.
--
-- Before: /plans showed limits (summaries, new questions, chat questions, ...) but nothing
-- counted them, and no table said which plan an account is on.
--
-- Now:
--   * account_plans holds the plan an account bought. No row, or an ended row, means free.
--     Only the server (billing, later) writes it.
--   * plan_usage is a ledger with one row per counted action. A row is written before the AI
--     call inside a per-user lock, so parallel requests cannot pass the same remaining unit.
--   * When a background job fails, a trigger on jobs marks its row refunded, whichever code path
--     closed the job. If an admin restarts that job, the same row counts again. A finished quiz is corrected down to the questions really made.
--   * Rows written while limits are off (free beta) carry enforced = false and never count
--     against a limit after billing opens.

create table public.account_plans (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null check (plan in ('plus', 'max')),
  -- Cheaper own-AI price: arch's AI limits are half (rounded up).
  own_ai boolean not null default false,
  -- Monthly allowances restart on the monthly anniversary of this moment, not on the 1st.
  started_at timestamptz not null default now(),
  -- Paid through. Null = renews until billing sets an end.
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > started_at)
);

alter table public.account_plans enable row level security;
revoke all on table public.account_plans from public, anon, authenticated;
grant all on table public.account_plans to service_role;

comment on table public.account_plans is
  'service_role 전용. 계정이 산 요금제. 행이 없거나 ends_at이 지났으면 무료.';

create table public.plan_usage (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  meter text not null check (meter in (
    'material', 'summary', 'question', 'chat', 'grade', 'helper', 'exam_prep', 'transcript'
  )),
  units integer not null check (units between 1 and 1000),
  -- One request's rows, so the request can give them back together.
  claim_id uuid not null,
  -- The background job this row pays for. No foreign key: jobs disappear with their material,
  -- and deleting a material must not refund usage.
  job_id uuid,
  enforced boolean not null,
  -- The job this row paid for failed. Kept so that restarting the job counts it again.
  refunded boolean not null default false,
  created_at timestamptz not null default now()
);

create index plan_usage_owner_meter_created_idx
  on public.plan_usage(owner_id, meter, created_at) where enforced and not refunded;
create index plan_usage_claim_idx on public.plan_usage(claim_id);
create index plan_usage_job_idx on public.plan_usage(job_id) where job_id is not null;
create index plan_usage_owner_idx on public.plan_usage(owner_id);

alter table public.plan_usage enable row level security;
revoke all on table public.plan_usage from public, anon, authenticated;
grant all on table public.plan_usage to service_role;

comment on table public.plan_usage is
  'service_role 전용. 요금제 한도 사용 기록. enforced=false는 베타 기간 기록이라 한도에 세지 않는다.';

-- p_items: [{meter, units, monthLimit, dayLimit?, jobId?, partial?}]
-- Returns {ok: true, granted: {meter: units}} or
--         {ok: false, meter, scope: 'month'|'day', used, limit}.
-- A partial item takes what is left (possibly 0) instead of refusing the request.
create or replace function public.claim_plan_usage(
  p_owner_id uuid,
  p_claim_id uuid,
  p_items jsonb,
  p_enforced boolean,
  p_period_start timestamptz,
  p_day_start timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_meter text;
  v_units integer;
  v_month_limit integer;
  v_day_limit integer;
  v_job uuid;
  v_month_used bigint;
  v_day_used bigint;
  v_left bigint;
  v_granted jsonb := '{}'::jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_enforced is null or p_period_start is null or p_day_start is null
    or p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 8 then
    raise exception 'invalid plan claim' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('plan-usage:' || p_owner_id::text, 0)
  );

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_meter := v_item->>'meter';
    v_units := (v_item->>'units')::integer;
    v_month_limit := (v_item->>'monthLimit')::integer;
    v_day_limit := (v_item->>'dayLimit')::integer;
    v_job := (v_item->>'jobId')::uuid;
    if v_meter is null or v_units is null or v_units not between 1 and 1000
      or (p_enforced and (v_month_limit is null or v_month_limit < 0)) then
      raise exception 'invalid plan claim item' using errcode = '22023';
    end if;

    if p_enforced then
      -- Usage from before the period (an earlier plan) counts for neither the month nor the day.
      select
        coalesce(sum(u.units), 0),
        coalesce(sum(u.units) filter (where u.created_at >= p_day_start), 0)
      into v_month_used, v_day_used
      from public.plan_usage u
      where u.owner_id = p_owner_id and u.meter = v_meter and u.enforced
        and not u.refunded
        and u.created_at >= p_period_start;

      v_left := greatest(v_month_limit - v_month_used, 0);
      if v_day_limit is not null then
        v_left := least(v_left, greatest(v_day_limit - v_day_used, 0));
      end if;

      if v_units > v_left then
        if coalesce((v_item->>'partial')::boolean, false) then
          v_units := v_left::integer;
        else
          -- Nothing of this request is kept.
          delete from public.plan_usage
          where claim_id = p_claim_id and owner_id = p_owner_id;
          if v_day_limit is not null and v_units <= v_month_limit - v_month_used then
            return jsonb_build_object('ok', false, 'meter', v_meter, 'scope', 'day',
              'used', v_day_used, 'limit', v_day_limit);
          end if;
          return jsonb_build_object('ok', false, 'meter', v_meter, 'scope', 'month',
            'used', v_month_used, 'limit', v_month_limit);
        end if;
      end if;
    end if;

    if v_units > 0 then
      insert into public.plan_usage(owner_id, meter, units, claim_id, job_id, enforced)
      values (p_owner_id, v_meter, v_units, p_claim_id, v_job, p_enforced);
    end if;
    v_granted := v_granted || jsonb_build_object(v_meter, v_units);
  end loop;

  return jsonb_build_object('ok', true, 'granted', v_granted);
end;
$$;

-- Gives back a request's rows (p_meter null = all of them), or lowers one meter to p_units.
create or replace function public.settle_plan_usage(
  p_owner_id uuid,
  p_claim_id uuid,
  p_meter text default null,
  p_units integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Same lock as the claim: a refund sent after a timed-out claim waits for that claim to
  -- commit instead of finding nothing to give back.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('plan-usage:' || p_owner_id::text, 0)
  );
  if p_units > 0 then
    update public.plan_usage set units = least(units, p_units)
    where owner_id = p_owner_id and claim_id = p_claim_id and meter = p_meter;
  else
    delete from public.plan_usage
    where owner_id = p_owner_id and claim_id = p_claim_id
      and (p_meter is null or meter = p_meter);
  end if;
end;
$$;

create or replace function public.plan_usage_totals(
  p_owner_id uuid,
  p_period_start timestamptz,
  p_day_start timestamptz
)
returns table (meter text, month_units bigint, day_units bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select u.meter,
    sum(u.units)::bigint,
    coalesce(sum(u.units) filter (where u.created_at >= p_day_start), 0)::bigint
  from public.plan_usage u
  where u.owner_id = p_owner_id and u.enforced and not u.refunded and u.created_at >= p_period_start
  group by u.meter;
$$;

create or replace function public.settle_plan_usage_for_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_made integer;
begin
  if new.status in ('error', 'cancelled') then
    update public.plan_usage set refunded = true
    where job_id = new.id and owner_id = new.owner_id;
  elsif old.status in ('error', 'cancelled') then
    -- Incident recovery (0051) reopened the job. Not checked against the limit: the failure
    -- was ours, and the student already had this allowance.
    update public.plan_usage set refunded = false
    where job_id = new.id and owner_id = new.owner_id;
  elsif new.status = 'done'
    and new.result->>'quizId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select q.question_count into v_made from public.quizzes q
    where q.id = (new.result->>'quizId')::uuid and q.owner_id = new.owner_id;
    if v_made > 0 then
      update public.plan_usage set units = least(units, v_made)
      where job_id = new.id and owner_id = new.owner_id and meter = 'question';
    end if;
  end if;
  return new;
end;
$$;

create trigger jobs_settle_plan_usage
after update of status on public.jobs
for each row
when (old.status is distinct from new.status and (
  new.status in ('done', 'error', 'cancelled') or old.status in ('error', 'cancelled')
))
execute function public.settle_plan_usage_for_job();

revoke all on function public.claim_plan_usage(uuid, uuid, jsonb, boolean, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.claim_plan_usage(uuid, uuid, jsonb, boolean, timestamptz, timestamptz)
  to service_role;
revoke all on function public.settle_plan_usage(uuid, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.settle_plan_usage(uuid, uuid, text, integer) to service_role;
revoke all on function public.plan_usage_totals(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.plan_usage_totals(uuid, timestamptz, timestamptz) to service_role;
revoke all on function public.settle_plan_usage_for_job() from public, anon, authenticated;

-- The app writes these only through the server. A direct write with a user's own token could add
-- materials past the limit, or plant a summary that uncounted AI routes would then work from.
revoke insert, update, delete, truncate on table public.materials, public.quizzes
  from public, anon, authenticated;

comment on function public.claim_plan_usage(uuid, uuid, jsonb, boolean, timestamptz, timestamptz) is
  'service_role 전용. 사용자별 잠금 안에서 요금제 한도를 확인하고 사용량을 먼저 기록한다.';
comment on function public.settle_plan_usage(uuid, uuid, text, integer) is
  'service_role 전용. 실패한 요청의 사용량을 돌려주거나 실제 만든 개수로 낮춘다.';

notify pgrst, 'reload schema';
