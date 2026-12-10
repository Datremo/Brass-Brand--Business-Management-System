import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, HandCoins, PartyPopper } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import type { GigBundle } from '@/data/gig-model';
import { useLedger } from '@/data/hooks';
import { settleGig } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import type { PaymentMethod } from '@/lib/ledger';
import { formatRupees } from '@/lib/money';
import { planGigSettlement } from '@/lib/settle';
import { cn, todayISO } from '@/lib/utils';
import { useSeatNames } from './GigSheets';

function usePlan(bundle: GigBundle) {
  const ledger = useLedger();
  return useMemo(() => (ledger ? planGigSettlement(ledger, bundle.gig.id) : undefined), [ledger, bundle.gig.id]);
}

/** Shown on a finalized gig: one tap opens the Settle all panel. */
export function SettleCard({ bundle }: { bundle: GigBundle }) {
  const { t } = useI18n();
  const sheet = useSheet('settle');
  const plan = usePlan(bundle);
  if (!plan) return null;
  const due = plan.filter((p) => p.duePaise > 0);
  const total = due.reduce((a, p) => a + p.duePaise, 0);
  if (!due.length) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-[18px] border border-present-fg/15 bg-present-bg/70 px-4 py-3 text-present-fg">
        <PartyPopper className="h-5 w-5 shrink-0" />
        <p className="text-[14.5px] font-semibold">{t('settle.cardDone')}</p>
      </div>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-dark relative mt-3 flex flex-wrap items-center gap-3 overflow-hidden rounded-[20px] px-4 py-3.5">
      <img
        src="/login/procession.webp"
        alt=""
        aria-hidden
        className="pointer-events-none absolute -bottom-1 right-28 hidden h-[60px] w-auto object-contain opacity-[0.14] min-[520px]:block [filter:brightness(0)_invert(1)]"
      />
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#f3cf86]">
        <HandCoins className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-white">{t('settle.cardTitle')}</p>
        <p className="num text-[13px] text-white/70">{t('settle.cardBody', { amt: formatRupees(total), n: due.length })}</p>
      </div>
      <Button variant="brass" onClick={() => sheet.open()} className="shrink-0">
        {t('settle.button')}
      </Button>
    </motion.div>
  );
}

export function SettleAllSheet({ bundle }: { bundle: GigBundle }) {
  const { t, formatDate } = useI18n();
  const toast = useToast();
  const sheet = useSheet('settle');
  const plan = usePlan(bundle);
  const names = useSeatNames(bundle);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  const seatOfMember = useMemo(() => new Map(bundle.seats.map((s) => [s.member_id, s])), [bundle.seats]);
  const due = useMemo(
    () => (plan ?? []).filter((p) => p.duePaise > 0).sort((a, b) => (seatOfMember.get(a.memberId)?.sr_no ?? 999) - (seatOfMember.get(b.memberId)?.sr_no ?? 999)),
    [plan, seatOfMember],
  );

  // Tick everyone once per opening — also when the ledger finishes loading after the panel opened.
  const seeded = useRef(false);
  useEffect(() => {
    if (!sheet.isOpen) {
      seeded.current = false;
      return;
    }
    if (!seeded.current && plan) {
      seeded.current = true;
      setPicked(new Set(due.map((d) => d.memberId)));
    }
  }, [sheet.isOpen, plan, due]);

  const chosen = due.filter((d) => picked.has(d.memberId));
  const total = chosen.reduce((a, d) => a + d.duePaise, 0);
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      tick(5);
      return next;
    });

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={t('settle.title')}
      description={t('settle.sub')}
      footer={
        <Button
          block
          size="lg"
          variant="success"
          disabled={busy || chosen.length === 0}
          onClick={async () => {
            setBusy(true);
            try {
              const n = await settleGig(
                bundle.gig.id,
                chosen.map((d) => ({ memberId: d.memberId, amountPaise: d.duePaise })),
                method,
                date,
                t('settle.note', { date: formatDate(bundle.gig.gig_date) }),
              );
              tick(20);
              toast.show(t('settle.done', { n }), { tone: 'success' });
              sheet.close();
            } catch (e) {
              toast.show(t(errorKey(e)), { tone: 'error' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Check className="h-5 w-5" />
          {t('settle.pay', { amt: formatRupees(total), n: chosen.length })}
        </Button>
      }
    >
      {due.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-muted">{t('settle.nothing')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('settle.method')}>
              {() => (
                <Segmented
                  size="sm"
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: 'cash', label: t('po.cash') },
                    { value: 'upi', label: 'UPI' },
                  ]}
                />
              )}
            </Field>
            <Field label={t('settle.date')}>{(id) => <Input id={id} type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />}</Field>
          </div>
          <div className="mt-4 flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setPicked(picked.size === due.length ? new Set() : new Set(due.map((d) => d.memberId)))}
              className="press rounded-lg px-1 py-1.5 text-[14px] font-semibold text-primary"
            >
              {t('settle.selectAll')}
            </button>
            <span className="num text-[13px] text-muted">
              {chosen.length}/{due.length}
            </span>
          </div>
          <ul className="mt-1 divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-card">
            {due.map((d) => {
              const on = picked.has(d.memberId);
              const seat = seatOfMember.get(d.memberId);
              const heldBack = d.earnedPaise - d.paidForGigPaise - d.duePaise;
              return (
                <li key={d.memberId}>
                  <button type="button" onClick={() => toggle(d.memberId)} aria-pressed={on} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left">
                    <span
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors',
                        on ? 'border-primary bg-primary text-white' : 'border-hairline-strong bg-card',
                      )}
                    >
                      {on ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                    </span>
                    <span className="num w-6 shrink-0 text-[12.5px] text-muted">{seat?.sr_no}</span>
                    <span className="min-w-0 flex-1">
                      <span className="deva block break-words text-[15px] leading-snug text-ink">{seat ? names.get(seat.id) : d.memberId}</span>
                      {d.paidForGigPaise > 0 ? <span className="block text-[12px] text-muted">{t('settle.paidNote', { amt: formatRupees(d.paidForGigPaise) })}</span> : null}
                      {heldBack > 0 ? <span className="block text-[12px] text-owes-fg">{t('settle.advanceNote', { amt: formatRupees(heldBack) })}</span> : null}
                    </span>
                    <span className={cn('num shrink-0 text-[15.5px] font-semibold', on ? 'text-ink' : 'text-muted line-through')}>{formatRupees(d.duePaise)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
