/**
 * ─── Paper register parity harness (Attandance_2) ──────────────────────────────────────────
 *
 * Each fixture is one physical page of the कोळी राजा ब्रास बँड register, typed in exactly as
 * written on paper. The test rebuilds the page with the payroll engine and asserts EXACT rupee
 * parity for every रक्कम, both बँड rows and the money box.
 *
 * HOW TO ADD A REAL PAGE FROM A PHOTO
 *   1. Copy one of the fixtures below and give it a new `name`.
 *   2. Fill `money` (टोटल कॉल, बक्षीस व इतर, बस भाडे, इतर खर्च) in rupees.
 *   3. Choose how हजेरी was taken:
 *        • sessions: `sessions: ['हळद', 'मांडव', …]` and per row `marks: 'PPAX'`
 *          (P present · A absent · X cancelled — one letter per session), or
 *        • direct %: `mode: 'direct'` and per row `percent: 25 | 50 | 75 | 100`.
 *   4. For every row write `expected` = the रक्कम on paper (₹). Leave rows that were blank out.
 *   5. `bandRows` = the two बँड rows (30, 31) as written; `split`/`rounding` = how the band
 *      calculated that day.
 *   6. Run `npm run test`. A failure prints the row, our amount and the paper amount — that is
 *      either a typo on the page or a rule we have not captured yet.
 * ─────────────────────────────────────────────────────────────────────────────────────────── */
import { describe, expect, it } from 'vitest';
import { assertBalanced, computePayroll, formatAttendance, type AttendanceStatus, type PayrollSeat, type SplitMode } from '../payroll';
import { KOLI_RAJA_ROSTER } from '../roster-seed';

interface RegisterRow {
  sr: number; // अनुक्रमांक
  name: string; // नाव (as written)
  marks?: string; // sessions mode
  percent?: 0 | 25 | 50 | 75 | 100; // direct mode
  weight?: number; // share weight if not 1.0
  replaces?: number; // sr of the original member this row replaced
  flatFee?: number; // ₹, guests on a fixed fee
  expected: number; // रक्कम (₹) as written on paper
  expectedHajeri?: string; // optional: हजेरी exactly as printed, e.g. "2/3 (67%)"
}

interface RegisterPage {
  name: string;
  date: string; // दिनांक
  route: [string, string]; // ठिकाण ___ ते ___
  ceremonies: string[];
  mode?: 'sessions' | 'direct';
  sessions?: string[];
  split: SplitMode;
  rounding: 1 | 10;
  bandShares: number;
  money: { totalCall: number; tips: number; bus: number; other: number };
  rows: RegisterRow[];
  bandRows: number[]; // बँड rows 30, 31 (₹)
}

const name = (sr: number) => KOLI_RAJA_ROSTER.find((m) => m.sr === sr)!.name_mr;
const full = (srs: number[], marks: string, expected: number): RegisterRow[] => srs.map((sr) => ({ sr, name: name(sr), marks, expected }));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ─── Fixture 1: full band, लग्न व वरात, 4 sessions, Pool Split, ₹10 ──────────────────────────
const fixture1: RegisterPage = {
  name: 'Fixture 1 — लग्न व वरात, full band, 4 sessions',
  date: '2026-11-22',
  route: ['कोळीवाडा', 'अलिबाग'],
  ceremonies: ['लग्न व वरात'],
  sessions: ['हळद', 'मांडव', 'लग्न', 'वरात'],
  split: 'pool_split',
  rounding: 10,
  bandShares: 2,
  money: { totalCall: 28_000, tips: 2_500, bus: 1_000, other: 250 }, // net ₹29,250
  rows: [
    ...full(range(1, 25), 'PPPP', 1_000),
    { sr: 26, name: name(26), marks: 'APPP', expected: 750, expectedHajeri: '75%' },
    { sr: 27, name: name(27), marks: 'PPPA', expected: 750 },
    { sr: 28, name: name(28), marks: 'PPAA', expected: 500, expectedHajeri: '50%' },
    { sr: 29, name: name(29), marks: 'AAAP', expected: 250, expectedHajeri: '25%' },
  ],
  bandRows: [1_000, 1_000],
};

// ─── Fixture 2: picked crew, साखरपुडा + हळद + मांडव, 3 sessions, cancellation → flat-fee guest ─
const crew2 = [1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 20, 21, 22]; // 18 full
const fixture2: RegisterPage = {
  name: 'Fixture 2 — साखरपुडा/हळद/मांडव, 3 sessions, replacement guest on ₹700',
  date: '2026-12-05',
  route: ['पेण', 'वडखळ'],
  ceremonies: ['साखरपुडा', 'हळद', 'मांडव'],
  sessions: ['साखरपुडा', 'हळद', 'मांडव'],
  split: 'pool_split',
  rounding: 10,
  bandShares: 2,
  money: { totalCall: 21_000, tips: 1_500, bus: 1_200, other: 0 }, // net ₹21,300
  rows: [
    ...full(crew2, 'PPP', 960),
    { sr: 6, name: name(6), marks: 'PPX', expected: 640, expectedHajeri: '2/3 (67%)' },
    { sr: 23, name: name(23), marks: 'APP', expected: 640, expectedHajeri: '2/3 (67%)' },
    { sr: 32, name: 'रवी पाटील (पाहुणा)', marks: 'AAP', replaces: 6, flatFee: 700, expected: 700 },
  ],
  bandRows: [1_020, 1_020],
};

// ─── Fixture 3: रिसेप्शन, single session, direct %, Fixed Per-Head, ₹1, lead clarinet 1.25 ───
const fixture3: RegisterPage = {
  name: 'Fixture 3 — रिसेप्शन, direct %, Fixed Per-Head, lead clarinet on 1.25 shares',
  date: '2026-12-08',
  route: ['उरण', 'उरण'],
  ceremonies: ['रिसेप्शन'],
  mode: 'direct',
  split: 'fixed_per_head',
  rounding: 1,
  bandShares: 2,
  money: { totalCall: 16_000, tips: 2_250, bus: 800, other: 200 }, // net ₹17,250
  rows: [
    { sr: 1, name: name(1), percent: 100, weight: 1.25, expected: 1_250 },
    ...[2, 4, 5, 7, 8, 9, 10, 15, 16, 17, 18, 19].map((sr) => ({ sr, name: name(sr), percent: 100 as const, expected: 1_000 })),
    { sr: 20, name: name(20), percent: 50, expected: 500 },
    { sr: 21, name: name(21), percent: 75, expected: 750 },
  ],
  bandRows: [1_375, 1_375], // ₹2,000 shares + ₹750 unclaimed seat time
};

const PAGES: RegisterPage[] = [fixture1, fixture2, fixture3];

const MARK: Record<string, AttendanceStatus> = { P: 'present', A: 'absent', X: 'cancelled' };

function rebuild(page: RegisterPage) {
  const mode = page.mode ?? 'sessions';
  const sessions = (page.sessions ?? []).map((label, i) => ({ id: `s${i}`, weight: 1, label }));
  const seats: PayrollSeat[] = page.rows.map((row) => {
    const attendance: Record<string, AttendanceStatus> = {};
    (row.marks ?? '').split('').forEach((c, i) => (attendance[`s${i}`] = MARK[c] ?? 'unmarked'));
    return {
      id: `sr${row.sr}`,
      memberId: `sr${row.sr}`,
      shareWeightMilli: Math.round((row.weight ?? 1) * 1000),
      payMode: row.flatFee != null ? 'flat_fee' : 'pool_share',
      flatFeePaise: row.flatFee != null ? row.flatFee * 100 : null,
      replacesSeatId: row.replaces != null ? `sr${row.replaces}` : null,
      attendance,
      directPercentBp: row.percent != null ? row.percent * 100 : null,
    };
  });
  return computePayroll({
    mode,
    sessions: mode === 'sessions' ? sessions : [],
    seats,
    bandShareCount: page.bandShares,
    roundingUnitPaise: page.rounding * 100,
    splitMode: page.split,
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
    if (row.expectedHajeri) expect(formatAttendance(line.attendanceNum, line.attendanceDen)).toBe(row.expectedHajeri);
  });

  it('बँड rows match the page', () => {
    expect(res.bandRowsPaise.map((p) => p / 100)).toEqual(page.bandRows);
  });

  it('money box totals match the page', () => {
    const inflow = page.money.totalCall + page.money.tips;
    const expenses = page.money.bus + page.money.other;
    expect(res.inflowPaise / 100).toBe(inflow);
    expect(res.expensesPaise / 100).toBe(expenses);
    const written = page.rows.reduce((a, r) => a + r.expected, 0) + page.bandRows.reduce((a, b) => a + b, 0);
    expect(written + expenses).toBe(inflow); // the paper itself balances
  });
});
