/** Owner-only one-tap backup: full JSON snapshot + human-readable CSV tables, in one ZIP. */
import { rupeesCell, toCsv } from '@/lib/csv';
import { balancesByMember, balanceState, type LedgerEntry } from '@/lib/ledger';
import { formatAttendance } from '@/lib/payroll';
import { makeZip } from '@/lib/zip';
import { todayISO } from '@/lib/utils';
import { db } from './db';
import { AppError, requireAdmin } from './session';
import { getSupabase } from './supabase';
import type {
  Assignment, AttendanceLog, AuditLog, Band, CeremonyType, Gig, GigFinancials, GigSession, GigSettlement, GigSettlementLine,
  Instrument, Member, Operator,
} from './types';

export interface BackupSnapshot {
  format: 'koli-band-backup/1';
  exported_at: string;
  band_id: string;
  source: 'server' | 'this-phone';
  bands: Band[];
  allowed_operators: Operator[];
  instruments: Instrument[];
  ceremony_types: CeremonyType[];
  members: Member[];
  gigs: Gig[];
  gig_sessions: GigSession[];
  gig_roster_assignments: Assignment[];
  session_attendance_logs: AttendanceLog[];
  gig_financials: GigFinancials[];
  gig_settlements: GigSettlement[];
  gig_settlement_lines: GigSettlementLine[];
  ledger_transactions: LedgerEntry[];
  audit_logs: AuditLog[];
}

async function localSnapshot(bandId: string): Promise<BackupSnapshot> {
  const byBand = <T extends { band_id: string }>(rows: T[]) => rows.filter((r) => r.band_id === bandId);
  return {
    format: 'koli-band-backup/1',
    exported_at: new Date().toISOString(),
    band_id: bandId,
    source: 'this-phone',
    bands: (await db.bands.toArray()).filter((b) => b.id === bandId),
    allowed_operators: byBand(await db.allowed_operators.toArray()),
    instruments: byBand(await db.instruments.toArray()),
    ceremony_types: byBand(await db.ceremony_types.toArray()),
    members: byBand(await db.members.toArray()),
    gigs: byBand(await db.gigs.toArray()),
    gig_sessions: byBand(await db.gig_sessions.toArray()),
    gig_roster_assignments: byBand(await db.gig_roster_assignments.toArray()),
    session_attendance_logs: byBand(await db.session_attendance_logs.toArray()),
    gig_financials: byBand(await db.gig_financials.toArray()),
    gig_settlements: byBand(await db.gig_settlements.toArray()),
    gig_settlement_lines: byBand(await db.gig_settlement_lines.toArray()),
    ledger_transactions: byBand(await db.ledger_transactions.toArray()),
    audit_logs: byBand(await db.audit_logs.toArray()),
  };
}

export async function takeSnapshot(): Promise<BackupSnapshot> {
  const c = requireAdmin();
  if (!c.isDemo && navigator.onLine) {
    const { data, error } = await getSupabase()!.rpc('export_backup');
    if (error) throw new AppError(/OWNER_ONLY/.test(error.message) ? 'OWNER_ONLY' : 'SERVER_ERROR', error.message);
    return { ...(data as Omit<BackupSnapshot, 'source'>), source: 'server' };
  }
  return localSnapshot(c.bandId);
}

export function snapshotToCsvFiles(s: BackupSnapshot): { name: string; data: string }[] {
  const instruments = new Map(s.instruments.map((i) => [i.id, i]));
  const members = new Map(s.members.map((m) => [m.id, m]));
  const gigs = new Map(s.gigs.map((g) => [g.id, g]));
  const ceremonies = new Map(s.ceremony_types.map((c) => [c.id, c]));
  const fin = new Map(s.gig_financials.map((f) => [f.gig_id, f]));
  const seats = new Map(s.gig_roster_assignments.map((a) => [a.id, a]));
  const latest = new Map<string, GigSettlement>();
  for (const st of s.gig_settlements) {
    const cur = latest.get(st.gig_id);
    if (!cur || st.revision > cur.revision) latest.set(st.gig_id, st);
  }
  const latestIds = new Set([...latest.values()].map((x) => x.id));

  const membersCsv = toCsv(
    ['Sr. No.', 'नाव', 'Name', 'Nickname', 'Instrument', 'Phone', 'Share weight', 'Type', 'Archived'],
    [...s.members]
      .sort((a, b) => (a.register_sr_no ?? 999) - (b.register_sr_no ?? 999))
      .map((m) => [m.register_sr_no, m.display_name_mr, m.display_name_en, m.nickname, instruments.get(m.instrument_id)?.name_en ?? instruments.get(m.instrument_id)?.name_mr, m.phone, m.share_weight, m.member_type, m.archived_at ? 'yes' : '']),
  );

  const gigsCsv = toCsv(
    ['Date', 'Title', 'From', 'To', 'Ceremonies', 'Status', 'Revision', 'Total call ₹', 'Tips ₹', 'Bus ₹', 'Other ₹', 'Net ₹', 'Band fund ₹'],
    [...s.gigs]
      .filter((g) => !g.deleted_at)
      .sort((a, b) => a.gig_date.localeCompare(b.gig_date))
      .map((g) => {
        const f = fin.get(g.id);
        const net = f ? f.total_call_paise + f.tips_other_paise - f.bus_fare_paise - f.other_expense_paise : 0;
        return [
          g.gig_date, g.title ?? '', g.route_from, g.route_to, g.ceremony_type_ids.map((id) => ceremonies.get(id)?.label_mr).filter(Boolean).join(' / '),
          g.status, g.revision, rupeesCell(f?.total_call_paise), rupeesCell(f?.tips_other_paise), rupeesCell(f?.bus_fare_paise),
          rupeesCell(f?.other_expense_paise), rupeesCell(net), rupeesCell(latest.get(g.id)?.band_fund_paise),
        ];
      }),
  );

  const registerCsv = toCsv(
    ['Order date', 'From', 'To', 'Revision', 'Sr. No.', 'Instrument', 'नाव', 'हजेरी', 'रक्कम ₹', 'Locked', 'Flat fee'],
    s.gig_settlement_lines
      .filter((l) => latestIds.has(l.settlement_id))
      .map((l) => {
        const g = gigs.get(l.gig_id);
        const seat = l.assignment_id ? seats.get(l.assignment_id) : undefined;
        const st = s.gig_settlements.find((x) => x.id === l.settlement_id);
        return [
          g?.gig_date, g?.route_from, g?.route_to, st?.revision, seat?.sr_no ?? 'बँड', seat?.instrument_name_snapshot ?? '', seat?.name_snapshot ?? 'बँड',
          l.line_kind === 'member' ? formatAttendance(l.attendance_num, l.attendance_den) : '', rupeesCell(l.amount_paise), l.is_locked ? 'yes' : '', l.is_flat_fee ? 'yes' : '',
        ];
      })
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])) || Number(a[4]) - Number(b[4])),
  );

  const ledgerCsv = toCsv(
    ['Date', 'Account', 'Member', 'Type', 'Amount ₹ (+ band owes / − owes band)', 'Method', 'Order date', 'Note', 'By', 'Recorded at'],
    [...s.ledger_transactions]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((e) => [
        e.occurred_on, e.account, e.member_id ? members.get(e.member_id)?.display_name_mr : 'बँड fund', e.txn_type, rupeesCell(e.amount_paise),
        e.method, e.gig_id ? gigs.get(e.gig_id)?.gig_date : '', e.note, e.created_by_email, e.created_at,
      ]),
  );

  const balances = balancesByMember(s.ledger_transactions);
  const balancesCsv = toCsv(
    ['नाव', 'Name', 'Earned ₹', 'Paid ₹', 'Advances ₹', 'Repaid ₹', 'Net ₹', 'Status'],
    [...balances.entries()].map(([id, b]) => {
      const m = members.get(id);
      return [m?.display_name_mr, m?.display_name_en, rupeesCell(b.earnedPaise), rupeesCell(b.paidPaise), rupeesCell(b.advancesPaise), rupeesCell(b.repaymentsPaise), rupeesCell(b.netPaise), balanceState(b.netPaise)];
    }),
  );

  return [
    { name: 'members.csv', data: membersCsv },
    { name: 'gigs.csv', data: gigsCsv },
    { name: 'register.csv', data: registerCsv },
    { name: 'ledger.csv', data: ledgerCsv },
    { name: 'balances.csv', data: balancesCsv },
  ];
}

export async function buildBackupFiles(): Promise<{ zip: File; json: File; snapshot: BackupSnapshot }> {
  const snapshot = await takeSnapshot();
  const stamp = todayISO();
  const jsonText = JSON.stringify(snapshot, null, 2);
  const zipBytes = makeZip([{ name: 'backup.json', data: jsonText }, ...snapshotToCsvFiles(snapshot).map((f) => ({ name: `csv/${f.name}`, data: f.data }))]);
  return {
    zip: new File([zipBytes as BlobPart], `koli-band-backup-${stamp}.zip`, { type: 'application/zip' }),
    json: new File([jsonText], `koli-band-backup-${stamp}.json`, { type: 'application/json' }),
    snapshot,
  };
}
