import { describe, expect, it } from 'vitest';
import { toPayrollInput, type GigBundle } from '@/data/gig-model';
import type { Assignment, CeremonyType, Gig, Instrument, Member } from '@/data/types';
import { computePayroll } from '@/lib/payroll';
import { gigSummaryText } from '@/lib/whatsapp';
import { buildRegister } from '../register-data';

const T = '2026-12-10T10:00:00.000Z';
const gig: Gig = {
  id: 'g', band_id: 'b', gig_date: '2026-12-10', route_from: 'अलिबाग', route_to: null, ceremony_type_ids: ['c1'], attendance_mode: 'direct',
  weight_mode: 'equal', band_share_count: 2, rounding_unit_paise: 1000, split_mode: 'pool_split', status: 'draft', revision: 0, content_version: 0,
  notes: null, deleted_at: null, created_by_email: null, created_at: T,
};
const inst: Instrument = { id: 'i1', band_id: 'b', code: 'clarinet', name_mr: 'क्लॅरिनेट', name_en: 'Clarinet', color: 'clarinet', sort_order: 1, archived_at: null, created_at: T };
const member = (id: string, name: string, type: Member['member_type'] = 'core', sr: number | null = null): Member => ({
  id, band_id: 'b', member_type: type, display_name_mr: name, display_name_en: null, nickname: null, instrument_id: 'i1', phone: null,
  register_sr_no: sr, share_weight: 1, default_flat_fee_paise: null, archived_at: null, created_at: T,
});
const seat = (id: string, m: Member, sr: number, bp: number, extra: Partial<Assignment> = {}): Assignment => ({
  id, band_id: 'b', gig_id: 'g', member_id: m.id, sr_no: sr, instrument_id: 'i1', instrument_name_snapshot: 'क्लॅरिनेट', name_snapshot: m.display_name_mr,
  share_weight: 1, pay_mode: 'pool_share', flat_fee_paise: null, prorate_flat_fee: false, replaces_assignment_id: null, direct_percent_bp: bp,
  locked_amount_paise: null, removed_at: null, created_at: T, ...extra,
});

describe('buildRegister', () => {
  const a = member('a', 'निखिल कोळी', 'core', 1);
  const b = member('b', 'जय कोळी', 'core', 3);
  const guest = member('x', 'सुनील पाटील', 'guest');
  const seats = [seat('s1', a, 1, 10_000), seat('s3', b, 3, 5_000), seat('sg', guest, 32, 5_000, { replaces_assignment_id: 's3' })];
  const bundle: GigBundle = {
    gig,
    seats,
    financials: { gig_id: 'g', band_id: 'b', total_call_paise: 1_000_000, tips_other_paise: 50_000, bus_fare_paise: 30_000, other_expense_paise: 0, other_expense_note: null, created_at: T },
    settlements: [],
    lines: [],
  };
  const payroll = computePayroll(toPayrollInput(bundle));
  const ceremonies: CeremonyType[] = [{ id: 'c1', band_id: 'b', label_mr: 'हळद', label_en: null, sort_order: 1, archived_at: null, created_at: T }];
  const data = buildRegister({ bundle, payroll, bandName: 'कोळी राजा ब्रास बँड', members: new Map([a, b, guest].map((m) => [m.id, m])), instruments: [inst], ceremonies });

  it('balances to the paisa: musicians + बँड + expenses = total', () => {
    const t = data.totals!;
    expect(t.musicians + t.bandTotal + t.bus + t.other).toBe(t.inflow);
    const rowSum = data.rows.reduce((s, r) => s + (r.amountPaise ?? 0), 0);
    expect(rowSum).toBe(t.musicians + t.bandTotal);
  });

  it('keeps paper order: replacement right under the seat it covers, then बँड 1, बँड 2, बँड फंड', () => {
    expect(data.rows.map((r) => r.sr)).toEqual([1, 3, 32, 30, 31, null]);
    expect(data.rows[2]!.note).toBe('जय कोळी ऐवजी');
    expect(data.ceremonies).toEqual([{ label: 'हळद', checked: true }]);
  });

  it('prints every musician’s attendance %, and 100% on बँड 1 and बँड 2', () => {
    expect(data.rows.map((r) => r.attendance)).toEqual(['100%', '50%', '50%', '100%', '100%', '']);
    // net ₹10,200 ÷ (1 + 0.5 + 0.5 + 2) = ₹2,550 a share
    expect(data.rows.map((r) => r.amountPaise! / 100)).toEqual([2_550, 1_270, 1_270, 2_550, 2_550, 10]);
  });

  it('WhatsApp summary carries the draft flag, rows with %, and net', () => {
    const text = gigSummaryText(data);
    expect(text).toContain('*कोळी राजा ब्रास बँड*');
    expect(text).toContain('मसुदा');
    expect(text).toContain('32. सुनील पाटील [जय कोळी ऐवजी] (50%) — ₹1,270');
    expect(text).toContain('*वाटायची रक्कम: ₹10,200*');
    expect(text).not.toContain('null');
  });
});
