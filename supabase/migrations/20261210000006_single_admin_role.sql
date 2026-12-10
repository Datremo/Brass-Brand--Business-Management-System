-- One role for everyone (decision 2026-12-10, replaces owner / co-manager and the 2-operator cap).
-- Every active account on the allowlist is an ADMIN with full access: settings, roster, reopen,
-- reversals, backup and managing other admins. Any number of admins.
-- What stays protected:
--   • only allowlisted emails can sign up (auth hook) and see/change data (RLS);
--   • an admin cannot remove themself, and the band always keeps at least one admin;
--   • append-only ledger / attendance / settlements, no deletes, finalize-only gig credits.

alter table public.allowed_operators drop constraint if exists allowed_operators_role_check;
alter table public.allowed_operators add constraint allowed_operators_role_check check (role in ('admin', 'owner', 'manager'));
alter table public.allowed_operators alter column role set default 'admin';

-- Every former owner-only check (RLS policies, guards, RPCs) now passes for any admin.
create or replace function app.is_owner(p_band uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_operator(p_band);
$$;

create or replace function app.guard_operators() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  NEW.role := 'admin';
  if app.is_system() then return NEW; end if;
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

create or replace function public.export_backup()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_band uuid;
begin
  select o.band_id into v_band from public.allowed_operators o
   where o.email = app.jwt_email() and o.revoked_at is null limit 1;
  if v_band is null then
    raise exception 'NOT_ALLOWED: sign in with an admin account' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'format', 'koli-band-backup/1',
    'exported_at', now(),
    'band_id', v_band,
    'bands', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.bands x where x.id = v_band),
    'allowed_operators', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.allowed_operators x where x.band_id = v_band),
    'instruments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.instruments x where x.band_id = v_band),
    'ceremony_types', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.ceremony_types x where x.band_id = v_band),
    'members', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.members x where x.band_id = v_band),
    'gigs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gigs x where x.band_id = v_band),
    'gig_sessions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gig_sessions x where x.band_id = v_band),
    'gig_roster_assignments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gig_roster_assignments x where x.band_id = v_band),
    'session_attendance_logs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.session_attendance_logs x where x.band_id = v_band),
    'gig_financials', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gig_financials x where x.band_id = v_band),
    'gig_settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gig_settlements x where x.band_id = v_band),
    'gig_settlement_lines', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.gig_settlement_lines x where x.band_id = v_band),
    'ledger_transactions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.ledger_transactions x where x.band_id = v_band),
    'audit_logs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.audit_logs x where x.band_id = v_band)
  );
end $$;

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if v_email <> '' and exists (
    select 1 from public.allowed_operators o where o.email = v_email and o.revoked_at is null
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This account is not on the band''s list. Ask an admin to add your email in Settings → Users.'));
end $$;

-- Existing rows become admins (system context skips the client-only merge rules).
do $$
begin
  perform set_config('app.system', 'on', true);
  update public.allowed_operators set role = 'admin' where role <> 'admin';
  perform set_config('app.system', '', true);
end $$;
