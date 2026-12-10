-- ════════════════════════════════════════════════════════════════════════════
-- 3-layer security for the 2-operator allowlist
--   Layer 1: Auth "Before User Created" hook rejects non-allowlisted sign-ups (see 0003).
--   Layer 2: RLS on every table (operator vs owner policies).
--   Layer 3: triggers — no hard deletes, append-only history, finalized-gig lock,
--            owner-only roster/settings fields, per-field last-writer-wins merge.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Identity helpers ──────────────────────────────────────────────────────
create or replace function app.is_operator(p_band uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.allowed_operators o
    where o.band_id = p_band
      and o.revoked_at is null
      and o.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );
$$;

create or replace function app.is_owner(p_band uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.allowed_operators o
    where o.band_id = p_band
      and o.revoked_at is null
      and o.role = 'owner'
      and o.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );
$$;

create or replace function app.is_system() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.system', true), '') = 'on';
$$;

create or replace function app.write_audit(
  p_band uuid, p_table text, p_row uuid, p_action text, p_before jsonb, p_after jsonb, p_reason text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (band_id, actor_email, table_name, row_id, action, before, after, reason)
  values (p_band, app.jwt_email(), p_table, p_row, p_action, p_before, p_after, p_reason);
$$;

-- ─── Generic triggers ──────────────────────────────────────────────────────
create or replace function app.reject_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'DELETE_FORBIDDEN: rows in % are never deleted — archive instead', TG_TABLE_NAME
    using errcode = '42501';
end $$;

create or replace function app.reject_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'APPEND_ONLY: % is append-only', TG_TABLE_NAME using errcode = '42501';
end $$;

create or replace function app.stamp_mutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  NEW.row_version := nextval('app.sync_seq');
  NEW.updated_at := now();
  NEW.updated_by_email := nullif(app.jwt_email(), '');
  return NEW;
end $$;

create or replace function app.stamp_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  NEW.row_version := nextval('app.sync_seq');
  if TG_TABLE_NAME = 'session_attendance_logs' then
    NEW.recorded_by_email := nullif(app.jwt_email(), '');
    NEW.recorded_at := now();
  elsif TG_TABLE_NAME = 'ledger_transactions' then
    NEW.created_by_email := nullif(app.jwt_email(), '');
    NEW.created_at := now();
  end if;
  return NEW;
end $$;

-- Per-field last-writer-wins. A client patch sends the changed columns plus
-- field_hlc = { column: hlc }. A column is applied only if its HLC is newer than
-- the stored one; otherwise the stored value is kept and the losing value is
-- written to audit_logs (recoverable). Columns without an HLC entry, and the
-- protected columns passed as trigger arguments, can never be changed by clients.
create or replace function app.lww_merge() returns trigger
language plpgsql set search_path = '' as $$
declare
  n    jsonb := to_jsonb(NEW);
  o    jsonb := to_jsonb(OLD);
  nh   jsonb := coalesce(NEW.field_hlc, '{}'::jsonb);
  oh   jsonb := coalesce(OLD.field_hlc, '{}'::jsonb);
  outj jsonb := to_jsonb(OLD);
  outh jsonb := coalesce(OLD.field_hlc, '{}'::jsonb);
  k    text;
begin
  if app.is_system() then
    return NEW;
  end if;
  for k in select jsonb_object_keys(nh) loop
    continue when k = any (TG_ARGV) or k in ('id', 'band_id', 'gig_id', 'field_hlc', 'row_version',
                                             'created_at', 'updated_at', 'updated_by_email');
    continue when not (n ? k);
    if (oh ->> k) is null or (nh ->> k) > (oh ->> k) then
      outj := jsonb_set(outj, array[k], n -> k);
      outh := jsonb_set(outh, array[k], nh -> k);
    elsif (n -> k) is distinct from (o -> k) then
      perform app.write_audit(
        coalesce((n ->> 'band_id')::uuid, (n ->> 'id')::uuid), TG_TABLE_NAME,
        coalesce((n ->> 'id')::uuid, (n ->> 'gig_id')::uuid), 'lww_overwrite',
        jsonb_build_object(k, n -> k, 'hlc', nh ->> k), jsonb_build_object(k, o -> k, 'hlc', oh ->> k), null);
    end if;
  end loop;
  outj := jsonb_set(outj, '{field_hlc}', outh);
  NEW := jsonb_populate_record(NEW, outj);
  return NEW;
end $$;

-- Children of a finalized/cancelled gig are frozen until the owner reopens it.
create or replace function app.guard_gig_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if app.is_system() then return NEW; end if;
  select g.status into v_status from public.gigs g where g.id = NEW.gig_id;
  if v_status in ('finalized', 'cancelled') then
    raise exception 'GIG_LOCKED: gig % is %; the owner must reopen it first', NEW.gig_id, v_status
      using errcode = '42501';
  end if;
  return NEW;
end $$;

create or replace function app.guard_gig() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_system() then return NEW; end if;
  if TG_OP = 'INSERT' then
    NEW.status := 'draft';
    NEW.revision := 0;
    NEW.content_version := 0;
    return NEW;
  end if;
  if OLD.status in ('finalized', 'cancelled') then
    raise exception 'GIG_LOCKED: gig % is %', OLD.id, OLD.status using errcode = '42501';
  end if;
  if NEW.deleted_at is not null and OLD.deleted_at is null and OLD.revision > 0 then
    raise exception 'GIG_HAS_HISTORY: a gig that was finalized cannot be deleted' using errcode = '42501';
  end if;
  return NEW;
end $$;

create or replace function app.gig_content_bump_self() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_system() then
    NEW.content_version := OLD.content_version + 1;
  end if;
  return NEW;
end $$;

create or replace function app.bump_gig_content() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.system', 'on', true);
  update public.gigs set content_version = content_version + 1 where id = NEW.gig_id;
  perform set_config('app.system', 'off', true);
  return null;
end $$;

-- Roster roles, share weight and archiving are owner-only. Co-managers may add guests
-- and edit a guest's name/phone/fee.
create or replace function app.guard_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_system() or app.is_owner(NEW.band_id) then return NEW; end if;
  if TG_OP = 'INSERT' then
    if NEW.member_type <> 'guest' then
      raise exception 'OWNER_ONLY: only the owner can add core members' using errcode = '42501';
    end if;
    NEW.share_weight := 1;
    return NEW;
  end if;
  if OLD.member_type = 'core'
     or NEW.member_type is distinct from OLD.member_type
     or NEW.share_weight is distinct from OLD.share_weight
     or NEW.instrument_id is distinct from OLD.instrument_id
     or NEW.archived_at is distinct from OLD.archived_at then
    raise exception 'OWNER_ONLY: only the owner can edit roster roles, share weight or archive' using errcode = '42501';
  end if;
  return NEW;
end $$;

-- Assignment share weight always comes from the member record unless the owner sets it.
create or replace function app.guard_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_weight numeric;
begin
  if app.is_system() or app.is_owner(NEW.band_id) then return NEW; end if;
  select m.share_weight into v_weight from public.members m where m.id = NEW.member_id;
  NEW.share_weight := coalesce(v_weight, 1);
  return NEW;
end $$;

-- At most 2 active operators per band, exactly one of them the owner.
create or replace function app.guard_operators() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_active int; v_owners int;
begin
  if NEW.revoked_at is null then
    select count(*), count(*) filter (where role = 'owner') into v_active, v_owners
    from public.allowed_operators
    where band_id = NEW.band_id and revoked_at is null and id <> NEW.id;
    if v_active >= 2 then
      raise exception 'MAX_OPERATORS: a band can have at most 2 operators' using errcode = '42501';
    end if;
    if NEW.role = 'owner' and v_owners >= 1 then
      raise exception 'ONE_OWNER: the band already has an owner' using errcode = '42501';
    end if;
  end if;
  if TG_OP = 'UPDATE' and OLD.role = 'owner' and (NEW.revoked_at is not null or NEW.role <> 'owner') then
    raise exception 'OWNER_LOCKED: the owner cannot be revoked or demoted from the app' using errcode = '42501';
  end if;
  return NEW;
end $$;

create or replace function app.guard_ledger_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_system() then return NEW; end if;
  if NEW.txn_type in ('gig_credit', 'gig_credit_reversal', 'band_fund_credit', 'band_fund_reversal') then
    raise exception 'SYSTEM_ONLY: % entries are created only by finalize_gig', NEW.txn_type using errcode = '42501';
  end if;
  if NEW.txn_type in ('adjustment', 'opening_balance') and not app.is_owner(NEW.band_id) then
    raise exception 'OWNER_ONLY: only the owner can post % entries', NEW.txn_type using errcode = '42501';
  end if;
  if NEW.reverses_txn_id is not null and not app.is_owner(NEW.band_id) then
    raise exception 'OWNER_ONLY: only the owner can reverse an entry' using errcode = '42501';
  end if;
  return NEW;
end $$;

-- ─── Attach triggers (drop-then-create keeps this file idempotent) ─────────
do $$
declare
  t text;
  lww_tables text[] := array['bands', 'instruments', 'ceremony_types', 'members', 'gigs',
                             'gig_sessions', 'gig_roster_assignments', 'gig_financials'];
  all_tables text[] := array['bands', 'allowed_operators', 'instruments', 'ceremony_types', 'members', 'gigs',
                             'gig_sessions', 'gig_roster_assignments', 'session_attendance_logs', 'gig_financials',
                             'gig_settlements', 'gig_settlement_lines', 'ledger_transactions', 'audit_logs'];
  append_only text[] := array['session_attendance_logs', 'ledger_transactions', 'gig_settlements',
                              'gig_settlement_lines', 'audit_logs'];
  gig_children text[] := array['gig_sessions', 'gig_roster_assignments', 'session_attendance_logs', 'gig_financials'];
begin
  foreach t in array all_tables loop
    execute format('drop trigger if exists t0_no_delete on public.%I', t);
    execute format('create trigger t0_no_delete before delete on public.%I for each row execute function app.reject_delete()', t);
  end loop;

  foreach t in array append_only loop
    execute format('drop trigger if exists t0_no_update on public.%I', t);
    execute format('create trigger t0_no_update before update on public.%I for each row execute function app.reject_update()', t);
    execute format('drop trigger if exists t3_stamp on public.%I', t);
    execute format('create trigger t3_stamp before insert on public.%I for each row execute function app.stamp_append_only()', t);
  end loop;

  foreach t in array lww_tables loop
    execute format('drop trigger if exists t2_lww on public.%I', t);
    if t = 'gigs' then
      execute 'create trigger t2_lww before update on public.gigs for each row execute function app.lww_merge(''status'', ''revision'', ''content_version'', ''created_by_email'')';
    else
      execute format('create trigger t2_lww before update on public.%I for each row execute function app.lww_merge()', t);
    end if;
  end loop;

  foreach t in array (lww_tables || array['allowed_operators']) loop
    execute format('drop trigger if exists t3_stamp on public.%I', t);
    execute format('create trigger t3_stamp before insert or update on public.%I for each row execute function app.stamp_mutable()', t);
  end loop;

  foreach t in array gig_children loop
    execute format('drop trigger if exists t1_guard_gig on public.%I', t);
    execute format('create trigger t1_guard_gig before insert or update on public.%I for each row execute function app.guard_gig_child()', t);
    execute format('drop trigger if exists t9_bump_content on public.%I', t);
    execute format('create trigger t9_bump_content after insert or update on public.%I for each row execute function app.bump_gig_content()', t);
  end loop;
end $$;

drop trigger if exists t1_guard on public.gigs;
create trigger t1_guard before insert or update on public.gigs for each row execute function app.guard_gig();
drop trigger if exists t4_content on public.gigs;
create trigger t4_content before update on public.gigs for each row execute function app.gig_content_bump_self();
drop trigger if exists t1_guard_member on public.members;
create trigger t1_guard_member before insert or update on public.members for each row execute function app.guard_member();
drop trigger if exists t1_guard_weight on public.gig_roster_assignments;
create trigger t1_guard_weight before insert or update on public.gig_roster_assignments for each row execute function app.guard_assignment();
drop trigger if exists t1_guard_ops on public.allowed_operators;
create trigger t1_guard_ops before insert or update on public.allowed_operators for each row execute function app.guard_operators();
drop trigger if exists t1_guard_ledger on public.ledger_transactions;
create trigger t1_guard_ledger before insert on public.ledger_transactions for each row execute function app.guard_ledger_insert();

-- ─── Row Level Security ────────────────────────────────────────────────────
do $$
declare
  t text;
  op_rw text[] := array['ceremony_types', 'gigs', 'gig_sessions', 'gig_roster_assignments', 'gig_financials', 'members'];
  op_append text[] := array['session_attendance_logs', 'ledger_transactions'];
  op_read text[] := array['gig_settlements', 'gig_settlement_lines', 'audit_logs'];
  everything text[] := array['bands', 'allowed_operators', 'instruments', 'ceremony_types', 'members', 'gigs',
                             'gig_sessions', 'gig_roster_assignments', 'session_attendance_logs', 'gig_financials',
                             'gig_settlements', 'gig_settlement_lines', 'ledger_transactions', 'audit_logs'];
  p text;
begin
  foreach t in array everything loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p, t);
    end loop;
  end loop;

  foreach t in array op_rw loop
    execute format('create policy op_select on public.%I for select to authenticated using (app.is_operator(band_id))', t);
    execute format('create policy op_insert on public.%I for insert to authenticated with check (app.is_operator(band_id))', t);
    execute format('create policy op_update on public.%I for update to authenticated using (app.is_operator(band_id)) with check (app.is_operator(band_id))', t);
  end loop;

  foreach t in array op_append loop
    execute format('create policy op_select on public.%I for select to authenticated using (app.is_operator(band_id))', t);
    execute format('create policy op_insert on public.%I for insert to authenticated with check (app.is_operator(band_id))', t);
  end loop;

  foreach t in array op_read loop
    execute format('create policy op_select on public.%I for select to authenticated using (app.is_operator(band_id))', t);
  end loop;
end $$;

-- Band settings: everyone on the allowlist reads, only the owner changes.
create policy op_select on public.bands for select to authenticated using (app.is_operator(id));
create policy owner_update on public.bands for update to authenticated using (app.is_owner(id)) with check (app.is_owner(id));

-- Operators: allowlisted users see the allowlist; only the owner manages it.
create policy op_select on public.allowed_operators for select to authenticated using (app.is_operator(band_id));
create policy owner_insert on public.allowed_operators for insert to authenticated with check (app.is_owner(band_id));
create policy owner_update on public.allowed_operators for update to authenticated using (app.is_owner(band_id)) with check (app.is_owner(band_id));

-- Instruments (roster roles): owner-only writes.
create policy op_select on public.instruments for select to authenticated using (app.is_operator(band_id));
create policy owner_insert on public.instruments for insert to authenticated with check (app.is_owner(band_id));
create policy owner_update on public.instruments for update to authenticated using (app.is_owner(band_id)) with check (app.is_owner(band_id));

-- ─── Grants ────────────────────────────────────────────────────────────────
grant usage on schema app to authenticated, anon;
grant usage, select on sequence app.sync_seq to authenticated;
grant execute on all functions in schema app to authenticated;

revoke all on all tables in schema public from anon;
revoke delete, truncate on all tables in schema public from authenticated;
revoke update on public.session_attendance_logs, public.ledger_transactions, public.gig_settlements,
                 public.gig_settlement_lines, public.audit_logs from authenticated;
revoke insert on public.gig_settlements, public.gig_settlement_lines, public.audit_logs from authenticated;
grant select on public.health_check to anon, authenticated;
