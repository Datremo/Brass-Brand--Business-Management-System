import { type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useI18n } from '@/i18n';
import { MenuButton } from './AccountButton';
import { cn } from '@/lib/utils';
import { SyncPill } from './SyncPill';

export function LangToggle({ className }: { className?: string }) {
  const { t, toggle } = useI18n();
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn('flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-[13px] font-semibold text-primary-ink hover:bg-primary-soft min-[400px]:px-3', className)}
    >
      {t('lang.switchTo')}
    </button>
  );
}

export function AppHeader({
  title,
  subtitle,
  back,
  right,
  large,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: string | true;
  right?: ReactNode;
  large?: boolean;
}) {
  const navigate = useNavigate();
  const { t } = useI18n();
  return (
    <header className="pt-safe glass-thin sticky top-0 z-30 border-b border-white/50 lg:static lg:border-0 lg:bg-transparent lg:backdrop-blur-none">
      <div className="px-safe flex min-h-14 items-center gap-1 lg:min-h-[76px] lg:px-8 lg:pt-3">
        {!back ? <MenuButton /> : null}
        {back ? (
          <button
            type="button"
            aria-label={t('action.back')}
            onClick={() => (back === true ? (window.history.length > 1 ? navigate(-1) : navigate('/')) : navigate(back))}
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-primary-soft"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1 py-1.5">
          <h1 className={cn('text-balance font-semibold tracking-[-0.015em] text-ink', large ? 'text-[clamp(20px,6.2vw,24px)] leading-tight lg:text-[30px]' : 'text-[clamp(16px,4.8vw,17px)] leading-snug lg:text-[22px]')}>{title}</h1>
          {subtitle ? <p className="text-pretty text-[13px] leading-snug text-muted lg:text-[14px]">{subtitle}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {right}
          <span className="flex items-center gap-0.5 lg:hidden">
            <SyncPill />
            <LangToggle />
          </span>
        </div>
      </div>
    </header>
  );
}
