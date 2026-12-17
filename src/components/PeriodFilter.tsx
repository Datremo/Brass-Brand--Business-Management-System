import { useState } from 'react';
import { Segmented } from '@/components/ui/controls';
import { PeriodNav } from '@/components/PeriodNav';
import { useI18n } from '@/i18n';
import { periodFor, type Period, type PeriodKind } from '@/lib/season';
import { todayISO } from '@/lib/utils';

export interface PeriodState {
  kind: PeriodKind;
  setKind: (k: PeriodKind) => void;
  anchor: string;
  setAnchor: (iso: string) => void;
  range: { from: string; to: string };
  setRange: (r: { from: string; to: string }) => void;
  startMonth: number;
  period: Period | null;
}

/** Month / Year / Season / Dates / All, with ‹ › to step back and forward. */
export function usePeriod(initial: PeriodKind, startMonth: number): PeriodState {
  const [kind, setKindRaw] = useState<PeriodKind>(initial);
  const [anchor, setAnchor] = useState(todayISO());
  const [range, setRange] = useState(() => ({ from: `${todayISO().slice(0, 5)}01-01`, to: todayISO() }));
  const setKind = (k: PeriodKind) => {
    setKindRaw(k);
    setAnchor(todayISO());
  };
  return { kind, setKind, anchor, setAnchor, range, setRange, startMonth, period: periodFor(kind, anchor, range, startMonth) };
}

export function PeriodKinds({ state, className }: { state: PeriodState; className?: string }) {
  const { t } = useI18n();
  return (
    <Segmented
      className={className}
      size="sm"
      ariaLabel={t('period.pick')}
      value={state.kind}
      onChange={state.setKind}
      options={[
        { value: 'month', label: t('hist.month') },
        { value: 'year', label: t('period.year') },
        { value: 'season', label: t('hist.season') },
        { value: 'range', label: t('period.range') },
        { value: 'all', label: t('hist.all') },
      ]}
    />
  );
}

export function PeriodStepper({ state }: { state: PeriodState }) {
  return <PeriodNav kind={state.kind} anchor={state.anchor} onAnchor={state.setAnchor} range={state.range} onRange={state.setRange} startMonth={state.startMonth} />;
}
