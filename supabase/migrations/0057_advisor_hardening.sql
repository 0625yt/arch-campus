-- Supabase advisor hardening (security + performance). Idempotent: safe to re-run.
-- Source: Supabase database linter run on 2026-12-05 against production.
--   security:    0028/0029 SECURITY DEFINER trigger functions exposed via /rest/v1/rpc,
--                0011 mutable search_path on touch_updated_at
--   performance: 0003 auth_rls_initplan (auth.*() re-evaluated per row),
--                0006 duplicate permissive SELECT policies, 0001 unindexed foreign keys
-- Behaviour is unchanged: every policy keeps the same condition, only evaluated once per query.

-- Fail fast instead of queueing behind long transactions on busy tables.
set lock_timeout = '5s';

-- 1) Trigger-only SECURITY DEFINER functions must not be callable over the REST API.
--    Triggers do not need EXECUTE at fire time, so revoking it is safe.
do $$
declare fn text;
begin
  foreach fn in array array['public.handle_new_user()', 'public.chat_threads_bump_last_message()']
  loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end $$;
-- public.has_required_assurance() stays executable by authenticated on purpose:
-- the MFA restrictive policies (0027) call it as the requesting user.

-- 2) Pin search_path on the updated_at trigger helper.
do $$
begin
  if to_regprocedure('public.touch_updated_at()') is not null then
    alter function public.touch_updated_at() set search_path = '';
  end if;
end $$;

-- 3) Drop a permissive SELECT policy when a permissive ALL policy on the same table
--    already grants the same roles with the identical condition (e.g. courses_select_own
--    next to courses_modify_own). Postgres ORs permissive policies, so access is unchanged.
do $$
declare p record;
begin
  for p in
    select distinct s.tablename, s.policyname
    from pg_policies s
    join pg_policies a
      on a.schemaname = s.schemaname and a.tablename = s.tablename
     and a.cmd = 'ALL' and a.permissive = 'PERMISSIVE'
     and a.roles = s.roles and a.qual = s.qual
    where s.schemaname = 'public' and s.cmd = 'SELECT' and s.permissive = 'PERMISSIVE'
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 4) Wrap auth.uid()/auth.jwt()/auth.role() in a scalar subquery so Postgres evaluates
--    them once per statement (initPlan) instead of once per row. Already-wrapped calls
--    ("SELECT auth.uid() AS uid") are left alone.
do $$
declare
  p record;
  pattern constant text := '(?<!SELECT )auth\.(uid|jwt|role)\(\)';
  new_qual text;
  new_check text;
  stmt text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ pattern or coalesce(with_check, '') ~ pattern)
  loop
    new_qual := regexp_replace(p.qual, pattern, '(select auth.\1())', 'g');
    new_check := regexp_replace(p.with_check, pattern, '(select auth.\1())', 'g');
    stmt := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if new_qual is not null then
      stmt := stmt || format(' using (%s)', new_qual);
    end if;
    if new_check is not null then
      stmt := stmt || format(' with check (%s)', new_check);
    end if;
    execute stmt;
  end loop;
end $$;

-- 5) Cover every public foreign key with a btree index (FK joins, ON DELETE cascades).
do $$
declare
  fk record;
  idx text;
begin
  for fk in
    select c.conrelid::regclass as tbl,
           c.conrelid,
           string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols,
           string_agg(a.attname, '_' order by k.ord) as col_names,
           (select relname from pg_class where oid = c.conrelid) as tbl_name,
           c.oid as con_oid
    from pg_constraint c
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f'
      and c.connamespace = 'public'::regnamespace
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and i.indisvalid
          and i.indpred is null
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey
      )
    group by c.oid, c.conrelid
  loop
    -- Suffix with the constraint oid hash so long names truncated to 63 bytes never collide.
    idx := left(fk.tbl_name || '_' || fk.col_names, 46) || '_' || left(md5(fk.con_oid::text), 8) || '_fk';
    execute format('create index if not exists %I on %s (%s)', idx, fk.tbl, fk.cols);
  end loop;
end $$;

reset lock_timeout;
