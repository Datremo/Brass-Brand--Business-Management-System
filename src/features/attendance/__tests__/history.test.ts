import { describe, expect, it } from 'vitest';
import type { Assignment, AttendanceLog, Gig, GigSession, Member } from '@/data/types';
import { buildHistory, byMember, pct } from '../history';

const T = '2026-12-10T10:00:00.000Z';
const gig = (id: string, date: string, extra: Partial<Gig> = {}): Gig => ({
  id, band_id: 'b', gig_date: date, route_from: null, route_to: null, ceremony_type_ids: [], attendance_mode: 'sessions', weight_mode: 'equal',
  band_share_count: 2, rounding_unit_paise: 1000, split_mode: 'pool_split', status: 'finalized', revision: 1, content_version: 1, notes: null,
  deleted_at: null, created_by_email: null, created_at: T, ...extra,
});
const sess = (id: string, gigId: string, order: number, weight = 1): GigSession => ({
  id, band_id: 'b', gig_id: gigId, label_mr: id, label_en: null, sort_order: order, weight, deleted_at: null, created_at: T,
});
const seat = (id: string, gigId: string, memberId: string, sr: number, extra: Partial<Assignment> = {}): Assignment => ({
  id, band_id: 'b', gig_id: gigId, member_id: memberId, sr_no: sr, instrument_id: null, instrument_name_snapshot: null, name_snapshot: memberId.toUpperCase(),
  share_weight: 1, pay_mode: 'pool_share', flat_fee_paise: null, prorate_flat_fee: false, replaces_assignment_id: null, direct_percent_bp: null,
  locked_amount_paise: null, removed_at: null, created_at: T, ...extra,
});
let n = 0;
const log = (gigId: string, s: string, a: string, status: AttendanceLog['status']): AttendanceLog => ({
  id: `l${++n}`, band_id: 'b', gig_id: gigId, session_id: s, assignment_id: a, status, hlc: String(++n).padStart(20, '0'), device_id: 'd', recorded_by_email: null, recorded_at: T,
});
const member = (id: string, type: Member['member_type'] = 'core') => ({ id, member_type: type }) as Member;

describe('attendance history', () => {
  const gigs = [gig('g1', '2026-12-01'), gig('g2', '2026-12-05', { weight_mode: 'custom' }), gig('g3', '2026-12-07', { attendance_mode: 'direct' }), gig('gx', '2026-12-08', { status: 'cancelled' })];
  const sessions = [sess('a', 'g1', 0), sess('b', 'g1', 1), sess('c', 'g2', 0, 3), sess('d', 'g2', 1, 1)];
  const seats = [
    seat('s1', 'g1', 'amit', 1),
    seat('s2', 'g1', 'jay', 2),
    seat('s3', 'g1', 'ravi', 32, { replaces_assignment_id: 's2' }),
    seat('s4', 'g2', 'amit', 1),
    seat('s5', 'g3', 'amit', 1, { direct_percent_bp: 7500 }),
    seat('s6', 'g3', 'jay', 2),
  ];
  const logs = [
    log('g1', 'a', 's1', 'present'), log('g1', 'b', 's1', 'present'),
    log('g1', 'a', 's2', 'present'), log('g1', 'b', 's2', 'cancelled'),
    log('g1', 'a', 's3', 'absent'), log('g1', 'b', 's3', 'present'),
    log('g2', 'c', 's4', 'present'), log('g2', 'd', 's4', 'absent'),
    log('g1', 'b', 's1', 'absent'), // later mark wins
  ];
  const members = new Map([member('amit'), member('jay'), member('ravi', 'guest')].map((m) => [m.id, m]));
  const h = buildHistory({ gigs, sessions, seats, logs, members });

  it('lists gigs newest first and leaves out cancelled gigs', () => {
    expect(h.map((g) => g.gig.id)).toEqual(['g3', 'g2', 'g1']);
  });

  it('marks follow the latest event; shares use session weights; replacements name who they covered', () => {
    const g1 = h.find((g) => g.gig.id === 'g1')!;
    const [amit, jay, ravi] = g1.seats;
    expect(amit!.marks).toEqual(['present', 'absent']);
    expect(amit!.share).toBe(0.5);
    expect(jay!.share).toBe(0.5);
    expect(ravi).toMatchObject({ share: 0.5, guest: true, replaces: 'JAY' });
    expect(g1.complete).toBe(true);
    expect(h.find((g) => g.gig.id === 'g2')!.seats[0]!.share).toBe(0.75); // 3 of 4 weight
  });

  it('direct mode uses the % set; unset seats are incomplete', () => {
    const g3 = h.find((g) => g.gig.id === 'g3')!;
    expect(g3.seats.map((s) => s.share)).toEqual([0.75, 0]);
    expect(g3.complete).toBe(false);
    expect(g3.played).toBe(1);
  });

  it('totals per musician', () => {
    const amit = byMember(h).get('amit')!;
    expect(amit.gigs).toBe(3);
    expect(amit.shareSum).toBe(2);
    expect(pct(amit.shareSum / amit.gigs)).toBe('67%');
  });
});
