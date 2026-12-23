-- Leads from the public website (2026-12-23), counted in Stats.
--
-- One row each time a visitor opens WhatsApp from the booking form ('form'), taps the WhatsApp button
-- ('whatsapp') or taps Call ('call'). Only that and the programs they picked: no name, place, phone or
-- IP address. Visitors can add a lead through log_band_lead() and read nothing; admins can only read.
-- The function is open to the internet, so it accepts only known programs and stops at 500 a day.
-- Safe to run again.
create table if not exists public.band_leads (
  id         uuid primary key default gen_random_uuid(),
  band_id    uuid not null references public.bands(id),
  kind       text not null check (kind in ('form', 'whatsapp', 'call')),
  programs   text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists band_leads_when on public.band_leads (band_id, created_at);

alter table public.band_leads enable row level security;
drop policy if exists op_select on public.band_leads;
create policy op_select on public.band_leads for select to authenticated using (app.is_operator(band_id));
revoke all on public.band_leads from anon, authenticated, public;
grant select on public.band_leads to authenticated;

create or replace function public.log_band_lead(p_kind text, p_programs text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare v_band uuid;
begin
  if p_kind is null or p_kind not in ('form', 'whatsapp', 'call') then
    raise exception 'BAD_LEAD' using errcode = '22023';
  end if;
  select b.id into v_band from public.bands b where b.promo ->> 'published' = 'true' order by b.created_at limit 1;
  if v_band is null then return; end if;
  if (select count(*) from public.band_leads l where l.band_id = v_band and l.created_at > now() - interval '1 day') >= 500 then
    return;
  end if;
  insert into public.band_leads (band_id, kind, programs)
  values (v_band, p_kind, array(
    select distinct c.label_mr from public.ceremony_types c
    where c.band_id = v_band and c.archived_at is null and c.label_mr = any (coalesce(p_programs, '{}'))));
end $$;
revoke execute on function public.log_band_lead(text, text[]) from public;
grant execute on function public.log_band_lead(text, text[]) to anon, authenticated;

-- Counts for a period: from p_from up to, not including, p_to (band's own days; null = no limit).
-- Runs with the caller's rights, so row-level security decides what is counted.
create or replace function public.band_lead_stats(p_from date default null, p_to date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with l as (
    select kind, programs from public.band_leads
    where (p_from is null or created_at >= p_from::timestamp at time zone 'Asia/Kolkata')
      and (p_to   is null or created_at <  p_to::timestamp   at time zone 'Asia/Kolkata')
  )
  select jsonb_build_object(
    'form',     (select count(*) from l where kind = 'form'),
    'whatsapp', (select count(*) from l where kind = 'whatsapp'),
    'call',     (select count(*) from l where kind = 'call'),
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object('mr', x.p, 'n', x.n) order by x.n desc, x.p)
      from (select p, count(*) as n from l, unnest(l.programs) as p group by p) x), '[]'::jsonb))
$$;
revoke execute on function public.band_lead_stats(date, date) from public, anon;
grant execute on function public.band_lead_stats(date, date) to authenticated;
