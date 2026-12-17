/** Property tests over thousands of random orders. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { assertBalanced, BP_FULL, computePayroll, PERCENT_STEPS, type PayrollInput } from '../payroll';
import { balancesByMember, planFinalizePostings, type LedgerEntry } from '../ledger';
import { floorDiv, weightToMilli } from '../rounding';

const orderArb = fc
  .record({
    pcts: fc.array(fc.constantFrom(...PERCENT_STEPS, 10_000, 10_000), { minLength: 0, maxLength: 40 }),
    rounding: fc.constantFrom(100, 1000),
    call: fc.integer({ min: 0, max: 20_000_000 }),
    tips: fc.integer({ min: 0, max: 2_000_000 }),
    bus: fc.integer({ min: 0, max: 300_000 }),
    other: fc.integer({ min: 0, max: 200_000 }),
  })
  .filter((g) => g.call + g.tips >= g.bus + g.other)
  .map(
    (g): PayrollInput => ({
      seats: g.pcts.map((bp, i) => ({ id: `seat${i}`, memberId: `m${i}`, percentBp: bp })),
      roundingUnitPaise: g.rounding,
      money: { totalCallPaise: g.call, tipsOtherPaise: g.tips, busFarePaise: g.bus, otherExpensePaise: g.other },
    }),
  );

describe('payroll properties', () => {
  it('conservation: Σ musicians + बँड 1 + बँड 2 + बँड फंड = net pool, and + expenses = inflow — always', () => {
    fc.assert(
      fc.property(orderArb, (input) => {
        const res = computePayroll(input);
        expect(() => assertBalanced(res)).not.toThrow();
        expect(res.canFinalize).toBe(true);
      }),
      { numRuns: 2000 },
    );
  });

  it('बँड 1 = बँड 2 = one full share = what a 100% musician gets', () => {
    fc.assert(
      fc.property(orderArb, (input) => {
        const res = computePayroll(input);
        expect(res.band1Paise).toBe(res.perFullSharePaise);
        expect(res.band2Paise).toBe(res.perFullSharePaise);
        for (const l of res.lines) if (l.percentBp === BP_FULL) expect(l.amountPaise).toBe(res.perFullSharePaise);
      }),
      { numRuns: 1000 },
    );
  });

  it('rounding bound: every amount is a multiple of r, below the exact value by less than r; the बँड फंड is small and never negative', () => {
    fc.assert(
      fc.property(orderArb, (input) => {
        const res = computePayroll(input);
        const r = input.roundingUnitPaise;
        for (const l of res.lines) {
          expect(l.amountPaise % r).toBe(0);
          const exactFloor = Number(floorDiv(l.exactNum, l.exactDen));
          expect(l.amountPaise).toBeLessThanOrEqual(exactFloor);
          expect(exactFloor - l.amountPaise).toBeLessThan(r);
        }
        expect(res.bandFundPaise).toBeGreaterThanOrEqual(0);
        expect(res.bandFundPaise).toBeLessThan((res.lines.length + 3) * r);
      }),
      { numRuns: 1000 },
    );
  });

  it('fairness: equal % → equal pay; a higher % never pays less', () => {
    fc.assert(
      fc.property(orderArb, (input) => {
        const res = computePayroll(input);
        const sorted = [...res.lines].sort((a, b) => a.percentBp - b.percentBp);
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i]!.percentBp === sorted[i - 1]!.percentBp) expect(sorted[i]!.amountPaise).toBe(sorted[i - 1]!.amountPaise);
          else expect(sorted[i]!.amountPaise).toBeGreaterThanOrEqual(sorted[i - 1]!.amountPaise);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('order independence: shuffling seats changes nobody’s pay', () => {
    fc.assert(
      fc.property(orderArb, fc.integer(), (input, seed) => {
        const a = computePayroll(input);
        const shuffled = [...input.seats].sort((x, y) => ((x.id.length * 31 + seed) % 7) - ((y.id.length * 17 + seed) % 5) || x.id.localeCompare(y.id));
        const b = computePayroll({ ...input, seats: shuffled });
        const byId = new Map(b.lines.map((l) => [l.seatId, l.amountPaise]));
        for (const l of a.lines) expect(byId.get(l.seatId)).toBe(l.amountPaise);
        expect(b.bandFundPaise).toBe(a.bandFundPaise);
      }),
      { numRuns: 300 },
    );
  });

  it('ledger replay: after any number of re-finalizations, live credits equal the latest settlement', () => {
    fc.assert(
      fc.property(fc.array(fc.array(fc.integer({ min: 0, max: 500_000 }), { minLength: 3, maxLength: 3 }), { minLength: 1, maxLength: 6 }), (revisions) => {
        let ledger: LedgerEntry[] = [];
        let id = 0;
        revisions.forEach((amounts, i) => {
          ledger = ledger.concat(
            planFinalizePostings({
              bandId: 'b', gigId: 'g', gigDate: '2026-12-01', settlementId: `s${i}`, revision: i + 1,
              lines: [{ memberId: 'a', amountPaise: amounts[0]! }, { memberId: 'c', amountPaise: amounts[1]! }, { memberId: null, amountPaise: amounts[2]! }],
              existing: ledger, newId: () => `t${++id}`, today: '2026-12-02', nowIso: '2026-12-02T00:00:00Z', actorEmail: null, deviceId: null,
            }),
          );
        });
        const last = revisions[revisions.length - 1]!;
        const bal = balancesByMember(ledger);
        expect(bal.get('a')?.netPaise ?? 0).toBe(last[0]);
        expect(bal.get('c')?.netPaise ?? 0).toBe(last[1]);
        expect(ledger.filter((e) => e.account === 'band_fund').reduce((s, e) => s + e.amount_paise, 0)).toBe(last[2]);
      }),
      { numRuns: 500 },
    );
  });
});

describe('rounding helpers', () => {
  it('floorDiv matches mathematical floor for negatives', () => {
    expect(floorDiv(-7n, 2n)).toBe(-4n);
    expect(floorDiv(7n, 2n)).toBe(3n);
    expect(floorDiv(-8n, 2n)).toBe(-4n);
  });
  it('share weights convert to exact thousandths', () => {
    expect(weightToMilli(1)).toBe(1000);
    expect(weightToMilli(1.25)).toBe(1250);
    expect(weightToMilli('0.5')).toBe(500);
    expect(weightToMilli(0.333)).toBe(333);
    expect(() => weightToMilli(0)).toThrow();
  });
});
