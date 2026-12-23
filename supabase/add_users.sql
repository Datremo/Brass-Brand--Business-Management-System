-- ════════════════════════════════════════════════════════════════════════════
-- Give people access to the app (any number at once).
--   1. Write their email and name in the list marked ✏️ below. One line per person,
--      a comma after every line except the last.
--   2. Supabase Dashboard → SQL Editor → New query → paste this whole file → Run.
--   3. The table at the bottom shows everyone who has access, and whether they
--      have set up their password yet.
--
-- WHAT EACH PERSON DOES NEXT: open the app → "First time? Set up your password" →
-- type this same email → 6-digit code from their inbox → choose a password.
--
-- Same list as Settings → Approved personnel, so both ways can be mixed freely.
-- Everyone added is a full admin (the app has one role).
-- Safe to run again: anyone already on the list is left as they are, and someone
-- removed earlier gets access back. Nobody is ever removed by this script.
-- If one email is wrong, nothing is added at all, so fix it and run again.
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_people jsonb := '[
    {"email": "person1@example.com", "name": "First person"},
    {"email": "person2@example.com", "name": "Second person"}
  ]';                                                      -- ✏️ your list
  v_band  uuid;
  v_row   jsonb;
  v_email text;
begin
  select id into v_band from public.bands order by created_at limit 1;
  if v_band is null then
    raise exception 'add_users.sql: there is no band yet. Run seed_owner.sql first.';
  end if;

  -- System context: this runs without a signed-in user.
  perform set_config('app.system', 'on', true);

  for v_row in select * from jsonb_array_elements(v_people) loop
    v_email := lower(trim(coalesce(v_row ->> 'email', '')));
    if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
      raise exception 'add_users.sql: "%" is not a valid email. Nothing was added.', v_email;
    end if;
    if v_email like '%@example.com' then
      raise exception 'add_users.sql: replace the example emails with the real ones first. Nothing was added.';
    end if;
    insert into public.allowed_operators (band_id, email, role, display_name)
    values (v_band, v_email, 'admin', nullif(trim(coalesce(v_row ->> 'name', '')), ''))
    on conflict (band_id, email) where revoked_at is null do nothing;
  end loop;

  perform set_config('app.system', '', true);
end $$;

-- Check: everyone who can use the app.
select o.email,
       o.display_name as name,
       case when u.id is null then 'waiting: has not set up a password yet' else 'ready' end as status,
       u.last_sign_in_at as last_sign_in
from public.allowed_operators o
left join auth.users u on lower(u.email) = o.email
where o.revoked_at is null
order by o.created_at;
