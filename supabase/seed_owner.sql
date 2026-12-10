-- ════════════════════════════════════════════════════════════════════════════
-- Seed the band and its first approved admin.
--   Supabase Dashboard → SQL Editor → New query → paste this whole file → Run.
--   Run it AFTER supabase/run_all_migrations.sql (or every file in supabase/migrations/).
--
-- Safe to run again: it never creates a second band or a duplicate admin row.
-- The email is stored lowercase with spaces trimmed (sign-in matches it that way).
-- Then sign in: "First time? Set up your password" with this email → 6-digit code → in.
--
-- Handover later: Settings → Approved personnel → add the new owner's email. They are a full
-- admin at once: they set up their password (6-digit code) and THEY then revoke this account.
-- Nobody can revoke themselves, and the band can never lose its last admin.
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_email text := lower(trim('ganjishubhams@gmail.com'));   -- ✏️ initial admin (testing / handover)
  v_band  uuid;
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'seed_owner.sql: % is not a valid email', v_email;
  end if;

  -- System context: the seed runs without a signed-in user.
  perform set_config('app.system', 'on', true);

  -- The app serves exactly one band. Reuse it if it already exists.
  select id into v_band from public.bands order by created_at limit 1;
  if v_band is null then
    insert into public.bands (name_mr, name_en)
    values ('कोळी राजा ब्रास बँड', 'Koli Raja Brass Band')
    returning id into v_band;
  end if;

  insert into public.allowed_operators (band_id, email, role, display_name)
  values (v_band, v_email, 'admin', 'Owner')
  on conflict (band_id, email) where revoked_at is null do nothing;

  perform set_config('app.system', '', true);
end $$;

-- Check: the active admins of the band (expect your Gmail).
select o.email, o.role, o.created_at
from public.allowed_operators o
where o.revoked_at is null
order by o.created_at;
