import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { NAV } from '@/lib/nav';

/** Main screens in the order they sit in the menus. */
const TABS = NAV.map((n) => n.to);

/** Where the next screen comes from, in px: right when going deeper or to a later tab, left when going back. */
export function enterOffset(from: string | null, to: string, back: boolean): number {
  if (from === null) return 0;
  const a = TABS.indexOf(from);
  const b = TABS.indexOf(to);
  if (a >= 0 && b >= 0) return b > a ? 18 : -18;
  if (back || (a < 0 && b >= 0)) return -32;
  return 32;
}

/**
 * Screens slide in from the side they live on. Only `<main>` moves, so the header, tab bar and fixed
 * bottom bars stay still. Going deeper starts at the top; Back returns to where the list was left.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname, search, key } = useLocation();
  const back = useNavigationType() === 'POP';
  const topic = pathname === '/settings' ? new URLSearchParams(search).get('s') : null;
  const place = topic ? `${pathname}/${topic}` : pathname;

  const last = useRef<{ place: string | null; x: number }>({ place: null, x: 0 });
  if (last.current.place !== place) last.current = { place, x: enterOffset(last.current.place, place, back) };

  const saved = useRef(new Map<string, number>());
  const currentKey = useRef(key);
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const onScroll = () => saved.current.set(currentKey.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const shownPath = useRef(pathname);
  useLayoutEffect(() => {
    const y = back ? (saved.current.get(key) ?? 0) : 0;
    const samePage = shownPath.current === pathname; // a sheet or a filter, not another screen
    // Sheets add history entries of their own: carry the position over to them.
    if (samePage && !saved.current.has(key)) saved.current.set(key, window.scrollY);
    currentKey.current = key;
    shownPath.current = pathname;
    if (samePage) return;
    window.scrollTo(0, y);
    if (y === 0) return;
    // The list is read from this device a moment after the screen mounts: wait until it is tall enough.
    let frame = 0;
    const until = performance.now() + 800;
    const settle = () => {
      window.scrollTo(0, y);
      if (Math.abs(window.scrollY - y) > 1 && performance.now() < until) frame = requestAnimationFrame(settle);
    };
    frame = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(frame);
  }, [pathname, key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div key={pathname} className="page" style={{ '--enter-x': `${last.current.x}px` } as CSSProperties}>
      {children}
    </div>
  );
}
