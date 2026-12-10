/**
 * Integer-only money helpers. All amounts are PAISE (1 rupee = 100 paise).
 * Nothing here ever touches a floating-point rupee value.
 */

export const PAISE_PER_RUPEE = 100;
export const ROUNDING_UNITS = [100, 1000] as const; // ₹1 (UPI-friendly) · ₹10 (cash-friendly, default)
export type RoundingUnit = (typeof ROUNDING_UNITS)[number];

export function assertSafePaise(v: number, label = 'amount'): void {
  if (!Number.isSafeInteger(v)) throw new RangeError(`${label} must be a safe integer number of paise, got ${v}`);
}

/** floor(num / den) for BigInt with correct behaviour for negatives. */
export function floorDiv(num: bigint, den: bigint): bigint {
  if (den === 0n) throw new RangeError('division by zero');
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const q = num / den;
  return num % den !== 0n && num < 0n ? q - 1n : q;
}

/** Round DOWN to a multiple of `unit` paise. */
export function floorToUnit(paise: bigint, unit: bigint): bigint {
  return floorDiv(paise, unit) * unit;
}

/** floor((a × b) / (c × unit)) × unit — the payroll primitive, exact in BigInt. */
export function mulDivFloorToUnit(a: bigint, b: bigint, c: bigint, unit: bigint): bigint {
  return floorDiv(a * b, c * unit) * unit;
}

export function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function toNumber(v: bigint, label = 'value'): number {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new RangeError(`${label} overflowed the safe integer range`);
  return n;
}

/** Share weight like 1.25 → 1250 thousandths, exactly (input is limited to 3 decimals). */
export function weightToMilli(weight: number | string): number {
  const s = typeof weight === 'number' ? weight.toFixed(3) : weight.trim();
  const m = /^(\d+)(?:\.(\d{1,3}))?\d*$/.exec(s);
  if (!m) throw new RangeError(`invalid share weight: ${weight}`);
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? '').padEnd(3, '0'));
  const milli = whole * 1000 + frac;
  if (milli <= 0) throw new RangeError('share weight must be positive');
  return milli;
}

export function milliToWeight(milli: number): number {
  return milli / 1000;
}

/** Split an integer amount into n parts that differ by at most one `unit`, larger parts first. */
export function splitEvenly(total: number, n: number, unit = 1): number[] {
  if (n <= 0) return [];
  const units = Math.floor(total / unit);
  const leftover = total - units * unit;
  const base = Math.floor(units / n);
  const extra = units - base * n;
  const out = Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) * unit);
  out[0] += leftover;
  return out;
}
