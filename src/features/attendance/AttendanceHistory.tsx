import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleCheck, Minus, Search, Users, X } from 'lucide-react';
import { BrandBar, PageHero } from '@/components/PageTop';
import { DrumArt } from '@/components/Art';
import { EmptyState, Pill, Segmented, Skeleton } from '@/components/ui/controls';
import { Input } from '@/components/ui/field';
import { db } from '@/data/db';
import { useBand, useCeremonies, useInstruments, useMemberMap } from '@/data/hooks';
import { getCtx } from '@/data/session';
import type { AttendanceStatus, GigSession, Instrument } from '@/data/types';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { toneFor } from '@/lib/instrument-colors';
import { inPeriod, periodFor, type PeriodKind } from '@/lib/season';
import { PeriodNav } from '@/components/PeriodNav';
import { todayISO, cn } from '@/lib/utils';
import { ceremonyLabel, DateTile, gigHeadline, gigStatus } from '@/features/gigs/gig-ui';
import { buildHistory, byMember, pct, type HistoryGig, type HistorySeat } from './history';

const fluid = { type: 'spring', stiffness: 300, damping: 32 } as const;

function useHistory(): HistoryGig[] | undefined {
  const members = useMemberMap();
  const raw = useLiveQuery(async () => {
    const bandId = getCtx().bandId;
    const gigs = await db.gigs.where('band_id').equals(bandId).toArray();
    const ids = gigs.map((g) => g.id);
    const [sessions, seats, logs] = await Promise.all([
      db.gig_sessions.where('gig_id').anyOf(ids).toArray(),
      db.gig_roster_assignments.where('gig_id').anyOf(ids).toArray(),
      db.session_attendance_logs.where('gig_id').anyOf(ids).toArray(),
    ]);
    return { gigs, sessions, seats, logs };
  }, []);
  return useMemo(() => (raw && members ? buildHistory({ ...raw, members }) : undefined), [raw, members]);
}

/** Width of an element, live (so the roll-call grid can pick a layout that fits the phone). */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** First few letters of a session name, cut on whole Devanagari letters (never half a conjunct). */
function shortLabel(label: string, n = 3): string {
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: 'grapheme' }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  const parts = Seg ? [...new Seg('mr', { granularity: 'grapheme' }).segment(label)].map((p) => p.segment) : [...label];
  return parts.slice(0, n).join('');
}

type View = 'date' | 'musician';
export function AttendanceHistory() {
  const i18n = useI18n();
  const { t } = i18n;
  const band = useBand();
  const history = useHistory();
  const instruments = useInstruments(true);
  const [view, setView] = useState<View>('date');
  const [kind, setKind] = useState<PeriodKind>('season');
  const [anchor, setAnchor] = useState(todayISO());
  const [range, setRange] = useState(() => ({ from: `${todayISO().slice(0, 8)}01`, to: todayISO() }));
  const [query, setQuery] = useState('');
  const startMonth = band?.season_start_month ?? 11;

  const period = periodFor(kind, anchor, range, startMonth);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!history) return undefined;
    return history
      .filter((g) => inPeriod(g.gig.gig_date, period))
      .map((g) => (q ? { ...g, seats: g.seats.filter((s) => s.name.toLowerCase().includes(q)) } : g))
      .filter((g) => g.seats.length > 0);
  }, [history, period?.from, period?.to, q]);

  const instById = useMemo(() => new Map((instruments ?? []).map((i) => [i.id, i])), [instruments]);
  const totals = useMemo(() => {
    if (!filtered) return null;
    const seats = filtered.flatMap((g) => g.seats);
    return {
      gigs: filtered.length,
      played: seats.filter((s) => s.share > 0).length,
      avg: seats.length ? seats.reduce((a, s) => a + s.share, 0) / seats.length : 0,
    };
  }, [filtered]);

  return (
    <>
      <BrandBar />
      <PageHero title={t('hist.title')} subtitle={t('hist.subtitle')} />
      <main className="px-safe pb-8 lg:px-8">
        {/* Controls */}
        <div className="mt-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3">
          <Segmented
            className="lg:w-[300px]"
            value={view}
            onChange={setView}
            options={[
              { value: 'date', label: t('hist.byDate') },
              { value: 'musician', label: t('hist.byMusician') },
            ]}
          />
          <Segmented
            className="lg:w-[420px]"
            size="sm"
            value={kind}
            onChange={(k) => {
              setKind(k);
              setAnchor(todayISO());
            }}
            options={[
              { value: 'day', label: t('period.day') },
              { value: 'month', label: t('hist.month') },
              { value: 'season', label: t('hist.season') },
              { value: 'range', label: t('period.range') },
              { value: 'all', label: t('hist.all') },
            ]}
          />
          <label className="relative lg:ml-auto lg:w-[280px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('hist.search')} aria-label={t('hist.search')} className="pl-10" />
          </label>
        </div>

        <PeriodNav kind={kind} anchor={anchor} onAnchor={setAnchor} range={range} onRange={setRange} startMonth={startMonth} />

        {/* Period summary: one compact strip */}
        {totals && totals.gigs > 0 ? (
          <StatStrip
            className="mt-3"
            items={[
              { icon: <Users className="h-[18px] w-[18px]" />, value: String(totals.gigs), label: t('hist.summaryGigs') },
              { ring: totals.avg, value: pct(totals.avg), label: t('hist.summaryAvg') },
              { icon: <Check className="h-[18px] w-[18px]" />, value: String(totals.played), label: t('hist.summarySeats') },
            ]}
          />
        ) : null}

        <div className="mt-3">
          {!filtered ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[84px] rounded-[18px]" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState art={<DrumArt />} title={t('hist.empty')} body={t('hist.emptyBody')} />
          ) : view === 'date' ? (
            <ul className="grid gap-2.5 2xl:grid-cols-2 2xl:items-start">
              {filtered.map((g, i) => (
                <OrderRollCall key={g.gig.id} g={g} instById={instById} index={i} defaultOpen={i === 0 || !!q} />
              ))}
            </ul>
          ) : (
            <MusicianList history={filtered} instById={instById} />
          )}
        </div>
      </main>
    </>
  );
}

type StatItem = { value: string; label: string; icon?: ReactNode; ring?: number };

/** Three small numbers side by side in one card (icon or progress ring, value, label). */
function StatStrip({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <div className={cn('grid grid-cols-3 divide-x divide-hairline rounded-[18px] border border-hairline bg-card py-2.5 shadow-[var(--shadow-card)]', className)}>
      {items.map((it, i) => (
        <div key={i} className="flex min-w-0 items-center gap-2 px-2.5 lg:gap-3 lg:px-4">
          {it.ring !== undefined ? (
            <Ring value={it.ring} />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">{it.icon}</span>
          )}
          <span className="min-w-0">
            <span className="num block text-[18px] font-bold leading-tight text-ink lg:text-[20px]">{it.value}</span>
            <span className="block text-[11.5px] leading-tight text-muted lg:text-[12.5px]">{it.label}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function Ring({ value }: { value: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0 -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--color-fill)" strokeWidth="4" />
      <motion.circle
        cx="18"
        cy="18"
        r={r}
        fill="none"
        stroke={v >= 0.75 ? '#16a34a' : v >= 0.4 ? 'var(--color-brass)' : 'var(--color-danger)'}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - v) }}
        transition={{ type: 'spring', stiffness: 90, damping: 20 }}
      />
    </svg>
  );
}

const MARK: Record<AttendanceStatus, { icon: ReactNode; cls: string; label: 'att.present' | 'att.absent' | 'att.cancelled' | 'att.unmarked' }> = {
  present: { icon: <Check className="h-3.5 w-3.5" strokeWidth={3} />, cls: 'bg-present-bg text-present-fg', label: 'att.present' },
  absent: { icon: <X className="h-3.5 w-3.5" strokeWidth={3} />, cls: 'bg-cancelled-bg text-cancelled-fg', label: 'att.absent' },
  cancelled: { icon: <Minus className="h-3.5 w-3.5" strokeWidth={3} />, cls: 'bg-absent-bg text-absent-fg', label: 'att.cancelled' },
  unmarked: { icon: <span className="h-1 w-1 rounded-full bg-current" />, cls: 'bg-fill text-muted', label: 'att.unmarked' },
};

function MarkCell({ m, size = 26 }: { m: AttendanceStatus; size?: number }) {
  const { t } = useI18n();
  return (
    <span title={t(MARK[m].label)} style={{ width: size, height: size }} className={cn('flex shrink-0 items-center justify-center rounded-[8px]', MARK[m].cls)}>
      {MARK[m].icon}
    </span>
  );
}

function PctPill({ share, complete }: { share: number; complete: boolean }) {
  const tone = share >= 0.999 ? 'bg-present-bg text-present-fg' : share > 0 ? 'bg-primary-soft text-primary-ink' : complete ? 'bg-cancelled-bg text-cancelled-fg' : 'bg-fill text-muted';
  return <span className={cn('num inline-flex h-7 min-w-[48px] shrink-0 items-center justify-center rounded-full px-2 text-[13px] font-bold', tone)}>{pct(share)}</span>;
}

/** One order: compact header that opens into its roll call. */
function OrderRollCall({ g, instById, index, defaultOpen }: { g: HistoryGig; instById: Map<string, Instrument>; index: number; defaultOpen: boolean }) {
  const i18n = useI18n();
  const { t, formatDate } = i18n;
  const ceremonies = useCeremonies(true);
  const [open, setOpen] = useState(defaultOpen);
  const route = gigHeadline(g.gig);
  const cer = ceremonyLabel(g.gig, ceremonies, i18n);
  const st = gigStatus(g.gig, t);

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...fluid, delay: Math.min(index, 8) * 0.03 }}
      className="self-start overflow-hidden rounded-[18px] border border-hairline bg-card shadow-[0_1px_2px_rgb(20_32_66/0.04),0_6px_18px_rgb(20_32_66/0.05)]"
    >
      <button
        type="button"
        onClick={() => {
          tick(6);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="flex w-full items-stretch gap-3 p-3 text-left"
      >
        <DateTile iso={g.gig.gig_date} formatDate={formatDate} />
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span className={cn('deva min-w-0 flex-1 truncate text-[16px] font-bold leading-snug', route ? 'text-ink' : 'text-muted')}>{route ?? t('gigs.noRoute')}</span>
            <Pill tone={st.tone} className="h-6 px-2 text-[11.5px]">
              {st.label}
            </Pill>
          </span>
          {cer ? <span className="deva mt-0.5 block truncate text-[13.5px] leading-snug text-muted-strong">{cer}</span> : null}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted-strong">
            <span className="num inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-muted" />
              {t('hist.played', { n: g.played, total: g.seats.length })}
            </span>
            <span className="num font-semibold text-ink">{t('hist.average', { pct: pct(g.average) })}</span>
            {!g.complete && g.gig.status !== 'finalized' ? (
              <span className="inline-flex items-center gap-1 font-semibold text-owes-fg">
                <AlertCircle className="h-3.5 w-3.5" />
                {t('hist.incomplete')}
              </span>
            ) : null}
          </span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={fluid} className="flex items-center self-center text-muted">
          <ChevronDown className="h-5 w-5" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden">
            <RollCallPanel g={g} instById={instById} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

function RollCallPanel({ g, instById }: { g: HistoryGig; instById: Map<string, Instrument> }) {
  const { t, pick } = useI18n();
  const navigate = useNavigate();
  const direct = g.gig.attendance_mode === 'direct';
  const [focus, setFocus] = useState<number | null>(null); // session index, null = all sessions
  useEffect(() => setFocus(null), [g.gig.id]);
  const editable = g.gig.status === 'draft' || g.gig.status === 'reopened';

  const stats = useMemo(() => {
    if (direct) return { present: g.played, unmarked: g.seats.filter((s) => !s.complete).length, ratio: g.average };
    if (focus === null) {
      const unmarked = g.seats.reduce((a, s) => a + s.marks.filter((m) => m === 'unmarked').length, 0);
      return { present: g.played, unmarked, ratio: g.average };
    }
    const marks = g.seats.map((s) => s.marks[focus]);
    const present = marks.filter((m) => m === 'present').length;
    return { present, unmarked: marks.filter((m) => m === 'unmarked').length, ratio: g.seats.length ? present / g.seats.length : 0 };
  }, [g, focus, direct]);

  return (
    <div className="space-y-3 border-t border-hairline p-3 lg:p-4">
      {!g.complete && editable ? (
        <div className="flex items-start gap-2.5 rounded-[14px] bg-owes-bg/70 px-3 py-2.5 text-owes-fg">
          <AlertCircle className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold leading-snug">{t('hist.incomplete')}</span>
            <span className="block text-[12.5px] leading-snug opacity-90">{t('hist.notFinishedBody')}</span>
          </span>
        </div>
      ) : null}

      {!direct && g.sessions.length > 1 ? (
        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 lg:-mx-4 lg:px-4">
          <SessionChip selected={focus === null} onClick={() => setFocus(null)}>
            {t('hist.sessionAll')}
          </SessionChip>
          {g.sessions.map((s, i) => (
            <SessionChip key={s.id} selected={focus === i} onClick={() => setFocus(i)}>
              <span className="deva">{pick(s.label_mr, s.label_en)}</span>
            </SessionChip>
          ))}
        </div>
      ) : null}

      <StatStrip
        items={[
          { icon: <Users className="h-[18px] w-[18px]" />, value: `${stats.present} / ${g.seats.length}`, label: focus === null ? t('hist.playedLabel') : t('hist.presentNow') },
          { ring: stats.ratio, value: pct(stats.ratio), label: t('hist.attendanceLabel') },
          stats.unmarked > 0
            ? { icon: <AlertCircle className="h-[18px] w-[18px]" />, value: String(stats.unmarked), label: t('hist.notMarked') }
            : { icon: <CircleCheck className="h-[18px] w-[18px]" />, value: '✓', label: t('hist.allMarked') },
        ]}
      />

      <SeatTable g={g} instById={instById} focus={focus} direct={direct} />

      {editable ? (
        <button
          type="button"
          onClick={() => navigate(`/gigs/${g.gig.id}`)}
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-gradient-to-b from-[#2c4690] to-primary-ink text-[15.5px] font-semibold text-white shadow-[0_6px_16px_rgb(24_40_90/0.28)]"
        >
          <CircleCheck className="h-5 w-5" />
          {t('hist.markAttendance')}
          <ArrowRight className="h-4 w-4" />
        </button>
      ) : (
        <button type="button" onClick={() => navigate(`/gigs/${g.gig.id}`)} className="press flex h-11 w-full items-center justify-center gap-1.5 rounded-[14px] bg-fill text-[14.5px] font-semibold text-primary">
          {t('hist.openGig')}
          <ArrowUpRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function SessionChip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        tick(5);
        onClick();
      }}
      className={cn(
        'press h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold',
        selected ? 'bg-primary-ink text-white shadow-[0_4px_10px_rgb(24_40_90/0.25)]' : 'border border-hairline-strong bg-card text-ink',
      )}
    >
      {children}
    </button>
  );
}

/**
 * The roll call itself. Picks the layout that fits:
 *  - one session in focus, or a direct-% order → name + one clear status;
 *  - all sessions and enough width → one table row per musician;
 *  - all sessions on a narrow phone → name and % on top, the session marks underneath.
 * Names always get a real width, so they never break letter by letter.
 */
function SeatTable({ g, instById, focus, direct }: { g: HistoryGig; instById: Map<string, Instrument>; focus: number | null; direct: boolean }) {
  const { t, pick } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = g.sessions.length;
  const CELL = 26;
  const GAP = 4;
  const marksWidth = n * CELL + (n - 1) * GAP;
  const oneLine = direct || focus !== null || width >= 22 + 10 + 130 + marksWidth + 56 + 40;
  const dot = (s: HistorySeat) => toneFor(s.instrumentId ? instById.get(s.instrumentId)?.color : s.guest ? 'guest' : null).dot;
  const sessionHeads = (sessions: GigSession[]) =>
    sessions.map((s) => (
      <span key={s.id} title={pick(s.label_mr, s.label_en)} style={{ width: CELL }} className="deva shrink-0 truncate text-center">
        {shortLabel(pick(s.label_mr, s.label_en))}
      </span>
    ));

  return (
    <div ref={ref} className="overflow-hidden rounded-[14px] border border-hairline">
      {/* Header */}
      {!direct && focus === null && n > 0 ? (
        <div className="flex items-center gap-2.5 bg-fill/70 px-3 py-2 text-[11.5px] font-semibold text-muted-strong">
          {oneLine ? (
            <>
              <span className="w-[22px] shrink-0 text-right">#</span>
              <span className="min-w-0 flex-1">{t('hist.musician')}</span>
              <span className="flex shrink-0" style={{ gap: GAP }}>
                {sessionHeads(g.sessions)}
              </span>
              <span className="w-[48px] shrink-0 text-center">%</span>
            </>
          ) : (
            <>
              <span className="w-[22px] shrink-0" />
              <span className="flex min-w-0 flex-1" style={{ gap: GAP }}>
                {sessionHeads(g.sessions)}
              </span>
            </>
          )}
        </div>
      ) : null}

      <ul className="divide-y divide-hairline">
        {g.seats.map((s) => (
          <li key={s.seatId} className={cn('px-3 py-2', s.replaces && 'bg-replaced-bg/35')}>
            <div className="flex items-center gap-2.5">
              <span className="num w-[22px] shrink-0 text-right text-[12.5px] text-muted">{s.sr}</span>
              <span className={cn('h-2 w-2 shrink-0 rounded-full', dot(s))} />
              <span className="min-w-0 flex-1">
                <span className="deva block break-words text-[14.5px] font-semibold leading-snug text-ink">{s.name}</span>
                {s.replaces ? <span className="deva block text-[12px] text-replaced-fg">{t('hist.for', { name: s.replaces })}</span> : null}
              </span>
              {direct ? (
                <span className="shrink-0 text-[12px] text-muted">{t('hist.direct')}</span>
              ) : focus !== null ? (
                <span className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold', MARK[s.marks[focus]].cls)}>
                  {MARK[s.marks[focus]].icon}
                  {t(MARK[s.marks[focus]].label)}
                </span>
              ) : oneLine ? (
                <span className="flex shrink-0" style={{ gap: GAP }}>
                  {s.marks.map((m, i) => (
                    <MarkCell key={i} m={m} size={CELL} />
                  ))}
                </span>
              ) : null}
              {focus === null || direct ? <PctPill share={s.share} complete={s.complete} /> : null}
            </div>
            {!oneLine ? (
              <div className="mt-1.5 flex flex-wrap pl-[32px]" style={{ gap: GAP }}>
                {s.marks.map((m, i) => (
                  <MarkCell key={i} m={m} size={CELL} />
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShareBar({ share }: { share: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-fill">
      <motion.span
        className="block h-full rounded-full bg-gradient-to-r from-primary to-brass"
        initial={{ width: 0 }}
        animate={{ width: `${Math.round(share * 100)}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
      />
    </span>
  );
}

function MusicianList({ history, instById }: { history: HistoryGig[]; instById: Map<string, Instrument> }) {
  const { t, formatDate } = useI18n();
  const members = useMemberMap();
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = useMemo(() => {
    const map = byMember(history);
    return [...map.values()].sort((a, b) => {
      const ma = members?.get(a.memberId);
      const mb = members?.get(b.memberId);
      return (ma?.register_sr_no ?? 999) - (mb?.register_sr_no ?? 999) || b.gigs - a.gigs;
    });
  }, [history, members]);

  return (
    <ul className="divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-card shadow-[var(--shadow-card)]">
      {rows.map((r, i) => {
        const m = members?.get(r.memberId);
        const name = r.entries[0]?.seat.name ?? m?.display_name_mr ?? '';
        const inst = m?.instrument_id ? instById.get(m.instrument_id) : undefined;
        const avg = r.gigs ? r.shareSum / r.gigs : 0;
        const open = openId === r.memberId;
        return (
          <motion.li key={r.memberId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }}>
            <button
              type="button"
              onClick={() => {
                tick(5);
                setOpenId(open ? null : r.memberId);
              }}
              aria-expanded={open}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-fill/40"
            >
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(inst?.color ?? (m?.member_type === 'guest' ? 'guest' : null)).dot)} />
              <span className="min-w-0 flex-1">
                <span className="deva block break-words text-[15px] font-semibold leading-snug text-ink">{name}</span>
                <span className="num mt-0.5 block text-[12.5px] text-muted">{t('hist.gigsCount', { n: r.gigs })}</span>
                <span className="mt-1.5 block w-full max-w-[220px]">
                  <ShareBar share={avg} />
                </span>
              </span>
              <PctPill share={avg} complete />
              <motion.span animate={{ rotate: open ? 180 : 0 }} transition={fluid} className="text-muted">
                <ChevronDown className="h-5 w-5" />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open ? (
                <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden bg-fill/40">
                  {r.entries.map(({ gig, seat }) => (
                    <li key={seat.seatId} className="border-t border-hairline px-3.5 py-2.5 pl-9">
                      <div className="flex items-center gap-3">
                        <span className="num w-[84px] shrink-0 text-[13px] font-semibold text-ink">{formatDate(gig.gig.gig_date)}</span>
                        <span className="deva min-w-0 flex-1 truncate text-[13.5px] leading-snug text-muted-strong">{gigHeadline(gig.gig) ?? '—'}</span>
                        <PctPill share={seat.share} complete={seat.complete} />
                      </div>
                      {gig.gig.attendance_mode === 'sessions' && seat.marks.length ? (
                        <div className="mt-1.5 flex flex-wrap gap-1 pl-[96px]">
                          {seat.marks.map((mk, j) => (
                            <MarkCell key={j} m={mk} size={22} />
                          ))}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </motion.ul>
              ) : null}
            </AnimatePresence>
          </motion.li>
        );
      })}
    </ul>
  );
}
