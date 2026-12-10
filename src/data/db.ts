import Dexie, { type Table } from 'dexie';
import type {
  Assignment, AttendanceLog, AuditLog, Band, CeremonyType, Gig, GigFinancials, GigSession, GigSettlement,
  GigSettlementLine, Instrument, LedgerEntry, Member, MetaRow, Operator, OutboxItem,
} from './types';
import { IS_DEMO } from './config';

export class BandDB extends Dexie {
  bands!: Table<Band, string>;
  allowed_operators!: Table<Operator, string>;
  instruments!: Table<Instrument, string>;
  ceremony_types!: Table<CeremonyType, string>;
  members!: Table<Member, string>;
  gigs!: Table<Gig, string>;
  gig_sessions!: Table<GigSession, string>;
  gig_roster_assignments!: Table<Assignment, string>;
  session_attendance_logs!: Table<AttendanceLog, string>;
  gig_financials!: Table<GigFinancials, string>;
  gig_settlements!: Table<GigSettlement, string>;
  gig_settlement_lines!: Table<GigSettlementLine, string>;
  ledger_transactions!: Table<LedgerEntry, string>;
  audit_logs!: Table<AuditLog, string>;
  outbox!: Table<OutboxItem, number>;
  meta!: Table<MetaRow, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      bands: 'id',
      allowed_operators: 'id, band_id, email',
      instruments: 'id, band_id',
      ceremony_types: 'id, band_id',
      members: 'id, band_id, member_type',
      gigs: 'id, band_id, gig_date, status',
      gig_sessions: 'id, gig_id',
      gig_roster_assignments: 'id, gig_id, member_id',
      session_attendance_logs: 'id, gig_id, [session_id+assignment_id]',
      gig_financials: 'gig_id',
      gig_settlements: 'id, gig_id',
      gig_settlement_lines: 'id, settlement_id, gig_id',
      ledger_transactions: 'id, member_id, gig_id, account, txn_type',
      audit_logs: 'id, row_id',
      outbox: '++seq, [table+row_id]',
      meta: 'key',
    });
  }
}

export const db = new BandDB(IS_DEMO ? 'koli-band-demo' : 'koli-band');

/** Primary key column per synced table. */
export const PK: Record<string, string> = { gig_financials: 'gig_id' };
export const pkOf = (table: string) => PK[table] ?? 'id';

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
