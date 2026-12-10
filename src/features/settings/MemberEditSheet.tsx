import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Chip, Stepper } from '@/components/ui/controls';
import { Field, Input, MoneyInput } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { useInstruments, useMemberMap } from '@/data/hooks';
import { addMember, setMemberArchived, updateMember } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { toneFor } from '@/lib/instrument-colors';
import { cn } from '@/lib/utils';

/** Add (no memberId) or edit a musician. Roles, instrument, Sr. No., share weight and archive are owner-only. */
export function MemberEditSheet() {
  const sheet = useSheet<{ memberId?: string }>('member-edit');
  const { t, pick } = useI18n();
  const toast = useToast();
  const { state } = useAuth();
  const isAdmin = state.status === 'ready'; // one role: every signed-in account is an admin
  const members = useMemberMap();
  const instruments = useInstruments();
  const member = sheet.data?.memberId ? members?.get(sheet.data.memberId) : undefined;
  const isGuest = member?.member_type === 'guest';
  const ownerField = !isAdmin; // disabled for co-managers

  const [nameMr, setNameMr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nick, setNick] = useState('');
  const [phone, setPhone] = useState('');
  const [inst, setInst] = useState<string | null>(null);
  const [sr, setSr] = useState('');
  const [weight, setWeight] = useState(1);
  const [fee, setFee] = useState(0);
  const [adv, setAdv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sheet.isOpen) return;
    setNameMr(member?.display_name_mr ?? '');
    setNameEn(member?.display_name_en ?? '');
    setNick(member?.nickname ?? '');
    setPhone(member?.phone ?? '');
    setInst(member?.instrument_id ?? instruments?.[0]?.id ?? null);
    setSr(member?.register_sr_no != null ? String(member.register_sr_no) : '');
    setWeight(member?.share_weight ?? 1);
    setFee(member?.default_flat_fee_paise ?? 0);
    setAdv(false);
    setError(null);
  }, [sheet.isOpen, member?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!nameMr.trim()) {
      setError(t('me.nameRequired'));
      return;
    }
    setBusy(true);
    try {
      const srNo = sr.trim() ? Number(sr) : null;
      if (member) {
        const common = { display_name_mr: nameMr.trim(), display_name_en: nameEn.trim() || null, nickname: nick.trim() || null, phone: phone.trim() || null };
        const ownerOnly = isAdmin
          ? { instrument_id: inst!, register_sr_no: srNo, share_weight: weight, default_flat_fee_paise: isGuest && fee > 0 ? fee : member.default_flat_fee_paise }
          : {};
        await updateMember(member.id, { ...common, ...ownerOnly });
      } else {
        await addMember({ display_name_mr: nameMr, display_name_en: nameEn, nickname: nick, phone, instrument_id: inst!, register_sr_no: srNo, share_weight: weight });
      }
      toast.show(t('me.saved'), { tone: 'success' });
      sheet.close();
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={member ? t('me.edit') : t('me.add')}
      footer={
        <Button block size="lg" disabled={busy || !inst} onClick={save}>
          {t('action.save')}
        </Button>
      }
    >
      <div className="space-y-4 pb-4">
        <Field label={t('me.nameMr')} error={error}>{(id) => <Input id={id} className="deva" value={nameMr} onChange={(e) => setNameMr(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('me.nameEn')}>{(id) => <Input id={id} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}</Field>
          <Field label={t('me.nickname')}>{(id) => <Input id={id} className="deva" value={nick} onChange={(e) => setNick(e.target.value)} />}</Field>
        </div>
        <Field label={t('me.phone')} hint={t('common.optional')}>{(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('me.instrument')}</p>
          <div className={cn('flex flex-wrap gap-2', ownerField && 'pointer-events-none opacity-60')}>
            {instruments?.map((i) => (
              <Chip key={i.id} selected={inst === i.id} onClick={() => setInst(i.id)}>
                <span className={cn('h-2 w-2 rounded-full', toneFor(i.color).dot)} />
                {pick(i.name_mr, i.name_en)}
              </Chip>
            ))}
          </div>
        </div>
        {!isGuest ? (
          <Field label={t('me.sr')} hint={ownerField ? t('common.ownerOnly') : undefined}>
            {(id) => <Input id={id} inputMode="numeric" pattern="[0-9]*" className="num" disabled={ownerField} value={sr} onChange={(e) => setSr(e.target.value.replace(/\D/g, '').slice(0, 3))} />}
          </Field>
        ) : null}

        <button type="button" onClick={() => setAdv((a) => !a)} className="flex h-12 w-full items-center justify-between rounded-[12px] bg-fill px-3.5 text-[15px] font-semibold">
          {t('me.advanced')}
          <motion.span animate={{ rotate: adv ? 180 : 0 }}>
            <ChevronDown className="h-5 w-5 text-muted" />
          </motion.span>
        </button>
        <AnimatePresence initial={false}>
          {adv ? (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="space-y-4 overflow-hidden">
              <div className="flex items-center justify-between gap-4 pt-1">
                <div>
                  <p className="text-sm font-medium">{t('me.weight')}</p>
                  <p className="max-w-[24ch] text-[13px] text-muted">{isAdmin ? t('me.weightHint') : t('common.ownerOnly')}</p>
                </div>
                <div className={cn(!isAdmin && 'pointer-events-none opacity-50')}>
                  <Stepper value={weight} onChange={setWeight} min={0.25} max={3} step={0.05} format={(v) => v.toFixed(2)} />
                </div>
              </div>
              {isGuest ? <Field label={t('me.fee')}>{(id) => <MoneyInput id={id} disabled={!isAdmin} valuePaise={fee} onChangePaise={setFee} />}</Field> : null}
              {member && isAdmin ? (
                <div className="space-y-2 pt-2">
                  <Button
                    block
                    variant={member.archived_at ? 'secondary' : 'danger'}
                    onClick={async () => {
                      try {
                        await setMemberArchived(member.id, !member.archived_at);
                        sheet.close();
                      } catch (e) {
                        toast.show(t(errorKey(e)), { tone: 'error' });
                      }
                    }}
                  >
                    {member.archived_at ? <ArchiveRestore className="h-5 w-5" /> : <Archive className="h-5 w-5" />}
                    {member.archived_at ? t('me.restore') : t('me.archive')}
                  </Button>
                  <p className="text-center text-[13px] text-muted">{t('me.archivedNote')}</p>
                </div>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </Sheet>
  );
}
