import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpRight, Ban, ChevronRight, Copy, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { db } from '@/data/db';
import { cancelGig, reopenGig } from '@/data/finalize';
import { deleteDraftGig, duplicateGig } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { gigHeadline } from './gig-ui';

export const useOrderMenu = () => useSheet<{ id: string }>('order-menu');

type Mode = 'menu' | 'delete' | 'cancel';

/**
 * ⋯ on an order card. Nothing is ever hard-deleted:
 *  - an order that was never finalized (revision 0) is soft-deleted (hidden, roll call with it);
 *  - anything with money history is cancelled with a reason, which reverses its credits;
 *    a finalized order is reopened and cancelled in one go (same audit trail as doing it by hand).
 */
export function OrderMenuSheet() {
  const sheet = useOrderMenu();
  const id = sheet.data?.id;
  const { t, formatDate } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const gig = useLiveQuery(async () => (id ? db.gigs.get(id) : undefined), [id]);
  const [mode, setMode] = useState<Mode>('menu');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sheet.isOpen) {
      setMode('menu');
      setReason('');
    }
  }, [sheet.isOpen, id]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const deletable = !!gig && gig.status === 'draft' && gig.revision === 0;
  const cancellable = !!gig && gig.status !== 'cancelled' && !deletable;
  const title = gig ? gigHeadline(gig) ?? t('gigs.noRoute') : '';

  const footer =
    mode === 'delete' ? (
      <div className="grid gap-2">
        <Button
          block
          variant="danger"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await deleteDraftGig(gig!.id);
              sheet.close();
              toast.show(t('om.deleted'), { tone: 'success' });
            })
          }
        >
          <Trash2 className="h-5 w-5" />
          {t('om.delete')}
        </Button>
        <Button block variant="ghost" onClick={() => setMode('menu')}>
          {t('om.keep')}
        </Button>
      </div>
    ) : mode === 'cancel' ? (
      <div className="grid gap-2">
        <Button
          block
          variant="danger"
          disabled={busy || reason.trim().length < 3}
          onClick={() =>
            run(async () => {
              if (gig!.status === 'finalized') await reopenGig(gig!.id, reason.trim());
              await cancelGig(gig!.id, reason.trim());
              sheet.close();
              toast.show(t('cg.done'), { tone: 'success' });
            })
          }
        >
          <Ban className="h-5 w-5" />
          {t('cg.button')}
        </Button>
        <Button block variant="ghost" onClick={() => setMode('menu')}>
          {t('om.keep')}
        </Button>
      </div>
    ) : undefined;

  return (
    <Sheet
      open={sheet.isOpen && !!gig}
      onClose={sheet.close}
      title={<span className="deva">{title}</span>}
      description={gig ? formatDate(gig.gig_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : undefined}
      footer={footer}
    >
      {gig && mode === 'menu' ? (
        <div className="grid gap-2 pb-2">
          <MenuRow
            icon={<ArrowUpRight className="h-5 w-5" />}
            label={t('hist.openGig')}
            onClick={() => navigate(`/gigs/${gig.id}`, { replace: true })}
          />
          <MenuRow
            icon={<Copy className="h-5 w-5" />}
            label={t('gigs.duplicate')}
            onClick={() =>
              run(async () => {
                const newId = await duplicateGig(gig.id);
                sheet.close();
                toast.show(t('gigs.duplicated'), { tone: 'success', actionLabel: t('action.edit'), onAction: () => navigate(`/gigs/${newId}`) });
              })
            }
          />
          {deletable ? <MenuRow danger icon={<Trash2 className="h-5 w-5" />} label={t('om.delete')} onClick={() => setMode('delete')} /> : null}
          {cancellable ? <MenuRow danger icon={<Ban className="h-5 w-5" />} label={t('cg.button')} onClick={() => setMode('cancel')} /> : null}
        </div>
      ) : null}

      {gig && mode === 'delete' ? <p className="pb-2 text-[15px] leading-relaxed text-ink">{t('om.deleteBody')}</p> : null}

      {gig && mode === 'cancel' ? (
        <div className="space-y-4 pb-2">
          <p className="text-[15px] leading-relaxed text-ink">{t(gig.status === 'finalized' ? 'om.cancelFinalizedBody' : 'om.cancelBody')}</p>
          <Field label={t('cg.reason')}>
            {(fid) => <Textarea id={fid} className="deva" autoFocus placeholder={t('om.reasonPh')} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
        </div>
      ) : null}
    </Sheet>
  );
}

function MenuRow({ icon, label, onClick, danger }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'press flex min-h-14 w-full items-center gap-3.5 rounded-[16px] px-4 text-left text-[16px] font-semibold',
        danger ? 'bg-cancelled-bg/60 text-danger' : 'bg-fill text-ink',
      )}
    >
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', danger ? 'bg-white/70' : 'bg-card text-primary')}>{icon}</span>
      <span className="flex-1">{label}</span>
      <ChevronRight className="h-5 w-5 opacity-50" />
    </button>
  );
}
