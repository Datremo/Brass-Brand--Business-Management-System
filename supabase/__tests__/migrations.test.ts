/**
 * Runs the real migrations inside PGlite (Postgres compiled to WASM) with small stubs for the
 * Supabase-provided pieces (auth.jwt(), roles; no default table grants), then exercises the security model end to end:
 * allowlist RLS, owner-only rules, no deletes, append-only ledger, LWW merge, finalize/reopen.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS = join(__dirname, '..', 'migrations');

const SUPABASE_STUBS = `
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin nologin; end if;
end $$;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
-- No default table privileges: newer Supabase projects don't auto-grant tables to anon/authenticated,
-- so the migrations must grant everything they need explicitly (migration 10).
`;

let db: PGlite;
let bandId: string;

const OWNER = 'owner@koli.band';
const MANAGER = 'manager@koli.band';
const STRANGER = 'stranger@example.com';

async function asUser(email: string | null) {
  if (email === null) {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
    return;
  }
  await db.exec(`reset role;`);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ email, role: 'authenticated' })]);
  await db.exec(`set role authenticated;`);
}

async function asAnon() {
  await db.exec(`reset role; select set_config('request.jwt.claims', '{"role":"anon"}', false); set role anon;`);
}

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  return r.rows[0] as T;
}

async function rejects(sql: string, params: unknown[], pattern: RegExp) {
  await expect(db.query(sql, params)).rejects.toThrow(pattern);
}

function hlc(ms: number, device = 'dev-a') {
  return `${String(ms).padStart(15, '0')}:0000:${device}`;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  // Apply twice: migrations must be idempotent.
  for (let pass = 0; pass < 2; pass++) {
    for (const f of files) await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  }
  await asUser(null);
  bandId = (await one<{ id: string }>(`select public.bootstrap_band($1) as id`, [OWNER])).id;
});

describe('supabase migrations', () => {
  const ids = {
    instrument: crypto.randomUUID(),
    core1: crypto.randomUUID(),
    core2: crypto.randomUUID(),
    guest: crypto.randomUUID(),
    gig: crypto.randomUUID(),
    s1: crypto.randomUUID(),
    s2: crypto.randomUUID(),
    a1: crypto.randomUUID(),
    a2: crypto.randomUUID(),
  };

  it('bootstrap is idempotent and creates exactly one admin', async () => {
    await asUser(null);
    const again = await one<{ id: string }>(`select public.bootstrap_band($1) as id`, [OWNER]);
    expect(again.id).toBe(bandId);
    const ops = await one<{ n: number }>(`select count(*)::int as n from public.allowed_operators where band_id = $1`, [bandId]);
    expect(ops.n).toBe(1);
    const role = await one<{ role: string }>(`select role from public.allowed_operators where band_id = $1`, [bandId]);
    expect(role.role).toBe('admin');
  });

  it('auth hook admits allowlisted emails only', async () => {
    await asUser(null);
    const ok = await one<{ r: unknown }>(`select public.hook_before_user_created($1::jsonb) as r`, [
      JSON.stringify({ user: { email: OWNER.toUpperCase() } }),
    ]);
    expect(ok.r).toEqual({});
    const no = await one<{ r: { error: { http_code: number } } }>(`select public.hook_before_user_created($1::jsonb) as r`, [
      JSON.stringify({ user: { email: STRANGER } }),
    ]);
    expect(no.r.error.http_code).toBe(403);
  });

  it('one role: any admin adds more admins (no cap); every row is stored as admin', async () => {
    await asUser(OWNER);
    await db.query(`insert into public.allowed_operators (band_id, email, role) values ($1, $2, 'manager')`, [bandId, MANAGER]);
    await asUser(MANAGER);
    await db.query(`insert into public.allowed_operators (band_id, email) values ($1, 'third@x.com'), ($1, 'fourth@x.com')`, [bandId]);
    const r = await one<{ n: number; roles: string }>(
      `select count(*)::int as n, string_agg(distinct role, ',') as roles from public.allowed_operators where band_id = $1 and revoked_at is null`,
      [bandId],
    );
    expect(r).toEqual({ n: 4, roles: 'admin' });
    await asUser(STRANGER);
    await rejects(`insert into public.allowed_operators (band_id, email) values ($1, 'evil@x.com')`, [bandId], /row-level security/);
  });

  it('admins remove other admins, never themselves, and the band keeps at least one', async () => {
    await asUser(MANAGER);
    await rejects(`update public.allowed_operators set revoked_at = now() where email = $1`, [MANAGER], /SELF_REVOKE/);
    await db.query(`update public.allowed_operators set revoked_at = now() where email = 'fourth@x.com'`);
    await asUser('third@x.com');
    await db.query(`update public.allowed_operators set revoked_at = now() where email = $1`, [MANAGER]);
    await asUser(OWNER);
    await db.query(`update public.allowed_operators set revoked_at = now() where email = 'third@x.com'`);
    await rejects(`update public.allowed_operators set revoked_at = now() where email = $1`, [OWNER], /SELF_REVOKE/);
    // Bring the second admin back for the rest of the suite.
    await db.query(`insert into public.allowed_operators (band_id, email) values ($1, $2)`, [bandId, MANAGER]);
  });

  it('any admin changes band settings and the sheet-language preset; bad presets are refused', async () => {
    await asUser(MANAGER);
    const r = await db.query(`update public.bands set season_start_month = 10, register_prefs = $3::jsonb, field_hlc = $2 where id = $1`, [
      bandId,
      JSON.stringify({ season_start_month: hlc(1), register_prefs: hlc(1) }),
      JSON.stringify({ instruments: 'en' }),
    ]);
    expect(r.affectedRows).toBe(1);
    const b = await one<{ m: number; p: unknown }>(`select season_start_month as m, register_prefs as p from public.bands where id = $1`, [bandId]);
    expect(b).toEqual({ m: 10, p: { instruments: 'en' } });
    await rejects(`update public.bands set register_prefs = $3::jsonb, field_hlc = $2 where id = $1`, [
      bandId, JSON.stringify({ register_prefs: hlc(2) }), JSON.stringify({ instruments: 'fr' }),
    ], /bands_register_prefs_shape/);
  });

  it('roster: every admin adds core members and guests and sets share weight', async () => {
    await asUser(OWNER);
    await db.query(`insert into public.instruments (id, band_id, code, name_mr, name_en) values ($1, $2, 'trumpet', 'ट्रम्पेट', 'Trumpet')`, [ids.instrument, bandId]);
    await db.query(`insert into public.members (id, band_id, display_name_mr, instrument_id) values ($1, $3, 'अमित कोळी', $2), ($4, $3, 'अक्षय कोळी', $2)`, [
      ids.core1, ids.instrument, bandId, ids.core2,
    ]);
    await asUser(MANAGER);
    await db.query(`insert into public.members (id, band_id, member_type, display_name_mr, instrument_id, share_weight) values ($1, $2, 'guest', 'रवी', $3, 2.5)`, [
      ids.guest, bandId, ids.instrument,
    ]);
    const g = await one<{ w: string }>(`select share_weight::text as w from public.members where id = $1`, [ids.guest]);
    expect(g.w).toBe('2.500');
    await db.query(`update public.members set share_weight = 1.5, field_hlc = $2 where id = $1`, [ids.core1, JSON.stringify({ share_weight: hlc(5) })]);
    await db.query(`update public.members set share_weight = 1, field_hlc = $2 where id = $1`, [ids.core1, JSON.stringify({ share_weight: hlc(6) })]);
    await asUser(STRANGER);
    const r = await db.query(`update public.members set share_weight = 3, field_hlc = $2 where id = $1`, [ids.core1, JSON.stringify({ share_weight: hlc(7) })]);
    expect(r.affectedRows ?? 0).toBe(0);
  });

  it('strangers and anon see nothing; anon can read only the health view', async () => {
    await asUser(STRANGER);
    const r = await db.query(`select * from public.members`);
    expect(r.rows.length).toBe(0);
    await asAnon();
    await rejects(`select * from public.bands`, [], /permission denied/);
    const h = await one<{ ok: boolean }>(`select ok from public.health_check`);
    expect(h.ok).toBe(true);
  });

  it('the public website shows only what was published, and nothing until it is switched on', async () => {
    const page = async () => (await one<{ p: Record<string, unknown> | null }>(`select public.public_band_page() as p`)).p;
    const save = async (promo: object, t: number) => {
      await asUser(OWNER);
      await db.query(`update public.bands set promo = $2, field_hlc = $3 where id = $1`, [bandId, JSON.stringify(promo), JSON.stringify({ promo: hlc(t) })]);
    };
    await asAnon();
    expect(await page()).toBeNull();

    await asUser(OWNER);
    await db.query(`update public.members set phone = '9000000001', field_hlc = $2 where id = $1`, [ids.core1, JSON.stringify({ phone: hlc(9_000) })]);
    await save({ published: true, show_members: true, phone: '9812345678', tagline_mr: 'वरात' }, 9_001);
    await asAnon();
    const p = (await page())!;
    expect(Object.keys(p).sort()).toEqual(['instruments', 'member_count', 'name_en', 'name_mr', 'programs', 'promo']);
    expect(p.promo).toEqual({ show_members: true, phone: '9812345678', tagline_mr: 'वरात' });
    const names = (p.instruments as { members: object[] }[]).flatMap((i) => i.members);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(Object.keys(n).sort()).toEqual(['en', 'mr']);
    expect(JSON.stringify(p)).not.toContain('9000000001'); // a musician's own number never leaves
    expect(JSON.stringify(p)).not.toContain('@');
    await rejects(`select promo from public.bands`, [], /permission denied/);

    await save({ published: true, show_members: false }, 9_002);
    await asAnon();
    expect(((await page())!.instruments as { members: object[] }[]).flatMap((i) => i.members)).toEqual([]);

    await asUser(OWNER);
    for (const bad of [{ instagram: 'javascript:alert(1)' }, { secret: 'x' }, { published: 'yes' }])
      await rejects(`update public.bands set promo = $2, field_hlc = $3 where id = $1`, [bandId, JSON.stringify(bad), JSON.stringify({ promo: hlc(9_003) })], /bands_promo_shape/);
    await save({ published: false }, 9_004);
    await asAnon();
    expect(await page()).toBeNull();
  });

  it('website leads: visitors can add one and read nothing, admins read counts and cannot invent any', async () => {
    const save = async (promo: object, t: number) => {
      await asUser(OWNER);
      await db.query(`update public.bands set promo = $2, field_hlc = $3 where id = $1`, [bandId, JSON.stringify(promo), JSON.stringify({ promo: hlc(t) })]);
    };
    const add = `select public.log_band_lead($1, $2)`;
    const stats = async () => (await one<{ s: Record<string, unknown> }>(`select public.band_lead_stats($1, $2) as s`, ['2000-01-01', '2100-01-01'])).s;
    await asUser(OWNER);
    await db.query(`insert into public.ceremony_types (band_id, label_mr) values ($1, 'लीड-हळद')`, [bandId]);
    await asAnon();
    await db.query(add, ['form', ['लीड-हळद']]); // the website is off: ignored
    await save({ published: true }, 9_100);
    await asAnon();
    await db.query(add, ['form', ['लीड-हळद', 'लीड-हळद', '<script>']]);
    await db.query(add, ['call', null]);
    await rejects(add, ['spam', []], /BAD_LEAD/);
    await rejects(`select * from public.band_leads`, [], /permission denied/);
    await rejects(`insert into public.band_leads (band_id, kind) values ($1, 'form')`, [bandId], /permission denied/);
    await rejects(`select public.band_lead_stats()`, [], /permission denied/);
    await asUser(OWNER);
    expect(await stats()).toEqual({ form: 1, whatsapp: 0, call: 1, programs: [{ mr: 'लीड-हळद', n: 1 }] });
    await rejects(`insert into public.band_leads (band_id, kind) values ($1, 'form')`, [bandId], /permission denied/);
    await rejects(`delete from public.band_leads`, [], /permission denied/);
    await asUser(STRANGER);
    expect(await stats()).toEqual({ form: 0, whatsapp: 0, call: 0, programs: [] });
    await asUser(null);
    await db.query(`insert into public.band_leads (band_id, kind) select $1, 'form' from generate_series(1, 498)`, [bandId]);
    await asAnon();
    await db.query(add, ['call', []]); // over the daily limit: dropped quietly
    await asUser(OWNER);
    expect(await stats()).toMatchObject({ form: 499, call: 1 });
    await save({ published: false }, 9_101);
  });

  it('a second admin runs a gig: sessions, seats, money box, roll call', async () => {
    await asUser(MANAGER);
    await db.query(`insert into public.gigs (id, band_id, gig_date, route_from, route_to, status, revision) values ($1, $2, '2026-12-12', 'अलिबाग', 'पेण', 'finalized', 9)`, [ids.gig, bandId]);
    const g = await one<{ status: string; revision: number }>(`select status, revision from public.gigs where id = $1`, [ids.gig]);
    expect(g).toEqual({ status: 'draft', revision: 0 }); // clients cannot forge status
    await db.query(`insert into public.gig_financials (gig_id, band_id, total_call_paise, tips_other_paise, bus_fare_paise, other_expense_paise) values ($1, $2, 1000000, 0, 0, 0)`, [ids.gig, bandId]);
    await db.query(`insert into public.gig_sessions (id, band_id, gig_id, label_mr, sort_order) values ($1, $3, $4, 'हळद', 0), ($2, $3, $4, 'वरात', 1)`, [ids.s1, ids.s2, bandId, ids.gig]);
    await db.query(
      `insert into public.gig_roster_assignments (id, band_id, gig_id, member_id, sr_no, name_snapshot, share_weight) values ($1, $3, $4, $5, 1, 'अमित', 1), ($2, $3, $4, $6, 2, 'अक्षय', 1)`,
      [ids.a1, ids.a2, bandId, ids.gig, ids.core1, ids.core2],
    );
    for (const [s, a] of [[ids.s1, ids.a1], [ids.s2, ids.a1], [ids.s1, ids.a2], [ids.s2, ids.a2]]) {
      await db.query(`insert into public.session_attendance_logs (id, band_id, gig_id, session_id, assignment_id, status, hlc, device_id) values (gen_random_uuid(), $1, $2, $3, $4, 'present', $5, 'dev-a')`, [
        bandId, ids.gig, s, a, hlc(10),
      ]);
    }
  });

  it('nothing can be deleted', async () => {
    await asUser(OWNER);
    await rejects(`delete from public.gigs where id = $1`, [ids.gig], /permission denied/);
    await rejects(`delete from public.members where id = $1`, [ids.core1], /permission denied/);
    await asUser(null);
    await rejects(`delete from public.members where id = $1`, [ids.core1], /DELETE_FORBIDDEN/);
  });

  it('per-field last-writer-wins keeps the newer value and audits the loser', async () => {
    await asUser(MANAGER);
    await db.query(`update public.gig_financials set tips_other_paise = 200000, field_hlc = $2 where gig_id = $1`, [ids.gig, JSON.stringify({ tips_other_paise: hlc(500, 'dev-b') })]);
    await db.query(`update public.gig_financials set tips_other_paise = 999900, field_hlc = $2 where gig_id = $1`, [ids.gig, JSON.stringify({ tips_other_paise: hlc(400, 'dev-a') })]);
    await db.query(`update public.gig_financials set bus_fare_paise = 50000, field_hlc = $2 where gig_id = $1`, [ids.gig, JSON.stringify({ bus_fare_paise: hlc(300, 'dev-a') })]);
    const f = await one<{ tips: string; bus: string }>(`select tips_other_paise::text as tips, bus_fare_paise::text as bus from public.gig_financials where gig_id = $1`, [ids.gig]);
    expect(f).toEqual({ tips: '200000', bus: '50000' });
    const a = await one<{ n: number }>(`select count(*)::int as n from public.audit_logs where action = 'lww_overwrite'`);
    expect(a.n).toBe(1);
  });

  function settlement(net: number, a1: number, a2: number, band: number) {
    return JSON.stringify({
      net_pool_paise: net,
      engine_version: 'test',
      lines: [
        { line_kind: 'member', assignment_id: ids.a1, amount_paise: a1, attendance_num: 2, attendance_den: 2, units: 2000 },
        { line_kind: 'member', assignment_id: ids.a2, amount_paise: a2, attendance_num: 2, attendance_den: 2, units: 2000 },
        { line_kind: 'band_fund', amount_paise: band, attendance_num: 1, attendance_den: 1, units: 4000 },
      ],
    });
  }

  it('finalize refuses stale inputs and unbalanced settlements, then posts credits', async () => {
    await asUser(MANAGER);
    const { cv } = await one<{ cv: string }>(`select content_version::text as cv from public.gigs where id = $1`, [ids.gig]);
    // net = 10,000 + 2,000 − 500 = 11,500 rupees
    await rejects(`select public.finalize_gig($1, $2, $3::jsonb)`, [ids.gig, Number(cv) - 1, settlement(1150000, 287500, 287500, 575000)], /STALE_GIG/);
    await rejects(`select public.finalize_gig($1, $2, $3::jsonb)`, [ids.gig, Number(cv), settlement(1150000, 287500, 287500, 575100)], /SUM_MISMATCH/);
    const r = await one<{ r: { revision: number } }>(`select public.finalize_gig($1, $2, $3::jsonb) as r`, [ids.gig, Number(cv), settlement(1150000, 287500, 287500, 575000)]);
    expect(r.r.revision).toBe(1);
    const bal = await one<{ net: string }>(`select net_paise::text as net from public.member_balances where member_id = $1`, [ids.core1]);
    expect(bal.net).toBe('287500');
  });

  it('a finalized gig is frozen; strangers cannot reopen; system entries cannot be forged', async () => {
    await asUser(MANAGER);
    await rejects(`insert into public.session_attendance_logs (band_id, gig_id, session_id, assignment_id, status, hlc, device_id) values ($1, $2, $3, $4, 'absent', $5, 'dev-b')`, [
      bandId, ids.gig, ids.s1, ids.a1, hlc(999),
    ], /GIG_LOCKED/);
    await asUser(STRANGER);
    await rejects(`select public.reopen_gig($1, 'tips wrong')`, [ids.gig], /OWNER_ONLY|not found|GIG/i);
    await asUser(MANAGER);
    await rejects(`insert into public.ledger_transactions (band_id, account, member_id, txn_type, amount_paise) values ($1, 'member', $2, 'gig_credit', 100)`, [bandId, ids.core1], /SYSTEM_ONLY/);
    await db.query(`insert into public.ledger_transactions (band_id, account, member_id, txn_type, amount_paise, method) values ($1, 'member', $2, 'payout', -287500, 'cash')`, [bandId, ids.core1]);
    await rejects(`update public.ledger_transactions set amount_paise = 1 where member_id = $1`, [ids.core1], /permission denied/);
    const p = await one<{ e: string }>(`select created_by_email as e from public.ledger_transactions where txn_type = 'payout'`);
    expect(p.e).toBe(MANAGER);
  });

  it('an admin reopens with a reason; re-finalize reverses and reposts; overpayment becomes "owes band"', async () => {
    await asUser(OWNER);
    await rejects(`select public.reopen_gig($1, '')`, [ids.gig], /REASON_REQUIRED/);
    await db.query(`select public.reopen_gig($1, 'Tips were entered too high')`, [ids.gig]);
    await asUser(MANAGER);
    await db.query(`update public.gig_financials set tips_other_paise = 120000, field_hlc = $2 where gig_id = $1`, [ids.gig, JSON.stringify({ tips_other_paise: hlc(900) })]);
    const { cv } = await one<{ cv: string }>(`select content_version::text as cv from public.gigs where id = $1`, [ids.gig]);
    // net = 10,000 + 1,200 − 500 = 10,700 → 2,675 / 2,675 / 5,350
    const r = await one<{ r: { revision: number } }>(`select public.finalize_gig($1, $2, $3::jsonb) as r`, [ids.gig, Number(cv), settlement(1070000, 267500, 267500, 535000)]);
    expect(r.r.revision).toBe(2);
    const bal = await one<{ net: string }>(`select net_paise::text as net from public.member_balances where member_id = $1`, [ids.core1]);
    expect(bal.net).toBe('-20000'); // paid 2,875 against 2,675 earned → owes band ₹200
    const rev = await one<{ n: number }>(`select count(*)::int as n from public.ledger_transactions where txn_type in ('gig_credit_reversal','band_fund_reversal')`);
    expect(rev.n).toBe(3);
    const s = await one<{ reason: string }>(`select reopen_reason as reason from public.gig_settlements where revision = 2`);
    expect(s.reason).toBe('Tips were entered too high');
  });

  it('manual order: money left over needs the flag, more than the net pool is always refused', async () => {
    await asUser(OWNER);
    await db.query(`select public.reopen_gig($1, 'type the amounts by hand')`, [ids.gig]);
    await asUser(MANAGER);
    const cvNow = async () => Number((await one<{ cv: string }>(`select content_version::text as cv from public.gigs where id = $1`, [ids.gig])).cv);
    const call = `select public.finalize_gig($1, $2, $3::jsonb) as r`;
    const body = (a1: number, flag: boolean) => JSON.stringify({ ...JSON.parse(settlement(1070000, a1, 267500, 535000)), allow_mismatch: flag });
    // Automatic order: the flag alone changes nothing.
    await rejects(call, [ids.gig, await cvNow(), body(200000, true)], /SUM_MISMATCH/);
    await db.query(`update public.gigs set manual_amounts = true, manual_band1_paise = 100000, field_hlc = $2 where id = $1`, [
      ids.gig, JSON.stringify({ manual_amounts: hlc(1000), manual_band1_paise: hlc(1000) }),
    ]);
    const g = await one<{ m: boolean; b: string }>(`select manual_amounts as m, manual_band1_paise::text as b from public.gigs where id = $1`, [ids.gig]);
    expect(g).toEqual({ m: true, b: '100000' });
    await rejects(`update public.gigs set manual_fund_paise = -1, field_hlc = $2 where id = $1`, [ids.gig, JSON.stringify({ manual_fund_paise: hlc(1001) })], /gigs_manual_nonneg/);
    await rejects(call, [ids.gig, await cvNow(), body(200000, false)], /SUM_MISMATCH/);
    await rejects(call, [ids.gig, await cvNow(), body(267600, true)], /SUM_MISMATCH/); // one rupee too much
    await db.query(call, [ids.gig, await cvNow(), body(200000, true)]);
    const s = await one<{ d: string; m: boolean }>(`select mismatch_paise::text as d, manual_amounts as m from public.gig_settlements where gig_id = $1 and revision = 3`, [ids.gig]);
    expect(s).toEqual({ d: '-67500', m: true });
    const a = await one<{ reason: string }>(`select reason from public.audit_logs where row_id = $1 and action = 'finalize' order by at desc limit 1`, [ids.gig]);
    expect(a.reason).toMatch(/did not add up/);
  });

  it('backup export is for admins only', async () => {
    await asUser(STRANGER);
    await rejects(`select public.export_backup()`, [], /NOT_ALLOWED/);
    await asUser(MANAGER);
    const b = await one<{ b: { format: string; members: unknown[] } }>(`select public.export_backup() as b`);
    expect(b.b.format).toBe('koli-band-backup/1');
    expect(b.b.members.length).toBe(3);
  });

  it('sign-up hook blocks every email that is not active on the allowlist', async () => {
    await asUser(null);
    const hook = async (email: string) =>
      (await one<{ r: { error?: { http_code: number; message: string } } }>(`select public.hook_block_unlisted_signups($1::jsonb) as r`, [JSON.stringify({ user: { email } })])).r;
    expect(await hook(`  ${OWNER.toUpperCase()} `)).toEqual({});
    expect(await hook(MANAGER)).toEqual({});
    const stranger = await hook(STRANGER);
    expect(stranger.error?.http_code).toBe(403);
    expect(stranger.error?.message).toMatch(/Access restricted/);
    // Revoked earlier in this suite: no new account for it either.
    expect((await hook('fourth@x.com')).error?.http_code).toBe(403);
    expect((await hook('')).error?.http_code).toBe(403);
    // Only Supabase Auth may call the hook.
    await asUser(STRANGER);
    await rejects(`select public.hook_block_unlisted_signups('{}'::jsonb)`, [], /permission denied/);
    await asAnon();
    await rejects(`select public.hook_block_unlisted_signups('{}'::jsonb)`, [], /permission denied/);
  });

  it('RLS is on for every public table and no policy is open to anon or everyone', async () => {
    await asUser(null);
    const off = await db.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(off.rows).toEqual([]);
    const open = await db.query(
      `select tablename, policyname from pg_policies where schemaname = 'public' and policyname <> 'auth_admin_read'
         and (roles && array['public','anon']::name[] or coalesce(qual,'') = 'true' or coalesce(with_check,'') = 'true')`,
    );
    expect(open.rows).toEqual([]);
  });

  it('nobody creates a band from the app, not even an admin', async () => {
    await asUser(STRANGER);
    await rejects(`insert into public.bands (name_mr, name_en) values ('x', 'x')`, [], /permission denied|row-level security/);
    await asUser(OWNER);
    await rejects(`insert into public.bands (name_mr, name_en) values ('x', 'x')`, [], /permission denied|row-level security/);
  });

  it('email case and spaces never matter', async () => {
    await asUser('  Owner@KOLI.band ');
    const r = await db.query(`select id from public.members where band_id = $1`, [bandId]);
    expect(r.rows.length).toBeGreaterThan(0);
    await db.query(`insert into public.allowed_operators (band_id, email) values ($1, '  New.Admin@Gmail.COM ')`, [bandId]);
    const row = await one<{ email: string }>(`select email from public.allowed_operators where email like 'new.admin%'`);
    expect(row.email).toBe('new.admin@gmail.com');
    await asUser('NEW.ADMIN@gmail.com');
    expect((await db.query(`select id from public.bands where id = $1`, [bandId])).rows.length).toBe(1);
  });

  it('seed_owner.sql seeds only the initial admin, lowercase, idempotently into the one band', async () => {
    await asUser(null);
    const seed = readFileSync(join(__dirname, '..', 'seed_owner.sql'), 'utf8');
    const emails = [...seed.matchAll(/lower\(trim\('([^']+)'\)\)/g)].map((m) => m[1]);
    expect(emails).toEqual(['ganjishubhams@gmail.com']);
    await db.exec(seed);
    await db.exec(seed);
    const r = await one<{ n: number; bands: number; band: string }>(
      `select count(*)::int as n, (select count(*)::int from public.bands) as bands, min(band_id::text) as band
         from public.allowed_operators where email = 'ganjishubhams@gmail.com' and revoked_at is null`,
    );
    expect(r).toEqual({ n: 1, bands: 1, band: bandId });
  });

  it('reset_test_data.sql refuses until confirmed, then wipes test data and keeps the admins', async () => {
    await asUser(null);
    const reset = readFileSync(join(__dirname, '..', 'reset_test_data.sql'), 'utf8');
    const before = await one<{ admins: number; gigs: number }>(
      `select (select count(*)::int from public.allowed_operators where revoked_at is null) as admins, (select count(*)::int from public.gigs) as gigs`,
    );
    expect(before.gigs).toBeGreaterThan(0);
    await expect(db.exec(reset)).rejects.toThrow(/nothing was changed/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.gigs`)).n).toBe(before.gigs);
    await db.exec(reset.replace("v_confirm text := 'no';", "v_confirm text := 'RESET';"));
    const after = await one<Record<string, number | string | null>>(
      `select (select count(*)::int from public.gigs) as gigs, (select count(*)::int from public.ledger_transactions) as ledger,
              (select count(*)::int from public.session_attendance_logs) as marks, (select count(*)::int from public.members) as members,
              (select count(*)::int from public.audit_logs) as audit, (select count(*)::int from public.bands) as bands,
              (select count(*)::int from public.allowed_operators where revoked_at is null) as admins,
              (select onboarded_at::text from public.bands limit 1) as onboarded`,
    );
    expect(after).toEqual({ gigs: 0, ledger: 0, marks: 0, members: 0, audit: 0, bands: 1, admins: before.admins, onboarded: null });
    // The app still works for an admin afterwards.
    await asUser(OWNER);
    expect((await db.query(`select id from public.bands where id = $1`, [bandId])).rows.length).toBe(1);
  });
});

describe('handover on a fresh project', () => {
  it('seeded admin adds a friend, the friend signs up and takes over, and the band never loses its last admin', async () => {
    const main = db;
    db = new PGlite();
    try {
      await db.exec(SUPABASE_STUBS);
      for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
      await asUser(null);
      await db.exec(readFileSync(join(__dirname, '..', 'seed_owner.sql'), 'utf8'));
      const ME = 'ganjishubhams@gmail.com';
      const FRIEND = 'friend.owner@gmail.com';
      const hook = async (email: string) =>
        (await one<{ r: { error?: { http_code: number } } }>(`select public.hook_block_unlisted_signups($1::jsonb) as r`, [JSON.stringify({ user: { email } })])).r;

      expect(await hook(ME)).toEqual({});
      expect((await hook(FRIEND)).error?.http_code).toBe(403);

      // I add my friend in Settings → Approved personnel; their sign-up is allowed at once.
      await asUser(ME);
      const band = (await one<{ id: string }>(`select id from public.bands`)).id;
      await db.query(`insert into public.allowed_operators (band_id, email) values ($1, $2)`, [band, ` ${FRIEND.toUpperCase()} `]);
      await asUser(null);
      expect(await hook(FRIEND)).toEqual({});

      // The friend is a full admin and removes my access; I can't remove myself.
      await asUser(ME);
      await rejects(`update public.allowed_operators set revoked_at = now() where email = $1`, [ME], /SELF_REVOKE/);
      await asUser(FRIEND);
      expect((await db.query(`select id from public.members`)).rows).toBeDefined();
      await db.query(`update public.allowed_operators set revoked_at = now() where email = $1`, [ME]);
      // Now the friend is the last admin: they can't remove themselves either.
      await rejects(`update public.allowed_operators set revoked_at = now() where email = $1`, [FRIEND], /SELF_REVOKE|LAST_ADMIN/);

      // I'm out: no new account, no rows, and I can't touch the allowlist.
      await asUser(null);
      expect((await hook(ME)).error?.http_code).toBe(403);
      await asUser(ME);
      expect((await db.query(`select id from public.bands`)).rows).toEqual([]);
      const r = await db.query(`update public.allowed_operators set revoked_at = now() where email = $1`, [FRIEND]);
      expect(r.affectedRows ?? 0).toBe(0);
      await asUser(null);
      expect((await one<{ n: number }>(`select count(*)::int as n from public.allowed_operators where revoked_at is null`)).n).toBe(1);

      // Even the database owner can't revoke the last admin outside system mode.
      await rejects(`update public.allowed_operators set revoked_at = now() where email = $1`, [FRIEND], /LAST_ADMIN/);
    } finally {
      await db.close();
      db = main;
    }
  });
});
