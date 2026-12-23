-- Manual amounts (2026-12-23). An order can be switched to manual mode, where every amount is typed:
--   • each musician      gig_roster_assignments.locked_amount_paise (existing column)
--   • बँड 1, बँड 2, बँड फंड  the three gigs.manual_* columns below
-- An empty (null) amount means "use the calculated one". Automatic orders ignore all of them.
-- finalize_gig still refuses lines that add up to MORE than the net pool (income minus deductions),
-- always. Lines that add up to less are accepted only if the order is in manual mode AND the admin
-- confirmed it; the difference is then stored on the settlement and audited.
-- Run this BEFORE using manual mode in the app. Safe to run again.

alter table public.gigs add column if not exists manual_amounts     boolean not null default false;
alter table public.gigs add column if not exists manual_band1_paise bigint;
alter table public.gigs add column if not exists manual_band2_paise bigint;
alter table public.gigs add column if not exists manual_fund_paise  bigint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'gigs_manual_nonneg') then
    alter table public.gigs add constraint gigs_manual_nonneg
      check (manual_band1_paise >= 0 and manual_band2_paise >= 0 and manual_fund_paise >= 0);
  end if;
end $$;

alter table public.gig_settlements add column if not exists manual_amounts boolean not null default false;
-- Σ lines − net pool: 0 when the sheet adds up, negative when money was left over (confirmed).
alter table public.gig_settlements add column if not exists mismatch_paise bigint not null default 0;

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
  v_manual   boolean;
  v_override boolean;
  v_diff     bigint;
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

  v_diff := v_sum - v_net;
  -- More given out than income minus deductions: refused always, no override.
  if v_diff > 0 then raise exception 'SUM_MISMATCH: lines % are more than net %', v_sum, v_net; end if;
  -- Money left over: allowed only on a manual order, and only when the admin confirmed it
  -- (the app asks twice, then sends allow_mismatch).
  v_manual   := g.manual_amounts;
  v_override := v_manual and coalesce((p_settlement ->> 'allow_mismatch')::boolean, false);
  if v_diff < 0 and not v_override then raise exception 'SUM_MISMATCH: lines % vs net %', v_sum, v_net; end if;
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
    rounding_remainder_paise, engine_version, reopen_reason, finalized_by_email, manual_amounts, mismatch_paise)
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
    nullif(app.jwt_email(), ''), v_manual, v_diff);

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
                          jsonb_build_object('revision', v_rev, 'net_pool_paise', v_net, 'manual', v_manual, 'mismatch_paise', v_diff),
                          case when v_diff <> 0 then 'Totals did not add up; confirmed by the admin' end);

  return jsonb_build_object('settlement_id', v_sid, 'revision', v_rev);
end $$;

revoke execute on function public.finalize_gig(uuid, bigint, jsonb) from public, anon;
grant execute on function public.finalize_gig(uuid, bigint, jsonb) to authenticated;

-- Let the API see the new columns straight away.
notify pgrst, 'reload schema';
