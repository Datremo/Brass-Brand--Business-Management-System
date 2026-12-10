import { type ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { useBand } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { MenuButton } from './AccountButton';
import { SyncPill } from './SyncPill';

/** Language switch as a pill: shows the language you'd switch TO, like every phone settings app. */
export function LangPill({ className }: { className?: string }) {
  const { t, toggle } = useI18n();
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        'press flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-card/80 px-3.5 text-[14px] font-semibold text-ink shadow-[0_1px_2px_rgb(20_32_66/0.05)]',
        className,
      )}
    >
      <Languages className="h-4 w-4 text-primary" />
      {t('lang.switchTo')}
    </button>
  );
}

/**
 * Phones only: the band's own lockup above the main screens (☰ · crest · name · language).
 * Computers show the same identity in the sidebar, so this hides at lg.
 */
export function BrandBar() {
  const band = useBand();
  const nameMr = band?.name_mr || 'कोळी राजा ब्रास बँड';
  const nameEn = band?.name_en || 'Koli Raja Brass Band';
  return (
    <div className="pt-safe lg:hidden">
      <div className="px-safe flex h-[68px] items-center gap-1.5">
        <MenuButton />
        <img src="/login/crest.webp" alt="" aria-hidden className="h-11 w-auto shrink-0 object-contain drop-shadow-[0_3px_6px_rgb(122_79_14/0.25)]" />
        <div className="ml-1 min-w-0 flex-1 leading-tight">
          <p className="deva truncate text-[clamp(16px,4.8vw,19px)] font-bold text-[#7F1D1D]">{nameMr}</p>
          <p className="truncate text-[10.5px] font-semibold tracking-[0.16em] text-ink/75">{nameEn.toUpperCase()}</p>
        </div>
        <LangPill />
      </div>
    </div>
  );
}

/** Big screen title with an optional action (e.g. Create order) and the sync state; the subtitle runs full width below. */
export function PageHero({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-safe pb-1 pt-1 lg:px-8 lg:pb-2 lg:pt-9">
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-[clamp(26px,7.6vw,32px)] font-bold leading-[1.15] tracking-[-0.028em] text-ink lg:text-[36px]">{title}</h1>
        <span className="lg:hidden">
          <SyncPill />
        </span>
        {action}
      </div>
      {subtitle ? <p className="mt-0.5 text-pretty text-[14px] leading-snug text-muted lg:text-[15px]">{subtitle}</p> : null}
    </div>
  );
}
