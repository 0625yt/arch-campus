create table public.calendar_subscriptions (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz not null default now()
);

alter table public.calendar_subscriptions enable row level security;
revoke all on table public.calendar_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.calendar_subscriptions to service_role;

notify pgrst, 'reload schema';
