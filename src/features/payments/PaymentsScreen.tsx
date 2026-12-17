import { useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ChevronRight, HandCoins, Info } from 'lucide-react';
import { BrandBar, PageHero } from '@/components/PageTop';
import { Button } from '@/components/ui/button';
import { Card, Pill, Segmented, Skeleton, type PillTone } from '@/components/ui/controls';
import { useMemberMap } from '@/data/hooks';
import { useI18n } from '@/i18n';
import type { StringKey } from '@/i18n';
import { formatRupees } from '@/lib/money';
import type { PayStatus } from '@/lib/settle';
import { gigHeadline, memberName } from '@/features/gigs/gig-ui';
import { useDues, type GigDues } from './use-dues';
import { PaymentHistory } from './PaymentHistory';

export const PAY_TONE: Record<PayStatus, PillTone> = { paid: 'present', partial: 'warning', unpaid: 'cancelled', none: 'neutral' };
export const PAY_LABEL: Record<PayStatus, StringKey> = { paid: 'pay.s.paid', partial: 'pay.s.partial', unpaid: 'pay.s.unpaid', none: 'pay.s.none' };

const fluid = { type: 'spring', stiffness: 260, damping: 30 } as const;

/** Opens a finalized gig with its Settle all panel already open. */
export function settleHref(gigId: string) {
  return `/gigs/${gigId}?settle=1`;
}

export function PaymentsScreen() {
  const { t } = useI18n();
  const dues = useDues();
  const [view, setView] = useState<'gig' | 'member' | 'history'>('gig');

  return (
    <>
      <BrandBar />
      <PageHero title={t('pay.title')} subtitle={t('pay.sub')} />
      <main className="px-safe pb-8 lg:px-8">
        <Segmented
          className="mt-3 lg:mt-5 lg:w-[440px]"
          ariaLabel={t('pay.title')}
          value={view}
          onChange={setView}
          options={[
            { value: 'gig', label: t('pay.byGig') },
            { value: 'member', label: t('pay.byMember') },
            { value: 'history', label: t('pay.history') },
          ]}
        />
        {view === 'history' ? (
          <PaymentHistory />
        ) : dues === undefined ? (
          <div className="space-y-3 pt-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[96px] rounded-[18px]" />
            ))}
          </div>
        ) : (
          <>
            {/* Summary: the one number that matters, beside the band marching home. */}
            <div className="glass-dark relative mt-3 overflow-hidden rounded-[22px] text-white lg:mt-5">
              <img
                src="/login/procession.webp"
                alt=""
                aria-hidden
                className="pointer-events-none absolute bottom-0 right-0 h-[40%] max-h-[150px] sm:h-[64%] w-auto object-contain object-right-bottom opacity-[0.18] [filter:brightness(0)_invert(1)]"
              />
              <div className="relative z-10 flex flex-col gap-4 px-5 pb-5 pt-4 sm:flex-row sm:items-end sm:gap-10 lg:px-7 lg:pb-6 lg:pt-5">
                <div>
                  <p className="text-[13.5px] font-medium text-white/70">{t('pay.totalDue')}</p>
                  <p className="num mt-0.5 text-[34px] font-bold leading-tight tracking-[-0.02em] text-[#f3cf86] lg:text-[42px]">{formatRupees(dues.totalDuePaise)}</p>
                </div>
                <dl className="flex gap-8 pb-1">
                  <div>
                    <dt className="text-[12.5px] text-white/65">{t('pay.k.musicians')}</dt>
                    <dd className="num text-[22px] font-bold leading-tight">{dues.members.length}</dd>
                  </div>
                  <div>
                    <dt className="text-[12.5px] text-white/65">{t('pay.k.orders')}</dt>
                    <dd className="num text-[22px] font-bold leading-tight">{dues.pendingGigs}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-primary-soft/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-primary-ink lg:max-w-[760px]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              {t('pay.hint')}
            </p>
            {dues.gigs.length === 0 ? (
              <EmptyPay title={t('pay.noGigs')} />
            ) : view === 'gig' ? (
              <ByGig gigs={dues.gigs} />
            ) : dues.members.length === 0 ? (
              <EmptyPay title={t('pay.allPaidTitle')} body={t('pay.allPaidBody')} />
            ) : (
              <ByMember dues={dues} />
            )}
          </>
        )}
      </main>
    </>
  );
}

function EmptyPay({ title, body }: { title: string; body?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <img src="/login/cap.webp" alt="" aria-hidden className="h-[110px] w-auto object-contain drop-shadow-[0_10px_18px_rgb(17_24_39/0.18)]" />
      <p className="mt-4 text-[17px] font-semibold">{title}</p>
      {body ? <p className="mt-1 max-w-[32ch] text-[14.5px] text-muted-strong">{body}</p> : null}
    </div>
  );
}

function ByGig({ gigs }: { gigs: GigDues[] }) {
  const { t, formatDate, pick } = useI18n();
  const navigate = useNavigate();
  const members = useMemberMap();
  return (
    <ul className="mt-3 grid items-start gap-3 md:grid-cols-2 lg:mt-4 lg:gap-4 2xl:grid-cols-3">
      {gigs.map((g, i) => {
        const gig = g.item.gig;
        return (
          <motion.li key={gig.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...fluid, delay: Math.min(i, 8) * 0.03 }}>
            <Card className="overflow-hidden">
              <button type="button" onClick={() => navigate(`/gigs/${gig.id}`)} className="flex w-full items-start gap-3 p-3.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="num block text-[13px] font-semibold text-muted">{formatDate(gig.gig_date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span className="deva mt-0.5 block break-words text-[16px] font-semibold leading-snug">{gigHeadline(gig) ?? t('gigs.noRoute')}</span>
                  {g.status !== 'none' ? (
                    <span className="num mt-1 block text-[13px] text-muted-strong">
                      {t('pay.paidOf', { paid: formatRupees(g.paidPaise), total: formatRupees(g.paidPaise + g.duePaise) })}
                    </span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  <Pill tone={PAY_TONE[g.status]} className="h-6 text-[12px]">
                    {t(PAY_LABEL[g.status])}
                  </Pill>
                  {g.duePaise > 0 ? <span className="num text-[15px] font-bold text-cancelled-fg">{t('pay.dueAmt', { amt: formatRupees(g.duePaise) })}</span> : null}
                </span>
              </button>
              {g.owed.length > 0 ? (
                <>
                  <ul className="divide-y divide-hairline border-t border-hairline bg-fill/40">
                    {g.owed.map((o) => (
                      <li key={o.memberId} className="flex items-center gap-3 px-3.5 py-2">
                        <span className="deva min-w-0 flex-1 break-words text-[14.5px]">{memberName(members?.get(o.memberId), pick)}</span>
                        <span className="num shrink-0 text-[14.5px] font-semibold">{formatRupees(o.duePaise)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="border-t border-hairline p-3">
                    <Button block variant="brass" onClick={() => navigate(settleHref(gig.id))}>
                      <HandCoins className="h-5 w-5" />
                      {t('settle.button')} · <span className="num">{formatRupees(g.duePaise)}</span>
                    </Button>
                  </div>
                </>
              ) : null}
            </Card>
          </motion.li>
        );
      })}
    </ul>
  );
}

function ByMember({ dues }: { dues: NonNullable<ReturnType<typeof useDues>> }) {
  const { t, formatDate, pick } = useI18n();
  const navigate = useNavigate();
  const members = useMemberMap();
  return (
    <ul className="mt-3 grid items-start gap-3 md:grid-cols-2 lg:mt-4 lg:gap-4 2xl:grid-cols-3">
      {dues.members.map((m, i) => (
        <motion.li key={m.memberId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...fluid, delay: Math.min(i, 8) * 0.03 }}>
          <Card className="overflow-hidden">
            <button type="button" onClick={() => navigate(`/team/${m.memberId}`)} className="flex w-full items-center gap-3 p-3.5 text-left">
              <span className="min-w-0 flex-1">
                <span className="deva block break-words text-[16px] font-semibold leading-snug">{memberName(members?.get(m.memberId), pick)}</span>
                <span className="num mt-0.5 block text-[13px] text-muted">{t('pay.gigsCount', { n: m.gigs.length })}</span>
              </span>
              <span className="num shrink-0 text-[16px] font-bold text-cancelled-fg">{formatRupees(m.duePaise)}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-label={t('pay.openLedger')} />
            </button>
            <ul className="divide-y divide-hairline border-t border-hairline bg-fill/40">
              {m.gigs.map(({ gig, duePaise }) => (
                <li key={gig.gig.id}>
                  <button type="button" onClick={() => navigate(settleHref(gig.gig.id))} className="flex w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-fill">
                    <span className="num w-[78px] shrink-0 text-[13px] font-semibold">{formatDate(gig.gig.gig_date)}</span>
                    <span className="deva min-w-0 flex-1 break-words text-[13.5px] text-muted-strong">{gigHeadline(gig.gig) ?? '—'}</span>
                    <span className="num shrink-0 text-[14px] font-semibold">{formatRupees(duePaise)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </motion.li>
      ))}
    </ul>
  );
}
