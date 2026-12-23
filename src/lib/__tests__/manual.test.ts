import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll, toSettlementPayload, type ManualBand } from '../payroll';
import { many, money, R, seat } from './helpers';

const NONE: ManualBand = { band1Paise: null, band2Paise: null, bandFundPaise: null };
const go = (seats: ReturnType<typeof seat>[], manual: ManualBand | null, m = money(10_000)) =>
  computePayroll({ seats, money: m, roundingUnitPaise: 1000, manual });

describe('manual mode', () => {
  it('with nothing typed gives exactly the calculated sheet', () => {
    const seats = [seat('a'), seat('b', 50), seat('c', 75)];
    const auto = go(seats, null);
    const man = go(seats, NONE);
    expect(man.lines.map((l) => l.amountPaise)).toEqual(auto.lines.map((l) => l.amountPaise));
    expect([man.band1Paise, man.band2Paise, man.bandFundPaise]).toEqual([auto.band1Paise, auto.band2Paise, auto.bandFundPaise]);
    expect(man).toMatchObject({ manual: true, differencePaise: 0, canFinalize: true });
  });

  it('a typed amount changes only its own line; the rest is not adjusted silently', () => {
    // 10,000 ÷ 4 shares = 2,500 each
    const r = go([seat('a', 100, { typedPaise: R(2_000) }), seat('b')], NONE);
    expect(r.lines.map((l) => [l.amountPaise, l.autoPaise, l.typed])).toEqual([[R(2_000), R(2_500), true], [R(2_500), R(2_500), false]]);
    expect(r.band1Paise).toBe(R(2_500));
    expect(r.differencePaise).toBe(-R(500));
    expect(r.issues).toEqual([{ code: 'MISMATCH', differencePaise: -R(500) }]);
  });

  it('automatic mode ignores typed amounts', () => {
    const r = go([seat('a', 100, { typedPaise: R(9) }), seat('b')], null);
    expect(r.lines[0]).toMatchObject({ amountPaise: R(2_500), typed: false });
    expect(r).toMatchObject({ manual: false, canFinalize: true, overridable: false });
  });

  it('money left over: can be confirmed; without the confirmation it is refused', () => {
    const r = go([seat('a', 100, { typedPaise: R(2_000) }), seat('b')], NONE);
    expect(r).toMatchObject({ canFinalize: false, overridable: true });
    expect(() => toSettlementPayload(r)).toThrow(/UNBALANCED/);
    const p = toSettlementPayload(r, true);
    expect(p).toMatchObject({ allow_mismatch: true, locked_paise: R(2_000), net_pool_paise: R(10_000) });
    expect(p.lines.reduce((a, l) => a + l.amount_paise, 0)).toBe(R(9_500));
  });

  it('more than income minus deductions: never, not even by one rupee', () => {
    // income 10,000 + tips 1,000 − bus 600 − other 400 = 10,000
    const m = money(10_000, 1_000, 600, 400);
    const r = go([seat('a', 100, { typedPaise: R(2_501) }), seat('b')], NONE, m);
    expect(r.differencePaise).toBe(R(1));
    expect(r).toMatchObject({ canFinalize: false, overridable: false });
    expect(() => toSettlementPayload(r, true)).toThrow(/more given out/);
  });

  it('expenses above income cannot be overridden, even with every amount typed as 0', () => {
    const r = go([seat('a', 100, { typedPaise: 0 })], { band1Paise: 0, band2Paise: 0, bandFundPaise: 0 }, money(100, 0, 200));
    expect(r.overridable).toBe(false);
  });

  it('a typed 0 counts as typed; a musician with an amount needs no %', () => {
    const r = go([seat('a', null, { typedPaise: 0 }), seat('b', null)], NONE);
    expect(r.issues).toContainEqual({ code: 'UNMARKED', seatIds: ['b'] });
  });

  it('band lines can be typed, and the fund can absorb the difference', () => {
    const r = go([seat('a'), seat('b')], { band1Paise: R(1_000), band2Paise: R(2_500), bandFundPaise: R(1_500) });
    expect(r).toMatchObject({ differencePaise: 0, canFinalize: true, bandTotalPaise: R(5_000), bandAuto: { band1Paise: R(2_500) } });
    assertBalanced(r);
  });

  it('refuses a negative or fractional amount', () => {
    expect(() => go([seat('a', 100, { typedPaise: -1 })], NONE)).toThrow(RangeError);
    expect(() => go([seat('a')], { ...NONE, bandFundPaise: 1.5 })).toThrow(RangeError);
  });

  it('property: lines − difference = net pool, and overridable never means over the pool', () => {
    const amt = fc.option(fc.integer({ min: 0, max: 5_000_000 }), { nil: null });
    fc.assert(
      fc.property(fc.array(amt, { minLength: 1, maxLength: 35 }), amt, amt, amt, fc.integer({ min: 0, max: 200_000 }), (typed, b1, b2, bf, call) => {
        const seats = many('s', typed.length).map((s, i) => ({ ...s, typedPaise: typed[i] }));
        const r = go(seats, { band1Paise: b1, band2Paise: b2, bandFundPaise: bf }, money(call));
        expect(r.memberPayoutsPaise + r.bandTotalPaise - r.differencePaise).toBe(r.netPoolPaise);
        if (r.canFinalize) assertBalanced(r);
        if (r.overridable) {
          expect(r.memberPayoutsPaise + r.bandTotalPaise).toBeLessThanOrEqual(r.netPoolPaise);
          assertBalanced(r, true);
        }
        if (r.differencePaise > 0) expect(r.canFinalize || r.overridable).toBe(false);
      }),
    );
  });
});
