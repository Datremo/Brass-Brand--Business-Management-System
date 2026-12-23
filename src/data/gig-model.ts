import type { PayrollInput } from '@/lib/payroll';
import type { Assignment, Gig, GigFinancials, GigSettlement, GigSettlementLine } from './types';

export interface GigBundle {
  gig: Gig;
  seats: Assignment[]; // active, ordered by sr_no
  financials: GigFinancials | null;
  settlements: GigSettlement[]; // newest first
  lines: GigSettlementLine[]; // of the latest settlement
}

/** Attendance is a percentage per musician; programs on the order are descriptive only. */
export function toPayrollInput(b: GigBundle): PayrollInput {
  const f = b.financials;
  return {
    seats: b.seats.map((s) => ({ id: s.id, memberId: s.member_id, percentBp: s.direct_percent_bp, typedPaise: s.locked_amount_paise, replacesSeatId: s.replaces_assignment_id })),
    roundingUnitPaise: b.gig.rounding_unit_paise,
    manual: b.gig.manual_amounts
      ? { band1Paise: b.gig.manual_band1_paise ?? null, band2Paise: b.gig.manual_band2_paise ?? null, bandFundPaise: b.gig.manual_fund_paise ?? null }
      : null,
    money: {
      totalCallPaise: f?.total_call_paise ?? 0,
      tipsOtherPaise: f?.tips_other_paise ?? 0,
      busFarePaise: f?.bus_fare_paise ?? 0,
      otherExpensePaise: f?.other_expense_paise ?? 0,
    },
  };
}

/** How many musicians have a percentage set. */
export function markProgress(seats: readonly Assignment[]): { marked: number; total: number; done: boolean } {
  const marked = seats.filter((s) => s.direct_percent_bp != null).length;
  return { marked, total: seats.length, done: seats.length > 0 && marked === seats.length };
}

export function isLocked(gig: Gig): boolean {
  return gig.status === 'finalized' || gig.status === 'cancelled';
}

/** Seats that replaced this seat (direct children). */
export function replacementsOf(seats: readonly Assignment[], seatId: string): Assignment[] {
  return seats.filter((s) => s.replaces_assignment_id === seatId);
}
