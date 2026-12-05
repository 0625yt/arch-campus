create table public.universities (
  id text primary key,
  name text not null,
  region text not null,
  campus text not null,
  school_type text not null,
  homepage text,
  source_date date not null,
  search_key text generated always as (
    lower(regexp_replace(name || ' ' || replace(name, '대학교', '대') || ' ' || region, '[[:space:][:punct:]]+', '', 'g'))
  ) stored
);

alter table public.profiles add column university_id text references public.universities (id) on delete set null;

create table public.university_calendar_feeds (
  university_id text not null references public.universities (id) on delete cascade,
  academic_year smallint not null check (academic_year between 2020 and 2100),
  source_url text not null check (source_url like 'https://%'),
  checked_at timestamptz not null default now(),
  primary key (university_id, academic_year)
);

create table public.university_academic_events (
  id uuid primary key default gen_random_uuid(),
  university_id text not null,
  academic_year smallint not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  title text not null check (length(title) between 1 and 180),
  foreign key (university_id, academic_year) references public.university_calendar_feeds (university_id, academic_year) on delete cascade,
  unique (university_id, academic_year, starts_on, ends_on, title)
);

create index university_academic_events_range on public.university_academic_events (university_id, starts_on, ends_on);

alter table public.universities enable row level security;
alter table public.university_calendar_feeds enable row level security;
alter table public.university_academic_events enable row level security;
revoke all on public.universities, public.university_calendar_feeds, public.university_academic_events from public, anon, authenticated;
grant select on public.universities, public.university_calendar_feeds, public.university_academic_events to service_role;
