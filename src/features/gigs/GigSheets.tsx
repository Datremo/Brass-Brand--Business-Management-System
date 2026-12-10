import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Ban, CalendarX2, Check, Lock, LockOpen, Plus, Repeat2, Trash2, Undo2, UserPlus, Wallet, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip, Segmented, Stepper, Switch } from '@/components/ui/controls';
import { Field, Input, MoneyInput, Textarea } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { db } from '@/data/db';
import { cancelGig, reopenGig } from '@/data/finalize';
import { currentAttendance, seatHasMarks, type GigBundle } from '@/data/gig-model';
import { useCeremonies, useInstruments, useMemberMap, useMembers } from '@/data/hooks';
import {
  addCeremonyType, addMember, addSeats, addSession, assignReplacement, cancelSeat, removeSeat, restoreSeat, removeSession, updateGig,
  updateSeat, updateSession, type CancelScope,
} from '@/data/repo';
import type { Member } from '@/data/types';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { toneFor } from '@/lib/instrument-colors';
import { formatRupees } from '@/lib/money';
import type { PayrollResult } from '@/lib/payroll';
import { SESSION_PRESETS } from '@/lib/roster-seed';
import { cn } from '@/lib/utils';
import { seatName } from './gig-ui';
import { RouteDatalist } from './NewGigSheet';

export interface SeatActionData {
  seatId: string;
  sessionId: string | null;
}
export interface ReplaceData {
  seatId: string;
  sessionIds: string[];
}
export interface GuestData {
  replaceSeatId?: string;
  sessionIds?: string[];
}

function useRun() {
  const toast = useToast();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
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
  return { busy, run };
}

function ActionRow({ icon, label, hint, onClick, danger, disabled }: { icon: React.ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn('flex min-h-14 w-full items-center gap-3.5 rounded-[14px] px-2 text-left active:bg-fill disabled:opacity-45', danger ? 'text-danger' : 'text-ink')}
    >
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', danger ? 'bg-absent-bg' : 'bg-fill')}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        {hint ? <span className="block text-[13px] text-muted">{hint}</span> : null}
      </span>
    </button>
  );
}

// ─── Row actions ────────────────────────────────────────────────────────────

export function SeatActionsSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet<SeatActionData>('seat-actions');
  const { t, pick } = useI18n();
  const toast = useToast();
  const members = useMemberMap();
  const { run, busy } = useRun();
  const seat = bundle.seats.find((s) => s.id === sheet.data?.seatId);
  if (!seat) return <Sheet open={false} onClose={sheet.close} title="">{null}</Sheet>;
  const name = seatName(seat, members, pick);
  const sessionMode = bundle.gig.attendance_mode === 'sessions';
  const marked = seatHasMarks(bundle.logs, seat.id) || seat.direct_percent_bp != null;
  const cells = currentAttendance(bundle.logs.filter((l) => l.assignment_id === seat.id));
  const cancelledCount = [...cells.values()].filter((l) => l.status === 'cancelled').length;
  const replacement = bundle.seats.find((s) => s.replaces_assignment_id === seat.id && !s.removed_at);

  const cancel = (scope: CancelScope) =>
    run(async () => {
      const ids = await cancelSeat(bundle.gig.id, seat.id, scope, sheet.data?.sessionId ?? null);
      tick(10);
      toast.show(t('ra.cancelledToast', { name }));
      sheet.swapTo('replace', { seatId: seat.id, sessionIds: ids } satisfies ReplaceData);
    });

  return (
    <Sheet open={sheet.isOpen} onClose={sheet.close} title={name} description={seat.instrument_name_snapshot ?? undefined}>
      <div className="space-y-1 pb-2">
        {cancelledCount > 0 ? (
          <>
            <ActionRow
              icon={<Undo2 className="h-5 w-5" />}
              label={t('ra.restore')}
              hint={replacement ? t('ra.restoreHintReplaced', { name: seatName(replacement, members, pick) }) : t('ra.restoreHint', { n: cancelledCount })}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await restoreSeat(bundle.gig.id, seat.id);
                  tick(10);
                  toast.show(t('ra.restoredToast', { name }), { tone: 'success' });
                  sheet.close();
                })
              }
            />
            <div className="my-2 h-px bg-hairline" />
          </>
        ) : null}
        {sessionMode ? (
          <>
            <ActionRow icon={<Ban className="h-5 w-5" />} label={t('ra.cancelSession')} onClick={() => cancel('session')} disabled={busy || !sheet.data?.sessionId} />
            <ActionRow icon={<CalendarX2 className="h-5 w-5" />} label={t('ra.cancelOnward')} onClick={() => cancel('onward')} disabled={busy || !sheet.data?.sessionId} />
            <ActionRow icon={<CalendarX2 className="h-5 w-5" />} label={t('ra.cancelGig')} onClick={() => cancel('gig')} disabled={busy} />
          </>
        ) : null}
        <ActionRow icon={<Repeat2 className="h-5 w-5" />} label={t('ra.replace')} onClick={() => sheet.swapTo('replace', { seatId: seat.id, sessionIds: [] } satisfies ReplaceData)} />
        <div className="my-2 h-px bg-hairline" />
        {seat.pay_mode === 'pool_share' ? (
          <ActionRow icon={<Wallet className="h-5 w-5" />} label={t('ra.payFlat')} onClick={() => sheet.swapTo('fee', { seatId: seat.id })} />
        ) : (
          <>
            <ActionRow icon={<Wallet className="h-5 w-5" />} label={t('fee.title', { name })} hint={formatRupees(seat.flat_fee_paise ?? 0)} onClick={() => sheet.swapTo('fee', { seatId: seat.id })} />
            <ActionRow icon={<Wallet className="h-5 w-5" />} label={t('ra.payPool')} onClick={() => run(async () => { await updateSeat(seat.id, { pay_mode: 'pool_share' }); sheet.close(); })} />
          </>
        )}
        {seat.locked_amount_paise != null ? (
          <ActionRow icon={<LockOpen className="h-5 w-5" />} label={t('ra.unlock')} hint={formatRupees(seat.locked_amount_paise)} onClick={() => run(async () => { await updateSeat(seat.id, { locked_amount_paise: null }); sheet.close(); })} />
        ) : (
          <ActionRow icon={<Lock className="h-5 w-5" />} label={t('ra.lock')} onClick={() => sheet.swapTo('lock', { seatId: seat.id })} />
        )}
        <div className="my-2 h-px bg-hairline" />
        <ActionRow
          danger
          icon={<Trash2 className="h-5 w-5" />}
          label={t('ra.remove')}
          hint={marked ? t('ra.removeBlocked') : undefined}
          disabled={busy || marked}
          onClick={() => run(async () => { await removeSeat(seat.id); sheet.close(); })}
        />
      </div>
    </Sheet>
  );
}

// ─── Replacement ────────────────────────────────────────────────────────────

export function ReplacementSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet<ReplaceData>('replace');
  const { t, pick } = useI18n();
  const toast = useToast();
  const members = useMembers();
  const memberMap = useMemberMap();
  const instruments = useInstruments(true);
  const { run, busy } = useRun();
  const original = bundle.seats.find((s) => s.id === sheet.data?.seatId);
  const inGig = new Set(bundle.seats.map((s) => s.member_id));
  const candidates = (members ?? []).filter((m) => !inGig.has(m.id));
  const same = candidates.filter((m) => m.instrument_id === original?.instrument_id);
  const other = candidates.filter((m) => m.instrument_id !== original?.instrument_id);
  const sessionNames = bundle.sessions.filter((s) => sheet.data?.sessionIds.includes(s.id)).map((s) => pick(s.label_mr, s.label_en));
  const originalName = original ? seatName(original, memberMap, pick) : '';
  const instName = (id: string) => {
    const i = instruments?.find((x) => x.id === id);
    return i ? pick(i.name_mr, i.name_en) : '';
  };

  const choose = (m: Member) =>
    run(async () => {
      if (!original || !sheet.data) return;
      await assignReplacement(bundle.gig.id, original.id, m.id, sheet.data.sessionIds);
      tick(10);
      toast.show(t('rp.assigned', { name: pick(m.display_name_mr, m.display_name_en), original: originalName }), { tone: 'success' });
      sheet.close();
    });

  const List = ({ list }: { list: Member[] }) => (
    <ul className="divide-y divide-hairline">
      {list.map((m) => (
        <li key={m.id}>
          <button type="button" disabled={busy} onClick={() => choose(m)} className="flex min-h-14 w-full items-center gap-3 px-1 text-left active:bg-fill">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(instruments?.find((i) => i.id === m.instrument_id)?.color).dot)} />
            <span className="deva min-w-0 flex-1 break-words leading-snug text-[15px] font-medium">{pick(m.display_name_mr, m.display_name_en)}</span>
            <span className="text-[13px] text-muted">{m.member_type === 'guest' ? t('rp.guest') : instName(m.instrument_id)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      title={t('rp.title')}
      description={original ? t('rp.for', { name: originalName, sessions: sessionNames.join(', ') || '—' }) : undefined}
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" block onClick={sheet.close}>
            {t('rp.leaveEmpty')}
          </Button>
          <Button variant="soft" block onClick={() => sheet.swapTo('guest', { replaceSeatId: original?.id, sessionIds: sheet.data?.sessionIds ?? [] } satisfies GuestData)}>
            <UserPlus className="h-5 w-5" />
            {t('rp.guest')}
          </Button>
        </div>
      }
    >
      {candidates.length === 0 ? <p className="py-8 text-center text-[15px] text-muted">{t('rp.none')}</p> : null}
      {same.length ? (
        <>
          <p className="pb-1 pt-1 text-[13px] font-semibold text-muted-strong">{t('rp.sameInstrument')}</p>
          <List list={same} />
        </>
      ) : null}
      {other.length ? (
        <>
          <p className="pb-1 pt-4 text-[13px] font-semibold text-muted-strong">{t('rp.other')}</p>
          <List list={other} />
        </>
      ) : null}
    </Sheet>
  );
}

// ─── Guest player ───────────────────────────────────────────────────────────

export function GuestSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet<GuestData>('guest');
  const { t, pick } = useI18n();
  const toast = useToast();
  const instruments = useInstruments();
  const { run, busy } = useRun();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [inst, setInst] = useState<string | null>(null);
  const [pay, setPay] = useState<'pool' | 'flat'>('flat');
  const [fee, setFee] = useState(0);
  const [prorate, setProrate] = useState(false);

  useEffect(() => {
    if (!sheet.isOpen) return;
    setName('');
    setPhone('');
    setFee(0);
    setPay('flat');
    setProrate(false);
    const orig = bundle.seats.find((s) => s.id === sheet.data?.replaceSeatId);
    setInst(orig?.instrument_id ?? instruments?.[0]?.id ?? null);
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = name.trim() && inst && (pay === 'pool' || fee > 0);

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={t('guest.title')}
      footer={
        <Button
          block
          size="lg"
          disabled={!valid || busy}
          onClick={() =>
            run(async () => {
              const memberId = await addMember({
                display_name_mr: name,
                instrument_id: inst!,
                phone,
                member_type: 'guest',
                default_flat_fee_paise: pay === 'flat' ? fee : null,
              });
              let seatId: string;
              if (sheet.data?.replaceSeatId) {
                seatId = await assignReplacement(bundle.gig.id, sheet.data.replaceSeatId, memberId, sheet.data.sessionIds ?? []);
              } else {
                await addSeats(bundle.gig.id, [memberId]);
                seatId = (await db.gig_roster_assignments.where('gig_id').equals(bundle.gig.id).toArray()).find((s) => s.member_id === memberId && !s.removed_at)!.id;
              }
              if (pay === 'flat' && prorate) await updateSeat(seatId, { prorate_flat_fee: true });
              toast.show(t('guest.added', { name: name.trim() }), { tone: 'success' });
              sheet.close();
            })
          }
        >
          {t('guest.add')}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label={t('guest.name')}>{(id) => <Input id={id} className="deva" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />}</Field>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('guest.instrument')}</p>
          <div className="flex flex-wrap gap-2">
            {instruments?.map((i) => (
              <Chip key={i.id} selected={inst === i.id} onClick={() => setInst(i.id)}>
                <span className={cn('h-2 w-2 rounded-full', toneFor(i.color).dot)} />
                {pick(i.name_mr, i.name_en)}
              </Chip>
            ))}
          </div>
        </div>
        <Field label={t('guest.phone')} hint={t('common.optional')}>{(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('guest.pay')}</p>
          <Segmented
            value={pay}
            onChange={setPay}
            options={[
              { value: 'flat', label: t('guest.flat') },
              { value: 'pool', label: t('guest.pool') },
            ]}
          />
        </div>
        {pay === 'flat' ? (
          <>
            <Field label={t('guest.fee')}>{(id) => <MoneyInput id={id} valuePaise={fee} onChangePaise={setFee} />}</Field>
            <Switch checked={prorate} onChange={setProrate} label={t('fee.prorate')} description={t('fee.prorateHint')} />
          </>
        ) : null}
      </div>
    </Sheet>
  );
}

// ─── Lock / flat fee ────────────────────────────────────────────────────────

export function LockSheet({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult | null }) {
  const sheet = useSheet<{ seatId: string }>('lock');
  const { t, pick } = useI18n();
  const members = useMemberMap();
  const { run, busy } = useRun();
  const seat = bundle.seats.find((s) => s.id === sheet.data?.seatId);
  const [amount, setAmount] = useState(0);
  useEffect(() => {
    if (!sheet.isOpen || !seat) return;
    setAmount(seat.locked_amount_paise ?? payroll?.lines.find((l) => l.seatId === seat.id)?.amountPaise ?? 0);
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = seat ? seatName(seat, members, pick) : '';
  return (
    <Sheet
      open={sheet.isOpen && !!seat}
      onClose={sheet.close}
      title={t('lk.title', { name })}
      description={t('lk.body')}
      footer={
        <div className="flex gap-3">
          {seat?.locked_amount_paise != null ? (
            <Button variant="secondary" disabled={busy} onClick={() => run(async () => { await updateSeat(seat.id, { locked_amount_paise: null }); sheet.close(); })}>
              <LockOpen className="h-5 w-5" />
              {t('lk.unlock')}
            </Button>
          ) : null}
          <Button block disabled={busy || !seat} onClick={() => run(async () => { await updateSeat(seat!.id, { locked_amount_paise: amount }); tick(10); sheet.close(); })}>
            <Lock className="h-5 w-5" />
            {t('lk.button')}
          </Button>
        </div>
      }
    >
      <Field label={t('lk.amount')}>{(id) => <MoneyInput id={id} autoFocus valuePaise={amount} onChangePaise={setAmount} />}</Field>
    </Sheet>
  );
}

export function FeeSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet<{ seatId: string }>('fee');
  const { t, pick } = useI18n();
  const members = useMemberMap();
  const { run, busy } = useRun();
  const seat = bundle.seats.find((s) => s.id === sheet.data?.seatId);
  const [fee, setFee] = useState(0);
  const [prorate, setProrate] = useState(false);
  useEffect(() => {
    if (!sheet.isOpen || !seat) return;
    setFee(seat.flat_fee_paise ?? members?.get(seat.member_id)?.default_flat_fee_paise ?? 0);
    setProrate(seat.prorate_flat_fee);
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = seat ? seatName(seat, members, pick) : '';
  return (
    <Sheet
      open={sheet.isOpen && !!seat}
      onClose={sheet.close}
      title={t('fee.title', { name })}
      footer={
        <Button block disabled={busy || fee <= 0} onClick={() => run(async () => { await updateSeat(seat!.id, { pay_mode: 'flat_fee', flat_fee_paise: fee, prorate_flat_fee: prorate }); sheet.close(); })}>
          {t('fee.save')}
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label={t('guest.fee')}>{(id) => <MoneyInput id={id} autoFocus valuePaise={fee} onChangePaise={setFee} />}</Field>
        <Switch checked={prorate} onChange={setProrate} label={t('fee.prorate')} description={t('fee.prorateHint')} />
      </div>
    </Sheet>
  );
}

// ─── Add to lineup ──────────────────────────────────────────────────────────

export function AddLineupSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet('add-lineup');
  const { t, pick } = useI18n();
  const members = useMembers();
  const instruments = useInstruments(true);
  const { run, busy } = useRun();
  const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (sheet.isOpen) setSel(new Set());
  }, [sheet.isOpen]);
  const inGig = new Set(bundle.seats.map((s) => s.member_id));
  const candidates = (members ?? []).filter((m) => !inGig.has(m.id));
  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={t('ws.addLineupTitle')}
      footer={
        <div className="flex gap-3">
          <Button variant="soft" onClick={() => sheet.swapTo('guest', {} satisfies GuestData)}>
            <UserPlus className="h-5 w-5" />
            {t('ng.addGuest')}
          </Button>
          <Button block disabled={busy || sel.size === 0} onClick={() => run(async () => { await addSeats(bundle.gig.id, [...sel]); sheet.close(); })}>
            {t('action.add')} <span className="num">({sel.size})</span>
          </Button>
        </div>
      }
    >
      {candidates.length === 0 ? <p className="py-8 text-center text-[15px] text-muted">{t('rp.none')}</p> : null}
      <ul className="divide-y divide-hairline">
        {candidates.map((m) => {
          const on = sel.has(m.id);
          const inst = instruments?.find((i) => i.id === m.instrument_id);
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => {
                  tick(6);
                  const n = new Set(sel);
                  if (on) n.delete(m.id);
                  else n.add(m.id);
                  setSel(n);
                }}
                className="flex min-h-14 w-full items-center gap-3 px-1 text-left"
              >
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary text-white' : 'border-hairline-strong')}>
                  {on ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                </span>
                <span className="num w-7 text-[13px] text-muted">{m.register_sr_no ?? ''}</span>
                <span className="deva min-w-0 flex-1 break-words leading-snug text-[15px] font-medium">{pick(m.display_name_mr, m.display_name_en)}</span>
                <span className={cn('text-[13px]', toneFor(inst?.color).text)}>{m.member_type === 'guest' ? t('rp.guest') : inst ? pick(inst.name_mr, inst.name_en) : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

// ─── Sessions ───────────────────────────────────────────────────────────────

export function SessionsSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet('sessions');
  const { t, pick } = useI18n();
  const { run, busy } = useRun();
  const [custom, setCustom] = useState('');
  const { gig, sessions } = bundle;
  const total = sessions.reduce((a, s) => a + (gig.weight_mode === 'custom' ? s.weight : 1), 0);
  const presentLabels = new Set(sessions.map((s) => s.label_mr));
  return (
    <Sheet open={sheet.isOpen} onClose={sheet.close} full title={t('ss.title')} footer={<Button block onClick={sheet.close}>{t('action.done')}</Button>}>
      <div className="space-y-4">
        <Segmented
          value={gig.weight_mode}
          onChange={(v) => run(() => updateGig(gig.id, { weight_mode: v }))}
          options={[
            { value: 'equal', label: t('ng.weights.equal') },
            { value: 'custom', label: t('ng.weights.custom') },
          ]}
        />
        <p className="text-[13px] text-muted">{gig.weight_mode === 'equal' ? t('ss.equalHint') : t('ss.customHint')}</p>
        <ul className="divide-y divide-hairline rounded-[16px] border border-hairline">
          {sessions.map((s, i) => (
            <li key={s.id} className="flex min-h-14 items-center gap-2 px-3">
              <span className="num w-5 text-[13px] text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="deva block break-words leading-snug text-[15px] font-medium">{pick(s.label_mr, s.label_en)}</span>
                <span className="num block text-[12px] text-muted">{t('ng.share', { pct: total ? Math.round(((gig.weight_mode === 'custom' ? s.weight : 1) / total) * 100) : 0 })}</span>
              </span>
              {gig.weight_mode === 'custom' ? <Stepper value={s.weight} min={1} max={9} onChange={(v) => run(() => updateSession(s.id, { weight: v }))} /> : null}
              <button
                type="button"
                aria-label={t('ss.remove')}
                disabled={busy || sessions.length <= 1}
                onClick={() => run(() => removeSession(s.id))}
                className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-fill disabled:opacity-30"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <p className="pt-2 text-sm font-medium">{t('ss.add')}</p>
        <div className="flex flex-wrap gap-2">
          {SESSION_PRESETS.filter((p) => !presentLabels.has(p.label_mr)).map((p) => (
            <Chip key={p.label_mr} onClick={() => run(() => addSession(gig.id, p.label_mr, p.label_en))}>
              <Plus className="h-4 w-4" />
              <span className="deva">{pick(p.label_mr, p.label_en)}</span>
            </Chip>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!custom.trim()) return;
            void run(async () => {
              await addSession(gig.id, custom.trim(), null);
              setCustom('');
            });
          }}
        >
          <Input className="deva" placeholder={t('ng.customSessionPh')} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('ng.customSession')} />
          <Button type="submit" variant="soft" size="icon" aria-label={t('ss.add')} disabled={!custom.trim()}>
            <Plus className="h-5 w-5" />
          </Button>
        </form>
      </div>
    </Sheet>
  );
}

// ─── Gig details ────────────────────────────────────────────────────────────

export function DetailsSheet({ bundle }: { bundle: GigBundle }) {
  const sheet = useSheet('details');
  const { t, pick } = useI18n();
  const ceremonies = useCeremonies();
  const { run, busy } = useRun();
  const { gig } = bundle;
  const [date, setDate] = useState(gig.gig_date);
  const [title, setTitle] = useState(gig.title ?? '');
  const [from, setFrom] = useState(gig.route_from ?? '');
  const [to, setTo] = useState(gig.route_to ?? '');
  const [cer, setCer] = useState<string[]>(gig.ceremony_type_ids);
  const [notes, setNotes] = useState(gig.notes ?? '');
  const [mode, setMode] = useState(gig.attendance_mode);
  const [newCer, setNewCer] = useState('');
  useEffect(() => {
    if (!sheet.isOpen) return;
    setDate(gig.gig_date);
    setTitle(gig.title ?? '');
    setFrom(gig.route_from ?? '');
    setTo(gig.route_to ?? '');
    setCer(gig.ceremony_type_ids);
    setNotes(gig.notes ?? '');
    setMode(gig.attendance_mode);
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={t('det.title')}
      footer={
        <Button
          block
          disabled={busy || !date}
          onClick={() =>
            run(async () => {
              await updateGig(gig.id, { gig_date: date, title: title.trim().slice(0, 120) || null, route_from: from.trim() || null, route_to: to.trim() || null, ceremony_type_ids: cer, notes: notes.trim() || null, attendance_mode: mode });
              if (mode === 'sessions' && bundle.sessions.length === 0) await addSession(gig.id, SESSION_PRESETS[4]!.label_mr, SESSION_PRESETS[4]!.label_en);
              sheet.close();
            })
          }
        >
          {t('action.save')}
        </Button>
      }
    >
      <RouteDatalist />
      <div className="space-y-4">
        <Field label={t('ng.gigTitle')} hint={t('ng.gigTitleHint')}>
          {(id) => <Input id={id} className="deva" maxLength={120} autoComplete="off" placeholder={t('ng.gigTitlePh')} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label={t('ng.date')}>{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('ng.from')}>{(id) => <Input id={id} className="deva" list="koli-routes" autoComplete="off" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label={t('ng.to')}>{(id) => <Input id={id} className="deva" list="koli-routes" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('ng.ceremonies')}</p>
          <div className="flex flex-wrap gap-2">
            {ceremonies?.map((c) => (
              <Chip key={c.id} selected={cer.includes(c.id)} onClick={() => setCer((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))}>
                <span className="deva">{pick(c.label_mr, c.label_en)}</span>
              </Chip>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCer.trim()) return;
              const id = await addCeremonyType(newCer.trim(), null);
              setCer((c) => [...c, id]);
              setNewCer('');
            }}
          >
            <Input className="deva" placeholder={t('ng.newCeremonyPh')} value={newCer} onChange={(e) => setNewCer(e.target.value)} aria-label={t('ng.newCeremony')} />
            <Button type="submit" variant="soft" size="icon" disabled={!newCer.trim()} aria-label={t('ng.newCeremony')}>
              <Plus className="h-5 w-5" />
            </Button>
          </form>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('ng.mode')}</p>
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'sessions', label: t('ng.mode.sessions') },
              { value: 'direct', label: t('ng.mode.direct') },
            ]}
          />
        </div>
        <Field label={t('po.note')} hint={t('common.optional')}>{(id) => <Textarea id={id} className="deva" value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}

// ─── Reopen (owner) / cancel gig ────────────────────────────────────────────

export function ReopenSheet({ gigId }: { gigId: string }) {
  const sheet = useSheet('reopen');
  const { t } = useI18n();
  const toast = useToast();
  const { run, busy } = useRun();
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (sheet.isOpen) setReason('');
  }, [sheet.isOpen]);
  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      title={t('ro.title')}
      description={t('ro.body')}
      footer={
        <Button block variant="danger" disabled={busy || reason.trim().length < 3} onClick={() => run(async () => { await reopenGig(gigId, reason.trim()); toast.show(t('ro.done'), { tone: 'success' }); sheet.close(); })}>
          <LockOpen className="h-5 w-5" />
          {t('ro.button')}
        </Button>
      }
    >
      <Field label={t('ro.reason')}>{(id) => <Textarea id={id} className="deva" autoFocus placeholder={t('ro.reasonPh')} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
    </Sheet>
  );
}

export function CancelGigSheet({ gigId }: { gigId: string }) {
  const sheet = useSheet('cancel-gig');
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { run, busy } = useRun();
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (sheet.isOpen) setReason('');
  }, [sheet.isOpen]);
  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      title={t('cg.title')}
      description={t('cg.body')}
      footer={
        <Button
          block
          variant="danger"
          disabled={busy || reason.trim().length < 3}
          onClick={() =>
            run(async () => {
              await cancelGig(gigId, reason.trim());
              toast.show(t('cg.done'));
              navigate('/', { replace: true });
            })
          }
        >
          {t('cg.button')}
        </Button>
      }
    >
      <Field label={t('cg.reason')}>{(id) => <Textarea id={id} className="deva" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
    </Sheet>
  );
}

/** Members (by id) for quick name lookup inside the workspace. */
export function useSeatNames(bundle: GigBundle | null | undefined) {
  const members = useMemberMap();
  const { pick } = useI18n();
  return useMemo(() => {
    const out = new Map<string, string>();
    for (const s of bundle?.seats ?? []) out.set(s.id, seatName(s, members, pick));
    return out;
  }, [bundle, members, pick]);
}
