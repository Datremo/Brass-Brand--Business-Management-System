import type { AttendanceStatus, PayrollInput, PayrollSeat } from '@/lib/payroll';
import { weightToMilli } from '@/lib/rounding';
import type { Assignment, AttendanceLog, Gig, GigFinancials, GigSession, GigSettlement, GigSettlementLine } from './types';

export interface GigBundle {
  gig: Gig;
  sessions: GigSession[]; // active, ordered
  seats: Assignment[]; // active, ordered by sr_no
  logs: AttendanceLog[];
  financials: GigFinancials | null;
  settlements: GigSettlement[]; // newest first
  lines: GigSettlementLine[]; // of the latest settlement
}

export const cellKey = (sessionId: string, seatId: string) => `${sessionId}|${seatId}`;

/** Current state per (session, seat) = the event with the highest HLC. */
export function currentAttendance(logs: readonly AttendanceLog[]): Map<string, AttendanceLog> {
  const out = new Map<string, AttendanceLog>();
  for (const l of logs) {
    const k = cellKey(l.session_id, l.assignment_id);
    const cur = out.get(k);
    if (!cur || l.hlc > cur.hlc) out.set(k, l);
  }
  return out;
}

export function statusOf(cells: Map<string, AttendanceLog>, sessionId: string, seatId: string): AttendanceStatus {
  return cells.get(cellKey(sessionId, seatId))?.status ?? 'unmarked';
}

export function toPayrollInput(b: GigBundle): PayrollInput {
  const cells = currentAttendance(b.logs);
  const seats: PayrollSeat[] = b.seats.map((s) => {
    const attendance: Record<string, AttendanceStatus> = {};
    for (const sess of b.sessions) attendance[sess.id] = statusOf(cells, sess.id, s.id);
    return {
      id: s.id,
      memberId: s.member_id,
      shareWeightMilli: weightToMilli(s.share_weight),
      payMode: s.pay_mode,
      flatFeePaise: s.flat_fee_paise,
      prorateFlatFee: s.prorate_flat_fee,
      replacesSeatId: s.replaces_assignment_id,
      lockedAmountPaise: s.locked_amount_paise,
      attendance,
      directPercentBp: s.direct_percent_bp,
    };
  });
  const f = b.financials;
  return {
    mode: b.gig.attendance_mode,
    sessions: b.sessions.map((s) => ({ id: s.id, weight: b.gig.weight_mode === 'custom' ? s.weight : 1 })),
    seats,
    bandShareCount: b.gig.band_share_count,
    roundingUnitPaise: b.gig.rounding_unit_paise,
    splitMode: b.gig.split_mode,
    money: {
      totalCallPaise: f?.total_call_paise ?? 0,
      tipsOtherPaise: f?.tips_other_paise ?? 0,
      busFarePaise: f?.bus_fare_paise ?? 0,
      otherExpensePaise: f?.other_expense_paise ?? 0,
    },
  };
}

export interface SessionProgress {
  marked: number;
  present: number;
  total: number;
}

export function sessionProgress(b: GigBundle): Map<string, SessionProgress> {
  const cells = currentAttendance(b.logs);
  const out = new Map<string, SessionProgress>();
  for (const s of b.sessions) {
    let marked = 0;
    let present = 0;
    for (const seat of b.seats) {
      const st = statusOf(cells, s.id, seat.id);
      if (st !== 'unmarked') marked++;
      if (st === 'present') present++;
    }
    out.set(s.id, { marked, present, total: b.seats.length });
  }
  return out;
}

export function isLocked(gig: Gig): boolean {
  return gig.status === 'finalized' || gig.status === 'cancelled';
}

/** Seats that replaced this seat (direct children). */
export function replacementsOf(seats: readonly Assignment[], seatId: string): Assignment[] {
  return seats.filter((s) => s.replaces_assignment_id === seatId);
}

/** Has the seat ever been marked (any status other than unmarked)? */
export function seatHasMarks(logs: readonly AttendanceLog[], seatId: string): boolean {
  const cells = currentAttendance(logs);
  for (const [k, l] of cells) if (k.endsWith(`|${seatId}`) && l.status !== 'unmarked') return true;
  return false;
}
