/**
 * Payroll engine — pure, deterministic, integer-only.
 *
 *  N  = (टोटल कॉल + बक्षीस) − (बस भाडे + इतर खर्च)                       net pool (paise)
 *  W  = Σ session weights (equal mode: number of sessions; direct-% mode: 10 000)
 *  Uᵢ = share_weight_milliᵢ × attended_weightᵢ                          exact integer units
 *  P  = N − flat fees − locked amounts                                    pool to split
 *  T  = pool_split:      Σ Uᵢ + बँड units
 *       fixed_per_head:  W × Σ seat weights (a replacement shares its original's seat) + बँड units
 *  payᵢ = floor(P × Uᵢ / (T × r)) × r                                    r = ₹1 or ₹10
 *  बँड fund = N − flat fees − locked − Σ payᵢ   (बँड shares + rounding remainders [+ unclaimed seat time])
 *
 * Invariant: Σ member lines (pool shares + flat fees + locked = memberPayoutsPaise) + बँड fund = N,
 * and adding the expenses gives the inflow.
 */
import { floorDiv, gcd, mulDivFloorToUnit, splitEvenly, toNumber } from './rounding';

export const ENGINE_VERSION = 'payroll/1.0.0';

export type SplitMode = 'pool_split' | 'fixed_per_head';
export type AttendanceStatus = 'present' | 'absent' | 'cancelled' | 'unmarked';
export type AttendanceMode = 'sessions' | 'direct';
export type PayMode = 'pool_share' | 'flat_fee';

export interface PayrollSession {
  id: string;
  /** Positive integer weight. Equal mode → 1 each. Custom → e.g. वरात 2, हळद 1, मांडव 1. */
  weight: number;
}

export interface PayrollSeat {
  /** gig_roster_assignments.id */
  id: string;
  memberId: string;
  /** share weight in thousandths (1.0 → 1000, 1.25 → 1250) */
  shareWeightMilli: number;
  payMode: PayMode;
  flatFeePaise?: number | null;
  prorateFlatFee?: boolean;
  replacesSeatId?: string | null;
  /** manual tap-to-lock override (paise); excluded from the split and never rounded */
  lockedAmountPaise?: number | null;
  /** sessions mode: status by session id (missing = unmarked) */
  attendance?: Readonly<Record<string, AttendanceStatus>>;
  /** direct-% mode: 0 / 2500 / 5000 / 7500 / 10000 basis points (null = unmarked) */
  directPercentBp?: number | null;
}

export interface MoneyBox {
  totalCallPaise: number; // टोटल कॉल
  tipsOtherPaise: number; // बक्षीस व इतर रक्कम
  busFarePaise: number; // बस भाडे
  otherExpensePaise: number; // इतर खर्च
}

export interface PayrollInput {
  mode: AttendanceMode;
  sessions: readonly PayrollSession[];
  seats: readonly PayrollSeat[];
  bandShareCount: number;
  roundingUnitPaise: number;
  splitMode: SplitMode;
  money: MoneyBox;
}

export type PayrollIssue =
  | { code: 'NO_SESSIONS' }
  | { code: 'UNMARKED'; sessionId: string | null; seatIds: string[] }
  | { code: 'DOUBLE_PRESENT'; sessionId: string; seatIds: string[] }
  | { code: 'NEGATIVE_POOL'; shortfallPaise: number }
  | { code: 'FIXED_EXCEEDS_POOL'; excessPaise: number }
  | { code: 'NO_UNITS' }
  | { code: 'INVALID_INPUT'; message: string };

export interface PayrollLine {
  seatId: string;
  memberId: string;
  /** attended weight / total weight, reduced */
  attendanceNum: number;
  attendanceDen: number;
  /** raw (unreduced) attended weight and W, as used by the math */
  attendedWeight: number;
  totalWeight: number;
  units: number;
  amountPaise: number;
  /** exact (pre-rounding) amount as a rational; for pool seats only */
  exactNum: bigint;
  exactDen: bigint;
  kind: 'pool' | 'flat_fee' | 'locked';
}

export interface PayrollResult {
  engineVersion: string;
  inflowPaise: number;
  expensesPaise: number;
  netPoolPaise: number;
  flatFeesPaise: number;
  lockedPaise: number;
  /** P: what is split by units */
  poolPaise: number;
  totalWeight: number;
  totalUnits: number;
  musicianUnits: number;
  bandUnits: number;
  lines: PayrollLine[];
  memberPayoutsPaise: number;
  bandFundPaise: number;
  /** the बँड fund broken down for transparency (sums to bandFundPaise) */
  bandSharesPaise: number;
  unclaimedPaise: number;
  roundingRemainderPaise: number;
  /** the बँड fund split across the printed बँड rows (row 30, 31 …) */
  bandRowsPaise: number[];
  /** what one weight-1.0 musician at 100% attendance receives (after rounding) */
  perFullSharePaise: number;
  /** active pool shares, in thousandths (Σ Uᵢ / W) — "Active shares" in the thumb bar */
  activeShareMilli: number;
  issues: PayrollIssue[];
  canFinalize: boolean;
}

const BP_FULL = 10_000;

function isSafeNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

/** Index seats into replacement chains: chain root id → seats in that chain. */
export function chainRootOf(seats: readonly PayrollSeat[]): Map<string, string> {
  const byId = new Map(seats.map((s) => [s.id, s]));
  const root = new Map<string, string>();
  for (const s of seats) {
    let cur: PayrollSeat = s;
    const seen = new Set<string>();
    while (cur.replacesSeatId && byId.has(cur.replacesSeatId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = byId.get(cur.replacesSeatId)!;
    }
    root.set(s.id, cur.id);
  }
  return root;
}

export function computePayroll(input: PayrollInput): PayrollResult {
  const issues: PayrollIssue[] = [];
  const r = BigInt(input.roundingUnitPaise);
  if (!(input.roundingUnitPaise > 0) || !Number.isSafeInteger(input.roundingUnitPaise)) {
    throw new RangeError('roundingUnitPaise must be a positive integer');
  }
  for (const [k, v] of Object.entries(input.money)) {
    if (!isSafeNonNeg(v)) throw new RangeError(`${k} must be a non-negative integer number of paise`);
  }
  if (!Number.isSafeInteger(input.bandShareCount) || input.bandShareCount < 0) {
    throw new RangeError('bandShareCount must be a non-negative integer');
  }

  const inflow = BigInt(input.money.totalCallPaise) + BigInt(input.money.tipsOtherPaise);
  const expenses = BigInt(input.money.busFarePaise) + BigInt(input.money.otherExpensePaise);
  const N = inflow - expenses;
  if (N < 0n) issues.push({ code: 'NEGATIVE_POOL', shortfallPaise: toNumber(-N) });

  // ── One seat per member per gig (edge case 7; also a DB unique index) ───
  const seenMembers = new Set<string>();
  for (const seat of input.seats) {
    if (seenMembers.has(seat.memberId)) {
      issues.push({ code: 'INVALID_INPUT', message: `member ${seat.memberId} has more than one seat in this gig` });
    }
    seenMembers.add(seat.memberId);
  }

  // ── Attendance → attended weight per seat ───────────────────────────────
  let W: bigint;
  const attended = new Map<string, bigint>();
  if (input.mode === 'sessions') {
    for (const s of input.sessions) {
      if (!Number.isSafeInteger(s.weight) || s.weight <= 0) throw new RangeError(`session ${s.id} weight must be a positive integer`);
    }
    W = input.sessions.reduce((acc, s) => acc + BigInt(s.weight), 0n);
    if (input.sessions.length === 0) issues.push({ code: 'NO_SESSIONS' });
    const unmarkedBySession = new Map<string, string[]>();
    for (const seat of input.seats) {
      let w = 0n;
      for (const s of input.sessions) {
        const st = seat.attendance?.[s.id] ?? 'unmarked';
        if (st === 'present') w += BigInt(s.weight);
        else if (st === 'unmarked' && seat.lockedAmountPaise == null) {
          const list = unmarkedBySession.get(s.id) ?? [];
          list.push(seat.id);
          unmarkedBySession.set(s.id, list);
        }
      }
      attended.set(seat.id, w);
    }
    for (const [sessionId, seatIds] of unmarkedBySession) issues.push({ code: 'UNMARKED', sessionId, seatIds });
  } else {
    W = BigInt(BP_FULL);
    const unset: string[] = [];
    for (const seat of input.seats) {
      const bp = seat.directPercentBp;
      if (bp == null) {
        if (seat.lockedAmountPaise == null) unset.push(seat.id);
        attended.set(seat.id, 0n);
      } else {
        if (!Number.isSafeInteger(bp) || bp < 0 || bp > BP_FULL) throw new RangeError(`seat ${seat.id} direct % out of range`);
        attended.set(seat.id, BigInt(bp));
      }
    }
    if (unset.length) issues.push({ code: 'UNMARKED', sessionId: null, seatIds: unset });
  }
  const Wsafe = W > 0n ? W : 1n;

  // ── A seat and its replacement(s) can't both be present in one session ──
  const roots = chainRootOf(input.seats);
  if (input.mode === 'sessions') {
    const chains = new Map<string, PayrollSeat[]>();
    for (const seat of input.seats) {
      const root = roots.get(seat.id)!;
      chains.set(root, [...(chains.get(root) ?? []), seat]);
    }
    for (const chain of chains.values()) {
      if (chain.length < 2) continue;
      for (const s of input.sessions) {
        const present = chain.filter((seat) => seat.attendance?.[s.id] === 'present').map((x) => x.id);
        if (present.length > 1) issues.push({ code: 'DOUBLE_PRESENT', sessionId: s.id, seatIds: present });
      }
    }
  }

  // ── Fixed tiers: locked overrides and flat-fee guests come off the top ──
  let flatFees = 0n;
  let locked = 0n;
  const lines: PayrollLine[] = [];
  const poolSeats: { seat: PayrollSeat; units: bigint; aw: bigint }[] = [];

  for (const seat of input.seats) {
    if (!Number.isSafeInteger(seat.shareWeightMilli) || seat.shareWeightMilli <= 0) {
      throw new RangeError(`seat ${seat.id} share weight must be a positive integer (thousandths)`);
    }
    const aw = attended.get(seat.id) ?? 0n;
    const g = gcd(aw, Wsafe) || 1n;
    const base = {
      seatId: seat.id,
      memberId: seat.memberId,
      attendanceNum: toNumber(aw / g),
      attendanceDen: toNumber(Wsafe / g),
      attendedWeight: toNumber(aw),
      totalWeight: toNumber(Wsafe),
    };
    if (seat.lockedAmountPaise != null) {
      if (!isSafeNonNeg(seat.lockedAmountPaise)) throw new RangeError(`seat ${seat.id} locked amount invalid`);
      locked += BigInt(seat.lockedAmountPaise);
      lines.push({ ...base, units: 0, amountPaise: seat.lockedAmountPaise, exactNum: BigInt(seat.lockedAmountPaise), exactDen: 1n, kind: 'locked' });
    } else if (seat.payMode === 'flat_fee') {
      const fee = BigInt(seat.flatFeePaise ?? 0);
      if (!isSafeNonNeg(seat.flatFeePaise ?? 0)) throw new RangeError(`seat ${seat.id} flat fee invalid`);
      let pay: bigint;
      if (aw === 0n) pay = 0n; // never showed up → ₹0 (edge case 12)
      else if (seat.prorateFlatFee) pay = mulDivFloorToUnit(fee, aw, Wsafe, r);
      else pay = fee;
      flatFees += pay;
      lines.push({ ...base, units: 0, amountPaise: toNumber(pay), exactNum: pay, exactDen: 1n, kind: 'flat_fee' });
    } else {
      const units = BigInt(seat.shareWeightMilli) * aw;
      poolSeats.push({ seat, units, aw });
      lines.push({ ...base, units: toNumber(units), amountPaise: 0, exactNum: 0n, exactDen: 1n, kind: 'pool' });
    }
  }

  const fixed = flatFees + locked;
  const Nn = N < 0n ? 0n : N;
  if (N >= 0n && fixed > N) issues.push({ code: 'FIXED_EXCEEDS_POOL', excessPaise: toNumber(fixed - N) });
  const P = Nn - fixed > 0n ? Nn - fixed : 0n;

  // ── Denominator ─────────────────────────────────────────────────────────
  const bandUnits = BigInt(input.bandShareCount) * 1000n * Wsafe;
  const musicianUnits = poolSeats.reduce((a, p) => a + p.units, 0n);
  let T = musicianUnits + bandUnits;
  if (input.splitMode === 'fixed_per_head') {
    // Seat capacity: one slot per replacement chain that contains a pool seat, at the chain
    // root's weight (or the first pool seat's weight if the root itself is not in the pool).
    const poolIds = new Set(poolSeats.map((p) => p.seat.id));
    const byId = new Map(input.seats.map((s) => [s.id, s]));
    const capacityByRoot = new Map<string, bigint>();
    for (const p of poolSeats) {
      const rootId = roots.get(p.seat.id)!;
      if (capacityByRoot.has(rootId)) continue;
      const root = byId.get(rootId)!;
      const weight = poolIds.has(rootId) ? root.shareWeightMilli : p.seat.shareWeightMilli;
      capacityByRoot.set(rootId, BigInt(weight) * Wsafe);
    }
    const capacity = [...capacityByRoot.values()].reduce((a, b) => a + b, 0n);
    const fixedT = capacity + bandUnits;
    if (fixedT > T) T = fixedT; // never below the actual units, so the बँड fund can't go negative
  }
  if (T === 0n && P > 0n) issues.push({ code: 'NO_UNITS' });

  // ── Split + floor rounding ──────────────────────────────────────────────
  let paid = 0n;
  for (const p of poolSeats) {
    const line = lines.find((l) => l.seatId === p.seat.id)!;
    if (T === 0n) continue;
    const pay = mulDivFloorToUnit(P, p.units, T, r);
    line.amountPaise = toNumber(pay);
    line.exactNum = P * p.units;
    line.exactDen = T;
    paid += pay;
  }

  const bandFund = N - fixed - paid; // may be negative only when an issue blocks finalize
  const bandShares = T === 0n ? 0n : floorDiv(P * bandUnits, T);
  const unclaimed = T === 0n ? 0n : floorDiv(P * (T - musicianUnits - bandUnits), T);
  const roundingRemainder = bandFund - bandShares - unclaimed;
  const perFull = T === 0n ? 0n : mulDivFloorToUnit(P, 1000n * Wsafe, T, r);
  const memberPayouts = paid + fixed;

  const bandFundN = toNumber(bandFund);
  const bandRows = input.bandShareCount > 0 && bandFundN >= 0 ? splitEvenly(bandFundN, input.bandShareCount, input.roundingUnitPaise) : [bandFundN];

  return {
    engineVersion: ENGINE_VERSION,
    inflowPaise: toNumber(inflow),
    expensesPaise: toNumber(expenses),
    netPoolPaise: toNumber(N),
    flatFeesPaise: toNumber(flatFees),
    lockedPaise: toNumber(locked),
    poolPaise: toNumber(P),
    totalWeight: toNumber(Wsafe),
    totalUnits: toNumber(T),
    musicianUnits: toNumber(musicianUnits),
    bandUnits: toNumber(bandUnits),
    lines,
    memberPayoutsPaise: toNumber(memberPayouts),
    bandFundPaise: bandFundN,
    bandSharesPaise: toNumber(bandShares),
    unclaimedPaise: toNumber(unclaimed),
    roundingRemainderPaise: toNumber(roundingRemainder),
    bandRowsPaise: bandRows,
    perFullSharePaise: toNumber(perFull),
    activeShareMilli: toNumber(floorDiv(musicianUnits, Wsafe)),
    issues,
    canFinalize: issues.length === 0,
  };
}

/** Attendance label: "50%" when the percentage is whole, otherwise "2/3 (67%)". */
export function formatAttendance(num: number, den: number): string {
  if (den <= 0) return '—';
  const g = Number(gcd(BigInt(num), BigInt(den))) || 1;
  const n = num / g;
  const d = den / g;
  if ((100 * n) % d === 0) return `${(100 * n) / d}%`;
  return `${n}/${d} (${Math.round((100 * n) / d)}%)`;
}

/** Invariant check used by tests and before sending a settlement to the server. */
export function assertBalanced(res: PayrollResult): void {
  const lineSum = res.lines.reduce((a, l) => a + l.amountPaise, 0);
  if (lineSum + res.bandFundPaise !== res.netPoolPaise) {
    throw new Error(`UNBALANCED: lines ${lineSum} + band ${res.bandFundPaise} ≠ net ${res.netPoolPaise}`);
  }
  if (res.memberPayoutsPaise + res.bandFundPaise + res.expensesPaise !== res.inflowPaise) {
    throw new Error('UNBALANCED: payouts + band fund + expenses ≠ inflow');
  }
  const bandRows = res.bandRowsPaise.reduce((a, b) => a + b, 0);
  if (bandRows !== res.bandFundPaise) throw new Error('UNBALANCED: band rows');
}

/** Settlement payload for the server's finalize_gig(). */
export function toSettlementPayload(res: PayrollResult) {
  assertBalanced(res);
  return {
    engine_version: res.engineVersion,
    net_pool_paise: res.netPoolPaise,
    flat_fees_paise: res.flatFeesPaise,
    locked_paise: res.lockedPaise,
    rounding_remainder_paise: res.roundingRemainderPaise,
    lines: [
      ...res.lines.map((l) => ({
        line_kind: 'member' as const,
        assignment_id: l.seatId,
        attendance_num: l.attendanceNum,
        attendance_den: l.attendanceDen,
        units: l.units,
        amount_paise: l.amountPaise,
        is_locked: l.kind === 'locked',
        is_flat_fee: l.kind === 'flat_fee',
      })),
      {
        line_kind: 'band_fund' as const,
        assignment_id: null,
        attendance_num: 1,
        attendance_den: 1,
        units: res.bandUnits,
        amount_paise: res.bandFundPaise,
        is_locked: false,
        is_flat_fee: false,
      },
    ],
  };
}
