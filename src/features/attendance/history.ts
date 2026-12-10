/** Pure: every gig's roll call as date-wise rows, plus per-musician totals. */
import { currentAttendance, statusOf } from '@/data/gig-model';
import type { Assignment, AttendanceLog, AttendanceStatus, Gig, GigSession, Member } from '@/data/types';

export interface HistorySeat {
  seatId: string;
  memberId: string;
  name: string;
  instrumentId: string | null;
  sr: number;
  guest: boolean;
  /** name of the musician this seat covered, if it is a replacement */
  replaces: string | null;
  /** one mark per session (sessions mode); empty in direct mode */
  marks: AttendanceStatus[];
  /** attended share of the gig, 0..1 (sessions: present weight ÷ all weight; direct: the % set) */
  share: number;
  /** every session marked (or a % set) */
  complete: boolean;
}

export interface HistoryGig {
  gig: Gig;
  sessions: GigSession[];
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
  sessions: GigSession[];
  seats: Assignment[];
  logs: AttendanceLog[];
  members: Map<string, Member>;
}): HistoryGig[] {
  const cells = currentAttendance(args.logs);
  const sessByGig = group(args.sessions.filter((s) => !s.deleted_at), (s) => s.gig_id);
  const seatsByGig = group(args.seats.filter((s) => !s.removed_at), (s) => s.gig_id);
  return args.gigs
    .filter((g) => !g.deleted_at && g.status !== 'cancelled')
    .map((gig) => {
      const sessions = (sessByGig.get(gig.id) ?? []).sort((a, b) => a.sort_order - b.sort_order);
      const raw = (seatsByGig.get(gig.id) ?? []).sort((a, b) => a.sr_no - b.sr_no);
      const byId = new Map(raw.map((s) => [s.id, s]));
      const weight = (s: GigSession) => (gig.weight_mode === 'custom' ? Number(s.weight) : 1);
      const W = sessions.reduce((a, s) => a + weight(s), 0);
      const seats: HistorySeat[] = raw.map((s) => {
        const m = args.members.get(s.member_id);
        let marks: AttendanceStatus[] = [];
        let share = 0;
        let complete: boolean;
        if (gig.attendance_mode === 'direct') {
          share = (s.direct_percent_bp ?? 0) / 10000;
          complete = s.direct_percent_bp != null;
        } else {
          marks = sessions.map((sess) => statusOf(cells, sess.id, s.id));
          const attended = sessions.reduce((a, sess, i) => a + (marks[i] === 'present' ? weight(sess) : 0), 0);
          share = W > 0 ? attended / W : 0;
          complete = marks.every((mk) => mk !== 'unmarked');
        }
        const original = s.replaces_assignment_id ? byId.get(s.replaces_assignment_id) : undefined;
        return {
          seatId: s.id,
          memberId: s.member_id,
          name: s.name_snapshot,
          instrumentId: s.instrument_id,
          sr: s.sr_no,
          guest: m?.member_type === 'guest',
          replaces: original ? original.name_snapshot : null,
          marks,
          share,
          complete,
        };
      });
      const played = seats.filter((s) => s.share > 0).length;
      return {
        gig,
        sessions,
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
