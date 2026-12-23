import { useEffect, useState } from 'react';
import { Download, EllipsisVertical, Share, SquarePlus, Smartphone } from 'lucide-react';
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
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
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
    /** Samsung Internet, Firefox, or Chrome after a dismissed prompt: show the menu steps instead. */
    needsAndroidGuide: !standalone && !deferred && isAndroid(),
    promptAndroid: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      force((n) => n + 1);
    },
  };
}

function InstallSteps({ id, title, steps }: { id: string; title: string; steps: { Icon: typeof Share; text: string }[] }) {
  const { t } = useI18n();
  const sheet = useSheet(id);
  return (
    <Sheet open={sheet.isOpen} onClose={sheet.close} title={title} footer={<Button block onClick={sheet.close}>{t('action.done')}</Button>}>
      <ol className="space-y-4 pb-2">
        {steps.map(({ Icon, text }, i) => (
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

export function IosInstallSheet() {
  const { t } = useI18n();
  return (
    <InstallSteps
      id="ios-install"
      title={t('in.iosTitle')}
      steps={[
        { Icon: Share, text: t('in.ios1') },
        { Icon: SquarePlus, text: t('in.ios2') },
        { Icon: Smartphone, text: t('in.ios3') },
      ]}
    />
  );
}

export function AndroidInstallSheet() {
  const { t } = useI18n();
  return (
    <InstallSteps
      id="android-install"
      title={t('in.androidTitle')}
      steps={[
        { Icon: EllipsisVertical, text: t('in.android1') },
        { Icon: SquarePlus, text: t('in.android2') },
        { Icon: Smartphone, text: t('in.android3') },
      ]}
    />
  );
}

/** Install CTA card: Android uses the captured prompt, iOS opens the guided sheet. */
export function InstallCard({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const install = useInstall();
  const ios = useSheet('ios-install');
  const android = useSheet('android-install');
  if (install.standalone || (!install.canPromptAndroid && !install.needsIosGuide && !install.needsAndroidGuide)) return null;
  return (
    <div className={compact ? '' : 'rounded-[18px] border border-hairline bg-card p-4 shadow-[var(--shadow-card)]'}>
      <div className="flex items-center gap-3">
        <img src="/icons/app-192-v2.png" alt="" className="h-11 w-11 rounded-[12px] shadow-[0_3px_8px_rgb(18_14_44/0.25)]" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{t('in.cta')}</p>
          <p className="text-[13px] text-muted">{t('in.ctaBody')}</p>
        </div>
        <Button size="sm" variant="soft" onClick={() => (install.canPromptAndroid ? void install.promptAndroid() : install.needsIosGuide ? ios.open() : android.open())}>
          <Download className="h-4 w-4" />
          {t('action.add')}
        </Button>
      </div>
    </div>
  );
}
