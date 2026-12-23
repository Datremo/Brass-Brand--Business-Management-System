/**
 * Finalize / reopen / cancel. Live mode: server-authoritative RPCs (online only, guarded by
 * content_version). Demo mode: the same rules applied locally with the same ledger planner.
 */
import { uuidv7 } from '@/lib/ids';
import { planCancelPostings, planFinalizePostings } from '@/lib/ledger';
import { BAND_SHARES, computePayroll, toSettlementPayload, type PayrollResult } from '@/lib/payroll';
import { todayISO } from '@/lib/utils';
import { db } from './db';
import type { GigBundle } from './gig-model';
import { toPayrollInput } from './gig-model';
import { AppError, DEVICE_ID, getCtx, notifyWrite, requireAdmin } from './session';
import { getSupabase } from './supabase';
import type { SyncEngine } from './sync';
import type { GigSettlement, GigSettlementLine } from './types';

let engine: SyncEngine | null = null;
export function setSyncEngine(e: SyncEngine | null) {
  engine = e;
}
export function getSyncEngine(): SyncEngine | null {
  return engine;
}

export async function loadGigBundle(gigId: string): Promise<GigBundle> {
  const gig = await db.gigs.get(gigId);
  if (!gig) throw new AppError('NOT_FOUND');
  const [seats, financials, settlements] = await Promise.all([
    db.gig_roster_assignments.where('gig_id').equals(gigId).toArray(),
    db.gig_financials.get(gigId),
    db.gig_settlements.where('gig_id').equals(gigId).toArray(),
  ]);
  const sorted = settlements.sort((a, b) => b.revision - a.revision);
  const latest = sorted[0];
  const lines = latest ? await db.gig_settlement_lines.where('settlement_id').equals(latest.id).toArray() : [];
  return {
    gig,
    seats: seats.filter((s) => !s.removed_at).sort((a, b) => a.sr_no - b.sr_no || a.created_at.localeCompare(b.created_at)),
    financials: financials ?? null,
    settlements: sorted,
    lines,
  };
}

function rpcError(e: { message?: string } | null): AppError | null {
  if (!e) return null;
  const m = e.message ?? '';
  const code = /^([A-Z_]+)/.exec(m)?.[1] ?? 'SERVER_ERROR';
  return new AppError(code, m);
}

/** `override`: the admin confirmed, twice, a manual order whose amounts do not add up. */
export async function finalizeGig(gigId: string, override?: { differencePaise: number }): Promise<{ revision: number; result: PayrollResult }> {
  const c = getCtx();
  if (!c.isDemo) {
    if (!navigator.onLine) throw new AppError('OFFLINE');
    if (!engine) throw new AppError('NO_SYNC');
    try {
      await engine.flushAndPull();
    } catch (e) {
      throw new AppError(e instanceof Error && e.message === 'PENDING_CHANGES' ? 'PENDING_CHANGES' : 'OFFLINE');
    }
  }
  const bundle = await loadGigBundle(gigId);
  if (bundle.gig.status !== 'draft' && bundle.gig.status !== 'reopened') throw new AppError('GIG_NOT_FINALIZABLE');
  const result = computePayroll(toPayrollInput(bundle));
  if (!result.canFinalize) {
    if (!override || !result.overridable) throw new AppError('NOT_READY');
    // The sync above can bring in another phone's edits: never save a difference nobody confirmed.
    if (override.differencePaise !== result.differencePaise) throw new AppError('AMOUNTS_CHANGED');
  }
  const payload = toSettlementPayload(result, !!override);

  if (!c.isDemo) {
    const sb = getSupabase()!;
    const { data, error } = await sb.rpc('finalize_gig', { p_gig_id: gigId, p_content_version: bundle.gig.content_version, p_settlement: payload });
    const err = rpcError(error);
    if (err) throw err;
    await engine!.syncNow();
    return { revision: (data as { revision: number }).revision, result };
  }

  // ── Demo: identical rules, applied locally ──
  const revision = bundle.gig.revision + 1;
  const settlementId = uuidv7();
  const now = new Date().toISOString();
  const reopenReason = revision > 1 ? ((await db.audit_logs.where('row_id').equals(gigId).toArray()).filter((a) => a.action === 'reopen').sort((a, b) => b.at.localeCompare(a.at))[0]?.reason ?? null) : null;
  await db.transaction('rw', db.tables, async () => {
    const settlement: GigSettlement = {
      id: settlementId, band_id: c.bandId, gig_id: gigId, revision, content_version: bundle.gig.content_version,
      split_mode: 'pool_split', rounding_unit_paise: bundle.gig.rounding_unit_paise, band_share_count: BAND_SHARES,
      total_inflow_paise: result.inflowPaise, expenses_paise: result.expensesPaise, net_pool_paise: result.netPoolPaise,
      flat_fees_paise: 0, locked_paise: payload.locked_paise, manual_amounts: result.manual, mismatch_paise: result.differencePaise, band_fund_paise: result.bandTotalPaise,
      rounding_remainder_paise: result.bandFundPaise, engine_version: result.engineVersion, reopen_reason: reopenReason,
      finalized_by_email: c.email, finalized_at: now,
    };
    await db.gig_settlements.put(settlement);
    const seatsById = new Map(bundle.seats.map((s) => [s.id, s]));
    const lines: GigSettlementLine[] = payload.lines.map((l) => ({
      id: uuidv7(), band_id: c.bandId, settlement_id: settlementId, gig_id: gigId, line_kind: l.line_kind,
      assignment_id: l.assignment_id, member_id: l.assignment_id ? (seatsById.get(l.assignment_id)?.member_id ?? null) : null,
      attendance_num: l.attendance_num, attendance_den: l.attendance_den, units: l.units, amount_paise: l.amount_paise,
      is_locked: l.is_locked, is_flat_fee: l.is_flat_fee,
    }));
    await db.gig_settlement_lines.bulkPut(lines);
    const existing = await db.ledger_transactions.where('gig_id').equals(gigId).toArray();
    const postings = planFinalizePostings({
      bandId: c.bandId, gigId, gigDate: bundle.gig.gig_date, settlementId, revision,
      lines: lines.map((l) => ({ memberId: l.member_id, amountPaise: l.amount_paise })),
      existing, newId: uuidv7, today: todayISO(), nowIso: now, actorEmail: c.email, deviceId: DEVICE_ID,
    });
    await db.ledger_transactions.bulkPut(postings);
    await db.gigs.update(gigId, { status: 'finalized', revision });
    await db.audit_logs.put({ id: uuidv7(), band_id: c.bandId, actor_email: c.email, table_name: 'gigs', row_id: gigId, action: 'finalize', before: null, after: { revision, manual: result.manual, mismatch_paise: result.differencePaise }, reason: result.differencePaise ? 'Totals did not add up; confirmed by the admin' : null, at: now });
  });
  notifyWrite();
  return { revision, result };
}

export async function reopenGig(gigId: string, reason: string): Promise<void> {
  const c = requireAdmin();
  if (reason.trim().length < 3) throw new AppError('REASON_REQUIRED');
  if (!c.isDemo) {
    if (!navigator.onLine) throw new AppError('OFFLINE');
    const { error } = await getSupabase()!.rpc('reopen_gig', { p_gig_id: gigId, p_reason: reason.trim() });
    const err = rpcError(error);
    if (err) throw err;
    await engine?.syncNow();
    return;
  }
  const gig = await db.gigs.get(gigId);
  if (!gig || gig.status !== 'finalized') throw new AppError('NOT_FINALIZED');
  await db.transaction('rw', db.tables, async () => {
    await db.gigs.update(gigId, { status: 'reopened' });
    await db.audit_logs.put({ id: uuidv7(), band_id: c.bandId, actor_email: c.email, table_name: 'gigs', row_id: gigId, action: 'reopen', before: { revision: gig.revision }, after: null, reason: reason.trim(), at: new Date().toISOString() });
  });
  notifyWrite();
}

export async function cancelGig(gigId: string, reason: string): Promise<void> {
  const c = getCtx();
  const gig = await db.gigs.get(gigId);
  if (!gig) throw new AppError('NOT_FOUND');
  if (gig.status !== 'draft' && gig.status !== 'reopened') throw new AppError('NOT_CANCELLABLE');
  if (reason.trim().length < 3) throw new AppError('REASON_REQUIRED');
  if (!c.isDemo) {
    if (!navigator.onLine) throw new AppError('OFFLINE');
    try {
      await engine?.flushAndPull();
    } catch {
      throw new AppError('OFFLINE');
    }
    const { error } = await getSupabase()!.rpc('cancel_gig', { p_gig_id: gigId, p_reason: reason.trim() });
    const err = rpcError(error);
    if (err) throw err;
    await engine?.syncNow();
    return;
  }
  const now = new Date().toISOString();
  await db.transaction('rw', db.tables, async () => {
    const existing = await db.ledger_transactions.where('gig_id').equals(gigId).toArray();
    await db.ledger_transactions.bulkPut(planCancelPostings({ bandId: c.bandId, gigId, existing, newId: uuidv7, today: todayISO(), nowIso: now, actorEmail: c.email, deviceId: DEVICE_ID }));
    await db.gigs.update(gigId, { status: 'cancelled' });
    await db.audit_logs.put({ id: uuidv7(), band_id: c.bandId, actor_email: c.email, table_name: 'gigs', row_id: gigId, action: 'cancel', before: null, after: null, reason: reason.trim(), at: now });
  });
  notifyWrite();
}
