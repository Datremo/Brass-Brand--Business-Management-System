import { useEffect, useMemo, useState } from 'react';
import { BrandBar, PageHero } from '@/components/PageTop';
import { TrumpetArt } from '@/components/Art';
import { Card, EmptyState, Segmented, Skeleton } from '@/components/ui/controls';
import { useBand, useCeremonies, useGigList, useLedger, useSettlements } from '@/data/hooks';
import { loadLeadStats } from '@/data/leads';
import type { GigFinancials } from '@/data/types';
import { useI18n } from '@/i18n';
import type { LeadStats } from '@/lib/leads';
import { formatRupees } from '@/lib/money';
import { periodFor, type Period } from '@/lib/season';
import { Rolling } from '@/components/Rolling';
import { PeriodNav } from '@/components/PeriodNav';
import { cn, todayISO } from '@/lib/utils';
import { gigHeadline } from '@/features/gigs/gig-ui';
import { computeStats, type BandStats } from './stats';

/** Fixed per meaning; checked for colour-blind separation and contrast on white. */
const COLOR = { crew: '#9b1c3a', fund: '#008a7e', expenses: '#c08a2e', left: '#a3989c', rest: '#d39aa8' };

const HEAD = 'font-display text-[18px] font-bold leading-[1.25] lg:text-[20px]';

type Mode = 'gig' | 'month' | 'season' | 'range' | 'all';


export function StatsScreen() {
  const { t, formatDate } = useI18n();
  const band = useBand();
  const list = useGigList();
  const settlements = useSettlements();
  const ledger = useLedger();
  const [mode, setMode] = useState<Mode>('season');
  const [anchor, setAnchor] = useState(todayISO());
  const [gigId, setGigId] = useState<string | null>(null);
  const [range, setRange] = useState(() => ({ from: `${todayISO().slice(0, 8)}01`, to: todayISO() }));
  const startMonth = band?.season_start_month ?? 11;

  const finalizedGigs = useMemo(() => (list ?? []).filter((g) => g.gig.status === 'finalized').map((g) => g.gig), [list]);
  useEffect(() => {
    if (!gigId && finalizedGigs[0]) setGigId(finalizedGigs[0].id);
  }, [finalizedGigs, gigId]);

  const period = mode === 'gig' ? null : periodFor(mode, anchor, range, startMonth);

  const stats = useMemo(() => {
    if (!list || !settlements || !ledger) return undefined;
    const financials = new Map(list.filter((g) => g.financials).map((g) => [g.gig.id, g.financials as GigFinancials]));
    return computeStats({
      gigs: list.map((g) => g.gig),
      financials,
      latestSettlement: settlements.latestByGig,
      ledger,
      period,
      gigId: mode === 'gig' ? gigId : null,
    });
  }, [list, settlements, ledger, period?.from, period?.to, mode, gigId]); // eslint-disable-line react-hooks/exhaustive-deps


  return (
    <>
      <BrandBar />
      <PageHero title={t('st.title')} />
      <main className="px-safe pb-8 lg:px-8">
        <Segmented
          className="mt-3 lg:mt-5 lg:w-[480px]"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'gig', label: t('st.period.gig') },
            { value: 'month', label: t('st.period.month') },
            { value: 'season', label: t('st.period.season') },
            { value: 'range', label: t('period.range') },
            { value: 'all', label: t('st.period.all') },
          ]}
        />

        {mode === 'month' || mode === 'season' || mode === 'range' ? (
          <PeriodNav kind={mode} anchor={anchor} onAnchor={setAnchor} range={range} onRange={setRange} startMonth={startMonth} />
        ) : mode === 'gig' ? (
          <label className="mt-3 block">
            <span className="sr-only">{t('st.pickGig')}</span>
            <select
              value={gigId ?? ''}
              onChange={(e) => setGigId(e.target.value)}
              className="deva h-12 w-full rounded-[12px] border border-hairline-strong bg-card px-3.5 text-[16px]"
            >
              {finalizedGigs.map((g) => (
                <option key={g.id} value={g.id}>
                  {formatDate(g.gig_date)} · {gigHeadline(g) ?? ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {stats === undefined ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-[220px] rounded-[16px]" />
            ))}
          </div>
        ) : finalizedGigs.length === 0 ? (
          <EmptyState art={<TrumpetArt />} title={t('st.empty')} />
        ) : stats.gigCount === 0 ? (
          <EmptyState art={<TrumpetArt />} title={t('st.none')} />
        ) : (
          <div className="mt-3 grid gap-3 lg:mt-4 lg:grid-cols-12 lg:gap-4">
            <MoneyIn stats={stats} />
            <WhereItWent stats={stats} />
            {stats.monthly.length > 1 ? <Months monthly={stats.monthly} /> : null}
            <Paid stats={stats} oneOrder={mode === 'gig'} wide={stats.monthly.length <= 1} />
            {mode !== 'gig' && stats.programs.length > 0 ? <Programs programs={stats.programs} /> : null}
          </div>
        )}
        {mode !== 'gig' ? <Leads period={period} /> : null}
      </main>
    </>
  );
}

function MoneyIn({ stats }: { stats: BandStats }) {
  const { t } = useI18n();
  const total = stats.grossPaise + stats.tipsPaise;
  const rows = [
    { label: t('st.gross'), paise: stats.grossPaise },
    { label: t('st.tips'), paise: stats.tipsPaise },
    ...(stats.gigCount > 1 ? [{ label: t('st.average'), paise: Math.floor(total / stats.gigCount / 100) * 100 }] : []),
  ];
  return (
    <section className="velvet flex flex-col rounded-[16px] px-4 py-3.5 lg:col-span-4 lg:rounded-[18px] lg:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={HEAD}>{t('st.moneyIn')}</h2>
        <p className="num text-[13px] text-white/85">{t('st.gigCount', { n: stats.gigCount })}</p>
      </div>
      <p className="font-display mt-0.5 text-[clamp(36px,10vw,44px)] font-bold leading-[1.1] text-[#f0c873] lg:text-[clamp(36px,3.5vw,52px)]">
        <Rolling paise={total} />
      </p>
      <dl className="mt-auto space-y-1 pt-2.5 text-[14px]">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3">
            <dt className="text-white/85">{r.label}</dt>
            <dd className="num font-semibold">
              <Rolling paise={r.paise} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** One bar for all the money that came in, cut into where it went. The parts always add up to the whole. */
function WhereItWent({ stats }: { stats: BandStats }) {
  const { t } = useI18n();
  const total = stats.grossPaise + stats.tipsPaise;
  const parts = [
    { key: 'crew' as const, label: t('st.crewShare'), value: stats.crewSharePaise },
    { key: 'fund' as const, label: t('st.bandFund'), hint: t('st.bandFundHint'), value: stats.bandFundPaise },
    { key: 'expenses' as const, label: t('st.expenses'), value: stats.expensesPaise },
    { key: 'left' as const, label: t('st.notGiven'), value: total - stats.crewSharePaise - stats.bandFundPaise - stats.expensesPaise },
  ].filter((p) => p.key !== 'left' || p.value !== 0);
  const share = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
  return (
    <Card as="section" className="flex flex-col px-4 py-3.5 lg:col-span-8 lg:rounded-[18px] lg:p-5">
      <h2 className={HEAD}>{t('st.whereWent')}</h2>
      <div className="grow-x mt-2 flex h-9 gap-[2px] lg:h-11" aria-hidden>
        {parts.map((p) =>
          p.value > 0 ? (
            <span
              key={p.key}
              title={`${p.label}: ${formatRupees(p.value)}`}
              className="num flex min-w-[3px] items-center overflow-hidden rounded-[5px] text-[14px] font-semibold text-white transition-[flex-grow] duration-500 ease-out"
              style={{ flexGrow: p.value, flexBasis: 0, background: COLOR[p.key] }}
            >
              {share(p.value) >= 14 && (p.key === 'crew' || p.key === 'fund') ? <span className="px-2.5">{share(p.value)}%</span> : null}
            </span>
          ) : null,
        )}
      </div>
      <dl className="mt-3 grid gap-x-5 gap-y-2 sm:auto-cols-fr sm:grid-flow-col lg:mt-auto lg:pt-3">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2.5 sm:block">
            <dt className="flex min-w-0 flex-1 items-center gap-2 text-[14px] leading-snug text-muted-strong">
              <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: COLOR[p.key] }} aria-hidden />
              {p.label}
            </dt>
            <dd className="font-display text-[20px] font-bold leading-[1.25] sm:mt-0.5 lg:text-[26px]">
              <Rolling paise={p.value} />
            </dd>
            <dd className="num w-9 text-right text-[13px] text-muted sm:w-auto sm:text-left">{share(p.value)}%</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Columns by month; pick one (tap, hover or keyboard) to read its figures. */
function Months({ monthly }: { monthly: BandStats['monthly'] }) {
  const { t, formatDate } = useI18n();
  const max = Math.max(1, ...monthly.map((m) => m.inPaise));
  const best = monthly.reduce((a, m) => (m.inPaise > a.inPaise ? m : a));
  const [picked, setPicked] = useState<string | null>(null);
  const m = monthly.find((x) => x.month === picked) ?? best;
  const name = (k: string, long?: boolean) => formatDate(`${k}-01`, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
  return (
    <Card as="section" className="px-4 py-3.5 lg:col-span-7 lg:rounded-[18px] lg:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className={HEAD}>{t('st.chart')}</h2>
        <p className="num text-[13.5px] text-muted-strong" aria-live="polite">
          {name(m.month, true)}: <span className="font-semibold text-ink">{formatRupees(m.inPaise)}</span>, {t('st.gigCount', { n: m.orders })}
        </p>
      </div>
      <div className="no-scrollbar mt-2 overflow-x-auto">
        <div className="flex h-[150px] min-w-full items-stretch gap-1.5 border-b border-hairline-strong lg:h-[170px] lg:gap-3" role="group" aria-label={t('st.chart')}>
          {monthly.map((x) => {
            const crew = Math.min(x.crewPaise, x.inPaise);
            const on = x.month === m.month;
            return (
              <button
                key={x.month}
                type="button"
                aria-pressed={on}
                aria-label={`${name(x.month, true)}: ${formatRupees(x.inPaise)}. ${t('st.crewShare')} ${formatRupees(x.crewPaise)}`}
                onClick={() => setPicked(x.month)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(x.month)}
                className={cn('flex min-w-[24px] flex-1 flex-col items-center justify-end rounded-t-[6px] transition-colors', on && 'bg-fill')}
              >
                <span className="grow-y flex w-full max-w-[44px] flex-col gap-[2px] px-[3px]" style={{ height: `${(x.inPaise / max) * 100}%` }}>
                  {x.inPaise > crew ? <span className="rounded-t-[4px]" style={{ flexGrow: x.inPaise - crew, background: COLOR.rest }} /> : null}
                  {crew > 0 ? <span className={cn(x.inPaise === crew && 'rounded-t-[4px]')} style={{ flexGrow: crew, background: COLOR.crew }} /> : null}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex min-w-full gap-1.5 pt-1 lg:gap-3" aria-hidden>
          {monthly.map((x) => (
            <span key={x.month} className={cn('min-w-[24px] flex-1 truncate text-center text-[12px]', x.month === m.month ? 'font-semibold text-ink' : 'text-muted')}>
              {name(x.month)}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-strong">
        {(['crew', 'rest'] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[4px]" style={{ background: COLOR[k] }} aria-hidden />
            {t(k === 'crew' ? 'st.crewShare' : 'st.rest')}
            <span className="num font-semibold text-ink">{formatRupees(k === 'crew' ? m.crewPaise : m.inPaise - m.crewPaise)}</span>
          </span>
        ))}
      </p>
    </Card>
  );
}

function Paid({ stats, oneOrder, wide }: { stats: BandStats; oneOrder: boolean; wide: boolean }) {
  const { t } = useI18n();
  const today = [
    { label: t('st.payable'), paise: stats.payablePaise, tone: 'text-primary' },
    { label: t('st.advances'), paise: stats.advancesReceivablePaise, tone: 'text-owes-fg' },
  ];
  return (
    <Card as="section" className={cn('px-4 py-3.5 lg:rounded-[18px] lg:p-5', wide ? 'lg:col-span-6' : 'lg:col-span-5')}>
      <h2 className={HEAD}>{t('st.payments')}</h2>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <p className="text-[14px] text-muted-strong">{t('st.paid')}</p>
        <p className="font-display text-[28px] font-bold leading-[1.2] text-present-fg lg:text-[34px]">
          <Rolling paise={stats.paidPaise} />
        </p>
      </div>
      {!oneOrder ? (
        <>
          <h3 className="mt-2 border-t border-hairline pt-2.5 text-[14px] font-semibold lg:mt-3 lg:pt-3">{t('st.now')}</h3>
          <dl>
            {today.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-3 pt-1">
                <dt className="text-[14px] text-muted-strong">{r.label}</dt>
                <dd className={cn('font-display text-[20px] font-bold leading-[1.3] lg:text-[23px]', r.paise > 0 ? r.tone : 'text-muted')}>
                  <Rolling paise={r.paise} />
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </Card>
  );
}

function Programs({ programs }: { programs: BandStats['programs'] }) {
  const { t, pick } = useI18n();
  const types = useCeremonies(true);
  const max = Math.max(1, ...programs.map((p) => p.orders));
  return (
    <Card as="section" className="px-4 py-3.5 lg:col-span-full lg:rounded-[18px] lg:p-5">
      <h2 className={HEAD}>{t('st.programs')}</h2>
      <ul className="mt-2 grid gap-x-10 gap-y-2.5 lg:grid-cols-2">
        {programs.slice(0, 8).map((p) => {
          const c = types?.find((x) => x.id === p.id);
          return (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_24px] items-center gap-3 text-[14px]">
              <span className="leading-snug">{c ? pick(c.label_mr, c.label_en) : ''}</span>
              <span className="grow-x h-3 rounded-[4px]" style={{ width: `${(p.orders / max) * 100}%`, background: COLOR.crew }} aria-hidden />
              <span className="num text-right font-semibold">{p.orders}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** How many customers the public website sent to WhatsApp or the phone. */
function Leads({ period }: { period: Period | null }) {
  const { t, pick } = useI18n();
  const types = useCeremonies(true);
  const [data, setData] = useState<LeadStats | 'offline' | null>(null);
  useEffect(() => {
    let live = true;
    loadLeadStats(period)
      .then((d) => live && setData(d))
      .catch(() => live && setData('offline'));
    return () => {
      live = false;
    };
  }, [period?.from, period?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Skeleton className="mt-3 h-[120px] rounded-[16px] lg:mt-4" />;
  const total = data === 'offline' ? 0 : data.form + data.whatsapp + data.call;
  return (
    <Card as="section" className="mt-3 px-4 py-3.5 lg:mt-4 lg:rounded-[18px] lg:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={HEAD}>{t('st.leads')}</h2>
        {data !== 'offline' ? <p className="font-display text-[30px] font-bold leading-[1.1] text-primary lg:text-[36px]">{total}</p> : null}
      </div>
      {data === 'offline' || total === 0 ? (
        <p className="mt-1 text-[14px] leading-snug text-muted-strong">{t(data === 'offline' ? 'st.leads.offline' : 'st.leads.none')}</p>
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-3 gap-3 border-t border-hairline pt-2.5">
            {(['form', 'whatsapp', 'call'] as const).map((k) => (
              <div key={k}>
                <dt className="text-[13.5px] leading-snug text-muted-strong">{t(`st.leads.${k}`)}</dt>
                <dd className="font-display text-[22px] font-bold leading-[1.25] lg:text-[26px]">{data[k]}</dd>
              </div>
            ))}
          </dl>
          {data.programs.length ? (
            <p className="mt-2 text-[14px] leading-relaxed">
              <span className="text-muted-strong">{t('st.leads.asked')}: </span>
              {data.programs
                .map((p) => {
                  const c = types?.find((x) => x.label_mr === p.mr);
                  return `${c ? pick(c.label_mr, c.label_en) : p.mr} (${p.n})`;
                })
                .join(', ')}
            </p>
          ) : null}
          <p className="mt-2 text-[12.5px] leading-snug text-muted">{t('st.leads.hint')}</p>
        </>
      )}
    </Card>
  );
}
