/** Golden values worked out by hand from the paper register (re-checked against the payroll rules). */
import { describe, expect, it } from 'vitest';
import { assertBalanced, formatAttendance, toSettlementPayload } from '../payroll';
import { amt, band, many, money, run, seat } from './helpers';

// Case A money box: टोटल कॉल 30,000 + बक्षीस 3,000 − बस 1,500 − इतर 500 = 31,000
const caseAMoney = money(30_000, 3_000, 1_500, 500);

describe('Case A — mid-gig cancellation with replacement (4 sessions)', () => {
  const seats = [...many('m', 28, { marks: 'PPPP' }), seat('A', { marks: 'PPXX' }), seat('B', { marks: 'AAPP', replaces: 'A' })];

  it.each([1, 10] as const)('pays A ₹500, B ₹500, full ₹1,000, बँड ₹2,000 at ₹%i rounding', (rounding) => {
    const res = run({ seats, money: caseAMoney, rounding });
    expect(res.netPoolPaise).toBe(3_100_000);
    expect(res.totalUnits).toBe(124_000); // 124 quarter-units × 1000 (weight thousandths)
    expect(amt(res, 'm1')).toBe(1_000);
    expect(amt(res, 'A')).toBe(500);
    expect(amt(res, 'B')).toBe(500);
    expect(band(res)).toBe(2_000);
    expect(res.bandRowsPaise).toEqual([100_000, 100_000]);
    expect(res.roundingRemainderPaise).toBe(0);
    expect(res.canFinalize).toBe(true);
    assertBalanced(res);
  });

  it('a fully covered seat gives the same result in both split modes', () => {
    const a = run({ seats, money: caseAMoney, split: 'pool_split' });
    const b = run({ seats, money: caseAMoney, split: 'fixed_per_head' });
    expect(a.lines.map((l) => l.amountPaise)).toEqual(b.lines.map((l) => l.amountPaise));
    expect(a.bandFundPaise).toBe(b.bandFundPaise);
  });

  it('shows A as 50% and the replacement as 50%', () => {
    const res = run({ seats, money: caseAMoney });
    const a = res.lines.find((l) => l.seatId === 'A')!;
    expect(formatAttendance(a.attendanceNum, a.attendanceDen)).toBe('50%');
  });
});

describe('Case A2 — nobody replaces A', () => {
  const seats = [...many('m', 28, { marks: 'PPPP' }), seat('A', { marks: 'PPXX' })];

  it('Pool Split (default) at ₹1: full ₹1,016, A ₹508, बँड ₹2,044', () => {
    const res = run({ seats, money: caseAMoney, rounding: 1 });
    expect(amt(res, 'm1')).toBe(1_016);
    expect(amt(res, 'A')).toBe(508);
    expect(band(res)).toBe(2_044);
    assertBalanced(res);
  });

  it('Pool Split at ₹10: full ₹1,010, A ₹500, बँड ₹2,220', () => {
    const res = run({ seats, money: caseAMoney, rounding: 10 });
    expect(amt(res, 'm1')).toBe(1_010);
    expect(amt(res, 'A')).toBe(500);
    expect(band(res)).toBe(2_220);
    assertBalanced(res);
  });

  it('Fixed Per-Head: full ₹1,000, A ₹500, बँड ₹2,500 (₹500 unclaimed seat time)', () => {
    const res = run({ seats, money: caseAMoney, split: 'fixed_per_head', rounding: 1 });
    expect(amt(res, 'm1')).toBe(1_000);
    expect(amt(res, 'A')).toBe(500);
    expect(band(res)).toBe(2_500);
    expect(res.unclaimedPaise).toBe(50_000);
    expect(res.bandSharesPaise).toBe(200_000);
    assertBalanced(res);
  });
});

describe('Case A3 — replacement is a ₹600 flat-fee guest (off the top)', () => {
  it('full ₹996, A ₹498, guest ₹600, बँड ₹2,014 at ₹1', () => {
    const seats = [...many('m', 28, { marks: 'PPPP' }), seat('A', { marks: 'PPXX' }), seat('G', { marks: 'AAPP', replaces: 'A', flatFee: 600 })];
    const res = run({ seats, money: caseAMoney, rounding: 1 });
    expect(res.flatFeesPaise).toBe(60_000);
    expect(res.poolPaise).toBe(3_040_000);
    expect(amt(res, 'm1')).toBe(996);
    expect(amt(res, 'A')).toBe(498);
    expect(amt(res, 'G')).toBe(600);
    expect(band(res)).toBe(2_014);
    assertBalanced(res);
  });

  it('pro-rated guest who played 1 of 4 sessions gets a quarter, floored to the rounding step', () => {
    const seats = [...many('m', 4, { marks: 'PPPP' }), seat('G', { marks: 'PAAA', flatFee: 750, prorate: true })];
    const res = run({ seats, money: money(10_000), rounding: 10 });
    expect(amt(res, 'G')).toBe(180); // 750 / 4 = 187.5 → ₹180
    assertBalanced(res);
  });
});

describe('Case B — 3 sessions (non-quarter)', () => {
  const seats = [...many('m', 18, { marks: 'PPP' }), seat('X', { marks: 'PPA' }), seat('Y', { marks: 'PAA' })];

  it('₹1 rounding: 1,190 / 793 / 396, बँड ₹2,391', () => {
    const res = run({ sessionCount: 3, seats, money: money(25_000), rounding: 1 });
    expect(amt(res, 'm1')).toBe(1_190);
    expect(amt(res, 'X')).toBe(793);
    expect(amt(res, 'Y')).toBe(396);
    expect(band(res)).toBe(2_391);
    assertBalanced(res);
  });

  it('₹10 rounding (default): 1,190 / 790 / 390, बँड ₹2,400', () => {
    const res = run({ sessionCount: 3, seats, money: money(25_000), rounding: 10 });
    expect(amt(res, 'm1')).toBe(1_190);
    expect(amt(res, 'X')).toBe(790);
    expect(amt(res, 'Y')).toBe(390);
    expect(band(res)).toBe(2_400);
    expect(res.bandRowsPaise).toEqual([120_000, 120_000]);
    assertBalanced(res);
  });

  it('prints exact fractions: 2/3 (67%) and 1/3 (33%)', () => {
    const res = run({ sessionCount: 3, seats, money: money(25_000) });
    const x = res.lines.find((l) => l.seatId === 'X')!;
    const y = res.lines.find((l) => l.seatId === 'Y')!;
    expect(formatAttendance(x.attendanceNum, x.attendanceDen)).toBe('2/3 (67%)');
    expect(formatAttendance(y.attendanceNum, y.attendanceDen)).toBe('1/3 (33%)');
  });
});

describe('Custom session weights and direct-% mode', () => {
  it('वरात 2 · हळद 1 · मांडव 1: वरात-only and हळद+मांडव are both 50%', () => {
    const seats = [seat('full', { marks: 'PPP' }), seat('varat', { marks: 'PAA' }), seat('other', { marks: 'APP' })];
    const res = run({ sessionCount: 3, weights: [2, 1, 1], seats, money: money(4_000), band: 0, rounding: 1 });
    expect(amt(res, 'varat')).toBe(amt(res, 'other'));
    expect(amt(res, 'full')).toBe(2 * amt(res, 'varat'));
    const v = res.lines.find((l) => l.seatId === 'varat')!;
    expect(formatAttendance(v.attendanceNum, v.attendanceDen)).toBe('50%');
    assertBalanced(res);
  });

  it('direct-% mode uses 0/25/50/75/100 pills', () => {
    const seats = [seat('a', { bp: 10_000 }), seat('b', { bp: 5_000 }), seat('c', { bp: 2_500 }), seat('d', { bp: 0 })];
    const res = run({ mode: 'direct', seats, money: money(5_250), band: 2, rounding: 1 });
    // units: 1 + 0.5 + 0.25 + 0 + 2 band = 3.75 shares → ₹1,400 per share
    expect(amt(res, 'a')).toBe(1_400);
    expect(amt(res, 'b')).toBe(700);
    expect(amt(res, 'c')).toBe(350);
    expect(amt(res, 'd')).toBe(0);
    expect(band(res)).toBe(2_800);
    assertBalanced(res);
  });
});

describe('share_weight', () => {
  it('a 1.25 lead player earns 1.25 shares; a 0.5 trainee half', () => {
    const seats = [seat('lead', { marks: 'PPPP', weight: 1.25 }), seat('std', { marks: 'PPPP' }), seat('trainee', { marks: 'PPPP', weight: 0.5 })];
    const res = run({ seats, money: money(4_750), band: 2, rounding: 1 }); // 4.75 shares × ₹1,000
    expect(amt(res, 'lead')).toBe(1_250);
    expect(amt(res, 'std')).toBe(1_000);
    expect(amt(res, 'trainee')).toBe(500);
    expect(band(res)).toBe(2_000);
  });
});

describe('settlement payload for the server', () => {
  it('has one member line per seat plus exactly one बँड line, summing to the net pool', () => {
    const res = run({ seats: [...many('m', 3, { marks: 'PPPP' })], money: money(5_000) });
    const p = toSettlementPayload(res);
    expect(p.lines.filter((l) => l.line_kind === 'band_fund')).toHaveLength(1);
    expect(p.lines.filter((l) => l.line_kind === 'member')).toHaveLength(3);
    expect(p.lines.reduce((a, l) => a + l.amount_paise, 0)).toBe(p.net_pool_paise);
  });
});
