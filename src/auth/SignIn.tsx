import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronDown,
  Cloud,
  CloudUpload,
  Coins,
  Eye,
  EyeOff,
  FlaskConical,
  Info,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  MailCheck,
  NotebookText,
  Settings2,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { IosInstallSheet, isIos, isStandalone } from '@/components/InstallPrompt';
import { useI18n, type Lang } from '@/i18n';
import type { StringKey } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { useIsDesktop } from '@/lib/use-media';
import { cn } from '@/lib/utils';
import { AppError } from '@/data/session';
import { getRememberMe } from '@/data/supabase';
import { MIN_PASSWORD, useAuth } from './AuthProvider';

/*
 * Login surface, built to the approved reference boards.
 * Mobile: dark festive hero (crest, gold title, feature tiles, trumpet + cap on velvet) with a light
 * card rising over it and a dusk procession along the bottom.
 * Desktop (≥1024px): full-bleed photo, brand story in the centre-left, frosted sign-in card on the right,
 * promise strip along the bottom.
 * All words are HTML (never baked into images); every photo/cutout keeps its aspect ratio.
 */

const calm = { type: 'spring', stiffness: 220, damping: 30, mass: 1 } as const;
const ASSET = {
  crest: '/login/crest.webp',
  heroMobile: '/login/hero-mobile.webp',
  heroDesktop: '/login/hero-desktop.webp',
  trumpet: '/login/trumpet.webp',
  procession: '/login/procession.webp',
  cap: '/login/cap.webp',
};

const goldText = 'bg-[linear-gradient(180deg,#fff1c7_0%,#f2cd73_38%,#d69a3a_72%,#b88a35_100%)] bg-clip-text text-transparent';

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

const LANGS: { id: Lang; label: string; badge: string }[] = [
  { id: 'mr', label: 'मराठी', badge: 'स' },
  { id: 'en', label: 'English', badge: 'A' },
];

/** Language dropdown (a real <select> under the pill, so it opens the phone's own picker). */
export function LanguageSelector({ tone }: { tone: 'dark' | 'light' }) {
  const { lang, setLang, t } = useI18n();
  const cur = LANGS.find((l) => l.id === lang) ?? LANGS[0];
  const dark = tone === 'dark';
  return (
    <label
      className={cn(
        'relative flex h-12 cursor-pointer items-center gap-2.5 rounded-full text-[15px] font-semibold outline-none focus-within:ring-[3px] focus-within:ring-[#6d5ce8]/50',
        dark ? 'border border-white/45 bg-[#120e2c]/45 pl-4 pr-3.5 text-white backdrop-blur-md' : 'border border-[#cbd5e1] bg-white/75 pl-1.5 pr-4 text-[#111827]',
      )}
    >
      {dark ? (
        <Languages className="h-[22px] w-[22px]" strokeWidth={1.8} />
      ) : (
        <span className="deva flex h-9 w-9 items-center justify-center rounded-full bg-[#1e1b4b] text-[15px] font-bold text-white">{cur.badge}</span>
      )}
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

function Swoosh({ className, tone = 'red' }: { className?: string; tone?: 'red' | 'violet' }) {
  const id = `sw-${tone}`;
  return (
    <svg aria-hidden viewBox="0 0 220 22" className={className} preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          {tone === 'red' ? (
            <>
              <stop offset="0" stopColor="#7F1D1D" stopOpacity="0.2" />
              <stop offset="0.45" stopColor="#dc2626" />
              <stop offset="1" stopColor="#7F1D1D" stopOpacity="0.15" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#4F46E5" />
              <stop offset="1" stopColor="#a855f7" stopOpacity="0.2" />
            </>
          )}
        </linearGradient>
      </defs>
      <path d="M4 16 C60 3 150 2 216 9 C150 7 70 9 4 16 Z" fill={`url(#${id})`} />
    </svg>
  );
}

function Crest({ className }: { className?: string }) {
  return (
    <img
      src={ASSET.crest}
      alt="कोळी राजा ब्रास बँड"
      width={560}
      height={450}
      decoding="async"
      className={cn('h-auto object-contain drop-shadow-[0_10px_30px_rgb(242_205_115/0.3)]', className)}
    />
  );
}

// ─── Mobile frame ───────────────────────────────────────────────────────────

const MOBILE_TILES: { icon: typeof Users; en: string; mr: string }[] = [
  { icon: Users, en: 'Roll Call', mr: 'हजेरी' },
  { icon: Coins, en: 'Payouts', mr: 'रक्कम वाटप' },
  { icon: CalendarDays, en: 'Sessions', mr: 'कार्यक्रम' },
  { icon: NotebookText, en: 'Band Ledger', mr: 'नोंदवही' },
];

function Palm({ flip, className }: { flip?: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 70 90" className={cn(className, flip && '-scale-x-100')} fill="#0c0920">
      <path d="M33 90 C35 70 38 52 35 36 L38 36 C41 52 39 72 37 90 Z" />
      <path d="M36 36 C26 24 12 24 2 34 C14 28 24 29 36 38 Z" />
      <path d="M36 36 C30 20 18 12 6 14 C18 18 26 24 35 38 Z" />
      <path d="M36 36 C38 20 46 10 58 8 C48 16 42 24 37 38 Z" />
      <path d="M36 36 C48 26 60 26 69 34 C58 30 48 31 37 39 Z" />
      <path d="M36 37 C44 40 52 48 54 58 C48 50 42 44 36 40 Z" />
      <path d="M36 37 C28 42 22 50 22 60 C26 52 30 46 36 40 Z" />
    </svg>
  );
}

/** Dusk horizon: palms, string lights and the band marching home. */
function DuskScene() {
  return (
    <div aria-hidden className="pointer-events-none relative h-[130px] overflow-hidden bg-[linear-gradient(180deg,#120e2c_0%,#271b4a_40%,#5b3463_74%,#b8684f_100%)]">
      <div className="absolute inset-x-0 bottom-[14px] h-[6px] bg-[radial-gradient(circle,#fcd34d_1.2px,transparent_1.8px)] bg-[length:13px_6px] opacity-75" />
      <Palm className="absolute bottom-2 left-[-6px] h-[86px] w-auto" />
      <Palm className="absolute bottom-2 left-[38px] h-[64px] w-auto" flip />
      <Palm className="absolute bottom-2 right-[30px] h-[70px] w-auto" />
      <Palm className="absolute bottom-2 right-[-8px] h-[92px] w-auto" flip />
      <img
        src={ASSET.procession}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute bottom-[12px] left-1/2 h-[64px] w-auto -translate-x-1/2 object-contain [filter:brightness(0)] opacity-90"
      />
      <div className="absolute inset-x-0 bottom-0 h-[14px] bg-[#0c0920]" />
    </div>
  );
}

/**
 * One screen on a phone: brand on top, the trumpet + cap "stage" takes whatever height is left,
 * and the sign-in card always sits fully inside the first view. Sizes scale with the screen height
 * (min of vw / vh), so short phones (iPhone SE) and tall ones both fit. The dusk scene follows below.
 */
function MobileFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-[#120e2c] text-white">
      <div className="relative isolate flex min-h-dvh flex-col">
        {/* Night backdrop: the top of the portrait photo, softened. */}
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[78%] overflow-hidden">
          <img src={ASSET.heroMobile} alt="" className="h-full w-full scale-110 object-cover object-[50%_0%] opacity-60 blur-[3px]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(18_14_44/0.55)_0%,rgb(30_20_70/0.55)_55%,#120e2c_100%)]" />
          <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-[#7c3aed]/30 blur-3xl" />
          <div className="absolute -right-24 top-64 h-64 w-64 rounded-full bg-[#f59e0b]/20 blur-3xl" />
        </div>

        <header className="pt-safe px-safe shrink-0">
          <div className="flex justify-end pt-[min(12px,1.4dvh)]">
            <LanguageSelector tone="dark" />
          </div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={calm} className="-mt-[min(26px,3dvh)] flex flex-col items-center text-center">
            <Crest className="w-[min(26vw,10.5dvh,124px)]" />
            <h1 className={cn('deva text-[min(9.4vw,4.5dvh,42px)] font-extrabold leading-[1.25] drop-shadow-[0_3px_10px_rgb(0_0_0/0.45)]', goldText)}>
              कोळी राजा ब्रास बँड
            </h1>
            <Swoosh className="-mt-1 h-[min(16px,1.9dvh)] w-[56%]" />
            <p className="mt-[min(6px,0.7dvh)] flex w-full max-w-[400px] items-center gap-3 text-[min(12.5px,3.2vw)] font-semibold tracking-[0.32em] text-white/90" lang="en">
              <span className="h-px flex-1 bg-white/45" />
              KOLI RAJA BRASS BAND
              <span className="h-px flex-1 bg-white/45" />
            </p>
            <p className="deva mx-auto mt-[min(10px,1.2dvh)] max-w-[32ch] text-[min(14.5px,1.8dvh)] leading-normal text-white/90 [@media(max-height:900px)]:hidden">
              हजेरी, शिफ्ट, रक्कम आणि संपूर्ण बँड व्यवस्थापन — आता एका स्मार्ट ॲपमध्ये.
            </p>
          </motion.div>
          <motion.ul
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...calm, delay: 0.12 }}
            className="mx-auto mt-[min(16px,1.8dvh)] grid max-w-[400px] grid-cols-4 gap-[clamp(8px,3vw,14px)] [@media(max-height:700px)]:hidden"
          >
            {MOBILE_TILES.map(({ icon: Icon, en, mr }) => (
              <li
                key={en}
                className="flex h-[min(78px,8.6dvh)] flex-col items-center justify-center gap-0.5 rounded-[14px] border border-white/30 bg-[#120e2c]/35 px-0.5 text-center backdrop-blur-sm"
              >
                <Icon className="h-[min(22px,2.5dvh)] w-[min(22px,2.5dvh)] text-white" strokeWidth={1.8} />
                <span className="mt-0.5 text-[min(11.5px,1.4dvh)] font-medium leading-tight text-white">{en}</span>
                <span className="deva text-[min(10.5px,1.3dvh)] leading-tight text-white/85">({mr})</span>
              </li>
            ))}
          </motion.ul>
        </header>

        {/* Stage: trumpet (left) and cap (right) resting on the card's top edge, sized to the space left. */}
        <div aria-hidden className="relative min-h-[74px] flex-1 [max-height:300px] [@media(max-height:720px)]:min-h-[64px]">
          <div className="absolute inset-0 overflow-hidden [mask-image:linear-gradient(180deg,transparent_0%,#000_40%)]">
            <img src={ASSET.heroMobile} alt="" className="h-full w-full object-cover object-[50%_62%] opacity-80" />
          </div>
          <motion.img
            src={ASSET.trumpet}
            alt=""
            decoding="async"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...calm, delay: 0.22 }}
            className="pointer-events-none absolute bottom-[-6px] left-[1%] z-[11] h-[74%] max-h-[150px] w-auto max-w-[64%] -scale-x-100 rotate-[-7deg] object-contain drop-shadow-[0_14px_20px_rgb(0_0_0/0.55)]"
          />
          <motion.img
            src={ASSET.cap}
            alt=""
            decoding="async"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...calm, delay: 0.3 }}
            className="pointer-events-none absolute bottom-[-16px] right-[2%] z-[11] h-[118%] max-h-[210px] w-auto max-w-[44%] object-contain drop-shadow-[0_14px_20px_rgb(0_0_0/0.55)]"
          />
        </div>

        <main className="px-safe relative z-10 shrink-0 pb-[max(env(safe-area-inset-bottom),12px)]">
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...calm, delay: 0.08 }}
            className="mx-auto w-full max-w-[460px] rounded-[28px] bg-[linear-gradient(180deg,#fbfaff,#f4f2fb)] p-[min(20px,2.4dvh)] px-5 text-[#111827] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/70 min-[400px]:px-6"
          >
            {children}
          </motion.div>
        </main>
      </div>
      <DuskScene />
      <IosInstallSheet />
    </div>
  );
}

/** Three promises along the bottom of the mobile card (home view). */
function CardTrustRow() {
  const { t } = useI18n();
  const items: { icon: typeof Wifi; a: StringKey; b: StringKey }[] = [
    { icon: WifiOff, a: 'login.r.offline', b: 'login.r.offlineSub' },
    { icon: Cloud, a: 'login.r.backup', b: 'login.r.backupSub' },
    { icon: ShieldCheck, a: 'login.r.private', b: 'login.r.privateSub' },
  ];
  return (
    <ul className="mt-[min(10px,1.2dvh)] flex items-stretch [@media(max-height:960px)]:hidden border-t border-[#111827]/8 pt-[min(12px,1.4dvh)]">
      {items.map(({ icon: Icon, a, b }, i) => (
        <li key={a} className={cn('flex flex-1 items-center justify-center gap-1.5 px-0.5', i > 0 && 'border-l border-[#111827]/12')}>
          <Icon className="h-5 w-5 shrink-0 text-[#1f2937]" strokeWidth={1.6} />
          <span className="min-w-0 whitespace-nowrap text-[11px] leading-[1.3] text-[#1f2937]">
            <span className="block font-medium">{t(a)}</span>
            <span className="block">{t(b)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ─── Desktop frame ──────────────────────────────────────────────────────────

const DESK_TILES: { icon: typeof Users; key: StringKey; tone: string }[] = [
  { icon: Users, key: 'login.d.f1', tone: 'text-[#a78bfa] bg-[#7c3aed]/[0.16] border-[#a78bfa]/35' },
  { icon: Coins, key: 'login.d.f2', tone: 'text-[#fbbf24] bg-[#b45309]/[0.2] border-[#fbbf24]/35' },
  { icon: BookOpen, key: 'login.d.f3', tone: 'text-[#60a5fa] bg-[#2563eb]/[0.16] border-[#60a5fa]/35' },
  { icon: CloudUpload, key: 'login.d.f4', tone: 'text-[#4ade80] bg-[#16a34a]/[0.14] border-[#4ade80]/30' },
];

function DesktopFooter() {
  const { t } = useI18n();
  const items: { icon: typeof Lock; key: StringKey }[] = [
    { icon: Lock, key: 'login.foot.secure' },
    { icon: CloudUpload, key: 'login.foot.backup' },
    { icon: Wifi, key: 'login.foot.offline' },
    { icon: Zap, key: 'login.foot.fast' },
  ];
  return (
    <footer className="relative mx-[4vw] shrink-0 border-t border-white/15 py-[min(20px,2vh)]">
      <ul className="flex flex-wrap items-center justify-center gap-y-2">
        {items.map(({ icon: Icon, key }, i) => (
          <li key={key} className={cn('flex items-center gap-3 px-[clamp(16px,2.6vw,48px)] text-[clamp(13px,min(1.1vw,1.9vh),16px)] text-white/85', i > 0 && 'border-l border-white/25')}>
            <Icon className="h-[22px] w-[22px] text-white/90" strokeWidth={1.7} />
            {t(key)}
          </li>
        ))}
      </ul>
    </footer>
  );
}

/** Faint band silhouettes and soft waves at the foot of the desktop card. */
function CardFoot() {
  return (
    <div aria-hidden className="pointer-events-none relative -mx-[clamp(28px,2.8vw,52px)] mt-auto h-[min(104px,8.5vh)] min-h-[44px] shrink-0 overflow-hidden rounded-b-[40px] pt-[min(20px,2vh)]">
      <img
        src={ASSET.procession}
        alt=""
        decoding="async"
        className="absolute bottom-[min(26px,2.6vh)] right-[8%] h-[min(96px,9.5vh)] w-auto object-contain opacity-[0.09] [filter:brightness(0)]"
      />
      <svg viewBox="0 0 600 80" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[64px] w-full">
        <path d="M0 50 C120 20 240 70 360 44 C460 22 540 34 600 26 L600 80 L0 80 Z" fill="#ede9fe" opacity="0.8" />
        <path d="M0 64 C140 44 260 78 400 58 C480 47 550 52 600 46 L600 80 L0 80 Z" fill="#fde7d9" opacity="0.75" />
      </svg>
    </div>
  );
}

function DesktopFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="relative isolate flex h-dvh flex-col overflow-hidden bg-[#161130] text-white">
      <div aria-hidden className="absolute inset-0 -z-10">
        <img src={ASSET.heroDesktop} alt="" className="h-full w-full scale-[1.04] object-cover object-[0%_50%] blur-[3px]" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(22_16_48/0.3)_0%,rgb(22_16_48/0.74)_20%,rgb(24_18_54/0.8)_52%,rgb(30_22_62/0.62)_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_40%,rgb(109_40_217/0.18),transparent_60%)]" />
      </div>

      {/* Foreground brass: only the bell shows, at the left edge. */}
      <motion.img
        src={ASSET.trumpet}
        alt=""
        aria-hidden
        decoding="async"
        initial={{ opacity: 0, x: -40, rotate: -8 }}
        animate={{ opacity: 1, x: 0, rotate: -14 }}
        transition={{ ...calm, delay: 0.2 }}
        className="pointer-events-none absolute left-[calc(clamp(560px,44vw,860px)*-0.7)] top-[24%] -z-[5] w-[clamp(560px,44vw,860px)] object-contain drop-shadow-[0_24px_40px_rgb(0_0_0/0.6)]"
      />

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(420px,min(560px,40vw))] items-center gap-[4vw] py-[3vh] pl-[clamp(120px,11vw,240px)] pr-[3.5vw]">
        <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={calm} className="mx-auto flex w-full max-w-[640px] flex-col items-center text-center">
          <Crest className="w-[min(10vw,16vh,180px)]" />
          <h1 className="deva mt-1 text-[min(4.6vw,7.2vh,80px)] font-extrabold leading-[1.08] text-white drop-shadow-[0_4px_18px_rgb(0_0_0/0.5)]">
            कोळी राजा
            <br />
            ब्रास बँड
          </h1>
          <Swoosh className="-mt-1 h-[min(16px,1.8vh)] w-[44%]" />
          <p className="mt-[min(16px,1.6vh)] text-[min(1.15vw,2vh,19px)] font-medium tracking-[0.5em] text-white/90" lang="en">
            BAND MANAGEMENT OS
          </p>
          <div aria-hidden className="mt-[min(12px,1.2vh)] flex items-center gap-2">
            <span className="h-px w-20 bg-gradient-to-r from-transparent to-[#e7bd62]" />
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-2.5 w-2.5 rotate-45 border-2 border-[#e7bd62]" />
            ))}
            <span className="h-px w-20 bg-gradient-to-l from-transparent to-[#e7bd62]" />
          </div>
          <p className="mt-[min(20px,2vh)] max-w-[34ch] text-[clamp(15px,min(1.35vw,2.3vh),22px)] leading-relaxed text-white/90">{t('login.d.desc')}</p>
          <ul className="mt-[min(32px,3.2vh)] grid w-full grid-cols-4 gap-[min(16px,1.2vw)]">
            {DESK_TILES.map(({ icon: Icon, key, tone }) => (
              <li key={key} className={cn('flex h-[min(132px,14.5vh)] flex-col items-center justify-center gap-[min(12px,1.2vh)] rounded-[16px] border px-2 backdrop-blur-sm', tone)}>
                <Icon className="h-[min(40px,4.2vh)] w-[min(40px,4.2vh)]" strokeWidth={1.6} />
                <span className="text-[clamp(12.5px,min(1.05vw,1.75vh),15px)] font-semibold leading-snug text-white">{t(key)}</span>
              </li>
            ))}
          </ul>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...calm, delay: 0.1 }}
          className="relative max-h-full w-full overflow-y-auto overflow-x-hidden rounded-[40px] [scrollbar-width:none] bg-[linear-gradient(160deg,rgb(255_255_255/0.95),rgb(250_246_255/0.9)_55%,rgb(255_247_242/0.9))] flex flex-col px-[clamp(28px,2.8vw,52px)] pt-[min(72px,6.4vh)] text-[#111827] shadow-[0_40px_90px_-30px_rgb(0_0_0/0.65)] ring-1 ring-white/70 backdrop-blur-2xl"
        >
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-[26rem] rounded-full bg-[#fbcfe8]/40 blur-3xl" />
          <div className="absolute right-6 top-6">
            <LanguageSelector tone="light" />
          </div>
          <div className="relative">{children}</div>
          {/* In the flow, after the content: it can only ever sit below the last row, never over it. */}
          <CardFoot />
        </motion.section>
      </div>
      <DesktopFooter />
      <IosInstallSheet />
    </div>
  );
}

/** Page frame shared by every signed-out screen. The card's content changes; the brand stays. */
function LoginLayout({ children }: { children: ReactNode }) {
  const desktop = useIsDesktop();
  return desktop ? <DesktopFrame>{children}</DesktopFrame> : <MobileFrame>{children}</MobileFrame>;
}

// ─── Card building blocks ──────────────────────────────────────────────────

function View({ id, children }: { id: string; children: ReactNode }) {
  return (
    <motion.div key={id} initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -22 }} transition={calm}>
      {children}
    </motion.div>
  );
}

function Heading({ icon, title, sub }: { icon?: ReactNode; title: string; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      {icon ? <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#4F46E5]/10 text-[#4F46E5]">{icon}</div> : null}
      <h2 className="text-[clamp(25px,7vw,30px)] font-bold leading-[1.2] tracking-[-0.02em] text-[#111827] lg:text-[clamp(32px,2.6vw,38px)]">{title}</h2>
      {sub ? <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] lg:text-[16.5px]">{sub}</p> : null}
    </div>
  );
}

/** Main action on every auth step: violet-to-navy pill (taller on desktop), spinner while busy. */
function SubmitPill({ busy, disabled, children }: { busy: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy}
      className={cn(
        'group relative flex h-[min(54px,6.6dvh)] min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full px-6 text-[17px] font-semibold text-white lg:h-[min(60px,7vh)] lg:text-[18px]',
        'bg-[linear-gradient(90deg,#5a3bc0_0%,#3b2a8c_48%,#1c1a4a_100%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_14px_28px_-12px_rgb(60_40_160/0.7)]',
        'outline-none transition-[transform,filter,opacity] duration-200 hover:brightness-110 focus-visible:ring-[3px] focus-visible:ring-[#6d5ce8]/60 focus-visible:ring-offset-2 active:scale-[0.985]',
        'disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:brightness-100',
      )}
    >
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
      <span>{children}</span>
      {!busy ? <ArrowRight className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} /> : null}
    </button>
  );
}

function OrDivider({ bold, compact }: { bold?: boolean; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={cn('flex items-center gap-4', compact ? 'my-[min(12px,1.4dvh)] text-[13.5px]' : 'my-[min(20px,2vh)] text-[15px]', bold ? 'font-bold text-[#111827]' : 'font-medium text-[#64748B]')}>
      <span className="h-px flex-1 bg-[#111827]/12" />
      {t('login.or')}
      <span className="h-px flex-1 bg-[#111827]/12" />
    </div>
  );
}

/** Mobile secondary: outlined violet pill. */
function OutlinePill({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex h-[min(52px,6.2dvh)] min-h-[48px] w-full items-center justify-center gap-3 rounded-full border-[1.5px] border-[#5a3bc0] bg-white/60 px-4 text-[16px] font-semibold whitespace-nowrap text-[#4527a0] outline-none hover:bg-[#5a3bc0]/[0.05] focus-visible:ring-[3px] focus-visible:ring-[#6d5ce8]/40"
    >
      {icon}
      {label}
    </button>
  );
}

/** Desktop secondary: bordered row with icon | title + line, arrow. */
function OutlineRow({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex min-h-[min(76px,8.4vh)] w-full items-center rounded-[18px] border border-[#cbd5e1] bg-white/80 py-2 pr-6 text-left outline-none transition-colors hover:border-[#6366f1]/50 hover:bg-white focus-visible:ring-[4px] focus-visible:ring-[#6366f1]/25"
    >
      <span className="flex w-[76px] shrink-0 justify-center text-[#312e81]">{icon}</span>
      <span className="h-9 w-px bg-[#e2e8f0]" />
      <span className="min-w-0 flex-1 pl-5">
        <span className="block text-[19px] font-bold text-[#111827]">{title}</span>
        {sub ? <span className="block text-[13.5px] leading-snug text-[#475569] [@media(max-height:800px)]:hidden">{sub}</span> : null}
      </span>
      <ArrowRight className="h-6 w-6 shrink-0 text-[#111827]" strokeWidth={2} />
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
        tone === 'info' && 'bg-[#4F46E5]/[0.07] text-[#3730a3] ring-1 ring-[#4F46E5]/15',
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
    <button type="button" onClick={onClick} className="press rounded-lg px-1 py-2.5 text-[14px] font-semibold text-[#4F46E5] hover:text-[#4338ca]">
      {children}
    </button>
  );
}

function BackRow({ onClick, label }: { onClick: () => void; label?: string }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick} className="press -ml-2 mb-3 flex h-11 items-center gap-1.5 rounded-xl px-2 text-[14px] font-semibold text-[#64748B] hover:bg-[#111827]/5">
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
        className="press num rounded-lg px-2 py-2.5 text-[14px] font-semibold text-[#4F46E5] hover:text-[#4338ca] disabled:text-[#94a3b8]"
      >
        {left > 0 ? t('auth.resendIn', { s: left }) : t('auth.resend')}
      </button>
    </div>
  );
}

function RememberMe({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <label className="flex min-h-11 cursor-pointer select-none items-center gap-3 text-[14.5px] text-[#334155] lg:min-h-9">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 cursor-pointer rounded-md accent-[#4F46E5]"
      />
      {t('auth.remember')}
    </label>
  );
}

export function SignInScreen() {
  const { t } = useI18n();
  const auth = useAuth();
  const online = useOnline();
  const desktop = useIsDesktop();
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
  const demoIcon = busy === 'demo' ? <Loader2 className="h-6 w-6 animate-spin" /> : <FlaskConical className="h-6 w-6" strokeWidth={1.8} />;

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
            className="press -my-2 rounded-lg px-1 py-2 text-[13.5px] font-semibold text-[#4F46E5] hover:text-[#4338ca]"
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

  const firstTimeIcon = <KeyRound className={desktop ? 'h-6 w-6' : 'h-5 w-5'} strokeWidth={1.8} />;

  const home = desktop ? (
    <View id="home-d">
      <h2 className="text-[min(2.9vw,5vh,44px)] font-extrabold leading-[1.1] tracking-[-0.025em] text-[#111827]">{t('login.dTitle')}</h2>
      <Swoosh tone="violet" className="-mt-0.5 h-[10px] w-[150px]" />
      <p className="mt-[min(12px,1.2vh)] max-w-[40ch] text-[clamp(14.5px,min(1.2vw,1.9vh),18px)] leading-relaxed text-[#475569] [@media(max-height:780px)]:hidden">{t('login.dSub')}</p>
      <div className="mt-[min(24px,2.2vh)]">{signInForm}</div>
      <p className="mx-auto mt-[min(14px,1.4vh)] flex w-fit items-center gap-2.5 rounded-full bg-[#ecfdf3] px-5 py-[min(8px,0.8vh)] text-[14px] text-[#14532d] ring-1 ring-[#bbf7d0]">
        <ShieldCheck className="h-5 w-5 shrink-0 fill-[#16a34a] text-white" />
        {t('login.approved')}
      </p>
      <OrDivider bold compact />
      <div className="grid gap-3">
        <OutlineRow icon={firstTimeIcon} title={t('auth.firstTime')} sub={t('auth.firstTimeSub')} onClick={() => go('create')} />
        {auth.isDemo ? <OutlineRow icon={demoIcon} title={t('login.demoDesk')} sub={t('login.demoSubDesk')} onClick={onDemo} /> : null}
      </div>
    </View>
  ) : (
    <View id="home-m">
      <div className="mb-[min(14px,1.6dvh)] text-center">
        <h2 className="text-[min(23px,5.9vw,2.9dvh)] font-bold leading-tight tracking-[-0.02em] text-[#111827]">{t('login.mTitle')}</h2>
        <p className="mt-1 text-[min(14.5px,1.8dvh)] text-[#475569]">{t('login.mSub')}</p>
      </div>
      {signInForm}
      <div className="mt-[min(10px,1.2dvh)]">
        <OutlinePill icon={firstTimeIcon} label={t('auth.firstTimeShort')} onClick={() => go('create')} />
      </div>
      {auth.isDemo ? (
        <div className="-mb-1 mt-1 text-center">
          <LinkButton onClick={onDemo}>{t('login.demo')}</LinkButton>
        </div>
      ) : null}
      {isIos() && !isStandalone() ? <p className="mt-1 text-center text-[12.5px] leading-snug text-[#64748B]">{t('auth.iosHint')}</p> : null}
      <CardTrustRow />
    </View>
  );

  return (
    <LoginLayout>
      <AnimatePresence mode="wait" initial={false}>
        {mode === 'home' ? (
          home
        ) : mode === 'create' ? (
          <View id="create">
            <BackRow onClick={() => go('home')} />
            <Heading icon={<KeyRound className="h-5 w-5" />} title={t('auth.createTitle')} sub={t('auth.createSub')} />
            <form
              className="space-y-4"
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
            <Heading icon={<MailCheck className="h-5 w-5" />} title={t('auth.verifyTitle')} sub={t('auth.verifySub', { email: email.trim() })} />
            <form className="space-y-4" noValidate onSubmit={run('form', () => auth.verifySignupCode(email, code))}>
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
            <Heading icon={<KeyRound className="h-5 w-5" />} title={t('auth.resetTitle')} sub={t('auth.resetSub')} />
            <form
              className="space-y-4"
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
            <Heading icon={<MailCheck className="h-5 w-5" />} title={t('auth.resetCodeTitle')} sub={t('auth.resetCodeSub', { email: email.trim() })} />
            <form className="space-y-4" noValidate onSubmit={run('form', () => auth.resetPasswordWithCode(email, code, password, remember))}>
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
      <Heading icon={<KeyRound className="h-5 w-5" />} title={t('auth.setNewTitle')} sub={t('auth.setNewSub', { email })} />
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
      <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] [overflow-wrap:anywhere]">{t('login.restrictedBody', { email })}</p>
      {wiped ? (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#111827]/[0.04] px-3.5 py-3 text-[13.5px] text-[#334155]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B88A35]" />
          {t('login.restrictedWiped')}
        </p>
      ) : null}
      <Button block size="lg" className="mt-6 bg-[#1e1b4b] hover:bg-[#312e81]" onClick={() => void auth.signOut().catch(() => undefined)}>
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
      <p className="mt-2 text-[15px] leading-relaxed text-[#64748B]">{t('login.configBody')}</p>
    </LoginLayout>
  );
}

/** Session restoring / opening the band. */
export function SplashScreen() {
  const { t } = useI18n();
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center gap-5 bg-[radial-gradient(ellipse_at_50%_40%,#2a1f5c_0%,#120e2c_70%)] px-6 text-white">
      <motion.img
        src={ASSET.crest}
        alt=""
        className="w-[clamp(120px,34vw,168px)] object-contain drop-shadow-[0_10px_40px_rgb(242_205_115/0.35)]"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: [1, 1.03, 1] }}
        transition={{ opacity: { duration: 0.4 }, scale: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } }}
      />
      <p className="flex items-center gap-2 text-[14px] text-white/70" role="status">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('login.restoring')}
      </p>
    </div>
  );
}
