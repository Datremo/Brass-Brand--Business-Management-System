/**
 * Row types — identical (snake_case) to the Supabase tables so rows sync without mapping.
 * Money is always integer PAISE.
 */
import type { PromoSettings } from '@/lib/promo';
import type { LedgerEntry } from '@/lib/ledger';

export type { LedgerEntry };

/*
 * Columns kept in the database for older rows. The app now writes only the percentage model:
 * attendance_mode 'direct', split_mode 'pool_split', band_share_count 2, pay_mode 'pool_share'.
 */
export type AttendanceMode = 'sessions' | 'direct';
export type SplitMode = 'pool_split' | 'fixed_per_head';
export type PayMode = 'pool_share' | 'flat_fee';
export type AttendanceStatus = 'present' | 'absent' | 'cancelled' | 'unmarked';

export type FieldHlc = Record<string, string>;

interface Synced {
  row_version?: number;
  updated_at?: string;
  updated_by_email?: string | null;
  field_hlc?: FieldHlc;
}

export interface Band extends Synced {
  id: string;
  name_mr: string;
  name_en: string | null;
  band_share_count: number;
  rounding_unit_paise: 100 | 1000;
  split_mode: SplitMode;
  season_start_month: number;
  onboarded_at: string | null;
  /** Sheet language per part, see features/export/register-labels.ts. Missing → Marathi. */
  register_prefs?: Partial<Record<'band_name' | 'headings' | 'instruments' | 'names' | 'ceremonies', 'mr' | 'en'>> | null;
  /** The public website (migration 13). Undefined on a live device = the database has not been updated yet. */
  promo?: PromoSettings | null;
  created_at: string;
}

/** One role since 2026-12-10: every account is an admin. 'owner'/'manager' may still arrive from old rows. */
export type OperatorRole = 'admin' | 'owner' | 'manager';

export interface Operator extends Synced {
  id: string;
  band_id: string;
  email: string;
  role: OperatorRole;
  display_name: string | null;
  created_at: string;
  revoked_at: string | null;
}

export interface Instrument extends Synced {
  id: string;
  band_id: string;
  code: string;
  name_mr: string;
  name_en: string | null;
  color: string;
  sort_order: number;
  archived_at: string | null;
  created_at: string;
}

export interface CeremonyType extends Synced {
  id: string;
  band_id: string;
  label_mr: string;
  label_en: string | null;
  sort_order: number;
  archived_at: string | null;
  created_at: string;
}

export interface Member extends Synced {
  id: string;
  band_id: string;
  member_type: 'core' | 'guest';
  display_name_mr: string;
  display_name_en: string | null;
  nickname: string | null;
  instrument_id: string;
  phone: string | null;
  register_sr_no: number | null;
  share_weight: number;
  default_flat_fee_paise: number | null;
  archived_at: string | null;
  created_at: string;
}

export type GigStatus = 'draft' | 'finalized' | 'reopened' | 'cancelled';

export interface Gig extends Synced {
  id: string;
  band_id: string;
  gig_date: string;
  /** Short event name ("Patil wedding"). Optional; older rows have none. */
  title?: string | null;
  route_from: string | null;
  route_to: string | null;
  ceremony_type_ids: string[];
  attendance_mode: AttendanceMode;
  weight_mode: 'equal' | 'custom';
  band_share_count: number;
  rounding_unit_paise: 100 | 1000;
  split_mode: SplitMode;
  /** Manual mode: every amount is typed. Missing on rows from before migration 12 = automatic. */
  manual_amounts?: boolean;
  /** Typed बँड 1 / बँड 2 / बँड फंड amounts; null = use the calculated one. */
  manual_band1_paise?: number | null;
  manual_band2_paise?: number | null;
  manual_fund_paise?: number | null;
  status: GigStatus;
  revision: number;
  content_version: number;
  notes: string | null;
  deleted_at: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface GigSession extends Synced {
  id: string;
  band_id: string;
  gig_id: string;
  label_mr: string;
  label_en: string | null;
  sort_order: number;
  weight: number;
  deleted_at: string | null;
  created_at: string;
}

export interface Assignment extends Synced {
  id: string;
  band_id: string;
  gig_id: string;
  member_id: string;
  sr_no: number;
  instrument_id: string | null;
  instrument_name_snapshot: string | null;
  name_snapshot: string;
  share_weight: number;
  pay_mode: PayMode;
  flat_fee_paise: number | null;
  prorate_flat_fee: boolean;
  replaces_assignment_id: string | null;
  direct_percent_bp: number | null;
  /** Manual mode: the amount typed for this musician; null = use the calculated one. */
  locked_amount_paise: number | null;
  removed_at: string | null;
  created_at: string;
}

export interface AttendanceLog {
  id: string;
  band_id: string;
  gig_id: string;
  session_id: string;
  assignment_id: string;
  status: AttendanceStatus;
  hlc: string;
  device_id: string;
  recorded_by_email: string | null;
  recorded_at: string;
  row_version?: number;
}

export interface GigFinancials extends Synced {
  gig_id: string;
  band_id: string;
  total_call_paise: number;
  tips_other_paise: number;
  bus_fare_paise: number;
  other_expense_paise: number;
  other_expense_note: string | null;
  created_at: string;
}

export interface GigSettlement {
  id: string;
  band_id: string;
  gig_id: string;
  revision: number;
  content_version: number;
  split_mode: SplitMode;
  rounding_unit_paise: number;
  band_share_count: number;
  total_inflow_paise: number;
  expenses_paise: number;
  net_pool_paise: number;
  flat_fees_paise: number;
  locked_paise: number;
  band_fund_paise: number;
  rounding_remainder_paise: number;
  engine_version: string;
  manual_amounts?: boolean;
  /** Σ lines − net pool; negative only when an admin confirmed a manual sheet that leaves money over. */
  mismatch_paise?: number;
  reopen_reason: string | null;
  finalized_by_email: string | null;
  finalized_at: string;
  row_version?: number;
}

export interface GigSettlementLine {
  id: string;
  band_id: string;
  settlement_id: string;
  gig_id: string;
  line_kind: 'member' | 'band_fund';
  assignment_id: string | null;
  member_id: string | null;
  attendance_num: number;
  attendance_den: number;
  units: number;
  amount_paise: number;
  is_locked: boolean;
  is_flat_fee: boolean;
  row_version?: number;
}

export interface AuditLog {
  id: string;
  band_id: string;
  actor_email: string | null;
  table_name: string;
  row_id: string | null;
  action: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  at: string;
  row_version?: number;
}

export type SyncedTable =
  | 'bands'
  | 'allowed_operators'
  | 'instruments'
  | 'ceremony_types'
  | 'members'
  | 'gigs'
  | 'gig_sessions'
  | 'gig_roster_assignments'
  | 'session_attendance_logs'
  | 'gig_financials'
  | 'gig_settlements'
  | 'gig_settlement_lines'
  | 'ledger_transactions'
  | 'audit_logs';

export interface OutboxItem {
  seq?: number;
  table: SyncedTable;
  op: 'insert' | 'patch';
  row_id: string;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface AttentionItem {
  id: string;
  table: SyncedTable;
  op: 'insert' | 'patch';
  row_id: string;
  message: string;
  at: string;
}
