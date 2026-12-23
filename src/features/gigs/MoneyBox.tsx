import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowRight, Calculator, CheckCircle2, ChevronDown, Circle, Share2 } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Field, Input, MoneyInput } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { finalizeGig } from '@/data/finalize';
import { isLocked, toPayrollInput, type GigBundle } from '@/data/gig-model';
import { useOnline } from '@/data/hooks';
import { setFinancials, updateGig } from '@/data/repo';
import { Segmented } from '@/components/ui/controls';
import { useI18n, type StringKey } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { formatRupees } from '@/lib/money';
import { computePayroll, formatPercent, type MoneyBox, type PayrollIssue, type PayrollResult } from '@/lib/payroll';
import { cn } from '@/lib/utils';
import { useSeatNames } from './GigSheets';
import { DifferenceLine, OverridePopup, useFundFix, useOverride } from './ManualAmounts';

export function issueText(issue: PayrollIssue, t: (k: StringKey, v?: Record<string, string | number>) => string): string {
  switch (issue.code) {
    case 'UNMARKED':
      return t('issue.UNMARKED_DIRECT', { n: issue.seatIds.length });
    case 'NEGATIVE_POOL':
      return t('issue.NEGATIVE_POOL', { amt: formatRupees(issue.shortfallPaise) });
    case 'MISMATCH':
      return issue.differencePaise > 0 ? t('man.over', { amt: formatRupees(issue.differencePaise) }) : t('man.short', { amt: formatRupees(-issue.differencePaise) });
    default:
      return t('issue.INVALID_INPUT');
  }
}

/** The band's three lines, as on the paper register: बँड 1 (row 30), बँड 2 (row 31), बँड फंड. */
export function bandLines(p: PayrollResult, t: (k: StringKey, v?: Record<string, string | number>) => string) {
  const hint = (typed: boolean, auto: number, plain: StringKey) => (typed ? t('man.calc', { amt: formatRupees(auto) }) : t(plain));
  return [
    { key: 'b1', row: 30, label: t('band.one'), amount: p.band1Paise, typed: p.bandTyped.band1, hint: hint(p.bandTyped.band1, p.bandAuto.band1Paise, 'band.fullShare') },
    { key: 'b2', row: 31, label: t('band.two'), amount: p.band2Paise, typed: p.bandTyped.band2, hint: hint(p.bandTyped.band2, p.bandAuto.band2Paise, 'band.fullShare') },
    { key: 'fund', row: null, label: t('band.fund'), amount: p.bandFundPaise, typed: p.bandTyped.bandFund, hint: hint(p.bandTyped.bandFund, p.bandAuto.bandFundPaise, 'band.fundHint') },
  ];
}

/** Per-member breakdown, the band's lines and the conservation check. */
export function SettlementBreakdown({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult }) {
  const { t } = useI18n();
  const names = useSeatNames(bundle);
  const seatById = new Map(bundle.seats.map((s) => [s.id, s]));
  const balanced = payroll.memberPayoutsPaise + payroll.bandTotalPaise + payroll.expensesPaise === payroll.inflowPaise;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1 text-[12.5px] font-semibold text-muted">
        <span>{t('sum.attendance')}</span>
        <span>{t('sum.amount')}</span>
      </div>
      <ul className="divide-y divide-hairline overflow-hidden rounded-[16px] border border-hairline bg-card">
        {payroll.lines.map((l) => (
          <li key={l.seatId} className="flex min-h-12 items-center gap-3 px-3">
            <span className="num w-6 text-[12px] text-muted">{seatById.get(l.seatId)?.sr_no}</span>
            <span className="deva min-w-0 flex-1 break-words text-[15px] leading-snug">{names.get(l.seatId)}</span>
            <span className="num w-[56px] text-right text-[13px] text-muted-strong">{l.marked ? formatPercent(l.percentBp) : '—'}</span>
            <span className="num w-[84px] text-right text-[15px] font-semibold">{formatRupees(l.amountPaise)}</span>
          </li>
        ))}
        {bandLines(payroll, t).map((b) => (
          <li key={b.key} className="flex min-h-12 items-center gap-3 bg-band-soft/40 px-3">
            <span className="num w-6 text-[12px] text-muted">{b.row ?? ''}</span>
            <span className="min-w-0 flex-1">
              <span className="deva block text-[15px] font-semibold text-band">{b.label}</span>
              <span className="block text-[12px] text-muted">{b.hint}</span>
            </span>
            <span className="num text-[15px] font-semibold text-band">{formatRupees(b.amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-1.5 rounded-[16px] bg-fill/70 p-3.5 text-[14px]">
        <Row label={t('money.totalCall')} value={payroll.inflowPaise - (bundle.financials?.tips_other_paise ?? 0)} />
        {bundle.financials?.tips_other_paise ? <Row label={t('money.tips')} value={bundle.financials.tips_other_paise} /> : null}
        <Row label={t('sum.deductions')} value={-payroll.expensesPaise} />
        <Row label={t('money.net')} value={payroll.netPoolPaise} strong />
        <div className="my-1 h-px bg-hairline-strong" />
        <Row label={t('sum.musicians')} value={payroll.memberPayoutsPaise} />
        <Row label={`${t('band.one')} + ${t('band.two')}`} value={payroll.band1Paise + payroll.band2Paise} />
        <Row label={t('band.fund')} value={payroll.bandFundPaise} />
        <div className="my-1 h-px bg-hairline-strong" />
        <Row label={t('band.total')} value={payroll.bandTotalPaise} strong />
        {payroll.manual ? (
          <DifferenceLine payroll={payroll} className="pt-1.5" />
        ) : (
          <>
            <p className={cn('flex items-center gap-1.5 pt-1.5 text-[13px] font-medium', balanced ? 'text-present-fg' : 'text-danger')}>
              {balanced ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              {t('sum.check')}
            </p>
            <p className="text-[12px] text-muted">{bundle.gig.rounding_unit_paise === 1000 ? t('sum.rounding10') : t('sum.rounding1')}</p>
          </>
        )}
      </dl>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className={cn('deva text-muted-strong', strong && 'font-semibold text-ink')}>{label}</dt>
      <dd className={cn('num', strong ? 'text-[16px] font-bold text-band' : 'font-medium', value < 0 && 'text-absent-fg')}>{value < 0 ? `−${formatRupees(-value)}` : formatRupees(value)}</dd>
    </div>
  );
}

/** Rounding is the only per-order money choice; Band 1 and Band 2 are always included. */
export function IncludedCard({ bundle, locked }: { bundle: GigBundle; locked: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const gig = bundle.gig;
  const save = async (fields: Parameters<typeof updateGig>[1]) => {
    try {
      await updateGig(gig.id, fields);
      tick(6);
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    }
  };
  return (
    <section className="card p-4">
      <h3 className="text-[15px] font-semibold text-ink">{t('inc.title')}</h3>
      <p className="deva mt-1 text-[13px] leading-snug text-muted-strong">{t('band.always')}</p>
      {locked ? <p className="mt-1 text-[13px] text-muted">{t('inc.lockedNote')}</p> : null}
      <div className={cn('mt-4', locked && 'pointer-events-none opacity-60')}>
        <p className="mb-1.5 text-[14.5px] font-semibold text-ink">{t('inc.rounding')}</p>
        <Segmented
          size="sm"
          value={String(gig.rounding_unit_paise) as '1000' | '100'}
          onChange={(v) => void save({ rounding_unit_paise: Number(v) as 100 | 1000 })}
          options={[
            { value: '1000', label: '₹10' },
            { value: '100', label: '₹1' },
          ]}
        />
        <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{t('inc.roundingHint')}</p>
      </div>
    </section>
  );
}

const sharesText = (bp: number) => {
  const v = bp / 10000;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
};

/** Step-by-step explanation with this order's real numbers. */
export function HowCalculated({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const p = payroll;
  const T = sharesText(p.totalUnits);
  const steps: { label: string; value: string; note?: string; strong?: boolean }[] = [
    { label: t('how.moneyIn'), value: formatRupees(p.inflowPaise) },
    { label: t('how.minusExpenses'), value: `−${formatRupees(p.expensesPaise)}` },
    { label: t('how.toShare'), value: formatRupees(p.netPoolPaise), strong: true },
    {
      label: t('how.oneShare'),
      value: formatRupees(p.perFullSharePaise),
      note: `${t('how.shares', { m: sharesText(p.musicianUnits), b: sharesText(p.bandUnits), t: T })} · ${t('how.oneShareNote', { pool: formatRupees(Math.max(0, p.netPoolPaise)), t: T, r: bundle.gig.rounding_unit_paise / 100 })}`,
    },
    { label: `${t('band.one')} + ${t('band.two')}`, value: formatRupees(p.band1Paise + p.band2Paise), note: t('band.fullShare') },
    { label: t('band.fund'), value: formatRupees(p.bandFundPaise), strong: true, note: t('band.fundHint') },
  ];
  return (
    <section className="card overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass-soft text-brass-ink">
          <Calculator className="h-[18px] w-[18px]" />
        </span>
        <span className="flex-1 text-[15px] font-semibold text-ink">{t('how.title')}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }} className="text-muted">
          <ChevronDown className="h-5 w-5" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 32 }} className="overflow-hidden">
            <ol className="space-y-2.5 border-t border-hairline px-4 py-3.5">
              {steps.map((s, i) => (
                <li key={i} className={cn('rounded-xl px-3 py-2', s.strong ? 'bg-primary-soft/60' : 'bg-fill/60')}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={cn('deva text-[14px]', s.strong ? 'font-semibold text-ink' : 'text-muted-strong')}>{s.label}</span>
                    <span className={cn('num shrink-0 text-[15px]', s.strong ? 'font-bold text-ink' : 'font-semibold')}>{s.value}</span>
                  </div>
                  {s.note ? <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{s.note}</p> : null}
                </li>
              ))}
              <li className="px-1 text-[12.5px] leading-snug text-muted">{t('how.eachGets')}</li>
            </ol>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function moneyOf(bundle: GigBundle): MoneyBox & { note: string } {
  const f = bundle.financials;
  return {
    totalCallPaise: f?.total_call_paise ?? 0,
    tipsOtherPaise: f?.tips_other_paise ?? 0,
    busFarePaise: f?.bus_fare_paise ?? 0,
    otherExpensePaise: f?.other_expense_paise ?? 0,
    note: f?.other_expense_note ?? '',
  };
}

export function MoneyBoxSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet('money');
  const { t } = useI18n();
  const toast = useToast();
  const locked = isLocked(bundle.gig);
  const [m, setM] = useState(() => moneyOf(bundle));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sheet.isOpen) setM(moneyOf(bundle));
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live preview while typing: same engine, local money values.
  const preview = useMemo(() => {
    try {
      const { totalCallPaise, tipsOtherPaise, busFarePaise, otherExpensePaise } = m;
      return computePayroll({ ...toPayrollInput(bundle), money: { totalCallPaise, tipsOtherPaise, busFarePaise, otherExpensePaise } });
    } catch {
      return null;
    }
  }, [bundle, m]);

  const dirty = JSON.stringify(moneyOf(bundle)) !== JSON.stringify(m);
  const save = async () => {
    if (!dirty || locked) return;
    await setFinancials(bundle.gig.id, {
      total_call_paise: m.totalCallPaise,
      tips_other_paise: m.tipsOtherPaise,
      bus_fare_paise: m.busFarePaise,
      other_expense_paise: m.otherExpensePaise,
      other_expense_note: m.note.trim() || null,
    });
    toast.show(t('money.saved'), { tone: 'success', ms: 1400 });
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof MoneyBox) => (v: number) => setM((cur) => ({ ...cur, [k]: v }));
  const inflow = m.totalCallPaise + m.tipsOtherPaise;
  const expenses = m.busFarePaise + m.otherExpensePaise;

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={() => {
        void run(save);
        sheet.close();
      }}
      full
      title={t('money.title')}
      footer={
        locked ? (
          <Button block onClick={sheet.close}>
            {t('action.done')}
          </Button>
        ) : (
          <div className="flex gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => run(async () => { await save(); sheet.close(); })}>
              {t('action.save')}
            </Button>
            <Button block disabled={busy} onClick={() => run(async () => { await save(); sheet.swapTo('finalize'); })}>
              {t('ws.review')}
              <ArrowRight className="h-5 w-5" />
            </Button>
          </div>
        )
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 -mb-1 text-[13px] font-semibold text-present-fg">{t('money.inflow')}</div>
        <Field label={<span className="deva">{t('money.totalCall')}</span>}>{(id) => <MoneyInput id={id} disabled={locked} valuePaise={m.totalCallPaise} onChangePaise={set('totalCallPaise')} />}</Field>
        <Field label={<span className="deva">{t('money.tips')}</span>}>{(id) => <MoneyInput id={id} disabled={locked} valuePaise={m.tipsOtherPaise} onChangePaise={set('tipsOtherPaise')} />}</Field>
        <div className="col-span-2 -mb-1 mt-2 text-[13px] font-semibold text-absent-fg">{t('money.expenses')}</div>
        <Field label={<span className="deva">{t('money.bus')}</span>}>{(id) => <MoneyInput id={id} disabled={locked} valuePaise={m.busFarePaise} onChangePaise={set('busFarePaise')} />}</Field>
        <Field label={<span className="deva">{t('money.other')}</span>}>{(id) => <MoneyInput id={id} disabled={locked} valuePaise={m.otherExpensePaise} onChangePaise={set('otherExpensePaise')} />}</Field>
        {m.otherExpensePaise > 0 ? (
          <Field className="col-span-2" label={t('money.otherNote')}>
            {(id) => <Input id={id} className="deva" disabled={locked} value={m.note} onChange={(e) => setM((c) => ({ ...c, note: e.target.value }))} />}
          </Field>
        ) : null}
      </div>

      <div className="velvet mt-4 grid grid-cols-3 gap-2 rounded-[18px] p-3.5">
        <div>
          <p className="text-[11.5px] text-white/60">{t('money.inflow')}</p>
          <p className="num text-[16px] font-semibold">{formatRupees(inflow)}</p>
        </div>
        <div>
          <p className="text-[11.5px] text-white/60">{t('money.expenses')}</p>
          <p className="num text-[16px] font-semibold">−{formatRupees(expenses)}</p>
        </div>
        <div className="text-right">
          <p className="text-[11.5px] text-white/60">{t('money.net')}</p>
          <p className="num text-[18px] font-bold text-[#f0c873]">{formatRupees(inflow - expenses)}</p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <IncludedCard bundle={bundle} locked={locked} />
        {preview && inflow > 0 && !preview.manual ? <HowCalculated bundle={bundle} payroll={preview} /> : null}
      </div>

      <div className="mt-5 pb-4">
        {preview && inflow > 0 ? (
          <>
            <SettlementBreakdown bundle={bundle} payroll={preview} />
          </>
        ) : (
          <p className="py-6 text-center text-[14px] text-muted">{t('sum.empty')}</p>
        )}
      </div>
    </Sheet>
  );
}

export function FinalizeSheet({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult | null }) {
  const sheet = useSheet('finalize');
  const { t } = useI18n();
  const toast = useToast();
  const online = useOnline();
  const { state } = useAuth();
  const isDemo = state.status === 'ready' && state.isDemo;
  const [busy, setBusy] = useState(false);
  const override = useOverride();
  const fix = useFundFix(bundle, payroll);
  if (!payroll) return <Sheet open={false} onClose={sheet.close} title="">{null}</Sheet>;

  const unmarked = payroll.issues.some((i) => i.code === 'UNMARKED');
  const money = payroll.inflowPaise > 0;
  const balanced = !payroll.issues.some((i) => i.code === 'NEGATIVE_POOL' || i.code === 'INVALID_INPUT' || i.code === 'MISMATCH');
  const net = isDemo || online;
  const ready = payroll.canFinalize && money && net;
  /** Manual order that leaves money over: allowed after two confirmations. Over the pool: never. */
  const canOverride = !ready && payroll.overridable && money && net;
  const left = -payroll.differencePaise;
  const finalize = async (confirmed: boolean) => {
    setBusy(true);
    try {
      if (confirmed) await override.dismiss();
      await finalizeGig(bundle.gig.id, confirmed ? { differencePaise: payroll.differencePaise } : undefined);
      tick(20);
      toast.show(t('fin.done', { n: payroll.lines.length }), { tone: 'success' });
      sheet.swapTo('share');
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error', ms: 5000 });
    } finally {
      setBusy(false);
    }
  };
  const checks: { ok: boolean; label: string }[] = [
    { ok: !unmarked, label: payroll.manual ? t('fin.markedManual') : t('fin.marked') },
    { ok: money, label: t('fin.money') },
    { ok: balanced && money, label: t('fin.balanced') },
    { ok: net, label: isDemo ? t('fin.onlineDemo') : t('fin.online') },
  ];

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={override.step ? override.cancel : sheet.close}
      full
      title={t('fin.title')}
      footer={
        <div className="space-y-2">
          <Button
            block
            size="lg"
            variant="success"
            disabled={!(ready || canOverride) || busy}
            onClick={() => (canOverride ? override.start() : void finalize(false))}
          >
            <CheckCircle2 className="h-5 w-5" />
            {t('fin.button')}
          </Button>
          {!ready ? (
            <Button block variant="ghost" onClick={() => sheet.swapTo('share')}>
              <Share2 className="h-4 w-4" />
              {t('fin.draftShare')}
            </Button>
          ) : null}
        </div>
      }
    >
      {canOverride && override.step === 1 ? (
        <OverridePopup step={1} title={t('ovr.title1')} fix={fix} onCancel={override.cancel} onConfirm={override.next} confirmLabel={t('ovr.continue')}>
          <ul className="space-y-1">
            {payroll.issues.map((iss, i) => (
              <li key={i} className="num">{issueText(iss, t)}</li>
            ))}
          </ul>
        </OverridePopup>
      ) : null}
      {canOverride && override.step === 2 ? (
        <OverridePopup step={2} title={t('ovr.title2')} onCancel={override.cancel} onConfirm={() => void finalize(true)} confirmLabel={t('ovr.confirm')}>
          <p className="num">{left > 0 ? t('ovr.body2', { amt: formatRupees(left) }) : t('ovr.body2Unmarked')}</p>
        </OverridePopup>
      ) : null}
      <ul className="space-y-1">
        {checks.map((c) => (
          <li key={c.label} className="flex min-h-11 items-center gap-3">
            {c.ok ? <CheckCircle2 className="h-6 w-6 text-present-fg" /> : <Circle className="h-6 w-6 text-hairline-strong" />}
            <span className={cn('text-[15px]', c.ok ? 'text-ink' : 'text-muted-strong')}>{c.label}</span>
          </li>
        ))}
      </ul>
      {payroll.issues.length ? (
        <ul className="mt-3 space-y-2">
          {payroll.issues.map((iss, i) => (
            <li key={i} className="flex items-start gap-2.5 rounded-[14px] bg-warning-bg px-3.5 py-2.5 text-[14px] text-warning-fg">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {issueText(iss, t)}
            </li>
          ))}
        </ul>
      ) : null}
      {bundle.gig.revision > 0 ? <p className="mt-3 rounded-[14px] bg-primary-soft px-3.5 py-2.5 text-[14px] text-primary-ink">{t('fin.revision', { n: bundle.gig.revision + 1 })}</p> : null}
      {money ? (
        <div className="mt-5 space-y-3 pb-4">
          {payroll.manual ? null : <HowCalculated bundle={bundle} payroll={payroll} />}
          <SettlementBreakdown bundle={bundle} payroll={payroll} />
        </div>
      ) : null}
    </Sheet>
  );
}
