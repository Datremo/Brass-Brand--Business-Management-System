/** Pure: every gig's roll call as date-wise rows, plus per-musician totals. */
import type { Assignment, Gig, Member } from '@/data/types';

export interface HistorySeat {
  seatId: string;
  memberId: string;
  name: string;
  instrumentId: string | null;
  sr: number;
  guest: boolean;
  /** name of the musician this seat covered, if it is a replacement */
  replaces: string | null;
  /** attendance set on the order, 0..1 (0 while not marked) */
  share: number;
  /** a % has been set */
  complete: boolean;
}

export interface HistoryGig {
  gig: Gig;
  seats: HistorySeat[];
  /** musicians who played at least part of the gig */
  played: number;
  /** average attended share across seats, 0..1 */
  average: number;
  complete: boolean;
}

export interface MemberHistory {
  memberId: string;
  gigs: number;
  /** sum of shares: "gigs worth" of attendance, e.g. 7.5 */
  shareSum: number;
  entries: { gig: HistoryGig; seat: HistorySeat }[];
}

export function buildHistory(args: {
  gigs: Gig[];
  seats: Assignment[];
  members: Map<string, Member>;
  /** name in the app's language; defaults to the name saved on the order */
  nameOf?: (s: Assignment) => string;
}): HistoryGig[] {
  const nameOf = args.nameOf ?? ((s: Assignment) => s.name_snapshot);
  const seatsByGig = group(args.seats.filter((s) => !s.removed_at), (s) => s.gig_id);
  return args.gigs
    .filter((g) => !g.deleted_at && g.status !== 'cancelled')
    .map((gig) => {
      const raw = (seatsByGig.get(gig.id) ?? []).sort((a, b) => a.sr_no - b.sr_no);
      const byId = new Map(raw.map((s) => [s.id, s]));
      const seats: HistorySeat[] = raw.map((s) => {
        const m = args.members.get(s.member_id);
        const share = (s.direct_percent_bp ?? 0) / 10000;
        const complete = s.direct_percent_bp != null;
        const original = s.replaces_assignment_id ? byId.get(s.replaces_assignment_id) : undefined;
        return {
          seatId: s.id,
          memberId: s.member_id,
          name: nameOf(s),
          instrumentId: s.instrument_id,
          sr: s.sr_no,
          guest: m?.member_type === 'guest',
          replaces: original ? nameOf(original) : null,
          share,
          complete,
        };
      });
      const played = seats.filter((s) => s.share > 0).length;
      return {
        gig,
        seats,
        played,
        average: seats.length ? seats.reduce((a, s) => a + s.share, 0) / seats.length : 0,
        complete: seats.length > 0 && seats.every((s) => s.complete),
      };
    })
    .sort((a, b) => b.gig.gig_date.localeCompare(a.gig.gig_date) || b.gig.created_at.localeCompare(a.gig.created_at));
}

export function byMember(history: HistoryGig[]): Map<string, MemberHistory> {
  const out = new Map<string, MemberHistory>();
  for (const g of history) {
    for (const seat of g.seats) {
      const cur = out.get(seat.memberId) ?? { memberId: seat.memberId, gigs: 0, shareSum: 0, entries: [] };
      cur.gigs += 1;
      cur.shareSum += seat.share;
      cur.entries.push({ gig: g, seat });
      out.set(seat.memberId, cur);
    }
  }
  return out;
}

export function pct(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function group<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}
