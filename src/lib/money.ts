const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₹1,00,000 (paise shown only when present). */
export function formatRupees(paise: number, opts: { sign?: boolean } = {}): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const body = abs % 100 === 0 ? inr0.format(abs / 100) : inr2.format(abs / 100);
  const sign = neg ? '−' : opts.sign && paise > 0 ? '+' : '';
  return `${sign}₹${body}`;
}

/** Plain number without ₹ (for tight table cells). */
export function formatAmount(paise: number): string {
  const abs = Math.abs(paise);
  const body = abs % 100 === 0 ? inr0.format(abs / 100) : inr2.format(abs / 100);
  return paise < 0 ? `−${body}` : body;
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
