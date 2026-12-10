import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight, Ban, CheckCheck, House, ChevronDown, ListOrdered, Lock, LockOpen, MoreVertical, Pencil, Share2, Trash2, UserPlus, Wallet,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { AppHeader } from '@/components/AppHeader';
import { DrumArt } from '@/components/Art';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, Pill, Segmented, Skeleton } from '@/components/ui/controls';
import { useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { currentAttendance, isLocked, sessionProgress, statusOf, type GigBundle } from '@/data/gig-model';
import { useCeremonies, useGigBundle, useInstruments, useMemberMap } from '@/data/hooks';
import { addSession, deleteDraftGig, markAttendance, updateGig, updateSeat, type Mark } from '@/data/repo';
import type { AttendanceStatus, Assignment } from '@/data/types';
import { ShareSheet } from '@/features/export/ShareSheet';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { tick } from '@/lib/haptics';
import { toneFor, type Tone } from '@/lib/instrument-colors';
import { formatRupees } from '@/lib/money';
import { formatAttendance, type PayrollLine, type PayrollResult } from '@/lib/payroll';
import { SESSION_PRESETS } from '@/lib/roster-seed';
import { cn } from '@/lib/utils';
import { ceremonyLabel, gigHeadline, gigStatus, gigSubline, seatName } from './gig-ui';
import {
  AddLineupSheet, CancelGigSheet, DetailsSheet, FeeSheet, GuestSheet, LockSheet, ReopenSheet, ReplacementSheet, SeatActionsSheet,
  SessionsSheet, type SeatActionData,
} from './GigSheets';
import { FinalizeSheet, MoneyBoxSheet } from './MoneyBox';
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

const STATUS_TONE: Record<AttendanceStatus, string> = {
  present: 'bg-present-bg text-present-fg border-present-fg/15',
  absent: 'bg-absent-bg text-absent-fg border-absent-fg/15',
  cancelled: 'bg-cancelled-bg text-cancelled-fg border-cancelled-fg/15',
  unmarked: 'bg-card text-muted border-hairline-strong border-dashed',
};

const NEXT: Partial<Record<AttendanceStatus, AttendanceStatus>> = { unmarked: 'present', present: 'absent', absent: 'present' };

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
  const { gig, sessions, seats } = bundle;
  const locked = isLocked(gig);
  const direct = gig.attendance_mode === 'direct';

  const sheets = {
    actions: useSheet<SeatActionData>('seat-actions'),
    money: useSheet('money'),
    finalize: useSheet('finalize'),
    share: useSheet('share'),
    sessions: useSheet('sessions'),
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

  const cells = useMemo(() => currentAttendance(bundle.logs), [bundle.logs]);
  const progress = useMemo(() => sessionProgress(bundle), [bundle]);
  const lines = useMemo(() => new Map((payroll?.lines ?? []).map((l) => [l.seatId, l])), [payroll]);

  const [sid, setSid] = useState<string | null>(null);
  useEffect(() => {
    if (sid && sessions.some((s) => s.id === sid)) return;
    const firstOpen = sessions.find((s) => (progress.get(s.id)?.marked ?? 0) < seats.length);
    setSid((firstOpen ?? sessions[0])?.id ?? null);
  }, [sessions, sid, progress, seats.length]);

  const [expanded, setExpanded] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);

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
  const names = (s: Assignment) => seatName(s, members, pick);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    }
  };

  const mark = (seat: Assignment) => {
    if (!sid || locked) return;
    const cur = statusOf(cells, sid, seat.id);
    const next = NEXT[cur];
    if (!next) {
      sheets.actions.open({ seatId: seat.id, sessionId: sid });
      return;
    }
    tick(10);
    void run(async () => {
      await markAttendance(gig.id, [{ sessionId: sid, seatId: seat.id, status: next }]);
    });
  };

  const markAll = () => {
    if (!sid) return;
    const marks: Mark[] = seats.filter((s) => statusOf(cells, sid, s.id) === 'unmarked').map((s) => ({ sessionId: sid, seatId: s.id, status: 'present' }));
    if (!marks.length) return;
    tick(15);
    void run(async () => {
      const prev = await markAttendance(gig.id, marks);
      toast.show(t('att.markedAll', { n: marks.length }), { actionLabel: t('action.undo'), onAction: () => void run(async () => void (await markAttendance(gig.id, prev))) });
    });
  };

  const sessionIdx = sessions.findIndex((s) => s.id === sid);
  const cur = sid ? progress.get(sid) : undefined;
  const sessionComplete = !!cur && cur.marked >= cur.total;
  const nextSession = sessionIdx >= 0 ? sessions[sessionIdx + 1] : undefined;
  const totalDone = direct ? (seats.every((s) => s.direct_percent_bp != null) ? 1 : 0) : sessions.filter((s) => (progress.get(s.id)?.marked ?? 0) >= seats.length && seats.length > 0).length;
  const st = gigStatus(gig, t, { done: totalDone, total: direct ? 1 : sessions.length });
  const hasMoney = (payroll?.inflowPaise ?? 0) > 0;

  const cta = locked
    ? { label: t('ws.shareSheet'), icon: <Share2 className="h-5 w-5" />, onClick: () => sheets.share.open() }
    : !direct && sessionComplete && nextSession
      ? {
          label: t('ws.nextSession'),
          icon: <ArrowRight className="h-5 w-5" />,
          onClick: () => {
            setSid(nextSession.id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
        }
      : !hasMoney
        ? { label: t('ws.moneyBox'), icon: <Wallet className="h-5 w-5" />, onClick: () => sheets.money.open() }
        : { label: t('ws.review'), icon: <CheckCheck className="h-5 w-5" />, onClick: () => sheets.finalize.open() };

  const route = gigHeadline(gig);
  const sub = gigSubline(gig);
  const cer = ceremonyLabel(gig, ceremonies, i18n);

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

      <main className="px-safe mx-auto max-w-[640px] pb-[calc(env(safe-area-inset-bottom)+120px)] lg:max-w-[920px] lg:px-8">
        {/* Collapsible gig header */}
        <Card className="mt-3 overflow-hidden">
          <button type="button" onClick={() => setExpanded((e) => !e)} className="flex w-full items-center gap-3 p-3.5 text-left" aria-expanded={expanded}>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={st.tone}>{st.label}</Pill>
                <span className="text-[13px] text-muted">{direct ? t('ws.direct') : t('gigs.sessions', { n: sessions.length })} · {t('gigs.musicians', { n: seats.length })}</span>
              </div>
              {sub ? <p className="deva mt-1.5 break-words leading-snug text-[15px] font-medium">{sub}</p> : null}
              {cer ? <p className="deva mt-1.5 break-words leading-snug text-[15px] font-medium">{cer}</p> : null}
            </div>
            <motion.span animate={{ rotate: expanded ? 180 : 0 }} className="text-muted">
              <ChevronDown className="h-5 w-5" />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {expanded ? (
              <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 40 }} className="overflow-hidden">
                <div className="grid grid-cols-2 gap-2 border-t border-hairline p-3">
                  {!locked ? (
                    <>
                      <HeaderAction icon={<Pencil className="h-4 w-4" />} label={t('ws.details')} onClick={() => sheets.details.open()} />
                      {!direct ? <HeaderAction icon={<ListOrdered className="h-4 w-4" />} label={t('ws.sessions')} onClick={() => sheets.sessions.open()} /> : null}
                      <HeaderAction icon={<UserPlus className="h-4 w-4" />} label={t('ws.addMusicians')} onClick={() => sheets.lineup.open()} />
                    </>
                  ) : null}
                  <HeaderAction icon={<Wallet className="h-4 w-4" />} label={t('ws.moneyBox')} onClick={() => sheets.money.open()} />
                  <HeaderAction icon={<Share2 className="h-4 w-4" />} label={t('ws.shareSheet')} onClick={() => sheets.share.open()} />
                  {gig.status === 'finalized' && isAdmin ? <HeaderAction icon={<LockOpen className="h-4 w-4" />} label={t('ws.reopen')} onClick={() => sheets.reopen.open()} /> : null}
                  {gig.status !== 'cancelled' && (gig.revision === 0 || isAdmin) ? (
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
                    ) : (
                      <HeaderAction danger icon={<Ban className="h-4 w-4" />} label={t('ws.cancelGig')} onClick={() => sheets.cancel.open()} />
                    )
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </Card>

        {gig.status === 'finalized' ? (
          <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-present-bg px-4 py-3 text-present-fg">
            <Lock className="h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">{t('ws.locked')}</p>
              <p className="text-[13px] opacity-80">{t('ws.lockedBody', { n: gig.revision })}</p>
            </div>
            {isAdmin ? (
              <Button size="sm" variant="secondary" onClick={() => sheets.reopen.open()}>
                {t('ws.reopen')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {gig.status === 'finalized' ? (
          <>
            <SettleCard bundle={bundle} />
            <div className="mt-3 grid grid-cols-2 gap-2">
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

        {/* Sticky session tabs + direct toggle */}
        {!locked || !direct ? (
          <div ref={tabsRef} className="glass-thin sticky top-[calc(env(safe-area-inset-top)+57px)] z-20 -mx-4 mt-3 border-b border-white/50 px-4 pb-2 pt-2 lg:top-3 lg:mx-0 lg:rounded-[18px] lg:border lg:px-3">
            <div className="flex items-center gap-2">
              {!direct ? (
                <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
                  {sessions.map((s) => {
                    const p = progress.get(s.id);
                    const done = !!p && p.total > 0 && p.marked >= p.total;
                    const active = s.id === sid;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          tick(6);
                          setSid(s.id);
                        }}
                        className={cn(
                          'flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold transition-colors',
                          active ? 'border-ink bg-ink text-white' : 'border-hairline-strong bg-card text-ink',
                        )}
                      >
                        <span className="deva">{pick(s.label_mr, s.label_en)}</span>
                        <span className={cn('num rounded-full px-1.5 text-[11.5px]', active ? 'bg-white/20' : done ? 'bg-present-bg text-present-fg' : 'bg-fill text-muted')}>
                          {done ? '✓' : `${p?.marked ?? 0}/${p?.total ?? 0}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="flex-1 text-[14px] font-semibold text-muted-strong">{t('dir.title')}</p>
              )}
              {!locked ? (
                <Segmented
                  size="sm"
                  className="w-[124px] shrink-0"
                  value={gig.attendance_mode}
                  onChange={(v) =>
                    void run(async () => {
                      await updateGig(gig.id, { attendance_mode: v });
                      if (v === 'sessions' && sessions.length === 0) await addSession(gig.id, SESSION_PRESETS[4]!.label_mr, SESSION_PRESETS[4]!.label_en);
                    })
                  }
                  options={[
                    { value: 'sessions', label: '✓✗' },
                    { value: 'direct', label: '%' },
                  ]}
                />
              ) : null}
            </div>
            {!direct && !locked && sid && cur ? (
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="num text-[13px] text-muted">{t('att.marked', { done: cur.marked, total: cur.total })}</span>
                <button
                  type="button"
                  onClick={markAll}
                  disabled={sessionComplete}
                  className="flex h-10 items-center gap-1.5 rounded-full bg-present-bg px-3.5 text-[14px] font-semibold text-present-fg active:scale-[0.97] disabled:opacity-40"
                >
                  <CheckCheck className="h-4 w-4" />
                  {t('att.allPresent')}
                </button>
              </div>
            ) : null}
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
          <div className="space-y-4 pt-3">
            {groups.map((g) => (
              <section key={g.key}>
                <h3 className={cn('flex items-center gap-2 px-1 pb-1.5 text-[13px] font-bold', g.tone.text)}>
                  <span className={cn('h-2.5 w-2.5 rounded-full', g.tone.dot)} />
                  {g.label}
                  <span className="num font-medium text-muted">{g.seats.length}</span>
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
                          status={sid && !direct ? statusOf(cells, sid, seat.id) : 'unmarked'}
                          line={lines.get(seat.id)}
                          direct={direct}
                          locked={locked}
                          onMark={() => mark(seat)}
                          onMore={() => sheets.actions.open({ seatId: seat.id, sessionId: sid })}
                          onDirect={(bp) => {
                            tick(8);
                            void run(() => updateSeat(seat.id, { direct_percent_bp: bp }));
                          }}
                          t={t}
                        />
                      )}
                    />
                  ))}
                </Card>
              </section>
            ))}

            {gig.band_share_count > 0 ? (
              <section>
                <h3 className="flex items-center gap-2 px-1 pb-1.5 text-[13px] font-bold text-band">
                  <span className="h-2.5 w-2.5 rounded-full bg-band" />
                  {t('inst.bandShares')}
                  <span className="num font-medium text-muted">{gig.band_share_count}</span>
                </h3>
                <Card className="divide-y divide-hairline overflow-hidden">
                  {Array.from({ length: gig.band_share_count }, (_, i) => (
                    <div key={i} className="flex min-h-14 items-center gap-3 px-3.5">
                      <span className="num w-6 text-[13px] text-muted">{30 + i}</span>
                      <span className="deva flex-1 text-[15px] font-semibold text-band">बँड</span>
                      <span className="num text-[15px] font-semibold">{hasMoney && payroll ? formatRupees(payroll.bandRowsPaise[i] ?? 0) : '—'}</span>
                    </div>
                  ))}
                </Card>
              </section>
            ) : null}
          </div>
        )}
      </main>

      {/* Sticky thumb bar */}
      <div className="pb-safe-2 glass fixed inset-x-0 bottom-0 z-30 border-t border-white/60 print-hidden lg:bottom-5 lg:left-[288px] lg:right-8 lg:mx-auto lg:max-w-[856px] lg:rounded-[22px] lg:border lg:pb-0">
        <div className="px-safe mx-auto flex max-w-[640px] items-center gap-3 py-2.5 lg:max-w-none lg:px-4">
          <button type="button" onClick={() => sheets.money.open()} className="flex min-w-0 flex-1 items-center gap-4 text-left">
            <span>
              <span className="block text-[11.5px] font-medium text-muted">{t('ws.activeShares')}</span>
              <span className="num block text-[17px] font-bold">{payroll ? (payroll.activeShareMilli / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—'}</span>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11.5px] font-medium text-muted">{t('ws.perShare')}</span>
              <span className="num block text-[17px] font-bold text-primary">{payroll && hasMoney ? formatRupees(payroll.perFullSharePaise) : '—'}</span>
            </span>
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
      <LockSheet bundle={bundle} payroll={payroll} />
      <FeeSheet bundle={bundle} />
      <AddLineupSheet bundle={bundle} />
      <SessionsSheet bundle={bundle} />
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

function HeaderAction({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex h-12 items-center gap-2 rounded-[12px] bg-fill px-3 text-left text-[14px] font-medium active:scale-[0.98]', danger ? 'text-danger' : 'text-ink')}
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

const BP_STEPS = [0, 2500, 5000, 7500, 10000];

function SeatRow({
  seat,
  depth,
  tone,
  name,
  replacedBy,
  status,
  line,
  direct,
  locked,
  onMark,
  onMore,
  onDirect,
  t,
}: {
  seat: Assignment;
  depth: number;
  tone: Tone;
  name: string;
  replacedBy: string[];
  status: AttendanceStatus;
  line: PayrollLine | undefined;
  direct: boolean;
  locked: boolean;
  onMark: () => void;
  onMore: () => void;
  onDirect: (bp: number) => void;
  t: ReturnType<typeof useI18n>['t'];
}) {
  const statusLabel = { present: t('att.present'), absent: t('att.absent'), cancelled: t('att.cancelled'), unmarked: t('att.unmarked') }[status];
  return (
    <div className={cn('relative', depth > 0 && 'bg-replaced-bg/35')}>
      <span className={cn('absolute bottom-0 left-0 top-0 w-[3px]', depth > 0 ? 'bg-replaced-fg/50' : tone.dot)} aria-hidden />
      <div className="flex min-h-[60px] items-center gap-2.5 py-2 pl-3.5 pr-1.5" style={{ paddingLeft: depth ? 14 + depth * 14 : undefined }}>
        <span className="num w-6 shrink-0 text-[13px] text-muted">{seat.sr_no}</span>
        <div className="min-w-0 flex-1">
          <p className="deva break-words leading-snug text-[16px] font-medium leading-snug">{name}</p>
          <p className="num flex items-center gap-1.5 break-words leading-snug text-[12.5px] text-muted">
            {replacedBy.length ? (
              <span className="break-words leading-snug text-replaced-fg">
                {t('att.cancelled')} {t('att.replacedBy', { name: replacedBy.join(', ') })}
              </span>
            ) : line && (line.attendanceNum > 0 || line.kind !== 'pool' || status !== 'unmarked') ? (
              <>
                <span>{line.kind === 'flat_fee' ? t('guest.flat') : formatAttendance(line.attendanceNum, line.attendanceDen)}</span>
                {line.amountPaise > 0 || line.kind !== 'pool' ? <span className="font-semibold text-ink">· {formatRupees(line.amountPaise)}</span> : null}
                {line.kind === 'locked' ? <Lock className="h-3 w-3 text-primary" /> : null}
              </>
            ) : null}
          </p>
        </div>
        {!direct ? (
          <motion.button
            key={status}
            type="button"
            disabled={locked}
            onClick={onMark}
            initial={{ scale: 0.86 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 700, damping: 22 }}
            aria-label={statusLabel}
            className={cn('h-11 min-w-[88px] shrink-0 rounded-full border px-3 text-[14px] font-semibold disabled:opacity-90', STATUS_TONE[status])}
          >
            {statusLabel}
          </motion.button>
        ) : null}
        {!locked ? (
          <button type="button" onClick={onMore} aria-label={t('ra.title')} className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-muted active:bg-fill">
            <MoreVertical className="h-5 w-5" />
          </button>
        ) : null}
      </div>
      {direct ? (
        <div className="flex gap-1.5 pb-2.5 pl-12 pr-3">
          {BP_STEPS.map((bp) => {
            const on = seat.direct_percent_bp === bp;
            return (
              <button
                key={bp}
                type="button"
                disabled={locked}
                onClick={() => onDirect(bp)}
                className={cn(
                  'num h-11 flex-1 rounded-[12px] border text-[14px] font-semibold transition-colors',
                  on ? (bp === 0 ? 'border-absent-fg/20 bg-absent-bg text-absent-fg' : 'border-present-fg/20 bg-present-bg text-present-fg') : 'border-hairline-strong bg-card text-muted-strong',
                )}
              >
                {bp / 100}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
