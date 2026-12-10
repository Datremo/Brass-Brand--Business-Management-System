/**
 * Every write goes through here: one Dexie transaction updates the local mirror AND appends to the
 * outbox (live mode), so a tap is a few milliseconds and identical online or offline.
 */
import { uuidv7 } from '@/lib/ids';
import { signedCashAmount, type CashKind, type LedgerEntry, type PaymentMethod } from '@/lib/ledger';
import { DEFAULT_CEREMONIES, DEFAULT_INSTRUMENTS, KOLI_RAJA_ROSTER } from '@/lib/roster-seed';
import { todayISO } from '@/lib/utils';
import { db, pkOf } from './db';
import { currentAttendance, seatHasMarks } from './gig-model';
import { AppError, DEVICE_ID, getCtx, hlc, notifyWrite, requireAdmin } from './session';
import type {
  Assignment, AttendanceLog, AttendanceStatus, Band, CeremonyType, Gig, GigFinancials, GigSession, Instrument, Member,
  SyncedTable,
} from './types';

const nowIso = () => new Date().toISOString();

type AnyRow = Record<string, unknown>;

async function tx<T>(fn: () => Promise<T>): Promise<T> {
  const result = await db.transaction('rw', db.tables, fn);
  notifyWrite();
  return result;
}

async function insertRow(table: SyncedTable, row: AnyRow): Promise<void> {
  await db.table(table).put(row);
  if (!getCtx().isDemo) {
    await db.outbox.add({ table, op: 'insert', row_id: String(row[pkOf(table)]), payload: row, created_at: nowIso(), attempts: 0, last_error: null });
  }
}

async function patchRow(table: SyncedTable, id: string, fields: AnyRow): Promise<void> {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const cur = (await db.table(table).get(id)) as AnyRow | undefined;
  if (!cur) throw new AppError('NOT_FOUND', `${table} ${id} not found`);
  const h = hlc.now();
  const patchHlc = Object.fromEntries(keys.map((k) => [k, h]));
  const merged = { ...((cur.field_hlc as Record<string, string>) ?? {}), ...patchHlc };
  await db.table(table).update(id, { ...fields, field_hlc: merged, updated_at: nowIso(), updated_by_email: getCtx().email });
  if (!getCtx().isDemo) {
    await db.outbox.add({ table, op: 'patch', row_id: id, payload: { fields, field_hlc: patchHlc }, created_at: nowIso(), attempts: 0, last_error: null });
  }
}

function base(): { band_id: string; created_at: string; updated_at: string; field_hlc: Record<string, string> } {
  const t = nowIso();
  return { band_id: getCtx().bandId, created_at: t, updated_at: t, field_hlc: {} };
}

async function assertGigEditable(gigId: string): Promise<Gig> {
  const gig = await db.gigs.get(gigId);
  if (!gig) throw new AppError('NOT_FOUND');
  if (gig.status === 'finalized' || gig.status === 'cancelled') throw new AppError('GIG_LOCKED');
  return gig;
}

// ─── Band & onboarding ──────────────────────────────────────────────────────

/** Demo mode only: the live band is created by bootstrap_band() on the server. */
export async function createLocalBand(bandId: string, email: string): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    if (await db.bands.get(bandId)) return;
    const t = nowIso();
    await db.bands.put({
      id: bandId, name_mr: 'कोळी राजा ब्रास बँड', name_en: 'Koli Raja Brass Band', band_share_count: 2,
      rounding_unit_paise: 1000, split_mode: 'pool_split', season_start_month: 11, onboarded_at: null, register_prefs: {}, created_at: t, updated_at: t, field_hlc: {},
    });
    await db.allowed_operators.put({ id: uuidv7(), band_id: bandId, email, role: 'admin', display_name: null, created_at: t, revoked_at: null });
  });
}

export async function updateBand(fields: Partial<Pick<Band, 'name_mr' | 'name_en' | 'band_share_count' | 'rounding_unit_paise' | 'split_mode' | 'season_start_month' | 'onboarded_at' | 'register_prefs'>>) {
  const c = requireAdmin();
  await tx(() => patchRow('bands', c.bandId, fields));
}

export async function ensureReferenceData(): Promise<void> {
  const c = requireAdmin();
  await tx(async () => {
    const instruments = await db.instruments.where('band_id').equals(c.bandId).toArray();
    if (instruments.length === 0) {
      for (const i of DEFAULT_INSTRUMENTS) {
        await insertRow('instruments', { ...base(), id: uuidv7(), archived_at: null, ...i });
      }
    }
    const ceremonies = await db.ceremony_types.where('band_id').equals(c.bandId).toArray();
    if (ceremonies.length === 0) {
      let order = 1;
      for (const ce of DEFAULT_CEREMONIES) {
        await insertRow('ceremony_types', { ...base(), id: uuidv7(), archived_at: null, sort_order: order++, ...ce });
      }
    }
  });
}

export async function prefillKoliRajaRoster(): Promise<number> {
  const c = requireAdmin();
  await ensureReferenceData();
  let added = 0;
  await tx(async () => {
    const instruments = await db.instruments.where('band_id').equals(c.bandId).toArray();
    const byCode = new Map(instruments.map((i) => [i.code, i.id]));
    const existing = await db.members.where('band_id').equals(c.bandId).toArray();
    const names = new Set(existing.map((m) => m.display_name_mr.trim()));
    for (const r of KOLI_RAJA_ROSTER) {
      if (names.has(r.name_mr)) continue;
      const instrumentId = byCode.get(r.instrument);
      if (!instrumentId) continue;
      await insertRow('members', {
        ...base(), id: uuidv7(), member_type: 'core', display_name_mr: r.name_mr, display_name_en: r.name_en,
        nickname: r.nickname ?? null, instrument_id: instrumentId, phone: null, register_sr_no: r.sr, share_weight: 1,
        default_flat_fee_paise: null, archived_at: null,
      } satisfies Member);
      added++;
    }
  });
  return added;
}

export async function addInstrument(name_mr: string, name_en: string | null): Promise<string> {
  const c = requireAdmin();
  const id = uuidv7();
  await tx(async () => {
    const count = await db.instruments.where('band_id').equals(c.bandId).count();
    await insertRow('instruments', { ...base(), id, code: 'custom', name_mr, name_en, color: 'custom', sort_order: count + 1, archived_at: null } satisfies Instrument);
  });
  return id;
}

export async function updateInstrument(id: string, fields: Partial<Pick<Instrument, 'name_mr' | 'name_en' | 'archived_at' | 'sort_order'>>) {
  requireAdmin();
  await tx(() => patchRow('instruments', id, fields));
}

export async function addCeremonyType(label_mr: string, label_en: string | null): Promise<string> {
  const c = getCtx();
  const id = uuidv7();
  await tx(async () => {
    const count = await db.ceremony_types.where('band_id').equals(c.bandId).count();
    await insertRow('ceremony_types', { ...base(), id, label_mr, label_en, sort_order: count + 1, archived_at: null } satisfies CeremonyType);
  });
  return id;
}

export async function archiveCeremonyType(id: string, archived: boolean) {
  requireAdmin();
  await tx(() => patchRow('ceremony_types', id, { archived_at: archived ? nowIso() : null }));
}

// ─── Members ────────────────────────────────────────────────────────────────

export interface MemberInput {
  display_name_mr: string;
  display_name_en?: string | null;
  nickname?: string | null;
  instrument_id: string;
  phone?: string | null;
  register_sr_no?: number | null;
  share_weight?: number;
  member_type?: 'core' | 'guest';
  default_flat_fee_paise?: number | null;
}

export async function addMember(input: MemberInput): Promise<string> {
  const c = getCtx();
  const type = input.member_type ?? 'core';
  const id = uuidv7();
  await tx(async () => {
    let sr = input.register_sr_no ?? null;
    if (sr == null && type === 'core') {
      const all = await db.members.where('band_id').equals(c.bandId).toArray();
      sr = all.filter((m) => m.member_type === 'core').reduce((mx, m) => Math.max(mx, m.register_sr_no ?? 0), 0) + 1;
    }
    await insertRow('members', {
      ...base(), id, member_type: type, display_name_mr: input.display_name_mr.trim(), display_name_en: input.display_name_en?.trim() || null,
      nickname: input.nickname?.trim() || null, instrument_id: input.instrument_id, phone: input.phone?.trim() || null, register_sr_no: sr,
      share_weight: input.share_weight ?? 1, default_flat_fee_paise: input.default_flat_fee_paise ?? null, archived_at: null,
    } satisfies Member);
  });
  return id;
}

export async function updateMember(id: string, fields: Partial<Omit<Member, 'id' | 'band_id' | 'created_at'>>) {
  const m = await db.members.get(id);
  if (!m) throw new AppError('NOT_FOUND');
  await tx(() => patchRow('members', id, fields));
}

export async function setMemberArchived(id: string, archived: boolean) {
  requireAdmin();
  await tx(() => patchRow('members', id, { archived_at: archived ? nowIso() : null }));
}

// ─── Gigs ───────────────────────────────────────────────────────────────────

export interface NewGigInput {
  gig_date: string;
  title?: string;
  route_from: string;
  route_to: string;
  ceremony_type_ids: string[];
  attendance_mode: 'sessions' | 'direct';
  weight_mode: 'equal' | 'custom';
  sessions: { label_mr: string; label_en: string | null; weight: number }[];
  memberIds: string[];
}

async function seatRowFor(gigId: string, member: Member, instruments: Map<string, Instrument>, sr: number, extra: Partial<Assignment> = {}): Promise<Assignment> {
  const t = nowIso();
  const isFlat = member.member_type === 'guest' && member.default_flat_fee_paise != null;
  return {
    id: uuidv7(), band_id: getCtx().bandId, gig_id: gigId, member_id: member.id, sr_no: sr,
    instrument_id: member.instrument_id, instrument_name_snapshot: instruments.get(member.instrument_id)?.name_mr ?? null,
    name_snapshot: member.display_name_mr, share_weight: member.share_weight, pay_mode: isFlat ? 'flat_fee' : 'pool_share',
    flat_fee_paise: isFlat ? member.default_flat_fee_paise : null, prorate_flat_fee: false, replaces_assignment_id: null,
    direct_percent_bp: null, locked_amount_paise: null, removed_at: null, created_at: t, updated_at: t, field_hlc: {}, ...extra,
  };
}

async function nextGuestSr(gigId: string): Promise<number> {
  const seats = await db.gig_roster_assignments.where('gig_id').equals(gigId).toArray();
  return Math.max(31, ...seats.map((s) => s.sr_no)) + 1;
}

export async function createGig(input: NewGigInput): Promise<string> {
  const c = getCtx();
  const band = await db.bands.get(c.bandId);
  if (!band) throw new AppError('NO_BAND');
  const gigId = uuidv7();
  await tx(async () => {
    const t = nowIso();
    await insertRow('gigs', {
      id: gigId, band_id: c.bandId, gig_date: input.gig_date, title: input.title?.trim().slice(0, 120) || null, route_from: input.route_from.trim() || null, route_to: input.route_to.trim() || null,
      ceremony_type_ids: input.ceremony_type_ids, attendance_mode: input.attendance_mode, weight_mode: input.weight_mode,
      band_share_count: band.band_share_count, rounding_unit_paise: band.rounding_unit_paise, split_mode: band.split_mode,
      status: 'draft', revision: 0, content_version: 0, notes: null, deleted_at: null, created_by_email: c.email, created_at: t, updated_at: t, field_hlc: {},
    } satisfies Gig);
    await insertRow('gig_financials', {
      gig_id: gigId, band_id: c.bandId, total_call_paise: 0, tips_other_paise: 0, bus_fare_paise: 0, other_expense_paise: 0,
      other_expense_note: null, created_at: t, updated_at: t, field_hlc: {},
    } satisfies GigFinancials);
    let order = 0;
    for (const s of input.attendance_mode === 'sessions' ? input.sessions : []) {
      await insertRow('gig_sessions', { ...base(), id: uuidv7(), gig_id: gigId, label_mr: s.label_mr, label_en: s.label_en, sort_order: order++, weight: Math.max(1, Math.round(s.weight)), deleted_at: null } satisfies GigSession);
    }
    const instruments = new Map((await db.instruments.where('band_id').equals(c.bandId).toArray()).map((i) => [i.id, i]));
    const members = (await db.members.bulkGet(input.memberIds)).filter((m): m is Member => !!m);
    let guestSr = 32;
    for (const m of members) {
      const sr = m.member_type === 'core' ? (m.register_sr_no ?? 100) : guestSr++;
      await insertRow('gig_roster_assignments', (await seatRowFor(gigId, m, instruments, sr)) as unknown as AnyRow);
    }
  });
  return gigId;
}

export async function duplicateGig(sourceId: string): Promise<string> {
  const g = await db.gigs.get(sourceId);
  if (!g) throw new AppError('NOT_FOUND');
  const sessions = (await db.gig_sessions.where('gig_id').equals(sourceId).toArray()).filter((s) => !s.deleted_at).sort((a, b) => a.sort_order - b.sort_order);
  const seats = (await db.gig_roster_assignments.where('gig_id').equals(sourceId).toArray()).filter((s) => !s.removed_at && !s.replaces_assignment_id);
  const members = await db.members.bulkGet(seats.map((s) => s.member_id));
  return createGig({
    gig_date: todayISO(),
    title: g.title ?? '',
    route_from: g.route_from ?? '',
    route_to: g.route_to ?? '',
    ceremony_type_ids: g.ceremony_type_ids,
    attendance_mode: g.attendance_mode,
    weight_mode: g.weight_mode,
    sessions: sessions.map((s) => ({ label_mr: s.label_mr, label_en: s.label_en, weight: s.weight })),
    memberIds: members.filter((m): m is Member => !!m && !m.archived_at).map((m) => m.id),
  });
}

export async function updateGig(id: string, fields: Partial<Pick<Gig, 'gig_date' | 'title' | 'route_from' | 'route_to' | 'ceremony_type_ids' | 'attendance_mode' | 'weight_mode' | 'notes' | 'band_share_count' | 'rounding_unit_paise' | 'split_mode'>>) {
  await tx(async () => {
    await assertGigEditable(id);
    await patchRow('gigs', id, fields);
  });
}

export async function deleteDraftGig(id: string) {
  await tx(async () => {
    const g = await assertGigEditable(id);
    if (g.revision > 0) throw new AppError('GIG_HAS_HISTORY');
    await patchRow('gigs', id, { deleted_at: nowIso() });
  });
}

// ─── Sessions ───────────────────────────────────────────────────────────────

export async function addSession(gigId: string, label_mr: string, label_en: string | null, weight = 1) {
  await tx(async () => {
    await assertGigEditable(gigId);
    const all = await db.gig_sessions.where('gig_id').equals(gigId).toArray();
    const order = all.reduce((m, s) => Math.max(m, s.sort_order), -1) + 1;
    await insertRow('gig_sessions', { ...base(), id: uuidv7(), gig_id: gigId, label_mr, label_en, sort_order: order, weight, deleted_at: null } satisfies GigSession);
  });
}

export async function updateSession(id: string, fields: Partial<Pick<GigSession, 'label_mr' | 'label_en' | 'weight' | 'sort_order'>>) {
  await tx(async () => {
    const s = await db.gig_sessions.get(id);
    if (!s) throw new AppError('NOT_FOUND');
    await assertGigEditable(s.gig_id);
    await patchRow('gig_sessions', id, fields);
  });
}

export async function removeSession(id: string) {
  await tx(async () => {
    const s = await db.gig_sessions.get(id);
    if (!s) throw new AppError('NOT_FOUND');
    await assertGigEditable(s.gig_id);
    await patchRow('gig_sessions', id, { deleted_at: nowIso() });
  });
}

// ─── Seats (lineup) ─────────────────────────────────────────────────────────

export async function addSeats(gigId: string, memberIds: string[]) {
  await tx(async () => {
    await assertGigEditable(gigId);
    const existing = (await db.gig_roster_assignments.where('gig_id').equals(gigId).toArray()).filter((s) => !s.removed_at);
    const taken = new Set(existing.map((s) => s.member_id));
    const instruments = new Map((await db.instruments.where('band_id').equals(getCtx().bandId).toArray()).map((i) => [i.id, i]));
    let guestSr = await nextGuestSr(gigId);
    for (const m of (await db.members.bulkGet(memberIds)).filter((x): x is Member => !!x)) {
      if (taken.has(m.id)) continue;
      const sr = m.member_type === 'core' ? (m.register_sr_no ?? 100) : guestSr++;
      await insertRow('gig_roster_assignments', (await seatRowFor(gigId, m, instruments, sr)) as unknown as AnyRow);
      taken.add(m.id);
    }
  });
}

export async function removeSeat(seatId: string) {
  await tx(async () => {
    const seat = await db.gig_roster_assignments.get(seatId);
    if (!seat) throw new AppError('NOT_FOUND');
    await assertGigEditable(seat.gig_id);
    const logs = await db.session_attendance_logs.where('gig_id').equals(seat.gig_id).toArray();
    if (seatHasMarks(logs, seatId)) throw new AppError('SEAT_HAS_MARKS');
    await patchRow('gig_roster_assignments', seatId, { removed_at: nowIso() });
  });
}

export async function updateSeat(seatId: string, fields: Partial<Pick<Assignment, 'pay_mode' | 'flat_fee_paise' | 'prorate_flat_fee' | 'locked_amount_paise' | 'direct_percent_bp' | 'share_weight'>>) {
  if ('share_weight' in fields) requireAdmin();
  await tx(async () => {
    const seat = await db.gig_roster_assignments.get(seatId);
    if (!seat) throw new AppError('NOT_FOUND');
    await assertGigEditable(seat.gig_id);
    await patchRow('gig_roster_assignments', seatId, fields);
  });
}

// ─── Roll call (append-only events) ─────────────────────────────────────────

export interface Mark {
  sessionId: string;
  seatId: string;
  status: AttendanceStatus;
}

export async function markAttendance(gigId: string, marks: Mark[]): Promise<Mark[]> {
  const c = getCtx();
  let previous: Mark[] = [];
  await tx(async () => {
    await assertGigEditable(gigId);
    const cells = currentAttendance(await db.session_attendance_logs.where('gig_id').equals(gigId).toArray());
    previous = marks.map((m) => ({ ...m, status: cells.get(`${m.sessionId}|${m.seatId}`)?.status ?? 'unmarked' }));
    for (const m of marks) {
      await insertRow('session_attendance_logs', {
        id: uuidv7(), band_id: c.bandId, gig_id: gigId, session_id: m.sessionId, assignment_id: m.seatId, status: m.status,
        hlc: hlc.now(), device_id: DEVICE_ID, recorded_by_email: c.email, recorded_at: nowIso(),
      } satisfies AttendanceLog);
    }
  });
  return previous;
}

export type CancelScope = 'session' | 'onward' | 'gig';

/** Non-destructive cancellation. Returns the session ids that were cancelled. */
export async function cancelSeat(gigId: string, seatId: string, scope: CancelScope, fromSessionId: string | null): Promise<string[]> {
  const sessions = (await db.gig_sessions.where('gig_id').equals(gigId).toArray()).filter((s) => !s.deleted_at).sort((a, b) => a.sort_order - b.sort_order);
  const fromIdx = Math.max(0, sessions.findIndex((s) => s.id === fromSessionId));
  const target = scope === 'gig' ? sessions : scope === 'onward' ? sessions.slice(fromIdx) : sessions.filter((s) => s.id === fromSessionId);
  await markAttendance(gigId, target.map((s) => ({ sessionId: s.id, seatId, status: 'cancelled' })));
  return target.map((s) => s.id);
}

/** Undo a cancellation: every session where the seat is cancelled goes back to "not marked" for roll call. */
export async function restoreSeat(gigId: string, seatId: string): Promise<number> {
  const logs = (await db.session_attendance_logs.where('gig_id').equals(gigId).toArray()).filter((l) => l.assignment_id === seatId);
  const latest = new Map<string, AttendanceLog>();
  for (const l of logs) {
    const cur = latest.get(l.session_id);
    if (!cur || l.hlc > cur.hlc) latest.set(l.session_id, l);
  }
  const cancelled = [...latest.values()].filter((l) => l.status === 'cancelled');
  if (!cancelled.length) return 0;
  await markAttendance(gigId, cancelled.map((l) => ({ sessionId: l.session_id, seatId, status: 'unmarked' })));
  return cancelled.length;
}

/** Seat a replacement who is credited exactly for the cancelled sessions. */
export async function assignReplacement(gigId: string, originalSeatId: string, memberId: string, cancelledSessionIds: string[]): Promise<string> {
  const c = getCtx();
  let newSeatId = '';
  await tx(async () => {
    await assertGigEditable(gigId);
    const original = await db.gig_roster_assignments.get(originalSeatId);
    const member = await db.members.get(memberId);
    if (!original || !member) throw new AppError('NOT_FOUND');
    const existing = (await db.gig_roster_assignments.where('gig_id').equals(gigId).toArray()).filter((s) => !s.removed_at);
    if (existing.some((s) => s.member_id === memberId)) throw new AppError('ALREADY_IN_GIG');
    const instruments = new Map((await db.instruments.where('band_id').equals(c.bandId).toArray()).map((i) => [i.id, i]));
    const sr = member.member_type === 'core' ? (member.register_sr_no ?? 100) : await nextGuestSr(gigId);
    const seat = await seatRowFor(gigId, member, instruments, sr, { replaces_assignment_id: originalSeatId });
    newSeatId = seat.id;
    await insertRow('gig_roster_assignments', seat as unknown as AnyRow);
    const sessions = (await db.gig_sessions.where('gig_id').equals(gigId).toArray()).filter((s) => !s.deleted_at);
    const covered = new Set(cancelledSessionIds);
    for (const s of sessions) {
      await insertRow('session_attendance_logs', {
        id: uuidv7(), band_id: c.bandId, gig_id: gigId, session_id: s.id, assignment_id: seat.id,
        status: covered.has(s.id) ? 'present' : 'absent', hlc: hlc.now(), device_id: DEVICE_ID, recorded_by_email: c.email, recorded_at: nowIso(),
      } satisfies AttendanceLog);
    }
  });
  return newSeatId;
}

// ─── Money box ──────────────────────────────────────────────────────────────

export async function setFinancials(gigId: string, fields: Partial<Pick<GigFinancials, 'total_call_paise' | 'tips_other_paise' | 'bus_fare_paise' | 'other_expense_paise' | 'other_expense_note'>>) {
  for (const [k, v] of Object.entries(fields)) {
    if (k.endsWith('_paise') && (!Number.isSafeInteger(v) || (v as number) < 0)) throw new AppError('INVALID_AMOUNT');
  }
  await tx(async () => {
    await assertGigEditable(gigId);
    await patchRow('gig_financials', gigId, fields);
  });
}

// ─── Ledger cash events ─────────────────────────────────────────────────────

export async function logCash(input: { memberId: string; kind: CashKind; amountPaise: number; method: PaymentMethod; occurredOn: string; note: string | null }): Promise<string> {
  const c = getCtx();
  const id = uuidv7();
  await tx(() =>
    insertRow('ledger_transactions', {
      id, band_id: c.bandId, account: 'member', member_id: input.memberId, txn_type: input.kind,
      amount_paise: signedCashAmount(input.kind, input.amountPaise), gig_id: null, settlement_id: null, reverses_txn_id: null,
      method: input.method, occurred_on: input.occurredOn, note: input.note?.trim() || null, device_id: DEVICE_ID,
      created_at: nowIso(), created_by_email: c.email,
    } satisfies LedgerEntry),
  );
  return id;
}

/** "Settle all": one payout per musician for a finalized gig, in a single transaction. */
export async function settleGig(gigId: string, items: { memberId: string; amountPaise: number }[], method: PaymentMethod, occurredOn: string, note: string): Promise<number> {
  const c = getCtx();
  const gig = await db.gigs.get(gigId);
  if (!gig) throw new AppError('NOT_FOUND');
  if (gig.status !== 'finalized') throw new AppError('NOT_READY');
  const rows = items.filter((i) => Number.isSafeInteger(i.amountPaise) && i.amountPaise > 0);
  await tx(async () => {
    for (const i of rows) {
      await insertRow('ledger_transactions', {
        id: uuidv7(), band_id: c.bandId, account: 'member', member_id: i.memberId, txn_type: 'payout', amount_paise: -i.amountPaise,
        gig_id: gigId, settlement_id: null, reverses_txn_id: null, method, occurred_on: occurredOn, note, device_id: DEVICE_ID,
        created_at: nowIso(), created_by_email: c.email,
      } satisfies LedgerEntry);
    }
  });
  return rows.length;
}

/** Owner fixes a mistaken payout/advance with an opposite adjustment (never an edit or delete). */
export async function reverseCashEntry(entryId: string, note: string): Promise<void> {
  const c = requireAdmin();
  const e = await db.ledger_transactions.get(entryId);
  if (!e || !['payout', 'advance', 'repayment'].includes(e.txn_type)) throw new AppError('NOT_REVERSIBLE');
  const already = await db.ledger_transactions.filter((x) => x.reverses_txn_id === entryId).count();
  if (already) throw new AppError('ALREADY_REVERSED');
  await tx(() =>
    insertRow('ledger_transactions', {
      id: uuidv7(), band_id: c.bandId, account: 'member', member_id: e.member_id, txn_type: 'adjustment', amount_paise: -e.amount_paise,
      gig_id: null, settlement_id: null, reverses_txn_id: e.id, method: null, occurred_on: todayISO(), note: note.trim() || 'Reversed entry',
      device_id: DEVICE_ID, created_at: nowIso(), created_by_email: c.email,
    } satisfies LedgerEntry),
  );
}

// ─── Operators (demo mode local; live mode goes through the server, see operators.ts) ─

export async function addLocalOperator(email: string) {
  const c = requireAdmin();
  const lower = email.trim().toLowerCase();
  const active = (await db.allowed_operators.where('band_id').equals(c.bandId).toArray()).filter((o) => !o.revoked_at);
  if (active.some((o) => o.email === lower)) throw new AppError('ALREADY_ADMIN');
  await db.allowed_operators.put({ id: uuidv7(), band_id: c.bandId, email: lower, role: 'admin', display_name: null, created_at: nowIso(), revoked_at: null });
  notifyWrite();
}

export async function revokeLocalOperator(id: string) {
  const c = requireAdmin();
  const op = await db.allowed_operators.get(id);
  if (!op || op.revoked_at) throw new AppError('NOT_FOUND');
  if (op.email === c.email) throw new AppError('SELF_REVOKE');
  const others = (await db.allowed_operators.where('band_id').equals(c.bandId).toArray()).filter((o) => !o.revoked_at && o.id !== id);
  if (!others.length) throw new AppError('LAST_ADMIN');
  await db.allowed_operators.update(id, { revoked_at: nowIso() });
  notifyWrite();
}
