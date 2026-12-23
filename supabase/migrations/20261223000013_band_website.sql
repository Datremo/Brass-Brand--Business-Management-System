-- The band's public website (2026-12-23): yoursite/band, opened by the QR code. No sign-in.
--
-- bands.promo holds what the admins typed for it (Website & QR screen). Visitors never read a table:
-- they can only call public_band_page(), which returns the fields listed below and nothing else, and
-- only while the website is switched on. Orders, money, attendance, musicians' phone numbers and
-- admin emails are not part of it.
-- Safe to run again.
alter table public.bands add column if not exists promo jsonb not null default '{}'::jsonb;

create or replace function app.valid_promo(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and length(p::text) <= 8000
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('published', 'show_members', 'tagline_mr', 'tagline_en', 'about_mr', 'about_en', 'since',
                           'area_mr', 'area_en', 'phone', 'whatsapp', 'instagram', 'youtube', 'facebook')
          or (e.key in ('published', 'show_members') and jsonb_typeof(e.value) <> 'boolean')
          or (e.key not in ('published', 'show_members') and jsonb_typeof(e.value) not in ('string', 'null'))
          -- links open from a public page: web addresses only
          or (e.key in ('instagram', 'youtube', 'facebook') and coalesce(e.value #>> '{}', '') !~ '^(https://.*)?$')
     )
$$;

alter table public.bands drop constraint if exists bands_promo_shape;
alter table public.bands add constraint bands_promo_shape check (app.valid_promo(promo));

-- A new column alone does not reach phones that already have the band row: touch it once.
update public.bands set promo = '{"published": false}'::jsonb where promo = '{}'::jsonb;

create or replace function public.public_band_page() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name_mr', b.name_mr,
    'name_en', b.name_en,
    'promo', b.promo - 'published',
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object('mr', c.label_mr, 'en', c.label_en) order by c.sort_order, c.label_mr)
      from public.ceremony_types c where c.band_id = b.id and c.archived_at is null), '[]'::jsonb),
    'member_count', (
      select count(*) from public.members m where m.band_id = b.id and m.member_type = 'core' and m.archived_at is null),
    'instruments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mr', i.name_mr,
        'en', i.name_en,
        'members', case when coalesce((b.promo ->> 'show_members')::boolean, true) then coalesce((
          select jsonb_agg(jsonb_build_object('mr', m.display_name_mr, 'en', m.display_name_en) order by m.register_sr_no nulls last, m.display_name_mr)
          from public.members m
          where m.instrument_id = i.id and m.band_id = b.id and m.member_type = 'core' and m.archived_at is null), '[]'::jsonb)
        else '[]'::jsonb end) order by i.sort_order, i.name_mr)
      from public.instruments i where i.band_id = b.id and i.archived_at is null), '[]'::jsonb)
  )
  from public.bands b
  where b.promo ->> 'published' = 'true'
  order by b.created_at
  limit 1
$$;

revoke execute on function public.public_band_page() from public;
grant execute on function public.public_band_page() to anon, authenticated;
