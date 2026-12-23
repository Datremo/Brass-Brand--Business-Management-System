/** Stage effects shared by the sign-in page and the public website. All of them stop for people who ask for less motion. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring, type MotionValue } from 'motion/react';
import { cn } from '@/lib/utils';

const calmPlease = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MARIGOLD = [
  ['#ffd35c', '#e98a12'],
  ['#ffb52e', '#d8620a'],
  ['#ffe59a', '#f0a623'],
] as const;

/** One petal per colour, drawn once and stamped after that: cheap enough for low-end phones. */
function petalSprites(): HTMLCanvasElement[] {
  return MARIGOLD.map(([light, deep]) => {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d')!;
    const fill = g.createLinearGradient(24, 2, 24, 46);
    fill.addColorStop(0, light);
    fill.addColorStop(1, deep);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(24, 46);
    g.bezierCurveTo(4, 34, 6, 8, 18, 4);
    g.quadraticCurveTo(24, 9, 30, 4);
    g.bezierCurveTo(42, 8, 44, 34, 24, 46);
    g.fill();
    return c;
  });
}

/** Marigold petals, the ones thrown at a varat. They fall slowly and a moving mouse stirs them. */
export function Petals({ count = 22, className }: { count?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || calmPlease()) return;
    const sprites = petalSprites();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const size = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    size();
    const petals = Array.from({ length: count }, (_, i) => {
      const near = Math.random();
      return { x: Math.random(), y: Math.random() * 1.1 - 0.1, near, s: 7 + near * 15, fall: 16 + near * 34, turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 1.1, flip: Math.random() * 6.3, sway: 0.4 + Math.random() * 0.7, img: sprites[i % sprites.length]! };
    });
    let frame = 0;
    let last = 0;
    let wind = 0;
    let visible = true;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      wind *= 1 - dt * 1.4;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of petals) {
        p.y += (p.fall * dt) / h;
        p.x += ((Math.sin(now / 1000 * p.sway + p.flip) * 14 + 7 + wind * (0.4 + p.near)) * dt) / w;
        p.turn += p.spin * dt;
        p.flip += dt * (0.8 + p.near);
        if (p.y > 1.05) {
          p.y = -0.06;
          p.x = Math.random();
        }
        if (p.x > 1.05) p.x = -0.04;
        else if (p.x < -0.05) p.x = 1.04;
        ctx.setTransform(dpr, 0, 0, dpr, p.x * w * dpr, p.y * h * dpr);
        ctx.rotate(p.turn);
        ctx.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(p.flip)));
        ctx.globalAlpha = 0.45 + p.near * 0.5;
        ctx.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s);
      }
      frame = requestAnimationFrame(draw);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const stir = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') wind = Math.max(-150, Math.min(150, wind + e.movementX * 1.2));
    };
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      run();
    });
    const ro = new ResizeObserver(size);
    io.observe(canvas);
    ro.observe(canvas);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('pointermove', stir, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('pointermove', stir);
    };
  }, [count]);
  return <canvas ref={ref} aria-hidden className={cn('pointer-events-none absolute inset-0 h-full w-full', className)} />;
}

/** The picture leans a few pixels towards the mouse, for depth. Still on touch screens. */
export function useLean(px = 12): { x: MotionValue<number>; y: MotionValue<number> } {
  const x = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });
  const y = useSpring(useMotionValue(0), { stiffness: 60, damping: 18 });
  useEffect(() => {
    if (calmPlease() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const move = (e: PointerEvent) => {
      x.set((0.5 - e.clientX / window.innerWidth) * 2 * px);
      y.set((0.5 - e.clientY / window.innerHeight) * 2 * px);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [px, x, y]);
  return { x, y };
}

/** Words rise out of the line one after another. Split by word, never by letter: Devanagari letters join. */
export function RiseWords({ text, delay = 0, now, wordClass }: { text: string; delay?: number; now?: boolean; wordClass?: string }) {
  const play = now ? { animate: 'up' } : { whileInView: 'up', viewport: { once: true, amount: 0.5 } };
  return (
    <motion.span className="leading-[inherit]" initial="down" {...play} transition={{ staggerChildren: 0.09, delayChildren: delay }}>
      {text.split(' ').map((word, i) => (
        <span key={i} className="leading-[inherit]">
          {i > 0 ? ' ' : null}
          <span className="-mb-[0.18em] -mt-[0.3em] inline-block overflow-clip pb-[0.18em] pt-[0.3em] align-baseline leading-[inherit]">
            <motion.span
              className={cn('-mb-[0.18em] -mt-[0.3em] inline-block pb-[0.18em] pt-[0.3em] leading-[inherit]', wordClass)}
              variants={{ down: { y: '105%' }, up: { y: '0%', transition: { duration: 0.85, ease: [0.16, 1, 0.3, 1] } } }}
            >
              {word}
            </motion.span>
          </span>
        </span>
      ))}
    </motion.span>
  );
}

/** Velvet stage curtain. Closed while the page loads, then it opens on the band. */
export function Curtain({ open, children }: { open: boolean; children?: ReactNode }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setGone(true), calmPlease() ? 0 : 1600);
    return () => clearTimeout(id);
  }, [open]);
  if (gone) return null;
  return (
    <div className={cn('fixed inset-0 z-50', open && 'pointer-events-none')}>
      <div aria-hidden className={cn('curtain left-0 border-r-[5px]', open && 'curtain-open-left')} />
      <div aria-hidden className={cn('curtain right-0 border-l-[5px]', open && 'curtain-open-right')} />
      <div className={cn('absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white', open && 'curtain-crest')}>
        <img src="/login/crest.webp" alt="" className="h-32 w-auto lg:h-44" />
        {children}
      </div>
    </div>
  );
}
