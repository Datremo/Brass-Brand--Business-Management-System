import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, HandCoins, MessageCircle, Pencil, Undo2, Wallet } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { AppHeader } from '@/components/AppHeader';
import { LedgerArt } from '@/components/Art';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, Segmented, Skeleton } from '@/components/ui/controls';
import { Field, Input, MoneyInput, Textarea } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { useBand, useGigList, useInstruments, useLedger, useMemberMap, useSettlements } from '@/data/hooks';
import { logCash, reverseCashEntry } from '@/data/repo';
import { MemberEditSheet } from '@/features/settings/MemberEditSheet';
import { useI18n, type StringKey } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { toneFor } from '@/lib/instrument-colors';
import {
  applyEntry, balanceOf, balanceState, emptyBalance, memberTimeline, possibleDuplicatePayouts, type Balance, type CashKind, type LedgerEntry,
  type PaymentMethod,
} from '@/lib/ledger';
import { formatRupees } from '@/lib/money';
import { inPeriod, seasonOf } from '@/lib/season';
import { cn, todayISO } from '@/lib/utils';
import { memberStatementText, shareText } from '@/lib/whatsapp';
import { BalancePill } from './PeopleList';

type Period = 'gig' | 'season' | 'all';

export function MemberLedger() {
  const { memberId } = useParams();
  const i18n = useI18n();
  const { t, pick, formatDate } = i18n;
  const navigate = useNavigate();
  const { state } = useAuth();
  const isAdmin = state.status === 'ready'; // one role: every signed-in account is an admin
  const members = useMemberMap();
  const instruments = useInstruments(true);
  const ledger = useLedger();
  const gigs = useGigList();
  const settlements = useSettlements();
  const band = useBand();
  const cash = useSheet<{ kind: CashKind }>('cash');
  const edit = useSheet<{ memberId: string }>('member-edit');
  const reverse = useSheet<{ entryId: string }>('reverse-entry');
  const [period, setPeriod] = useState<Period>('all');

  const member = memberId ? members?.get(memberId) : undefined;
  const entries = useMemo(() => (ledger ?? []).filter((e) => e.account === 'member' && e.member_id === memberId), [ledger, memberId]);
  const balance = useMemo(() => balanceOf(entries), [entries]);
  const gigDates = useMemo(() => new Map((gigs ?? []).map((g) => [g.gig.id, g.gig.gig_date])), [gigs]);
  const reversed = useMemo(() => new Set(entries.map((e) => e.reverses_txn_id).filter(Boolean) as string[]), [entries]);
  const dupes = useMemo(() => possibleDuplicatePayouts(entries), [entries]);

  const periodBalance: Balance = useMemo(() => {
    if (period === 'all') return balance;
    if (period === 'season') {
      const p = seasonOf(todayISO(), band?.season_start_month ?? 11);
      return entries.filter((e) => inPeriod(e.occurred_on, p)).reduce(applyEntry, emptyBalance());
    }
    const lastGig = entries.filter((e) => e.gig_id && e.txn_type === 'gig_credit').sort((a, b) => (a.occurred_on < b.occurred_on ? 1 : -1))[0]?.gig_id;
    return entries.filter((e) => e.gig_id === lastGig).reduce(applyEntry, emptyBalance());
  }, [period, balance, entries, band?.season_start_month]);

  const reliability = useMemo(() => {
    if (!settlements || !memberId) return null;
    const mine = settlements.lines.filter((l) => l.member_id === memberId && !l.is_flat_fee && l.attendance_den > 0);
    if (!mine.length) return null;
    const pct = Math.round((mine.reduce((a, l) => a + l.attendance_num / l.attendance_den, 0) / mine.length) * 100);
    return { pct, n: mine.length };
  }, [settlements, memberId]);

  if (!members || !ledger) {
    return (
      <>
        <AppHeader back="/team" title={<Skeleton className="h-5 w-32" />} />
        <div className="space-y-3 px-4 pt-4">
          <Skeleton className="h-36 rounded-[18px]" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      </>
    );
  }
  if (!member) {
    return (
      <>
        <AppHeader back="/team" title={t('ppl.title')} />
        <EmptyState art={<LedgerArt />} title={t('mb.notFound')} action={<Button block onClick={() => navigate('/team')}>{t('action.back')}</Button>} />
      </>
    );
  }

  const name = pick(member.display_name_mr, member.display_name_en);
  const inst = instruments?.find((i) => i.id === member.instrument_id);
  const canEdit = isAdmin || member.member_type === 'guest';
  const timeline = memberTimeline(entries);

  return (
    <>
      <AppHeader
        back="/team"
        title={<span className="deva">{name}</span>}
        subtitle={member.member_type === 'guest' ? t('rp.guest') : `${member.register_sr_no ?? ''} · ${inst ? pick(inst.name_mr, inst.name_en) : ''}`}
        right={
          canEdit ? (
            <button type="button" aria-label={t('action.edit')} onClick={() => edit.open({ memberId: member.id })} className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-primary-soft">
              <Pencil className="h-5 w-5" />
            </button>
          ) : undefined
        }
      />
      <main className="px-safe mx-auto max-w-[640px] pb-10 lg:max-w-[880px] lg:px-8">
        <Card className="mt-3 overflow-hidden">
          <div className={cn('h-1.5', toneFor(member.member_type === 'guest' ? 'guest' : inst?.color).dot)} />
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-muted">{t('mb.net')}</p>
                <p className={cn('num text-[34px] font-bold leading-tight tracking-[-0.02em]', balance.netPaise > 0 ? 'text-owed-fg' : balance.netPaise < 0 ? 'text-owes-fg' : 'text-ink')}>
                  {formatRupees(Math.abs(balance.netPaise))}
                </p>
              </div>
              <BalancePill netPaise={balance.netPaise} className="mt-1" />
            </div>
            <Segmented
              size="sm"
              className="mt-4"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'gig', label: t('mb.period.gig') },
                { value: 'season', label: t('mb.period.season') },
                { value: 'all', label: t('mb.period.all') },
              ]}
            />
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-[14px] bg-fill p-3">
                <dt className="text-[12.5px] text-muted">{t('mb.earned')}</dt>
                <dd className="num text-[18px] font-semibold">{formatRupees(periodBalance.earnedPaise)}</dd>
              </div>
              <div className="rounded-[14px] bg-fill p-3">
                <dt className="text-[12.5px] text-muted">{t('mb.paidAdv')}</dt>
                <dd className="num text-[18px] font-semibold">{formatRupees(periodBalance.paidPaise + periodBalance.advancesPaise - periodBalance.repaymentsPaise)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[13px] text-muted-strong">
              {t('mb.reliability')}: <span className="num font-semibold text-ink">{reliability ? t('mb.reliabilityValue', reliability) : t('mb.noGigs')}</span>
            </p>
          </div>
        </Card>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={() => cash.open({ kind: 'payout' })}>
            <Wallet className="h-5 w-5" />
            {t('mb.logPayout')}
          </Button>
          <Button variant="secondary" onClick={() => cash.open({ kind: 'advance' })}>
            <HandCoins className="h-5 w-5" />
            {t('mb.giveAdvance')}
          </Button>
          <Button variant="secondary" onClick={() => cash.open({ kind: 'repayment' })}>
            <ArrowDownLeft className="h-5 w-5" />
            {t('mb.repayment')}
          </Button>
          <Button
            variant="soft"
            onClick={() =>
              void shareText(
                memberStatementText({ bandName: band?.name_mr ?? '', memberName: member.display_name_mr, balance, entries, gigDates }),
                member.phone,
              )
            }
          >
            <MessageCircle className="h-5 w-5" />
            {t('mb.statement')}
          </Button>
        </div>

        {dupes.length ? (
          <p className="mt-3 flex items-start gap-2 rounded-[14px] bg-warning-bg px-3.5 py-2.5 text-[14px] text-warning-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {t('mb.duplicate')}
          </p>
        ) : null}

        <h2 className="px-1 pb-2 pt-6 text-[15px] font-semibold text-muted-strong">{t('mb.timeline')}</h2>
        {timeline.length === 0 ? (
          <p className="rounded-[16px] bg-card px-4 py-8 text-center text-[14px] text-muted">{t('mb.emptyTimeline')}</p>
        ) : (
          <Card className="divide-y divide-hairline overflow-hidden">
            {timeline.map((item) => {
              if (item.kind === 'gig_edit') {
                return (
                  <div key={`${item.gigId}-${item.settlementId}`} className="flex min-h-14 items-center gap-3 px-3.5 py-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-replaced-bg text-replaced-fg">
                      <Pencil className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{t('mb.gigEdited', { date: formatDate(gigDates.get(item.gigId) ?? item.occurredOn) })}</span>
                      <span className="block text-[12.5px] text-muted">{formatDate(item.occurredOn)}</span>
                    </span>
                    <span className={cn('num text-[15px] font-semibold', item.deltaPaise < 0 ? 'text-owes-fg' : 'text-owed-fg')}>{formatRupees(item.deltaPaise, { sign: true })}</span>
                  </div>
                );
              }
              const e = item.entry;
              const canReverse = isAdmin && ['payout', 'advance', 'repayment'].includes(e.txn_type) && !reversed.has(e.id);
              return <EntryRow key={e.id} e={e} gigDate={e.gig_id ? gigDates.get(e.gig_id) : undefined} isReversed={reversed.has(e.id)} onReverse={canReverse ? () => reverse.open({ entryId: e.id }) : undefined} />;
            })}
          </Card>
        )}
      </main>
      <CashSheet memberId={member.id} memberName={name} balance={balance} />
      <ReverseSheet />
      <MemberEditSheet />
    </>
  );
}

function EntryRow({ e, gigDate, isReversed, onReverse }: { e: LedgerEntry; gigDate?: string; isReversed: boolean; onReverse?: () => void }) {
  const { t, formatDate } = useI18n();
  const positive = e.amount_paise > 0;
  return (
    <div className="flex min-h-14 items-center gap-3 px-3.5 py-2">
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', positive ? 'bg-owed-bg text-owed-fg' : 'bg-owes-bg text-owes-fg')}>
        {positive ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[15px] font-medium', isReversed && 'text-muted line-through')}>
          {t(`txn.${e.txn_type}` as StringKey, { date: gigDate ? formatDate(gigDate) : '' })}
          {e.method ? <span className="font-normal text-muted"> · {t(e.method === 'upi' ? 'po.upi' : 'po.cash')}</span> : null}
        </span>
        <span className="block break-words leading-snug text-[12.5px] text-muted">
          {formatDate(e.occurred_on)}
          {e.note ? ` · ${e.note}` : ''}
          {e.created_by_email ? ` · ${t('mb.by', { who: e.created_by_email.split('@')[0]! })}` : ''}
        </span>
      </span>
      <span className="num text-[15px] font-semibold">{formatRupees(e.amount_paise, { sign: true })}</span>
      {onReverse ? (
        <button type="button" onClick={onReverse} aria-label={t('mb.reverse')} className="-mr-1.5 flex h-11 w-9 items-center justify-center text-muted active:text-danger">
          <Undo2 className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

function CashSheet({ memberId, memberName, balance }: { memberId: string; memberName: string; balance: Balance }) {
  const sheet = useSheet<{ kind: CashKind }>('cash');
  const { t } = useI18n();
  const toast = useToast();
  const [kind, setKind] = useState<CashKind>('payout');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sheet.isOpen) return;
    const k = sheet.data?.kind ?? 'payout';
    setKind(k);
    setAmount(k === 'payout' && balance.netPaise > 0 ? balance.netPaise : k === 'repayment' && balance.netPaise < 0 ? -balance.netPaise : 0);
    setMethod('cash');
    setDate(todayISO());
    setNote('');
  }, [sheet.isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const after = balance.netPaise + (amount > 0 ? (kind === 'repayment' ? amount : -amount) : 0);
  const afterState = balanceState(after);
  const afterLabel =
    afterState === 'band_owes' ? t('ppl.bandOwes', { amt: formatRupees(after) }) : afterState === 'owes_band' ? t('ppl.owesBand', { amt: formatRupees(-after) }) : t('ppl.settled');
  const overpay = kind === 'payout' && amount > Math.max(0, balance.netPaise) ? amount - Math.max(0, balance.netPaise) : 0;
  const title = kind === 'payout' ? t('po.payout') : kind === 'advance' ? t('po.advance') : t('po.repayment');

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={title}
      description={memberName}
      footer={
        <Button
          block
          size="lg"
          disabled={busy || amount <= 0 || !date}
          onClick={async () => {
            setBusy(true);
            try {
              await logCash({ memberId, kind, amountPaise: amount, method, occurredOn: date, note: note || null });
              tick(15);
              toast.show(t('po.saved'), { tone: 'success' });
              sheet.close();
            } catch (e) {
              toast.show(t(errorKey(e)), { tone: 'error' });
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('po.save')} · <span className="num">{formatRupees(amount)}</span>
        </Button>
      }
    >
      <div className="space-y-5">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'payout', label: t('txn.payout') },
            { value: 'advance', label: t('txn.advance') },
            { value: 'repayment', label: t('txn.repayment') },
          ]}
        />
        <Field label={t('po.amount')}>{(id) => <MoneyInput id={id} valuePaise={amount} onChangePaise={setAmount} className="h-14 text-[22px]" />}</Field>
        {kind === 'payout' && balance.netPaise > 0 && amount !== balance.netPaise ? (
          <button type="button" onClick={() => setAmount(balance.netPaise)} className="num -mt-2 h-10 rounded-full bg-owed-bg px-3.5 text-[14px] font-semibold text-owed-fg">
            {t('po.full', { amt: formatRupees(balance.netPaise) })}
          </button>
        ) : null}
        {overpay > 0 ? (
          <p className="flex items-start gap-2 rounded-[14px] bg-warning-bg px-3.5 py-2.5 text-[14px] text-warning-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {t('po.overpay', { amt: formatRupees(overpay) })}
          </p>
        ) : null}
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('po.method')}</p>
          <Segmented
            value={method}
            onChange={setMethod}
            options={[
              { value: 'cash', label: t('po.cash') },
              { value: 'upi', label: t('po.upi') },
            ]}
          />
        </div>
        <Field label={t('po.date')}>{(id) => <Input id={id} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label={t('po.note')} hint={t('common.optional')}>{(id) => <Input id={id} className="deva" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <p className="num rounded-[14px] bg-fill px-3.5 py-3 text-[14px] text-muted-strong">{t('po.after', { state: afterLabel })}</p>
      </div>
    </Sheet>
  );
}

function ReverseSheet() {
  const sheet = useSheet<{ entryId: string }>('reverse-entry');
  const { t } = useI18n();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (sheet.isOpen) setNote('');
  }, [sheet.isOpen]);
  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      title={t('mb.reverse')}
      footer={
        <Button
          block
          variant="danger"
          disabled={busy || note.trim().length < 3}
          onClick={async () => {
            if (!sheet.data) return;
            setBusy(true);
            try {
              await reverseCashEntry(sheet.data.entryId, note);
              toast.show(t('mb.reversed'), { tone: 'success' });
              sheet.close();
            } catch (e) {
              toast.show(t(errorKey(e)), { tone: 'error' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Undo2 className="h-5 w-5" />
          {t('mb.reverse')}
        </Button>
      }
    >
      <Field label={t('ro.reason')}>{(id) => <Textarea id={id} className="deva" autoFocus value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
    </Sheet>
  );
}
