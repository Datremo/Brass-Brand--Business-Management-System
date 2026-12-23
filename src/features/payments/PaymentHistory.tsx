import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { MemberPicker } from '@/components/MemberPicker';
import { periodLabel } from '@/components/PeriodNav';
import { PeriodKinds, PeriodStepper, usePeriod } from '@/components/PeriodFilter';
import { Pill, Skeleton } from '@/components/ui/controls';
import { useBand, useLedger, useMemberMap } from '@/data/hooks';
import { useI18n, type StringKey } from '@/i18n';
import { formatRupees } from '@/lib/money';
import { inPeriod } from '@/lib/season';
import { memberName } from '@/features/gigs/gig-ui';

const CASH = new Set(['payout', 'advance', 'repayment']);
const fluid = { type: 'spring', stiffness: 300, damping: 32 } as const;

/** Money actually handed over (or returned), per musician, for any period. */
export function PaymentHistory() {
  const i18n = useI18n();
  const { t, formatDate, pick } = i18n;
  const navigate = useNavigate();
  const band = useBand();
  const ledger = useLedger();
  const members = useMemberMap();
  const ps = usePeriod('month', band?.season_start_month ?? 11);
  const [memberId, setMemberId] = useState<string | null>(null);

  const entries = useMemo(() => {
    if (!ledger) return undefined;
    // A payment entered by mistake is reversed, never deleted: leave out both halves.
    const reversed = new Set(ledger.map((e) => e.reverses_txn_id).filter(Boolean) as string[]);
    return ledger
      .filter((e) => e.account === 'member' && CASH.has(e.txn_type) && !e.reverses_txn_id && !reversed.has(e.id))
      .filter((e) => (!memberId || e.member_id === memberId) && inPeriod(e.occurred_on, ps.period))
      .sort((a, b) => (a.occurred_on === b.occurred_on ? (a.created_at < b.created_at ? 1 : -1) : a.occurred_on < b.occurred_on ? 1 : -1));
  }, [ledger, memberId, ps.period?.from, ps.period?.to]);

  const sum = (type: string) => (entries ?? []).filter((e) => e.txn_type === type).reduce((a, e) => a + Math.abs(e.amount_paise), 0);
  const label =
    ps.kind === 'range'
      ? `${formatDate(ps.range.from <= ps.range.to ? ps.range.from : ps.range.to)} – ${formatDate(ps.range.from <= ps.range.to ? ps.range.to : ps.range.from)}`
      : periodLabel(ps.kind, ps.anchor, ps.startMonth, i18n);

  return (
    <section className="mt-3 lg:mt-5">
      <div className="grid gap-2.5 lg:grid-cols-[minmax(280px,380px)_1fr] lg:items-center lg:gap-4">
        <MemberPicker value={memberId} onChange={setMemberId} />
        <PeriodKinds state={ps} className="lg:ml-auto lg:w-[420px]" />
      </div>
      <PeriodStepper state={ps} />

      {!entries || !members ? (
        <Skeleton className="mt-3 h-[160px] rounded-[22px]" />
      ) : (
        <>
          <motion.div layout transition={fluid} className="velvet mt-3 rounded-[16px] px-4 py-3.5 text-white lg:mt-4 lg:flex lg:items-center lg:justify-between lg:gap-10 lg:rounded-[18px] lg:px-6">
            <p className="deva text-[15px] font-semibold text-white/85">
              {memberId ? memberName(members.get(memberId), pick) : t('pay.h.everyone')} <span className="font-normal text-white/60">· {label}</span>
            </p>
            <dl className="mt-2.5 grid grid-cols-3 gap-3 lg:mt-0 lg:gap-12">
              <div>
                <dt className="text-[12.5px] text-white/65">{t('pay.h.given')}</dt>
                <dd className="num mt-0.5 text-[clamp(20px,6vw,30px)] font-bold leading-none text-[#f0c873]">{formatRupees(sum('payout'))}</dd>
              </div>
              <div>
                <dt className="text-[12.5px] text-white/65">{t('pay.h.advances')}</dt>
                <dd className="num mt-0.5 text-[clamp(20px,6vw,30px)] font-bold leading-none">{formatRupees(sum('advance'))}</dd>
              </div>
              <div>
                <dt className="text-[12.5px] text-white/65">{t('pay.h.returned')}</dt>
                <dd className="num mt-0.5 text-[clamp(20px,6vw,30px)] font-bold leading-none">{formatRupees(sum('repayment'))}</dd>
              </div>
            </dl>
            <p className="num mt-3 text-[12.5px] text-white/60">{t('pay.h.count', { n: entries.length })}</p>
          </motion.div>

          {entries.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <img src="/login/cap.webp" alt="" aria-hidden className="h-[96px] w-auto object-contain opacity-90" />
              <p className="mt-4 text-[17px] font-semibold">{t('pay.h.empty')}</p>
              <p className="mt-1 max-w-[34ch] text-[14.5px] text-muted-strong">{t('pay.h.emptyBody')}</p>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[20px] border border-hairline bg-card shadow-[var(--shadow-card)] lg:mt-4">
              <ul className="divide-y divide-hairline">
                {entries.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => e.member_id && navigate(`/team/${e.member_id}`)}
                      className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 text-left hover:bg-fill/50 lg:grid-cols-[120px_1fr_160px_140px_20px] lg:gap-4 lg:px-5"
                    >
                      <span className="num text-[13px] font-semibold text-muted lg:text-[14px] lg:text-ink">{formatDate(e.occurred_on, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      <span className="col-start-1 row-start-2 min-w-0 lg:col-start-auto lg:row-start-auto">
                        <span className="deva block break-words text-[15px] font-semibold leading-snug text-ink">{memberName(members.get(e.member_id ?? ''), pick)}</span>
                        {e.note ? <span className="block truncate text-[12.5px] text-muted">{e.note}</span> : null}
                      </span>
                      <span className="col-start-2 row-start-1 flex justify-end lg:col-start-auto lg:row-start-auto lg:justify-start">
                        <Pill tone={e.txn_type === 'payout' ? 'present' : e.txn_type === 'advance' ? 'warning' : 'neutral'} className="h-6 text-[12px]">
                          {t(`txn.${e.txn_type}` as StringKey, { date: '' })}
                        </Pill>
                      </span>
                      <span className="num col-start-2 row-start-2 text-right text-[15.5px] font-bold text-ink lg:col-start-auto lg:row-start-auto">{formatRupees(Math.abs(e.amount_paise))}</span>
                      <ChevronRight className="hidden h-4 w-4 text-muted lg:block" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
