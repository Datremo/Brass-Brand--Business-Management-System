import type { PillTone } from '@/components/ui/controls';
import type { CeremonyType, Gig, Member } from '@/data/types';
import type { Assignment } from '@/data/types';
import type { useI18n } from '@/i18n';

type I18n = ReturnType<typeof useI18n>;

export function gigStatus(gig: Gig, t: I18n['t'], progress?: { done: number; total: number }): { tone: PillTone; label: string } {
  switch (gig.status) {
    case 'finalized':
      return gig.revision > 1 ? { tone: 'replaced', label: t('status.edited', { n: gig.revision }) } : { tone: 'present', label: t('status.finalized') };
    case 'reopened':
      return { tone: 'warning', label: t('status.reopened') };
    case 'cancelled':
      return { tone: 'cancelled', label: t('status.cancelled') };
    default:
      if (progress && progress.total > 0) {
        if (progress.done >= progress.total) return { tone: 'primary', label: t('status.ready') };
        if (progress.done > 0) return { tone: 'primary', label: t('status.rollcall', progress) };
      }
      return { tone: 'neutral', label: t('status.draft') };
  }
}

export function routeLabel(gig: Pick<Gig, 'route_from' | 'route_to'>): string | null {
  const parts = [gig.route_from, gig.route_to].filter(Boolean);
  return parts.length ? parts.join(' → ') : null;
}

/** Main line for a gig: its title, else its route. */
export function gigHeadline(gig: Pick<Gig, 'title' | 'route_from' | 'route_to'>): string | null {
  return gig.title?.trim() || routeLabel(gig);
}

/** Second line: the route, only when a title took the main line. */
export function gigSubline(gig: Pick<Gig, 'title' | 'route_from' | 'route_to'>): string | null {
  return gig.title?.trim() ? routeLabel(gig) : null;
}

export function ceremonyLabel(gig: Pick<Gig, 'ceremony_type_ids'>, ceremonies: CeremonyType[] | undefined, i18n: I18n): string {
  if (!ceremonies) return '';
  const byId = new Map(ceremonies.map((c) => [c.id, c]));
  return gig.ceremony_type_ids
    .map((id) => byId.get(id))
    .filter((c): c is CeremonyType => !!c)
    .map((c) => i18n.pick(c.label_mr, c.label_en))
    .join(', ');
}

export function seatName(seat: Pick<Assignment, 'member_id' | 'name_snapshot'>, members: Map<string, Member> | undefined, pick: I18n['pick']): string {
  const m = members?.get(seat.member_id);
  return m ? pick(m.display_name_mr, m.display_name_en) || seat.name_snapshot : seat.name_snapshot;
}

export function memberName(m: Member | undefined, pick: I18n['pick']): string {
  if (!m) return '—';
  return pick(m.display_name_mr, m.display_name_en);
}

/** Calendar-style date block shared by the Orders and Attendance lists. */
export function DateTile({ iso, formatDate }: { iso: string; formatDate: I18n['formatDate'] }) {
  const day = new Date(`${iso}T00:00:00`);
  return (
    <span className="flex w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-gradient-to-b from-primary-soft to-[#dfe5f5] py-1.5 text-primary-ink">
      <span className="deva text-[10.5px] font-semibold uppercase leading-none tracking-[0.04em] opacity-80">{formatDate(iso, { weekday: 'short' })}</span>
      <span className="num mt-0.5 text-[22px] font-bold leading-none">{day.getDate()}</span>
      <span className="deva mt-0.5 text-[11px] font-semibold uppercase leading-none">{formatDate(iso, { month: 'short' })}</span>
      <span className="mt-1 h-[2.5px] w-5 rounded-full bg-brass" />
    </span>
  );
}

