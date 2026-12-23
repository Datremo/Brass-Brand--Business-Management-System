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
  sr: string;
  instrument: string;
  name: string;
  attendance: string;
  amount: string;
  bandRow: string;
  bandShare: (n: number) => string;
  bandTotal: string;
  method: string;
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
  rounding: (rupees: number) => string;
  methodManual: string;
  notGiven: string;
  overGiven: string;
}

export const REGISTER_LABELS: Record<SheetLang, RegisterLabels> = {
  mr: {
    title: 'हजेरी व वाटप पत्रक',
    date: 'दिनांक',
    place: 'ठिकाण',
    routeJoin: ' ते ',
    sr: 'अ.क्र.',
    instrument: 'वाद्य',
    name: 'नाव',
    attendance: 'हजेरी',
    amount: 'रक्कम',
    bandRow: 'बँड',
    bandShare: (n) => `बँड ${n}`,
    bandTotal: 'बँडचे एकूण',
    method: 'हजेरी % नुसार वाटप; बँड 1 व बँड 2 प्रत्येकी एक पूर्ण हिस्सा',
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
    rounding: (r) => `₹${r} पर्यंत खाली पूर्णांक; शिल्लक बँड फंडात`,
    methodManual: 'रकमा हाताने भरल्या',
    notGiven: 'वाटप न झालेली रक्कम',
    overGiven: 'जास्त वाटलेली रक्कम',
  },
  en: {
    title: 'Attendance & Payout Sheet',
    date: 'Date',
    place: 'Place',
    routeJoin: ' to ',
    sr: 'Sr.',
    instrument: 'Instrument',
    name: 'Name',
    attendance: 'Attendance',
    amount: 'Amount',
    bandRow: 'Band',
    bandShare: (n) => `Band ${n}`,
    bandTotal: 'Band total',
    method: 'Split by attendance %; Band 1 and Band 2 one full share each',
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
    rounding: (r) => `Rounded down to ₹${r}; remainder to the band fund`,
    methodManual: 'Amounts entered by hand',
    notGiven: 'Not given out',
    overGiven: 'Given out too much',
  },
};
