import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeIndianRupee, Calculator, CalendarRange, ChevronDown, ClipboardCheck, FileCheck2, HandCoins, Music2, Rocket, Search, UserPlus, Users,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { Input } from '@/components/ui/field';
import { useI18n } from '@/i18n';
import { formatRupees } from '@/lib/money';
import { computePayroll, type PayrollInput } from '@/lib/payroll';
import { cn } from '@/lib/utils';
import { HELP_TOPICS, type HelpTopic } from './help-content';

const ICONS: Record<HelpTopic['icon'], typeof Rocket> = {
  start: Rocket,
  gig: Music2,
  rollcall: ClipboardCheck,
  money: BadgeIndianRupee,
  calc: Calculator,
  guest: UserPlus,
  finish: FileCheck2,
  pay: HandCoins,
  history: CalendarRange,
  users: Users,
};

/** A small, real gig run through the same engine the app uses — so the guide can never disagree with the app. */
const EXAMPLE: PayrollInput = {
  mode: 'sessions',
  sessions: [
    { id: 's1', weight: 1 },
    { id: 's2', weight: 1 },
  ],
  seats: Array.from({ length: 10 }, (_, i) => ({
    id: `m${i + 1}`,
    memberId: `m${i + 1}`,
    shareWeightMilli: 1000,
    payMode: 'pool_share' as const,
    attendance: { s1: 'present' as const, s2: i < 8 ? ('present' as const) : ('absent' as const) },
  })),
  bandShareCount: 2,
  roundingUnitPaise: 1000,
  splitMode: 'pool_split',
  money: { totalCallPaise: 3_000_000, tipsOtherPaise: 200_000, busFarePaise: 150_000, otherExpensePaise: 50_000 },
};

function WorkedExample() {
  const { lang } = useI18n();
  const p = useMemo(() => computePayroll(EXAMPLE), []);
  const full = p.lines[0]!.amountPaise;
  const half = p.lines[9]!.amountPaise;
  const L = (en: string, mr: string) => (lang === 'mr' ? mr : en);
  const rows: { label: string; value: string; note?: string; strong?: boolean }[] = [
    { label: L('Total call + tips', 'टोटल कॉल + बक्षीस'), value: formatRupees(p.inflowPaise), note: '₹30,000 + ₹2,000' },
    { label: L('− Total deductions', '− एकूण खर्च'), value: `−${formatRupees(p.expensesPaise)}`, note: L('bus ₹1,500 + other ₹500', 'बस ₹1,500 + इतर ₹500') },
    { label: L('Net to share', 'वाटायची रक्कम'), value: formatRupees(p.netPoolPaise), strong: true },
    {
      label: L('Total shares', 'एकूण हिस्से'),
      value: '11',
      note: L('8 musicians × 1 + 2 musicians × ½ + 2 band shares = 8 + 1 + 2', '8 वादक × 1 + 2 वादक × ½ + बँडचे 2 हिस्से = 8 + 1 + 2'),
    },
    { label: L('One full share', 'एक पूर्ण हिस्सा'), value: formatRupees(p.perFullSharePaise), note: L('₹30,000 ÷ 11 = ₹2,727.27 → rounded down to ₹10', '₹30,000 ÷ 11 = ₹2,727.27 → ₹10 पर्यंत खाली'), strong: true },
    { label: L('Musician at 100% (both sessions)', '100% हजर (दोन्ही सत्रे)'), value: formatRupees(full), note: L('× 8 musicians', '× 8 वादक') },
    { label: L('Musician at 50% (one session)', '50% हजर (एक सत्र)'), value: formatRupees(half), note: L('₹1,363.63 → rounded down, × 2 musicians', '₹1,363.63 → खाली पूर्णांक, × 2 वादक') },
    { label: L('Paid to musicians', 'वादकांना वाटप'), value: formatRupees(p.memberPayoutsPaise) },
    {
      label: L('Band fund', 'बँड फंड'),
      value: formatRupees(p.bandFundPaise),
      note: L(
        `2 band shares ${formatRupees(p.bandSharesPaise)} + rounding leftovers ${formatRupees(p.roundingRemainderPaise)} · printed as rows 30 & 31: ${p.bandRowsPaise.map((r) => formatRupees(r)).join(' + ')}`,
        `बँडचे 2 हिस्से ${formatRupees(p.bandSharesPaise)} + पूर्णांक शिल्लक ${formatRupees(p.roundingRemainderPaise)} · पत्रकावर ओळ 30 व 31: ${p.bandRowsPaise.map((r) => formatRupees(r)).join(' + ')}`,
      ),
      strong: true,
    },
  ];
  return (
    <section className="card overflow-hidden">
      <div className="glass-dark px-4 py-3.5">
        <p className="text-[15.5px] font-semibold text-white">{L('Worked example', 'उदाहरणासह हिशोब')}</p>
        <p className="text-[13px] leading-snug text-white/70">
          {L('10 musicians, 2 sessions. 8 played both, 2 played one. 2 band shares, rounding ₹10.', '10 वादक, 2 सत्रे. 8 जणांनी दोन्ही, 2 जणांनी एक वाजवले. बँडचे 2 हिस्से, ₹10 पूर्णांक.')}
        </p>
      </div>
      <ol className="divide-y divide-hairline">
        {rows.map((r, i) => (
          <li key={i} className={cn('flex items-start gap-3 px-4 py-2.5', r.strong && 'bg-primary-soft/40')}>
            <span className="num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fill text-[12px] font-semibold text-muted-strong">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-[14.5px] leading-snug', r.strong ? 'font-semibold text-ink' : 'text-muted-strong')}>{r.label}</span>
              {r.note ? <span className="num block text-[12.5px] leading-snug text-muted">{r.note}</span> : null}
            </span>
            <span className={cn('num shrink-0 text-[15px]', r.strong ? 'font-bold text-ink' : 'font-semibold')}>{r.value}</span>
          </li>
        ))}
      </ol>
      <p className="border-t border-hairline px-4 py-2.5 text-[12.5px] text-present-fg">
        {L('Check', 'तपासणी')}: {formatRupees(p.memberPayoutsPaise)} + {formatRupees(p.bandFundPaise)} + {formatRupees(p.expensesPaise)} = {formatRupees(p.inflowPaise)} ✓
      </p>
    </section>
  );
}

function Topic({ topic, open, onToggle }: { topic: HelpTopic; open: boolean; onToggle: () => void }) {
  const { lang } = useI18n();
  const Icon = ICONS[topic.icon];
  return (
    <li className="card overflow-hidden">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-ink">
          <Icon className="h-5 w-5" />
        </span>
        <span className="flex-1 text-[15.5px] font-semibold leading-snug text-ink">{topic.title[lang]}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ type: 'spring', stiffness: 320, damping: 30 }} className="text-muted">
          <ChevronDown className="h-5 w-5" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 34 }}
            className="overflow-hidden"
          >
            <div className="space-y-2 border-t border-hairline px-4 pb-4 pt-3 text-[14.5px] leading-relaxed text-ink">
              {topic.body[lang].map((para, i) =>
                para.startsWith('• ') ? (
                  <p key={i} className="flex gap-2 pl-1">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brass" />
                    <span>{para.slice(2)}</span>
                  </p>
                ) : (
                  <p key={i}>{para}</p>
                ),
              )}
              {topic.id === 'calc' ? (
                <div className="pt-2">
                  <WorkedExample />
                </div>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

export function HelpScreen() {
  const { t, lang } = useI18n();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>('start');
  const needle = q.trim().toLowerCase();
  const topics = needle
    ? HELP_TOPICS.filter((h) => [h.title.en, h.title.mr, ...h.body.en, ...h.body.mr].some((s) => s.toLowerCase().includes(needle)))
    : HELP_TOPICS;
  return (
    <>
      <AppHeader large title={t('help.title')} subtitle={t('help.subtitle')} />
      <main className="px-safe mx-auto max-w-[760px] pb-10 lg:px-8">
        <label className="relative mt-3 block">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('help.search')} aria-label={t('help.search')} className={cn('pl-10', lang === 'mr' && 'deva')} />
        </label>
        <ul className="mt-3 space-y-2.5">
          {topics.map((h) => (
            <Topic key={h.id} topic={h} open={needle ? true : open === h.id} onToggle={() => setOpen(open === h.id ? null : h.id)} />
          ))}
        </ul>
        {topics.length === 0 ? <p className="py-12 text-center text-[15px] text-muted">{t('help.noMatch')}</p> : null}
      </main>
    </>
  );
}
