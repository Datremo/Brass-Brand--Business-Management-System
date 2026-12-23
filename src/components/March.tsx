import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

const walk = { type: 'spring', stiffness: 60, damping: 20 } as const;
const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

/** Progress drawn as the gold cord of the band's cap, with its round button at the head. */
export function Cord({ value, className }: { value: number; className?: string }) {
  const v = clamp(value);
  return (
    <span className={cn('relative block h-[7px] rounded-full bg-[var(--cord-track)]', className)} aria-hidden>
      <motion.span className="cord absolute inset-y-0 left-0 rounded-full" initial={false} animate={{ width: `${v * 100}%` }} transition={walk} />
      {v > 0 ? (
        <motion.span
          className="absolute top-1/2 h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#8f5f17] bg-[radial-gradient(circle_at_35%_30%,#fdeebf_0%,#e2b04a_45%,#a66f1c_100%)]"
          initial={false}
          animate={{ left: `${v * 100}%` }}
          transition={walk}
        />
      ) : null}
    </span>
  );
}

/**
 * Money still to pay, on the band's velvet. The musicians march along the cord as payments are made:
 * at the left nothing is paid, at the right everyone is. Phones: words, then the march below.
 * Wider screens: one row (words, march, action), so the banner stays a banner.
 */
export function MarchPanel({ paidPaise, duePaise, children, action, className, compact }: { paidPaise: number; duePaise: number; children: ReactNode; action?: ReactNode; className?: string; compact?: boolean }) {
  const v = clamp(paidPaise / (paidPaise + duePaise));
  return (
    <div className={cn('velvet grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 overflow-hidden rounded-[16px] px-3.5 pb-3 pt-2.5 text-left text-white sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-6 sm:py-3 lg:gap-x-9 lg:rounded-[18px] lg:px-6', className)}>
      <div className={cn('min-w-0 sm:max-w-[400px]', !action && 'max-sm:col-span-2')}>{children}</div>
      <div className={cn('relative max-sm:order-last max-sm:col-span-2 sm:h-[76px] sm:[--w:134px]', compact ? 'h-[54px] [--w:96px]' : 'h-[70px] [--w:124px] lg:h-[96px] lg:[--w:172px]')} aria-hidden>
        <motion.img
          src="/login/procession.webp"
          alt=""
          draggable={false}
          className="absolute bottom-[4px] w-[var(--w)] max-w-none"
          initial={{ left: '0%', x: '-30%' }}
          animate={{ left: `${v * 100}%`, x: `${-v * 100}%` }}
          transition={walk}
        />
        <Cord value={v} className="absolute inset-x-0 bottom-0" />
      </div>
      {action}
    </div>
  );
}
