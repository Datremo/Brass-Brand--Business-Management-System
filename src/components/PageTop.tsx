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
        'press flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-card/80 px-3.5 text-[14px] font-semibold text-ink',
        className,
      )}
    >
      <Languages className="hidden h-4 w-4 text-primary min-[430px]:block" />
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
    <div className="pt-safe on-velvet velvet mb-1.5 text-ink lg:hidden">
      <div className="px-safe flex h-[58px] items-center gap-1.5">
        <MenuButton />
        <img src="/login/crest.webp" alt="" aria-hidden className="h-9 w-auto shrink-0 object-contain min-[400px]:h-10 drop-shadow-[0_3px_6px_rgb(122_79_14/0.25)]" />
        <div className="ml-1 min-w-0 flex-1 leading-tight">
          <p className="truncate font-display text-[clamp(15.5px,4.7vw,22px)] font-bold text-primary">{nameMr}</p>
          <p className="whitespace-nowrap text-[clamp(8.5px,2.45vw,11px)] font-semibold tracking-[0.03em] text-ink/75 min-[430px]:tracking-[0.12em]">{nameEn.toUpperCase()}</p>
        </div>
        <LangPill />
      </div>
      <div className="cord h-[7px]" aria-hidden />
    </div>
  );
}

/** Big screen title with an optional action (e.g. Create order) and the sync state; the subtitle runs full width below. */
export function PageHero({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-safe pb-1 pt-1 lg:px-8 lg:pb-2 lg:pt-9">
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate font-display text-[clamp(24px,7vw,30px)] font-bold leading-[1.25] tracking-[-0.01em] text-ink lg:text-[42px]">{title}</h1>
        <span className="lg:hidden">
          <SyncPill />
        </span>
        {action}
      </div>
      {subtitle ? <p className="mt-0.5 text-pretty text-[13px] leading-snug text-muted lg:text-[15px]">{subtitle}</p> : null}
    </div>
  );
}
