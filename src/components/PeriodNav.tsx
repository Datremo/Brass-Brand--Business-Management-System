import { useRef } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/field';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { seasonLabel, seasonOf, shiftAnchor, type PeriodKind } from '@/lib/season';

/** Opens the phone's / browser's own date picker from any button. */
export function useDatePicker(onPick: (iso: string) => void) {
  const ref = useRef<HTMLInputElement>(null);
  const open = () => {
    const el = ref.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };
  const input = (value: string) => (
    <input
      ref={ref}
      type="date"
      tabIndex={-1}
      aria-hidden
      value={value}
      onChange={(e) => e.target.value && onPick(e.target.value)}
      className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
    />
  );
  return { open, input };
}

export function periodLabel(kind: PeriodKind, anchor: string, startMonth: number, i18n: ReturnType<typeof useI18n>): string {
  const { t, formatDate } = i18n;
  if (kind === 'day') return formatDate(anchor, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (kind === 'month') return formatDate(anchor, { month: 'long', year: 'numeric' });
  if (kind === 'year') return anchor.slice(0, 4);
  if (kind === 'season') {
    const l = seasonLabel(seasonOf(anchor, startMonth).startYear);
    return t('st.seasonLabel', l);
  }
  return t('hist.all');
}

/**
 * ‹  Season 2026–27 📅  ›   — tap the label to pick any date; arrows move one day / month / season.
 * For a range, two date fields instead.
 */
export function PeriodNav({
  kind,
  anchor,
  onAnchor,
  range,
  onRange,
  startMonth,
}: {
  kind: PeriodKind;
  anchor: string;
  onAnchor: (iso: string) => void;
  range?: { from: string; to: string };
  onRange?: (r: { from: string; to: string }) => void;
  startMonth: number;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const picker = useDatePicker(onAnchor);
  if (kind === 'all') return null;
  if (kind === 'range' && range && onRange) {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-[420px]">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-medium text-muted">{t('period.from')}</span>
          <Input type="date" value={range.from} onChange={(e) => e.target.value && onRange({ ...range, from: e.target.value })} className="h-11" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-medium text-muted">{t('period.to')}</span>
          <Input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && onRange({ ...range, to: e.target.value })} className="h-11" />
        </label>
      </div>
    );
  }
  const move = (dir: -1 | 1) => {
    tick(4);
    onAnchor(shiftAnchor(kind, anchor, dir, startMonth));
  };
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <button type="button" aria-label={t('period.prev')} onClick={() => move(-1)} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-fill">
        <ChevronLeft className="h-5 w-5" />
      </button>
      <span className="relative">
        <button
          type="button"
          onClick={picker.open}
          className="press flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-3 text-center text-[clamp(14px,4.3vw,16px)] font-semibold text-ink hover:bg-fill sm:px-4"
          aria-label={t('period.pick')}
        >
          {periodLabel(kind, anchor, startMonth, i18n)}
          <CalendarDays className="h-[18px] w-[18px] shrink-0 text-primary" />
        </button>
        {picker.input(anchor)}
      </span>
      <button type="button" aria-label={t('period.next')} onClick={() => move(1)} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-fill">
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
