import { useEffect, useMemo, useState } from 'react';
import { BrandBar, PageHero } from '@/components/PageTop';
import { TrumpetArt } from '@/components/Art';
import { Card, EmptyState, Segmented, Skeleton } from '@/components/ui/controls';
import { useBand, useGigList, useLedger, useSettlements } from '@/data/hooks';
import type { GigFinancials } from '@/data/types';
import { useI18n, type StringKey } from '@/i18n';
import { formatRupees } from '@/lib/money';
import { periodFor } from '@/lib/season';
import { PeriodNav } from '@/components/PeriodNav';
import { cn, todayISO } from '@/lib/utils';
import { gigHeadline } from '@/features/gigs/gig-ui';
import { computeStats } from './stats';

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

  const kpis: { key: StringKey; value: number; tone?: string; hint?: StringKey }[] = stats
    ? [
        { key: 'st.gross', value: stats.grossPaise },
        { key: 'st.tips', value: stats.tipsPaise },
        { key: 'st.expenses', value: stats.expensesPaise, tone: 'text-absent-fg' },
        { key: 'st.bandFund', value: stats.bandFundPaise, tone: 'text-band', hint: 'st.bandFundHint' },
        { key: 'st.paid', value: stats.paidPaise },
        { key: 'st.payable', value: stats.payablePaise, tone: 'text-owed-fg' },
        { key: 'st.advances', value: stats.advancesReceivablePaise, tone: 'text-owes-fg' },
      ]
    : [];
  const maxMonth = Math.max(1, ...(stats?.monthly ?? []).map((m) => m.grossPaise));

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
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[84px] rounded-[18px]" />
            ))}
          </div>
        ) : finalizedGigs.length === 0 ? (
          <EmptyState art={<TrumpetArt />} title={t('st.empty')} />
        ) : (
          <>
            <p className="num px-1 pt-3 text-[13px] text-muted">{t('st.gigCount', { n: stats.gigCount })}</p>
            <div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
              {kpis.map((k, i) => (
                <Card key={k.key} className={cn('p-3.5 lg:p-5', i === 0 && 'col-span-full bg-ink text-white')}>
                  <p className={cn('text-[12.5px] font-medium', i === 0 ? 'text-white/65' : 'text-muted')}>{t(k.key)}</p>
                  <p className={cn('num mt-0.5 font-bold tracking-[-0.01em]', i === 0 ? 'text-[30px] lg:text-[40px]' : 'text-[20px] lg:text-[24px]', i !== 0 && k.tone)}>{formatRupees(k.value)}</p>
                  {k.hint ? <p className="text-[11.5px] text-muted">{t(k.hint)}</p> : null}
                </Card>
              ))}
            </div>

            {stats.monthly.length > 1 ? (
              <Card className="mt-4 p-4">
                <p className="pb-3 text-[14px] font-semibold">{t('st.chart')}</p>
                <ul className="space-y-2.5">
                  {stats.monthly.map((m) => (
                    <li key={m.month} className="grid grid-cols-[64px_1fr_auto] items-center gap-3">
                      <span className="text-[13px] text-muted-strong">{formatDate(`${m.month}-01`, { month: 'short', year: '2-digit' })}</span>
                      <span className="relative h-3 overflow-hidden rounded-full bg-fill">
                        <span className="absolute inset-y-0 left-0 rounded-full bg-primary/30" style={{ width: `${(m.grossPaise / maxMonth) * 100}%` }} />
                        <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${(Math.min(m.crewPaise, m.grossPaise) / maxMonth) * 100}%` }} />
                      </span>
                      <span className="num text-[13px] font-semibold">{formatRupees(m.grossPaise)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-4 text-[12px] text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-full bg-primary/30" />{t('st.gross')}</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-full bg-primary" />{t('st.crewShare')}</span>
                </div>
              </Card>
            ) : null}
          </>
        )}
      </main>
    </>
  );
}
