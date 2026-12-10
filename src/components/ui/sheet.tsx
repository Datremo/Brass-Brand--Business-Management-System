import { useCallback, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Drawer } from 'vaul';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsDesktop } from '@/lib/use-media';

/* ─── History-backed sheet state ────────────────────────────────────────────
 * Opening a sheet PUSHES a history entry (location.state.sheets), so the Android
 * hardware/gesture Back button closes the top sheet instead of leaving the screen.
 * Closing from the UI pops that entry. State survives reloads (history.state).  */

type SheetState = { sheets?: string[]; sheetData?: Record<string, unknown> };

export function useSheet<T = undefined>(id: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state ?? {}) as SheetState;
  const stack = state.sheets ?? [];
  const isOpen = stack.includes(id);
  const data = state.sheetData?.[id] as T | undefined;

  const open = useCallback(
    (payload?: T) => {
      const cur = (window.history.state?.usr ?? {}) as SheetState;
      const sheets = cur.sheets ?? [];
      if (sheets.includes(id)) return;
      navigate(location.pathname + location.search, {
        state: { ...cur, sheets: [...sheets, id], sheetData: { ...(cur.sheetData ?? {}), [id]: payload } },
      });
    },
    [id, navigate, location.pathname, location.search],
  );

  const close = useCallback(() => {
    const cur = (window.history.state?.usr ?? {}) as SheetState;
    const sheets = cur.sheets ?? [];
    if (!sheets.includes(id)) return;
    if (sheets[sheets.length - 1] === id) navigate(-1);
    else
      navigate(location.pathname + location.search, {
        replace: true,
        state: { ...cur, sheets: sheets.filter((s) => s !== id) },
      });
  }, [id, navigate, location.pathname, location.search]);

  /** Replace this sheet with another one in a single history step (no back/forward race). */
  const swapTo = useCallback(
    (nextId: string, payload?: unknown) => {
      const cur = (window.history.state?.usr ?? {}) as SheetState;
      const sheets = (cur.sheets ?? []).filter((s) => s !== id);
      navigate(location.pathname + location.search, {
        replace: true,
        state: { ...cur, sheets: [...sheets, nextId], sheetData: { ...(cur.sheetData ?? {}), [nextId]: payload } },
      });
    },
    [id, navigate, location.pathname, location.search],
  );

  return { isOpen, data, open, close, swapTo };
}

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  full,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Tall sheet (95% height) — for forms that bring up the keyboard. */
  full?: boolean;
}) {
  const desktop = useIsDesktop();
  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && onClose()} repositionInputs direction={desktop ? 'right' : 'bottom'}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-[rgb(17_27_58/0.28)] backdrop-blur-[2px]" />
        <Drawer.Content
          aria-describedby={undefined}
          className={cn(
            'fixed z-50 flex flex-col outline-none',
            desktop
              ? 'inset-y-3 right-3 w-[480px] max-w-[calc(100vw-24px)] rounded-[26px] border border-white/70 bg-[rgb(250_251_253/0.94)] shadow-[0_24px_80px_rgb(17_27_58/0.25)] backdrop-blur-2xl'
              : cn('inset-x-0 bottom-0 mx-auto max-w-[640px] rounded-t-[26px] bg-card shadow-[var(--shadow-sheet)]', full ? 'h-[94dvh]' : 'max-h-[92dvh]'),
            className,
          )}
        >
          {desktop ? (
            <div className="h-3 shrink-0" />
          ) : (
            <div className="flex shrink-0 justify-center pt-2.5 pb-1">
              <div className="h-1.5 w-10 rounded-full bg-hairline-strong" aria-hidden />
            </div>
          )}
          <div className={cn('flex shrink-0 items-start gap-3 px-5 pb-3 pt-1', desktop && 'px-6 pt-2')}>
            <div className="min-w-0 flex-1">
              <Drawer.Title className="break-words text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink">{title}</Drawer.Title>
              {description ? <Drawer.Description className="mt-0.5 break-words text-sm text-muted">{description}</Drawer.Description> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="press -mr-2 -mt-1 flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-fill"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className={cn('scroll-contain min-h-0 flex-1 overflow-y-auto px-5 pb-4', desktop && 'px-6')} data-vaul-no-drag>
            {children}
          </div>
          {footer ? (
            <div className={cn('pb-safe-2 shrink-0 border-t border-hairline px-5 pt-3', desktop ? 'rounded-b-[26px] px-6 pb-4' : 'bg-card')}>{footer}</div>
          ) : (
            <div className="pb-safe-2 shrink-0" />
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
