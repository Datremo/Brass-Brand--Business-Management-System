import { describe, expect, it } from 'vitest';
import type { Assignment, Gig, Member } from '@/data/types';
import { buildHistory, byMember, pct } from '../history';

const T = '2026-12-10T10:00:00.000Z';
const gig = (id: string, date: string, extra: Partial<Gig> = {}): Gig => ({
  id, band_id: 'b', gig_date: date, route_from: null, route_to: null, ceremony_type_ids: [], attendance_mode: 'direct', weight_mode: 'equal',
  band_share_count: 2, rounding_unit_paise: 1000, split_mode: 'pool_split', status: 'finalized', revision: 1, content_version: 1, notes: null,
  deleted_at: null, created_by_email: null, created_at: T, ...extra,
});
const seat = (id: string, gigId: string, memberId: string, sr: number, bp: number | null, extra: Partial<Assignment> = {}): Assignment => ({
  id, band_id: 'b', gig_id: gigId, member_id: memberId, sr_no: sr, instrument_id: null, instrument_name_snapshot: null, name_snapshot: memberId.toUpperCase(),
  share_weight: 1, pay_mode: 'pool_share', flat_fee_paise: null, prorate_flat_fee: false, replaces_assignment_id: null, direct_percent_bp: bp,
  locked_amount_paise: null, removed_at: null, created_at: T, ...extra,
});
const member = (id: string, type: Member['member_type'] = 'core') => ({ id, member_type: type }) as Member;

describe('attendance history', () => {
  const gigs = [gig('g1', '2026-12-01'), gig('g2', '2026-12-05'), gig('g3', '2026-12-07'), gig('gx', '2026-12-08', { status: 'cancelled' })];
  const seats = [
    seat('s1', 'g1', 'amit', 1, 5_000),
    seat('s2', 'g1', 'jay', 2, 5_000),
    seat('s3', 'g1', 'ravi', 32, 5_000, { replaces_assignment_id: 's2' }),
    seat('s4', 'g2', 'amit', 1, 7_500),
    seat('s5', 'g3', 'amit', 1, 7_500),
    seat('s6', 'g3', 'jay', 2, null),
    seat('sx', 'gx', 'amit', 1, 10_000),
  ];
  const members = new Map([member('amit'), member('jay'), member('ravi', 'guest')].map((m) => [m.id, m]));
  const h = buildHistory({ gigs, seats, members });

  it('lists orders newest first and leaves out cancelled orders', () => {
    expect(h.map((g) => g.gig.id)).toEqual(['g3', 'g2', 'g1']);
  });

  it('share is the % set; replacements name who they covered', () => {
    const g1 = h.find((g) => g.gig.id === 'g1')!;
    const [amit, jay, ravi] = g1.seats;
    expect(amit!.share).toBe(0.5);
    expect(jay!.share).toBe(0.5);
    expect(ravi).toMatchObject({ share: 0.5, guest: true, replaces: 'JAY' });
    expect(g1.complete).toBe(true);
  });

  it('a musician without a % makes the order incomplete', () => {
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
