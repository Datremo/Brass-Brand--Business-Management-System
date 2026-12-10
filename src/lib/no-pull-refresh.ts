import { useEffect } from 'react';

/**
 * Signed-in app = no pull-to-refresh (a stray pull mid roll call would reload the page).
 *
 * 1. CSS: `overscroll-behavior: none` on the page (Chrome / Android, Safari 16+).
 * 2. Touch guard for browsers that still refresh (older iPhone Safari, some Android browsers):
 *    a downward pull that starts when the page is already at the very top is cancelled, unless the
 *    finger is on something that can still scroll up itself (a list in a sheet, a drawer).
 * Installed from the home screen the app has no browser pull-to-refresh at all; this covers the browser tab.
 */
export function useNoPullToRefresh(active = true): void {
  useEffect(() => (active ? installNoPullToRefresh() : undefined), [active]);
}

/** Turns the guard on; returns the function that turns it off again. */
export function installNoPullToRefresh(): () => void {
  {
    const root = document.documentElement;
    root.classList.add('no-ptr');

    let startX = 0;
    let startY = 0;
    /** null = not decided yet for this touch; true = block this gesture; false = leave it alone. */
    let block: boolean | null = null;

    const scrollTop = () => document.scrollingElement?.scrollTop ?? window.scrollY;

    /** Something under the finger can still scroll up by itself (so a downward pull is a normal scroll). */
    const innerScrollable = (target: EventTarget | null): boolean => {
      for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
        if (el.hasAttribute('data-vaul-drawer')) return true; // drawers handle their own drag
        if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) {
          const oy = getComputedStyle(el).overflowY;
          if (oy === 'auto' || oy === 'scroll') return true;
        }
      }
      return false;
    };

    const onStart = (e: TouchEvent) => {
      block = null;
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };

    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || block === false) return;
      if (block === null) {
        const dy = e.touches[0].clientY - startY;
        const dx = e.touches[0].clientX - startX;
        if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return; // not a drag yet
        block = dy > 0 && dy > Math.abs(dx) && scrollTop() <= 0 && !innerScrollable(e.target);
      }
      if (block && e.cancelable) e.preventDefault();
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      root.classList.remove('no-ptr');
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
    };
  }
}
