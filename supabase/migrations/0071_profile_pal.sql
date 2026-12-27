-- 0071 profile pal: the clay friend a student shapes for their profile.
-- One small JSON object per profile ({shape, tone, face, hat, item, auto}); the app validates
-- the values (src/lib/pal.ts) and the server checks earned rewards before saving.
-- Null means the student has not made one, and the app shows the default.

alter table public.profiles
  add column if not exists pal jsonb;

alter table public.profiles
  drop constraint if exists profiles_pal_size;
alter table public.profiles
  add constraint profiles_pal_size check (
    pal is null or (jsonb_typeof(pal) = 'object' and pg_column_size(pal) <= 1024)
  );
