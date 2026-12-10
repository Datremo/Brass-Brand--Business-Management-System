import { describe, expect, it } from 'vitest';
import { toPayrollInput, type GigBundle } from '@/data/gig-model';
import type { Assignment, AttendanceLog, CeremonyType, Gig, Instrument, Member } from '@/data/types';
import { computePayroll } from '@/lib/payroll';
import { gigSummaryText } from '@/lib/whatsapp';
import { buildRegister } from '../register-data';

const T = '2026-12-10T10:00:00.000Z';
const gig: Gig = {
  id: 'g', band_id: 'b', gig_date: '2026-12-10', route_from: 'अलिबाग', route_to: null, ceremony_type_ids: ['c1'], attendance_mode: 'sessions',
  weight_mode: 'equal', band_share_count: 2, rounding_unit_paise: 1000, split_mode: 'pool_split', status: 'draft', revision: 0, content_version: 0,
  notes: null, deleted_at: null, created_by_email: null, created_at: T,
};
const inst: Instrument = { id: 'i1', band_id: 'b', code: 'clarinet', name_mr: 'क्लॅरिनेट', name_en: 'Clarinet', color: 'clarinet', sort_order: 1, archived_at: null, created_at: T };
const member = (id: string, name: string, type: Member['member_type'] = 'core', sr: number | null = null): Member => ({
  id, band_id: 'b', member_type: type, display_name_mr: name, display_name_en: null, nickname: null, instrument_id: 'i1', phone: null,
  register_sr_no: sr, share_weight: 1, default_flat_fee_paise: type === 'guest' ? 70_000 : null, archived_at: null, created_at: T,
});
const seat = (id: string, m: Member, sr: number, extra: Partial<Assignment> = {}): Assignment => ({
  id, band_id: 'b', gig_id: 'g', member_id: m.id, sr_no: sr, instrument_id: 'i1', instrument_name_snapshot: 'क्लॅरिनेट', name_snapshot: m.display_name_mr,
  share_weight: 1, pay_mode: 'pool_share', flat_fee_paise: null, prorate_flat_fee: false, replaces_assignment_id: null, direct_percent_bp: null,
  locked_amount_paise: null, removed_at: null, created_at: T, ...extra,
});
let h = 0;
const log = (session: string, seatId: string, status: AttendanceLog['status']): AttendanceLog => ({
  id: `l${++h}`, band_id: 'b', gig_id: 'g', session_id: session, assignment_id: seatId, status, hlc: `000000000000${String(++h).padStart(3, '0')}:0000:d`,
  device_id: 'd', recorded_by_email: null, recorded_at: T,
});

describe('buildRegister', () => {
  const a = member('a', 'निखिल कोळी', 'core', 1);
  const b = member('b', 'जय कोळी', 'core', 3);
  const guest = member('x', 'सुनील पाटील', 'guest');
  const seats = [seat('s1', a, 1), seat('s3', b, 3), seat('sg', guest, 32, { pay_mode: 'flat_fee', flat_fee_paise: 70_000, replaces_assignment_id: 's3' })];
  const sessions = ['v', 'l'].map((id, i) => ({ id, band_id: 'b', gig_id: 'g', label_mr: id === 'v' ? 'वरात' : 'लग्न', label_en: null, sort_order: i, weight: 1, deleted_at: null, created_at: T }));
  const bundle: GigBundle = {
    gig,
    sessions,
    seats,
    logs: [log('v', 's1', 'present'), log('l', 's1', 'present'), log('v', 's3', 'present'), log('l', 's3', 'cancelled'), log('v', 'sg', 'absent'), log('l', 'sg', 'present')],
    financials: { gig_id: 'g', band_id: 'b', total_call_paise: 1_000_000, tips_other_paise: 50_000, bus_fare_paise: 30_000, other_expense_paise: 0, other_expense_note: null, created_at: T },
    settlements: [],
    lines: [],
  };
  const payroll = computePayroll(toPayrollInput(bundle));
  const ceremonies: CeremonyType[] = [{ id: 'c1', band_id: 'b', label_mr: 'हळद', label_en: null, sort_order: 1, archived_at: null, created_at: T }];
  const data = buildRegister({ bundle, payroll, bandName: 'कोळी राजा ब्रास बँड', members: new Map([a, b, guest].map((m) => [m.id, m])), instruments: [inst], ceremonies });

  it('balances to the paisa: musicians + बँड + expenses = total', () => {
    const t = data.totals!;
    expect(t.musicians + t.bandFund + t.bus + t.other).toBe(t.inflow);
    const rowSum = data.rows.reduce((s, r) => s + (r.amountPaise ?? 0), 0);
    expect(rowSum).toBe(t.musicians + t.bandFund);
  });

  it('keeps paper order: replacement right under the seat it covers, then बँड rows', () => {
    expect(data.rows.map((r) => r.sr)).toEqual([1, 3, 32, 30, 31]);
    expect(data.rows[2]!.note).toBe('जय कोळी ऐवजी');
    expect(data.rows[2]!.flat).toBe(true);
    expect(data.rows[1]!.marks).toEqual(['present', 'cancelled']);
    expect(data.ceremonies).toEqual([{ label: 'हळद', checked: true }]);
  });

  it('WhatsApp summary carries the draft flag, rows and net', () => {
    const text = gigSummaryText(data);
    expect(text).toContain('*कोळी राजा ब्रास बँड*');
    expect(text).toContain('मसुदा');
    expect(text).toContain('32. सुनील पाटील [जय कोळी ऐवजी]');
    expect(text).toContain('*वाटायची रक्कम: ₹10,200*');
  });
});
