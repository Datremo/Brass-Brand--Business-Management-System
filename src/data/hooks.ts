import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { balancesByMember, bandFundBalance, type Balance } from '@/lib/ledger';
import { computePayroll, type PayrollResult } from '@/lib/payroll';
import { db } from './db';
import { loadGigBundle, getSyncEngine } from './finalize';
import { currentAttendance, toPayrollInput, type GigBundle } from './gig-model';
import { maybeCtx } from './session';
import type { SyncStatus } from './sync';
import type { AuditLog, Band, CeremonyType, Gig, GigFinancials, GigSettlement, GigSettlementLine, Instrument, LedgerEntry, Member, Operator } from './types';

const bandId = () => maybeCtx()?.bandId ?? '';

/** undefined while loading · null when this phone doesn't have the band row yet */
export function useBand(): Band | null | undefined {
  return useLiveQuery(async () => (await db.bands.get(bandId())) ?? null, [bandId()]);
}

export function useOperators(): Operator[] | undefined {
  return useLiveQuery(() => db.allowed_operators.where('band_id').equals(bandId()).toArray(), [bandId()]);
}

export function useInstruments(includeArchived = false): Instrument[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.instruments.where('band_id').equals(bandId()).toArray();
    return rows.filter((r) => includeArchived || !r.archived_at).sort((a, b) => a.sort_order - b.sort_order);
  }, [bandId(), includeArchived]);
}

export function useCeremonies(includeArchived = false): CeremonyType[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.ceremony_types.where('band_id').equals(bandId()).toArray();
    return rows.filter((r) => includeArchived || !r.archived_at).sort((a, b) => a.sort_order - b.sort_order);
  }, [bandId(), includeArchived]);
}

export function useMembers(opts: { includeArchived?: boolean; includeGuests?: boolean } = {}): Member[] | undefined {
  const { includeArchived = false, includeGuests = true } = opts;
  return useLiveQuery(async () => {
    const rows = await db.members.where('band_id').equals(bandId()).toArray();
    return rows
      .filter((m) => (includeArchived || !m.archived_at) && (includeGuests || m.member_type === 'core'))
      .sort((a, b) => (a.member_type === b.member_type ? 0 : a.member_type === 'core' ? -1 : 1) || (a.register_sr_no ?? 999) - (b.register_sr_no ?? 999) || a.display_name_mr.localeCompare(b.display_name_mr));
  }, [bandId(), includeArchived, includeGuests]);
}

export interface GigListItem {
  gig: Gig;
  financials: GigFinancials | undefined;
  seatCount: number;
  sessionCount: number;
  /** open gigs: sessions in which every seat is marked (direct mode: seats with a %) */
  sessionsDone: number;
  netPaise: number;
}

export function useGigList(): GigListItem[] | undefined {
  return useLiveQuery(async () => {
    const gigs = (await db.gigs.where('band_id').equals(bandId()).toArray()).filter((g) => !g.deleted_at);
    const ids = gigs.map((g) => g.id);
    const openIds = gigs.filter((g) => g.status === 'draft' || g.status === 'reopened').map((g) => g.id);
    const [fins, seats, sessions, logs] = await Promise.all([
      db.gig_financials.bulkGet(ids),
      db.gig_roster_assignments.where('gig_id').anyOf(ids).toArray(),
      db.gig_sessions.where('gig_id').anyOf(ids).toArray(),
      db.session_attendance_logs.where('gig_id').anyOf(openIds).toArray(),
    ]);
    const cells = currentAttendance(logs);
    return gigs
      .map((gig, i) => {
        const f = fins[i];
        const gigSeats = seats.filter((s) => s.gig_id === gig.id && !s.removed_at);
        const gigSessions = sessions.filter((s) => s.gig_id === gig.id && !s.deleted_at);
        let sessionsDone = 0;
        if (gig.attendance_mode === 'direct') {
          sessionsDone = gigSeats.length > 0 && gigSeats.every((s) => s.direct_percent_bp != null) ? 1 : 0;
        } else {
          for (const sess of gigSessions) {
            if (gigSeats.length > 0 && gigSeats.every((seat) => (cells.get(`${sess.id}|${seat.id}`)?.status ?? 'unmarked') !== 'unmarked')) sessionsDone++;
          }
        }
        return {
          gig,
          financials: f,
          seatCount: gigSeats.length,
          sessionCount: gigSessions.length,
          sessionsDone,
          netPaise: f ? f.total_call_paise + f.tips_other_paise - f.bus_fare_paise - f.other_expense_paise : 0,
        };
      })
      .sort((a, b) => b.gig.gig_date.localeCompare(a.gig.gig_date) || b.gig.created_at.localeCompare(a.gig.created_at));
  }, [bandId()]);
}

export function useGigBundle(gigId: string | undefined): { bundle: GigBundle | null | undefined; payroll: PayrollResult | null } {
  const bundle = useLiveQuery(async () => {
    if (!gigId) return null;
    try {
      return await loadGigBundle(gigId);
    } catch {
      return null;
    }
  }, [gigId]);
  const payroll = useMemo(() => {
    if (!bundle) return null;
    try {
      return computePayroll(toPayrollInput(bundle));
    } catch {
      return null;
    }
  }, [bundle]);
  return { bundle, payroll };
}

export function useLedger(): LedgerEntry[] | undefined {
  return useLiveQuery(() => db.ledger_transactions.toArray().then((rows) => rows.filter((r) => r.band_id === bandId())), [bandId()]);
}

export function useBalances(): { byMember: Map<string, Balance>; bandFundPaise: number } | undefined {
  const ledger = useLedger();
  return useMemo(() => (ledger ? { byMember: balancesByMember(ledger), bandFundPaise: bandFundBalance(ledger) } : undefined), [ledger]);
}

export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(() => getSyncEngine()?.getStatus() ?? null);
  useEffect(() => {
    const e = getSyncEngine();
    if (!e) return;
    return e.subscribe(setStatus);
  }, []);
  return status;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Past venues for route autocomplete. */
export function useRouteSuggestions(): string[] {
  return (
    useLiveQuery(async () => {
      const gigs = await db.gigs.where('band_id').equals(bandId()).toArray();
      const counts = new Map<string, number>();
      for (const g of gigs) for (const p of [g.route_from, g.route_to]) if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
      return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p).slice(0, 30);
    }, [bandId()]) ?? []
  );
}

/** All members (incl. archived + guests) by id — for names on historic rows. */
export function useMemberMap(): Map<string, Member> | undefined {
  const rows = useLiveQuery(() => db.members.where('band_id').equals(bandId()).toArray(), [bandId()]);
  return useMemo(() => (rows ? new Map(rows.map((m) => [m.id, m])) : undefined), [rows]);
}

export interface SettlementData {
  /** latest settlement per gig */
  latestByGig: Map<string, GigSettlement>;
  /** lines of those latest settlements */
  lines: GigSettlementLine[];
}

export function useSettlements(): SettlementData | undefined {
  return useLiveQuery(async () => {
    const all = (await db.gig_settlements.toArray()).filter((s) => s.band_id === bandId());
    const latestByGig = new Map<string, GigSettlement>();
    for (const s of all) {
      const cur = latestByGig.get(s.gig_id);
      if (!cur || s.revision > cur.revision) latestByGig.set(s.gig_id, s);
    }
    const ids = [...latestByGig.values()].map((s) => s.id);
    const lines = ids.length ? await db.gig_settlement_lines.where('settlement_id').anyOf(ids).toArray() : [];
    return { latestByGig, lines };
  }, [bandId()]);
}

export function useAuditLogs(limit = 30): AuditLog[] | undefined {
  return useLiveQuery(async () => {
    const rows = (await db.audit_logs.toArray()).filter((r) => r.band_id === bandId());
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }, [bandId(), limit]);
}

export function usePersisted(): boolean | undefined {
  return useLiveQuery(async () => (await db.meta.get('persisted'))?.value as boolean | undefined, []);
}
