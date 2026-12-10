import { computePayroll, type AttendanceStatus, type PayrollInput, type PayrollResult, type PayrollSeat, type SplitMode } from '../payroll';

/** ₹ → paise */
export const R = (rupees: number) => Math.round(rupees * 100);

export function sessions(n: number, weights?: number[]) {
  return Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, weight: weights?.[i] ?? 1 }));
}

const MARK: Record<string, AttendanceStatus> = { P: 'present', A: 'absent', X: 'cancelled', '-': 'unmarked' };

export interface SeatSpec {
  /** one char per session: P present · A absent · X cancelled · - unmarked */
  marks?: string;
  weight?: number; // share weight (1.0 default)
  replaces?: string;
  flatFee?: number; // rupees
  prorate?: boolean;
  lock?: number; // rupees
  bp?: number | null; // direct-% mode
  member?: string;
}

export function seat(id: string, spec: SeatSpec = {}): PayrollSeat {
  const attendance: Record<string, AttendanceStatus> = {};
  (spec.marks ?? '').split('').forEach((c, i) => {
    attendance[`s${i + 1}`] = MARK[c] ?? 'unmarked';
  });
  return {
    id,
    memberId: spec.member ?? `m-${id}`,
    shareWeightMilli: Math.round((spec.weight ?? 1) * 1000),
    payMode: spec.flatFee != null ? 'flat_fee' : 'pool_share',
    flatFeePaise: spec.flatFee != null ? R(spec.flatFee) : null,
    prorateFlatFee: spec.prorate ?? false,
    replacesSeatId: spec.replaces ?? null,
    lockedAmountPaise: spec.lock != null ? R(spec.lock) : null,
    attendance,
    directPercentBp: spec.bp ?? null,
  };
}

export function many(prefix: string, count: number, spec: SeatSpec): PayrollSeat[] {
  return Array.from({ length: count }, (_, i) => seat(`${prefix}${i + 1}`, spec));
}

export function money(call: number, tips = 0, bus = 0, other = 0) {
  return { totalCallPaise: R(call), tipsOtherPaise: R(tips), busFarePaise: R(bus), otherExpensePaise: R(other) };
}

export function run(args: {
  sessionCount?: number;
  weights?: number[];
  seats: PayrollSeat[];
  money: PayrollInput['money'];
  band?: number;
  rounding?: 1 | 10;
  split?: SplitMode;
  mode?: 'sessions' | 'direct';
}): PayrollResult {
  return computePayroll({
    mode: args.mode ?? 'sessions',
    sessions: args.mode === 'direct' ? [] : sessions(args.sessionCount ?? 4, args.weights),
    seats: args.seats,
    bandShareCount: args.band ?? 2,
    roundingUnitPaise: (args.rounding ?? 10) * 100,
    splitMode: args.split ?? 'pool_split',
    money: args.money,
  });
}

/** Amount for a seat in rupees. */
export function amt(res: PayrollResult, seatId: string): number {
  const line = res.lines.find((l) => l.seatId === seatId);
  if (!line) throw new Error(`no line for ${seatId}`);
  return line.amountPaise / 100;
}

export const band = (res: PayrollResult) => res.bandFundPaise / 100;
