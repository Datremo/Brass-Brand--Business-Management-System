-- ════════════════════════════════════════════════════════════════════════════
-- Admin handover safety (idempotent).
-- Same rules as migration 7 (email locked, no self-revoke, never zero admins), plus:
-- revocations in one band now run one at a time. Before this, two admins revoking
-- EACH OTHER at the same instant could both pass the "another admin remains" check
-- and leave the band with no admin. The transaction lock makes the second one wait,
-- re-check, and fail with LAST_ADMIN.
-- ════════════════════════════════════════════════════════════════════════════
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
    -- One revocation per band at a time (released at commit/rollback).
    perform pg_advisory_xact_lock(hashtextextended('koli.revoke:' || NEW.band_id::text, 0));
    if not exists (
      select 1 from public.allowed_operators o
      where o.band_id = NEW.band_id and o.revoked_at is null and o.id <> NEW.id
    ) then
      raise exception 'LAST_ADMIN: the band must keep at least one admin' using errcode = '42501';
    end if;
  end if;
  return NEW;
end $$;
