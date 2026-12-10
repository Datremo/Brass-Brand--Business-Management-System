import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AlertCircle, ArrowRight, CalendarDays, ChevronDown, CircleCheck, MapPin, MoreHorizontal, PartyPopper, Plus, Users, Wallet, X } from 'lucide-react';
import { motion } from 'motion/react';
import { TrumpetArt } from '@/components/Art';
import { InstallCard } from '@/components/InstallPrompt';
import { BrandBar, PageHero } from '@/components/PageTop';
import { Button } from '@/components/ui/button';
import { EmptyState, Pill, Skeleton } from '@/components/ui/controls';
import { useBand, useCeremonies, useGigList, type GigListItem } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { formatRupees } from '@/lib/money';
import { inPeriod, monthOf, seasonOf, type Period } from '@/lib/season';
import { cn, todayISO } from '@/lib/utils';
import { ceremonyLabel, DateTile, gigHeadline, gigStatus, gigSubline } from './gig-ui';
import { NewGigSheet, useNewGigSheet } from './NewGigSheet';
import { OrderMenuSheet, useOrderMenu } from './OrderMenu';
import { useDues, type Dues, type GigDues } from '@/features/payments/use-dues';

type StatusFilter = 'all' | 'open' | 'finalized' | 'cancelled';
type PeriodFilter = 'all' | 'month' | 'season';

const isOpen = (g: GigListItem) => g.gig.status === 'draft' || g.gig.status === 'reopened';

export function GigsList() {
  const { t } = useI18n();
  const gigs = useGigList();
  const band = useBand();
  const newGig = useNewGigSheet();
  // Home-screen shortcut "New order" opens /?new=1: swap it for the sheet (Back then closes it).
  const [params] = useSearchParams();
  const navigate = useNavigate();
  useEffect(() => {
    if (params.get('new') !== '1') return;
    // Two steps: plain list underneath, sheet on top, so closing the sheet lands on the list (not out of the app).
    navigate('/', { replace: true });
    navigate('/', { state: { sheets: ['new-gig'] } });
  }, [params, navigate]);
  const dues = useDues();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [day, setDay] = useState<string | null>(null);

  const inRange = useMemo(() => {
    if (!gigs) return undefined;
    const today = todayISO();
    const p: Period | null = period === 'month' ? monthOf(today) : period === 'season' ? seasonOf(today, band?.season_start_month ?? 11) : null;
    // A picked date wins over the range.
    return gigs.filter((g) => (day ? g.gig.gig_date === day : inPeriod(g.gig.gig_date, p)));
  }, [gigs, period, day, band?.season_start_month]);

  const counts = useMemo(
    () => ({
      all: inRange?.filter((g) => g.gig.status !== 'cancelled').length ?? 0,
      open: inRange?.filter(isOpen).length ?? 0,
      finalized: inRange?.filter((g) => g.gig.status === 'finalized').length ?? 0,
      cancelled: inRange?.filter((g) => g.gig.status === 'cancelled').length ?? 0,
    }),
    [inRange],
  );

  const filtered = useMemo(
    () =>
      inRange?.filter((g) => {
        if (status === 'open') return isOpen(g);
        if (status === 'finalized') return g.gig.status === 'finalized';
        if (status === 'cancelled') return g.gig.status === 'cancelled';
        // "All" = the live list: cancelled orders sit under their own filter.
        return g.gig.status !== 'cancelled';
      }),
    [inRange, status],
  );

  const create = (
    <button
      type="button"
      onClick={() => newGig.open()}
      aria-label={t('gigs.create')}
      className="press flex h-11 items-center gap-1.5 rounded-full bg-gradient-to-b from-[#2c4690] to-primary-ink pl-3 pr-4 text-[14.5px] font-semibold text-white shadow-[0_6px_16px_rgb(24_40_90/0.3),inset_0_1px_0_rgb(255_255_255/0.18)] lg:h-12 lg:pl-4 lg:pr-5 lg:text-[15.5px]"
    >
      <Plus className="h-5 w-5" strokeWidth={2.4} />
      <span className="whitespace-nowrap">{t('gigs.create')}</span>
    </button>
  );

  return (
    <>
      <BrandBar />
      <PageHero title={t('gigs.title')} subtitle={t('gigs.subtitle')} action={create} />

      <main className="px-safe pb-6 lg:px-8">
        {gigs && gigs.length > 0 ? (
          <div className="no-scrollbar -mx-4 flex items-center gap-1 overflow-x-auto px-4 pb-0.5 pt-3 min-[400px]:gap-2 lg:mx-0 lg:px-0">
            {(['all', 'open', 'finalized', 'cancelled'] as const)
              .filter((s) => s !== 'cancelled' || counts.cancelled > 0 || status === 'cancelled')
              .map((s) => (
                <FilterChip key={s} selected={status === s} count={s === 'all' ? undefined : counts[s]} onClick={() => setStatus(s)}>
                  {t(`gigs.filter.${s}`)}
                </FilterChip>
              ))}
            <DateFilter period={period} onPeriod={setPeriod} day={day} onDay={setDay} />
          </div>
        ) : null}

        {dues && dues.gigs.length > 0 ? <PaymentsBanner dues={dues} /> : null}

        {filtered === undefined ? (
          <div className="grid gap-3 pt-4 lg:grid-cols-2 2xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[92px] rounded-[18px]" />
            ))}
          </div>
        ) : gigs!.length === 0 ? (
          <>
            <EmptyState
              art={<TrumpetArt />}
              title={t('gigs.empty')}
              body={t('gigs.emptyBody')}
              action={
                <Button block size="lg" onClick={() => newGig.open()}>
                  <Plus className="h-5 w-5" />
                  {t('gigs.create')}
                </Button>
              }
            />
            <InstallCard />
          </>
        ) : filtered.length === 0 ? (
          <p className="py-16 text-center text-[15px] text-muted">{t('gigs.noMatch')}</p>
        ) : (
          <ul className="grid gap-2.5 pt-3 lg:grid-cols-2 lg:items-start lg:gap-3 2xl:grid-cols-3">
            {filtered.map((item, i) => (
              <OrderCard key={item.gig.id} item={item} pay={dues?.byGig.get(item.gig.id)} index={i} />
            ))}
          </ul>
        )}
      </main>
      <NewGigSheet />
      <OrderMenuSheet />
    </>
  );
}

function FilterChip({ selected, count, onClick, children }: { selected: boolean; count?: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        tick(6);
        onClick();
      }}
      className={cn(
        'press flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[14px] font-semibold min-[400px]:gap-1.5 min-[400px]:px-3.5 min-[400px]:text-[14.5px]',
        selected ? 'bg-primary-ink text-white shadow-[0_6px_14px_rgb(24_40_90/0.28)]' : 'border border-hairline-strong bg-card text-ink',
      )}
    >
      {children}
      {count !== undefined ? (
        <span className={cn('num min-w-5 rounded-full px-1.5 py-px text-center text-[12px] font-bold', selected ? 'bg-white/20 text-white' : 'bg-primary-soft text-primary-ink')}>{count}</span>
      ) : null}
    </button>
  );
}

/**
 * One compact date control: All dates / This month / This season / Pick a date… (the phone's own calendar).
 * A picked day shows as "14 Dec ×". Kept small so every filter fits on one line on a phone.
 */
function DateFilter({ period, onPeriod, day, onDay }: { period: PeriodFilter; onPeriod: (p: PeriodFilter) => void; day: string | null; onDay: (d: string | null) => void }) {
  const { t, formatDate } = useI18n();
  const dateRef = useRef<HTMLInputElement>(null);
  const openCalendar = () => {
    const el = dateRef.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };
  const label = period === 'month' ? t('gigs.short.month') : period === 'season' ? t('gigs.short.season') : null;
  const active = !!day || period !== 'all';

  return (
    <span
      className={cn(
        'press relative ml-auto flex h-10 shrink-0 items-center rounded-full text-[14px] font-semibold',
        active ? 'bg-primary-ink text-white shadow-[0_6px_14px_rgb(24_40_90/0.28)]' : 'border border-hairline-strong bg-card text-ink',
      )}
    >
      {day ? (
        <>
          <button type="button" onClick={openCalendar} aria-label={t('gigs.pickDate')} className="flex h-full items-center gap-1 pl-2.5 pr-0.5 min-[400px]:gap-1.5 min-[400px]:pl-3">
            <CalendarDays className="hidden h-[17px] w-[17px] text-[#f3cf86] min-[400px]:block" />
            <span className="num whitespace-nowrap">{formatDate(day, { day: 'numeric', month: 'short' })}</span>
          </button>
          <button
            type="button"
            aria-label={t('gigs.clearDate')}
            onClick={() => {
              tick(5);
              onDay(null);
            }}
            className="mr-0.5 flex h-8 w-7 items-center justify-center rounded-full hover:bg-white/15 min-[400px]:mr-1 min-[400px]:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </>
      ) : (
        <label className="relative flex h-full cursor-pointer items-center gap-1 pl-2.5 pr-2 min-[400px]:pl-3 min-[400px]:pr-2.5">
          <CalendarDays className={cn('h-[17px] w-[17px]', active ? 'text-[#f3cf86]' : 'text-primary')} />
          {label ? <span className="whitespace-nowrap">{label}</span> : null}
          <ChevronDown className={cn('h-4 w-4', active ? 'text-white/70' : 'text-muted')} />
          <select
            aria-label={t('gigs.filter.allDates')}
            value={period}
            onChange={(e) => {
              tick(6);
              const v = e.target.value;
              if (v === 'pick') {
                openCalendar();
                return;
              }
              onPeriod(v as PeriodFilter);
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            <option value="all">{t('gigs.filter.allDates')}</option>
            <option value="month">{t('gigs.filter.month')}</option>
            <option value="season">{t('gigs.filter.season')}</option>
            <option value="pick">{t('gigs.pickDateMenu')}</option>
          </select>
        </label>
      )}
      <input
        ref={dateRef}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={day ?? ''}
        onChange={(e) => {
          tick(6);
          onDay(e.target.value || null);
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-px w-px opacity-0"
      />
    </span>
  );
}

/** How much is still owed across all finished orders; one tap to Payments. */
function PaymentsBanner({ dues }: { dues: Dues }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const done = dues.totalDuePaise === 0;
  if (done) {
    return (
      <button type="button" onClick={() => navigate('/payments')} className="press mt-4 flex w-full items-center gap-3 rounded-[20px] border border-present-fg/15 bg-present-bg/70 px-4 py-3.5 text-left text-present-fg">
        <PartyPopper className="h-5 w-5 shrink-0" />
        <span className="flex-1 text-[15px] font-semibold">{t('pay.bannerDone')}</span>
        <ArrowRight className="h-4 w-4" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => navigate('/payments')}
      className="press relative mt-3 flex w-full items-center gap-3 overflow-hidden rounded-[20px] bg-[radial-gradient(120%_140%_at_0%_0%,#2f4a94_0%,#1c2c66_48%,#121c45_100%)] px-3.5 py-3 text-left text-white shadow-[0_10px_24px_rgb(18_28_69/0.24)] lg:gap-4 lg:px-5 lg:py-4"
    >
      <img
        src="/login/trumpet.webp"
        alt=""
        aria-hidden
        className="pointer-events-none absolute -bottom-5 -right-5 h-[96px] w-auto rotate-[-8deg] object-contain opacity-30 [mask-image:linear-gradient(to_left,black_30%,transparent)] lg:h-[120px]"
      />
      <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#f3cf86] ring-1 ring-white/15 lg:h-12 lg:w-12">
        <Wallet className="h-5 w-5" />
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium text-white/75">{t('pay.outstanding')}</span>
        <span className="num block text-[clamp(21px,6vw,26px)] font-bold leading-tight tracking-[-0.01em]">{formatRupees(dues.totalDuePaise)}</span>
        <span className="num block text-[12.5px] text-white/70">{t('pay.summary', { n: dues.members.length, g: dues.pendingGigs })}</span>
      </span>
      <span className="relative hidden h-10 w-px bg-white/20 min-[420px]:block" />
      <span className="relative flex shrink-0 items-center gap-1.5 text-[14.5px] font-semibold text-[#f3cf86]">
        <span className="hidden min-[420px]:inline">{t('pay.see')}</span>
        <ArrowRight className="h-5 w-5" />
      </span>
    </button>
  );
}

function OrderCard({ item, pay, index }: { item: GigListItem; pay?: GigDues; index: number }) {
  const i18n = useI18n();
  const { t, formatDate } = i18n;
  const navigate = useNavigate();
  const menu = useOrderMenu();
  const ceremonies = useCeremonies(true);
  const { gig } = item;
  const direct = gig.attendance_mode === 'direct';
  const total = direct ? 1 : item.sessionCount;
  const st = gigStatus(gig, t, { done: item.sessionsDone, total });
  const route = gigHeadline(gig);
  const sub = gigSubline(gig);
  const cer = ceremonyLabel(gig, ceremonies, i18n);
  const cancelled = gig.status === 'cancelled';
  const open = gig.status === 'draft' || gig.status === 'reopened';
  const showPay = !!pay && pay.status !== 'none';
  const progress = open && !direct && item.sessionCount > 0 ? item.sessionsDone / item.sessionCount : null;

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 340, damping: 32, delay: Math.min(index, 6) * 0.025 }}
      className={cn('relative overflow-hidden rounded-[18px] border border-hairline bg-card shadow-[0_1px_2px_rgb(20_32_66/0.04),0_6px_18px_rgb(20_32_66/0.05)]', cancelled && 'opacity-70')}
    >
      <button type="button" onClick={() => navigate(`/gigs/${gig.id}`)} className="flex w-full items-stretch gap-3 p-3 pr-2.5 text-left">
        <DateTile iso={gig.gig_date} formatDate={formatDate} />
        <span className="min-w-0 flex-1">
          {/* Line 1: what + status (⋯ sits over the right edge) */}
          <span className="flex items-start gap-2 pr-9">
            <span className={cn('deva min-w-0 flex-1 truncate text-[16px] font-bold leading-snug', route ? 'text-ink' : 'text-muted')}>{route ?? t('gigs.noRoute')}</span>
            <Pill tone={st.tone} className="h-6 px-2 text-[11.5px]">
              {gig.status === 'finalized' ? <CircleCheck className="h-3 w-3" /> : null}
              {st.label}
            </Pill>
          </span>
          {/* Line 2: route under a title, else the ceremonies */}
          {sub || cer || showPay ? (
            <span className="mt-0.5 flex items-center gap-2">
              <span className="deva min-w-0 flex-1 truncate text-[13.5px] leading-snug text-muted-strong">{[sub, cer].filter(Boolean).join(' · ')}</span>
              {showPay ? <PayChip pay={pay!} /> : null}
            </span>
          ) : null}
          {/* Line 3: people · sessions · money */}
          <span className="mt-1.5 flex items-center gap-x-2.5 text-[13px] text-muted-strong">
            <span className="num inline-flex shrink-0 items-center gap-1">
              <Users className="h-3.5 w-3.5 text-muted" />
              {item.seatCount}
            </span>
            <span className="num inline-flex shrink-0 items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-muted" />
              {direct ? t('gigs.directMode') : item.sessionCount === 1 ? t('gigs.session1') : t('gigs.sessions', { n: item.sessionCount })}
            </span>
            <span className="ml-auto flex min-w-0 items-center gap-2">
              {item.netPaise !== 0 ? (
                <span className="num shrink-0 whitespace-nowrap text-[13px] text-muted">
                  {t('gigs.net')} <span className="text-[14.5px] font-bold text-ink">{formatRupees(item.netPaise)}</span>
                </span>
              ) : null}
            </span>
          </span>
          {progress !== null ? (
            <span className="mt-2 block h-1 overflow-hidden rounded-full bg-fill" aria-hidden>
              <motion.span className="block h-full rounded-full bg-gradient-to-r from-primary to-brass" initial={{ width: 0 }} animate={{ width: `${Math.round(progress * 100)}%` }} transition={{ type: 'spring', stiffness: 140, damping: 24 }} />
            </span>
          ) : null}
        </span>
      </button>

      <button
        type="button"
        aria-label={t('gigs.more')}
        onClick={() => {
          tick(6);
          menu.open({ id: gig.id });
        }}
        className="press absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-muted-strong hover:bg-fill"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
    </motion.li>
  );
}

/** Payment state in one compact chip: Unpaid ₹x · Still to pay ₹x · Paid. */
function PayChip({ pay }: { pay: GigDues }) {
  const { t } = useI18n();
  if (pay.status === 'paid') {
    return (
      <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-present-bg px-2 text-[12px] font-semibold text-present-fg">
        <CircleCheck className="h-3.5 w-3.5" />
        {t('gigs.paidAll')}
      </span>
    );
  }
  const partial = pay.status === 'partial';
  return (
    <span title={t(partial ? 'gigs.partLeft' : 'gigs.unpaidAmount')} className={cn('num inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-semibold', partial ? 'bg-owes-bg text-owes-fg' : 'bg-cancelled-bg text-cancelled-fg')}>
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      <span className="whitespace-nowrap">{t('gigs.dueShort')} {formatRupees(pay.duePaise)}</span>
    </span>
  );
}
