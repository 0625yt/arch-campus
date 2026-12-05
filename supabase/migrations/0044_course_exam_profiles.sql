begin;

create table public.course_exam_profiles (
  course_id uuid primary key references public.courses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile jsonb not null check (jsonb_typeof(profile) = 'object')
    check (jsonb_typeof(profile->'items') = 'array')
    check (jsonb_array_length(profile->'items') <= 12)
    check (octet_length(profile::text) <= 65536),
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.course_exam_profiles enable row level security;
revoke all on public.course_exam_profiles from anon, authenticated;
grant select on public.course_exam_profiles to authenticated;
grant all on public.course_exam_profiles to service_role;
create policy course_exam_owner on public.course_exam_profiles for select to authenticated
  using (owner_id = auth.uid());
create policy course_exam_assurance on public.course_exam_profiles as restrictive for all to authenticated
  using (public.has_required_assurance()) with check (public.has_required_assurance());

create function public.validate_course_exam_profile() returns trigger
language plpgsql set search_path = '' as $$
declare item jsonb; material_id uuid;
begin
  if tg_op = 'UPDATE' and (new.owner_id <> old.owner_id or new.course_id <> old.course_id or new.revision <> old.revision + 1) then
    raise exception 'exam profile revision mismatch' using errcode = '23514';
  end if;
  if not exists (select 1 from public.courses c where c.id = new.course_id and c.owner_id = new.owner_id) then
    raise exception 'exam course ownership mismatch' using errcode = '23514';
  end if;
  for item in select value from jsonb_array_elements(new.profile->'items') loop
    for material_id in select value::uuid from jsonb_array_elements_text(item->'materialIds') loop
      if not exists (select 1 from public.materials m where m.id = material_id and m.course_id = new.course_id and m.owner_id = new.owner_id and m.type <> 'exam') then
        raise exception 'exam material ownership mismatch' using errcode = '23514';
      end if;
    end loop;
  end loop;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.validate_course_exam_profile() from public, anon, authenticated;
create trigger course_exam_validation before insert or update on public.course_exam_profiles
  for each row execute function public.validate_course_exam_profile();
notify pgrst, 'reload schema';
commit;
