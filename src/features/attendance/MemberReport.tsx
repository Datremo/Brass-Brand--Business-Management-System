import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { DrumArt } from '@/components/Art';
import { periodLabel } from '@/components/PeriodNav';
import type { PeriodState } from '@/components/PeriodFilter';
import { EmptyState, Skeleton } from '@/components/ui/controls';
import { useCeremonies, useInstruments, useLedger, useMemberMap } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { toneFor } from '@/lib/instrument-colors';
import { formatRupees } from '@/lib/money';
import { cn } from '@/lib/utils';
import { ceremonyLabel, gigHeadline, memberName } from '@/features/gigs/gig-ui';
import { pct, type HistoryGig } from './history';

const fluid = { type: 'spring', stiffness: 300, damping: 32 } as const;

/** One musician over a period: which orders they played, their % and what they earned. */
export function MemberReport({ memberId, history, ps }: { memberId: string; history: HistoryGig[] | undefined; ps: PeriodState }) {
  const i18n = useI18n();
  const { t, formatDate, pick } = i18n;
  const navigate = useNavigate();
  const members = useMemberMap();
  const instruments = useInstruments(true);
  const ledger = useLedger();
  const ceremonies = useCeremonies(true);
  const m = members?.get(memberId);
  const inst = m?.instrument_id ? instruments?.find((i) => i.id === m.instrument_id) : undefined;

  // Credited per order = gig credits − their reversals (a reopened and re-finalized order counts once).
  const creditByGig = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of ledger ?? []) {
      if (e.account !== 'member' || e.member_id !== memberId || !e.gig_id) continue;
      if (e.txn_type !== 'gig_credit' && e.txn_type !== 'gig_credit_reversal') continue;
      map.set(e.gig_id, (map.get(e.gig_id) ?? 0) + e.amount_paise);
    }
    return map;
  }, [ledger, memberId]);

  const rows = useMemo(
    () =>
      (history ?? []).flatMap((g) =>
        g.seats.filter((s) => s.memberId === memberId).map((seat) => ({ g, seat, credit: creditByGig.get(g.gig.id) })),
      ),
    [history, memberId, creditByGig],
  );

  if (!history || !ledger || !members) return <Skeleton className="mt-4 h-[180px] rounded-[22px]" />;

  const played = rows.filter((r) => r.seat.share > 0).length;
  const avg = rows.length ? rows.reduce((a, r) => a + r.seat.share, 0) / rows.length : 0;
  const earned = rows.reduce((a, r) => a + (r.credit ?? 0), 0);
  const label =
    ps.kind === 'range' && ps.period
      ? `${formatDate(ps.range.from <= ps.range.to ? ps.range.from : ps.range.to)} – ${formatDate(ps.range.from <= ps.range.to ? ps.range.to : ps.range.from)}`
      : periodLabel(ps.kind, ps.anchor, ps.startMonth, i18n);

  return (
    <motion.section key={memberId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={fluid} className="mt-3 lg:mt-5">
      <div className="glass-dark relative overflow-hidden rounded-[22px] px-5 pb-5 pt-4 text-white lg:px-7 lg:pb-6 lg:pt-5">
        <div className="flex items-start gap-3">
          <span className={cn('mt-2 h-3 w-3 shrink-0 rounded-full ring-2 ring-white/30', toneFor(inst?.color ?? (m?.member_type === 'guest' ? 'guest' : null)).dot)} />
          <div className="min-w-0 flex-1">
            <p className="deva break-words text-[22px] font-bold leading-tight lg:text-[26px]">{memberName(m, pick)}</p>
            <p className="mt-0.5 text-[13.5px] text-white/70">
              {[inst ? pick(inst.name_mr, inst.name_en) : null, label].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/team/${memberId}`)}
            className="press flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/12 px-3.5 text-[13.5px] font-semibold text-white hover:bg-white/20"
          >
            {t('hist.mr.ledger')}
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3 lg:mt-5 lg:max-w-[720px] lg:gap-6">
          <div>
            <dt className="min-h-[2.6em] text-[12.5px] leading-tight text-white/65 lg:min-h-0">{t('hist.mr.played')}</dt>
            <dd className="num mt-0.5 text-[26px] font-bold leading-none lg:text-[32px]">{played}</dd>
            <dd className="num mt-1 text-[12px] text-white/60">{t('hist.mr.ofListed', { n: rows.length })}</dd>
          </div>
          <div>
            <dt className="min-h-[2.6em] text-[12.5px] leading-tight text-white/65 lg:min-h-0">{t('hist.mr.avg')}</dt>
            <dd className="num mt-0.5 text-[26px] font-bold leading-none lg:text-[32px]">{pct(avg)}</dd>
          </div>
          <div>
            <dt className="min-h-[2.6em] text-[12.5px] leading-tight text-white/65 lg:min-h-0">{t('hist.mr.earned')}</dt>
            <dd className="num mt-0.5 text-[26px] font-bold leading-none text-[#f3cf86] lg:text-[32px]">{formatRupees(earned)}</dd>
            <dd className="mt-1 text-[12px] text-white/60">{t('hist.mr.earnedHint')}</dd>
          </div>
        </dl>
      </div>

      {rows.length === 0 ? (
        <EmptyState art={<DrumArt />} title={t('hist.mr.empty')} />
      ) : (
        <div className="mt-3 overflow-hidden rounded-[20px] border border-hairline bg-card shadow-[var(--shadow-card)] lg:mt-4">
          <div className="hidden grid-cols-[120px_1fr_110px_140px_24px] gap-4 border-b border-hairline bg-fill/50 px-5 py-2.5 text-[12.5px] font-semibold text-muted lg:grid">
            <span>{t('hist.mr.date')}</span>
            <span>{t('hist.mr.order')}</span>
            <span className="text-right">{t('hist.mr.att')}</span>
            <span className="text-right">{t('hist.mr.amount')}</span>
            <span />
          </div>
          <ul className="divide-y divide-hairline">
            {rows.map(({ g, seat, credit }) => (
              <li key={seat.seatId}>
                <button
                  type="button"
                  onClick={() => navigate(`/gigs/${g.gig.id}`)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-fill/50 lg:grid-cols-[120px_1fr_110px_140px_24px] lg:gap-4 lg:px-5"
                >
                  <span className="num text-[13px] font-semibold text-muted lg:text-[14px] lg:text-ink">{formatDate(g.gig.gig_date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span className="deva col-start-1 row-start-2 min-w-0 break-words text-[15px] font-semibold leading-snug text-ink lg:col-start-auto lg:row-start-auto">
                    {gigHeadline(g.gig) ?? (ceremonyLabel(g.gig, ceremonies, i18n) || t('gigs.noRoute'))}
                    {gigHeadline(g.gig) && ceremonyLabel(g.gig, ceremonies, i18n) ? (
                      <span className="block text-[12.5px] font-normal text-muted">{ceremonyLabel(g.gig, ceremonies, i18n)}</span>
                    ) : null}
                    {seat.replaces ? <span className="ml-1.5 text-[12.5px] font-normal text-muted">({seat.replaces})</span> : null}
                  </span>
                  <span className="col-start-2 row-start-1 flex justify-end lg:col-start-auto lg:row-start-auto">
                    <span
                      className={cn(
                        'num inline-flex h-7 min-w-[56px] items-center justify-center rounded-full px-2.5 text-[13px] font-bold',
                        !seat.complete ? 'bg-fill text-muted' : seat.share >= 1 ? 'bg-present-bg text-present-fg' : seat.share > 0 ? 'bg-warning-bg text-warning-fg' : 'bg-cancelled-bg text-cancelled-fg',
                      )}
                    >
                      {seat.complete ? pct(seat.share) : '—'}
                    </span>
                  </span>
                  <span className="num col-start-2 row-start-2 text-right text-[15px] font-bold text-ink lg:col-start-auto lg:row-start-auto">
                    {credit != null ? formatRupees(credit) : <span className="text-[12.5px] font-medium text-muted">{t('hist.mr.notFinal')}</span>}
                  </span>
                  <ChevronRight className="hidden h-4 w-4 text-muted lg:block" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  );
}
