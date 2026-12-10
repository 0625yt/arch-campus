-- 0003_dev_seed created a confirmed auth user whose password is public in this
-- repository. Lock it in every environment: clear the password and ban sign-in.
-- Local development is unaffected because DEV_FALLBACK_USER_ID is used without
-- signing in (src/lib/auth.ts). A finite date is used instead of 'infinity' so
-- the auth server can still parse banned_until.
update auth.users
set
  encrypted_password = '',
  banned_until = '2999-12-31 00:00:00+00',
  updated_at = now()
where id = '00000000-0000-0000-0000-000000000001'
  and email = 'dev@arch-campus.local';

-- A ban does not revoke tokens that were already issued. Drop its sessions so
-- refresh tokens (cascade) stop working; access tokens expire within an hour.
delete from auth.sessions
where user_id = '00000000-0000-0000-0000-000000000001';
