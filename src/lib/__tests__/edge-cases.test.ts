/** Payroll and ledger edge cases: each one is a real situation from the paper register. */
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll } from '../payroll';
import { balanceOf, balanceState, planCancelPostings, planFinalizePostings, possibleDuplicatePayouts, signedCashAmount, type LedgerEntry } from '../ledger';
import { amt, many, money, run, seat } from './helpers';

let n = 0;
const newId = () => `id-${++n}`;
const base = { bandId: 'band', newId, today: '2026-12-20', nowIso: '2026-12-20T10:00:00.000Z', actorEmail: 'owner@x', deviceId: 'dev-a' };

function cash(member: string, kind: 'payout' | 'advance' | 'repayment', rupees: number, extra: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: newId(), band_id: 'band', account: 'member', member_id: member, txn_type: kind,
    amount_paise: signedCashAmount(kind, rupees * 100), gig_id: null, settlement_id: null, reverses_txn_id: null,
    method: 'cash', occurred_on: '2026-12-13', note: null, device_id: 'dev-a', created_at: '2026-12-13T10:00:00.000Z', created_by_email: 'm@x', ...extra,
  };
}

describe('edge cases', () => {
  it('#1 a musician without a % blocks finalize and is reported', () => {
    const res = run({ seats: [seat('a', 100), seat('b', null)], money: money(3_000) });
    expect(res.canFinalize).toBe(false);
    expect(res.issues).toContainEqual({ code: 'UNMARKED', seatIds: ['b'] });
    assertBalanced(res); // the preview still balances (unmarked counts as 0 until marked)
  });

  it('#2 a replacement and the musician they replaced are each paid for their own %', () => {
    const res = run({ seats: [seat('a', 50), seat('r', 50, { replacesSeatId: 'a' }), seat('b', 100)], money: money(4_000), rounding: 1 });
    // shares 0.5 + 0.5 + 1 + 2 = 4 → ₹1,000 each full share
    expect([amt(res, 'a'), amt(res, 'r'), amt(res, 'b')]).toEqual([500, 500, 1_000]);
    expect(res.band1Paise).toBe(100_000);
  });

  it('#3 a musician who did not come stays on the sheet at 0% and ₹0', () => {
    const res = run({ seats: [seat('a', 0), seat('b', 100)], money: money(3_000) });
    expect(amt(res, 'a')).toBe(0);
    expect(res.canFinalize).toBe(true);
  });

  it('#4 the same member cannot hold two seats', () => {
    const res = computePayroll({ seats: [seat('a', 100, { memberId: 'x' }), seat('b', 100, { memberId: 'x' })], money: money(1_000), roundingUnitPaise: 100 });
    expect(res.issues.some((i) => i.code === 'INVALID_INPUT')).toBe(true);
  });

  it('#5 a negative net pool (expenses > inflow) blocks finalize and pays nothing', () => {
    const res = run({ seats: [seat('a', 100)], money: money(1_000, 0, 1_500) });
    expect(res.issues).toContainEqual({ code: 'NEGATIVE_POOL', shortfallPaise: 50_000 });
    expect(res.memberPayoutsPaise + res.bandTotalPaise).toBe(0);
  });

  it('#6 an attendance that is not 0/25/50/75/100% is rejected', () => {
    expect(() => run({ seats: [seat('a', 33)], money: money(1_000) })).toThrow(RangeError);
  });

  it('#7 payroll is keyed by seat, not by name', () => {
    const res = run({ seats: [seat('seat-1', 100, { memberId: 'renamed-member' })], money: money(3_000), rounding: 1 });
    expect(res.lines[0]).toMatchObject({ seatId: 'seat-1', memberId: 'renamed-member', amountPaise: 100_000 });
  });

  it('#8 rounding is a per-order snapshot: the order input decides', () => {
    const seats = many('m', 4, 100);
    expect(amt(run({ seats, money: money(6_000), rounding: 1 }), 'm1')).toBe(1_000);
    expect(amt(run({ seats, money: money(6_100), rounding: 10 }), 'm1')).toBe(1_010);
  });

  it('#15 a payout larger than the balance leaves the member owing the band', () => {
    const credit: LedgerEntry = { ...cash('m', 'payout', 1), txn_type: 'gig_credit', amount_paise: 100_000, method: null };
    const b = balanceOf([credit, cash('m', 'payout', 1_500)]);
    expect(b.netPaise).toBe(-50_000);
    expect(balanceState(b.netPaise)).toBe('owes_band');
  });

  it('#16 the same payout logged on two phones is flagged, never auto-merged', () => {
    const a = cash('m', 'payout', 500, { device_id: 'phone-1', created_at: '2026-12-13T10:00:00.000Z' });
    const b = cash('m', 'payout', 500, { device_id: 'phone-2', created_at: '2026-12-13T10:05:00.000Z' });
    const c = cash('m', 'payout', 500, { device_id: 'phone-2', created_at: '2026-12-13T12:00:00.000Z' });
    expect(possibleDuplicatePayouts([a, b, c])).toEqual([[a, b]]);
  });

  it('#17 cancelling a finalized gig reverses its credits and leaves payouts alone', () => {
    const credits = planFinalizePostings({ ...base, gigId: 'g', gigDate: '2026-12-12', settlementId: 's1', revision: 1, existing: [], lines: [{ memberId: 'm', amountPaise: 100_000 }, { memberId: null, amountPaise: 20_000 }] });
    const payout = cash('m', 'payout', 1_000);
    const reversals = planCancelPostings({ ...base, gigId: 'g', existing: [...credits, payout] });
    expect(reversals).toHaveLength(2);
    const b = balanceOf([...credits, payout, ...reversals].filter((e) => e.member_id === 'm'));
    expect(b.netPaise).toBe(-100_000); // paid ₹1,000 for a gig that no longer pays → owes band
    expect(b.paidPaise).toBe(100_000);
  });

});

describe('Case C — editing a finalized gig after payouts (reverse-and-repost)', () => {
  it('member paid ₹1,000 ends at "owes band ₹40" after the gig is revised to ₹960', () => {
    const rev1 = planFinalizePostings({ ...base, gigId: 'g', gigDate: '2026-12-12', settlementId: 'set-1', revision: 1, existing: [], lines: [{ memberId: 'M', amountPaise: 100_000 }, { memberId: 'A', amountPaise: 50_000 }, { memberId: null, amountPaise: 200_000 }] });
    const paid = [cash('M', 'payout', 1_000), cash('A', 'payout', 500)];
    const rev2 = planFinalizePostings({ ...base, gigId: 'g', gigDate: '2026-12-12', settlementId: 'set-2', revision: 2, existing: [...rev1, ...paid], lines: [{ memberId: 'M', amountPaise: 96_000 }, { memberId: 'A', amountPaise: 48_000 }, { memberId: null, amountPaise: 192_000 }] });
    expect(rev2.filter((e) => e.reverses_txn_id)).toHaveLength(3);
    const all = [...rev1, ...paid, ...rev2];
    expect(balanceOf(all.filter((e) => e.member_id === 'M')).netPaise).toBe(-4_000);
    expect(balanceOf(all.filter((e) => e.member_id === 'A')).netPaise).toBe(-2_000);
    // a third finalization reverses only rev 2 (rev 1 is never reversed twice)
    const rev3 = planFinalizePostings({ ...base, gigId: 'g', gigDate: '2026-12-12', settlementId: 'set-3', revision: 3, existing: all, lines: [{ memberId: 'M', amountPaise: 96_000 }] });
    expect(rev3.filter((e) => e.reverses_txn_id).map((e) => e.reverses_txn_id)).toEqual(rev2.filter((e) => !e.reverses_txn_id).map((e) => e.id));
  });

  it('an advance (उचल) before a gig nets against the next credit', () => {
    const adv = cash('M', 'advance', 500);
    const credit = planFinalizePostings({ ...base, gigId: 'g2', gigDate: '2026-12-27', settlementId: 's', revision: 1, existing: [], lines: [{ memberId: 'M', amountPaise: 100_000 }] });
    const b = balanceOf([adv, ...credit]);
    expect(b.netPaise).toBe(50_000);
    expect(b.advancesPaise).toBe(50_000);
    expect(balanceState(b.netPaise)).toBe('band_owes');
  });
});
