-- Sheet (A4 register / WhatsApp text) language preset, chosen by the owner in Settings → Sheet.
-- One jsonb per band so both phones print the same sheet. Keys, each 'mr' or 'en':
--   band_name, headings, instruments, names, ceremonies
-- Missing keys mean Marathi (the paper register). Owner-only like every other band column
-- (owner_update policy) and merged per field by app.lww_merge().
alter table public.bands add column if not exists register_prefs jsonb not null default '{}'::jsonb;

create or replace function app.valid_register_prefs(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('band_name', 'headings', 'instruments', 'names', 'ceremonies')
          or e.value not in ('"mr"'::jsonb, '"en"'::jsonb)
     )
$$;

alter table public.bands drop constraint if exists bands_register_prefs_shape;
alter table public.bands add constraint bands_register_prefs_shape check (app.valid_register_prefs(register_prefs));
