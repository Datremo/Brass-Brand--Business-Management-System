/** Pulling from the server: late commits are not missed, unchanged rows are not rewritten, orders load before their marks. */
import 'fake-indexeddb/auto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getMeta } from '../db';
import { PULL_WAVES, SyncEngine } from '../sync';

type Row = Record<string, unknown> & { id: string; row_version: number };
let server: Record<string, Row[]> = {};
let log: string[] = [];

const supabase = {
  from: (table: string) => {
    let after = 0;
    const q = {
      select: () => q,
      gt: (_c: string, v: number) => ((after = v), q),
      order: () => q,
      limit: async (n: number) => {
        log.push(`start ${table}`);
        await new Promise((r) => setTimeout(r, 2));
        log.push(`end ${table}`);
        return { data: (server[table] ?? []).filter((r) => r.row_version > after).sort((a, b) => a.row_version - b.row_version).slice(0, n), error: null };
      },
    };
    return q;
  },
} as unknown as SupabaseClient;

beforeEach(async () => {
  server = {};
  log = [];
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('sync pull', () => {
  it('picks up a row that committed late with a lower version', async () => {
    const e = new SyncEngine(supabase);
    server.members = [{ id: 'b', row_version: 1001 }];
    await e.pull();
    server.members.push({ id: 'a', row_version: 1000 }); // another phone's slower transaction
    await e.pull();
    expect((await db.members.toArray()).map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('does not rewrite rows it already has, and applies newer versions', async () => {
    const e = new SyncEngine(supabase);
    server.members = [{ id: 'a', row_version: 5, nickname: 'x' }];
    await e.pull();
    const put = vi.spyOn(db.members, 'put');
    await e.pull();
    expect(put).not.toHaveBeenCalled();
    server.members = [{ id: 'a', row_version: 6, nickname: 'y' }];
    await e.pull();
    expect((await db.members.get('a'))?.nickname).toBe('y');
  });

  it('keeps an unsent local change on top of the server row', async () => {
    const e = new SyncEngine(supabase);
    await db.outbox.add({ table: 'members', op: 'patch', row_id: 'a', payload: { fields: { nickname: 'mine' }, field_hlc: {} }, created_at: '', attempts: 0, last_error: null });
    server.members = [{ id: 'a', row_version: 7, nickname: 'theirs' }];
    await e.pull();
    expect((await db.members.get('a'))?.nickname).toBe('mine');
  });

  it('finishes reading orders before it starts reading their marks and money', async () => {
    await new SyncEngine(supabase).pull();
    const endGigs = log.indexOf('end gigs');
    for (const t of PULL_WAVES[1]!) expect(log.indexOf(`start ${t}`)).toBeGreaterThan(endGigs);
    expect(PULL_WAVES.flat()).toHaveLength(14);
  });

  it('downloads more than one page', async () => {
    server.members = Array.from({ length: 1500 }, (_, i) => ({ id: `m${i}`, row_version: i + 1 }));
    await new SyncEngine(supabase).pull();
    expect(await db.members.count()).toBe(1500);
    expect(await getMeta('cursor:members', 0)).toBe(1500);
  });
});
