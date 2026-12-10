import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip, Segmented, Stepper } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { useBand, useCeremonies, useInstruments, useMembers, useRouteSuggestions } from '@/data/hooks';
import { addCeremonyType, createGig } from '@/data/repo';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { toneFor } from '@/lib/instrument-colors';
import { SESSION_PRESETS } from '@/lib/roster-seed';
import { cn, todayISO } from '@/lib/utils';

export const useNewGigSheet = () => useSheet('new-gig');

interface DraftSession {
  key: string;
  label_mr: string;
  label_en: string | null;
  weight: number;
}

export function RouteDatalist() {
  const routes = useRouteSuggestions();
  return (
    <datalist id="koli-routes">
      {routes.map((r) => (
        <option key={r} value={r} />
      ))}
    </datalist>
  );
}

export function NewGigSheet() {
  const sheet = useNewGigSheet();
  const i18n = useI18n();
  const { t, pick } = i18n;
  const toast = useToast();
  const navigate = useNavigate();
  const band = useBand();
  const ceremonies = useCeremonies();
  const instruments = useInstruments();
  const members = useMembers({ includeGuests: false });

  const [date, setDate] = useState(todayISO());
  const [title, setTitle] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cer, setCer] = useState<string[]>([]);
  const [newCer, setNewCer] = useState('');
  const [mode, setMode] = useState<'sessions' | 'direct'>('sessions');
  const [weightMode, setWeightMode] = useState<'equal' | 'custom'>('equal');
  const [sessions, setSessions] = useState<DraftSession[]>([]);
  const [customLabel, setCustomLabel] = useState('');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);

  // Fresh form each time the sheet opens.
  useEffect(() => {
    if (!sheet.isOpen) return;
    setDate(todayISO());
    setTitle('');
    setFrom('');
    setTo('');
    setCer([]);
    setMode('sessions');
    setWeightMode('equal');
    setSessions([]);
    setPicked(null);
  }, [sheet.isOpen]);

  const allIds = useMemo(() => (members ?? []).map((m) => m.id), [members]);
  const selected = picked ?? new Set(allIds);
  const fullBand = selected.size === allIds.length;

  const toggleSession = (label_mr: string, label_en: string | null) => {
    const exists = sessions.some((s) => s.label_mr === label_mr);
    setSessions(exists ? sessions.filter((s) => s.label_mr !== label_mr) : [...sessions, { key: `${label_mr}-${Date.now()}`, label_mr, label_en, weight: 1 }]);
  };

  const toggleCeremony = (id: string) => {
    const c = ceremonies?.find((x) => x.id === id);
    const on = !cer.includes(id);
    setCer(on ? [...cer, id] : cer.filter((x) => x !== id));
    // A ceremony with a matching session preset (हळद, वरात…) adds that session once.
    if (on && c && mode === 'sessions') {
      setSessions((ss) => (ss.some((s) => s.label_mr === c.label_mr) ? ss : [...ss, { key: `${c.label_mr}-${Date.now()}`, label_mr: c.label_mr, label_en: c.label_en, weight: 1 }]));
    }
  };

  const canStart = !busy && selected.size > 0 && (mode === 'direct' || sessions.length > 0) && !!date;

  const start = async () => {
    setBusy(true);
    try {
      const id = await createGig({
        gig_date: date,
        title,
        route_from: from,
        route_to: to,
        ceremony_type_ids: cer,
        attendance_mode: mode,
        weight_mode: mode === 'direct' ? 'equal' : weightMode,
        sessions: sessions.map((s) => ({ label_mr: s.label_mr, label_en: s.label_en, weight: weightMode === 'custom' ? s.weight : 1 })),
        memberIds: [...selected],
      });
      navigate(`/gigs/${id}`, { replace: true });
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const totalWeight = sessions.reduce((a, s) => a + (weightMode === 'custom' ? s.weight : 1), 0);
  const byInstrument = useMemo(() => {
    const map = new Map<string, NonNullable<typeof members>>();
    for (const m of members ?? []) map.set(m.instrument_id, [...(map.get(m.instrument_id) ?? []), m]);
    return map;
  }, [members]);

  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      full
      title={t('ng.title')}
      footer={
        <div className="pb-1">
          {mode === 'sessions' && sessions.length === 0 ? <p className="pb-2 text-center text-[13px] text-muted">{t('ng.noSessions')}</p> : null}
          <Button block size="lg" disabled={!canStart} onClick={start}>
            {t('ng.start')}
            <span className="num rounded-full bg-white/20 px-2 py-0.5 text-[13px]">{selected.size}</span>
          </Button>
        </div>
      }
    >
      <RouteDatalist />
      <section className="space-y-4">
        <h3 className="text-[15px] font-semibold text-muted-strong">{t('ng.when')}</h3>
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
              <Chip key={c.id} selected={cer.includes(c.id)} onClick={() => toggleCeremony(c.id)}>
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
      </section>

      <section className="mt-7 space-y-3">
        <h3 className="text-[15px] font-semibold text-muted-strong">{t('ng.mode')}</h3>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'sessions', label: t('ng.mode.sessions') },
            { value: 'direct', label: t('ng.mode.direct') },
          ]}
        />
        <p className="text-[13px] text-muted">{mode === 'sessions' ? t('ng.modeHint.sessions') : t('ng.modeHint.direct')}</p>
      </section>

      {mode === 'sessions' ? (
        <section className="mt-7 space-y-3">
          <h3 className="text-[15px] font-semibold text-muted-strong">{t('ng.sessions')}</h3>
          <div className="flex flex-wrap gap-2">
            {SESSION_PRESETS.map((p) => {
              const on = sessions.some((s) => s.label_mr === p.label_mr);
              return (
                <Chip key={p.label_mr} selected={on} onClick={() => toggleSession(p.label_mr, p.label_en)}>
                  {on ? <Check className="h-4 w-4" /> : null}
                  <span className="deva">{pick(p.label_mr, p.label_en)}</span>
                </Chip>
              );
            })}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!customLabel.trim()) return;
              toggleSession(customLabel.trim(), null);
              setCustomLabel('');
            }}
          >
            <Input className="deva" placeholder={t('ng.customSessionPh')} value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} aria-label={t('ng.customSession')} />
            <Button type="submit" variant="soft" size="icon" disabled={!customLabel.trim()} aria-label={t('ng.customSession')}>
              <Plus className="h-5 w-5" />
            </Button>
          </form>

          {sessions.length > 0 ? (
            <div className="space-y-2 rounded-[16px] bg-fill/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">{t('ng.weights')}</p>
                <Segmented
                  size="sm"
                  className="w-44"
                  value={weightMode}
                  onChange={setWeightMode}
                  options={[
                    { value: 'equal', label: t('ng.weights.equal') },
                    { value: 'custom', label: t('ng.weights.custom') },
                  ]}
                />
              </div>
              <ul className="divide-y divide-hairline">
                {sessions.map((s, idx) => {
                  const w = weightMode === 'custom' ? s.weight : 1;
                  return (
                    <li key={s.key} className="flex min-h-14 items-center gap-2">
                      <span className="num w-6 text-[13px] text-muted">{idx + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="deva block break-words leading-snug text-[15px] font-medium">{pick(s.label_mr, s.label_en)}</span>
                        <span className="num block text-[12px] text-muted">{t('ng.share', { pct: Math.round((w / totalWeight) * 100) })}</span>
                      </span>
                      {weightMode === 'custom' ? (
                        <Stepper value={s.weight} min={1} max={9} onChange={(v) => setSessions((cur) => cur.map((x) => (x.key === s.key ? { ...x, weight: v } : x)))} />
                      ) : null}
                      <button
                        type="button"
                        aria-label={t('action.remove')}
                        onClick={() => setSessions((cur) => cur.filter((x) => x.key !== s.key))}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-card"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[12px] text-muted">{weightMode === 'equal' ? t('ss.equalHint') : t('ss.customHint')}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="mt-7 space-y-3 pb-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-muted-strong">{t('ng.lineup')}</h3>
          <span className="num text-[13px] text-muted">
            {t('ng.selected', { n: selected.size })} · {t('ng.bandSharesNote', { n: band?.band_share_count ?? 0 })}
          </span>
        </div>
        <div className="flex gap-2">
          <Chip selected={fullBand} onClick={() => setPicked(null)}>
            {t('ng.fullBand', { n: allIds.length })}
          </Chip>
          <Chip selected={!fullBand} onClick={() => setPicked(new Set())}>
            {t('ng.pick')}
          </Chip>
        </div>
        {instruments?.map((inst) => {
          const list = byInstrument.get(inst.id) ?? [];
          if (!list.length) return null;
          const tone = toneFor(inst.color);
          return (
            <div key={inst.id}>
              <p className={cn('flex items-center gap-2 pb-1 pt-2 text-[13px] font-semibold', tone.text)}>
                <span className={cn('h-2 w-2 rounded-full', tone.dot)} />
                {pick(inst.name_mr, inst.name_en)}
              </p>
              <div className="flex flex-wrap gap-2">
                {list.map((m) => {
                  const on = selected.has(m.id);
                  return (
                    <Chip
                      key={m.id}
                      selected={on}
                      onClick={() => {
                        const next = new Set(selected);
                        if (on) next.delete(m.id);
                        else next.add(m.id);
                        setPicked(next);
                      }}
                    >
                      <span className="num text-[12px] text-muted">{m.register_sr_no}</span>
                      <span className="deva">{pick(m.display_name_mr, m.display_name_en)}</span>
                    </Chip>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </Sheet>
  );
}
