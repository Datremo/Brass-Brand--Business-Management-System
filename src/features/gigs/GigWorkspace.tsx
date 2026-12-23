import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Ban, CheckCheck, ChevronDown, House, Lock, LockOpen, MoreVertical, Pencil, Share2, Trash2, UserPlus, Wallet } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { Cord } from '@/components/March';
import { AppHeader } from '@/components/AppHeader';
import { DrumArt } from '@/components/Art';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, Pill, Skeleton } from '@/components/ui/controls';
import { useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { isLocked, markProgress, type GigBundle } from '@/data/gig-model';
import { useCeremonies, useGigBundle, useInstruments, useMemberMap } from '@/data/hooks';
import { deleteDraftGig, setBandAmounts, setPercents, setSeatAmount, type PercentMark } from '@/data/repo';
import type { Assignment } from '@/data/types';
import { ShareSheet } from '@/features/export/ShareSheet';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { toneFor, type Tone } from '@/lib/instrument-colors';
import { formatRupees } from '@/lib/money';
import { Rolling } from '@/components/Rolling';
import { BP_FULL, formatPercent, PERCENT_STEPS, type PayrollLine, type PayrollResult } from '@/lib/payroll';
import { cn } from '@/lib/utils';
import { ceremonyLabel, gigHeadline, gigStatus, gigSubline, seatName } from './gig-ui';
import { AddLineupSheet, CancelGigSheet, DetailsSheet, GuestSheet, ReopenSheet, ReplacementSheet, SeatActionsSheet, type SeatActionData } from './GigSheets';
import { bandLines, FinalizeSheet, MoneyBoxSheet } from './MoneyBox';
import { AmountBox, AmountModeCard, BAND_FIELD, DifferenceLine } from './ManualAmounts';
import { SettleAllSheet, SettleCard } from './SettleAll';

export function GigWorkspace() {
  const { gigId } = useParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { bundle, payroll } = useGigBundle(gigId);

  if (bundle === undefined) {
    return (
      <>
        <AppHeader back="/" title={<Skeleton className="h-5 w-40" />} />
        <div className="space-y-3 px-4 pt-4">
          <Skeleton className="h-20 rounded-[18px]" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      </>
    );
  }
  if (bundle === null || bundle.gig.deleted_at) {
    return (
      <>
        <AppHeader back="/" title={t('gigs.title')} />
        <EmptyState art={<DrumArt />} title={t('ws.notFound')} body={t('ws.notFoundBody')} action={<Button block onClick={() => navigate('/')}>{t('action.back')}</Button>} />
      </>
    );
  }
  return <Workspace bundle={bundle} payroll={payroll} />;
}

function Workspace({ bundle, payroll }: { bundle: GigBundle; payroll: PayrollResult | null }) {
  const i18n = useI18n();
  const { t, pick, formatDate } = i18n;
  const toast = useToast();
  const navigate = useNavigate();
  const { state } = useAuth();
  const isAdmin = state.status === 'ready'; // one role: every signed-in account is an admin
  const members = useMemberMap();
  const instruments = useInstruments(true);
  const ceremonies = useCeremonies(true);
  const { gig, seats } = bundle;
  const locked = isLocked(gig);

  const sheets = {
    actions: useSheet<SeatActionData>('seat-actions'),
    money: useSheet('money'),
    finalize: useSheet('finalize'),
    share: useSheet('share'),
    details: useSheet('details'),
    lineup: useSheet('add-lineup'),
    reopen: useSheet('reopen'),
    cancel: useSheet('cancel-gig'),
    settle: useSheet('settle'),
  };

  // Arrived from Payments ("Settle all"): open the panel once per visit.
  const [params] = useSearchParams();
  const wantSettle = params.get('settle') === '1' && gig.status === 'finalized';
  const settleOpened = useRef(false);
  useEffect(() => {
    if (!wantSettle || settleOpened.current) return;
    settleOpened.current = true;
    sheets.settle.open();
  }, [wantSettle]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo(() => new Map((payroll?.lines ?? []).map((l) => [l.seatId, l])), [payroll]);
  const progress = markProgress(seats);
  const [expanded, setExpanded] = useState(false);

  // Group: top-level seats by instrument (guests last); replacements render under their original.
  const groups = useMemo(() => {
    const top = seats.filter((s) => !s.replaces_assignment_id || !seats.some((x) => x.id === s.replaces_assignment_id));
    const isGuest = (s: Assignment) => members?.get(s.member_id)?.member_type === 'guest';
    const instOrder = new Map((instruments ?? []).map((i, idx) => [i.id, idx]));
    const map = new Map<string, Assignment[]>();
    for (const s of top) {
      const k = isGuest(s) ? '__guest' : (s.instrument_id ?? '__custom');
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === '__guest' ? 1 : b === '__guest' ? -1 : (instOrder.get(a) ?? 99) - (instOrder.get(b) ?? 99)))
      .map(([k, list]) => {
        const inst = instruments?.find((i) => i.id === k);
        return {
          key: k,
          label: k === '__guest' ? t('inst.guests') : inst ? pick(inst.name_mr, inst.name_en) : t('inst.custom'),
          tone: toneFor(k === '__guest' ? 'guest' : (inst?.color ?? 'custom')),
          seats: list,
        };
      });
  }, [seats, members, instruments, t, pick]);

  const childrenOf = (id: string) => seats.filter((s) => s.replaces_assignment_id === id);
  const subtree = (s: Assignment): Assignment[] => [s, ...childrenOf(s.id).flatMap(subtree)];
  const names = (s: Assignment) => seatName(s, members, pick);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    }
  };

  const setOne = (seat: Assignment, bp: number) => {
    tick(8);
    void run(async () => void (await setPercents(gig.id, [{ seatId: seat.id, bp }])));
  };

  /** "All 100%": every not-yet-marked musician in the list gets 100%, with Undo. */
  const fillAll = (list: Assignment[]) => {
    const marks: PercentMark[] = list.filter((s) => s.direct_percent_bp == null).map((s) => ({ seatId: s.id, bp: BP_FULL }));
    if (!marks.length || locked) return;
    tick(15);
    void run(async () => {
      const prev = await setPercents(gig.id, marks);
      toast.show(t('att.setAll', { n: marks.length }), { actionLabel: t('action.undo'), onAction: () => void run(async () => void (await setPercents(gig.id, prev))) });
    });
  };

  const st = gigStatus(gig, t, { done: progress.done ? 1 : 0, total: 1 });
  const hasMoney = (payroll?.inflowPaise ?? 0) > 0;
  const manual = !!payroll?.manual;
  const typing = manual && !locked; // amount boxes instead of plain amounts
  const showAmounts = hasMoney || manual;
  const diff = payroll?.differencePaise ?? 0;

  const cta = locked
    ? { label: t('ws.shareSheet'), icon: <Share2 className="h-5 w-5" />, onClick: () => sheets.share.open() }
    : !hasMoney
      ? { label: t('ws.moneyBox'), icon: <Wallet className="h-5 w-5" />, onClick: () => sheets.money.open() }
      : { label: t('ws.review'), icon: <CheckCheck className="h-5 w-5" />, onClick: () => sheets.finalize.open() };

  const route = gigHeadline(gig);
  const sub = gigSubline(gig);
  const cer = ceremonyLabel(gig, ceremonies, i18n);
  const programs = cer ? cer.split(/\s*,\s*/).filter(Boolean) : [];

  const actions = (
    <div className="grid grid-cols-2 gap-2">
      {!locked ? (
        <>
          <HeaderAction icon={<Pencil className="h-4 w-4" />} label={t('ws.details')} onClick={() => sheets.details.open()} />
          <HeaderAction icon={<UserPlus className="h-4 w-4" />} label={t('ws.addMusicians')} onClick={() => sheets.lineup.open()} />
        </>
      ) : null}
      <HeaderAction icon={<Wallet className="h-4 w-4" />} label={t('ws.moneyBox')} onClick={() => sheets.money.open()} />
      <HeaderAction icon={<Share2 className="h-4 w-4" />} label={t('ws.shareSheet')} onClick={() => sheets.share.open()} />
      {gig.status === 'finalized' && isAdmin ? <HeaderAction icon={<LockOpen className="h-4 w-4" />} label={t('ws.reopen')} onClick={() => sheets.reopen.open()} /> : null}
      {gig.status !== 'cancelled' ? (
        gig.revision === 0 && gig.status === 'draft' ? (
          <HeaderAction
            danger
            icon={<Trash2 className="h-4 w-4" />}
            label={t('ws.deleteDraft')}
            onClick={() =>
              void run(async () => {
                await deleteDraftGig(gig.id);
                toast.show(t('ws.deleted'));
                window.history.back();
              })
            }
          />
        ) : isAdmin ? (
          <HeaderAction danger icon={<Ban className="h-4 w-4" />} label={t('ws.cancelGig')} onClick={() => sheets.cancel.open()} />
        ) : null
      ) : null}
    </div>
  );

  return (
    <>
      <AppHeader
        back="/"
        title={formatDate(gig.gig_date, { weekday: 'short', day: 'numeric', month: 'short' })}
        subtitle={<span className="deva">{route ?? t('gigs.noRoute')}</span>}
        right={
          <button type="button" aria-label={t('ws.shareSheet')} onClick={() => sheets.share.open()} className="flex h-11 w-11 items-center justify-center rounded-full text-primary hover:bg-primary-soft">
            <Share2 className="h-5 w-5" />
          </button>
        }
      />

      <main className="px-safe mx-auto max-w-[640px] pb-[calc(env(safe-area-inset-bottom)+120px)] lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6 lg:px-8 lg:pb-10 2xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {/* Order header: collapsible on phones, always open on computers */}
          <Card className="mt-2.5 overflow-hidden lg:mt-6">
            <button type="button" onClick={() => setExpanded((e) => !e)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left lg:pointer-events-none lg:p-5" aria-expanded={expanded}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={st.tone}>{st.label}</Pill>
                  <span className="text-[13px] text-muted">{t('gigs.musicians', { n: seats.length })}</span>
                </div>
                {sub ? <p className="deva mt-1.5 break-words text-[15px] font-medium leading-snug lg:text-[17px]">{sub}</p> : null}
                {programs.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t('ws.programs')}>
                    {programs.map((c) => (
                      <span key={c} className="deva rounded-full bg-fill px-2.5 py-0.5 text-[12.5px] font-medium text-muted-strong">
                        {c}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
              <motion.span animate={{ rotate: expanded ? 180 : 0 }} className="text-muted lg:hidden">
                <ChevronDown className="h-5 w-5" />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {expanded ? (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 40 }} className="overflow-hidden lg:hidden">
                  <div className="border-t border-hairline p-3">{actions}</div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </Card>

          {gig.status === 'finalized' ? (
            <>
              <div className="mt-2 flex items-center gap-2.5 rounded-[16px] border border-hairline bg-card px-3.5 py-2 text-ink lg:mt-3 lg:px-4 lg:py-3">
                <Lock className="h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold leading-snug">{t('ws.locked')}</p>
                  <p className="hidden text-[12.5px] leading-snug text-muted sm:block">{t('ws.lockedBody', { n: gig.revision })}</p>
                </div>
                {isAdmin ? (
                  <Button size="sm" variant="secondary" onClick={() => sheets.reopen.open()}>
                    {t('ws.reopen')}
                  </Button>
                ) : null}
              </div>
              <SettleCard bundle={bundle} />
              <div className="mt-3 grid grid-cols-2 gap-2 lg:hidden">
                <Button variant="secondary" onClick={() => sheets.share.open()}>
                  <Share2 className="h-4 w-4" />
                  {t('ws.shareSheet')}
                </Button>
                <Button variant="secondary" onClick={() => navigate('/')}>
                  <House className="h-4 w-4" />
                  {t('nav.home')}
                </Button>
              </div>
            </>
          ) : null}
          {gig.status === 'cancelled' ? (
            <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-cancelled-bg px-4 py-3 text-cancelled-fg">
              <Ban className="h-5 w-5" />
              <p className="text-[15px] font-semibold">{t('ws.cancelledGig')}</p>
            </div>
          ) : null}

          {!locked && seats.length > 0 ? <AmountModeCard bundle={bundle} payroll={payroll} /> : null}

          {/* Sticky roll-call bar */}
          {!locked && seats.length > 0 ? (
            <div className="glass-thin sticky top-[calc(env(safe-area-inset-top)+63px)] z-20 -mx-4 mt-3 flex items-center gap-4 border-b border-hairline px-4 py-2 lg:top-3 lg:mx-0 lg:rounded-[18px] lg:border lg:px-4">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-ink">{t('att.percentTitle')}</p>
                <p className="num text-[12.5px] text-muted">{t('att.markedCount', { done: progress.marked, total: progress.total })}</p>
                <Cord value={progress.total ? progress.marked / progress.total : 0} className="mb-1 mt-2 max-w-[420px]" />
              </div>
              <button
                type="button"
                onClick={() => fillAll(seats)}
                disabled={progress.done}
                className="flex h-10 items-center gap-1.5 rounded-full bg-present-bg px-3.5 text-[14px] font-semibold text-present-fg active:scale-[0.97] disabled:opacity-40"
              >
                <CheckCheck className="h-4 w-4" />
                {t('att.all100')}
              </button>
            </div>
          ) : null}

          {seats.length === 0 ? (
            <EmptyState
              art={<DrumArt />}
              title={t('ws.noSeats')}
              body={t('ws.noSeatsBody')}
              action={
                !locked ? (
                  <Button block onClick={() => sheets.lineup.open()}>
                    <UserPlus className="h-5 w-5" />
                    {t('ws.addMusicians')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3 pt-2.5 lg:space-y-5 lg:pt-4">
              {groups.map((g) => {
                const all = g.seats.flatMap(subtree);
                const open = all.filter((s) => s.direct_percent_bp == null).length;
                return (
                  <section key={g.key}>
                    <h3 className={cn('flex items-center gap-2 px-1 pb-1.5 text-[13px] font-bold lg:text-[14px]', g.tone.text)}>
                      <span className={cn('h-2.5 w-2.5 rounded-full', g.tone.dot)} />
                      {g.label}
                      <span className="num font-medium text-muted">{all.length}</span>
                      {!locked && open > 0 ? (
                        <button type="button" onClick={() => fillAll(all)} className="ml-auto flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-semibold text-present-fg hover:bg-present-bg active:bg-present-bg">
                          <CheckCheck className="h-3.5 w-3.5" />
                          {t('att.all100')}
                        </button>
                      ) : null}
                    </h3>
                    <Card className="divide-y divide-hairline overflow-hidden">
                      {g.seats.map((s) => (
                        <SeatTree
                          key={s.id}
                          seat={s}
                          depth={0}
                          childrenOf={childrenOf}
                          render={(seat, depth) => (
                            <SeatRow
                              seat={seat}
                              depth={depth}
                              tone={g.tone}
                              name={names(seat)}
                              replacedBy={childrenOf(seat.id).map(names)}
                              line={lines.get(seat.id)}
                              showAmount={showAmounts}
                              onAmount={typing ? (p) => void run(() => setSeatAmount(gig.id, seat.id, p)) : undefined}
                              over={diff > 0}
                              locked={locked}
                              onMore={() => sheets.actions.open({ seatId: seat.id })}
                              onSet={(bp) => setOne(seat, bp)}
                              t={t}
                            />
                          )}
                        />
                      ))}
                    </Card>
                  </section>
                );
              })}

              {/* Band 1 and Band 2: compulsory full shares; बँड फंड: leftovers */}
              <section>
                <h3 className="flex items-center gap-2 px-1 pb-1.5 text-[13px] font-bold text-band lg:text-[14px]">
                  <span className="h-2.5 w-2.5 rounded-full bg-band" />
                  {t('band.section')}
                </h3>
                <Card className="divide-y divide-hairline overflow-hidden">
                  {payroll
                    ? bandLines(payroll, t).map((b) => (
                        <div key={b.key} className="flex min-h-14 items-center gap-3 px-3.5 py-2 lg:px-5">
                          <span className="num w-6 text-[13px] text-muted">{b.row ?? ''}</span>
                          <span className="min-w-0 flex-1">
                            <span className="deva block text-[15px] font-semibold text-band">{b.label}</span>
                            <span className="block text-[12.5px] text-muted">{b.hint}</span>
                          </span>
                          {typing ? (
                            <AmountBox
                              valuePaise={b.amount}
                              typed={b.typed}
                              invalid={diff > 0 && b.typed}
                              label={t('man.amountFor', { name: b.label })}
                              onCommit={(p) => void run(() => setBandAmounts(gig.id, { [BAND_FIELD[b.key]!]: p }))}
                            />
                          ) : (
                            <span className="num text-[15px] font-semibold">{showAmounts ? formatRupees(b.amount) : '—'}</span>
                          )}
                        </div>
                      ))
                    : null}
                </Card>
              </section>
            </div>
          )}
        </div>

        {/* Computers: payout panel beside the roll call */}
        <aside className="hidden lg:sticky lg:top-6 lg:mt-6 lg:block">
          <div className="overflow-hidden rounded-[22px] border border-hairline bg-card shadow-[var(--shadow-card)]">
            <div className="velvet px-5 pb-5 pt-4 text-white">
              <p className="text-[12.5px] font-medium text-white/65">{t('ws.net')}</p>
              <p className="font-display text-[44px] font-bold leading-[1.1] text-[#f0c873]">{hasMoney && payroll ? <Rolling paise={Math.max(0, payroll.netPoolPaise)} /> : '—'}</p>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/15 pt-3">
                <div>
                  <p className="text-[11.5px] text-white/60">{t('ws.perShare')}</p>
                  <p className="num text-[17px] font-semibold">{hasMoney && payroll ? <Rolling paise={payroll.perFullSharePaise} /> : '—'}</p>
                </div>
                <div>
                  <p className="text-[11.5px] text-white/60">{t('ws.activeShares')}</p>
                  <p className="num text-[17px] font-semibold">{payroll ? (payroll.activeShareMilli / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—'}</p>
                </div>
              </div>
            </div>
            <dl className="space-y-2 px-5 py-4 text-[14px]">
              <PanelRow label={t('sum.musicians')} value={showAmounts && payroll ? formatRupees(payroll.memberPayoutsPaise) : '—'} />
              {payroll
                ? bandLines(payroll, t).map((b) => <PanelRow key={b.key} label={b.label} value={showAmounts ? formatRupees(b.amount) : '—'} band />)
                : null}
              {manual && payroll ? <DifferenceLine payroll={payroll} className="border-t border-hairline pt-2.5" /> : null}
              <div className="flex items-center justify-between border-t border-hairline pt-2.5 text-[13px] text-muted">
                <span>{t('att.markedCount', { done: progress.marked, total: progress.total })}</span>
                <span className="num font-semibold text-ink">{Math.round((progress.marked / Math.max(1, progress.total)) * 100)}%</span>
              </div>
            </dl>
            <div className="space-y-3 px-5 pb-5">
              <Button size="lg" block onClick={cta.onClick}>
                {cta.icon}
                {cta.label}
              </Button>
              {actions}
            </div>
          </div>
        </aside>
      </main>

      {/* Phones: sticky thumb bar */}
      <div className="pb-safe-2 fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-card print-hidden lg:hidden">
        <div className="px-safe mx-auto flex max-w-[640px] items-center gap-3 py-2.5">
          <button type="button" onClick={() => sheets.money.open()} className="flex min-w-0 flex-1 items-center gap-4 text-left">
            {manual ? null : (
              <span>
                <span className="block text-[11.5px] font-medium text-muted">{t('ws.activeShares')}</span>
                <span className="num block text-[17px] font-bold">{payroll ? (payroll.activeShareMilli / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—'}</span>
              </span>
            )}
            {manual ? (
              <span className="min-w-0">
                <span className="block truncate text-[11.5px] font-medium text-muted">{diff > 0 ? t('man.barOver') : t('man.barLeft')}</span>
                <span className={cn('num block text-[17px] font-bold', diff > 0 ? 'text-danger' : diff < 0 ? 'text-warning-fg' : 'text-present-fg')}>{formatRupees(Math.abs(diff))}</span>
              </span>
            ) : (
              <span className="min-w-0">
                <span className="block truncate text-[11.5px] font-medium text-muted">{t('ws.perShare')}</span>
                <span className="num block text-[17px] font-bold text-primary">{payroll && hasMoney ? <Rolling paise={payroll.perFullSharePaise} /> : '—'}</span>
              </span>
            )}
          </button>
          <Button size="lg" onClick={cta.onClick} className="shrink-0 px-4">
            {cta.label}
            {cta.icon}
          </Button>
        </div>
      </div>

      <SeatActionsSheet bundle={bundle} />
      <ReplacementSheet bundle={bundle} />
      <GuestSheet bundle={bundle} />
      <AddLineupSheet bundle={bundle} />
      <DetailsSheet bundle={bundle} />
      <ReopenSheet gigId={gig.id} />
      <CancelGigSheet gigId={gig.id} />
      <MoneyBoxSheet bundle={bundle} />
      <FinalizeSheet bundle={bundle} payroll={payroll} />
      <ShareSheet bundle={bundle} payroll={payroll} />
      <SettleAllSheet bundle={bundle} />
    </>
  );
}

function PanelRow({ label, value, band }: { label: string; value: string; band?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className={cn('deva', band ? 'font-semibold text-band' : 'text-muted-strong')}>{label}</dt>
      <dd className="num font-semibold text-ink">{value}</dd>
    </div>
  );
}

function HeaderAction({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex h-12 items-center gap-2 rounded-[12px] bg-fill px-3 text-left text-[14px] font-medium hover:bg-fill/70 active:scale-[0.98]', danger ? 'text-danger' : 'text-ink')}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

function SeatTree({
  seat,
  depth,
  childrenOf,
  render,
}: {
  seat: Assignment;
  depth: number;
  childrenOf: (id: string) => Assignment[];
  render: (s: Assignment, depth: number) => React.ReactNode;
}) {
  return (
    <>
      {render(seat, depth)}
      {childrenOf(seat.id).map((c) => (
        <SeatTree key={c.id} seat={c} depth={depth + 1} childrenOf={childrenOf} render={render} />
      ))}
    </>
  );
}

function SeatRow({
  seat,
  depth,
  tone,
  name,
  replacedBy,
  line,
  showAmount,
  locked,
  onMore,
  onSet,
  onAmount,
  over,
  t,
}: {
  seat: Assignment;
  depth: number;
  tone: Tone;
  name: string;
  replacedBy: string[];
  line: PayrollLine | undefined;
  showAmount: boolean;
  locked: boolean;
  onMore: () => void;
  onSet: (bp: number) => void;
  /** manual mode: save the typed amount (null = calculated again) */
  onAmount?: (paise: number | null) => void;
  /** the typed amounts add up to more than there is to share */
  over: boolean;
  t: ReturnType<typeof useI18n>['t'];
}) {
  const bp = seat.direct_percent_bp;
  if (locked) {
    return (
      <div className={cn('relative flex min-h-[44px] items-center gap-2.5 py-1 pl-3.5 pr-3.5 lg:min-h-[52px] lg:py-2 lg:pr-4 lg:pl-5', depth > 0 && 'bg-replaced-bg/35')} style={{ paddingLeft: depth ? 14 + depth * 16 : undefined }}>
        <span className={cn('absolute bottom-0 left-0 top-0 w-[3px]', depth > 0 ? 'bg-replaced-fg/50' : tone.dot)} aria-hidden />
        <span className="num w-6 shrink-0 text-[13px] text-muted">{seat.sr_no}</span>
        <div className="min-w-0 flex-1">
          <p className="deva break-words text-[15px] font-medium leading-snug lg:text-[16px]">{name}</p>
          {replacedBy.length ? <p className="text-[12.5px] leading-snug text-replaced-fg">{t('att.replacedBy', { name: replacedBy.join(', ') })}</p> : null}
        </div>
        <span className={cn('num w-10 shrink-0 text-right text-[13.5px] font-semibold lg:w-12', bp === BP_FULL ? 'text-present-fg' : 'text-muted-strong')}>{bp != null ? formatPercent(bp) : '—'}</span>
        <span className="num w-[62px] shrink-0 text-right text-[15px] lg:w-[84px] font-semibold text-ink">{showAmount && line ? formatRupees(line.amountPaise) : '—'}</span>
      </div>
    );
  }
  return (
    <div className={cn('relative lg:flex lg:items-center lg:gap-4 lg:pr-3', depth > 0 && 'bg-replaced-bg/35')}>
      <span className={cn('absolute bottom-0 left-0 top-0 w-[3px]', depth > 0 ? 'bg-replaced-fg/50' : tone.dot)} aria-hidden />
      <div className="flex min-h-[46px] items-center gap-2.5 pb-1 pt-1.5 pl-3.5 pr-1.5 lg:min-h-[56px] lg:py-2 lg:min-w-0 lg:flex-1 lg:pl-5" style={{ paddingLeft: depth ? 14 + depth * 16 : undefined }}>
        <span className="num w-6 shrink-0 text-[13px] text-muted">{seat.sr_no}</span>
        <div className="min-w-0 flex-1">
          <p className="deva break-words text-[15px] font-medium leading-snug lg:text-[16px]">{name}</p>
          <p className="num flex flex-wrap items-center gap-x-1.5 text-[12.5px] leading-snug text-muted">
            {replacedBy.length ? <span className="text-replaced-fg">{t('att.replacedBy', { name: replacedBy.join(', ') })}</span> : null}
            {!onAmount && showAmount && line && (bp != null || line.typed) ? (
              <span className="font-semibold text-ink">
                {formatRupees(line.amountPaise)}
              </span>
            ) : null}
            {onAmount && line?.typed ? <span>{t('man.calc', { amt: formatRupees(line.autoPaise) })}</span> : null}
          </p>
        </div>
        {onAmount && line ? <AmountBox valuePaise={line.amountPaise} typed={line.typed} invalid={over && line.typed} label={t('man.amountFor', { name })} onCommit={onAmount} /> : null}
        {!locked ? (
          <button type="button" onClick={onMore} aria-label={t('ra.title')} className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-fill active:bg-fill lg:order-last">
            <MoreVertical className="h-5 w-5" />
          </button>
        ) : null}
      </div>
      <div className="flex gap-1.5 pb-2 pl-3.5 pr-3 lg:w-[236px] lg:shrink-0 2xl:w-[330px] lg:py-2 lg:pl-0 lg:pr-0">
        {PERCENT_STEPS.map((step) => {
          const on = bp === step;
          return (
            <button
              key={step}
              type="button"
              disabled={locked}
              aria-pressed={on}
              onClick={() => onSet(step)}
              className={cn(
                'num h-11 flex-1 rounded-[12px] border text-[14px] font-semibold transition-colors disabled:cursor-default lg:h-10',
                on
                  ? step === 0
                    ? 'border-absent-fg/20 bg-absent-bg text-absent-fg'
                    : 'border-present-fg/20 bg-present-bg text-present-fg'
                  : cn('border-hairline-strong bg-card text-muted-strong', !locked && 'hover:border-primary/30 hover:text-ink', locked && 'opacity-50'),
              )}
            >
              {step / 100}
            </button>
          );
        })}
      </div>
    </div>
  );
}
