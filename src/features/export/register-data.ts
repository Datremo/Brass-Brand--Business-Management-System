/** Pure: gig bundle + payroll → the rows printed on the A4 Marathi register (paper-sheet order). */
import type { GigBundle } from '@/data/gig-model';
import type { CeremonyType, Instrument, Member } from '@/data/types';
import { formatPercent, type PayrollResult } from '@/lib/payroll';
import { REGISTER_LABELS, resolvePrefs, type RegisterLabels, type RegisterPrefs } from './register-labels';

export interface RegisterRow {
  kind: 'member' | 'band';
  /** null for the बँड फंड row, which has no register number */
  sr: number | null;
  instrument: string;
  name: string;
  /** replacement note, e.g. "राहुल ऐवजी" */
  note: string | null;
  attendance: string;
  amountPaise: number | null;
  guest: boolean;
}

export interface RegisterData {
  prefs: RegisterPrefs;
  labels: RegisterLabels;
  bandName: string;
  date: string; // YYYY-MM-DD
  /** Gig title ('' when none). */
  gigTitle: string;
  routeFrom: string;
  routeTo: string;
  ceremonies: { label: string; checked: boolean }[];
  rows: RegisterRow[];
  totals: {
    totalCall: number;
    tips: number;
    bus: number;
    other: number;
    otherNote: string | null;
    inflow: number;
    deductions: number;
    net: number;
    musicians: number;
    /** Band 1 + Band 2 + बँड फंड */
    bandTotal: number;
    /** manual order finalized with money left over (paise ≤ 0); 0 when the sheet adds up */
    difference: number;
  } | null;
  /** amounts were typed by hand */
  manual: boolean;
  status: 'draft' | 'finalized' | 'reopened' | 'cancelled';
  revision: number;
  roundingUnitPaise: number;
}

export function buildRegister(args: {
  bundle: GigBundle;
  payroll: PayrollResult | null;
  /** Band names by language; the sheet picks one by prefs.band_name. */
  bandName: string | { mr: string; en: string | null };
  members: Map<string, Member>;
  instruments: Instrument[];
  ceremonies: CeremonyType[];
  prefs?: Partial<RegisterPrefs> | null;
}): RegisterData {
  const { bundle, payroll, members, instruments, ceremonies } = args;
  const { gig, seats } = bundle;
  const lines = new Map((payroll?.lines ?? []).map((l) => [l.seatId, l]));
  const prefs = resolvePrefs(args.prefs);
  const L = REGISTER_LABELS[prefs.headings];
  const en = (k: keyof RegisterPrefs) => prefs[k] === 'en';
  const instName = new Map(instruments.map((i) => [i.id, en('instruments') ? (i.name_en || i.name_mr) : i.name_mr]));
  const seatName = (s: (typeof seats)[number]) => {
    const m = members.get(s.member_id);
    return en('names') && m?.display_name_en ? m.display_name_en : s.name_snapshot;
  };
  const bandName =
    typeof args.bandName === 'string' ? args.bandName : en('band_name') && args.bandName.en ? args.bandName.en : args.bandName.mr;
  const seatById = new Map(seats.map((s) => [s.id, s]));
  const hasMoney = !!payroll && (payroll.inflowPaise > 0 || payroll.manual);

  const memberRows: RegisterRow[] = seats.map((s) => {
    const m = members.get(s.member_id);
    const line = lines.get(s.id);
    const original = s.replaces_assignment_id ? seatById.get(s.replaces_assignment_id) : undefined;
    return {
      kind: 'member',
      sr: s.sr_no,
      // Marathi keeps the name printed when the seat was made; English uses the instrument's English name.
      instrument: en('instruments')
        ? ((s.instrument_id ? instName.get(s.instrument_id) : undefined) ?? s.instrument_name_snapshot ?? '')
        : (s.instrument_name_snapshot ?? (s.instrument_id ? (instName.get(s.instrument_id) ?? '') : '')),
      name: m?.nickname ? `${seatName(s)} (${m.nickname})` : seatName(s),
      note: original ? L.insteadOf(seatName(original)) : null,
      attendance: line?.marked ? formatPercent(line.percentBp) : '',
      amountPaise: hasMoney && line ? line.amountPaise : null,
      guest: m?.member_type === 'guest',
    };
  });
  // Paper order: core by Sr. No., replacements right after the seat they cover, guests at the end.
  const core = memberRows.filter((r, i) => !r.guest && !seats[i]!.replaces_assignment_id).sort((a, b) => (a.sr ?? 0) - (b.sr ?? 0));
  const ordered: RegisterRow[] = [];
  const placed = new Set<RegisterRow>();
  const addWithReplacements = (row: RegisterRow) => {
    ordered.push(row);
    placed.add(row);
    const seat = seats[memberRows.indexOf(row)]!;
    seats.forEach((s, i) => {
      if (s.replaces_assignment_id === seat.id && !placed.has(memberRows[i]!)) addWithReplacements(memberRows[i]!);
    });
  };
  core.forEach(addWithReplacements);
  // बँड 1 (row 30) and बँड 2 (row 31): one full share each, always; then the बँड फंड (leftovers).
  const band = (sr: number | null, name: string, attendance: string, amt: number | null): RegisterRow => ({ kind: 'band', sr, instrument: '', name, note: null, attendance, amountPaise: amt, guest: false });
  const bandRows: RegisterRow[] = [
    band(30, L.bandShare(1), payroll?.bandTyped.band1 ? '' : '100%', hasMoney ? payroll!.band1Paise : null),
    band(31, L.bandShare(2), payroll?.bandTyped.band2 ? '' : '100%', hasMoney ? payroll!.band2Paise : null),
    band(null, L.bandFund, '', hasMoney ? payroll!.bandFundPaise : null),
  ];
  const rest = memberRows.filter((r) => !placed.has(r)).sort((a, b) => (a.sr ?? 0) - (b.sr ?? 0));

  const f = bundle.financials;
  return {
    prefs,
    labels: L,
    bandName,
    date: gig.gig_date,
    gigTitle: gig.title?.trim() ?? '',
    routeFrom: gig.route_from ?? '',
    routeTo: gig.route_to ?? '',
    ceremonies: ceremonies.filter((c) => !c.archived_at || gig.ceremony_type_ids.includes(c.id)).map((c) => ({ label: en('ceremonies') && c.label_en ? c.label_en : c.label_mr, checked: gig.ceremony_type_ids.includes(c.id) })),
    rows: [...ordered, ...bandRows, ...rest],
    totals:
      f && payroll
        ? {
            totalCall: f.total_call_paise,
            tips: f.tips_other_paise,
            bus: f.bus_fare_paise,
            other: f.other_expense_paise,
            otherNote: f.other_expense_note,
            inflow: payroll.inflowPaise,
            deductions: payroll.expensesPaise,
            net: payroll.netPoolPaise,
            musicians: payroll.memberPayoutsPaise,
            bandTotal: payroll.bandTotalPaise,
            difference: payroll.differencePaise,
          }
        : null,
    manual: !!payroll?.manual,
    status: gig.status,
    revision: gig.revision,
    roundingUnitPaise: gig.rounding_unit_paise,
  };
}
