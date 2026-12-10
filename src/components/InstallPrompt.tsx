import { useEffect, useState } from 'react';
import { Download, Share, SquarePlus, Smartphone } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Button } from './ui/button';
import { Sheet, useSheet } from './ui/sheet';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep Chrome's mini-infobar away; we show our own button
    deferred = e as BeforeInstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
}

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const standalone = isStandalone();
  return {
    standalone,
    canPromptAndroid: !!deferred && !standalone,
    needsIosGuide: !standalone && isIos(),
    promptAndroid: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      force((n) => n + 1);
    },
  };
}

export function IosInstallSheet() {
  const { t } = useI18n();
  const sheet = useSheet('ios-install');
  return (
    <Sheet open={sheet.isOpen} onClose={sheet.close} title={t('in.iosTitle')} footer={<Button block onClick={sheet.close}>{t('action.done')}</Button>}>
      <ol className="space-y-4 pb-2">
        {[
          { Icon: Share, text: t('in.ios1') },
          { Icon: SquarePlus, text: t('in.ios2') },
          { Icon: Smartphone, text: t('in.ios3') },
        ].map(({ Icon, text }, i) => (
          <li key={i} className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <Icon className="h-5 w-5" />
            </span>
            <p className="pt-2.5 text-[15px] text-ink">{text}</p>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/** Install CTA card: Android uses the captured prompt, iOS opens the guided sheet. */
export function InstallCard({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const install = useInstall();
  const ios = useSheet('ios-install');
  if (install.standalone || (!install.canPromptAndroid && !install.needsIosGuide)) return null;
  return (
    <div className={compact ? '' : 'rounded-[18px] border border-hairline bg-card p-4 shadow-[var(--shadow-card)]'}>
      <div className="flex items-center gap-3">
        <img src="/pwa-64x64.png" alt="" className="h-11 w-11 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{t('in.cta')}</p>
          <p className="text-[13px] text-muted">{t('in.ctaBody')}</p>
        </div>
        <Button size="sm" variant="soft" onClick={() => (install.canPromptAndroid ? void install.promptAndroid() : ios.open())}>
          <Download className="h-4 w-4" />
          {t('action.add')}
        </Button>
      </div>
    </div>
  );
}
