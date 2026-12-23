/** Plain-text WhatsApp messages (Marathi, en-IN digits). WhatsApp renders *bold*. */
import type { RegisterData } from '@/features/export/register-data';
import type { Balance, LedgerEntry } from './ledger';
import { formatRupees } from './money';

function dmy(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function gigSummaryText(r: RegisterData): string {
  const L = r.labels;
  const out: string[] = [];
  out.push(`*${r.bandName}*`);
  if (r.gigTitle) out.push(`*${r.gigTitle}*`);
  out.push(`📅 ${dmy(r.date)}${r.routeFrom || r.routeTo ? ` · ${[r.routeFrom, r.routeTo].filter(Boolean).join(' → ')}` : ''}`);
  const cer = r.ceremonies.filter((c) => c.checked).map((c) => c.label);
  if (cer.length) out.push(`🎺 ${cer.join(', ')}`);
  if (r.status !== 'finalized') out.push(`_${L.draftText}_`);
  out.push('');
  for (const row of r.rows) {
    if (row.amountPaise == null && row.kind === 'band') continue;
    const amt = row.amountPaise == null ? '' : ` — ${formatRupees(row.amountPaise)}`;
    const att = row.attendance ? ` (${row.attendance})` : '';
    out.push(`${row.sr != null ? `${row.sr}. ` : ''}${row.name}${row.note ? ` [${row.note}]` : ''}${att}${amt}`);
  }
  if (r.totals) {
    out.push('');
    out.push(`${L.totalCall}: ${formatRupees(r.totals.totalCall)}`);
    if (r.totals.tips) out.push(`${L.tipsShort}: ${formatRupees(r.totals.tips)}`);
    if (r.totals.bus) out.push(`${L.bus}: −${formatRupees(r.totals.bus)}`);
    if (r.totals.other) out.push(`${L.other}: −${formatRupees(r.totals.other)}${r.totals.otherNote ? ` (${r.totals.otherNote})` : ''}`);
    if (r.totals.deductions) out.push(`${L.deductions}: −${formatRupees(r.totals.deductions)}`);
    out.push(`*${L.net}: ${formatRupees(r.totals.net)}*`);
    out.push(`${L.bandTotal}: ${formatRupees(r.totals.bandTotal)}`);
    if (r.totals.difference) out.push(`${r.totals.difference < 0 ? L.notGiven : L.overGiven}: ${formatRupees(Math.abs(r.totals.difference))}`);
  }
  return out.join('\n');
}

const TXN_MR: Record<string, string> = {
  gig_credit: 'कार्यक्रम',
  gig_credit_reversal: 'कार्यक्रम दुरुस्ती',
  payout: 'पैसे दिले',
  advance: 'उचल',
  repayment: 'उचल परत',
  adjustment: 'दुरुस्ती',
  opening_balance: 'सुरुवातीची शिल्लक',
};

export function memberStatementText(args: {
  bandName: string;
  memberName: string;
  balance: Balance;
  entries: LedgerEntry[];
  gigDates: Map<string, string>;
  limit?: number;
}): string {
  const { balance } = args;
  const out: string[] = [`*${args.bandName}*`, `${args.memberName} यांचा हिशोब`, ''];
  const recent = [...args.entries].sort((a, b) => (a.occurred_on + a.created_at < b.occurred_on + b.created_at ? 1 : -1)).slice(0, args.limit ?? 12);
  for (const e of recent.reverse()) {
    const gd = e.gig_id ? args.gigDates.get(e.gig_id) : undefined;
    out.push(`${dmy(e.occurred_on)} · ${TXN_MR[e.txn_type] ?? e.txn_type}${gd ? ` ${dmy(gd)}` : ''}: ${formatRupees(e.amount_paise, { sign: true })}`);
  }
  out.push('');
  out.push(`कमाई: ${formatRupees(balance.earnedPaise)}`);
  out.push(`दिले: ${formatRupees(balance.paidPaise)}`);
  if (balance.advancesPaise) out.push(`उचल: ${formatRupees(balance.advancesPaise)}`);
  if (balance.repaymentsPaise) out.push(`उचल परत: ${formatRupees(balance.repaymentsPaise)}`);
  out.push(
    balance.netPaise > 0
      ? `*बँडकडून येणे: ${formatRupees(balance.netPaise)}*`
      : balance.netPaise < 0
        ? `*बँडला देणे: ${formatRupees(-balance.netPaise)}*`
        : '*हिशोब पूर्ण ✓*',
  );
  return out.join('\n');
}

/** Normalise an Indian mobile number for wa.me (adds 91 to 10-digit numbers). */
export function waPhone(phone: string | null | undefined): string | null {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  if (d.length === 12 && d.startsWith('91')) return d;
  return d.length >= 10 ? d : null;
}

/** Share text: native share sheet (lets the user pick WhatsApp) → else open WhatsApp directly. */
export async function shareText(text: string, phone?: string | null): Promise<'shared' | 'opened' | 'cancelled'> {
  const to = waPhone(phone);
  if (!to && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  window.open(`https://wa.me/${to ?? ''}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  return 'opened';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
