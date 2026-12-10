import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build script without types
import { bundle } from '../../scripts/bundle-migrations.mjs';

describe('run_all_migrations.sql', () => {
  it('is up to date with supabase/migrations (run `npm run sql:bundle` after changing a migration)', () => {
    const onDisk = readFileSync(join(__dirname, '..', 'run_all_migrations.sql'), 'utf8').replace(/\r\n/g, '\n');
    expect(onDisk).toBe(bundle());
  });

  it('runs cleanly in one go, twice, followed by the owner seed', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create schema if not exists auth;
        create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
        create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
          if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
          if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin nologin; end if;
        end $$;`);
      const sql = readFileSync(join(__dirname, '..', 'run_all_migrations.sql'), 'utf8');
      await db.exec(sql);
      await db.exec(sql);
      await db.exec(readFileSync(join(__dirname, '..', 'seed_owner.sql'), 'utf8'));
      const r = await db.query<{ email: string }>(`select email from public.allowed_operators where revoked_at is null`);
      expect(r.rows.map((x) => x.email)).toEqual(['ganjishubhams@gmail.com']);
    } finally {
      await db.close();
    }
  });
});
