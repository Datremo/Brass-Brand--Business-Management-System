import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { DrumArt } from '@/components/Art';
import { EmptyState, Pill, Segmented, Skeleton } from '@/components/ui/controls';
import { Input } from '@/components/ui/field';
import { db } from '@/data/db';
import { useBand, useCeremonies, useInstruments, useMemberMap } from '@/data/hooks';
import { getCtx } from '@/data/session';
import type { AttendanceStatus, Instrument } from '@/data/types';
import { useI18n } from '@/i18n';
import { toneFor } from '@/lib/instrument-colors';
import { inPeriod, periodFor, type PeriodKind } from '@/lib/season';
import { PeriodNav } from '@/components/PeriodNav';
import { todayISO, cn } from '@/lib/utils';
import { ceremonyLabel, gigHeadline, gigStatus } from '@/features/gigs/gig-ui';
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
      <AppHeader large title={t('hist.title')} subtitle={t('hist.subtitle')} />
      <main className="px-safe pb-8 lg:px-8">
        {/* Controls */}
        <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center">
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

        {/* Summary */}
        {totals && totals.gigs > 0 ? (
          <div className="mt-3 grid grid-cols-3 gap-2 lg:gap-3">
            <Stat label={t('hist.summaryGigs')} value={String(totals.gigs)} />
            <Stat label={t('hist.summarySeats')} value={String(totals.played)} />
            <Stat label={t('hist.summaryAvg')} value={pct(totals.avg)} accent />
          </div>
        ) : null}

        <div className="mt-4">
          {!filtered ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState art={<DrumArt />} title={t('hist.empty')} body={t('hist.emptyBody')} />
          ) : view === 'date' ? (
            <ul className="grid gap-3 xl:grid-cols-2">
              {filtered.map((g, i) => (
                <GigHistoryCard key={g.gig.id} g={g} instById={instById} index={i} defaultOpen={i === 0 || !!q} />
              ))}
            </ul>
          ) : (
            <MusicianList history={filtered} instById={instById} />
          )}
        </div>
        <p className="mt-4 text-center text-[12.5px] text-muted">{t('hist.legend')}</p>
      </main>
    </>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={cn('rounded-2xl px-3 py-2.5 lg:px-4 lg:py-3', accent ? 'glass-dark' : 'card')}>
      <p className={cn('text-[12px] leading-tight', accent ? 'text-white/70' : 'text-muted')}>{label}</p>
      <p className={cn('num mt-0.5 text-[20px] font-bold lg:text-[24px]', accent ? 'text-white' : 'text-ink')}>{value}</p>
    </div>
  );
}

const MARK: Record<AttendanceStatus, { ch: string; cls: string }> = {
  present: { ch: '✓', cls: 'bg-present-bg text-present-fg' },
  absent: { ch: '✗', cls: 'bg-absent-bg text-absent-fg' },
  cancelled: { ch: '—', cls: 'bg-cancelled-bg text-cancelled-fg' },
  unmarked: { ch: '·', cls: 'bg-fill text-muted' },
};

function Marks({ marks }: { marks: AttendanceStatus[] }) {
  return (
    <span className="flex gap-1">
      {marks.map((m, i) => (
        <span key={i} className={cn('flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-bold', MARK[m].cls)}>
          {MARK[m].ch}
        </span>
      ))}
    </span>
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

function GigHistoryCard({ g, instById, index, defaultOpen }: { g: HistoryGig; instById: Map<string, Instrument>; index: number; defaultOpen: boolean }) {
  const i18n = useI18n();
  const { t, formatDate, pick } = i18n;
  const navigate = useNavigate();
  const ceremonies = useCeremonies(true);
  const [open, setOpen] = useState(defaultOpen);
  const day = new Date(`${g.gig.gig_date}T00:00:00`);
  const route = gigHeadline(g.gig);
  const cer = ceremonyLabel(g.gig, ceremonies, i18n);
  const st = gigStatus(g.gig, t);
  const direct = g.gig.attendance_mode === 'direct';

  return (
    <motion.li initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...fluid, delay: Math.min(index, 8) * 0.035 }} className="card self-start overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3.5 p-3.5 text-left">
        <span className="flex w-[58px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-gradient-to-b from-primary-soft to-[#dfe5f5] py-2 text-primary-ink">
          <span className="num text-[22px] font-bold leading-none">{day.getDate()}</span>
          <span className="mt-1 text-[12px] font-semibold">{formatDate(g.gig.gig_date, { month: 'short' })}</span>
          <span className="num text-[10.5px] text-primary-ink/70">{day.getFullYear()}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-start gap-x-2 gap-y-1">
            <span className={cn('deva min-w-0 flex-1 break-words text-[16px] font-semibold leading-snug', route ? 'text-ink' : 'text-muted')}>{route ?? t('gigs.noRoute')}</span>
            <Pill tone={st.tone} className="h-6 text-[12px]">
              {st.label}
            </Pill>
          </span>
          {cer ? <span className="deva mt-0.5 block break-words text-[14px] leading-snug text-muted-strong">{cer}</span> : null}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            <span className="num">{t('hist.played', { n: g.played, total: g.seats.length })}</span>
            <span className="num font-semibold text-ink">{t('hist.average', { pct: pct(g.average) })}</span>
            {!g.complete ? <span className="font-semibold text-owes-fg">{t('hist.incomplete')}</span> : null}
          </span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={fluid} className="mt-1 text-muted">
          <ChevronDown className="h-5 w-5" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden">
            <div className="border-t border-hairline">
              {!direct && g.sessions.length ? (
                <div className="flex items-center gap-3 bg-fill/60 px-3.5 py-2 text-[12px] font-semibold text-muted-strong">
                  <span className="flex-1">{t('hist.musician')}</span>
                  <span className="flex gap-1">
                    {g.sessions.map((s) => (
                      <span key={s.id} title={pick(s.label_mr, s.label_en)} className="deva w-7 truncate text-center">
                        {pick(s.label_mr, s.label_en).slice(0, 3)}
                      </span>
                    ))}
                  </span>
                  <span className="w-12 text-right">%</span>
                </div>
              ) : null}
              <ul className="divide-y divide-hairline">
                {g.seats.map((s) => (
                  <SeatLine key={s.seatId} s={s} tone={toneFor(s.instrumentId ? instById.get(s.instrumentId)?.color : s.guest ? 'guest' : null).dot} direct={direct} />
                ))}
              </ul>
              <div className="flex justify-end border-t border-hairline px-3 py-2">
                <button type="button" onClick={() => navigate(`/gigs/${g.gig.id}`)} className="press flex h-10 items-center gap-1.5 rounded-xl px-3 text-[14px] font-semibold text-primary hover:bg-primary-soft">
                  {t('hist.openGig')}
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

function SeatLine({ s, tone, direct }: { s: HistorySeat; tone: string; direct: boolean }) {
  const { t } = useI18n();
  return (
    <li className={cn('flex items-center gap-3 px-3.5 py-2', s.replaces && 'bg-replaced-bg/35')}>
      <span className="num w-6 shrink-0 text-right text-[12.5px] text-muted">{s.sr}</span>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', tone)} />
      <span className="min-w-0 flex-1">
        <span className="deva block break-words text-[14.5px] font-medium leading-snug text-ink">{s.name}</span>
        {s.replaces ? <span className="deva block text-[12px] text-replaced-fg">{t('hist.for', { name: s.replaces })}</span> : null}
      </span>
      {direct ? <span className="text-[12px] text-muted">{t('hist.direct')}</span> : <Marks marks={s.marks} />}
      <span className={cn('num w-12 shrink-0 text-right text-[14px] font-semibold', s.share === 1 ? 'text-present-fg' : s.share === 0 ? 'text-muted' : 'text-ink')}>{pct(s.share)}</span>
    </li>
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
    <ul className="card divide-y divide-hairline overflow-hidden">
      {rows.map((r, i) => {
        const m = members?.get(r.memberId);
        const name = r.entries[0]?.seat.name ?? m?.display_name_mr ?? '';
        const inst = m?.instrument_id ? instById.get(m.instrument_id) : undefined;
        const avg = r.gigs ? r.shareSum / r.gigs : 0;
        const open = openId === r.memberId;
        return (
          <motion.li key={r.memberId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }}>
            <button type="button" onClick={() => setOpenId(open ? null : r.memberId)} aria-expanded={open} className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-fill/40">
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(inst?.color ?? (m?.member_type === 'guest' ? 'guest' : null)).dot)} />
              <span className="min-w-0 flex-1">
                <span className="deva block break-words text-[15px] font-semibold leading-snug text-ink">{name}</span>
                <span className="num mt-0.5 block text-[12.5px] text-muted">
                  {t('hist.gigsCount', { n: r.gigs })} · {t('hist.attendedPct', { pct: pct(avg) })}
                </span>
              </span>
              <span className="hidden w-40 sm:block">
                <ShareBar share={avg} />
              </span>
              <motion.span animate={{ rotate: open ? 180 : 0 }} transition={fluid} className="text-muted">
                <ChevronDown className="h-5 w-5" />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open ? (
                <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden bg-fill/40">
                  {r.entries.map(({ gig, seat }) => (
                    <li key={seat.seatId} className="flex items-center gap-3 border-t border-hairline px-3.5 py-2 pl-9">
                      <span className="num w-[88px] shrink-0 text-[13px] font-semibold text-ink">{formatDate(gig.gig.gig_date)}</span>
                      <span className="deva min-w-0 flex-1 break-words text-[13.5px] leading-snug text-muted-strong">{gigHeadline(gig.gig) ?? '—'}</span>
                      {gig.gig.attendance_mode === 'sessions' ? <Marks marks={seat.marks} /> : null}
                      <span className="num w-12 shrink-0 text-right text-[13.5px] font-semibold">{pct(seat.share)}</span>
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
