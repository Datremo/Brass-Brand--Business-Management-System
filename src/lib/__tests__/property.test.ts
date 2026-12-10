/** Property tests over thousands of random gigs. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll, type AttendanceStatus, type PayrollInput, type PayrollSeat } from '../payroll';
import { balancesByMember, planFinalizePostings, type LedgerEntry } from '../ledger';
import { floorDiv, weightToMilli } from '../rounding';

const statusArb = fc.constantFrom<AttendanceStatus>('present', 'present', 'present', 'absent', 'cancelled');

const gigArb = fc
  .record({
    sessionWeights: fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 5 }),
    seatCount: fc.integer({ min: 1, max: 35 }),
    band: fc.integer({ min: 0, max: 3 }),
    rounding: fc.constantFrom(100, 1000),
    split: fc.constantFrom<'pool_split' | 'fixed_per_head'>('pool_split', 'fixed_per_head'),
    call: fc.integer({ min: 0, max: 20_000_000 }),
    tips: fc.integer({ min: 0, max: 2_000_000 }),
    bus: fc.integer({ min: 0, max: 300_000 }),
    other: fc.integer({ min: 0, max: 200_000 }),
    seed: fc.array(fc.tuple(statusArb, statusArb, statusArb, statusArb, statusArb), { minLength: 35, maxLength: 35 }),
    weights: fc.array(fc.constantFrom(500, 1000, 1000, 1000, 1250, 1500), { minLength: 35, maxLength: 35 }),
    flat: fc.array(fc.option(fc.integer({ min: 0, max: 100_000 }), { freq: 6 }), { minLength: 35, maxLength: 35 }),
  })
  .map((g): PayrollInput => {
    const sessions = g.sessionWeights.map((w, i) => ({ id: `s${i}`, weight: w }));
    const seats: PayrollSeat[] = Array.from({ length: g.seatCount }, (_, i) => {
      const attendance: Record<string, AttendanceStatus> = {};
      sessions.forEach((s, j) => (attendance[s.id] = g.seed[i]![j]!));
      const fee = g.flat[i];
      return {
        id: `seat${i}`,
        memberId: `m${i}`,
        shareWeightMilli: g.weights[i]!,
        payMode: fee != null ? 'flat_fee' : 'pool_share',
        flatFeePaise: fee ?? null,
        attendance,
      };
    });
    return {
      mode: 'sessions',
      sessions,
      seats,
      bandShareCount: g.band,
      roundingUnitPaise: g.rounding,
      splitMode: g.split,
      money: { totalCallPaise: g.call, tipsOtherPaise: g.tips, busFarePaise: g.bus, otherExpensePaise: g.other },
    };
  });

describe('payroll properties', () => {
  it('conservation: Σ lines + बँड fund = net pool, and payouts + बँड + expenses = inflow — always', () => {
    fc.assert(
      fc.property(gigArb, (input) => {
        const res = computePayroll(input);
        assertBalanced(res);
      }),
      { numRuns: 3000 },
    );
  });

  it('when finalizable: every line ≥ 0 and the बँड fund ≥ its exact share', () => {
    fc.assert(
      fc.property(gigArb, (input) => {
        const res = computePayroll(input);
        if (!res.canFinalize) return;
        expect(res.lines.every((l) => l.amountPaise >= 0)).toBe(true);
        expect(res.bandFundPaise).toBeGreaterThanOrEqual(res.bandSharesPaise);
        expect(res.roundingRemainderPaise).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 3000 },
    );
  });

  it('rounding bound: exact − r < pay ≤ exact, and pay is a multiple of r', () => {
    fc.assert(
      fc.property(gigArb, (input) => {
        const res = computePayroll(input);
        const r = BigInt(input.roundingUnitPaise);
        for (const l of res.lines) {
          if (l.kind !== 'pool' || l.exactDen === 0n || l.exactNum === 0n) continue;
          const pay = BigInt(l.amountPaise);
          expect(pay * l.exactDen <= l.exactNum).toBe(true);
          expect((pay + r) * l.exactDen > l.exactNum).toBe(true);
          expect(pay % r).toBe(0n);
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('fairness: equal inputs → equal pay; more attendance never pays less', () => {
    fc.assert(
      fc.property(gigArb, (input) => {
        const res = computePayroll(input);
        const pool = res.lines.filter((l) => l.kind === 'pool');
        for (const a of pool) {
          for (const b of pool) {
            if (a.units === b.units) expect(a.amountPaise).toBe(b.amountPaise);
            if (a.units > b.units) expect(a.amountPaise).toBeGreaterThanOrEqual(b.amountPaise);
          }
        }
      }),
      { numRuns: 1000 },
    );
  });

  it('order independence: shuffling seats and sessions changes nothing', () => {
    fc.assert(
      fc.property(gigArb, fc.integer(), (input, salt) => {
        const shuffle = <T,>(xs: readonly T[]) => [...xs].sort((a, b) => ((JSON.stringify(a).length * 31 + salt) % 7) - ((JSON.stringify(b).length * 17 + salt) % 7));
        const a = computePayroll(input);
        const b = computePayroll({ ...input, seats: shuffle(input.seats), sessions: shuffle(input.sessions) });
        const byId = (r: typeof a) => Object.fromEntries(r.lines.map((l) => [l.seatId, l.amountPaise]));
        expect(byId(b)).toEqual(byId(a));
        expect(b.bandFundPaise).toBe(a.bandFundPaise);
      }),
      { numRuns: 1000 },
    );
  });

  it('replacement neutrality: original + replacement covering all sessions = one full seat', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 6 }), fc.integer({ min: 1, max: 5 }), fc.integer({ min: 0, max: 50_000_000 }), (sessionsN, cut, call) => {
        const k = Math.min(cut, sessionsN - 1);
        const sessions = Array.from({ length: sessionsN }, (_, i) => ({ id: `s${i}`, weight: 1 }));
        const all = Object.fromEntries(sessions.map((s) => [s.id, 'present' as const]));
        const first = Object.fromEntries(sessions.map((s, i) => [s.id, i < k ? ('present' as const) : ('cancelled' as const)]));
        const second = Object.fromEntries(sessions.map((s, i) => [s.id, i < k ? ('absent' as const) : ('present' as const)]));
        const common = { mode: 'sessions' as const, sessions, bandShareCount: 2, roundingUnitPaise: 100, splitMode: 'pool_split' as const, money: { totalCallPaise: call, tipsOtherPaise: 0, busFarePaise: 0, otherExpensePaise: 0 } };
        const others: PayrollSeat[] = [1, 2, 3].map((i) => ({ id: `o${i}`, memberId: `o${i}`, shareWeightMilli: 1000, payMode: 'pool_share', attendance: all }));
        const covered = computePayroll({ ...common, seats: [...others, { id: 'A', memberId: 'A', shareWeightMilli: 1000, payMode: 'pool_share', attendance: first }, { id: 'B', memberId: 'B', shareWeightMilli: 1000, payMode: 'pool_share', attendance: second, replacesSeatId: 'A' }] });
        const full = computePayroll({ ...common, seats: [...others, { id: 'A', memberId: 'A', shareWeightMilli: 1000, payMode: 'pool_share', attendance: all }] });
        expect(covered.totalUnits).toBe(full.totalUnits);
        expect(covered.lines.find((l) => l.seatId === 'o1')!.amountPaise).toBe(full.lines.find((l) => l.seatId === 'o1')!.amountPaise);
      }),
      { numRuns: 500 },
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
