import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { AlertTriangle, Check, ChevronRight, Download, KeyRound, LogOut, Plus, RefreshCw, ShieldCheck, ShieldAlert, UserMinus, X } from 'lucide-react';
import { MIN_PASSWORD, useAuth } from '@/auth/AuthProvider';
import { AppHeader } from '@/components/AppHeader';
import { InstallCard, useInstall } from '@/components/InstallPrompt';
import { Button } from '@/components/ui/button';
import { Card, Chip, SectionTitle, Segmented, Stepper, Switch } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/field';
import { Sheet, useSheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { buildBackupFiles } from '@/data/backup';
import { getSyncEngine } from '@/data/finalize';
import { useAuditLogs, useBand, useCeremonies, useInstruments, useMembers, useOperators, usePersisted, useSyncStatus } from '@/data/hooks';
import { addOperator, revokeOperator } from '@/data/operators';
import { addCeremonyType, addInstrument, archiveCeremonyType, ensureReferenceData, updateBand, updateInstrument } from '@/data/repo';
import type { Band } from '@/data/types';
import { useI18n } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { saveOrShareFile } from '@/lib/download';
import { toneFor } from '@/lib/instrument-colors';
import { cn } from '@/lib/utils';
import { MemberEditSheet } from './MemberEditSheet';
import { presetOf, REGISTER_LABELS, resolvePrefs, SHEET_PARTS, SHEET_PRESETS, type RegisterPrefs, type SheetLang } from '@/features/export/register-labels';

function useRun() {
  const toast = useToast();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.show(ok, { tone: 'success' });
    } catch (e) {
      toast.show(t(errorKey(e)), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function SettingsScreen() {
  const { t, lang, setLang } = useI18n();
  const auth = useAuth();
  const location = useLocation();
  const band = useBand();
  const s = auth.state;
  const isOwner = s.status === 'ready'; // one role: every signed-in account is an admin
  const isDemo = s.status === 'ready' && s.isDemo;

  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [location.hash]);

  return (
    <>
      <AppHeader large title={t('set.title')} />
      {/* Phones: one column. Desktop: two balanced columns of sections. */}
      <main className="px-safe mx-auto max-w-[640px] pb-8 lg:max-w-none lg:columns-2 lg:gap-8 lg:px-8 [&>section]:break-inside-avoid">
        <section>
          <AccountSection />
        </section>
        <section>
          <SectionTitle>{t('set.language')}</SectionTitle>
          <Segmented
            value={lang}
            onChange={setLang}
            options={[
              { value: 'mr', label: 'मराठी' },
              { value: 'en', label: 'English' },
            ]}
          />
        </section>
        {band ? (
          <section>
            <BandSection band={band} isOwner={isOwner} />
          </section>
        ) : null}
        {band ? (
          <section>
            <SheetSection band={band} />
          </section>
        ) : null}
        <section>
          <UsersSection />
        </section>
        <section>
          <RosterSection isOwner={isOwner} />
        </section>
        <section>
          <InstrumentsSection isOwner={isOwner} />
        </section>
        <section>
          <CeremoniesSection isOwner={isOwner} />
        </section>
        {!isDemo ? (
          <section>
            <SyncSection />
          </section>
        ) : null}
        <section>
          <AppSection />
        </section>
        <section>
          <BackupSection />
        </section>
        <section>
          <AuditSection />
        </section>
      </main>
      <MemberEditSheet />
      <ChangePasswordSheet />
    </>
  );
}

function AccountSection() {
  const { t } = useI18n();
  const auth = useAuth();
  const toast = useToast();
  const pw = useSheet('change-password');
  const s = auth.state;
  if (s.status !== 'ready') return null;
  return (
    <>
      <SectionTitle>{t('set.account')}</SectionTitle>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brass-soft text-[16px] font-bold uppercase text-brass-ink">{s.email.slice(0, 1)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] text-muted">{t('set.signedInAsAdmin')}</p>
            <p className="break-all text-[15px] font-semibold text-ink">{s.email}</p>
          </div>
          <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-1 text-[12px] font-semibold text-primary-ink">{t('common.admin')}</span>
        </div>
        {s.isDemo ? <p className="mt-3 rounded-xl bg-brass-soft/60 px-3 py-2 text-[13px] text-brass-ink">{t('common.demo')}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => pw.open()}>
            <KeyRound className="h-4 w-4" />
            {t('set.changePassword')}
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await auth.signOut();
              } catch (e) {
                const n = e instanceof Error ? e.message : '';
                toast.show(t('auth.signOutPending', { n }), { tone: 'error', ms: 5000 });
              }
            }}
          >
            <LogOut className="h-4 w-4" />
            {t('auth.signOut')}
          </Button>
        </div>
      </Card>
    </>
  );
}

function ChangePasswordSheet() {
  const { t } = useI18n();
  const auth = useAuth();
  const sheet = useSheet('change-password');
  const { run, busy } = useRun();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  return (
    <Sheet
      open={sheet.isOpen}
      onClose={sheet.close}
      title={t('set.changePassword')}
      footer={
        <Button
          block
          size="lg"
          disabled={busy || a.length < MIN_PASSWORD || a !== b}
          onClick={() =>
            run(async () => {
              await auth.updatePassword(a);
              setA('');
              setB('');
              sheet.close();
            }, t('set.passwordChanged'))
          }
        >
          {t('action.save')}
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label={t('auth.newPassword')} hint={t('auth.passwordHint')}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />}
        </Field>
        <Field label={t('auth.confirmPassword')} error={b && a !== b ? t('auth.passwordsDiffer') : undefined}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />}
        </Field>
      </div>
    </Sheet>
  );
}

function SheetSection({ band }: { band: Band }) {
  const { t } = useI18n();
  const { run } = useRun();
  const instruments = useInstruments();
  const members = useMembers();
  const prefs = resolvePrefs(band.register_prefs);
  const preset = presetOf(prefs);
  const save = (next: RegisterPrefs) => run(() => updateBand({ register_prefs: next }));
  const L = REGISTER_LABELS[prefs.headings];
  const sample = (members ?? []).filter((m) => m.member_type === 'core' && !m.archived_at).slice(0, 2);
  const inst = (id: string | null) => {
    const i = instruments?.find((x) => x.id === id);
    return i ? (prefs.instruments === 'en' ? i.name_en || i.name_mr : i.name_mr) : '';
  };
  return (
    <>
      <SectionTitle>{t('set.sheet')}</SectionTitle>
      <Card className="p-4">
        <p className="text-[13.5px] text-muted-strong">{t('set.sheetHint')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {SHEET_PRESETS.map((p) => (
            <Chip key={p.id} selected={preset === p.id} onClick={() => save(p.prefs)}>
              {t(`set.preset.${p.id}`)}
            </Chip>
          ))}
          {preset === 'custom' ? <Chip selected>{t('set.preset.custom')}</Chip> : null}
        </div>
        <ul className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline">
          {SHEET_PARTS.map((part) => (
            <li key={part} className="flex items-center justify-between gap-3 px-3.5 py-2">
              <span className="text-[14.5px] font-medium text-ink">{t(`set.part.${part}`)}</span>
              <Segmented
                size="sm"
                className="w-[168px] shrink-0"
                value={prefs[part]}
                onChange={(v: SheetLang) => save({ ...prefs, [part]: v })}
                options={[
                  { value: 'mr', label: 'मराठी' },
                  { value: 'en', label: 'English' },
                ]}
              />
            </li>
          ))}
        </ul>
        {/* Live miniature of the register header and two rows */}
        <p className="mb-1.5 mt-4 px-1 text-[12.5px] font-semibold text-muted">{t('set.sheetPreview')}</p>
        <div className="overflow-hidden rounded-xl border border-hairline-strong bg-white p-3 text-[12px] text-ink shadow-[var(--shadow-card)]">
          <p className="deva text-center text-[15px] font-bold">{prefs.band_name === 'en' && band.name_en ? band.name_en : band.name_mr}</p>
          <p className="text-center text-[10.5px] text-muted">{L.title}</p>
          <table className="mt-2 w-full border-collapse text-[11.5px]">
            <thead>
              <tr className="bg-[#f1f5f9]">
                {[L.sr, L.instrument, L.name, L.attendance, L.amount].map((h) => (
                  <th key={h} className="border border-[#cbd5e1] px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sample.map((m, i) => (
                <tr key={m.id}>
                  <td className="border border-[#cbd5e1] px-1.5 py-1">{m.register_sr_no ?? i + 1}</td>
                  <td className="border border-[#cbd5e1] px-1.5 py-1">{inst(m.instrument_id)}</td>
                  <td className="border border-[#cbd5e1] px-1.5 py-1">{prefs.names === 'en' && m.display_name_en ? m.display_name_en : m.display_name_mr}</td>
                  <td className="border border-[#cbd5e1] px-1.5 py-1">100%</td>
                  <td className="border border-[#cbd5e1] px-1.5 py-1 text-right font-semibold">990</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1.5 text-[10.5px] text-muted">
            {L.total} · {L.net} · {L.bandFund}
          </p>
        </div>
      </Card>
    </>
  );
}

function UsersSection() {
  const { t } = useI18n();
  const { run, busy } = useRun();
  const operators = useOperators();
  const auth = useAuth();
  const me = auth.state.status === 'ready' ? auth.state.email : '';
  const [email, setEmail] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const active = (operators ?? []).filter((o) => !o.revoked_at);
  return (
    <>
      <SectionTitle>
        {t('set.users')} <span className="num font-normal text-muted">· {active.length}</span>
      </SectionTitle>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-hairline">
          {active.map((o) => (
            <li key={o.id} className="flex min-h-14 flex-wrap items-center gap-3 px-3.5 py-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[14px] font-bold uppercase text-primary-ink">{o.email.slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block break-all text-[15px] font-medium">{o.email}</span>
                <span className="block text-[12.5px] text-muted">
                  {t('common.admin')}
                  {o.email === me ? ` · ${t('set.you')}` : ''}
                </span>
              </span>
              {o.email !== me && active.length > 1 && confirmId !== o.id ? (
                <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => setConfirmId(o.id)}>
                  <UserMinus className="h-4 w-4" />
                  {t('set.remove')}
                </Button>
              ) : null}
              {confirmId === o.id ? (
                <div role="alertdialog" aria-label={t('set.revokeAsk', { email: o.email })} className="basis-full rounded-xl bg-cancelled-bg/60 p-3">
                  <p className="text-[14px] text-cancelled-fg [overflow-wrap:anywhere]">{t('set.revokeAsk', { email: o.email })}</p>
                  <div className="mt-2.5 flex gap-2">
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => setConfirmId(null)}>
                      {t('action.cancel')}
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1 bg-danger hover:bg-[#9f1239]"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await revokeOperator(o.id);
                          setConfirmId(null);
                        }, t('set.userRemoved'))
                      }
                    >
                      {t('set.revokeYes')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2 border-t border-hairline p-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await addOperator(email);
              setEmail('');
            }, t('set.userAdded'));
          }}
        >
          <Input type="email" inputMode="email" autoCapitalize="none" placeholder={t('set.userEmail')} value={email} onChange={(e) => setEmail(e.target.value)} aria-label={t('set.addUser')} />
          <Button type="submit" variant="soft" disabled={busy || !email.includes('@')} className="shrink-0">
            <Plus className="h-4 w-4" />
            {t('set.addUser')}
          </Button>
        </form>
        <p className="border-t border-hairline px-3.5 py-2.5 text-[13px] text-muted">{t('set.usersHint')}</p>
      </Card>
    </>
  );
}

function BandSection({ band, isOwner }: { band: Band; isOwner: boolean }) {
  const { t, formatDate } = useI18n();
  const { run } = useRun();
  const [nameMr, setNameMr] = useState(band.name_mr);
  const [nameEn, setNameEn] = useState(band.name_en ?? '');
  useEffect(() => {
    setNameMr(band.name_mr);
    setNameEn(band.name_en ?? '');
  }, [band.name_mr, band.name_en]);
  const disabled = !isOwner;

  return (
    <>
      <SectionTitle>{t('set.band')}</SectionTitle>
      <Card className="space-y-4 p-4">
        {disabled ? <p className="rounded-[12px] bg-fill px-3 py-2 text-[13px] text-muted-strong">{t('common.ownerOnly')}</p> : null}
        <Field label={t('ob.nameMr')}>
          {(id) => <Input id={id} className="deva" disabled={disabled} value={nameMr} onChange={(e) => setNameMr(e.target.value)} onBlur={() => nameMr.trim() && nameMr !== band.name_mr && run(() => updateBand({ name_mr: nameMr.trim() }))} />}
        </Field>
        <Field label={t('ob.nameEn')}>
          {(id) => <Input id={id} disabled={disabled} value={nameEn} onChange={(e) => setNameEn(e.target.value)} onBlur={() => nameEn !== (band.name_en ?? '') && run(() => updateBand({ name_en: nameEn.trim() || null }))} />}
        </Field>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">{t('ob.bandShares')}</p>
            <p className="max-w-[26ch] text-[13px] text-muted">{t('ob.bandSharesHint')}</p>
          </div>
          <div className={cn(disabled && 'pointer-events-none opacity-50')}>
            <Stepper value={band.band_share_count} min={0} max={6} onChange={(v) => run(() => updateBand({ band_share_count: v }))} />
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('set.pay')} · {t('ob.rounding')}</p>
          <div className={cn(disabled && 'pointer-events-none opacity-50')}>
            <Segmented
              value={String(band.rounding_unit_paise) as '1000' | '100'}
              onChange={(v) => run(() => updateBand({ rounding_unit_paise: Number(v) as 100 | 1000 }))}
              options={[
                { value: '1000', label: t('ob.round10') },
                { value: '100', label: t('ob.round1') },
              ]}
            />
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('set.split')}</p>
          <div className={cn(disabled && 'pointer-events-none opacity-50')}>
            <Segmented
              value={band.split_mode}
              onChange={(v) => run(() => updateBand({ split_mode: v }))}
              options={[
                { value: 'pool_split', label: t('set.split.pool') },
                { value: 'fixed_per_head', label: t('set.split.fixed') },
              ]}
            />
          </div>
          <p className="text-[13px] text-muted">{band.split_mode === 'pool_split' ? t('set.split.poolHint') : t('set.split.fixedHint')}</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="season-start" className="text-sm font-medium">{t('set.seasonStart')}</label>
          <select
            id="season-start"
            value={band.season_start_month}
            onChange={(e) => run(() => updateBand({ season_start_month: Number(e.target.value) }))}
            className="h-12 w-full rounded-[13px] border border-hairline-strong bg-card/90 px-3.5 text-[16px]"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {formatDate(`2026-${String(i + 1).padStart(2, '0')}-01`, { month: 'long' })}
              </option>
            ))}
          </select>
          <p className="text-[13px] text-muted">{t('set.seasonHint', { month: formatDate(`2026-${String(band.season_start_month).padStart(2, '0')}-01`, { month: 'long' }) })}</p>
        </div>
        <p className="text-[12.5px] text-muted">{t('set.snapshotHint')}</p>
      </Card>
    </>
  );
}

function RosterSection({ isOwner }: { isOwner: boolean }) {
  const { t, pick } = useI18n();
  const [archived, setArchived] = useState(false);
  const members = useMembers({ includeArchived: archived, includeGuests: false });
  const instruments = useInstruments(true);
  const edit = useSheet<{ memberId?: string }>('member-edit');
  return (
    <>
      <SectionTitle
        action={
          isOwner ? (
            <button type="button" onClick={() => edit.open({})} className="flex h-10 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-primary active:bg-primary-soft">
              <Plus className="h-4 w-4" />
              {t('set.addMember')}
            </button>
          ) : undefined
        }
      >
        {t('set.roster')} · <span className="num">{t('set.rosterCount', { n: members?.filter((m) => !m.archived_at).length ?? 0 })}</span>
      </SectionTitle>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-hairline">
          {members?.map((m) => {
            const inst = instruments?.find((i) => i.id === m.instrument_id);
            return (
              <li key={m.id}>
                <button type="button" onClick={() => edit.open({ memberId: m.id })} className={cn('flex min-h-14 w-full items-center gap-3 px-3.5 text-left active:bg-fill', m.archived_at && 'opacity-55')}>
                  <span className="num w-6 text-[13px] text-muted">{m.register_sr_no}</span>
                  <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(inst?.color).dot)} />
                  <span className="deva min-w-0 flex-1 break-words leading-snug text-[15px] font-medium">{pick(m.display_name_mr, m.display_name_en)}</span>
                  {m.share_weight !== 1 ? <span className="num rounded-full bg-primary-soft px-2 py-0.5 text-[12px] font-semibold text-primary-ink">×{m.share_weight}</span> : null}
                  <ChevronRight className="h-4 w-4 text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-hairline px-3.5">
          <Switch checked={archived} onChange={setArchived} label={t('set.showArchived')} />
        </div>
      </Card>
    </>
  );
}

function InstrumentsSection({ isOwner }: { isOwner: boolean }) {
  const { t, pick } = useI18n();
  const { run, busy } = useRun();
  const instruments = useInstruments(true);
  const [nameMr, setNameMr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const canAdd = !!(nameMr.trim() || nameEn.trim());
  return (
    <>
      <SectionTitle>{t('set.instruments')}</SectionTitle>
      <Card className="p-3.5">
        <p className="mb-2.5 text-[13px] text-muted">{t('set.instrumentsHint')}</p>
        <div className="flex flex-wrap gap-2">
          {instruments?.map((i) => (
            <Chip key={i.id} selected={!i.archived_at} onClick={() => isOwner && run(() => updateInstrument(i.id, { archived_at: i.archived_at ? null : new Date().toISOString() }))}>
              <span className={cn('h-2 w-2 rounded-full', toneFor(i.color).dot)} />
              {pick(i.name_mr, i.name_en)}
            </Chip>
          ))}
        </div>
        {isOwner ? (
          <form
            className="mt-4 space-y-2 rounded-[16px] bg-fill/60 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canAdd) return;
              void run(async () => {
                await addInstrument(nameMr.trim() || nameEn.trim(), nameEn.trim() || null);
                setNameMr('');
                setNameEn('');
              });
            }}
          >
            <p className="text-[14px] font-semibold text-ink">{t('set.addInstrument')}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input className="deva" placeholder={t('set.instrumentMr')} value={nameMr} onChange={(e) => setNameMr(e.target.value)} aria-label={t('set.instrumentMr')} />
              <Input placeholder={t('set.instrumentEn')} value={nameEn} onChange={(e) => setNameEn(e.target.value)} aria-label={t('set.instrumentEn')} />
            </div>
            <Button type="submit" variant="soft" block disabled={busy || !canAdd}>
              <Plus className="h-5 w-5" />
              {t('set.addInstrument')}
            </Button>
          </form>
        ) : null}
      </Card>
    </>
  );
}

function CeremoniesSection({ isOwner }: { isOwner: boolean }) {
  const { t, pick } = useI18n();
  const { run, busy } = useRun();
  const ceremonies = useCeremonies(true);
  const [label, setLabel] = useState('');
  useEffect(() => {
    if (isOwner && ceremonies && ceremonies.length === 0) void ensureReferenceData();
  }, [isOwner, ceremonies]);
  return (
    <>
      <SectionTitle>{t('set.ceremonies')}</SectionTitle>
      <Card className="p-3.5">
        <div className="flex flex-wrap gap-2">
          {ceremonies?.map((c) => (
            <Chip key={c.id} selected={!c.archived_at} onClick={() => isOwner && run(() => archiveCeremonyType(c.id, !c.archived_at))}>
              <span className="deva">{pick(c.label_mr, c.label_en)}</span>
              {isOwner && !c.archived_at ? <X className="h-3.5 w-3.5 opacity-60" /> : null}
            </Chip>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label.trim()) return;
            void run(async () => {
              await addCeremonyType(label.trim(), null);
              setLabel('');
            });
          }}
        >
          <Input className="deva" placeholder={t('ng.newCeremonyPh')} value={label} onChange={(e) => setLabel(e.target.value)} aria-label={t('set.addCeremony')} />
          <Button type="submit" size="icon" variant="soft" disabled={busy || !label.trim()} aria-label={t('set.addCeremony')}>
            <Plus className="h-5 w-5" />
          </Button>
        </form>
      </Card>
    </>
  );
}

function SyncSection() {
  const { t, formatDate } = useI18n();
  const status = useSyncStatus();
  const persisted = usePersisted();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SectionTitle>
        <span id="sync" className="scroll-mt-24">
          {t('set.sync')}
        </span>
      </SectionTitle>
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-medium">
              {status?.state === 'offline' ? t('sync.offline') : status?.state === 'error' ? t('sync.error') : status?.pending ? t('sync.syncing') : t('sync.synced')}
            </p>
            <p className="num text-[13px] text-muted">
              {status?.pending ? t('sync.pending', { n: status.pending }) : status?.lastSyncAt ? t('sync.lastSync', { time: formatDate(status.lastSyncAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : t('sync.never')}
            </p>
          </div>
          <Button
            size="sm"
            variant="soft"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await getSyncEngine()?.syncNow();
              } finally {
                setBusy(false);
              }
            }}
          >
            <RefreshCw className={cn('h-4 w-4', busy && 'animate-spin')} />
            {t('sync.syncNow')}
          </Button>
        </div>
        {status?.lastError && status.state === 'error' ? <p className="text-[13px] text-danger">{status.lastError}</p> : null}
        <p className={cn('flex items-center gap-2 text-[13px]', persisted ? 'text-present-fg' : 'text-warning-fg')}>
          {persisted ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
          {persisted ? t('sync.persisted') : t('sync.notPersisted')}
        </p>
        {status?.attention.length ? (
          <div className="rounded-[14px] bg-warning-bg p-3 text-warning-fg">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <AlertTriangle className="h-4 w-4" />
              {t('sync.attention')}
            </p>
            <p className="mt-1 text-[13px]">{t('sync.attentionBody')}</p>
            <ul className="mt-2 space-y-1 text-[12.5px]">
              {status.attention.slice(0, 8).map((a) => (
                <li key={a.id} className="truncate">
                  {a.table} · {a.message}
                </li>
              ))}
            </ul>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => void getSyncEngine()?.dismissAttention()}>
              {t('sync.dismiss')}
            </Button>
          </div>
        ) : null}
      </Card>
    </>
  );
}

function AppSection() {
  const { t } = useI18n();
  const install = useInstall();
  return (
    <>
      <SectionTitle>{t('set.app')}</SectionTitle>
      <Card className="space-y-3 p-4">
        {install.standalone ? (
          <p className="flex items-center gap-2 text-[15px] text-present-fg">
            <Check className="h-5 w-5" />
            {t('set.installed')}
          </p>
        ) : (
          <InstallCard compact />
        )}
        <p className="num text-[13px] text-muted">{t('set.version', { v: __APP_VERSION__ })}</p>
      </Card>
    </>
  );
}

function BackupSection() {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SectionTitle>{t('set.backup')}</SectionTitle>
      <Card className="space-y-3 p-4">
        <p className="text-[14px] text-muted-strong">{t('set.backupBody')}</p>
        <Button
          block
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const { zip, snapshot } = await buildBackupFiles();
              await saveOrShareFile(zip, { title: zip.name });
              toast.show(snapshot.source === 'this-phone' ? t('set.backupFromPhone') : t('set.backupDone'), { tone: 'success' });
            } catch (e) {
              toast.show(t(errorKey(e)), { tone: 'error' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download className="h-5 w-5" />
          {t('set.backupButton')}
        </Button>
      </Card>
    </>
  );
}

function AuditSection() {
  const { t, formatDate } = useI18n();
  const logs = useAuditLogs(20);
  return (
    <>
      <SectionTitle>{t('set.audit')}</SectionTitle>
      <Card className="overflow-hidden">
        {!logs?.length ? (
          <p className="px-4 py-6 text-center text-[14px] text-muted">{t('set.auditEmpty')}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {logs.map((l) => (
              <li key={l.id} className="px-3.5 py-2.5">
                <p className="text-[14px] font-medium">
                  {l.action} · <span className="text-muted-strong">{l.table_name}</span>
                </p>
                {l.reason ? <p className="deva text-[13.5px] text-ink">“{l.reason}”</p> : null}
                <p className="text-[12px] text-muted">
                  {formatDate(l.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {l.actor_email ?? '—'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
