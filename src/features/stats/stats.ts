/** Band KPIs — pure, integer paise. Money comes from finalized gigs only (drafts never count). */
import type { Gig, GigFinancials, GigSettlement } from '@/data/types';
import { balancesByMember, type LedgerEntry } from '@/lib/ledger';
import { inPeriod, type Period } from '@/lib/season';

export interface BandStats {
  gigCount: number;
  grossPaise: number; // टोटल कॉल
  tipsPaise: number; // बक्षीस
  expensesPaise: number; // bus + other
  bandFundPaise: number; // shares + rounding (+ unclaimed)
  crewSharePaise: number; // what finalized sheets credited to musicians
  paidPaise: number; // payouts logged in the period (or made for the chosen order)
  payablePaise: number; // current Σ positive balances
  advancesReceivablePaise: number; // current Σ |negative balances|
  /** Every month from the first to the last with an order, quiet ones included. inPaise = bookings + tips. */
  monthly: { month: string; grossPaise: number; inPaise: number; crewPaise: number; orders: number }[];
  /** Finalized orders per program, most first. An order with two programs counts for both. */
  programs: { id: string; orders: number }[];
}

export function computeStats(args: {
  gigs: readonly Gig[];
  financials: ReadonlyMap<string, GigFinancials>;
  latestSettlement: ReadonlyMap<string, GigSettlement>;
  ledger: readonly LedgerEntry[];
  period: Period | null;
  gigId?: string | null;
}): BandStats {
  const { period, gigId } = args;
  const finalized = args.gigs.filter(
    (g) => g.status === 'finalized' && !g.deleted_at && (gigId ? g.id === gigId : inPeriod(g.gig_date, period)),
  );
  let gross = 0;
  let tips = 0;
  let expenses = 0;
  let bandFund = 0;
  let crew = 0;
  const months = new Map<string, { grossPaise: number; inPaise: number; crewPaise: number; orders: number }>();
  const programs = new Map<string, number>();
  for (const g of finalized) {
    const f = args.financials.get(g.id);
    const s = args.latestSettlement.get(g.id);
    const gGross = f?.total_call_paise ?? 0;
    gross += gGross;
    tips += f?.tips_other_paise ?? 0;
    expenses += (f?.bus_fare_paise ?? 0) + (f?.other_expense_paise ?? 0);
    const gCrew = s ? s.net_pool_paise + (s.mismatch_paise ?? 0) - s.band_fund_paise : 0;
    bandFund += s?.band_fund_paise ?? 0;
    crew += gCrew;
    const k = g.gig_date.slice(0, 7);
    const m = months.get(k) ?? { grossPaise: 0, inPaise: 0, crewPaise: 0, orders: 0 };
    m.grossPaise += gGross;
    m.inPaise += gGross + (f?.tips_other_paise ?? 0);
    m.orders += 1;
    m.crewPaise += gCrew;
    months.set(k, m);
    for (const id of new Set(g.ceremony_type_ids ?? [])) programs.set(id, (programs.get(id) ?? 0) + 1);
  }

  // Payouts in the period, or the ones made for the chosen order. A reversed payout cancels out.
  const counts = (e: LedgerEntry) => (gigId ? e.gig_id === gigId : inPeriod(e.occurred_on, period));
  const payouts = new Map(args.ledger.filter((e) => e.txn_type === 'payout').map((e) => [e.id, e]));
  let paid = 0;
  for (const e of payouts.values()) if (counts(e)) paid -= e.amount_paise;
  for (const e of args.ledger) {
    const original = e.txn_type === 'adjustment' && e.reverses_txn_id ? payouts.get(e.reverses_txn_id) : undefined;
    if (original && counts(gigId ? original : e)) paid -= e.amount_paise;
  }

  let payable = 0;
  let receivable = 0;
  for (const b of balancesByMember(args.ledger).values()) {
    if (b.netPaise > 0) payable += b.netPaise;
    else receivable -= b.netPaise;
  }

  return {
    gigCount: finalized.length,
    grossPaise: gross,
    tipsPaise: tips,
    expensesPaise: expenses,
    bandFundPaise: bandFund,
    crewSharePaise: crew,
    paidPaise: paid,
    payablePaise: payable,
    advancesReceivablePaise: receivable,
    monthly: monthSpan([...months.keys()]).map((month) => ({ month, ...(months.get(month) ?? { grossPaise: 0, inPaise: 0, crewPaise: 0, orders: 0 }) })),
    programs: [...programs.entries()].map(([id, orders]) => ({ id, orders })).sort((a, b) => b.orders - a.orders),
  };
}

/** 'YYYY-MM' keys → every month from the earliest to the latest. */
function monthSpan(keys: string[]): string[] {
  if (keys.length === 0) return [];
  const sorted = [...keys].sort();
  const last = sorted[sorted.length - 1]!;
  const out: string[] = [];
  let [y, m] = sorted[0]!.split('-').map(Number) as [number, number];
  for (;;) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k >= last) return out;
    if (++m > 12) [y, m] = [y + 1, 1];
  }
}
