-- Gig title: a short name for the event ("Patil wedding", "Ganpati visarjan"), shown on the gig card,
-- the gig screen, the A4 register and the WhatsApp summary. Optional; synced like every other field.
alter table public.gigs add column if not exists title text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'gigs_title_len') then
    alter table public.gigs add constraint gigs_title_len check (title is null or char_length(title) between 1 and 120);
  end if;
end $$;
