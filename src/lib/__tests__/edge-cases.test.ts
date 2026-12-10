/** The 22-row payroll edge-case register: each case below is a real situation from the paper sheet. */
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll } from '../payroll';
import { balanceOf, balanceState, planCancelPostings, planFinalizePostings, possibleDuplicatePayouts, signedCashAmount, type LedgerEntry } from '../ledger';
import { amt, band, many, money, run, seat, sessions } from './helpers';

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
  it('#1 an unmarked seat blocks finalize and is reported by session', () => {
    const res = run({ seats: [seat('a', { marks: 'PP-P' }), seat('b', { marks: 'PPPP' })], money: money(1_000) });
    expect(res.canFinalize).toBe(false);
    expect(res.issues).toContainEqual({ code: 'UNMARKED', sessionId: 's3', seatIds: ['a'] });
  });

  it('#2 a session added after roll call starts unmarked for everyone', () => {
    const res = computePayroll({
      mode: 'sessions', sessions: sessions(5), seats: [seat('a', { marks: 'PPPP' }), seat('b', { marks: 'PPPP' })],
      bandShareCount: 2, roundingUnitPaise: 1000, splitMode: 'pool_split', money: money(1_000),
    });
    expect(res.issues).toContainEqual({ code: 'UNMARKED', sessionId: 's5', seatIds: ['a', 'b'] });
  });

  it('#3 a removed session is excluded and percentages are recomputed', () => {
    // a attended s1–s3 of 4; s4 removed → 3/3
    const res = computePayroll({
      mode: 'sessions', sessions: sessions(3), seats: [seat('a', { marks: 'PPPA' })],
      bandShareCount: 0, roundingUnitPaise: 100, splitMode: 'pool_split', money: money(900),
    });
    const line = res.lines[0]!;
    expect([line.attendanceNum, line.attendanceDen]).toEqual([1, 1]);
    expect(amt(res, 'a')).toBe(900);
  });

  it('#4 original and replacement both present in one session is rejected', () => {
    const res = run({ seats: [seat('A', { marks: 'PPPX' }), seat('B', { marks: 'AAPP', replaces: 'A' })], money: money(1_000) });
    expect(res.issues).toContainEqual({ code: 'DOUBLE_PRESENT', sessionId: 's3', seatIds: ['A', 'B'] });
  });

  it('#5 a replacement chain A → B → C credits each link for its own sessions', () => {
    const res = run({
      seats: [seat('A', { marks: 'PXXX' }), seat('B', { marks: 'APPX', replaces: 'A' }), seat('C', { marks: 'AAAP', replaces: 'B' }), seat('D', { marks: 'PPPP' })],
      money: money(4_000), band: 2, rounding: 1,
    });
    expect([amt(res, 'A'), amt(res, 'B'), amt(res, 'C'), amt(res, 'D')]).toEqual([250, 500, 250, 1_000]);
    expect(band(res)).toBe(2_000);
    expect(res.canFinalize).toBe(true);
  });

  it('#6 a member who cancels the whole gig stays on the sheet at 0% and ₹0', () => {
    const res = run({ seats: [seat('a', { marks: 'XXXX' }), seat('b', { marks: 'PPPP' })], money: money(3_000), rounding: 1 });
    expect(res.lines.find((l) => l.seatId === 'a')).toMatchObject({ attendanceNum: 0, amountPaise: 0 });
    expect(amt(res, 'b')).toBe(1_000);
  });

  it('#7 the same member cannot hold two seats', () => {
    const res = run({ seats: [seat('a', { marks: 'PPPP', member: 'x' }), seat('b', { marks: 'PPPP', member: 'x' })], money: money(1_000) });
    expect(res.issues.some((i) => i.code === 'INVALID_INPUT')).toBe(true);
    expect(res.canFinalize).toBe(false);
  });

  it('#8 a negative net pool (expenses > inflow) blocks finalize', () => {
    const res = run({ seats: [seat('a', { marks: 'PPPP' })], money: money(1_000, 0, 1_500) });
    expect(res.issues).toContainEqual({ code: 'NEGATIVE_POOL', shortfallPaise: 50_000 });
    expect(res.lines.every((l) => l.amountPaise === 0)).toBe(true);
  });

  it('#9 flat fees + locked amounts above the pool block finalize', () => {
    const res = run({ seats: [seat('a', { marks: 'PPPP', lock: 800 }), seat('g', { marks: 'PPPP', flatFee: 500 })], money: money(1_000) });
    expect(res.issues).toContainEqual({ code: 'FIXED_EXCEEDS_POOL', excessPaise: 30_000 });
  });

  it('#10 no paid units at all is blocked (no division by zero)', () => {
    const res = run({ seats: [seat('a', { marks: 'AAAA' })], money: money(1_000), band: 0 });
    expect(res.issues).toContainEqual({ code: 'NO_UNITS' });
  });

  it('#11 the बँड fund is always the residual, even with a locked row', () => {
    const res = run({ seats: [seat('a', { marks: 'PPPP', lock: 1_234 }), seat('b', { marks: 'PPPP' })], money: money(4_000), rounding: 1 });
    expect(amt(res, 'a')).toBe(1_234);
    expect(amt(res, 'b') + band(res) + 1_234).toBe(4_000);
    assertBalanced(res);
  });

  it('#12 a flat-fee guest who attended no session gets ₹0', () => {
    const res = run({ seats: [seat('g', { marks: 'AAAA', flatFee: 700 }), seat('b', { marks: 'PPPP' })], money: money(3_000) });
    expect(amt(res, 'g')).toBe(0);
    expect(res.flatFeesPaise).toBe(0);
  });

  it('#13/#14 concurrent or stale finalize is rejected by the server (see supabase/__tests__/migrations.test.ts: STALE_GIG, GIG_NOT_FINALIZABLE)', () => {
    expect(true).toBe(true);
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

  it('#18 payroll is keyed by seat, not by name (renames keep old registers intact via name_snapshot)', () => {
    const res = run({ seats: [seat('seat-1', { marks: 'PPPP', member: 'renamed-member' })], money: money(1_000), band: 0, rounding: 1 });
    expect(res.lines[0]).toMatchObject({ seatId: 'seat-1', memberId: 'renamed-member', amountPaise: 100_000 });
  });

  it('#19/#20 band shares and rounding are per-gig snapshots: the gig input decides', () => {
    const seats = many('m', 4, { marks: 'PPPP' });
    const oldGig = run({ seats, money: money(6_000), band: 2, rounding: 1 });
    const newGig = run({ seats, money: money(6_000), band: 1, rounding: 10 });
    expect(amt(oldGig, 'm1')).toBe(1_000);
    expect(amt(newGig, 'm1')).toBe(1_200);
  });

  it('#21 switching attendance mode only changes which inputs are used', () => {
    const s = [seat('a', { marks: 'PPAA', bp: 10_000 }), seat('b', { marks: 'PPPP', bp: 10_000 })];
    const sess = run({ seats: s, money: money(3_000), band: 0, rounding: 1 });
    const direct = run({ mode: 'direct', seats: s, money: money(3_000), band: 0, rounding: 1 });
    expect([amt(sess, 'a'), amt(sess, 'b')]).toEqual([1_000, 2_000]);
    expect([amt(direct, 'a'), amt(direct, 'b')]).toEqual([1_500, 1_500]);
  });

  it('#22 ₹10 rounding never rounds a locked ₹1,005', () => {
    const res = run({ seats: [seat('a', { marks: 'PPPP', lock: 1_005 }), seat('b', { marks: 'PPPP' })], money: money(3_000), rounding: 10 });
    expect(amt(res, 'a')).toBe(1_005);
    expect(amt(res, 'b') % 10).toBe(0);
    assertBalanced(res);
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
