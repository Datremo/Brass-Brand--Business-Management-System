import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronRight, Search, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSheet } from '@/components/ui/sheet';
import { MemberEditSheet } from '@/features/settings/MemberEditSheet';
import { BrandBar, PageHero } from '@/components/PageTop';
import { LedgerArt } from '@/components/Art';
import { Card, Chip, EmptyState, Pill, Skeleton } from '@/components/ui/controls';
import { Input } from '@/components/ui/field';
import { useBalances, useInstruments, useMembers } from '@/data/hooks';
import type { Member } from '@/data/types';
import { useI18n } from '@/i18n';
import { toneFor } from '@/lib/instrument-colors';
import { balanceState, emptyBalance } from '@/lib/ledger';
import { formatRupees } from '@/lib/money';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'owed' | 'owes' | 'settled' | 'guests';

export function BalancePill({ netPaise, className }: { netPaise: number; className?: string }) {
  const { t } = useI18n();
  const st = balanceState(netPaise);
  if (st === 'band_owes') return <Pill tone="owed" className={className}>{t('ppl.bandOwes', { amt: formatRupees(netPaise) })}</Pill>;
  if (st === 'owes_band') return <Pill tone="owes" className={className}>{t('ppl.owesBand', { amt: formatRupees(-netPaise) })}</Pill>;
  return <Pill tone="settled" className={className}>{t('ppl.settled')}</Pill>;
}

export function PeopleList() {
  const { t, pick } = useI18n();
  const navigate = useNavigate();
  const members = useMembers({ includeArchived: true });
  const instruments = useInstruments(true);
  const balances = useBalances();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [inst, setInst] = useState<string | null>(null);
  const addSheet = useSheet<{ memberId?: string }>('member-edit');
  const active = members?.filter((m) => !m.archived_at).length ?? 0;

  const net = (m: Member) => balances?.byMember.get(m.id)?.netPaise ?? 0;

  const totals = useMemo(() => {
    let owed = 0;
    let owes = 0;
    for (const b of balances?.byMember.values() ?? []) {
      if (b.netPaise > 0) owed += b.netPaise;
      else owes -= b.netPaise;
    }
    return { owed, owes };
  }, [balances]);

  const list = useMemo(() => {
    if (!members) return undefined;
    const needle = q.trim().toLowerCase();
    return members.filter((m) => {
      // archived musicians stay visible only while they still have a balance
      if (m.archived_at && net(m) === 0) return false;
      if (needle && ![m.display_name_mr, m.display_name_en, m.nickname, String(m.register_sr_no ?? '')].some((s) => s?.toLowerCase().includes(needle))) return false;
      if (inst && m.instrument_id !== inst) return false;
      const n = net(m);
      switch (filter) {
        case 'owed':
          return n > 0;
        case 'owes':
          return n < 0;
        case 'settled':
          return n === 0;
        case 'guests':
          return m.member_type === 'guest';
        default:
          return true;
      }
    });
  }, [members, q, filter, inst, balances]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <BrandBar />
      <PageHero
        title={t('ppl.title')}
        subtitle={members ? t('ppl.sub', { n: active }) : undefined}
        action={
          <Button size="sm" onClick={() => addSheet.open({})}>
            <UserPlus className="h-4 w-4" />
            <span className="hidden sm:inline">{t('ppl.add')}</span>
          </Button>
        }
      />
      <main className="px-safe pb-8 lg:px-8">
        {members === undefined || balances === undefined ? (
          <div className="space-y-3 pt-4">
            <Skeleton className="h-20 rounded-[18px]" />
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <EmptyState
            art={<LedgerArt />}
            title={t('ppl.empty')}
            body={t('ppl.emptyBody')}
            action={
              <Button onClick={() => addSheet.open({})}>
                <UserPlus className="h-5 w-5" />
                {t('ppl.add')}
              </Button>
            }
          />
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:max-w-[560px]">
              <Card className="px-3.5 py-2.5 lg:p-4">
                <p className="text-[12.5px] font-medium text-muted">{t('ppl.crewOwed')}</p>
                <p className="font-display text-[22px] font-bold leading-[1.2] lg:text-[28px] text-owed-fg">{formatRupees(totals.owed)}</p>
              </Card>
              <Card className="px-3.5 py-2.5 lg:p-4">
                <p className="text-[12.5px] font-medium text-muted">{t('ppl.crewOwes')}</p>
                <p className="font-display text-[22px] font-bold leading-[1.2] lg:text-[28px] text-owes-fg">{formatRupees(totals.owes)}</p>
              </Card>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
              <Input type="search" className="deva pl-11" placeholder={t('ppl.search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('ppl.search')} />
            </div>

            <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1">
              {(['all', 'owed', 'owes', 'settled', 'guests'] as const).map((f) => (
                <Chip key={f} tone="neutral" selected={filter === f} onClick={() => setFilter(f)}>
                  {t(`ppl.filter.${f}`)}
                </Chip>
              ))}
            </div>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-1">
              {instruments?.map((i) => (
                <Chip key={i.id} selected={inst === i.id} onClick={() => setInst(inst === i.id ? null : i.id)}>
                  <span className={cn('h-2 w-2 rounded-full', toneFor(i.color).dot)} />
                  {pick(i.name_mr, i.name_en)}
                </Chip>
              ))}
            </div>

            {list!.length === 0 ? (
              <p className="py-14 text-center text-[15px] text-muted">{t('ppl.noMatch')}</p>
            ) : (
              <Card className="mb-4 mt-2 divide-y divide-hairline overflow-hidden lg:grid lg:grid-cols-2 lg:divide-y-0 lg:gap-px lg:bg-hairline">
                {list!.map((m) => {
                  const i = instruments?.find((x) => x.id === m.instrument_id);
                  return (
                    <button key={m.id} type="button" onClick={() => navigate(`/team/${m.id}`)} className="flex min-h-[54px] w-full items-center gap-3 bg-card px-3.5 py-1.5 lg:min-h-[64px] lg:py-2 text-left transition-colors hover:bg-fill/60 active:bg-fill">
                      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', toneFor(m.member_type === 'guest' ? 'guest' : i?.color).dot)} />
                      <span className="min-w-0 flex-1">
                        <span className="deva block break-words text-[15px] lg:text-[16px] font-medium leading-snug">
                          {pick(m.display_name_mr, m.display_name_en)}
                          {m.nickname ? <span className="text-muted"> ({m.nickname})</span> : null}
                        </span>
                        <span className="block break-words text-[12.5px] text-muted">
                          {m.member_type === 'guest' ? t('rp.guest') : `${m.register_sr_no ?? ''} · ${i ? pick(i.name_mr, i.name_en) : ''}`}
                        </span>
                      </span>
                      <BalancePill netPaise={balances!.byMember.get(m.id)?.netPaise ?? emptyBalance().netPaise} />
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                    </button>
                  );
                })}
              </Card>
            )}
          </>
        )}
      </main>
      <MemberEditSheet />
    </>
  );
}
