import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ListPlus, Sparkles } from 'lucide-react';
import { LangToggle } from '@/components/AppHeader';
import { InstallCard, useInstall } from '@/components/InstallPrompt';
import { Button } from '@/components/ui/button';
import { Chip, Segmented, Stepper } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { useInstruments, useMembers } from '@/data/hooks';
import { addOperator } from '@/data/operators';
import { addMember, ensureReferenceData, prefillKoliRajaRoster, updateBand } from '@/data/repo';
import type { Band } from '@/data/types';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { toneFor } from '@/lib/instrument-colors';
import { cn } from '@/lib/utils';

export function Onboarding({ band }: { band: Band }) {
  const { t } = useI18n();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  // Step 1
  const [nameMr, setNameMr] = useState(band.name_mr);
  const [nameEn, setNameEn] = useState(band.name_en ?? '');
  const [shares, setShares] = useState(band.band_share_count);
  const [rounding, setRounding] = useState<'1000' | '100'>(String(band.rounding_unit_paise) as '1000' | '100');

  // Step 3
  const [managerEmail, setManagerEmail] = useState('');

  useEffect(() => {
    void ensureReferenceData();
  }, []);

  const go = async (fn: () => Promise<void>, next: number) => {
    setBusy(true);
    try {
      await fn();
      setStep(next);
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-safe flex min-h-dvh flex-col bg-canvas">
      <div className="px-safe flex items-center justify-between pt-2">
        <div className="flex gap-1.5" aria-label={t('ob.step', { n: step })}>
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={cn('h-1.5 rounded-full transition-all duration-300', i === step ? 'w-7 bg-primary' : i < step ? 'w-3 bg-primary/40' : 'w-3 bg-hairline-strong')} />
          ))}
        </div>
        <LangToggle />
      </div>

      <AnimatePresence mode="wait">
        <motion.main
          key={step}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="px-safe mx-auto w-full max-w-lg flex-1 pb-40 pt-6"
        >
          <p className="text-[13px] font-semibold text-primary">{t('ob.step', { n: step })}</p>

          {step === 1 ? (
            <section className="mt-1 space-y-6">
              <h1 className="text-[26px] font-bold tracking-[-0.015em]">{t('ob.identity.title')}</h1>
              <Field label={t('ob.nameMr')}>{(id) => <Input id={id} className="deva" value={nameMr} onChange={(e) => setNameMr(e.target.value)} />}</Field>
              <Field label={t('ob.nameEn')}>{(id) => <Input id={id} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}</Field>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">{t('ob.bandShares')}</p>
                  <p className="max-w-[26ch] text-[13px] text-muted">{t('ob.bandSharesHint')}</p>
                </div>
                <Stepper value={shares} onChange={setShares} min={0} max={6} />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t('ob.rounding')}</p>
                <Segmented
                  value={rounding}
                  onChange={setRounding}
                  options={[
                    { value: '1000', label: t('ob.round10') },
                    { value: '100', label: t('ob.round1') },
                  ]}
                />
                <p className="text-[13px] text-muted">{t('ob.roundingHint')}</p>
              </div>
            </section>
          ) : step === 2 ? (
            <RosterStep />
          ) : step === 3 ? (
            <section className="mt-1 space-y-5">
              <h1 className="text-[26px] font-bold tracking-[-0.015em]">{t('ob.manager.title')}</h1>
              <p className="text-[15px] text-muted-strong">{t('ob.managerBody')}</p>
              <Field label={t('ob.managerEmail')} hint={t('common.optional')}>
                {(id) => <Input id={id} type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} placeholder="name@gmail.com" />}
              </Field>
            </section>
          ) : (
            <InstallStep />
          )}
        </motion.main>
      </AnimatePresence>

      <div className="pb-safe-2 fixed inset-x-0 bottom-0 border-t border-hairline bg-card/95 backdrop-blur-xl">
        <div className="px-safe mx-auto flex max-w-lg gap-3 py-3">
          {step > 1 ? (
            <Button variant="secondary" onClick={() => setStep(step - 1)} disabled={busy}>
              {t('action.back')}
            </Button>
          ) : null}
          {step === 1 ? (
            <Button
              block
              disabled={busy || !nameMr.trim()}
              onClick={() =>
                go(
                  () => updateBand({ name_mr: nameMr.trim(), name_en: nameEn.trim() || null, band_share_count: shares, rounding_unit_paise: Number(rounding) as 100 | 1000 }),
                  2,
                )
              }
            >
              {t('action.continue')}
            </Button>
          ) : step === 2 ? (
            <Button block onClick={() => setStep(3)}>
              {t('action.continue')}
            </Button>
          ) : step === 3 ? (
            <Button
              block
              disabled={busy}
              onClick={() =>
                go(async () => {
                  if (managerEmail.trim()) await addOperator(managerEmail);
                }, 4)
              }
            >
              {managerEmail.trim() ? t('action.continue') : t('action.skip')}
            </Button>
          ) : (
            <Button block disabled={busy} onClick={() => go(() => updateBand({ onboarded_at: new Date().toISOString() }), 4)}>
              <Check className="h-5 w-5" />
              {t('ob.finish')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function RosterStep() {
  const { t, pick } = useI18n();
  const toast = useToast();
  const instruments = useInstruments();
  const members = useMembers({ includeGuests: false });
  const [nameMr, setNameMr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [instrumentId, setInstrumentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!instrumentId && instruments?.length) setInstrumentId(instruments[0]!.id);
  }, [instruments, instrumentId]);

  const count = members?.length ?? 0;

  return (
    <section className="mt-1 space-y-5">
      <h1 className="text-[26px] font-bold tracking-[-0.015em]">{t('ob.roster.title')}</h1>

      {/* The 29 musicians from the band's paper register (real people, live mode too). Safe to tap twice. */}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const n = await prefillKoliRajaRoster();
            toast.show(t('ob.prefilled', { n }), { tone: 'success' });
          } catch (e) {
            toast.show(t(errorKey(e)), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
        className="flex w-full items-start gap-3.5 rounded-[18px] border border-primary/25 bg-primary-soft p-4 text-left transition-transform active:scale-[0.99]"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white">
          <Sparkles className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-[16px] font-semibold text-primary-ink">{t('ob.prefill')}</span>
          <span className="mt-0.5 block text-[14px] text-primary-ink/80">{t('ob.prefillBody')}</span>
        </span>
      </button>

      <div className="flex items-center gap-2 pt-2">
        <ListPlus className="h-5 w-5 text-muted" />
        <h2 className="text-[16px] font-semibold">{t('ob.addOne')}</h2>
        <span className="num ml-auto rounded-full bg-fill px-2.5 py-0.5 text-[13px] font-semibold text-muted-strong">{t('ob.soFar', { n: count })}</span>
      </div>

      <form
        className="space-y-4 rounded-[18px] border border-hairline bg-card p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!nameMr.trim() || !instrumentId) return;
          setBusy(true);
          try {
            await addMember({ display_name_mr: nameMr, display_name_en: nameEn, nickname, phone, instrument_id: instrumentId });
            toast.show(t('guest.added', { name: nameMr.trim() }), { tone: 'success', ms: 1400 });
            setNameMr('');
            setNameEn('');
            setNickname('');
            setPhone('');
            nameRef.current?.focus();
          } catch (err) {
            toast.show(t(errorKey(err)), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('me.nameMr')}>{(id) => <Input id={id} ref={nameRef} className="deva" value={nameMr} onChange={(e) => setNameMr(e.target.value)} enterKeyHint="next" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('me.nameEn')}>{(id) => <Input id={id} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}</Field>
          <Field label={t('me.nickname')}>{(id) => <Input id={id} className="deva" value={nickname} onChange={(e) => setNickname(e.target.value)} />}</Field>
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('me.instrument')}</p>
          <div className="flex flex-wrap gap-2">
            {instruments?.map((i) => (
              <Chip key={i.id} selected={instrumentId === i.id} onClick={() => setInstrumentId(i.id)}>
                <span className={cn('h-2 w-2 rounded-full', toneFor(i.color).dot)} />
                {pick(i.name_mr, i.name_en)}
              </Chip>
            ))}
          </div>
        </div>
        <Field label={t('me.phone')} hint={t('common.optional')}>{(id) => <Input id={id} type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <Button type="submit" block variant="soft" disabled={busy || !nameMr.trim() || !instrumentId}>
          {t('ob.saveAndNext')}
        </Button>
      </form>
    </section>
  );
}

function InstallStep() {
  const { t } = useI18n();
  const install = useInstall();
  return (
    <section className="mt-1 space-y-5">
      <h1 className="text-[26px] font-bold tracking-[-0.015em]">{t('ob.install.title')}</h1>
      <p className="text-[15px] text-muted-strong">{t('ob.installBody')}</p>
      {install.standalone ? (
        <p className="flex items-center gap-2 rounded-2xl bg-present-bg px-4 py-3 text-[15px] font-medium text-present-fg">
          <Check className="h-5 w-5" /> {t('set.installed')}
        </p>
      ) : (
        <InstallCard />
      )}
    </section>
  );
}
