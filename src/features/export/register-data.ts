/** Pure: gig bundle + payroll → the rows printed on the A4 Marathi register (paper-sheet order). */
import { currentAttendance, statusOf, type GigBundle } from '@/data/gig-model';
import type { CeremonyType, Instrument, Member } from '@/data/types';
import { formatRupees } from '@/lib/money';
import { formatAttendance, type PayrollResult } from '@/lib/payroll';
import { REGISTER_LABELS, resolvePrefs, type RegisterLabels, type RegisterPrefs } from './register-labels';

export type Mark = 'present' | 'absent' | 'cancelled' | 'unmarked';

export interface RegisterRow {
  kind: 'member' | 'band';
  sr: number;
  instrument: string;
  name: string;
  /** replacement note, e.g. "राहुल ऐवजी" */
  note: string | null;
  marks: Mark[];
  attendance: string;
  amountPaise: number | null;
  flat: boolean;
  locked: boolean;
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
  sessions: { label: string; weight: number }[];
  showMarks: boolean;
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
    bandFund: number;
  } | null;
  status: 'draft' | 'finalized' | 'reopened' | 'cancelled';
  revision: number;
  splitMode: 'pool_split' | 'fixed_per_head';
  roundingUnitPaise: number;
  customWeights: boolean;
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
  const { gig, sessions, seats } = bundle;
  const cells = currentAttendance(bundle.logs);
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
  const hasMoney = !!payroll && payroll.inflowPaise > 0;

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
      marks: gig.attendance_mode === 'sessions' ? sessions.map((sess) => statusOf(cells, sess.id, s.id)) : [],
      attendance: line ? (line.kind === 'flat_fee' ? L.fixed : formatAttendance(line.attendanceNum, line.attendanceDen)) : '',
      amountPaise: hasMoney && line ? line.amountPaise : null,
      flat: line?.kind === 'flat_fee',
      locked: line?.kind === 'locked',
      guest: m?.member_type === 'guest',
    };
  });
  // Paper order: core by Sr. No., replacements right after the seat they cover, guests at the end.
  const core = memberRows.filter((r, i) => !r.guest && !seats[i]!.replaces_assignment_id).sort((a, b) => a.sr - b.sr);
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
  // बँड rows: one per band share; with no band cut, a single "leftover" row if rounding left anything.
  const bandAmounts = hasMoney ? payroll!.bandRowsPaise : Array.from({ length: gig.band_share_count }, () => null);
  const leftover = hasMoney ? payroll!.roundingRemainderPaise + payroll!.unclaimedPaise : 0;
  const bandRows: RegisterRow[] = (gig.band_share_count === 0 && !(hasMoney && payroll!.bandFundPaise !== 0) ? [] : bandAmounts).map((amt, i) => ({
    kind: 'band',
    sr: 30 + i,
    instrument: '',
    name: gig.band_share_count === 0 ? L.leftover : L.bandShare(i + 1),
    note: gig.band_share_count > 0 && i === 0 && leftover > 0 ? L.inclLeftover(formatRupees(leftover)) : null,
    marks: [],
    attendance: '',
    amountPaise: amt,
    flat: false,
    locked: false,
    guest: false,
  }));
  const rest = memberRows.filter((r) => !placed.has(r)).sort((a, b) => a.sr - b.sr);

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
    sessions: sessions.map((s) => ({ label: en('ceremonies') && s.label_en ? s.label_en : s.label_mr, weight: gig.weight_mode === 'custom' ? s.weight : 1 })),
    showMarks: gig.attendance_mode === 'sessions' && sessions.length > 0 && sessions.length <= 6,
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
            musicians: payroll.memberPayoutsPaise, // all member lines: pool + flat fees + locked
            bandFund: payroll.bandFundPaise,
          }
        : null,
    status: gig.status,
    revision: gig.revision,
    splitMode: gig.split_mode,
    roundingUnitPaise: gig.rounding_unit_paise,
    customWeights: gig.weight_mode === 'custom',
  };
}
