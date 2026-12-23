import { type ReactNode, useId } from 'react';
import { motion } from 'motion/react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { tick } from '@/lib/haptics';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = 'md',
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
  size?: 'md' | 'sm';
  ariaLabel?: string;
}) {
  // A per-instance id lets the highlight flow between options like liquid.
  const blobId = useId();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('flex rounded-[14px] bg-fill p-1', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              tick();
              onChange(o.value);
            }}
            className={cn(
              'relative flex-1 rounded-[11px] px-2 text-[14px] font-semibold transition-colors',
              size === 'md' ? 'h-11' : 'h-9',
              active ? 'text-primary' : 'text-muted-strong',
            )}
          >
            {active ? (
              <motion.span
                layoutId={blobId}
                className="glass-blob absolute inset-0 rounded-[11px]"
                transition={{ type: 'spring', stiffness: 430, damping: 34, mass: 0.8 }}
              />
            ) : null}
            <span className="num relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  selected,
  onClick,
  children,
  className,
  tone,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  tone?: 'primary' | 'neutral';
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        tick();
        onClick?.();
      }}
      className={cn(
        'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-medium transition-colors active:scale-[0.97]',
        selected
          ? tone === 'neutral'
            ? 'border-primary-ink bg-primary-ink text-white'
            : 'border-primary bg-primary-soft text-primary-ink'
          : 'border-hairline-strong bg-card text-ink',
        className,
      )}
    >
      {children}
    </button>
  );
}

export type PillTone = 'present' | 'absent' | 'cancelled' | 'replaced' | 'owed' | 'owes' | 'settled' | 'primary' | 'warning' | 'neutral';

const pillTones: Record<PillTone, string> = {
  present: 'bg-present-bg text-present-fg',
  absent: 'bg-absent-bg text-absent-fg',
  cancelled: 'bg-cancelled-bg text-cancelled-fg',
  replaced: 'bg-replaced-bg text-replaced-fg',
  owed: 'bg-owed-bg text-owed-fg',
  owes: 'bg-owes-bg text-owes-fg',
  settled: 'bg-settled-bg text-settled-fg',
  primary: 'bg-primary-soft text-primary-ink',
  warning: 'bg-warning-bg text-warning-fg',
  neutral: 'bg-fill text-muted-strong',
};

export function Pill({ tone, children, className }: { tone: PillTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'num inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[13px] font-semibold',
        pillTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        tick();
        onChange(!checked);
      }}
      className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        {description ? <span className="block text-[13px] text-muted">{description}</span> : null}
      </span>
      <span
        className={cn(
          'relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-primary' : 'bg-[#d6d9e0]',
        )}
      >
        <motion.span
          className="absolute top-[3px] h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgb(15_23_42/0.2)]"
          animate={{ left: checked ? 23 : 3 }}
          transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        />
      </span>
    </button>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (v: number) => ReactNode;
}) {
  const set = (v: number) => {
    const clamped = Math.min(max, Math.max(min, Math.round(v * 1000) / 1000));
    if (clamped !== value) {
      tick();
      onChange(clamped);
    }
  };
  return (
    <div className="inline-flex items-center rounded-[14px] bg-fill p-1">
      <button
        type="button"
        aria-label="Decrease"
        onClick={() => set(value - step)}
        disabled={value <= min}
        className="flex h-11 w-11 items-center justify-center rounded-[11px] text-ink disabled:opacity-30 active:bg-card"
      >
        <Minus className="h-5 w-5" />
      </button>
      <span className="num min-w-14 text-center text-[17px] font-semibold">{format ? format(value) : value}</span>
      <button
        type="button"
        aria-label="Increase"
        onClick={() => set(value + step)}
        disabled={value >= max}
        className="flex h-11 w-11 items-center justify-center rounded-[11px] text-ink disabled:opacity-30 active:bg-card"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-xl', className)} aria-hidden />;
}

export function Card({ children, className, as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'li' }) {
  return (
    <As className={cn('rounded-[var(--radius-card)] border border-hairline bg-card shadow-[var(--shadow-card)]', className)}>
      {children}
    </As>
  );
}

export function EmptyState({
  art,
  title,
  body,
  action,
}: {
  art: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      <div className="mb-5">{art}</div>
      <h2 className="font-display text-[24px] font-bold leading-[1.25] text-ink">{title}</h2>
      {body ? <p className="mt-1.5 max-w-[30ch] text-[15px] text-muted-strong">{body}</p> : null}
      {action ? <div className="mt-6 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-end justify-between gap-3 px-1 pb-2 pt-5', className)}>
      <h2 className="font-display text-[19px] font-bold leading-[1.25] text-ink">{children}</h2>
      {action}
    </div>
  );
}
