import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import { useI18n } from '@/i18n';

/** Service-worker update prompt: new versions never interrupt a roll call mid-way. */
export function UpdateBanner() {
  const { t } = useI18n();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="pt-safe fixed inset-x-0 top-0 z-[70] flex justify-center px-3">
      <div className="mt-2 flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-white shadow-[0_12px_32px_rgb(15_23_42/0.3)]">
        <RefreshCw className="h-5 w-5 shrink-0 text-[#a5b4fc]" />
        <span className="min-w-0 flex-1 text-[14px]">{t('in.update')}</span>
        <button type="button" onClick={() => void updateServiceWorker(true)} className="h-10 rounded-xl bg-white/12 px-3 text-[14px] font-semibold">
          {t('in.reload')}
        </button>
      </div>
    </div>
  );
}
