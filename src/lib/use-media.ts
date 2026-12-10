import { useSyncExternalStore } from 'react';

function subscribe(query: string) {
  return (cb: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', cb);
    return () => m.removeEventListener('change', cb);
  };
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(subscribe(query), () => window.matchMedia(query).matches, () => false);
}

/** Desktop / laptop layout: sidebar, side panels, multi-column pages. */
export const DESKTOP_QUERY = '(min-width: 1024px)';
export const useIsDesktop = () => useMedia(DESKTOP_QUERY);
