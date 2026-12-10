import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { haptic } from '@/lib/haptics';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

type Toast = { id: number; message: ReactNode; tone: 'success' | 'error' | 'info'; actionLabel?: string; onAction?: () => void };

type ToastApi = {
  show: (message: ReactNode, opts?: { tone?: Toast['tone']; actionLabel?: string; onAction?: () => void; ms?: number }) => void;
};

const ToastCtx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const show = useCallback<ToastApi['show']>((message, opts) => {
    window.clearTimeout(timer.current);
    const id = ++seq.current;
    // Feel the outcome, not just see it: a double tap for done, a rougher buzz for a failure.
    if (opts?.tone === 'success') haptic.success();
    else if (opts?.tone === 'error') haptic.error();
    setToast({ id, message, tone: opts?.tone ?? 'info', actionLabel: opts?.actionLabel, onAction: opts?.onAction });
    timer.current = window.setTimeout(() => setToast((t) => (t?.id === id ? null : t)), opts?.ms ?? (opts?.onAction ? 5000 : 2600));
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-[60] flex justify-center px-4">
        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast.id}
              role="status"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-[15px] text-white shadow-[0_12px_32px_rgb(15_23_42/0.28)]"
            >
              {toast.tone === 'success' ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#86efac]" />
              ) : toast.tone === 'error' ? (
                <AlertCircle className="h-5 w-5 shrink-0 text-[#fda4af]" />
              ) : null}
              <span className="min-w-0 flex-1">{toast.message}</span>
              {toast.actionLabel ? (
                <button
                  type="button"
                  className="-mr-2 h-10 shrink-0 rounded-xl px-3 font-semibold text-[#a5b4fc] active:bg-white/10"
                  onClick={() => {
                    toast.onAction?.();
                    setToast(null);
                  }}
                >
                  {toast.actionLabel}
                </button>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
