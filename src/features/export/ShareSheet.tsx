import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { Copy, FileText, House, Image as ImageIcon, Loader2, MessageCircle, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import type { GigBundle } from '@/data/gig-model';
import { useBand, useCeremonies, useInstruments, useMemberMap } from '@/data/hooks';
import { useI18n } from '@/i18n';
import { saveOrShareFile } from '@/lib/download';
import type { PayrollResult } from '@/lib/payroll';
import { copyText, gigSummaryText, shareText } from '@/lib/whatsapp';
import { cn } from '@/lib/utils';
import { buildRegister } from './register-data';
import { RegisterPage } from './RegisterPage';
import { pngToA4Pdf, renderPng } from './render';

/** The image is ready first; the PDF follows a moment later. */
type Files = { png: File; pdf: File | null; previewUrl: string };

export function ShareSheet({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult | null }) {
  const sheet = useSheet('share');
  const navigate = useNavigate();
  const { t } = useI18n();
  const toast = useToast();
  const band = useBand();
  const members = useMemberMap();
  const instruments = useInstruments(true);
  const ceremonies = useCeremonies(true);
  const pageRef = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<Files | null>(null);
  const [state, setState] = useState<'idle' | 'rendering' | 'ready' | 'error'>('idle');

  const data = useMemo(() => {
    if (!band || !members || !instruments || !ceremonies) return null;
    return buildRegister({
      bundle, payroll, bandName: { mr: band.name_mr, en: band.name_en }, members, instruments, ceremonies, prefs: band.register_prefs,
    });
  }, [bundle, payroll, band, members, instruments, ceremonies]);

  const fileBase = `KoliBand-${bundle.gig.gig_date}${bundle.gig.status === 'finalized' ? '' : '-draft'}`;

  // Pre-render the moment the sheet opens, so Share runs inside the tap's user activation.
  useEffect(() => {
    if (!sheet.isOpen || !data) return;
    let cancelled = false;
    setState('rendering');
    const id = window.setTimeout(async () => {
      try {
        if (!pageRef.current) throw new Error('no node');
        const png = await renderPng(pageRef.current);
        if (cancelled) return;
        const pngFile = new File([png as BlobPart], `${fileBase}.png`, { type: 'image/png' });
        setFiles((old) => {
          if (old) URL.revokeObjectURL(old.previewUrl);
          return { png: pngFile, pdf: null, previewUrl: URL.createObjectURL(pngFile) };
        });
        setState('ready');
        const pdf = await pngToA4Pdf(png, fileBase);
        if (cancelled) return;
        const pdfFile = new File([pdf as BlobPart], `${fileBase}.pdf`, { type: 'application/pdf' });
        setFiles((cur) => (cur ? { ...cur, pdf: pdfFile } : cur));
      } catch (e) {
        console.error(e);
        if (!cancelled) setState('error');
      }
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [sheet.isOpen, data, fileBase]);

  const share = async (file: File | undefined) => {
    if (!file) return;
    const r = await saveOrShareFile(file, { title: fileBase });
    if (r === 'downloaded') toast.show(t('ex.downloaded'), { tone: 'success' });
  };

  const text = data ? gigSummaryText(data) : '';
  const busy = state !== 'ready';

  return (
    <>
      {/* Offscreen A4 source for the capture (the wrapper is offscreen, not the captured node). */}
      {sheet.isOpen && data ? (
        <div aria-hidden style={{ position: 'fixed', left: -12000, top: 0, pointerEvents: 'none' }}>
          <RegisterPage ref={pageRef} data={data} />
        </div>
      ) : null}
      {sheet.isOpen && data ? createPortal(<div id="print-root"><RegisterPage data={data} /></div>, document.body) : null}

      <Sheet
        open={sheet.isOpen}
        onClose={sheet.close}
        title={t('ex.title')}
        description={bundle.gig.status !== 'finalized' ? t('ex.draftNote') : undefined}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" onClick={sheet.close}>
              {t('ex.backToGig')}
            </Button>
            <Button block onClick={() => navigate('/', { replace: true })}>
              <House className="h-5 w-5" />
              {t('nav.home')}
            </Button>
          </div>
        }
      >
        <div className="flex gap-4 pb-2">
          <div className="flex aspect-[794/1123] w-[112px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-hairline bg-fill">
            {state === 'ready' && files ? (
              <img src={files.previewUrl} alt="" className="h-full w-full object-cover" />
            ) : state === 'error' ? (
              <span className="px-2 text-center text-[12px] text-danger">{t('ex.failed')}</span>
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-muted" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <ShareButton icon={<ImageIcon className="h-5 w-5" />} label={t('ex.image')} primary disabled={busy} onClick={() => share(files?.png)} />
            <ShareButton icon={<FileText className="h-5 w-5" />} label={t('ex.pdf')} disabled={busy || !files?.pdf} onClick={() => share(files?.pdf ?? undefined)} />
            {state === 'rendering' || (state === 'ready' && !files?.pdf) ? <p className="text-[13px] text-muted">{t('ex.preparing')}</p> : null}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 pb-2">
          <SmallAction icon={<Printer className="h-5 w-5" />} label={t('ex.print')} onClick={() => window.print()} />
          <SmallAction icon={<MessageCircle className="h-5 w-5" />} label={t('ex.text')} onClick={() => void shareText(text)} />
          <SmallAction
            icon={<Copy className="h-5 w-5" />}
            label={t('ex.copy')}
            onClick={async () => {
              if (await copyText(text)) toast.show(t('ex.copied'), { tone: 'success', ms: 1400 });
            }}
          />
        </div>
      </Sheet>
    </>
  );
}

function ShareButton({ icon, label, onClick, disabled, primary }: { icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-[14px] px-3.5 text-left text-[15px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-45',
        primary ? 'bg-[#25D366] text-white' : 'bg-fill text-ink',
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 leading-tight">{label}</span>
    </button>
  );
}

function SmallAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-[14px] bg-fill px-2 text-center text-[12.5px] font-medium text-ink active:scale-[0.97]">
      {icon}
      <span className="leading-tight">{label}</span>
    </button>
  );
}
