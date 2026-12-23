-- ════════════════════════════════════════════════════════════════════════════
-- Pre-handover clean slate: wipe ALL test data, keep who can sign in.
--
-- WHAT IT REMOVES (cannot be undone):
--   gigs, sessions, line-ups, roll-call marks, money boxes, settlements,
--   every ledger entry (payouts, advances, credits), the audit log,
--   all musicians, instruments and ceremony types.
-- WHAT IT KEEPS:
--   the band row (name and settings), public.allowed_operators (Approved personnel),
--   and every Supabase Auth account (passwords still work).
-- AFTERWARDS:
--   the band shows first-time setup again, where "Fill in the 29-member roster"
--   adds the real roster and the default instruments / ceremonies come back.
--
-- HOW TO RUN (Supabase Dashboard → SQL Editor → New query):
--   1. On EVERY phone/computer: open the app, wait for "Synced", then ☰ → Sign out.
--      (Signing out clears that device's copy. A device left signed in keeps showing,
--      and could re-upload, the old test data.)
--   2. Paste this whole file. On the line marked ✏️ change 'no' to 'RESET'. Run.
--   3. Read the counts printed at the bottom (all zero except the admins).
--   4. Sign in again: the app opens at first-time setup.
--
-- Why this script exists: the app never hard-deletes (no DELETE grants, and row
-- triggers reject DELETE). This runs as the database owner and uses TRUNCATE,
-- which those row triggers don't see. It never uses CASCADE, so if any kept table
-- still pointed at a wiped one, Postgres would stop with an error and change nothing.
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_confirm text := 'no';   -- ✏️ type RESET here to really wipe the test data
  v_admins  int;
begin
  if v_confirm <> 'RESET' then
    raise exception 'reset_test_data.sql: nothing was changed. Set v_confirm to RESET on the ✏️ line to wipe the test data.';
  end if;

  select count(*) into v_admins from public.allowed_operators where revoked_at is null;
  if v_admins = 0 then
    raise exception 'reset_test_data.sql: no active admin on the allowlist. Run seed_owner.sql first, nothing was changed.';
  end if;

  -- System context: lets the band row update without a signed-in user (field-level merge is skipped).
  perform set_config('app.system', 'on', true);

  -- One statement, so either every table is emptied or none is.
  truncate table
    public.gig_settlement_lines,
    public.ledger_transactions,
    public.gig_settlements,
    public.session_attendance_logs,
    public.gig_financials,
    public.gig_roster_assignments,
    public.gig_sessions,
    public.gigs,
    public.members,
    public.instruments,
    public.ceremony_types,
    public.audit_logs,
    public.band_leads;

  -- Back to first-time setup (roster button, default instruments and ceremonies).
  update public.bands set onboarded_at = null, updated_at = now();

  perform set_config('app.system', '', true);
  raise notice 'Test data wiped. % active admin(s) kept.', v_admins;
end $$;

-- Check: everything is empty except the band and its admins.
select
  (select count(*) from public.gigs)                    as gigs,
  (select count(*) from public.session_attendance_logs) as roll_call_marks,
  (select count(*) from public.ledger_transactions)     as ledger_entries,
  (select count(*) from public.members)                 as musicians,
  (select count(*) from public.bands)                   as bands,
  (select count(*) from public.allowed_operators where revoked_at is null) as active_admins;
