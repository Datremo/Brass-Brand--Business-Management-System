import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, ChevronDown, Eye, EyeOff, Info, KeyRound, Languages, Loader2, Lock, Settings2, ShieldCheck, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Petals, RiseWords, useLean } from '@/components/Stage';
import { IosInstallSheet, isIos, isStandalone } from '@/components/InstallPrompt';
import { useI18n, type Lang } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { useIsDesktop } from '@/lib/use-media';
import { cn } from '@/lib/utils';
import { AppError } from '@/data/session';
import { getRememberMe } from '@/data/supabase';
import { MIN_PASSWORD, useAuth } from './AuthProvider';

/*
 * Signed-out screens. The band's photo and name carry the brand; the form stays plain white beside it.
 * Phone: photo on top, form sheet over it, always inside one screen. Desktop (≥1024px): photo panel | form.
 * All words are HTML (never baked into images).
 */

const calm = { type: 'spring', stiffness: 220, damping: 30, mass: 1 } as const;
const ASSET = {
  crest: '/login/crest.webp',
  heroMobile: '/login/hero-mobile.webp',
  heroDesktop: '/login/hero-desktop.webp',
  cap: '/login/cap.webp',
};

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

// ─── Shared brand pieces ────────────────────────────────────────────────────

const LANGS: { id: Lang; label: string }[] = [
  { id: 'mr', label: 'मराठी' },
  { id: 'en', label: 'English' },
];

/** Language dropdown (a real <select> under the pill, so it opens the phone's own picker). */
export function LanguageSelector({ tone }: { tone: 'dark' | 'light' }) {
  const { lang, setLang, t } = useI18n();
  const cur = LANGS.find((l) => l.id === lang) ?? LANGS[0];
  const dark = tone === 'dark';
  return (
    <label
      className={cn(
        'relative flex h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 text-[15px] font-semibold outline-none focus-within:ring-[3px] focus-within:ring-[#6b1226]/50',
        dark ? 'border border-white/40 bg-[#2a0710]/70 text-white' : 'border border-hairline-strong bg-white text-ink hover:bg-fill',
      )}
    >
      <Languages className={cn('h-5 w-5', !dark && 'text-primary')} strokeWidth={1.8} />
      <span className={cn(cur.id === 'mr' && 'deva')}>{cur.label}</span>
      <ChevronDown className="h-4 w-4 opacity-80" strokeWidth={2.4} />
      <select
        aria-label={t('login.lang')}
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
      >
        {LANGS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const BAND_MR = 'कोळी राजा ब्रास बँड';

/** The band's name over the photo. */
function BrandWords({ className }: { className?: string }) {
  return (
    <div className={className}>
      <h1 lang="mr" className="font-display text-balance text-[clamp(34px,min(10.4vw,6.4dvh),54px)] font-extrabold leading-[1.12] lg:max-w-[7em] lg:text-[clamp(48px,min(6vw,13dvh),112px)]">
        <RiseWords now delay={0.35} text={BAND_MR} wordClass="brass-text" />
      </h1>
      <p lang="en" className="text-[min(16px,4.2vw)] font-medium text-white/90 lg:mt-1 lg:text-[clamp(17px,1.5vw,24px)]">
        Koli Raja Brass Band
      </p>
    </div>
  );
}

/** The photo behind the name: it settles into place once, then leans a little with the mouse. */
function StagePhoto({ src, position, scrim }: { src: string; position: string; scrim: string }) {
  const lean = useLean(10);
  return (
    <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
      <motion.div style={{ x: lean.x, y: lean.y }} className="absolute -inset-4">
        <img src={src} alt="" fetchPriority="high" className={cn('push-in h-full w-full object-cover', position)} />
      </motion.div>
      <div className={cn('absolute inset-0', scrim)} />
      <Petals count={16} />
    </div>
  );
}

// ─── Phone and tablet frame ─────────────────────────────────────────────────

/** Photo and name take whatever height the form leaves, so signing in never needs scrolling.
 *  dense: the longer steps; on short phones the name moves up beside the crest. */
function MobileFrame({ children, dense }: { children: ReactNode; dense?: boolean }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip bg-[#2a0710] text-white">
      <header className="pt-safe px-safe relative flex flex-1 flex-col">
        <div className="absolute inset-x-0 -bottom-8 top-0 -z-10 sm:fixed sm:inset-0">
          <StagePhoto src={ASSET.heroMobile} position="object-[42%_26%]" scrim="bg-[linear-gradient(180deg,rgb(42_7_16/0.5)_0%,rgb(42_7_16/0.1)_26%,rgb(42_7_16/0.78)_66%,rgb(42_7_16/0.92)_100%)]" />
        </div>
        <div className="flex items-center gap-2.5 pt-[min(12px,1.4dvh)]">
          <img src={ASSET.crest} alt="" className="h-[clamp(40px,7dvh,64px)] w-auto" />
          {dense ? (
            <p lang="mr" className="font-display hidden max-w-[6em] text-[17px] font-bold leading-[1.15] text-[#f0c873] [@media(max-height:740px)]:block">
              {BAND_MR}
            </p>
          ) : null}
          <div className="ml-auto">
            <LanguageSelector tone="dark" />
          </div>
        </div>
        <BrandWords className={cn('mt-auto pb-[min(22px,2.4dvh)] pt-2 sm:mx-auto sm:w-[460px]', dense && '[@media(max-height:740px)]:hidden')} />
      </header>
      <motion.main
        initial={{ y: 48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ ...calm, delay: 0.1 }}
        className={cn(
          'w-full shrink-0 rounded-t-[26px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),min(18px,2.2dvh))] pt-[min(22px,2.6dvh)] text-ink sm:mx-auto sm:mb-[6dvh] sm:w-[460px] sm:rounded-[26px] sm:px-7',
          dense && '[@media(max-height:740px)]:mt-2.5',
        )}
      >
        {children}
      </motion.main>
      <IosInstallSheet />
    </div>
  );
}

// ─── Desktop frame ──────────────────────────────────────────────────────────

/** Shrinks the form just enough to fit a short window, so signing in never needs scrolling. */
function FitHeight({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => {
      // offsetHeight ignores the transform, so measuring never feeds back into itself.
      if (outer.current && inner.current) setScale(Math.max(0.6, Math.min(1, outer.current.clientHeight / inner.current.offsetHeight)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={outer} className="flex min-h-0 flex-1 items-center">
      <div ref={inner} className="mx-auto w-full max-w-[400px] shrink-0" style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}>
        {children}
      </div>
    </div>
  );
}

function DesktopFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  // This screen never scrolls: without the reserved scrollbar strip the white reaches the window's edge.
  useLayoutEffect(() => {
    document.documentElement.style.scrollbarGutter = 'auto';
    return () => {
      document.documentElement.style.scrollbarGutter = '';
    };
  }, []);
  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1.32fr)_minmax(440px,1fr)] overflow-hidden bg-white p-3 text-ink">
      <section className="relative isolate flex flex-col justify-between overflow-hidden rounded-[24px] bg-[#2a0710] p-[clamp(24px,3vw,56px)] text-white">
        <StagePhoto src={ASSET.heroDesktop} position="object-[40%_50%]" scrim="bg-[linear-gradient(to_top,rgb(42_7_16/0.94)_0%,rgb(42_7_16/0.62)_34%,rgb(42_7_16/0.06)_66%,rgb(42_7_16/0.4)_100%)]" />
        <img src={ASSET.crest} alt="" className="h-[clamp(56px,11dvh,104px)] w-auto self-start" />
        <div>
          <BrandWords />
          <p className="mt-[min(16px,1.8dvh)] max-w-[40ch] text-[clamp(15px,1.25vw,20px)] leading-relaxed text-white/90">{t('login.d.desc')}</p>
        </div>
      </section>
      <main className="flex min-h-0 flex-col px-[clamp(24px,4vw,72px)] pb-6 pt-2">
        <div className="flex shrink-0 justify-end">
          <LanguageSelector tone="light" />
        </div>
        <FitHeight>{children}</FitHeight>
      </main>
      <IosInstallSheet />
    </div>
  );
}

/** Page frame shared by every signed-out screen. The card's content changes; the brand stays. */
function LoginLayout({ children, dense }: { children: ReactNode; dense?: boolean }) {
  const desktop = useIsDesktop();
  return desktop ? <DesktopFrame>{children}</DesktopFrame> : <MobileFrame dense={dense}>{children}</MobileFrame>;
}

// ─── Card building blocks ──────────────────────────────────────────────────

function View({ id, children }: { id: string; children: ReactNode }) {
  return (
    <motion.div key={id} initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -22 }} transition={calm}>
      {children}
    </motion.div>
  );
}

function Heading({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="mb-[min(16px,1.6dvh)]">
      <h2 className="font-display text-[clamp(24px,3.9dvh,28px)] font-bold leading-[1.2] text-ink lg:text-[34px]">{title}</h2>
      {sub ? <p className="mt-1 text-[14px] leading-snug text-muted-strong lg:text-[15px]">{sub}</p> : null}
    </div>
  );
}

/** Main action on every auth step; spinner while busy. */
function SubmitPill({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy}
      className={cn(
        'group relative flex h-[min(54px,6.6dvh)] min-h-[48px] w-full items-center justify-center gap-2.5 overflow-hidden rounded-[13px] bg-primary px-6 text-[16.5px] font-semibold text-white lg:h-[52px]',
        'outline-none transition-[transform,background-color,color] duration-200 hover:bg-primary-hover focus-visible:ring-[3px] focus-visible:ring-primary/50 focus-visible:ring-offset-2 active:scale-[0.985]',
        // Light runs across the button once when the mouse arrives.
        'after:absolute after:inset-y-0 after:-left-1/3 after:w-1/4 after:-skew-x-12 after:bg-white/20 hover:enabled:after:left-[115%] hover:enabled:after:transition-[left] hover:enabled:after:duration-700',
        'disabled:cursor-not-allowed disabled:bg-[#efe7e9] disabled:text-[#85767b]',
      )}
    >
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
      <span>{children}</span>
      {!busy ? <ArrowRight className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} /> : null}
    </button>
  );
}

/** Second choice under the main action. */
function OutlinePill({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex h-[min(52px,6.2dvh)] min-h-[48px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-[13px] border border-hairline-strong bg-white px-4 text-[16px] font-semibold text-primary outline-none hover:bg-fill focus-visible:ring-[3px] focus-visible:ring-primary/40 lg:h-[52px]"
    >
      {icon}
      {label}
    </button>
  );
}

type Tone = 'error' | 'info' | 'offline';
function StatusNote({ tone, title, children }: { tone: Tone; title?: string; children: ReactNode }) {
  const Icon = tone === 'offline' ? WifiOff : title ? Lock : Info;
  return (
    <motion.p
      role={tone === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={calm}
      className={cn(
        'mt-4 flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-[14px] leading-snug',
        tone === 'error' && 'bg-[#7F1D1D]/[0.07] text-[#7F1D1D] ring-1 ring-[#7F1D1D]/15',
        tone === 'info' && 'bg-[#7a1730]/[0.07] text-[#5a0e1f] ring-1 ring-[#7a1730]/15',
        tone === 'offline' && 'bg-[#B88A35]/10 text-[#6b4e17] ring-1 ring-[#B88A35]/25',
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        {title ? <strong className="block font-semibold">{title}</strong> : null}
        {children}
      </span>
    </motion.p>
  );
}

function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} required value={value} onChange={(e) => onChange(e.target.value)} className="pr-14" />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? t('auth.hide') : t('auth.show')}
        className="press absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-muted hover:bg-fill"
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </div>
  );
}

function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press rounded-lg px-1 py-2.5 text-[14px] font-semibold text-[#7a1730] hover:text-[#560d1d]">
      {children}
    </button>
  );
}

function BackRow({ onClick, label }: { onClick: () => void; label?: string }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick} className="press -ml-2 -mt-1 mb-[min(4px,0.3dvh)] flex h-[clamp(32px,5dvh,40px)] items-center gap-1.5 rounded-xl px-2 text-[14px] font-semibold text-[#6b6165] hover:bg-[#1f1a1c]/5">
      <ArrowLeft className="h-4 w-4" />
      {label ?? t('auth.backToSignIn')}
    </button>
  );
}

// ─── Screens ────────────────────────────────────────────────────────────────

/** home = email + password; create → create_code; forgot → forgot_code. */
type Mode = 'home' | 'create' | 'create_code' | 'forgot' | 'forgot_code';

const RESEND_AFTER_S = 60;

/** Big single box for the 6-digit code; the OS can autofill it from the email/SMS. */
function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <Field label={t('auth.code')}>
      {(id) => (
        <Input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          placeholder="••••••"
          className="num h-14 text-center text-[26px] font-semibold tracking-[0.45em] placeholder:tracking-[0.45em]"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
      )}
    </Field>
  );
}

/** "Send a new code" with a countdown, so nobody hammers the email rate limit. */
function ResendRow({ onResend }: { onResend: () => Promise<void> }) {
  const { t } = useI18n();
  const [left, setLeft] = useState(RESEND_AFTER_S);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return (
    <div className="mt-2 text-center">
      <button
        type="button"
        disabled={left > 0 || busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onResend();
            setLeft(RESEND_AFTER_S);
          } finally {
            setBusy(false);
          }
        }}
        className="press num rounded-lg px-2 py-2.5 text-[14px] font-semibold text-[#7a1730] hover:text-[#560d1d] disabled:text-[#a3989c]"
      >
        {left > 0 ? t('auth.resendIn', { s: left }) : t('auth.resend')}
      </button>
    </div>
  );
}

function RememberMe({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <label className="flex min-h-10 cursor-pointer select-none items-center gap-3 text-[14px] text-[#574d51] lg:min-h-8">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 cursor-pointer rounded-md accent-[#7a1730]"
      />
      {t('auth.remember')}
    </label>
  );
}

export function SignInScreen() {
  const { t } = useI18n();
  const auth = useAuth();
  const online = useOnline();
  const [mode, setMode] = useState<Mode>('home');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(getRememberMe);
  const [busy, setBusy] = useState<null | 'demo' | 'form'>(null);
  const [error, setError] = useState<{ code: string; text: string } | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const go = (m: Mode, keep?: { info?: string }) => {
    setError(null);
    setInfo(keep?.info ?? null);
    setCode('');
    if (m === 'home' || m === 'create' || m === 'forgot') {
      setPassword('');
      setPassword2('');
    }
    setMode(m);
  };

  const showError = (err: unknown) => setError({ code: err instanceof AppError ? err.code : '', text: t(errorKey(err)) });

  const run = (kind: 'demo' | 'form', fn: () => Promise<unknown>) => async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(kind);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(null);
    }
  };

  const signIn = run('form', async () => {
    try {
      await auth.signInWithPassword(email, password, remember);
    } catch (err) {
      // Created a password but never typed the code: send a fresh one and go straight to the code box.
      if (err instanceof AppError && err.code === 'EMAIL_NOT_CONFIRMED') {
        await auth.resendSignupCode(email).catch(() => undefined);
        go('create_code', { info: t('auth.notConfirmedInfo') });
        return;
      }
      throw err;
    }
  });

  const onDemo = () => void run('demo', auth.startDemo)();

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const needsNet = !auth.isDemo && !online;
  const formBusy = busy === 'form';
  const newPasswordOk = password.length >= MIN_PASSWORD && password === password2;

  const emailField = (
    <Field label={t('auth.email')}>
      {(id) => (
        <Input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      )}
    </Field>
  );

  const newPasswordFields = (
    <>
      <Field label={t('auth.newPassword')} hint={t('auth.passwordHint')}>
        {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" />}
      </Field>
      <Field label={t('auth.confirmPassword')} error={password2 && password2 !== password ? t('auth.passwordsDiffer') : undefined}>
        {(id) => <PasswordInput id={id} value={password2} onChange={setPassword2} autoComplete="new-password" />}
      </Field>
    </>
  );

  /** The sign-in form itself: same on phones and desktop, only the frame around it changes. */
  const signInForm = (
    <form className="space-y-[min(14px,1.6dvh)]" onSubmit={signIn} noValidate>
      {emailField}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="signin-password" className="block text-sm font-medium text-ink">
            {t('auth.password')}
          </label>
          <button
            type="button"
            onClick={() => go('forgot')}
            className="press -my-2 rounded-lg px-1 py-2 text-[13.5px] font-semibold text-[#7a1730] hover:text-[#560d1d]"
          >
            {t('auth.forgot')}
          </button>
        </div>
        <PasswordInput id="signin-password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      <RememberMe checked={remember} onChange={setRemember} />
      <SubmitPill busy={formBusy} disabled={busy !== null || needsNet || !emailOk || !password}>
        {t('auth.signIn')}
      </SubmitPill>
    </form>
  );

  const firstTimeIcon = <KeyRound className="h-5 w-5" strokeWidth={1.8} />;

  const home = (
    <View id="home-m">
      <Heading title={t('login.mTitle')} sub={<span className="[@media(max-height:660px)]:hidden">{t('login.mSub')}</span>} />
      {signInForm}
      <div className="mt-[min(10px,1.2dvh)]">
        <OutlinePill icon={firstTimeIcon} label={t('auth.firstTimeShort')} onClick={() => go('create')} />
      </div>
      {auth.isDemo ? (
        <div className="-mb-1 mt-1 text-center">
          <LinkButton onClick={onDemo}>
            {busy === 'demo' ? <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin" /> : null}
            {t('login.demo')}
          </LinkButton>
        </div>
      ) : null}
      {isIos() && !isStandalone() ? <p className="mt-1 text-center text-[12.5px] leading-snug text-[#6b6165]">{t('auth.iosHint')}</p> : null}
    </View>
  );

  return (
    <LoginLayout dense={mode !== 'home'}>
      <AnimatePresence mode="wait" initial={false}>
        {mode === 'home' ? (
          home
        ) : mode === 'create' ? (
          <View id="create">
            <BackRow onClick={() => go('home')} />
            <Heading title={t('auth.createTitle')} sub={t('auth.createSub')} />
            <form
              className="space-y-[min(16px,1.5dvh)]"
              noValidate
              onSubmit={run('form', async () => {
                const r = await auth.signUpWithPassword(email, password, remember);
                if (r === 'verify_code') go('create_code', { info: auth.isDemo ? t('auth.demoCode') : undefined });
              })}
            >
              {emailField}
              {newPasswordFields}
              <RememberMe checked={remember} onChange={setRemember} />
              <SubmitPill busy={formBusy} disabled={busy !== null || needsNet || !emailOk || !newPasswordOk}>
                {t('auth.create')}
              </SubmitPill>
            </form>
          </View>
        ) : mode === 'create_code' ? (
          <View id="create_code">
            <BackRow onClick={() => go('create')} label={t('auth.changeEmail')} />
            <Heading title={t('auth.verifyTitle')} sub={t('auth.verifySub', { email: email.trim() })} />
            <form className="space-y-[min(16px,1.5dvh)]" noValidate onSubmit={run('form', () => auth.verifySignupCode(email, code))}>
              <CodeField value={code} onChange={setCode} />
              <SubmitPill busy={formBusy} disabled={busy !== null || needsNet || code.length !== 6}>
                {t('auth.verifyBtn')}
              </SubmitPill>
            </form>
            <ResendRow
              onResend={async () => {
                setError(null);
                try {
                  await auth.resendSignupCode(email);
                  setInfo(t('auth.codeResent'));
                } catch (err) {
                  showError(err);
                  throw err;
                }
              }}
            />
          </View>
        ) : mode === 'forgot' ? (
          <View id="forgot">
            <BackRow onClick={() => go('home')} />
            <Heading title={t('auth.resetTitle')} sub={t('auth.resetSub')} />
            <form
              className="space-y-[min(16px,1.5dvh)]"
              noValidate
              onSubmit={run('form', async () => {
                await auth.sendPasswordReset(email);
                go('forgot_code', { info: auth.isDemo ? t('auth.demoCode') : undefined });
              })}
            >
              {emailField}
              <SubmitPill busy={formBusy} disabled={busy !== null || needsNet || !emailOk}>
                {t('auth.sendReset')}
              </SubmitPill>
            </form>
          </View>
        ) : (
          <View id="forgot_code">
            <BackRow onClick={() => go('forgot')} label={t('auth.changeEmail')} />
            <Heading title={t('auth.resetCodeTitle')} sub={t('auth.resetCodeSub', { email: email.trim() })} />
            <form className="space-y-[min(16px,1.5dvh)]" noValidate onSubmit={run('form', () => auth.resetPasswordWithCode(email, code, password, remember))}>
              <CodeField value={code} onChange={setCode} />
              {newPasswordFields}
              <SubmitPill busy={formBusy} disabled={busy !== null || needsNet || code.length !== 6 || !newPasswordOk}>
                {t('auth.saveAndSignIn')}
              </SubmitPill>
            </form>
            <ResendRow
              onResend={async () => {
                setError(null);
                try {
                  await auth.sendPasswordReset(email);
                  setInfo(t('auth.codeResent'));
                } catch (err) {
                  showError(err);
                  throw err;
                }
              }}
            />
          </View>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {needsNet ? (
          <StatusNote key="offline" tone="offline">
            {t('login.offline')}
          </StatusNote>
        ) : error ? (
          error.code === 'NOT_ON_LIST' ? (
            <StatusNote key="restricted" tone="error" title={t('login.restrictedShort')}>
              {t('err.NOT_ON_LIST')}
            </StatusNote>
          ) : (
            <StatusNote key={error.text} tone="error">
              {error.text}
            </StatusNote>
          )
        ) : info ? (
          <StatusNote key={info} tone="info">
            {info}
          </StatusNote>
        ) : null}
      </AnimatePresence>
    </LoginLayout>
  );
}

/** A reset code worked but the new password didn't save: choose it again (already signed in). */
export function SetPasswordScreen({ email }: { email: string }) {
  const { t } = useI18n();
  const auth = useAuth();
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <LoginLayout>
      <Heading title={t('auth.setNewTitle')} sub={t('auth.setNewSub', { email })} />
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await auth.updatePassword(password);
          } catch (err) {
            setError(t(errorKey(err)));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('auth.newPassword')} hint={t('auth.passwordHint')}>
          {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="new-password" />}
        </Field>
        <Field label={t('auth.confirmPassword')} error={password2 && password2 !== password ? t('auth.passwordsDiffer') : undefined}>
          {(id) => <PasswordInput id={id} value={password2} onChange={setPassword2} autoComplete="new-password" />}
        </Field>
        <Button block size="lg" type="submit" disabled={busy || password.length < MIN_PASSWORD || password !== password2}>
          {t('auth.saveAndSignIn')}
        </Button>
      </form>
      <AnimatePresence>{error ? <StatusNote tone="error">{error}</StatusNote> : null}</AnimatePresence>
    </LoginLayout>
  );
}

/** "Private app — access restricted": no app UI at all, only the way back to sign-in. */
export function NotAuthorisedScreen({ email, wiped }: { email: string; wiped?: boolean }) {
  const { t } = useI18n();
  const auth = useAuth();
  return (
    <LoginLayout>
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7F1D1D]/[0.08] text-[#7F1D1D]">
          <Lock className="h-5 w-5" />
        </div>
        <img src={ASSET.cap} alt="" aria-hidden className="-mr-1 -mt-2 h-[72px] w-auto object-contain" />
      </div>
      <h2 className="mt-3 text-[clamp(24px,6.6vw,30px)] font-bold leading-tight tracking-[-0.02em]">{t('login.restrictedTitle')}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-[#6b6165] [overflow-wrap:anywhere]">{t('login.restrictedBody', { email })}</p>
      {wiped ? (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#1f1a1c]/[0.04] px-3.5 py-3 text-[13.5px] text-[#574d51]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B88A35]" />
          {t('login.restrictedWiped')}
        </p>
      ) : null}
      <Button block size="lg" className="mt-6 bg-[#5a0e1f] hover:bg-[#6b1226]" onClick={() => void auth.signOut().catch(() => undefined)}>
        {t('auth.tryAnother')}
      </Button>
    </LoginLayout>
  );
}

/** Production build without Supabase keys. */
export function ConfigErrorScreen() {
  const { t } = useI18n();
  return (
    <LoginLayout>
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#B88A35]/12 text-[#8a6420]">
        <Settings2 className="h-5 w-5" />
      </div>
      <h2 className="mt-4 text-[clamp(24px,6.6vw,30px)] font-bold leading-tight tracking-[-0.02em]">{t('login.configTitle')}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-[#6b6165]">{t('login.configBody')}</p>
    </LoginLayout>
  );
}
