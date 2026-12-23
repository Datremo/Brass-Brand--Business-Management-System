import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Eye, Link2, Share2, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { BrandBar, PageHero } from '@/components/PageTop';
import { Button } from '@/components/ui/button';
import { Card, Skeleton, Switch } from '@/components/ui/controls';
import { Field, Input, Textarea } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { useBand, useCeremonies, useInstruments, useMembers } from '@/data/hooks';
import { updateBand } from '@/data/repo';
import type { Band } from '@/data/types';
import { useI18n } from '@/i18n';
import { downloadFile, saveOrShareFile } from '@/lib/download';
import { errorKey } from '@/lib/errors';
import { bandPageUrl, displayPhone, phoneDigits, PREVIEW_KEY, socialLink, type BandPageData, type PromoSettings } from '@/lib/promo';
import { cn } from '@/lib/utils';
import { drawPoster } from './poster';

/** Website & QR: the code customers scan, the on/off switch, and what the public page says. */
export function WebsiteScreen() {
  const { t } = useI18n();
  const band = useBand();
  const auth = useAuth();
  const isDemo = auth.state.status === 'ready' && auth.state.isDemo;
  return (
    <>
      <BrandBar />
      <PageHero title={t('web.title')} subtitle={t('web.subtitle')} />
      <main className="px-safe pb-8 lg:px-8">
        {!band ? (
          <Skeleton className="mt-3 h-[420px] rounded-[16px]" />
        ) : !isDemo && band.promo === undefined ? (
          <Notice className="mt-3">{t('web.needsUpdate')}</Notice>
        ) : (
          <Website key={band.id} band={band} />
        )}
      </main>
    </>
  );
}

function Notice({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn('flex items-start gap-2.5 rounded-[14px] bg-warning-bg px-3.5 py-3 text-[14px] leading-snug text-warning-fg', className)}>
      <TriangleAlert className="mt-px h-[18px] w-[18px] shrink-0" />
      <span>{children}</span>
    </p>
  );
}

const TEXT_KEYS = ['tagline_mr', 'tagline_en', 'about_mr', 'about_en', 'since', 'area_mr', 'area_en', 'phone', 'whatsapp', 'instagram', 'youtube', 'facebook'] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Draft = Record<TextKey, string>;
const toDraft = (p: PromoSettings) => Object.fromEntries(TEXT_KEYS.map((k) => [k, p[k] ?? ''])) as Draft;

function Website({ band }: { band: Band }) {
  const { t } = useI18n();
  const toast = useToast();
  const saved = useMemo<PromoSettings>(() => band.promo ?? {}, [band.promo]);
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  const [busy, setBusy] = useState(false);
  const instruments = useInstruments();
  const ceremonies = useCeremonies();
  const members = useMembers({ includeGuests: false });
  const published = saved.published === true;
  const showMembers = saved.show_members !== false;

  // Another admin saved while this screen was open: follow, unless something is being typed here.
  const savedText = JSON.stringify(toDraft(saved));
  const [base, setBase] = useState(savedText);
  const dirty = JSON.stringify(draft) !== base;
  useEffect(() => {
    if (savedText === base) return;
    setBase(savedText);
    if (!dirty) setDraft(JSON.parse(savedText) as Draft);
  }, [savedText]); // eslint-disable-line react-hooks/exhaustive-deps

  const page: (BandPageData & { published: boolean }) | null = useMemo(() => {
    if (!instruments || !ceremonies || !members) return null;
    const { published: on, ...promo } = saved;
    const core = members.filter((m) => m.member_type === 'core' && !m.archived_at);
    return {
      published: on === true,
      name_mr: band.name_mr,
      name_en: band.name_en,
      promo,
      programs: ceremonies.map((c) => ({ mr: c.label_mr, en: c.label_en })),
      member_count: core.length,
      instruments: instruments.map((i) => ({
        mr: i.name_mr,
        en: i.name_en,
        members: showMembers ? core.filter((m) => m.instrument_id === i.id).map((m) => ({ mr: m.display_name_mr, en: m.display_name_en })) : [],
      })),
    };
  }, [band, saved, showMembers, instruments, ceremonies, members]);

  // The preview (and the page itself in demo mode) reads this copy.
  useEffect(() => {
    if (page) localStorage.setItem(PREVIEW_KEY, JSON.stringify(page));
  }, [page]);

  const phoneBad = draft.phone.trim() !== '' && !phoneDigits(draft.phone);
  const waBad = draft.whatsapp.trim() !== '' && !phoneDigits(draft.whatsapp);
  const linkBad = (k: 'instagram' | 'youtube' | 'facebook') => draft[k].trim() !== '' && !socialLink(k, draft[k]);
  const invalid = phoneBad || waBad || linkBad('instagram') || linkBad('youtube') || linkBad('facebook');

  const store = async (promo: PromoSettings, done?: string) => {
    setBusy(true);
    try {
      await updateBand({ promo });
      if (done) toast.show(done, { tone: 'success' });
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const clean = { ...draft };
    for (const k of TEXT_KEYS) clean[k] = clean[k].trim();
    for (const k of ['instagram', 'youtube', 'facebook'] as const) clean[k] = socialLink(k, clean[k]);
    setDraft(clean);
    await store({ ...saved, ...clean }, t(published ? 'web.savedLive' : 'web.saved'));
  };
  const publish = (on: boolean) => {
    if (on && !phoneDigits(saved.phone)) {
      toast.show(t('web.phoneFirst'), { tone: 'error' });
      document.getElementById('web-phone')?.focus();
      return;
    }
    void store({ ...saved, published: on, show_members: showMembers }, t(on ? 'web.isOn' : 'web.isOff'));
  };

  const set = (k: TextKey) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="mt-2 grid items-start gap-4 lg:mt-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-8">
      <div className="space-y-3 lg:sticky lg:top-6">
        <QrCard band={band} phone={displayPhone(saved.phone)} published={published} canPreview={!!page} />
        <Card className="px-3.5">
          <Switch checked={published} onChange={publish} label={t('web.switch')} />
          <p className="pb-3 text-[13px] leading-snug text-muted">{t(published ? 'web.onHint' : 'web.offHint')}</p>
        </Card>
      </div>

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !invalid) void save();
        }}
      >
        <Card className="space-y-4 p-4 lg:p-6">
          <h2 className="font-display text-[20px] font-bold leading-[1.25] lg:text-[23px]">{t('web.contact')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('web.phone')} hint={t('web.phoneHint')} error={phoneBad ? t('web.badPhone') : undefined}>
              {() => <Input id="web-phone" aria-label={t('web.phone')} type="tel" inputMode="tel" maxLength={20} value={draft.phone} onChange={set('phone')} />}
            </Field>
            <Field label={t('web.whatsapp')} hint={t('web.whatsappHint')} error={waBad ? t('web.badPhone') : undefined}>
              {(id) => <Input id={id} type="tel" inputMode="tel" maxLength={20} value={draft.whatsapp} onChange={set('whatsapp')} />}
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-4 lg:p-6">
          <h2 className="font-display text-[20px] font-bold leading-[1.25] lg:text-[23px]">{t('web.words')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('web.taglineMr')}>{(id) => <Input id={id} className="deva" maxLength={90} placeholder="लग्न, हळद आणि वरातीसाठी ब्रास बँड" value={draft.tagline_mr} onChange={set('tagline_mr')} />}</Field>
            <Field label={t('web.taglineEn')}>{(id) => <Input id={id} maxLength={90} placeholder="Brass band for weddings and processions" value={draft.tagline_en} onChange={set('tagline_en')} />}</Field>
            <Field label={t('web.aboutMr')} hint={t('web.aboutHint')}>{(id) => <Textarea id={id} rows={5} className="deva" maxLength={900} value={draft.about_mr} onChange={set('about_mr')} />}</Field>
            <Field label={t('web.aboutEn')}>{(id) => <Textarea id={id} rows={5} maxLength={900} value={draft.about_en} onChange={set('about_en')} />}</Field>
            <Field label={t('web.areaMr')}>{(id) => <Input id={id} className="deva" maxLength={120} value={draft.area_mr} onChange={set('area_mr')} />}</Field>
            <Field label={t('web.areaEn')}>{(id) => <Input id={id} maxLength={120} value={draft.area_en} onChange={set('area_en')} />}</Field>
            <Field label={t('web.since')}>{(id) => <Input id={id} inputMode="numeric" maxLength={4} value={draft.since} onChange={(e) => set('since')({ target: { value: e.target.value.replace(/\D/g, '') } })} />}</Field>
          </div>
        </Card>

        <Card className="space-y-4 p-4 lg:p-6">
          <h2 className="font-display text-[20px] font-bold leading-[1.25] lg:text-[23px]">{t('web.links')}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {(['instagram', 'youtube', 'facebook'] as const).map((k) => (
              <Field key={k} label={{ instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook' }[k]} error={linkBad(k) ? t('web.badLink') : undefined}>
                {(id) => <Input id={id} autoCapitalize="none" autoCorrect="off" maxLength={200} placeholder={t('web.linkPh')} value={draft[k]} onChange={set(k)} />}
              </Field>
            ))}
          </div>
        </Card>

        <Card className="px-3.5 lg:px-6">
          <Switch checked={showMembers} onChange={(on) => void store({ ...saved, show_members: on })} label={t('web.showMembers')} />
          <p className="pb-3 text-[13px] leading-snug text-muted">{t('web.showMembersHint')}</p>
        </Card>

        <div className={cn(dirty && 'sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-10 lg:bottom-6')}>
          <Button type="submit" block size="lg" disabled={busy || !dirty || invalid}>
            {t('action.save')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function QrCard({ band, phone, published, canPreview }: { band: Band; phone: string; published: boolean; canPreview: boolean }) {
  const { t, pick } = useI18n();
  const toast = useToast();
  const url = bandPageUrl();
  const local = /\/\/(localhost|127\.|192\.168\.|10\.)/.test(url);
  const [poster, setPoster] = useState<{ file: File; src: string } | null>(null);

  useEffect(() => {
    let live = true;
    let src = '';
    drawPoster({ url, nameMr: band.name_mr, nameEn: band.name_en, phone })
      .then((blob) => {
        if (!live) return;
        src = URL.createObjectURL(blob);
        setPoster({ file: new File([blob], 'koli-raja-qr.png', { type: 'image/png' }), src });
      })
      .catch(() => live && toast.show(t('web.qrFailed'), { tone: 'error' }));
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [url, band.name_mr, band.name_en, phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show(t('web.copied'), { tone: 'success' });
    } catch {
      toast.show(url);
    }
  };
  const shareLink = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: pick(band.name_mr, band.name_en), url });
    } catch {
      /* share sheet closed */
    }
  };

  return (
    <Card className="overflow-hidden p-3">
      {poster ? <img src={poster.src} alt={t('web.qrAlt', { url })} className="mx-auto block aspect-[3/4] w-full max-w-[280px] rounded-[12px]" /> : <Skeleton className="mx-auto aspect-[3/4] w-full max-w-[280px] rounded-[12px]" />}
      <button type="button" onClick={copy} title={t('web.copy')} className="mt-2.5 flex min-h-11 w-full items-center gap-2 rounded-[10px] bg-fill px-3 text-left text-[14px] font-medium">
        <Link2 className="h-4 w-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{url.replace(/^https?:\/\//, '')}</span>
        <Copy className="h-4 w-4 shrink-0 text-muted" />
      </button>
      {local ? <Notice className="mt-2">{t('web.localNote')}</Notice> : null}
      {!published ? <Notice className="mt-2">{t('web.offNote')}</Notice> : null}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Button className="px-2" disabled={!poster} onClick={() => poster && void saveOrShareFile(poster.file, { title: band.name_mr })}>
          <Share2 className="h-[18px] w-[18px]" />
          {t('web.shareQr')}
        </Button>
        <Button
          variant="soft"
          className="px-2"
          disabled={!poster}
          onClick={() => {
            if (!poster) return;
            downloadFile(poster.file);
            toast.show(t('web.qrSaved'), { tone: 'success' });
          }}
        >
          <Download className="h-[18px] w-[18px]" />
          {t('web.saveQr')}
        </Button>
        <Button variant="secondary" className="px-2" onClick={() => void shareLink()}>
          <Link2 className="h-[18px] w-[18px]" />
          {t('web.shareLink')}
        </Button>
        <Button variant="secondary" className="px-2" disabled={!canPreview} onClick={() => window.open('/band?preview', '_blank')}>
          <Eye className="h-[18px] w-[18px]" />
          {t('web.preview')}
        </Button>
      </div>
    </Card>
  );
}
