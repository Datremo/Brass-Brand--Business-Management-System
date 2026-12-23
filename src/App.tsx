import { lazy, Suspense } from 'react';
import { Outlet, Route, Routes, BrowserRouter, Navigate, useParams } from 'react-router';
import { MotionConfig } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { LanguageSync } from '@/auth/LanguageSync';
import { useNoPullToRefresh } from '@/lib/no-pull-refresh';
import { SplashScreen } from '@/auth/Splash';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PageTransition } from '@/components/PageTransition';
import { Sidebar, TabBar } from '@/components/TabBar';
import { UpdateBanner } from '@/components/UpdateBanner';
import { AndroidInstallSheet, IosInstallSheet } from '@/components/InstallPrompt';
import { ToastProvider } from '@/components/ui/toast';
import { useBand, useSyncStatus } from '@/data/hooks';
import { I18nProvider, useI18n } from '@/i18n';
import { GigsList } from '@/features/gigs/GigsList';

// Everything except the home screen loads on demand (all chunks are still precached for offline use).
// Sign-in and first-time setup are seen once per device, so a signed-in phone never waits for them.
const signIn = () => import('@/auth/SignIn');
const SignInScreen = lazy(() => signIn().then((m) => ({ default: m.SignInScreen })));
const SetPasswordScreen = lazy(() => signIn().then((m) => ({ default: m.SetPasswordScreen })));
const NotAuthorisedScreen = lazy(() => signIn().then((m) => ({ default: m.NotAuthorisedScreen })));
const ConfigErrorScreen = lazy(() => signIn().then((m) => ({ default: m.ConfigErrorScreen })));
const Onboarding = lazy(() => import('@/features/onboarding/Onboarding').then((m) => ({ default: m.Onboarding })));
const GigWorkspace = lazy(() => import('@/features/gigs/GigWorkspace').then((m) => ({ default: m.GigWorkspace })));
const AttendanceHistory = lazy(() => import('@/features/attendance/AttendanceHistory').then((m) => ({ default: m.AttendanceHistory })));
const PeopleList = lazy(() => import('@/features/people/PeopleList').then((m) => ({ default: m.PeopleList })));
const MemberLedger = lazy(() => import('@/features/people/MemberLedger').then((m) => ({ default: m.MemberLedger })));
const StatsScreen = lazy(() => import('@/features/stats/StatsScreen').then((m) => ({ default: m.StatsScreen })));
const PaymentsScreen = lazy(() => import('@/features/payments/PaymentsScreen').then((m) => ({ default: m.PaymentsScreen })));
const HelpScreen = lazy(() => import('@/features/help/HelpScreen').then((m) => ({ default: m.HelpScreen })));
const WebsiteScreen = lazy(() => import('@/features/website/WebsiteScreen').then((m) => ({ default: m.WebsiteScreen })));
const SettingsScreen = lazy(() => import('@/features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));

function Page() {
  return (
    <PageTransition>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </PageTransition>
  );
}

/** Desktop: sidebar + wide content. Phones: content + floating dock on the main tabs. */
function AppLayout({ dock }: { dock: boolean }) {
  return (
    <>
      <Sidebar />
      <div className={dock ? 'pb-[calc(env(safe-area-inset-bottom)+92px)] lg:pb-10' : 'lg:pb-10'}>
        <div className="lg:pl-[256px]">
          <div className="mx-auto w-full max-w-[1240px] lg:px-4">
            <Page />
          </div>
        </div>
      </div>
      {dock ? <TabBar /> : null}
    </>
  );
}

function RouteFallback() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted" />
    </div>
  );
}

function FirstSync() {
  const { t } = useI18n();
  const status = useSyncStatus();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-8 text-center">
      <img src="/icons/app-192-v2.png" alt="" className="h-16 w-16 rounded-[18px]" />
      <p className="flex items-center gap-2 text-[15px] text-muted-strong">
        {status?.state === 'offline' ? t('sync.offline') : (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t('sync.syncing')}
          </>
        )}
      </p>
    </div>
  );
}

function LegacyMemberRedirect() {
  const { memberId } = useParams();
  return <Navigate to={`/team/${memberId ?? ''}`} replace />;
}

function ReadyApp() {
  useNoPullToRefresh();
  const band = useBand();
  if (band === undefined) return <SplashScreen />;
  if (band === null) return <FirstSync />;
  if (!band.onboarded_at) return <Onboarding band={band} />;
  return (
    <>
      <Routes>
        <Route element={<AppLayout dock />}>
          <Route index element={<GigsList />} />
          <Route path="attendance" element={<AttendanceHistory />} />
          <Route path="team" element={<PeopleList />} />
          <Route path="stats" element={<StatsScreen />} />
          <Route path="website" element={<WebsiteScreen />} />
          <Route path="settings" element={<SettingsScreen />} />
          <Route path="help" element={<HelpScreen />} />
          <Route path="payments" element={<PaymentsScreen />} />
        </Route>
        <Route element={<AppLayout dock={false} />}>
          <Route path="gigs/:gigId" element={<GigWorkspace />} />
          <Route path="team/:memberId" element={<MemberLedger />} />
        </Route>
        <Route path="people" element={<Navigate to="/team" replace />} />
        <Route path="people/:memberId" element={<LegacyMemberRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <IosInstallSheet />
      <AndroidInstallSheet />
    </>
  );
}

function Gate() {
  const { state } = useAuth();
  switch (state.status) {
    case 'loading':
      return <SplashScreen />;
    case 'signed_out':
      return <SignInScreen />;
    case 'recovery':
      return <SetPasswordScreen email={state.email} />;
    case 'not_authorised':
      return <NotAuthorisedScreen email={state.email} wiped={state.wiped} />;
    case 'config_error':
      return <ConfigErrorScreen />;
    case 'ready':
      return <ReadyApp key={`${state.bandId}:${state.email}`} />;
  }
}

export default function App() {
  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <LanguageSync />
              <div className="app-backdrop" />
              <UpdateBanner />
              <ErrorBoundary>
                <Suspense fallback={<SplashScreen />}>
                  <Gate />
                </Suspense>
              </ErrorBoundary>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </MotionConfig>
    </I18nProvider>
  );
}
