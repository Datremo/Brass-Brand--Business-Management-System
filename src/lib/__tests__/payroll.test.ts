import { describe, expect, it } from 'vitest';
import { assertBalanced, BAND_SHARES, ENGINE_VERSION, formatPercent, toSettlementPayload } from '../payroll';
import { amt, many, money, run, seat } from './helpers';

describe('percentage payroll with compulsory बँड 1 and बँड 2', () => {
  // 10 musicians: 8 at 100%, 2 at 50% → 9 musician shares + 2 band shares = 11.
  const seats = [...many('f', 8, 100), seat('h1', 50), seat('h2', 50)];

  it('₹10 rounding: share ₹2,720, half ₹1,360, बँड 1 = बँड 2 = ₹2,720, बँड फंड ₹80', () => {
    const res = run({ seats, money: money(30_000, 2_000, 1_500, 500) });
    expect(res.netPoolPaise).toBe(3_000_000);
    expect(res.totalUnits).toBe(110_000);
    expect(res.perFullSharePaise).toBe(272_000);
    expect(amt(res, 'f1')).toBe(2_720);
    expect(amt(res, 'h1')).toBe(1_360);
    expect(res.memberPayoutsPaise).toBe(2_448_000);
    expect(res.band1Paise).toBe(272_000);
    expect(res.band2Paise).toBe(272_000);
    expect(res.bandFundPaise).toBe(8_000);
    expect(res.bandTotalPaise).toBe(552_000);
    assertBalanced(res);
  });

  it('₹1 rounding leaves less in the बँड फंड', () => {
    const res = run({ seats, money: money(30_000, 2_000, 1_500, 500), rounding: 1 });
    expect(res.perFullSharePaise).toBe(272_700);
    expect(amt(res, 'h1')).toBe(1_363);
    expect(res.band1Paise).toBe(272_700);
    expect(res.bandFundPaise).toBe(3_000_000 - (8 * 272_700 + 2 * 136_300) - 2 * 272_700);
    assertBalanced(res);
  });

  it('बँड 1 and बँड 2 always equal a 100% musician, at every attendance mix', () => {
    for (const pcts of [[100], [0], [25, 75], [50, 50, 50], [100, 100, 0, 25]]) {
      const res = run({ seats: pcts.map((p, i) => seat(`s${i}`, p)), money: money(12_345, 678, 90, 12) });
      expect(res.band1Paise).toBe(res.perFullSharePaise);
      expect(res.band2Paise).toBe(res.perFullSharePaise);
      const full = res.lines.find((l) => l.percentBp === 10_000);
      if (full) expect(full.amountPaise).toBe(res.perFullSharePaise);
      assertBalanced(res);
    }
  });

  it('every step pays its fraction of a full share, rounded down', () => {
    const res = run({ seats: [0, 25, 50, 75, 100].map((p) => seat(`p${p}`, p)), money: money(10_000), rounding: 1 });
    // shares = 0 + 0.25 + 0.5 + 0.75 + 1 + 2 = 4.5 → one share ₹2,222
    expect([amt(res, 'p0'), amt(res, 'p25'), amt(res, 'p50'), amt(res, 'p75'), amt(res, 'p100')]).toEqual([0, 555, 1_111, 1_666, 2_222]);
    expect(res.band1Paise / 100).toBe(2_222);
    assertBalanced(res);
  });

  it('with nobody on the order, बँड 1 and बँड 2 split the net and nothing is lost', () => {
    const res = run({ seats: [], money: money(1_005) });
    expect(res.band1Paise).toBe(50_000);
    expect(res.band2Paise).toBe(50_000);
    expect(res.bandFundPaise).toBe(500);
    assertBalanced(res);
  });

  it('prints whole percentages', () => {
    expect(formatPercent(7_500)).toBe('75%');
    expect(formatPercent(0)).toBe('0%');
  });
});

describe('settlement payload for the server', () => {
  it('has one member line per seat plus exactly one band line (बँड 1 + बँड 2 + बँड फंड), summing to the net pool', () => {
    const res = run({ seats: [seat('a', 100), seat('b', 75), seat('c', 0)], money: money(5_000) });
    const p = toSettlementPayload(res);
    expect(p.engine_version).toBe(ENGINE_VERSION);
    expect(p.lines.filter((l) => l.line_kind === 'band_fund')).toHaveLength(1);
    expect(p.lines.filter((l) => l.line_kind === 'member')).toHaveLength(3);
    expect(p.lines.reduce((s, l) => s + l.amount_paise, 0)).toBe(res.netPoolPaise);
    expect(p.lines.find((l) => l.line_kind === 'band_fund')!.amount_paise).toBe(res.band1Paise + res.band2Paise + res.bandFundPaise);
    expect(p.lines.find((l) => l.assignment_id === 'b')).toMatchObject({ attendance_num: 3, attendance_den: 4, units: 7_500 });
    expect(p.rounding_remainder_paise).toBe(res.bandFundPaise);
    expect(BAND_SHARES).toBe(2);
  });
});
