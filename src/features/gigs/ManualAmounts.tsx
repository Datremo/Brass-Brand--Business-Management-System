/** Manual mode: typed amounts on every line, the running difference, and the two-step override. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import type { GigBundle } from '@/data/gig-model';
import { clearTypedAmounts, setBandAmounts, updateGig, type BandAmounts } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { formatRupees } from '@/lib/money';
import type { PayrollResult } from '@/lib/payroll';
import { cn } from '@/lib/utils';

const rupees = (paise: number) => String(Math.floor(paise / 100));

/**
 * Whole-rupee box that shows the calculated amount until someone types. Saves when you leave the box
 * (or press Enter, which moves to the next box). Clearing it brings the calculated amount back.
 */
export function AmountBox({
  valuePaise,
  typed,
  label,
  invalid,
  className,
  onCommit,
}: {
  valuePaise: number;
  typed: boolean;
  label: string;
  invalid?: boolean;
  className?: string;
  /** null = use the calculated amount again */
  onCommit: (paise: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null); // null = not being edited
  const pending = useRef<{ draft: string | null; commit: () => void }>({ draft: null, commit: () => {} });

  const commit = () => {
    const d = pending.current.draft;
    if (d === null) return;
    pending.current.draft = null;
    if (d === '') {
      if (typed) onCommit(null);
    } else if (d !== rupees(valuePaise)) onCommit(Number(d) * 100);
  };
  useEffect(() => {
    pending.current.commit = commit;
  });
  // Leaving the screen with the box still focused (Back button) must not lose the amount.
  useEffect(() => {
    const p = pending.current;
    return () => p.commit();
  }, []);

  return (
    <span className={cn('relative block w-[112px] shrink-0', className)}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[14px] text-muted">₹</span>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        enterKeyHint="next"
        data-amount-box
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={draft ?? rupees(valuePaise)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, '').slice(0, 9).replace(/^0+(?=\d)/, '');
          pending.current.draft = d;
          setDraft(d);
        }}
        onBlur={() => {
          commit();
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const all = [...document.querySelectorAll<HTMLInputElement>('[data-amount-box]')];
          const next = all[all.indexOf(e.currentTarget) + 1];
          if (next) next.focus();
          else e.currentTarget.blur();
        }}
        className={cn(
          'num block h-11 w-full rounded-[12px] border bg-card pl-6 pr-2.5 text-right text-[16px] font-semibold outline-none transition-[border-color,box-shadow] focus:border-primary focus:shadow-[0_0_0_3px_rgb(107_18_38/0.14)]',
          typed || draft !== null ? 'border-brass/60 text-ink' : 'border-hairline-strong text-muted-strong',
          invalid && 'border-danger text-danger',
        )}
      />
    </span>
  );
}

/** What is left to give, or how much too much was typed. */
export function DifferenceLine({ payroll, className }: { payroll: PayrollResult; className?: string }) {
  const { t } = useI18n();
  const d = payroll.differencePaise;
  return (
    <p className={cn('flex items-start gap-1.5 text-[13.5px] font-medium leading-snug', d === 0 ? 'text-present-fg' : d > 0 ? 'text-danger' : 'text-warning-fg', className)} role="status">
      {d === 0 ? <CheckCircle2 className="mt-px h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-px h-4 w-4 shrink-0" />}
      <span className="num">{d === 0 ? t('man.ok') : d > 0 ? t('man.over', { amt: formatRupees(d) }) : t('man.short', { amt: formatRupees(-d) })}</span>
    </p>
  );
}

/** Put the difference into (or take it out of) बँड फंड; null when the fund cannot cover it. */
export function useFundFix(bundle: GigBundle, payroll: PayrollResult | null) {
  const { t } = useI18n();
  const toast = useToast();
  if (!payroll?.manual || payroll.differencePaise === 0) return null;
  const next = payroll.bandFundPaise - payroll.differencePaise;
  if (next < 0) return null;
  const amt = formatRupees(Math.abs(payroll.differencePaise));
  return {
    label: payroll.differencePaise < 0 ? t('man.toFund', { amt }) : t('man.fromFund', { amt }),
    run: async () => {
      try {
        await setBandAmounts(bundle.gig.id, { manual_fund_paise: next });
        tick(10);
      } catch (e) {
        toast.show(t(errorKey(e)), { tone: 'error' });
      }
    },
  };
}

/** Calculated / Manual switch for one order, with the running check while in manual mode. */
export function AmountModeCard({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult | null }) {
  const { t } = useI18n();
  const toast = useToast();
  const fix = useFundFix(bundle, payroll);
  const manual = !!bundle.gig.manual_amounts;
  const anyTyped = !!payroll && (payroll.lines.some((l) => l.typed) || Object.values(payroll.bandTyped).some(Boolean));
  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      tick(8);
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    }
  };
  return (
    <section className="card mt-3 p-3.5 lg:p-5" aria-label={t('man.title')}>
      <div className="gap-4 sm:flex sm:items-center">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">{t('man.title')}</h3>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{manual ? t('man.hintManual') : t('man.hintAuto')}</p>
        </div>
        <Segmented
          size="sm"
          className="mt-2.5 sm:mt-0 sm:w-[240px] sm:shrink-0"
          ariaLabel={t('man.title')}
          value={manual ? 'manual' : 'auto'}
          onChange={(v) => void run(() => updateGig(bundle.gig.id, { manual_amounts: v === 'manual' }))}
          options={[
            { value: 'auto', label: t('man.auto') },
            { value: 'manual', label: t('man.manual') },
          ]}
        />
      </div>
      {manual && payroll ? (
        <div className="mt-3 border-t border-hairline pt-3">
          <DifferenceLine payroll={payroll} />
          {fix || anyTyped ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {fix ? (
                <Button size="sm" variant="soft" onClick={() => void fix.run()}>
                  {fix.label}
                </Button>
              ) : null}
              {anyTyped ? (
                <Button size="sm" variant="ghost" onClick={() => void run(() => clearTypedAmounts(bundle.gig.id))}>
                  <RotateCcw className="h-4 w-4" />
                  {t('man.reset')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export const BAND_FIELD: Record<string, keyof BandAmounts> = { b1: 'manual_band1_paise', b2: 'manual_band2_paise', fund: 'manual_fund_paise' };

/**
 * Two popups before saving amounts that do not add up. Each is a history entry, so Android Back
 * closes the popup and leaves the sheet underneath open.
 */
export function useOverride() {
  const first = useSheet('override-1');
  const second = useSheet('override-2');
  const step: 0 | 1 | 2 = second.isOpen ? 2 : first.isOpen ? 1 : 0;
  const top = step === 2 ? second : first;
  /** Close the popup and wait until the browser history has settled. */
  const dismiss = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          window.removeEventListener('popstate', done);
          setTimeout(resolve, 0);
        };
        const timer = setTimeout(done, 400);
        window.addEventListener('popstate', done);
        top.close();
      }),
    [top],
  );
  return { step, start: () => first.open(), next: () => first.swapTo('override-2'), cancel: () => top.close(), dismiss };
}

/** Popup drawn over the sheet that hosts it (render it as a child of <Sheet>). */
export function OverridePopup({
  step,
  title,
  children,
  fix,
  onCancel,
  onConfirm,
  confirmLabel,
}: {
  step: 1 | 2;
  title: string;
  children: React.ReactNode;
  fix?: { label: string; run: () => Promise<void> } | null;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, [step]);
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] bg-[rgb(40_8_16/0.45)] p-5" onClick={onCancel}>
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="override-title"
        aria-describedby="override-body"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-[380px] overflow-y-auto rounded-[22px] bg-card p-5 shadow-[var(--shadow-sheet)] outline-none"
      >
        <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', step === 1 ? 'bg-warning-bg text-warning-fg' : 'bg-cancelled-bg text-cancelled-fg')}>
          <AlertTriangle className="h-5 w-5" />
        </span>
        <h2 id="override-title" className="mt-3 text-[18px] font-semibold leading-snug text-ink">
          {title}
        </h2>
        <div id="override-body" className="mt-1.5 text-[14.5px] leading-relaxed text-muted-strong">
          {children}
        </div>
        <div className="mt-5 space-y-2">
          {fix ? (
            <Button block onClick={() => void fix.run().then(onCancel)}>
              {fix.label}
            </Button>
          ) : null}
          <Button block variant={fix ? 'secondary' : 'primary'} onClick={onCancel}>
            {t('man.goBack')}
          </Button>
          <Button block variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
