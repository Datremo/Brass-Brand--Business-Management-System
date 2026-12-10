import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '../ledger';
import { gigPayStatus, planGigSettlement } from '../settle';

let n = 0;
const e = (p: Partial<LedgerEntry>): LedgerEntry => ({
  id: `e${++n}`, band_id: 'b', account: 'member', member_id: 'm', txn_type: 'gig_credit', amount_paise: 0, gig_id: null, settlement_id: null,
  reverses_txn_id: null, method: null, occurred_on: '2026-12-10', note: null, device_id: null, created_at: '2026-12-10T00:00:00Z', created_by_email: null, ...p,
});

describe('planGigSettlement', () => {
  it('pays each musician their gig amount once, capped by balance, never twice', () => {
    const entries: LedgerEntry[] = [
      e({ member_id: 'a', gig_id: 'g', settlement_id: 's', amount_paise: 99_000 }),
      e({ member_id: 'b', gig_id: 'g', settlement_id: 's', amount_paise: 49_000 }),
      e({ member_id: 'c', gig_id: 'g', settlement_id: 's', amount_paise: 70_000 }),
      e({ account: 'band_fund', member_id: null, txn_type: 'band_fund_credit', gig_id: 'g', settlement_id: 's', amount_paise: 209_000 }),
      // b took a ₹200 advance earlier → only ₹290 more is owed
      e({ member_id: 'b', txn_type: 'advance', amount_paise: -20_000 }),
      // c was already paid for this gig
      e({ member_id: 'c', txn_type: 'payout', gig_id: 'g', amount_paise: -70_000 }),
    ];
    const plan = planGigSettlement(entries, 'g');
    expect(plan.map((p) => [p.memberId, p.duePaise])).toEqual([
      ['a', 99_000],
      ['b', 29_000],
      ['c', 0],
    ]);
  });

  it('a reversed payout is owed again; reposted credits after a reopen are used', () => {
    const credit = e({ member_id: 'a', gig_id: 'g', settlement_id: 's1', amount_paise: 99_000 });
    const payout = e({ member_id: 'a', txn_type: 'payout', gig_id: 'g', amount_paise: -99_000 });
    const entries = [
      credit,
      payout,
      e({ member_id: 'a', txn_type: 'adjustment', amount_paise: 99_000, reverses_txn_id: payout.id }),
      e({ member_id: 'a', txn_type: 'gig_credit_reversal', gig_id: 'g', settlement_id: 's2', amount_paise: -99_000, reverses_txn_id: credit.id }),
      e({ member_id: 'a', gig_id: 'g', settlement_id: 's2', amount_paise: 89_000 }),
    ];
    expect(planGigSettlement(entries, 'g')).toEqual([{ memberId: 'a', earnedPaise: 89_000, paidForGigPaise: 0, balancePaise: 89_000, duePaise: 89_000 }]);
  });
});

describe('gigPayStatus', () => {
  const item = (due: number, paid: number) => ({ memberId: 'm', earnedPaise: 1000, paidForGigPaise: paid, balancePaise: due, duePaise: due });
  it('labels a gig paid, partly paid, unpaid or nothing to pay', () => {
    expect(gigPayStatus([])).toBe('none');
    expect(gigPayStatus([item(0, 1000), item(0, 1000)])).toBe('paid');
    expect(gigPayStatus([item(1000, 0), item(1000, 0)])).toBe('unpaid');
    expect(gigPayStatus([item(0, 1000), item(1000, 0)])).toBe('partial');
    expect(gigPayStatus([item(400, 600)])).toBe('partial');
  });
});
