-- Percentage-only attendance with compulsory बँड 1 and बँड 2 (2026-12-17).
-- Attendance is a 0/25/50/75/100% value per seat (gig_roster_assignments.direct_percent_bp).
-- बँड 1 and बँड 2 are always one full share each; rounding leftovers go to the बँड फंड.
-- Session tables stay for history (append-only, never dropped); new orders no longer use them.

alter table public.gigs alter column attendance_mode set default 'direct';
alter table public.gigs alter column band_share_count set default 2;
alter table public.gigs alter column split_mode set default 'pool_split';

-- System mode: these are housekeeping writes, so the per-field merge and gig guards let them through.
do $$
begin
  perform set_config('app.system', 'on', true);
  update public.bands
     set band_share_count = 2, split_mode = 'pool_split'
   where band_share_count <> 2 or split_mode <> 'pool_split';

  update public.gigs
     set attendance_mode = 'direct', band_share_count = 2, split_mode = 'pool_split', weight_mode = 'equal'
   where status in ('draft', 'reopened')
     and deleted_at is null
     and (attendance_mode <> 'direct' or band_share_count <> 2 or split_mode <> 'pool_split' or weight_mode <> 'equal');
  perform set_config('app.system', 'off', true);
end $$;
