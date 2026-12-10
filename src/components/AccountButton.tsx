import { useLocation, useNavigate } from 'react-router';
import { Drawer } from 'vaul';
import { BarChart3, ChevronRight, CircleHelp, LogOut, Menu, Settings2, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { useBand } from '@/data/hooks';
import { useI18n, type StringKey } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { LangToggle } from './AppHeader';

/** The screens that live in the ☰ menu on phones (the bottom bar holds the daily ones). */
const MENU_LINKS: { to: string; key: StringKey; Icon: typeof BarChart3 }[] = [
  { to: '/stats', key: 'nav.stats', Icon: BarChart3 },
  { to: '/settings', key: 'nav.settings', Icon: Settings2 },
  { to: '/help', key: 'help.title', Icon: CircleHelp },
];

/** Phones: ☰ in the top bar → a panel from the left with the extra screens, language and account. */
export function MenuButton() {
  const { t, pick } = useI18n();
  const auth = useAuth();
  const band = useBand();
  const sheet = useSheet('menu');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const toast = useToast();
  if (auth.state.status !== 'ready') return null;
  const email = auth.state.email;
  // replace: the menu's own history entry becomes the new screen, so Back doesn't reopen the menu.
  const go = (to: string) => navigate(to, { replace: true });

  return (
    <>
      <button
        type="button"
        onClick={() => sheet.open()}
        aria-label={t('menu.open')}
        className="press -ml-2 mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-fill lg:hidden"
      >
        <Menu className="h-6 w-6" strokeWidth={2.1} />
      </button>
      <Drawer.Root open={sheet.isOpen} onOpenChange={(o) => !o && sheet.close()} direction="left">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-[rgb(17_27_58/0.32)] backdrop-blur-[2px]" />
          <Drawer.Content
            aria-describedby={undefined}
            className="pt-safe fixed inset-y-0 left-0 z-50 flex w-[min(84vw,320px)] flex-col rounded-r-[26px] bg-card shadow-[var(--shadow-sheet)] outline-none"
          >
            {/* Band identity on velvet: the crest from the sign-in screen. */}
            <div className="relative overflow-hidden rounded-tr-[26px] bg-[radial-gradient(120%_90%_at_20%_0%,#3b2a7a_0%,#1e1747_58%,#130f2e_100%)] px-5 pb-5 pt-4 text-white">
              <img
                src="/login/procession.webp"
                alt=""
                aria-hidden
                className="pointer-events-none absolute -bottom-1 -right-6 h-[64px] w-auto object-contain opacity-[0.16] [filter:brightness(0)_invert(1)]"
              />
              <div className="flex items-start justify-between">
                <img src="/login/crest.webp" alt="" aria-hidden className="h-[64px] w-auto object-contain drop-shadow-[0_6px_14px_rgb(0_0_0/0.35)]" />
                <button
                  type="button"
                  onClick={sheet.close}
                  aria-label={t('action.close')}
                  className="press -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <Drawer.Title className="deva mt-2 text-[20px] font-bold leading-snug text-[#f3cf86]">{band ? pick(band.name_mr, band.name_en) : ''}</Drawer.Title>
              <p className="text-[12.5px] text-white/70">{t('auth.tagline')}</p>
            </div>

            <nav className="scroll-contain min-h-0 flex-1 overflow-y-auto px-3 py-3">
              {MENU_LINKS.map(({ to, key, Icon }) => {
                const active = pathname === to || pathname.startsWith(`${to}/`);
                return (
                  <button
                    key={to}
                    type="button"
                    onClick={() => go(to)}
                    aria-current={active ? 'page' : undefined}
                    className={cn('press flex min-h-14 w-full items-center gap-3.5 rounded-[14px] px-2 text-left text-[15.5px] font-medium', active ? 'bg-primary-soft text-primary-ink' : 'text-ink hover:bg-fill')}
                  >
                    <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', active ? 'bg-white text-primary' : 'bg-fill text-muted-strong')}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="flex-1">{t(key)}</span>
                    <ChevronRight className="h-4 w-4 text-muted" />
                  </button>
                );
              })}
              <div className="mx-2 my-3 flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-muted-strong">{t('login.lang')}</span>
                <LangToggle />
              </div>
            </nav>

            <div className="pb-safe-2 border-t border-hairline px-3 pt-3">
              <div className="flex items-center gap-2.5 px-2 pb-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brass-soft text-[14px] font-bold uppercase text-brass-ink">{email.slice(0, 1)}</span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{email}</p>
                  <p className="text-[12px] text-muted">{t('common.admin')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void auth.signOut().catch((e) => {
                    toast.show(t(errorKey(e)), { tone: 'error' });
                    go('/settings');
                  })
                }
                className="press mb-2 flex min-h-12 w-full items-center gap-3.5 rounded-[14px] px-2 text-left text-[15.5px] font-medium text-danger hover:bg-absent-bg"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-absent-bg">
                  <LogOut className="h-5 w-5" />
                </span>
                {t('auth.signOut')}
              </button>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
