-- ════════════════════════════════════════════════════════════════════════════
-- Access hardening (private app: the band's approved admins only)
--   1. Auth hook public.hook_block_unlisted_signups: Supabase refuses to create an auth.users
--      row for any email that is not active on the allowlist (works on the free tier).
--   2. Emails are matched trimmed + lowercase everywhere (JWT side and allowlist side).
--   3. No one creates bands from the app: the band is seeded once from the SQL editor
--      (supabase/seed_owner.sql). bands has no INSERT policy and no INSERT grant.
--   4. A self-check fails this migration if any public table lacks RLS or any policy is
--      open to anon/public or uses a blanket `true`.
-- "Active" on the allowlist = allowed_operators.revoked_at is null (revoking sets the
-- timestamp; rows are never deleted).
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Lowercase, trimmed email from the JWT ─────────────────────────────────
create or replace function app.jwt_email() returns text
language sql stable set search_path = '' as $$
  select lower(trim(coalesce((select auth.jwt()) ->> 'email', '')));
$$;

create or replace function app.is_operator(p_band uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.allowed_operators o
    where o.band_id = p_band
      and o.revoked_at is null
      and lower(o.email) = app.jwt_email()
      and app.jwt_email() <> ''
  );
$$;

-- Allowlist rows are stored trimmed + lowercase whatever the client sends.
create or replace function app.guard_operators() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  NEW.email := lower(trim(NEW.email));
  NEW.role := 'admin';
  if app.is_system() then return NEW; end if;
  if TG_OP = 'UPDATE' and NEW.email <> OLD.email then
    raise exception 'EMAIL_LOCKED: add a new admin instead of changing an email' using errcode = '42501';
  end if;
  if TG_OP = 'UPDATE' and OLD.revoked_at is null and NEW.revoked_at is not null then
    if OLD.email = app.jwt_email() then
      raise exception 'SELF_REVOKE: you cannot remove your own account' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.allowed_operators o
      where o.band_id = NEW.band_id and o.revoked_at is null and o.id <> NEW.id
    ) then
      raise exception 'LAST_ADMIN: the band must keep at least one admin' using errcode = '42501';
    end if;
  end if;
  return NEW;
end $$;

-- ─── 1. Before User Created hook ───────────────────────────────────────────
create or replace function public.hook_block_unlisted_signups(event jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if v_email <> '' and exists (
    select 1 from public.allowed_operators o
    where lower(o.email) = v_email and o.revoked_at is null   -- is_active
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Access restricted. Ask the band owner to add your email first.'));
end $$;

-- The earlier hook name keeps working (same rule) for projects that already selected it.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language sql security definer set search_path = '' as $$
  select public.hook_block_unlisted_signups(event);
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_block_unlisted_signups(jsonb) to supabase_auth_admin;
grant select on public.allowed_operators to supabase_auth_admin;
revoke execute on function public.hook_block_unlisted_signups(jsonb) from authenticated, anon, public;
revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

-- The auth admin role reads the allowlist through RLS; give it its own read policy.
drop policy if exists auth_admin_read on public.allowed_operators;
create policy auth_admin_read on public.allowed_operators for select to supabase_auth_admin using (true);

-- ─── 3. Bands are never created from the app ───────────────────────────────
revoke insert on public.bands from authenticated, anon, public;
drop policy if exists op_insert on public.bands;
drop policy if exists owner_insert on public.bands;

-- ─── Default deny for anon; no deletes for anyone ──────────────────────────
revoke all on all tables in schema public from anon;
grant select on public.health_check to anon, authenticated;
revoke delete, truncate on all tables in schema public from authenticated;

-- ─── 4. Self-check: RLS everywhere, nothing open ───────────────────────────
do $$
declare r record;
begin
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  loop
    raise exception 'RLS_MISSING: public.% has row level security turned off', r.relname;
  end loop;

  for r in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and policyname <> 'auth_admin_read'
      and (roles && array['public', 'anon']::name[]
           or coalesce(qual, '') = 'true' or coalesce(with_check, '') = 'true')
  loop
    raise exception 'POLICY_TOO_OPEN: %.% is open to everyone', r.tablename, r.policyname;
  end loop;
end $$;
