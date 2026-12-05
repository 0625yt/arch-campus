begin;

create table public.course_exam_sets (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  profile jsonb not null check (jsonb_typeof(profile) = 'object')
    check (jsonb_typeof(profile->'items') = 'array')
    check (jsonb_array_length(profile->'items') <= 12)
    check (octet_length(profile::text) <= 65536),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (owner_id,course_id,name)
);
alter table public.course_exam_sets enable row level security;
revoke all on public.course_exam_sets from anon, authenticated;
grant select on public.course_exam_sets to authenticated;
grant all on public.course_exam_sets to service_role;
create policy exam_set_owner on public.course_exam_sets for select to authenticated using (owner_id = auth.uid());
create policy exam_set_assurance on public.course_exam_sets as restrictive for all to authenticated
  using (public.has_required_assurance()) with check (public.has_required_assurance());
create function public.validate_course_exam_set() returns trigger language plpgsql set search_path = '' as $$
declare item jsonb; material_id uuid;
begin
  if tg_op = 'UPDATE' and (new.id <> old.id or new.owner_id <> old.owner_id or new.course_id <> old.course_id or new.revision <> old.revision + 1) then
    raise exception 'exam set revision mismatch' using errcode = '23514';
  end if;
  if not exists (select 1 from public.courses c where c.id=new.course_id and c.owner_id=new.owner_id) then
    raise exception 'exam course ownership mismatch' using errcode = '23514';
  end if;
  for item in select value from jsonb_array_elements(new.profile->'items') loop
    for material_id in select value::uuid from jsonb_array_elements_text(item->'materialIds') loop
      if not exists(select 1 from public.materials m where m.id=material_id and m.course_id=new.course_id and m.owner_id=new.owner_id and m.type <> 'exam') then
        raise exception 'exam material ownership mismatch' using errcode = '23514';
      end if;
    end loop;
  end loop;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.validate_course_exam_set() from public, anon, authenticated;
create trigger exam_set_validation before insert or update on public.course_exam_sets
  for each row execute function public.validate_course_exam_set();

create table public.course_exam_drafts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  cache_key text not null check (cache_key ~ '^[a-f0-9]{64}$'),
  question jsonb not null check (jsonb_typeof(question)='object') check (octet_length(question::text) <= 32768),
  model_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 day',
  primary key (owner_id,course_id,cache_key)
);
alter table public.course_exam_drafts enable row level security;
revoke all on public.course_exam_drafts from anon, authenticated;
grant select on public.course_exam_drafts to authenticated;
grant all on public.course_exam_drafts to service_role;
create policy exam_draft_owner on public.course_exam_drafts for select to authenticated using (owner_id = auth.uid());
create policy exam_draft_assurance on public.course_exam_drafts as restrictive for all to authenticated
  using (public.has_required_assurance()) with check (public.has_required_assurance());
create function public.validate_course_exam_draft() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.courses c where c.id=new.course_id and c.owner_id=new.owner_id) then
    raise exception 'exam draft ownership mismatch' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_course_exam_draft() from public, anon, authenticated;
create trigger exam_draft_validation before insert or update on public.course_exam_drafts
  for each row execute function public.validate_course_exam_draft();
notify pgrst, 'reload schema';
commit;
