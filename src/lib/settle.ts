/**
 * "Settle all" for one finalized gig: what each musician is still owed FOR THIS GIG.
 *   due = min( live gig credit − payouts already logged against this gig (net of reversals),
 *              current balance )                                   — never below 0
 * Capping at the balance means an advance already given is not paid out twice.
 */
import { balanceOf, liveGigCredits, type LedgerEntry } from './ledger';

export interface SettleItem {
  memberId: string;
  earnedPaise: number;
  paidForGigPaise: number;
  balancePaise: number;
  duePaise: number;
}

export function planGigSettlement(entries: readonly LedgerEntry[], gigId: string): SettleItem[] {
  const credits = liveGigCredits(entries, gigId).filter((e) => e.account === 'member' && e.member_id);
  const reversedIds = new Set(entries.filter((e) => e.reverses_txn_id).map((e) => e.reverses_txn_id));
  const byMember = new Map<string, LedgerEntry[]>();
  for (const e of entries) {
    if (e.account !== 'member' || !e.member_id) continue;
    const list = byMember.get(e.member_id);
    if (list) list.push(e);
    else byMember.set(e.member_id, [e]);
  }
  return credits
    .map((c) => {
      const mine = byMember.get(c.member_id!) ?? [];
      const paidForGig = mine
        .filter((e) => e.txn_type === 'payout' && e.gig_id === gigId && !reversedIds.has(e.id))
        .reduce((a, e) => a - e.amount_paise, 0);
      const balance = balanceOf(mine).netPaise;
      const due = Math.max(0, Math.min(c.amount_paise - paidForGig, balance));
      return { memberId: c.member_id!, earnedPaise: c.amount_paise, paidForGigPaise: paidForGig, balancePaise: balance, duePaise: due };
    })
    .filter((i) => i.earnedPaise > 0);
}

export type PayStatus = 'paid' | 'partial' | 'unpaid' | 'none';

/**
 * One gig's payment state from its settle plan.
 *   paid    — nobody is owed anything for this gig (paid out, or covered by an advance)
 *   unpaid  — money is due and no payout has been logged against this gig yet
 *   partial — some musicians paid (or part paid), some still owed
 *   none    — the gig credited no musician (nothing to pay)
 */
export function gigPayStatus(items: readonly SettleItem[]): PayStatus {
  if (items.length === 0) return 'none';
  const due = items.some((i) => i.duePaise > 0);
  if (!due) return 'paid';
  return items.some((i) => i.paidForGigPaise > 0) ? 'partial' : 'unpaid';
}
