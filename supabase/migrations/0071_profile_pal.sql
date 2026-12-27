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

-- Rewards read review history (books) and due cards (the cap's finished arch), so students must
-- not write either with their own token. The app writes both only on the server: cards through
-- src/lib/data/reviews.ts (service role), logs through apply_review_rating (0067). Students keep
-- reading their rows; deleting a quiz still removes its cards through the foreign key.
drop policy if exists review_logs_owner_all on public.review_logs;
drop policy if exists review_logs_owner_read on public.review_logs;
create policy review_logs_owner_read on public.review_logs
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists review_cards_owner_all on public.review_cards;
drop policy if exists review_cards_owner_read on public.review_cards;
create policy review_cards_owner_read on public.review_cards
  for select to authenticated
  using (owner_id = (select auth.uid()));
