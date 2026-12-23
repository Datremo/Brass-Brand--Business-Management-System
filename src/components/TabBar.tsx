import { NavLink, useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { LogOut, Plus } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { useBand } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { NAV } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { LangToggle } from './AppHeader';
import { SyncPill } from './SyncPill';

const liquid = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const;

function isActive(pathname: string, to: string, end: boolean) {
  if (end) return pathname === to || pathname.startsWith('/gigs/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** Phones: the tab bar; the highlight flows from tab to tab. */
export function TabBar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  return (
    <nav className="print-hidden pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-card lg:hidden">
      <div className="mx-auto grid max-w-[560px] grid-cols-4 px-2 py-1.5">
        {NAV.filter((n) => n.dock).map(({ to, key, Icon, end }) => {
          const active = isActive(pathname, to, end);
          return (
            <NavLink key={to} to={to} end={end} onClick={() => tick(6)} className="press relative flex h-[54px] flex-col items-center justify-center gap-[7px] rounded-[14px]">
              {active ? <motion.span layoutId="dock-blob" transition={liquid} className="absolute left-1/2 top-[3px] h-[30px] w-[58px] -translate-x-1/2 rounded-full bg-primary-soft" /> : null}
              <Icon className={cn('relative h-[21px] w-[21px] transition-colors', active ? 'text-primary' : 'text-muted')} strokeWidth={active ? 2.4 : 1.9} />
              <span className={cn('relative text-[11.5px] font-semibold leading-none transition-colors', active ? 'text-primary-ink' : 'text-muted')}>{t(key)}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

/** Desktop: a floating velvet panel, as tall as its contents. The open screen is a white tab; nothing slides. */
export function Sidebar() {
  const { t, pick } = useI18n();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const band = useBand();
  const auth = useAuth();
  const email = auth.state.status === 'ready' ? auth.state.email : '';
  return (
    <aside className="print-hidden pointer-events-none fixed inset-y-0 left-0 z-30 hidden w-[256px] p-3 lg:block">
      <div className="on-velvet velvet no-scrollbar pointer-events-auto flex max-h-full flex-col overflow-y-auto rounded-[22px] p-3 text-ink shadow-[0_10px_30px_-12px_rgb(67_10_23/0.5)]">
        <div className="flex shrink-0 items-center gap-2.5 px-1 pb-[clamp(8px,1.8vh,16px)] pt-1">
          <img src="/login/crest.webp" alt="" className="h-[clamp(40px,6.6vh,52px)] w-auto shrink-0 object-contain" />
          <p className="font-display text-balance text-[19px] font-bold leading-[1.15] text-primary">{band ? pick(band.name_mr, band.name_en) : ''}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/', { state: { sheets: ['new-gig'] } })}
          className="press flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-[12px] bg-[#e2b04a] text-[15px] font-semibold text-[#3a1505] hover:bg-[#eabd61]"
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
          {t('nav.newGig')}
        </button>
        <nav className="mt-[clamp(6px,1.8vh,16px)] flex shrink-0 flex-col gap-0.5">
          {NAV.map(({ to, key, Icon, end }) => {
            const active = isActive(pathname, to, end);
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={cn(
                  'flex h-[clamp(34px,5.8vh,44px)] items-center gap-3 rounded-[11px] px-3 text-[15px] font-medium',
                  active ? 'bg-white font-semibold text-[#5a0e1f]' : 'text-white/85 hover:bg-white/10 hover:text-white',
                )}
              >
                <Icon className={cn('h-[19px] w-[19px] shrink-0', !active && 'text-[#f0c873]')} strokeWidth={active ? 2.3 : 1.9} />
                {t(key)}
              </NavLink>
            );
          })}
        </nav>
        <div className="mt-[clamp(6px,1.8vh,16px)] shrink-0 border-t border-white/15 pt-2">
          <div className="flex items-center gap-1 pl-1">
            <p className="min-w-0 flex-1 text-[12.5px] font-medium leading-snug text-white/85 [overflow-wrap:anywhere]">{email}</p>
            <button
              type="button"
              title={t('auth.signOut')}
              aria-label={t('auth.signOut')}
              onClick={() => void auth.signOut().catch(() => navigate('/settings?s=sync'))}
              className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <SyncPill />
            <LangToggle />
          </div>
        </div>
      </div>
    </aside>
  );
}
