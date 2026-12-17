import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, CircleCheck, Users } from 'lucide-react';
import { BrandBar, PageHero } from '@/components/PageTop';
import { DrumArt } from '@/components/Art';
import { EmptyState, Pill, Segmented, Skeleton } from '@/components/ui/controls';
import { db } from '@/data/db';
import { useBand, useCeremonies, useInstruments, useMemberMap } from '@/data/hooks';
import { getCtx } from '@/data/session';
import type { Instrument } from '@/data/types';
import { useI18n } from '@/i18n';
import { tick } from '@/lib/haptics';
import { toneFor } from '@/lib/instrument-colors';
import { inPeriod } from '@/lib/season';
import { useIsDesktop } from '@/lib/use-media';
import { MemberPicker } from '@/components/MemberPicker';
import { PeriodKinds, PeriodStepper, usePeriod } from '@/components/PeriodFilter';
import { MemberReport } from './MemberReport';
import { cn } from '@/lib/utils';
import { ceremonyLabel, DateTile, gigHeadline, gigStatus } from '@/features/gigs/gig-ui';
import { buildHistory, byMember, pct, type HistoryGig, type HistorySeat } from './history';

const fluid = { type: 'spring', stiffness: 300, damping: 32 } as const;

function useHistory(): HistoryGig[] | undefined {
  const members = useMemberMap();
  const raw = useLiveQuery(async () => {
    const bandId = getCtx().bandId;
    const gigs = await db.gigs.where('band_id').equals(bandId).toArray();
    const seats = await db.gig_roster_assignments.where('gig_id').anyOf(gigs.map((g) => g.id)).toArray();
    return { gigs, seats };
  }, []);
  return useMemo(() => (raw && members ? buildHistory({ ...raw, members }) : undefined), [raw, members]);
}

type View = 'date' | 'musician';
export function AttendanceHistory() {
  const { t } = useI18n();
  const band = useBand();
  const desktop = useIsDesktop();
  const history = useHistory();
  const instruments = useInstruments(true);
  const [view, setView] = useState<View>('date');
  const ps = usePeriod('season', band?.season_start_month ?? 11);
  const period = ps.period;
  const [memberId, setMemberId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const inRange = useMemo(() => history?.filter((g) => inPeriod(g.gig.gig_date, period)), [history, period?.from, period?.to]);
  const filtered = useMemo(() => inRange?.filter((g) => g.seats.length > 0), [inRange]);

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

  // Computers: keep one order selected for the detail pane.
  const current = filtered?.find((g) => g.gig.id === selected) ?? filtered?.[0];
  useEffect(() => {
    if (filtered && filtered.length && !filtered.some((g) => g.gig.id === selected)) setSelected(filtered[0]!.gig.id);
  }, [filtered, selected]);

  return (
    <>
      <BrandBar />
      <PageHero title={t('hist.title')} subtitle={t('hist.subtitle')} />
      <main className="px-safe pb-8 lg:px-8">
        <div className="mt-3 grid gap-2.5 lg:mt-5 lg:grid-cols-[minmax(280px,380px)_1fr] lg:items-center lg:gap-4">
          <MemberPicker value={memberId} onChange={setMemberId} />
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-end lg:gap-3">
            {memberId ? null : (
              <Segmented
                className="lg:w-[260px]"
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: 'date', label: t('hist.byDate') },
                  { value: 'musician', label: t('hist.byMusician') },
                ]}
              />
            )}
            <PeriodKinds state={ps} className="lg:w-[420px]" />
          </div>
        </div>

        <PeriodStepper state={ps} />

        {memberId ? (
          <MemberReport memberId={memberId} history={inRange} ps={ps} />
        ) : (
          <>
        {totals && totals.gigs > 0 ? (
          <StatStrip
            className="mt-3 lg:mt-4"
            items={[
              { icon: <Users className="h-[18px] w-[18px]" />, value: String(totals.gigs), label: t('hist.summaryGigs') },
              { ring: totals.avg, value: pct(totals.avg), label: t('hist.summaryAvg') },
              { icon: <Check className="h-[18px] w-[18px]" />, value: String(totals.played), label: t('hist.summarySeats') },
            ]}
          />
        ) : null}

        <div className="mt-3 lg:mt-5">
          {!filtered ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[84px] rounded-[18px]" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState art={<DrumArt />} title={t('hist.empty')} body={t('hist.emptyBody')} />
          ) : view === 'musician' ? (
            <MusicianList history={filtered} instById={instById} />
          ) : desktop ? (
            <div className="grid grid-cols-[minmax(300px,380px)_1fr] items-start gap-6">
              <ul className="space-y-2">
                {filtered.map((g) => (
                  <li key={g.gig.id}>
                    <OrderSummary g={g} selected={current?.gig.id === g.gig.id} onClick={() => setSelected(g.gig.id)} />
                  </li>
                ))}
              </ul>
              {current ? (
                <div className="sticky top-6">
                  <motion.div key={current.gig.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={fluid} className="rounded-[22px] border border-hairline bg-card shadow-[var(--shadow-card)]">
                    <OrderHeaderDesktop g={current} />
                    <RollCallPanel g={current} instById={instById} />
                  </motion.div>
                </div>
              ) : null}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filtered.map((g, i) => (
                <OrderRollCall key={g.gig.id} g={g} instById={instById} index={i} defaultOpen={i === 0} />
              ))}
            </ul>
          )}
        </div>
          </>
        )}
      </main>
    </>
  );
}

type StatItem = { value: string; label: string; icon?: ReactNode; ring?: number };

/** Three small numbers side by side in one card (icon or progress ring, value, label). */
function StatStrip({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <div className={cn('grid grid-cols-3 divide-x divide-hairline rounded-[18px] border border-hairline bg-card py-2.5 shadow-[var(--shadow-card)] lg:py-4', className)}>
      {items.map((it, i) => (
        <div key={i} className="flex min-w-0 items-center gap-2 px-2.5 lg:gap-3.5 lg:px-6">
          {it.ring !== undefined ? (
            <Ring value={it.ring} />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary lg:h-11 lg:w-11">{it.icon}</span>
          )}
          <span className="min-w-0">
            <span className="num block text-[18px] font-bold leading-tight text-ink lg:text-[22px]">{it.value}</span>
            <span className="block text-[11.5px] leading-tight text-muted lg:text-[13px]">{it.label}</span>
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
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0 -rotate-90 lg:h-11 lg:w-11" aria-hidden>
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

function PctPill({ share, complete }: { share: number; complete: boolean }) {
  const { t } = useI18n();
  if (!complete) return <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-fill px-2.5 text-[12px] font-semibold text-muted">{t('hist.notMarkedShort')}</span>;
  const tone = share >= 0.999 ? 'bg-present-bg text-present-fg' : share > 0 ? 'bg-primary-soft text-primary-ink' : 'bg-cancelled-bg text-cancelled-fg';
  return <span className={cn('num inline-flex h-7 min-w-[52px] shrink-0 items-center justify-center rounded-full px-2 text-[13px] font-bold', tone)}>{pct(share)}</span>;
}

function ShareBar({ share, className }: { share: number; className?: string }) {
  return (
    <span className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-fill', className)}>
      <motion.span
        className="block h-full rounded-full bg-gradient-to-r from-primary to-brass"
        initial={{ width: 0 }}
        animate={{ width: `${Math.round(share * 100)}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
      />
    </span>
  );
}

/** Programs on the order: descriptive tags only. */
function ProgramTags({ g, className }: { g: HistoryGig; className?: string }) {
  const i18n = useI18n();
  const ceremonies = useCeremonies(true);
  const label = ceremonyLabel(g.gig, ceremonies, i18n);
  if (!label) return null;
  return (
    <span className={cn('flex flex-wrap gap-1.5', className)}>
      {label.split(/\s*,\s*/).filter(Boolean).map((c) => (
        <span key={c} className="deva rounded-full bg-fill px-2.5 py-0.5 text-[12.5px] font-medium text-muted-strong">
          {c}
        </span>
      ))}
    </span>
  );
}

function needsMarks(g: HistoryGig) {
  return !g.complete && (g.gig.status === 'draft' || g.gig.status === 'reopened');
}

/** Computers: one compact, selectable row in the order list. */
function OrderSummary({ g, selected, onClick }: { g: HistoryGig; selected: boolean; onClick: () => void }) {
  const { t, formatDate } = useI18n();
  const route = gigHeadline(g.gig);
  const st = gigStatus(g.gig, t);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'flex w-full items-center gap-3 rounded-[18px] border p-3 text-left transition-colors',
        selected ? 'border-primary/40 bg-primary-soft/60 shadow-[0_6px_18px_rgb(24_40_90/0.10)]' : 'border-hairline bg-card hover:bg-fill/50',
      )}
    >
      <DateTile iso={g.gig.gig_date} formatDate={formatDate} />
      <span className="min-w-0 flex-1">
        <span className={cn('deva block truncate text-[15.5px] font-bold', route ? 'text-ink' : 'text-muted')}>{route ?? t('gigs.noRoute')}</span>
        <span className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-strong">
          <Pill tone={st.tone} className="h-5 px-1.5 text-[11px]">
            {st.label}
          </Pill>
          <span className="num">{t('hist.played', { n: g.played, total: g.seats.length })}</span>
        </span>
        <ShareBar share={g.average} className="mt-2" />
      </span>
      <span className="num shrink-0 text-[15px] font-bold text-ink">{pct(g.average)}</span>
    </button>
  );
}

function OrderHeaderDesktop({ g }: { g: HistoryGig }) {
  const { t, formatDate } = useI18n();
  const route = gigHeadline(g.gig);
  const st = gigStatus(g.gig, t);
  return (
    <div className="flex items-start gap-4 border-b border-hairline px-6 pb-4 pt-5">
      <DateTile iso={g.gig.gig_date} formatDate={formatDate} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <h2 className={cn('deva min-w-0 flex-1 truncate text-[22px] font-bold leading-tight', route ? 'text-ink' : 'text-muted')}>{route ?? t('gigs.noRoute')}</h2>
          <Pill tone={st.tone}>{st.label}</Pill>
        </div>
        <ProgramTags g={g} className="mt-2" />
      </div>
    </div>
  );
}

/** Phones: compact header that opens into the roll call. */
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
      className="overflow-hidden rounded-[18px] border border-hairline bg-card shadow-[0_1px_2px_rgb(20_32_66/0.04),0_6px_18px_rgb(20_32_66/0.05)]"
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
            {needsMarks(g) ? (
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
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden border-t border-hairline">
            <RollCallPanel g={g} instById={instById} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

function RollCallPanel({ g, instById }: { g: HistoryGig; instById: Map<string, Instrument> }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const editable = g.gig.status === 'draft' || g.gig.status === 'reopened';
  const unmarked = g.seats.filter((s) => !s.complete).length;

  return (
    <div className="space-y-3 p-3 lg:space-y-5 lg:p-6">
      {needsMarks(g) ? (
        <div className="flex items-start gap-2.5 rounded-[14px] bg-owes-bg/70 px-3 py-2.5 text-owes-fg lg:px-4 lg:py-3">
          <AlertCircle className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold leading-snug">{t('hist.incomplete')}</span>
            <span className="block text-[12.5px] leading-snug opacity-90">{t('hist.notFinishedBody')}</span>
          </span>
        </div>
      ) : null}

      <StatStrip
        items={[
          { icon: <Users className="h-[18px] w-[18px]" />, value: `${g.played} / ${g.seats.length}`, label: t('hist.playedLabel') },
          { ring: g.average, value: pct(g.average), label: t('hist.attendanceLabel') },
          unmarked > 0
            ? { icon: <AlertCircle className="h-[18px] w-[18px]" />, value: String(unmarked), label: t('hist.notMarked') }
            : { icon: <CircleCheck className="h-[18px] w-[18px]" />, value: '✓', label: t('hist.allMarked') },
        ]}
      />

      <SeatGrid seats={g.seats} instById={instById} />

      <div className="lg:flex lg:justify-end">
        {editable ? (
          <button
            type="button"
            onClick={() => navigate(`/gigs/${g.gig.id}`)}
            className="press flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-gradient-to-b from-[#2c4690] to-primary-ink px-6 text-[15.5px] font-semibold text-white shadow-[0_6px_16px_rgb(24_40_90/0.28)] lg:w-auto"
          >
            <CircleCheck className="h-5 w-5" />
            {t('hist.markAttendance')}
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button type="button" onClick={() => navigate(`/gigs/${g.gig.id}`)} className="press flex h-11 w-full items-center justify-center gap-1.5 rounded-[14px] bg-fill px-5 text-[14.5px] font-semibold text-primary lg:w-auto">
            {t('hist.openGig')}
            <ArrowUpRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Every musician with their % — one column on phones, two or three on computers. */
function SeatGrid({ seats, instById }: { seats: HistorySeat[]; instById: Map<string, Instrument> }) {
  const { t } = useI18n();
  const dot = (s: HistorySeat) => toneFor(s.instrumentId ? instById.get(s.instrumentId)?.color : s.guest ? 'guest' : null).dot;
  return (
    <ul className="grid overflow-hidden rounded-[14px] border border-hairline lg:grid-cols-2 lg:gap-px lg:bg-hairline 2xl:grid-cols-3">
      {seats.map((s) => (
        <li key={s.seatId} className={cn('border-b border-hairline bg-card px-3 py-2.5 last:border-b-0 lg:border-b-0 lg:px-4 lg:py-3', s.replaces && 'bg-replaced-bg/35')}>
          <div className="flex items-center gap-2.5">
            <span className="num w-[22px] shrink-0 text-right text-[12.5px] text-muted">{s.sr}</span>
            <span className={cn('h-2 w-2 shrink-0 rounded-full', dot(s))} />
            <span className="min-w-0 flex-1">
              <span className="deva block break-words text-[14.5px] font-semibold leading-snug text-ink">{s.name}</span>
              {s.replaces ? <span className="deva block text-[12px] text-replaced-fg">{t('hist.for', { name: s.replaces })}</span> : null}
            </span>
            <PctPill share={s.share} complete={s.complete} />
          </div>
          {s.complete ? <ShareBar share={s.share} className="ml-[42px] mt-2 w-auto" /> : null}
        </li>
      ))}
    </ul>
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
    <ul className="grid gap-2 lg:grid-cols-2 lg:gap-3 2xl:grid-cols-3">
      {rows.map((r, i) => {
        const m = members?.get(r.memberId);
        const name = r.entries[0]?.seat.name ?? m?.display_name_mr ?? '';
        const inst = m?.instrument_id ? instById.get(m.instrument_id) : undefined;
        const avg = r.gigs ? r.shareSum / r.gigs : 0;
        const open = openId === r.memberId;
        return (
          <motion.li
            key={r.memberId}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: Math.min(i, 12) * 0.02 }}
            className="self-start overflow-hidden rounded-[18px] border border-hairline bg-card shadow-[var(--shadow-card)]"
          >
            <button
              type="button"
              onClick={() => {
                tick(5);
                setOpenId(open ? null : r.memberId);
              }}
              aria-expanded={open}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-fill/40 lg:px-4 lg:py-3.5"
            >
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(inst?.color ?? (m?.member_type === 'guest' ? 'guest' : null)).dot)} />
              <span className="min-w-0 flex-1">
                <span className="deva block break-words text-[15px] font-semibold leading-snug text-ink">{name}</span>
                <span className="num mt-0.5 block text-[12.5px] text-muted">{t('hist.gigsCount', { n: r.gigs })}</span>
                <ShareBar share={avg} className="mt-1.5 max-w-[220px]" />
              </span>
              <PctPill share={avg} complete />
              <motion.span animate={{ rotate: open ? 90 : 0 }} transition={fluid} className="text-muted">
                <ChevronRight className="h-5 w-5" />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open ? (
                <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fluid} className="overflow-hidden bg-fill/40">
                  {r.entries.map(({ gig, seat }) => (
                    <li key={seat.seatId} className="flex items-center gap-3 border-t border-hairline px-3.5 py-2.5 pl-9">
                      <span className="num w-[84px] shrink-0 text-[13px] font-semibold text-ink">{formatDate(gig.gig.gig_date)}</span>
                      <span className="deva min-w-0 flex-1 truncate text-[13.5px] leading-snug text-muted-strong">{gigHeadline(gig.gig) ?? '—'}</span>
                      <PctPill share={seat.share} complete={seat.complete} />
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
