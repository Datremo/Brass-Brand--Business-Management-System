import { NavLink, useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { BarChart3, CalendarDays, CircleHelp, ClipboardCheck, HandCoins, LogOut, Plus, Settings2, Users } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { useBand } from '@/data/hooks';
import { useI18n, type StringKey } from '@/i18n';
import { tick } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { LangToggle } from './AppHeader';
import { SyncPill } from './SyncPill';

/** dock: shown in the phone tab bar; the rest (Stats, Settings, Help) are in the ☰ menu on phones. */
export const NAV: { to: string; key: StringKey; Icon: typeof CalendarDays; end: boolean; dock: boolean }[] = [
  { to: '/', key: 'nav.gigs', Icon: CalendarDays, end: true, dock: true },
  { to: '/attendance', key: 'nav.attendance', Icon: ClipboardCheck, end: false, dock: true },
  { to: '/payments', key: 'nav.payments', Icon: HandCoins, end: false, dock: true },
  { to: '/team', key: 'nav.people', Icon: Users, end: false, dock: true },
  { to: '/stats', key: 'nav.stats', Icon: BarChart3, end: false, dock: false },
  { to: '/settings', key: 'nav.settings', Icon: Settings2, end: false, dock: false },
];

const liquid = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const;

function isActive(pathname: string, to: string, end: boolean) {
  if (end) return pathname === to || pathname.startsWith('/gigs/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** Phones: a floating glass dock; the highlight flows from tab to tab. */
export function TabBar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  return (
    <nav className="print-hidden fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(env(safe-area-inset-bottom),10px)] lg:hidden">
      <div className="glass mx-auto grid max-w-[560px] grid-cols-4 rounded-[26px] p-1.5">
        {NAV.filter((n) => n.dock).map(({ to, key, Icon, end }) => {
          const active = isActive(pathname, to, end);
          return (
            <NavLink key={to} to={to} end={end} onClick={() => tick(6)} className="press relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-[20px]">
              {active ? <motion.span layoutId="dock-blob" transition={liquid} className="glass-blob absolute inset-0 rounded-[20px]" /> : null}
              <Icon className={cn('relative h-[21px] w-[21px] transition-colors', active ? 'text-primary' : 'text-muted')} strokeWidth={active ? 2.4 : 1.9} />
              <span className={cn('relative text-[10.5px] font-semibold leading-none transition-colors', active ? 'text-primary-ink' : 'text-muted')}>{t(key)}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}

/** Desktop: a glass sidebar with the band, a New gig button, navigation and the account. */
export function Sidebar() {
  const { t, pick } = useI18n();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const band = useBand();
  const auth = useAuth();
  const email = auth.state.status === 'ready' ? auth.state.email : '';
  return (
    <aside className="print-hidden fixed inset-y-0 left-0 z-30 hidden w-[256px] p-3 lg:block">
      <div className="glass flex h-full flex-col rounded-[24px] p-3">
        <div className="flex items-start gap-2.5 px-2 pb-4 pt-2">
          <img src="/login/crest.webp" alt="" className="h-10 w-[50px] shrink-0 object-contain drop-shadow-[0_4px_8px_rgb(36_59_120/0.25)]" />
          <div className="min-w-0">
            <p className="deva text-[15px] font-bold leading-snug text-ink">{band ? pick(band.name_mr, band.name_en) : ''}</p>
            <p className="text-[12px] leading-snug text-muted">{t('auth.tagline')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/', { state: { sheets: ['new-gig'] } })}
          className="press mb-4 flex h-11 items-center justify-center gap-2 rounded-[14px] bg-primary text-[14.5px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_18px_rgb(36_59_120/0.28)] hover:bg-primary-hover"
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
          {t('nav.newGig')}
        </button>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, key, Icon, end }) => {
            const active = isActive(pathname, to, end);
            return (
              <NavLink key={to} to={to} end={end} className="press relative flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14.5px] font-semibold">
                {active ? <motion.span layoutId="side-blob" transition={liquid} className="glass-blob absolute inset-0 rounded-[14px]" /> : null}
                <Icon className={cn('relative h-[19px] w-[19px]', active ? 'text-primary' : 'text-muted')} strokeWidth={active ? 2.3 : 1.9} />
                <span className={cn('relative', active ? 'text-ink' : 'text-muted-strong hover:text-ink')}>{t(key)}</span>
              </NavLink>
            );
          })}
          <NavLink to="/help" className="press relative mt-2 flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14.5px] font-semibold">
            {pathname === '/help' ? <motion.span layoutId="side-blob" transition={liquid} className="glass-blob absolute inset-0 rounded-[14px]" /> : null}
            <CircleHelp className={cn('relative h-[19px] w-[19px]', pathname === '/help' ? 'text-primary' : 'text-muted')} />
            <span className={cn('relative', pathname === '/help' ? 'text-ink' : 'text-muted-strong hover:text-ink')}>{t('help.title')}</span>
          </NavLink>
        </nav>
        <div className="mt-auto space-y-2 border-t border-hairline pt-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <SyncPill />
            <LangToggle />
          </div>
          <div className="flex items-center gap-2 rounded-[14px] px-2 py-1.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brass-soft text-[13px] font-bold uppercase text-brass-ink">{email.slice(0, 1)}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{email}</p>
              <p className="text-[11.5px] text-muted">{t('common.admin')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void auth.signOut().catch(() => navigate('/settings#sync'))}
            className="press flex h-10 w-full items-center justify-center gap-2 rounded-[12px] border border-hairline-strong bg-card/70 text-[14px] font-semibold text-muted-strong hover:bg-absent-bg hover:text-danger"
          >
            <LogOut className="h-4 w-4" />
            {t('auth.signOut')}
          </button>
        </div>
      </div>
    </aside>
  );
}
