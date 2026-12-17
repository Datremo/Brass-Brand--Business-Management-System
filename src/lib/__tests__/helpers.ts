import { computePayroll, type PayrollInput, type PayrollResult, type PayrollSeat } from '../payroll';

/** ₹ → paise */
export const R = (rupees: number) => Math.round(rupees * 100);

/** A musician seat; `pct` is 0 / 25 / 50 / 75 / 100, or null when not marked yet. */
export function seat(id: string, pct: number | null = 100, extra: Partial<PayrollSeat> = {}): PayrollSeat {
  return { id, memberId: `m-${id}`, percentBp: pct == null ? null : pct * 100, ...extra };
}

export function many(prefix: string, count: number, pct: number | null = 100): PayrollSeat[] {
  return Array.from({ length: count }, (_, i) => seat(`${prefix}${i + 1}`, pct));
}

export function money(call: number, tips = 0, bus = 0, other = 0): PayrollInput['money'] {
  return { totalCallPaise: R(call), tipsOtherPaise: R(tips), busFarePaise: R(bus), otherExpensePaise: R(other) };
}

export function run(args: { seats: PayrollSeat[]; money: PayrollInput['money']; rounding?: 1 | 10 }): PayrollResult {
  return computePayroll({ seats: args.seats, money: args.money, roundingUnitPaise: (args.rounding ?? 10) * 100 });
}

/** Amount for a seat, in rupees. */
export const amt = (res: PayrollResult, seatId: string) => res.lines.find((l) => l.seatId === seatId)!.amountPaise / 100;
