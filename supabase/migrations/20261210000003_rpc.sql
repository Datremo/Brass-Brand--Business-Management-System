-- ════════════════════════════════════════════════════════════════════════════
-- Server functions: finalize / reopen / cancel, backup, bootstrap, auth hook
-- ════════════════════════════════════════════════════════════════════════════

-- ─── finalize_gig ───────────────────────────────────────────────────────────
-- The client computes the settlement with the tested TS payroll engine. The server
-- re-derives everything it can and refuses anything that does not balance:
--   • inputs not stale (content_version)      • net pool = inflow − expenses
--   • Σ lines = net pool to the paisa          • exactly one line per active seat + one बँड line
--   • no negative amounts                      • member ids come from the seat, not the client
-- Then, in ONE transaction: settlement snapshot, reversal of the previous revision's
-- credits, fresh credits, gig locked at revision + 1.
create or replace function public.finalize_gig(p_gig_id uuid, p_content_version bigint, p_settlement jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g          public.gigs%rowtype;
  f          public.gig_financials%rowtype;
  v_inflow   bigint;
  v_expenses bigint;
  v_net      bigint;
  v_sum      bigint;
  v_band     int;
  v_neg      int;
  v_active   int;
  v_matched  int;
  v_members  int;
  v_rev      int;
  v_sid      uuid := gen_random_uuid();
  v_reason   text;
begin
  select * into g from public.gigs where id = p_gig_id for update;
  if not found then raise exception 'GIG_NOT_FOUND'; end if;
  if not app.is_operator(g.band_id) then raise exception 'NOT_AUTHORISED' using errcode = '42501'; end if;
  if g.deleted_at is not null or g.status not in ('draft', 'reopened') then
    raise exception 'GIG_NOT_FINALIZABLE: status is %', g.status;
  end if;
  if g.content_version <> p_content_version then
    raise exception 'STALE_GIG: gig changed on another phone (server %, client %)', g.content_version, p_content_version;
  end if;

  select * into f from public.gig_financials where gig_id = p_gig_id;
  v_inflow   := coalesce(f.total_call_paise, 0) + coalesce(f.tips_other_paise, 0);
  v_expenses := coalesce(f.bus_fare_paise, 0) + coalesce(f.other_expense_paise, 0);
  v_net      := v_inflow - v_expenses;
  if v_net < 0 then raise exception 'NEGATIVE_POOL: expenses exceed inflow'; end if;
  if (p_settlement ->> 'net_pool_paise')::bigint is distinct from v_net then
    raise exception 'NET_MISMATCH: server net % vs client %', v_net, p_settlement ->> 'net_pool_paise';
  end if;

  select coalesce(sum((l ->> 'amount_paise')::bigint), 0),
         count(*) filter (where l ->> 'line_kind' = 'band_fund'),
         count(*) filter (where (l ->> 'amount_paise')::bigint < 0),
         count(*) filter (where l ->> 'line_kind' = 'member')
    into v_sum, v_band, v_neg, v_members
  from jsonb_array_elements(p_settlement -> 'lines') l;

  if v_sum <> v_net then raise exception 'SUM_MISMATCH: lines % vs net %', v_sum, v_net; end if;
  if v_band <> 1 then raise exception 'BAND_LINE: expected exactly one band fund line'; end if;
  if v_neg > 0 then raise exception 'NEGATIVE_LINE: amounts must be >= 0'; end if;

  select count(*) into v_active
  from public.gig_roster_assignments where gig_id = p_gig_id and removed_at is null;

  select count(distinct a.id) into v_matched
  from jsonb_array_elements(p_settlement -> 'lines') l
  join public.gig_roster_assignments a
    on a.id = (l ->> 'assignment_id')::uuid and a.gig_id = p_gig_id and a.removed_at is null
  where l ->> 'line_kind' = 'member';

  if v_active <> v_matched or v_members <> v_active then
    raise exception 'SEAT_MISMATCH: % active seats, % lines', v_active, v_members;
  end if;

  v_rev := g.revision + 1;
  select a.reason into v_reason from public.audit_logs a
   where a.row_id = p_gig_id and a.action = 'reopen' order by a.at desc limit 1;

  insert into public.gig_settlements (
    id, band_id, gig_id, revision, content_version, split_mode, rounding_unit_paise, band_share_count,
    total_inflow_paise, expenses_paise, net_pool_paise, flat_fees_paise, locked_paise, band_fund_paise,
    rounding_remainder_paise, engine_version, reopen_reason, finalized_by_email)
  values (
    v_sid, g.band_id, g.id, v_rev, g.content_version, g.split_mode, g.rounding_unit_paise, g.band_share_count,
    v_inflow, v_expenses, v_net,
    coalesce((p_settlement ->> 'flat_fees_paise')::bigint, 0),
    coalesce((p_settlement ->> 'locked_paise')::bigint, 0),
    (select (l ->> 'amount_paise')::bigint from jsonb_array_elements(p_settlement -> 'lines') l
      where l ->> 'line_kind' = 'band_fund'),
    coalesce((p_settlement ->> 'rounding_remainder_paise')::bigint, 0),
    coalesce(p_settlement ->> 'engine_version', 'unknown'),
    case when v_rev > 1 then v_reason end,
    nullif(app.jwt_email(), ''));

  insert into public.gig_settlement_lines (
    band_id, settlement_id, gig_id, line_kind, assignment_id, member_id,
    attendance_num, attendance_den, units, amount_paise, is_locked, is_flat_fee)
  select g.band_id, v_sid, g.id, l ->> 'line_kind',
         a.id, a.member_id,
         coalesce((l ->> 'attendance_num')::bigint, 1), greatest(coalesce((l ->> 'attendance_den')::bigint, 1), 1),
         coalesce((l ->> 'units')::bigint, 0), (l ->> 'amount_paise')::bigint,
         coalesce((l ->> 'is_locked')::boolean, false), coalesce((l ->> 'is_flat_fee')::boolean, false)
  from jsonb_array_elements(p_settlement -> 'lines') l
  left join public.gig_roster_assignments a
    on l ->> 'line_kind' = 'member' and a.id = (l ->> 'assignment_id')::uuid;

  perform set_config('app.system', 'on', true);

  -- 1) Reverse every live credit of the previous revision (never twice: unique index).
  insert into public.ledger_transactions (band_id, account, member_id, txn_type, amount_paise, gig_id,
                                          settlement_id, reverses_txn_id, occurred_on, note)
  select t.band_id, t.account, t.member_id,
         case t.txn_type when 'gig_credit' then 'gig_credit_reversal' else 'band_fund_reversal' end,
         -t.amount_paise, t.gig_id, v_sid, t.id, current_date,
         format('Revision %s replaces revision %s', v_rev, v_rev - 1)
  from public.ledger_transactions t
  where t.gig_id = p_gig_id
    and t.txn_type in ('gig_credit', 'band_fund_credit')
    and not exists (select 1 from public.ledger_transactions r where r.reverses_txn_id = t.id);

  -- 2) Fresh credits for this revision.
  insert into public.ledger_transactions (band_id, account, member_id, txn_type, amount_paise, gig_id,
                                          settlement_id, occurred_on, note)
  select g.band_id,
         case l.line_kind when 'member' then 'member' else 'band_fund' end,
         l.member_id,
         case l.line_kind when 'member' then 'gig_credit' else 'band_fund_credit' end,
         l.amount_paise, g.id, v_sid, g.gig_date, format('Revision %s', v_rev)
  from public.gig_settlement_lines l
  where l.settlement_id = v_sid and l.amount_paise > 0;

  update public.gigs set status = 'finalized', revision = v_rev where id = p_gig_id;
  perform set_config('app.system', 'off', true);

  perform app.write_audit(g.band_id, 'gigs', g.id, 'finalize', null,
                          jsonb_build_object('revision', v_rev, 'net_pool_paise', v_net), null);

  return jsonb_build_object('settlement_id', v_sid, 'revision', v_rev);
end $$;

-- ─── reopen_gig (owner only, reason mandatory) ─────────────────────────────
create or replace function public.reopen_gig(p_gig_id uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gigs%rowtype;
begin
  select * into g from public.gigs where id = p_gig_id for update;
  if not found then raise exception 'GIG_NOT_FOUND'; end if;
  if not app.is_owner(g.band_id) then
    raise exception 'OWNER_ONLY: only the owner can reopen a finalized gig' using errcode = '42501';
  end if;
  if g.status <> 'finalized' then raise exception 'NOT_FINALIZED: status is %', g.status; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;

  perform set_config('app.system', 'on', true);
  update public.gigs set status = 'reopened' where id = p_gig_id;
  perform set_config('app.system', 'off', true);
  perform app.write_audit(g.band_id, 'gigs', g.id, 'reopen', jsonb_build_object('revision', g.revision), null, trim(p_reason));
  return jsonb_build_object('status', 'reopened', 'revision', g.revision);
end $$;

-- ─── cancel_gig ────────────────────────────────────────────────────────────
-- Drafts: any operator. A gig that was ever finalized: owner only, and its live
-- credits are reversed (payouts/advances stay untouched).
create or replace function public.cancel_gig(p_gig_id uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.gigs%rowtype;
begin
  select * into g from public.gigs where id = p_gig_id for update;
  if not found then raise exception 'GIG_NOT_FOUND'; end if;
  if not app.is_operator(g.band_id) then raise exception 'NOT_AUTHORISED' using errcode = '42501'; end if;
  if g.status not in ('draft', 'reopened') then
    raise exception 'NOT_CANCELLABLE: reopen the gig first (status %)', g.status;
  end if;
  if g.revision > 0 and not app.is_owner(g.band_id) then
    raise exception 'OWNER_ONLY: only the owner can cancel a gig that was finalized' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;

  perform set_config('app.system', 'on', true);
  insert into public.ledger_transactions (band_id, account, member_id, txn_type, amount_paise, gig_id,
                                          reverses_txn_id, occurred_on, note)
  select t.band_id, t.account, t.member_id,
         case t.txn_type when 'gig_credit' then 'gig_credit_reversal' else 'band_fund_reversal' end,
         -t.amount_paise, t.gig_id, t.id, current_date, 'Gig cancelled'
  from public.ledger_transactions t
  where t.gig_id = p_gig_id
    and t.txn_type in ('gig_credit', 'band_fund_credit')
    and not exists (select 1 from public.ledger_transactions r where r.reverses_txn_id = t.id);
  update public.gigs set status = 'cancelled' where id = p_gig_id;
  perform set_config('app.system', 'off', true);
  perform app.write_audit(g.band_id, 'gigs', g.id, 'cancel', null, null, trim(p_reason));
  return jsonb_build_object('status', 'cancelled');
end $$;

-- ─── export_backup (owner only) ────────────────────────────────────────────
create or replace function public.export_backup()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_band uuid;
begin
  select o.band_id into v_band from public.allowed_operators o
   where o.email = app.jwt_email() and o.revoked_at is null and o.role = 'owner' limit 1;
  if v_band is null then
    raise exception 'OWNER_ONLY: only the owner can export a full backup' using errcode = '42501';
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

-- ─── bootstrap_band (run once from the SQL editor; not callable from the app) ─
create or replace function public.bootstrap_band(p_owner_email text, p_name_mr text default 'कोळी राजा ब्रास बँड',
                                                 p_name_en text default 'Koli Raja Brass Band')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_band uuid; v_email text := lower(trim(p_owner_email));
begin
  select band_id into v_band from public.allowed_operators where email = v_email and revoked_at is null limit 1;
  if v_band is not null then return v_band; end if;
  insert into public.bands (name_mr, name_en) values (p_name_mr, p_name_en) returning id into v_band;
  insert into public.allowed_operators (band_id, email, role, display_name) values (v_band, v_email, 'owner', 'Owner');
  return v_band;
end $$;

-- ─── Auth hook: Before User Created (Layer 1) ──────────────────────────────
-- Enable in Dashboard → Authentication → Hooks → "Before User Created" → Postgres → public.hook_before_user_created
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
    'message', 'This account is not on the band''s allowlist. Ask the band owner to add your email.'));
end $$;

-- ─── Grants for functions ──────────────────────────────────────────────────
revoke execute on function public.finalize_gig(uuid, bigint, jsonb) from public, anon;
revoke execute on function public.reopen_gig(uuid, text) from public, anon;
revoke execute on function public.cancel_gig(uuid, text) from public, anon;
revoke execute on function public.export_backup() from public, anon;
grant execute on function public.finalize_gig(uuid, bigint, jsonb) to authenticated;
grant execute on function public.reopen_gig(uuid, text) to authenticated;
grant execute on function public.cancel_gig(uuid, text) to authenticated;
grant execute on function public.export_backup() to authenticated;

revoke execute on function public.bootstrap_band(text, text, text) from public, anon, authenticated;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
grant select on public.allowed_operators to supabase_auth_admin;
