-- ════════════════════════════════════════════════════════════════════════════
-- Koli Raja Brass Band — schema (idempotent: safe to run more than once)
-- Money: bigint PAISE only. Attendance: append-only events. Ledger: append-only.
-- ════════════════════════════════════════════════════════════════════════════

create schema if not exists app;
create sequence if not exists app.sync_seq;

-- ─── Helpers used by column defaults ────────────────────────────────────────
create or replace function app.jwt_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', ''));
$$;

-- ─── Tenancy & access ──────────────────────────────────────────────────────
create table if not exists public.bands (
  id                  uuid primary key default gen_random_uuid(),
  name_mr             text not null,
  name_en             text,
  band_share_count    smallint not null default 2 check (band_share_count between 0 and 10),
  rounding_unit_paise int not null default 1000 check (rounding_unit_paise in (100, 1000)),
  split_mode          text not null default 'pool_split' check (split_mode in ('pool_split', 'fixed_per_head')),
  season_start_month  smallint not null default 11 check (season_start_month between 1 and 12),
  onboarded_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  updated_by_email    text,
  row_version         bigint not null default nextval('app.sync_seq'),
  field_hlc           jsonb not null default '{}'::jsonb
);

create table if not exists public.allowed_operators (
  id               uuid primary key default gen_random_uuid(),
  band_id          uuid not null references public.bands(id),
  email            text not null check (email = lower(email) and position('@' in email) > 1),
  role             text not null check (role in ('owner', 'manager')),
  display_name     text,
  created_at       timestamptz not null default now(),
  created_by_email text default app.jwt_email(),
  revoked_at       timestamptz,
  updated_at       timestamptz not null default now(),
  updated_by_email text,
  row_version      bigint not null default nextval('app.sync_seq'),
  field_hlc        jsonb not null default '{}'::jsonb
);
create unique index if not exists allowed_operators_active_email
  on public.allowed_operators (band_id, email) where revoked_at is null;

-- ─── Reference data ────────────────────────────────────────────────────────
create table if not exists public.instruments (
  id               uuid primary key default gen_random_uuid(),
  band_id          uuid not null references public.bands(id),
  code             text not null default 'custom',
  name_mr          text not null,
  name_en          text,
  color            text not null default 'custom',
  sort_order       int not null default 0,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by_email text,
  row_version      bigint not null default nextval('app.sync_seq'),
  field_hlc        jsonb not null default '{}'::jsonb,
  unique (id, band_id)
);

create table if not exists public.ceremony_types (
  id               uuid primary key default gen_random_uuid(),
  band_id          uuid not null references public.bands(id),
  label_mr         text not null,
  label_en         text,
  sort_order       int not null default 0,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by_email text,
  row_version      bigint not null default nextval('app.sync_seq'),
  field_hlc        jsonb not null default '{}'::jsonb
);

-- ─── Master roster ─────────────────────────────────────────────────────────
create table if not exists public.members (
  id                     uuid primary key default gen_random_uuid(),
  band_id                uuid not null references public.bands(id),
  member_type            text not null default 'core' check (member_type in ('core', 'guest')),
  display_name_mr        text not null,
  display_name_en        text,
  nickname               text,
  instrument_id          uuid not null,
  phone                  text,
  register_sr_no         int,
  share_weight           numeric(6, 3) not null default 1.000 check (share_weight > 0 and share_weight <= 10),
  default_flat_fee_paise bigint check (default_flat_fee_paise >= 0),
  archived_at            timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  updated_by_email       text,
  row_version            bigint not null default nextval('app.sync_seq'),
  field_hlc              jsonb not null default '{}'::jsonb,
  unique (id, band_id),
  foreign key (instrument_id, band_id) references public.instruments (id, band_id)
);

-- ─── Gigs ──────────────────────────────────────────────────────────────────
create table if not exists public.gigs (
  id                  uuid primary key default gen_random_uuid(),
  band_id             uuid not null references public.bands(id),
  gig_date            date not null,
  route_from          text,
  route_to            text,
  ceremony_type_ids   uuid[] not null default '{}',
  attendance_mode     text not null default 'sessions' check (attendance_mode in ('sessions', 'direct')),
  weight_mode         text not null default 'equal' check (weight_mode in ('equal', 'custom')),
  band_share_count    smallint not null default 2 check (band_share_count between 0 and 10),
  rounding_unit_paise int not null default 1000 check (rounding_unit_paise in (100, 1000)),
  split_mode          text not null default 'pool_split' check (split_mode in ('pool_split', 'fixed_per_head')),
  status              text not null default 'draft' check (status in ('draft', 'finalized', 'reopened', 'cancelled')),
  revision            int not null default 0,
  content_version     bigint not null default 0,
  notes               text,
  deleted_at          timestamptz,
  created_by_email    text default app.jwt_email(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  updated_by_email    text,
  row_version         bigint not null default nextval('app.sync_seq'),
  field_hlc           jsonb not null default '{}'::jsonb,
  unique (id, band_id)
);
create index if not exists gigs_band_date on public.gigs (band_id, gig_date desc);

create table if not exists public.gig_sessions (
  id               uuid primary key default gen_random_uuid(),
  band_id          uuid not null,
  gig_id           uuid not null,
  label_mr         text not null,
  label_en         text,
  sort_order       int not null default 0,
  weight           int not null default 1 check (weight > 0 and weight <= 1000),
  deleted_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  updated_by_email text,
  row_version      bigint not null default nextval('app.sync_seq'),
  field_hlc        jsonb not null default '{}'::jsonb,
  foreign key (gig_id, band_id) references public.gigs (id, band_id)
);
create index if not exists gig_sessions_gig on public.gig_sessions (gig_id);

create table if not exists public.gig_roster_assignments (
  id                       uuid primary key default gen_random_uuid(),
  band_id                  uuid not null,
  gig_id                   uuid not null,
  member_id                uuid not null,
  sr_no                    int not null default 0,
  instrument_id            uuid,
  instrument_name_snapshot text,
  name_snapshot            text not null,
  share_weight             numeric(6, 3) not null default 1.000 check (share_weight > 0 and share_weight <= 10),
  pay_mode                 text not null default 'pool_share' check (pay_mode in ('pool_share', 'flat_fee')),
  flat_fee_paise           bigint check (flat_fee_paise >= 0),
  prorate_flat_fee         boolean not null default false,
  replaces_assignment_id   uuid references public.gig_roster_assignments (id),
  direct_percent_bp        int check (direct_percent_bp in (0, 2500, 5000, 7500, 10000)),
  locked_amount_paise      bigint check (locked_amount_paise >= 0),
  removed_at               timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  updated_by_email         text,
  row_version              bigint not null default nextval('app.sync_seq'),
  field_hlc                jsonb not null default '{}'::jsonb,
  foreign key (gig_id, band_id) references public.gigs (id, band_id),
  foreign key (member_id, band_id) references public.members (id, band_id),
  check (pay_mode = 'pool_share' or flat_fee_paise is not null)
);
create unique index if not exists one_seat_per_member
  on public.gig_roster_assignments (gig_id, member_id) where removed_at is null;
create index if not exists assignments_gig on public.gig_roster_assignments (gig_id);

-- Append-only event log: never updated, never deleted.
create table if not exists public.session_attendance_logs (
  id                uuid primary key default gen_random_uuid(),
  band_id           uuid not null,
  gig_id            uuid not null,
  session_id        uuid not null references public.gig_sessions (id),
  assignment_id     uuid not null references public.gig_roster_assignments (id),
  status            text not null check (status in ('present', 'absent', 'cancelled', 'unmarked')),
  hlc               text not null,
  device_id         text not null,
  recorded_by_email text,
  recorded_at       timestamptz not null default now(),
  row_version       bigint not null default nextval('app.sync_seq'),
  foreign key (gig_id, band_id) references public.gigs (id, band_id)
);
create index if not exists attendance_cell on public.session_attendance_logs (session_id, assignment_id, hlc desc);
create index if not exists attendance_gig on public.session_attendance_logs (gig_id);

create or replace view public.session_attendance_current with (security_invoker = on) as
  select distinct on (session_id, assignment_id) *
  from public.session_attendance_logs
  order by session_id, assignment_id, hlc desc;

create table if not exists public.gig_financials (
  gig_id              uuid primary key,
  band_id             uuid not null,
  total_call_paise    bigint not null default 0 check (total_call_paise >= 0),
  tips_other_paise    bigint not null default 0 check (tips_other_paise >= 0),
  bus_fare_paise      bigint not null default 0 check (bus_fare_paise >= 0),
  other_expense_paise bigint not null default 0 check (other_expense_paise >= 0),
  other_expense_note  text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  updated_by_email    text,
  row_version         bigint not null default nextval('app.sync_seq'),
  field_hlc           jsonb not null default '{}'::jsonb,
  foreign key (gig_id, band_id) references public.gigs (id, band_id)
);

-- ─── Settlement snapshots (written only by finalize_gig) ──────────────────
create table if not exists public.gig_settlements (
  id                       uuid primary key default gen_random_uuid(),
  band_id                  uuid not null,
  gig_id                   uuid not null,
  revision                 int not null,
  content_version          bigint not null,
  split_mode               text not null,
  rounding_unit_paise      int not null,
  band_share_count         smallint not null,
  total_inflow_paise       bigint not null,
  expenses_paise           bigint not null,
  net_pool_paise           bigint not null,
  flat_fees_paise          bigint not null,
  locked_paise             bigint not null,
  band_fund_paise          bigint not null,
  rounding_remainder_paise bigint not null,
  engine_version           text not null,
  reopen_reason            text,
  finalized_by_email       text,
  finalized_at             timestamptz not null default now(),
  row_version              bigint not null default nextval('app.sync_seq'),
  unique (gig_id, revision),
  foreign key (gig_id, band_id) references public.gigs (id, band_id)
);

create table if not exists public.gig_settlement_lines (
  id              uuid primary key default gen_random_uuid(),
  band_id         uuid not null,
  settlement_id   uuid not null references public.gig_settlements (id),
  gig_id          uuid not null,
  line_kind       text not null check (line_kind in ('member', 'band_fund')),
  assignment_id   uuid references public.gig_roster_assignments (id),
  member_id       uuid,
  attendance_num  bigint not null,
  attendance_den  bigint not null check (attendance_den > 0),
  units           bigint not null,
  amount_paise    bigint not null check (amount_paise >= 0),
  is_locked       boolean not null default false,
  is_flat_fee     boolean not null default false,
  row_version     bigint not null default nextval('app.sync_seq'),
  check ((line_kind = 'member') = (assignment_id is not null))
);
create index if not exists settlement_lines_settlement on public.gig_settlement_lines (settlement_id);

-- ─── Ledger (append-only) ─────────────────────────────────────────────────
-- Sign: + = band owes member · − = member owes band.
create table if not exists public.ledger_transactions (
  id               uuid primary key default gen_random_uuid(),
  band_id          uuid not null references public.bands(id),
  account          text not null check (account in ('member', 'band_fund')),
  member_id        uuid,
  txn_type         text not null check (txn_type in (
                     'gig_credit', 'gig_credit_reversal', 'payout', 'advance', 'repayment',
                     'band_fund_credit', 'band_fund_reversal', 'opening_balance', 'adjustment')),
  amount_paise     bigint not null check (amount_paise <> 0),
  gig_id           uuid,
  settlement_id    uuid references public.gig_settlements (id),
  reverses_txn_id  uuid references public.ledger_transactions (id),
  method           text check (method in ('cash', 'upi', 'bank', 'other')),
  occurred_on      date not null default current_date,
  note             text,
  device_id        text,
  created_at       timestamptz not null default now(),
  created_by_email text,
  row_version      bigint not null default nextval('app.sync_seq'),
  check ((account = 'member') = (member_id is not null)),
  check (txn_type not in ('payout', 'advance') or amount_paise < 0),
  check (txn_type <> 'repayment' or amount_paise > 0)
);
create unique index if not exists one_reversal_per_txn
  on public.ledger_transactions (reverses_txn_id) where reverses_txn_id is not null;
create index if not exists ledger_member on public.ledger_transactions (band_id, member_id);
create index if not exists ledger_gig on public.ledger_transactions (gig_id);

create or replace view public.member_balances with (security_invoker = on) as
  select band_id, member_id,
         sum(amount_paise)                                                                     as net_paise,
         coalesce(sum(amount_paise) filter (where txn_type in ('gig_credit', 'gig_credit_reversal')), 0) as earned_paise,
         coalesce(-sum(amount_paise) filter (where txn_type = 'payout'), 0)                    as paid_paise,
         coalesce(-sum(amount_paise) filter (where txn_type = 'advance'), 0)                   as advances_paise
  from public.ledger_transactions
  where account = 'member'
  group by band_id, member_id;

-- ─── Audit log ────────────────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  band_id     uuid not null,
  actor_email text,
  table_name  text not null,
  row_id      uuid,
  action      text not null,
  before      jsonb,
  after       jsonb,
  reason      text,
  at          timestamptz not null default now(),
  row_version bigint not null default nextval('app.sync_seq')
);
create index if not exists audit_band on public.audit_logs (band_id, at desc);

-- ─── Keep-alive health view (read-only, no data) ──────────────────────────
create or replace view public.health_check with (security_invoker = on) as select true as ok;

-- Sync pull indexes
create index if not exists bands_rv on public.bands (row_version);
create index if not exists operators_rv on public.allowed_operators (row_version);
create index if not exists instruments_rv on public.instruments (row_version);
create index if not exists ceremony_rv on public.ceremony_types (row_version);
create index if not exists members_rv on public.members (row_version);
create index if not exists gigs_rv on public.gigs (row_version);
create index if not exists sessions_rv on public.gig_sessions (row_version);
create index if not exists assignments_rv on public.gig_roster_assignments (row_version);
create index if not exists attendance_rv on public.session_attendance_logs (row_version);
create index if not exists financials_rv on public.gig_financials (row_version);
create index if not exists settlements_rv on public.gig_settlements (row_version);
create index if not exists lines_rv on public.gig_settlement_lines (row_version);
create index if not exists ledger_rv on public.ledger_transactions (row_version);
create index if not exists audit_rv on public.audit_logs (row_version);
