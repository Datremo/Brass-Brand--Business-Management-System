/**
 * ─── Paper register parity harness ───────────────────────────────────────────────────────────
 *
 * Each fixture is one page of the कोळी राजा ब्रास बँड register, typed in exactly as written on
 * paper. The test rebuilds the page with the payroll engine and asserts EXACT rupee parity for
 * every रक्कम, बँड 1 (row 30), बँड 2 (row 31), the बँड फंड and the money box.
 *
 * HOW TO ADD A REAL PAGE FROM A PHOTO
 *   1. Copy one of the fixtures below and give it a new `name`.
 *   2. Fill `money` (टोटल कॉल, बक्षीस व इतर, बस भाडे, इतर खर्च) in rupees.
 *   3. For every row write its हजेरी `percent` (0 | 25 | 50 | 75 | 100) and `expected` = the
 *      रक्कम on paper (₹). Programs (साखरपुडा, हळद…) are for the record only.
 *   4. `band` = बँड 1 and बँड 2 as written; `fund` = the बँड फंड; `rounding` = ₹1 or ₹10.
 *   5. Run `npm run test`. A failure prints the row, our amount and the paper amount — that is
 *      either a typo on the page or a rule we have not captured yet.
 * ─────────────────────────────────────────────────────────────────────────────────────────── */
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll, formatPercent, type PayrollSeat } from '../payroll';
import { KOLI_RAJA_ROSTER } from '../roster-seed';

type Pct = 0 | 25 | 50 | 75 | 100;
interface RegisterRow {
  sr: number; // अनुक्रमांक
  name: string; // नाव (as written)
  percent: Pct; // हजेरी
  replaces?: number; // sr of the musician this row replaced
  expected: number; // रक्कम (₹) as written on paper
}

interface RegisterPage {
  name: string;
  date: string; // दिनांक
  route: [string, string]; // ठिकाण ___ ते ___
  programs: string[];
  rounding: 1 | 10;
  money: { totalCall: number; tips: number; bus: number; other: number };
  rows: RegisterRow[];
  band: [number, number]; // बँड 1, बँड 2 (₹)
  fund: number; // बँड फंड (₹)
}

const name = (sr: number) => KOLI_RAJA_ROSTER.find((m) => m.sr === sr)!.name_mr;
const rows = (srs: number[], percent: Pct, expected: number): RegisterRow[] => srs.map((sr) => ({ sr, name: name(sr), percent, expected }));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ─── Fixture 1: full band, लग्न व वरात, ₹10 — divides exactly ───────────────────────────────
const fixture1: RegisterPage = {
  name: 'Fixture 1 — लग्न व वरात, full band',
  date: '2026-11-22',
  route: ['कोळीवाडा', 'अलिबाग'],
  programs: ['लग्न व वरात'],
  rounding: 10,
  money: { totalCall: 28_000, tips: 2_500, bus: 1_000, other: 250 }, // net ₹29,250 = 29.25 shares × ₹1,000
  rows: [
    ...rows(range(1, 25), 100, 1_000),
    ...rows([26, 27], 75, 750),
    ...rows([28], 50, 500),
    ...rows([29], 25, 250),
  ],
  band: [1_000, 1_000],
  fund: 0,
};

// ─── Fixture 2: picked crew, साखरपुडा + हळद + मांडव, a replacement guest, ₹10 ─────────────────
const crew2 = [1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 20, 21, 22]; // 18 at 100%
const fixture2: RegisterPage = {
  name: 'Fixture 2 — साखरपुडा/हळद/मांडव, replacement guest',
  date: '2026-12-05',
  route: ['पेण', 'वडखळ'],
  programs: ['साखरपुडा', 'हळद', 'मांडव'],
  rounding: 10,
  money: { totalCall: 21_000, tips: 1_500, bus: 1_200, other: 0 }, // net ₹21,300 ÷ 21.75 shares
  rows: [
    ...rows(crew2, 100, 970),
    ...rows([6, 23], 75, 730),
    { sr: 32, name: 'रवी पाटील (पाहुणा)', percent: 25, replaces: 6, expected: 240 },
  ],
  band: [970, 970],
  fund: 200,
};

// ─── Fixture 3: रिसेप्शन, ₹1 rounding ───────────────────────────────────────────────────────
const fixture3: RegisterPage = {
  name: 'Fixture 3 — रिसेप्शन, ₹1 rounding',
  date: '2026-12-08',
  route: ['उरण', 'उरण'],
  programs: ['रिसेप्शन'],
  rounding: 1,
  money: { totalCall: 16_000, tips: 2_250, bus: 800, other: 200 }, // net ₹17,250 ÷ 16.25 shares
  rows: [...rows([1, 2, 4, 5, 7, 8, 9, 10, 15, 16, 17, 18, 19], 100, 1_061), ...rows([20], 50, 530), ...rows([21], 75, 796)],
  band: [1_061, 1_061],
  fund: 9,
};

const PAGES: RegisterPage[] = [fixture1, fixture2, fixture3];

function rebuild(page: RegisterPage) {
  const seats: PayrollSeat[] = page.rows.map((row) => ({
    id: `sr${row.sr}`,
    memberId: `sr${row.sr}`,
    percentBp: row.percent * 100,
    replacesSeatId: row.replaces != null ? `sr${row.replaces}` : null,
  }));
  return computePayroll({
    seats,
    roundingUnitPaise: page.rounding * 100,
    money: {
      totalCallPaise: page.money.totalCall * 100,
      tipsOtherPaise: page.money.tips * 100,
      busFarePaise: page.money.bus * 100,
      otherExpensePaise: page.money.other * 100,
    },
  });
}

describe.each(PAGES)('$name', (page) => {
  const res = rebuild(page);

  it('is complete and finalizable', () => {
    expect(res.issues).toEqual([]);
    assertBalanced(res);
  });

  it.each(page.rows)('row $sr ($name) — रक्कम ₹$expected', (row) => {
    const line = res.lines.find((l) => l.seatId === `sr${row.sr}`)!;
    expect(line.amountPaise / 100).toBe(row.expected);
    expect(formatPercent(line.percentBp)).toBe(`${row.percent}%`);
  });

  it('बँड 1, बँड 2 and the बँड फंड match the page', () => {
    expect([res.band1Paise / 100, res.band2Paise / 100]).toEqual(page.band);
    expect(res.bandFundPaise / 100).toBe(page.fund);
  });

  it('money box totals match the page', () => {
    const inflow = page.money.totalCall + page.money.tips;
    const expenses = page.money.bus + page.money.other;
    expect(res.inflowPaise / 100).toBe(inflow);
    expect(res.expensesPaise / 100).toBe(expenses);
    const written = page.rows.reduce((a, r) => a + r.expected, 0) + page.band[0] + page.band[1] + page.fund;
    expect(written + expenses).toBe(inflow); // the paper itself balances
  });
});
