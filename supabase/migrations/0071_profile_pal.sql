-- 0071 profile pal: the squishy friend a student decorates for their profile.
-- One small JSON object per profile ({form, tone, face, auto}); the app reads it through parsePal
-- (src/lib/pal.ts), which falls back to the default for anything unknown.
-- Null means the student has not made one, and the app shows the default.

alter table public.profiles
  add column if not exists pal jsonb;

alter table public.profiles
  drop constraint if exists profiles_pal_size;
alter table public.profiles
  add constraint profiles_pal_size check (
    pal is null or (jsonb_typeof(pal) = 'object' and pg_column_size(pal) <= 1024)
  );
