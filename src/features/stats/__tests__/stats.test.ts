import { describe, expect, it } from 'vitest';
import type { Gig, GigFinancials, GigSettlement } from '@/data/types';
import type { LedgerEntry } from '@/lib/ledger';
import { seasonOf } from '@/lib/season';
import { computeStats } from '../stats';

const gig = (id: string, date: string, status: Gig['status'] = 'finalized'): Gig => ({
  id, band_id: 'b', gig_date: date, route_from: null, route_to: null, ceremony_type_ids: [], attendance_mode: 'sessions', weight_mode: 'equal',
  band_share_count: 2, rounding_unit_paise: 1000, split_mode: 'pool_split', status, revision: 1, content_version: 1, notes: null, deleted_at: null,
  created_by_email: null, created_at: date,
});
const fin = (gig_id: string, call: number, tips: number, bus: number, other: number): GigFinancials => ({
  gig_id, band_id: 'b', total_call_paise: call, tips_other_paise: tips, bus_fare_paise: bus, other_expense_paise: other, other_expense_note: null, created_at: '',
});
const settle = (gig_id: string, net: number, bandFund: number): GigSettlement => ({
  id: `s-${gig_id}`, band_id: 'b', gig_id, revision: 1, content_version: 1, split_mode: 'pool_split', rounding_unit_paise: 1000, band_share_count: 2,
  total_inflow_paise: 0, expenses_paise: 0, net_pool_paise: net, flat_fees_paise: 0, locked_paise: 0, band_fund_paise: bandFund, rounding_remainder_paise: 0,
  engine_version: 'x', reopen_reason: null, finalized_by_email: null, finalized_at: '',
});
let n = 0;
const led = (member: string, type: LedgerEntry['txn_type'], amt: number, on: string, reverses: string | null = null, id = `l${++n}`): LedgerEntry => ({
  id, band_id: 'b', account: 'member', member_id: member, txn_type: type, amount_paise: amt, gig_id: null, settlement_id: null, reverses_txn_id: reverses,
  method: null, occurred_on: on, note: null, device_id: null, created_at: on, created_by_email: null,
});

describe('computeStats', () => {
  const gigs = [gig('g1', '2026-11-20'), gig('g2', '2026-12-05'), gig('g3', '2026-12-08', 'draft'), gig('g0', '2026-05-01')];
  const financials = new Map([
    ['g1', fin('g1', 3_000_000, 200_000, 150_000, 50_000)],
    ['g2', fin('g2', 2_500_000, 0, 100_000, 0)],
    ['g3', fin('g3', 9_999_900, 0, 0, 0)],
    ['g0', fin('g0', 1_000_000, 0, 0, 0)],
  ]);
  const latest = new Map([
    ['g1', settle('g1', 3_000_000, 200_000)],
    ['g2', settle('g2', 2_400_000, 100_000)],
    ['g0', settle('g0', 1_000_000, 50_000)],
  ]);
  const ledger = [
    led('a', 'gig_credit', 100_000, '2026-11-20'),
    led('a', 'payout', -60_000, '2026-11-25', null, 'p1'),
    led('a', 'adjustment', 60_000, '2026-11-26', 'p1'),
    led('a', 'payout', -40_000, '2026-12-06'),
    led('b', 'advance', -30_000, '2026-12-01'),
  ];

  it('season totals count finalized gigs only and conserve money', () => {
    const s = computeStats({ gigs, financials, latestSettlement: latest, ledger, period: seasonOf('2026-12-10', 11) });
    expect(s.gigCount).toBe(2);
    expect(s.grossPaise).toBe(5_500_000);
    expect(s.tipsPaise).toBe(200_000);
    expect(s.expensesPaise).toBe(300_000);
    expect(s.bandFundPaise).toBe(300_000);
    expect(s.crewSharePaise).toBe(5_100_000);
    // gross + tips − expenses = crew share + band fund
    expect(s.grossPaise + s.tipsPaise - s.expensesPaise).toBe(s.crewSharePaise + s.bandFundPaise);
    // the reversed ₹600 payout does not count
    expect(s.paidPaise).toBe(40_000);
    expect(s.payablePaise).toBe(60_000);
    expect(s.advancesReceivablePaise).toBe(30_000);
    expect(s.monthly.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
  });

  it('one order shows only the payouts made for that order', () => {
    const tied = { ...led('a', 'payout', -25_000, '2026-12-07'), gig_id: 'g2' };
    const s = computeStats({ gigs, financials, latestSettlement: latest, ledger: [...ledger, tied], period: null, gigId: 'g2' });
    expect(s.gigCount).toBe(1);
    expect(s.grossPaise).toBe(2_500_000);
    expect(s.paidPaise).toBe(25_000);
  });

  it('fills quiet months, and counts an order once for each of its programs', () => {
    const base = gigs.find((g) => g.id === 'g2')!;
    const late = { ...base, id: 'late', gig_date: '2027-02-10', ceremony_type_ids: ['haldi', 'varat', 'haldi'] };
    const first = { ...base, gig_date: '2026-11-10', ceremony_type_ids: ['haldi'] };
    const s = computeStats({ gigs: [first, late], financials, latestSettlement: latest, ledger, period: null });
    expect(s.monthly.map((m) => m.month)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(s.monthly[1]).toMatchObject({ inPaise: 0, orders: 0 });
    expect(s.programs).toEqual([{ id: 'haldi', orders: 2 }, { id: 'varat', orders: 1 }]);
  });

  it('all time includes last season', () => {
    const s = computeStats({ gigs, financials, latestSettlement: latest, ledger, period: null });
    expect(s.gigCount).toBe(3);
    expect(s.grossPaise).toBe(6_500_000);
  });
});
