-- Realtime: changes on these tables are broadcast (RLS-filtered) so the second phone
-- knows to pull. Data itself always flows through the row_version cursor.
do $$
declare
  t text;
  tables text[] := array['bands', 'allowed_operators', 'instruments', 'ceremony_types', 'members', 'gigs',
                         'gig_sessions', 'gig_roster_assignments', 'session_attendance_logs', 'gig_financials',
                         'gig_settlements', 'gig_settlement_lines', 'ledger_transactions'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array tables loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
