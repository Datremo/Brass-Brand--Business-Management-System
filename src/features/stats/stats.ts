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
  paidPaise: number; // payouts logged in the period
  payablePaise: number; // current Σ positive balances
  advancesReceivablePaise: number; // current Σ |negative balances|
  monthly: { month: string; grossPaise: number; crewPaise: number }[];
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
  const months = new Map<string, { grossPaise: number; crewPaise: number }>();
  for (const g of finalized) {
    const f = args.financials.get(g.id);
    const s = args.latestSettlement.get(g.id);
    const gGross = f?.total_call_paise ?? 0;
    gross += gGross;
    tips += f?.tips_other_paise ?? 0;
    expenses += (f?.bus_fare_paise ?? 0) + (f?.other_expense_paise ?? 0);
    const gCrew = s ? s.net_pool_paise - s.band_fund_paise : 0;
    bandFund += s?.band_fund_paise ?? 0;
    crew += gCrew;
    const k = g.gig_date.slice(0, 7);
    const m = months.get(k) ?? { grossPaise: 0, crewPaise: 0 };
    m.grossPaise += gGross;
    m.crewPaise += gCrew;
    months.set(k, m);
  }

  const paid = gigId
    ? crew
    : args.ledger.filter((e) => e.txn_type === 'payout' && inPeriod(e.occurred_on, period)).reduce((a, e) => a - e.amount_paise, 0) -
      // a reversed payout (owner adjustment) cancels out
      args.ledger
        .filter((e) => e.txn_type === 'adjustment' && e.reverses_txn_id && inPeriod(e.occurred_on, period))
        .filter((e) => args.ledger.find((x) => x.id === e.reverses_txn_id)?.txn_type === 'payout')
        .reduce((a, e) => a + e.amount_paise, 0);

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
    monthly: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v })),
  };
}
