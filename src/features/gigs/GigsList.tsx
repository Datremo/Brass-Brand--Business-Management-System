import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ChevronRight, Copy, HandCoins, MapPin, PartyPopper, Plus, Users } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { TrumpetArt } from '@/components/Art';
import { InstallCard } from '@/components/InstallPrompt';
import { Button } from '@/components/ui/button';
import { Card, Chip, EmptyState, Pill, Skeleton } from '@/components/ui/controls';
import { useToast } from '@/components/ui/toast';
import { useBand, useCeremonies, useGigList, type GigListItem } from '@/data/hooks';
import { duplicateGig } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { formatRupees } from '@/lib/money';
import { inPeriod, monthOf, seasonOf, type Period } from '@/lib/season';
import { todayISO } from '@/lib/utils';
import { ceremonyLabel, gigHeadline, gigStatus, gigSubline } from './gig-ui';
import { NewGigSheet, useNewGigSheet } from './NewGigSheet';
import { PAY_LABEL, PAY_TONE } from '@/features/payments/PaymentsScreen';
import { useDues, type Dues, type GigDues } from '@/features/payments/use-dues';

type StatusFilter = 'all' | 'open' | 'finalized';
type PeriodFilter = 'all' | 'month' | 'season';

export function GigsList() {
  const i18n = useI18n();
  const { t } = i18n;
  const gigs = useGigList();
  const band = useBand();
  const newGig = useNewGigSheet();
  // Home-screen shortcut "New order" opens /?new=1: swap it for the sheet (Back then closes it).
  const [params] = useSearchParams();
  const navigate_ = useNavigate();
  useEffect(() => {
    if (params.get('new') !== '1') return;
    // Two steps: plain list underneath, sheet on top, so closing the sheet lands on the list (not out of the app).
    navigate_('/', { replace: true });
    navigate_('/', { state: { sheets: ['new-gig'] } });
  }, [params, navigate_]);
  const dues = useDues();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('all');

  const filtered = useMemo(() => {
    if (!gigs) return undefined;
    const today = todayISO();
    const p: Period | null = period === 'month' ? monthOf(today) : period === 'season' ? seasonOf(today, band?.season_start_month ?? 11) : null;
    return gigs.filter((g) => {
      if (!inPeriod(g.gig.gig_date, p)) return false;
      if (status === 'open') return g.gig.status === 'draft' || g.gig.status === 'reopened';
      if (status === 'finalized') return g.gig.status === 'finalized';
      return true;
    });
  }, [gigs, status, period, band?.season_start_month]);

  return (
    <>
      <AppHeader
        large
        title={t('gigs.title')}
        right={
          <button
            type="button"
            aria-label={t('gigs.new')}
            onClick={() => newGig.open()}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-white shadow-[0_4px_12px_rgb(36_59_120/0.3)] active:scale-95"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} />
          </button>
        }
      />
      <main className="px-safe mx-auto max-w-[640px] lg:max-w-none lg:px-8">
        {gigs && gigs.length > 0 ? (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-3">
            {(['all', 'open', 'finalized'] as const).map((s) => (
              <Chip key={s} selected={status === s} tone="neutral" onClick={() => setStatus(s)}>
                {t(`gigs.filter.${s}`)}
              </Chip>
            ))}
            <span className="mx-1 w-px shrink-0 self-stretch bg-hairline-strong" />
            {(['month', 'season'] as const).map((p) => (
              <Chip key={p} selected={period === p} onClick={() => setPeriod(period === p ? 'all' : p)}>
                {t(`gigs.filter.${p}`)}
              </Chip>
            ))}
          </div>
        ) : null}

        {dues && dues.gigs.length > 0 ? <PaymentsBanner dues={dues} /> : null}

        {filtered === undefined ? (
          <div className="space-y-3 pt-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[104px] rounded-[18px]" />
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
                  {t('gigs.new')}
                </Button>
              }
            />
            <InstallCard />
          </>
        ) : filtered.length === 0 ? (
          <p className="py-16 text-center text-[15px] text-muted">{t('gigs.noMatch')}</p>
        ) : (
          <ul className="space-y-3 pb-4 pt-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0 2xl:grid-cols-3">
            {filtered.map((item) => (
              <GigCard key={item.gig.id} item={item} pay={dues?.byGig.get(item.gig.id)} />
            ))}
          </ul>
        )}
      </main>
      <NewGigSheet />
    </>
  );
}

/** Top of the Gigs list: how much is still owed, one tap to the Payments page. */
function PaymentsBanner({ dues }: { dues: Dues }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const done = dues.totalDuePaise === 0;
  return (
    <button
      type="button"
      onClick={() => navigate('/payments')}
      className={
        done
          ? 'press mt-3 flex w-full items-center gap-3 rounded-[18px] border border-present-fg/15 bg-present-bg/70 px-4 py-3 text-left text-present-fg'
          : 'press glass-dark relative mt-3 flex w-full items-center gap-3 overflow-hidden rounded-[20px] px-4 py-3 text-left text-white'
      }
    >
      {!done ? (
        <img
          src="/login/procession.webp"
          alt=""
          aria-hidden
          className="pointer-events-none absolute -bottom-1 right-28 hidden h-[58px] w-auto object-contain opacity-[0.14] min-[520px]:block [filter:brightness(0)_invert(1)]"
        />
      ) : null}
      {done ? <PartyPopper className="h-5 w-5 shrink-0" /> : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#f3cf86]">
          <HandCoins className="h-5 w-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="num block text-[15px] font-semibold">{done ? t('pay.bannerDone') : t('pay.banner', { amt: formatRupees(dues.totalDuePaise), n: dues.pendingGigs })}</span>
        {!done ? <span className="num block text-[13px] text-white/70">{t('pay.summary', { n: dues.members.length, g: dues.pendingGigs })}</span> : null}
      </span>
      <span className={done ? 'text-[13px] font-semibold' : 'text-[13px] font-semibold text-[#f3cf86]'}>{t('pay.see')}</span>
      <ChevronRight className="h-4 w-4 shrink-0" />
    </button>
  );
}

function GigCard({ item, pay }: { item: GigListItem; pay?: GigDues }) {
  const i18n = useI18n();
  const { t, formatDate } = i18n;
  const navigate = useNavigate();
  const toast = useToast();
  const ceremonies = useCeremonies(true);
  const { gig } = item;
  const total = gig.attendance_mode === 'direct' ? 1 : item.sessionCount;
  const st = gigStatus(gig, t, { done: item.sessionsDone, total });
  const day = new Date(`${gig.gig_date}T00:00:00`);
  const route = gigHeadline(gig);
  const sub = gigSubline(gig);
  const cer = ceremonyLabel(gig, ceremonies, i18n);
  const dim = gig.status === 'cancelled';

  return (
    <Card as="li" className={dim ? 'opacity-70' : undefined}>
      <div className="flex">
        <button type="button" onClick={() => navigate(`/gigs/${gig.id}`)} className="flex min-w-0 flex-1 items-stretch gap-3.5 p-3.5 text-left">
          <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-[14px] bg-primary-soft py-2 text-primary-ink">
            <span className="num text-[22px] font-bold leading-none">{day.getDate()}</span>
            <span className="mt-1 text-[12px] font-semibold">{formatDate(gig.gig_date, { month: 'short' })}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className={`deva break-words leading-snug text-[16px] font-semibold ${route ? 'text-ink' : 'text-muted'}`}>
                {route ?? t('gigs.noRoute')}
              </p>
              <Pill tone={st.tone} className="h-6 text-[12px]">
                {st.label}
              </Pill>
            </div>
            {sub ? <p className="deva mt-0.5 break-words leading-snug text-[14px] text-ink/80">{sub}</p> : null}
            {cer ? <p className="deva mt-0.5 break-words leading-snug text-[14px] text-muted-strong">{cer}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted">
              <span className="num inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {item.seatCount}
              </span>
              <span className="num inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {gig.attendance_mode === 'direct' ? t('gigs.directMode') : t('gigs.sessions', { n: item.sessionCount })}
              </span>
              {pay && pay.status !== 'none' ? (
                <Pill tone={PAY_TONE[pay.status]} className="h-6 text-[11.5px]">
                  {t(PAY_LABEL[pay.status])}
                  {pay.duePaise > 0 ? <span className="num ml-1">· {formatRupees(pay.duePaise)}</span> : null}
                </Pill>
              ) : null}
              {item.netPaise !== 0 ? (
                <span className="num ml-auto font-semibold text-ink">
                  {t('gigs.net')} {formatRupees(item.netPaise)}
                </span>
              ) : null}
            </div>
          </div>
        </button>
        <button
          type="button"
          aria-label={t('gigs.duplicate')}
          onClick={async () => {
            try {
              const id = await duplicateGig(gig.id);
              toast.show(t('gigs.duplicated'), { tone: 'success', actionLabel: t('action.edit'), onAction: () => navigate(`/gigs/${id}`) });
            } catch (e) {
              toast.show(t(errorKey(e)), { tone: 'error' });
            }
          }}
          className="flex w-12 shrink-0 items-center justify-center border-l border-hairline text-muted active:bg-fill"
        >
          <Copy className="h-[18px] w-[18px]" />
        </button>
      </div>
    </Card>
  );
}
