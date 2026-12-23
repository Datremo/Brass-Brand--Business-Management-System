/**
 * Offline-first sync: outbox → Supabase (push), Supabase → Dexie (pull by row_version cursor).
 * Realtime is only a "something changed" poke; data always flows through the cursor, so a dropped
 * websocket can never lose an update. Single-flight; flushes on write, online, visibility and timer.
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { db, getMeta, pkOf, setMeta } from './db';
import { hlc } from './session';
import type { AttentionItem, OutboxItem, SyncedTable } from './types';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
  attention: AttentionItem[];
}

/**
 * Pulled in two waves; the tables of a wave download at the same time. `gigs` MUST come in an earlier
 * wave than its children: finalize sends the gig's content_version, so that version may be older than
 * the marks and amounts we hold (the server then refuses, safely) but never newer.
 */
export const PULL_WAVES: SyncedTable[][] = [
  ['bands', 'allowed_operators', 'instruments', 'ceremony_types', 'members', 'gigs'],
  ['gig_sessions', 'gig_roster_assignments', 'session_attendance_logs', 'gig_financials', 'gig_settlements', 'gig_settlement_lines', 'ledger_transactions', 'audit_logs'],
];

const PAGE = 1000;
// Re-read a window behind the cursor on EVERY pull: row_version is taken when a row is written, but two
// phones' transactions can commit in the other order, so a lower number may appear after a higher one.
// Rows we already have are skipped in apply(), so the overlap never re-renders a screen.
const OVERLAP = 500;
const BATCH = 200;

interface PgError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

/** Permanent = the server understood and refused (RLS, check, locked gig). Transient = network/5xx. */
export function isPermanent(err: PgError | null | undefined): boolean {
  if (!err) return false;
  if (err.code && /^[0-9A-Z]{5}$/.test(err.code) && !err.code.startsWith('08') && !err.code.startsWith('57') && !err.code.startsWith('53')) return true;
  if (err.code && /^PGRST/.test(err.code)) return true;
  if (typeof err.status === 'number' && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) return true;
  return false;
}

export function friendlyError(err: PgError | null | undefined): string {
  const m = `${err?.message ?? ''} ${err?.details ?? ''}`;
  if (/GIG_LOCKED/.test(m)) return 'GIG_LOCKED';
  if (/OWNER_ONLY/.test(m)) return 'OWNER_ONLY';
  if (/row-level security|42501|permission denied/i.test(m)) return 'NOT_ALLOWED';
  return (err?.message ?? 'UNKNOWN').slice(0, 200);
}

export class SyncEngine {
  private status: SyncStatus = { state: 'idle', pending: 0, lastSyncAt: null, lastError: null, attention: [] };
  private listeners = new Set<(s: SyncStatus) => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private debounce: ReturnType<typeof setTimeout> | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private channel: RealtimeChannel | null = null;
  private backoffMs = 0;
  private disposers: (() => void)[] = [];

  constructor(private readonly supabase: SupabaseClient) {}

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  private set(p: Partial<SyncStatus>) {
    this.status = { ...this.status, ...p };
    for (const l of this.listeners) l(this.status);
  }

  async start(): Promise<void> {
    this.set({
      lastSyncAt: await getMeta<string | null>('lastSyncAt', null),
      attention: await getMeta<AttentionItem[]>('attention', []),
      pending: await db.outbox.count(),
    });
    const onOnline = () => this.request(0);
    const onOffline = () => this.set({ state: 'offline' });
    const onVisible = () => {
      if (document.visibilityState === 'visible') this.request(0);
      else void this.flushOnHide();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    this.disposers.push(
      () => window.removeEventListener('online', onOnline),
      () => window.removeEventListener('offline', onOffline),
      () => document.removeEventListener('visibilitychange', onVisible),
    );
    this.timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.request(0);
    }, 30_000);
    this.channel = this.supabase
      .channel('koli-band-sync')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => this.request(400))
      .subscribe();
    this.request(0);
  }

  stop(): void {
    clearInterval(this.timer);
    clearTimeout(this.debounce);
    for (const d of this.disposers) d();
    this.disposers = [];
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
  }

  /** Debounced sync request (300 ms after a local write by default). */
  request(delay = 300): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), delay);
    void db.outbox.count().then((pending) => this.set({ pending }));
  }

  async syncNow(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.request(50);
      }
    });
    return this.running;
  }

  private async run(): Promise<void> {
    if (!navigator.onLine) {
      this.set({ state: 'offline', pending: await db.outbox.count() });
      return;
    }
    this.set({ state: 'syncing' });
    try {
      await this.push();
      await this.pull();
      const now = new Date().toISOString();
      await setMeta('lastSyncAt', now);
      this.backoffMs = 0;
      this.set({ state: 'synced', lastSyncAt: now, lastError: null, pending: await db.outbox.count() });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.backoffMs = Math.min(300_000, this.backoffMs ? this.backoffMs * 2 : 5_000);
      this.set({ state: navigator.onLine ? 'error' : 'offline', lastError: msg, pending: await db.outbox.count() });
      clearTimeout(this.debounce);
      this.debounce = setTimeout(() => void this.syncNow(), this.backoffMs);
    }
  }

  /** Push the outbox in order. Consecutive inserts into the same table are sent as one request. */
  async push(): Promise<void> {
    for (;;) {
      const items = await db.outbox.orderBy('seq').limit(BATCH).toArray();
      if (!items.length) return;
      const first = items[0]!;
      let group: OutboxItem[] = [first];
      if (first.op === 'insert') {
        group = [];
        for (const it of items) {
          if (it.op !== 'insert' || it.table !== first.table) break;
          group.push(it);
        }
      }
      const err = await this.send(first.table, group);
      if (!err) {
        await db.outbox.bulkDelete(group.map((g) => g.seq!));
        continue;
      }
      if (!isPermanent(err)) throw new Error(err.message ?? 'Network error');
      if (group.length > 1) {
        // isolate the bad row: retry one by one
        for (const g of group) {
          const e1 = await this.send(g.table, [g]);
          if (!e1) await db.outbox.delete(g.seq!);
          else if (isPermanent(e1)) await this.reject(g, e1);
          else throw new Error(e1.message ?? 'Network error');
        }
      } else {
        await this.reject(first, err);
      }
    }
  }

  private async send(table: SyncedTable, group: OutboxItem[]): Promise<PgError | null> {
    const pk = pkOf(table);
    if (group[0]!.op === 'insert') {
      const { error } = await this.supabase.from(table).upsert(group.map((g) => stripLocal(g.payload)), { onConflict: pk, ignoreDuplicates: true });
      return error;
    }
    const g = group[0]!;
    const { fields, field_hlc } = g.payload as { fields: Record<string, unknown>; field_hlc: Record<string, string> };
    const { error } = await this.supabase.from(table).update({ ...fields, field_hlc }).eq(pk, g.row_id);
    return error;
  }

  /** The server refused a change permanently: park it for the operator and restore server truth. */
  private async reject(item: OutboxItem, err: PgError): Promise<void> {
    const attention: AttentionItem[] = [
      ...(await getMeta<AttentionItem[]>('attention', [])),
      { id: `${item.seq}`, table: item.table, op: item.op, row_id: item.row_id, message: friendlyError(err), at: new Date().toISOString() },
    ].slice(-50);
    await setMeta('attention', attention);
    await db.outbox.delete(item.seq!);
    const pk = pkOf(item.table);
    const { data } = await this.supabase.from(item.table).select('*').eq(pk, item.row_id).maybeSingle();
    if (data) await db.table(item.table).put(data);
    else if (item.op === 'insert') await db.table(item.table).delete(item.row_id);
    this.set({ attention });
  }

  async dismissAttention(): Promise<void> {
    await setMeta('attention', []);
    this.set({ attention: [] });
  }

  async pull(): Promise<void> {
    for (const wave of PULL_WAVES) await Promise.all(wave.map((table) => this.pullTable(table)));
  }

  private async pullTable(table: SyncedTable): Promise<void> {
    const start = await getMeta<number>(`cursor:${table}`, 0);
    let cursor = Math.max(0, start - OVERLAP);
    for (;;) {
      const { data, error } = await this.supabase.from(table).select('*').gt('row_version', cursor).order('row_version', { ascending: true }).limit(PAGE);
      if (error) throw new Error(`${table}: ${error.message}`);
      if (!data?.length) break;
      await this.apply(table, data as Record<string, unknown>[]);
      cursor = Number((data[data.length - 1] as { row_version: number }).row_version);
      if (cursor > start) await setMeta(`cursor:${table}`, cursor);
      if (data.length < PAGE) break;
    }
  }

  /** Apply server rows; rows with pending local patches keep those fields on top (rebase). */
  private async apply(table: SyncedTable, rows: Record<string, unknown>[]): Promise<void> {
    const pk = pkOf(table);
    const have = await db.table(table).bulkGet(rows.map((r) => String(r[pk])));
    rows = rows.filter((r, i) => (have[i] as { row_version?: number } | undefined)?.row_version !== r.row_version);
    if (!rows.length) return;
    await db.transaction('rw', [db.table(table), db.outbox], async () => {
      for (const row of rows) {
        const id = String(row[pk]);
        const pending = await db.outbox.where('[table+row_id]').equals([table, id]).toArray();
        let next = row;
        if (pending.length) {
          const patchFields = pending.filter((p) => p.op === 'patch').reduce<Record<string, unknown>>((acc, p) => ({ ...acc, ...(p.payload.fields as Record<string, unknown>) }), {});
          next = { ...row, ...patchFields };
        }
        await db.table(table).put(next);
        if (typeof row.hlc === 'string') hlc.receive(row.hlc);
        const fh = row.field_hlc as Record<string, string> | undefined;
        if (fh) for (const v of Object.values(fh)) hlc.receive(v);
      }
    });
  }

  /** Best-effort flush when the app goes to the background. */
  private async flushOnHide(): Promise<void> {
    if (!navigator.onLine || (await db.outbox.count()) === 0) return;
    try {
      await this.push();
    } catch {
      /* retried on next visibility/online event */
    }
  }

  /** Used before finalize: push everything and pull fresh. Throws when offline or anything is stuck. */
  async flushAndPull(): Promise<void> {
    if (!navigator.onLine) throw new Error('OFFLINE');
    await this.syncNow();
    await this.push();
    await this.pull();
    if ((await db.outbox.count()) > 0) throw new Error('PENDING_CHANGES');
  }
}

function stripLocal(row: Record<string, unknown>): Record<string, unknown> {
  const { row_version: _rv, updated_by_email: _ub, ...rest } = row;
  void _rv;
  void _ub;
  return rest;
}
