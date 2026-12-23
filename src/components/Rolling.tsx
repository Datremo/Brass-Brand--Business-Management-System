import { useLayoutEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { formatRupees } from '@/lib/money';

/** A rupee amount that rolls to its new value when it changes. It always ends on the exact amount. */
export function Rolling({ paise }: { paise: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(paise);
  const still = useReducedMotion();
  useLayoutEffect(() => {
    const node = el.current;
    const from = shown.current;
    if (!node || from === paise) return;
    if (still || document.hidden) {
      shown.current = paise;
      node.textContent = formatRupees(paise);
      return;
    }
    const set = (v: number) => {
      shown.current = v;
      node.textContent = formatRupees(v);
    };
    set(from);
    const run = animate(from, paise, {
      duration: 0.55,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => set(Math.round(v / 100) * 100),
      onComplete: () => set(paise),
    });
    return () => run.stop();
  }, [paise, still]);
  return <span ref={el}>{formatRupees(paise)}</span>;
}
