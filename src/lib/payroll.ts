/**
 * Payroll engine — pure, deterministic, integer-only. Percentage attendance only.
 *
 *  N     = (टोटल कॉल + बक्षीस) − (बस भाडे + इतर खर्च)                net pool (paise)
 *  pᵢ    = musician i's attendance in basis points: 0 / 2500 / 5000 / 7500 / 10000
 *  T     = Σ pᵢ + 10000 (बँड १) + 10000 (बँड २)                       total units
 *  payᵢ  = floor(N × pᵢ / (T × r)) × r                                r = ₹1 or ₹10
 *  share = floor(N × 10000 / (T × r)) × r                             one full (100%) share
 *  बँड १ = बँड २ = share                                               always, on every order
 *  बँड फंड = N − Σ payᵢ − बँड १ − बँड २                                 every rounding leftover, one line
 *
 * Invariant: Σ payᵢ + बँड १ + बँड २ + बँड फंड = N, and adding the expenses gives the inflow.
 * Programs / ceremonies on an order are descriptive only and never enter the math.
 *
 * Manual mode (per order): any amount may be typed instead. A typed amount replaces the calculated one
 * for that line only; lines without a typed amount keep the calculated one. Nothing is adjusted behind
 * the admin's back, so the lines can miss the net pool; differencePaise says by how much.
 *   less than the pool → the admin may still finalize after confirming it (`overridable`)
 *   more than the pool → never: nobody can be credited money that did not come in
 */
import { gcd, mulDivFloorToUnit, toNumber } from './rounding';

export const ENGINE_VERSION = 'payroll/2.1.0';

/** Percent steps a musician can be marked at, in basis points. */
export const PERCENT_STEPS = [0, 2500, 5000, 7500, 10000] as const;
export const BP_FULL = 10_000;
/** Band 1 and Band 2: two compulsory full shares on every order (register rows 30 and 31). */
export const BAND_SHARES = 2;

export interface PayrollSeat {
  /** gig_roster_assignments.id */
  id: string;
  memberId: string;
  /** 0 / 2500 / 5000 / 7500 / 10000 basis points; null = not marked yet */
  percentBp: number | null;
  replacesSeatId?: string | null;
  /** manual mode: the amount typed for this musician; null = use the calculated one */
  typedPaise?: number | null;
}

/** Manual mode: typed amounts for the band's own lines (null = use the calculated one). */
export interface ManualBand {
  band1Paise: number | null;
  band2Paise: number | null;
  bandFundPaise: number | null;
}

export interface MoneyBox {
  totalCallPaise: number; // टोटल कॉल
  tipsOtherPaise: number; // बक्षीस व इतर रक्कम
  busFarePaise: number; // बस भाडे
  otherExpensePaise: number; // इतर खर्च
}

export interface PayrollInput {
  seats: readonly PayrollSeat[];
  roundingUnitPaise: number;
  money: MoneyBox;
  /** present = manual mode; absent = automatic, typed amounts are ignored */
  manual?: ManualBand | null;
}

export type PayrollIssue =
  | { code: 'UNMARKED'; seatIds: string[] }
  | { code: 'NEGATIVE_POOL'; shortfallPaise: number }
  /** manual mode: Σ lines − net pool (+ = too much given out, − = money left over) */
  | { code: 'MISMATCH'; differencePaise: number }
  | { code: 'INVALID_INPUT'; message: string };

export interface PayrollLine {
  seatId: string;
  memberId: string;
  /** attendance in basis points (unmarked counts as 0 until marked) */
  percentBp: number;
  marked: boolean;
  amountPaise: number;
  /** what the formula gives, whatever was typed */
  autoPaise: number;
  /** manual mode: the amount was typed by hand */
  typed: boolean;
  /** exact (pre-rounding) amount as a rational */
  exactNum: bigint;
  exactDen: bigint;
}

export interface PayrollResult {
  engineVersion: string;
  inflowPaise: number;
  expensesPaise: number;
  netPoolPaise: number;
  /** T in basis points: Σ musician % + 2 × 100% */
  totalUnits: number;
  musicianUnits: number;
  bandUnits: number;
  lines: PayrollLine[];
  memberPayoutsPaise: number;
  /** one full share: what a 100% musician gets, and what Band 1 and Band 2 each get */
  perFullSharePaise: number;
  band1Paise: number;
  band2Paise: number;
  /** बँड फंड line: all rounding leftovers */
  bandFundPaise: number;
  /** everything credited to the band's own account: Band 1 + Band 2 + बँड फंड */
  bandTotalPaise: number;
  /** Σ attendance as "shares", in thousandths (e.g. 12.75 → 12750) */
  activeShareMilli: number;
  manual: boolean;
  /** the band's calculated lines and which of them were typed over */
  bandAuto: { band1Paise: number; band2Paise: number; bandFundPaise: number };
  bandTyped: { band1: boolean; band2: boolean; bandFund: boolean };
  /** Σ lines − net pool. Always 0 in automatic mode. */
  differencePaise: number;
  issues: PayrollIssue[];
  canFinalize: boolean;
  /** has issues, but the admin may confirm them and finalize anyway (manual mode, never above the net pool) */
  overridable: boolean;
}

function isSafeNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

export function isPercentStep(bp: unknown): bp is number {
  return typeof bp === 'number' && (PERCENT_STEPS as readonly number[]).includes(bp);
}

export function computePayroll(input: PayrollInput): PayrollResult {
  const issues: PayrollIssue[] = [];
  if (!(input.roundingUnitPaise > 0) || !Number.isSafeInteger(input.roundingUnitPaise)) {
    throw new RangeError('roundingUnitPaise must be a positive integer');
  }
  const r = BigInt(input.roundingUnitPaise);
  for (const [k, v] of Object.entries(input.money)) {
    if (!isSafeNonNeg(v)) throw new RangeError(`${k} must be a non-negative integer number of paise`);
  }

  const inflow = BigInt(input.money.totalCallPaise) + BigInt(input.money.tipsOtherPaise);
  const expenses = BigInt(input.money.busFarePaise) + BigInt(input.money.otherExpensePaise);
  const N = inflow - expenses;
  if (N < 0n) issues.push({ code: 'NEGATIVE_POOL', shortfallPaise: toNumber(-N) });
  const Nn = N < 0n ? 0n : N;

  // One seat per member per order (also a DB unique index).
  const seen = new Set<string>();
  for (const seat of input.seats) {
    if (seen.has(seat.memberId)) issues.push({ code: 'INVALID_INPUT', message: `member ${seat.memberId} has more than one seat in this order` });
    seen.add(seat.memberId);
  }

  const manual = input.manual ?? null;
  /** The typed amount in manual mode, else the calculated one. */
  const pick = (typed: number | null | undefined, auto: bigint, what: string): bigint => {
    if (!manual || typed == null) return auto;
    if (!isSafeNonNeg(typed)) throw new RangeError(`${what} must be a non-negative integer number of paise`);
    return BigInt(typed);
  };

  const unmarked: string[] = [];
  const pcts = input.seats.map((seat) => {
    if (seat.percentBp == null) {
      if (!manual || seat.typedPaise == null) unmarked.push(seat.id);
      return 0n;
    }
    if (!isPercentStep(seat.percentBp)) throw new RangeError(`seat ${seat.id} attendance must be 0, 25, 50, 75 or 100%`);
    return BigInt(seat.percentBp);
  });
  if (unmarked.length) issues.push({ code: 'UNMARKED', seatIds: unmarked });

  const full = BigInt(BP_FULL);
  const musicianUnits = pcts.reduce((a, p) => a + p, 0n);
  const bandUnits = BigInt(BAND_SHARES) * full;
  const T = musicianUnits + bandUnits; // always > 0

  let paid = 0n;
  let autoPaid = 0n;
  const lines: PayrollLine[] = input.seats.map((seat, i) => {
    const p = pcts[i]!;
    const auto = mulDivFloorToUnit(Nn, p, T, r);
    const pay = pick(seat.typedPaise, auto, `seat ${seat.id} amount`);
    autoPaid += auto;
    paid += pay;
    return { seatId: seat.id, memberId: seat.memberId, percentBp: toNumber(p), marked: seat.percentBp != null, amountPaise: toNumber(pay), autoPaise: toNumber(auto), typed: !!manual && seat.typedPaise != null, exactNum: Nn * p, exactDen: T };
  });

  const share = mulDivFloorToUnit(Nn, full, T, r);
  const autoFund = Nn - autoPaid - 2n * share; // ≥ 0: every term above is floored
  const band1 = pick(manual?.band1Paise, share, 'band 1 amount');
  const band2 = pick(manual?.band2Paise, share, 'band 2 amount');
  const bandFund = pick(manual?.bandFundPaise, autoFund, 'band fund amount');
  const bandTotal = band1 + band2 + bandFund;
  // Automatic mode always adds up (a negative pool is its own issue); only typed amounts can miss.
  const difference = manual ? paid + bandTotal - N : 0n;
  if (difference !== 0n) issues.push({ code: 'MISMATCH', differencePaise: toNumber(difference) });
  const result: PayrollResult = {
    engineVersion: ENGINE_VERSION,
    inflowPaise: toNumber(inflow),
    expensesPaise: toNumber(expenses),
    netPoolPaise: toNumber(N),
    totalUnits: toNumber(T),
    musicianUnits: toNumber(musicianUnits),
    bandUnits: toNumber(bandUnits),
    lines,
    memberPayoutsPaise: toNumber(paid),
    perFullSharePaise: toNumber(share),
    band1Paise: toNumber(band1),
    band2Paise: toNumber(band2),
    bandFundPaise: toNumber(bandFund),
    bandTotalPaise: toNumber(bandTotal),
    activeShareMilli: toNumber(musicianUnits / 10n),
    manual: !!manual,
    bandAuto: { band1Paise: toNumber(share), band2Paise: toNumber(share), bandFundPaise: toNumber(autoFund) },
    bandTyped: { band1: manual?.band1Paise != null, band2: manual?.band2Paise != null, bandFund: manual?.bandFundPaise != null },
    differencePaise: toNumber(difference),
    issues,
    canFinalize: issues.length === 0,
    overridable: !!manual && issues.length > 0 && difference <= 0n && !issues.some((i) => i.code === 'INVALID_INPUT' || i.code === 'NEGATIVE_POOL'),
  };
  return result;
}

/** "75%" for a basis-point value. */
export function formatPercent(bp: number): string {
  return `${Math.round(bp / 100)}%`;
}

/** Attendance label for an old settlement line stored as a fraction: "50%" or "2/3 (67%)". */
export function formatAttendance(num: number, den: number): string {
  if (den <= 0) return '—';
  const g = Number(gcd(BigInt(num), BigInt(den))) || 1;
  const n = num / g;
  const d = den / g;
  if ((100 * n) % d === 0) return `${(100 * n) / d}%`;
  return `${n}/${d} (${Math.round((100 * n) / d)}%)`;
}

/**
 * Invariant check used by tests and before sending a settlement to the server.
 * `allowMismatch`: the admin confirmed a manual sheet that leaves money over; the lines must then
 * fall short of the net pool by exactly the difference that was shown.
 */
export function assertBalanced(res: PayrollResult, allowMismatch = false): void {
  const off = allowMismatch && res.manual ? res.differencePaise : 0;
  if (res.netPoolPaise < 0) throw new Error('UNBALANCED: negative pool');
  if (off > 0) throw new Error('UNBALANCED: more given out than the net pool');
  const lineSum = res.lines.reduce((a, l) => a + l.amountPaise, 0);
  if (lineSum !== res.memberPayoutsPaise) throw new Error('UNBALANCED: member lines');
  if (res.band1Paise + res.band2Paise + res.bandFundPaise !== res.bandTotalPaise) throw new Error('UNBALANCED: band lines');
  if (lineSum + res.bandTotalPaise !== res.netPoolPaise + off) {
    throw new Error(`UNBALANCED: lines ${lineSum} + band ${res.bandTotalPaise} ≠ net ${res.netPoolPaise}`);
  }
  if (res.memberPayoutsPaise + res.bandTotalPaise + res.expensesPaise !== res.inflowPaise + off) {
    throw new Error('UNBALANCED: payouts + band + expenses ≠ inflow');
  }
}

/**
 * Settlement payload for the server's finalize_gig(). The server keeps the band's money as ONE
 * band-account line (Band 1 + Band 2 + बँड फंड); the split is recomputed from the stored attendance.
 */
export function toSettlementPayload(res: PayrollResult, allowMismatch = false) {
  assertBalanced(res, allowMismatch);
  const reduce = (bp: number) => {
    const g = Number(gcd(BigInt(bp), BigInt(BP_FULL))) || 1;
    return { attendance_num: bp / g, attendance_den: BP_FULL / g };
  };
  return {
    engine_version: res.engineVersion,
    net_pool_paise: res.netPoolPaise,
    flat_fees_paise: 0,
    allow_mismatch: allowMismatch && res.manual,
    /** typed by hand (manual mode) */
    locked_paise: res.lines.reduce((a, l) => a + (l.typed ? l.amountPaise : 0), 0),
    rounding_remainder_paise: res.bandFundPaise,
    lines: [
      ...res.lines.map((l) => ({
        line_kind: 'member' as const,
        assignment_id: l.seatId,
        ...reduce(l.percentBp),
        units: l.percentBp,
        amount_paise: l.amountPaise,
        is_locked: l.typed,
        is_flat_fee: false,
      })),
      {
        line_kind: 'band_fund' as const,
        assignment_id: null,
        attendance_num: 1,
        attendance_den: 1,
        units: res.bandUnits,
        amount_paise: res.bandTotalPaise,
        is_locked: res.bandTyped.band1 || res.bandTyped.band2 || res.bandTyped.bandFund,
        is_flat_fee: false,
      },
    ],
  };
}
