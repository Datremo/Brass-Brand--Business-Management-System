/** Words printed on the A4 register and the WhatsApp text, per sheet language. */
export type SheetLang = 'mr' | 'en';
export type SheetPart = 'band_name' | 'headings' | 'instruments' | 'names' | 'ceremonies';
export type RegisterPrefs = Record<SheetPart, SheetLang>;

export const SHEET_PARTS: SheetPart[] = ['band_name', 'headings', 'instruments', 'names', 'ceremonies'];

export const SHEET_PRESETS: { id: 'paper' | 'mixed' | 'english'; prefs: RegisterPrefs }[] = [
  { id: 'paper', prefs: { band_name: 'mr', headings: 'mr', instruments: 'mr', names: 'mr', ceremonies: 'mr' } },
  { id: 'mixed', prefs: { band_name: 'mr', headings: 'mr', instruments: 'en', names: 'mr', ceremonies: 'mr' } },
  { id: 'english', prefs: { band_name: 'en', headings: 'en', instruments: 'en', names: 'en', ceremonies: 'en' } },
];

/** Missing or unknown values fall back to Marathi, the paper register. */
export function resolvePrefs(raw: Partial<Record<string, unknown>> | null | undefined): RegisterPrefs {
  const out = { ...SHEET_PRESETS[0]!.prefs };
  for (const k of SHEET_PARTS) if (raw?.[k] === 'en' || raw?.[k] === 'mr') out[k] = raw[k] as SheetLang;
  return out;
}

export function presetOf(p: RegisterPrefs): 'paper' | 'mixed' | 'english' | 'custom' {
  return SHEET_PRESETS.find((s) => SHEET_PARTS.every((k) => s.prefs[k] === p[k]))?.id ?? 'custom';
}

export interface RegisterLabels {
  title: string;
  date: string;
  place: string;
  routeJoin: string;
  sessions: string;
  sr: string;
  instrument: string;
  name: string;
  attendance: string;
  amount: string;
  fixed: string;
  bandRow: string;
  bandShare: (n: number) => string;
  leftover: string;
  inclLeftover: (amount: string) => string;
  insteadOf: (name: string) => string;
  totalCall: string;
  bus: string;
  tips: string;
  tipsShort: string;
  other: string;
  total: string;
  net: string;
  bandFund: string;
  musicians: string;
  expenses: string;
  deductions: string;
  finalized: string;
  revision: (n: number) => string;
  cancelled: string;
  draft: string;
  draftText: string;
  poolSplit: string;
  fixedRate: string;
  rounding: (rupees: number) => string;
}

export const REGISTER_LABELS: Record<SheetLang, RegisterLabels> = {
  mr: {
    title: 'हजेरी व वाटप पत्रक',
    date: 'दिनांक',
    place: 'ठिकाण',
    routeJoin: ' ते ',
    sessions: 'सत्रे',
    sr: 'अ.क्र.',
    instrument: 'वाद्य',
    name: 'नाव',
    attendance: 'हजेरी',
    amount: 'रक्कम',
    fixed: 'ठरलेली',
    bandRow: 'बँड',
    bandShare: (n) => `बँड हिस्सा ${n}`,
    leftover: 'पूर्णांक शिल्लक',
    inclLeftover: (a) => `पूर्णांक शिल्लक ${a} सह`,
    insteadOf: (n) => `${n} ऐवजी`,
    totalCall: 'टोटल कॉल',
    bus: 'बस भाडे',
    tips: 'बक्षीस व इतर रक्कम',
    tipsShort: 'बक्षीस व इतर',
    other: 'इतर खर्च',
    total: 'टोटल',
    net: 'वाटायची रक्कम',
    bandFund: 'बँड फंड',
    musicians: 'वादक',
    expenses: 'खर्च',
    deductions: 'एकूण खर्च (वजा)',
    finalized: 'अंतिम',
    revision: (n) => `अंतिम · आवृत्ती ${n}`,
    cancelled: 'रद्द',
    draft: 'मसुदा — अंतिम नाही',
    draftText: 'मसुदा — अजून अंतिम नाही',
    poolSplit: 'संपूर्ण वाटप',
    fixedRate: 'ठरलेला दर',
    rounding: (r) => `₹${r} पर्यंत खाली पूर्णांक; शिल्लक बँड फंडात`,
  },
  en: {
    title: 'Attendance & Payout Sheet',
    date: 'Date',
    place: 'Place',
    routeJoin: ' to ',
    sessions: 'Sessions',
    sr: 'Sr.',
    instrument: 'Instrument',
    name: 'Name',
    attendance: 'Attendance',
    amount: 'Amount',
    fixed: 'Fixed',
    bandRow: 'Band',
    bandShare: (n) => `Band share ${n}`,
    leftover: 'Rounding leftover',
    inclLeftover: (a) => `incl. ${a} rounding leftover`,
    insteadOf: (n) => `for ${n}`,
    totalCall: 'Total call',
    bus: 'Bus fare',
    tips: 'Tips & other income',
    tipsShort: 'Tips & other',
    other: 'Other expense',
    total: 'Total',
    net: 'To share',
    bandFund: 'Band fund',
    musicians: 'Musicians',
    expenses: 'Expenses',
    deductions: 'Total deductions',
    finalized: 'Final',
    revision: (n) => `Final · revision ${n}`,
    cancelled: 'Cancelled',
    draft: 'Draft — not final',
    draftText: 'Draft — not final yet',
    poolSplit: 'Pool split',
    fixedRate: 'Fixed per head',
    rounding: (r) => `Rounded down to ₹${r}; remainder to the band fund`,
  },
};
