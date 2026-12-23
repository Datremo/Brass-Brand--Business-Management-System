import { motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '@/i18n';

/** Session restoring / opening the band. */
export function SplashScreen() {
  const { t } = useI18n();
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center gap-5 bg-[radial-gradient(ellipse_at_50%_40%,#6b1226_0%,#2a0710_70%)] px-6 text-white">
      <motion.img
        src="/login/crest.webp"
        alt=""
        className="w-[clamp(120px,34vw,168px)] object-contain drop-shadow-[0_10px_40px_rgb(242_205_115/0.35)]"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: [1, 1.03, 1] }}
        transition={{ opacity: { duration: 0.4 }, scale: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } }}
      />
      <p className="flex items-center gap-2 text-[14px] text-white/70" role="status">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('login.restoring')}
      </p>
    </div>
  );
}
