/** Wedding season: starts on the 1st of `startMonth` (1–12, default November) and runs 12 months. */
export interface Period {
  from: string; // inclusive YYYY-MM-DD
  to: string; // exclusive YYYY-MM-DD
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number) => `${y}-${pad(m)}-01`;

export function seasonOf(dateIso: string, startMonth = 11): Period & { startYear: number } {
  const [y, m] = dateIso.split('-').map(Number) as [number, number];
  const startYear = m >= startMonth ? y : y - 1;
  return { from: iso(startYear, startMonth), to: iso(startYear + 1, startMonth), startYear };
}

export function monthOf(dateIso: string): Period {
  const [y, m] = dateIso.split('-').map(Number) as [number, number];
  return { from: iso(y, m), to: m === 12 ? iso(y + 1, 1) : iso(y, m + 1) };
}

/** Calendar year (1 Jan – 31 Dec). */
export function yearOf(dateIso: string): Period {
  const y = Number(dateIso.slice(0, 4));
  return { from: iso(y, 1), to: iso(y + 1, 1) };
}

export function inPeriod(dateIso: string, p: Period | null): boolean {
  return !p || (dateIso >= p.from && dateIso < p.to);
}

/** "2026–27" */
export function seasonLabel(startYear: number): { from: string; to: string } {
  return { from: String(startYear), to: String(startYear + 1).slice(2) };
}

export type PeriodKind = 'day' | 'month' | 'year' | 'season' | 'range' | 'all';

const addDays = (dateIso: string, n: number) => {
  const [y, m, d] = dateIso.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};

export function dayOf(dateIso: string): Period {
  return { from: dateIso, to: addDays(dateIso, 1) };
}

/** Both ends inclusive for the person; `to` is stored exclusive like every Period. */
export function rangeOf(from: string, to: string): Period {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { from: a, to: addDays(b, 1) };
}

export function periodFor(kind: PeriodKind, anchor: string, range: { from: string; to: string }, startMonth: number): Period | null {
  switch (kind) {
    case 'day':
      return dayOf(anchor);
    case 'month':
      return monthOf(anchor);
    case 'year':
      return yearOf(anchor);
    case 'season':
      return seasonOf(anchor, startMonth);
    case 'range':
      return rangeOf(range.from, range.to);
    default:
      return null;
  }
}

/** Move the anchor one day / month / season back or forward. */
export function shiftAnchor(kind: PeriodKind, anchor: string, dir: -1 | 1, startMonth: number): string {
  if (kind === 'day') return addDays(anchor, dir);
  const [y, m] = anchor.split('-').map(Number) as [number, number];
  if (kind === 'month') {
    const d = new Date(Date.UTC(y, m - 1 + dir, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`;
  }
  if (kind === 'year') return iso(y + dir, 1);
  const s = seasonOf(anchor, startMonth);
  return iso(s.startYear + dir, startMonth);
}
