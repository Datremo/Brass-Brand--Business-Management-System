-- ════════════════════════════════════════════════════════════════════════════
-- Explicit table privileges for signed-in users (idempotent).
--
-- Earlier migrations relied on Supabase's old default, where every new table in
-- `public` was automatically granted to `anon` and `authenticated`. Newer projects
-- can be created without that default (Data API "expose new tables" off), so a
-- signed-in admin got "permission denied for table allowed_operators" and the app
-- showed "Private app — access restricted" to its own owner.
--
-- Privileges only open the door; row-level security still decides WHICH rows
-- (admins of their own band only), and the triggers still enforce append-only rules.
-- ════════════════════════════════════════════════════════════════════════════
grant usage on schema public to authenticated;

-- Read + write for signed-in users, then narrow it again exactly as migrations 2 and 7 intend.
grant select, insert, update on all tables in schema public to authenticated;

-- Bands are created only by seed_owner.sql (no band from the app, not even by an admin).
revoke insert on public.bands from authenticated, anon, public;
-- Append-only history: roll-call marks, ledger, settlements and the audit log are never edited.
revoke update on public.session_attendance_logs, public.ledger_transactions, public.gig_settlements,
                 public.gig_settlement_lines, public.audit_logs from authenticated;
-- Settlements and the audit log are written only by server functions (finalize / reopen / triggers).
revoke insert on public.gig_settlements, public.gig_settlement_lines, public.audit_logs from authenticated;
-- No hard deletes, ever.
revoke delete, truncate on all tables in schema public from authenticated;

-- Strangers (no sign-in) see nothing except the keep-alive health view.
revoke all on all tables in schema public from anon;
grant select on public.health_check to anon, authenticated;

-- Sequences used by row ids / sync cursors.
grant usage, select on all sequences in schema public to authenticated;
grant usage, select on sequence app.sync_seq to authenticated;

-- Server functions the app calls (already granted in migration 3; repeated so this file alone is enough).
grant execute on function public.finalize_gig(uuid, bigint, jsonb) to authenticated;
grant execute on function public.reopen_gig(uuid, text) to authenticated;
grant execute on function public.cancel_gig(uuid, text) to authenticated;
grant execute on function public.export_backup() to authenticated;
