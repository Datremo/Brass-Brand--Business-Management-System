/**
 * What each musician is still owed, order by order.
 *   unpaid(order) = live gig credit − payouts already logged against that order (net of reversals)
 *   Σ due over all orders ≤ the musician's current balance, and never below 0
 * Money already given in another way (an advance, a payout not tied to an order) is taken off the
 * OLDEST unpaid orders first, once. So the orders always add up to what the Team screen says is owed,
 * and an advance is never deducted from two orders or paid out twice.
 */
import type { LedgerEntry } from './ledger';

export interface SettleItem {
  memberId: string;
  earnedPaise: number;
  paidForGigPaise: number;
  balancePaise: number;
  duePaise: number;
}

/** Every order's settle plan from one pass over the ledger, keyed by gig id. */
export function planAllSettlements(entries: readonly LedgerEntry[]): Map<string, SettleItem[]> {
  const reversed = new Set<string>();
  for (const e of entries) if (e.reverses_txn_id) reversed.add(e.reverses_txn_id);

  const credits = new Map<string, LedgerEntry[]>(); // live credits by member
  const paid = new Map<string, number>(); // `${gig}|${member}` → paise
  const balance = new Map<string, number>();
  const out = new Map<string, SettleItem[]>();
  const itemOf = new Map<string, SettleItem>(); // credit id → its item
  for (const e of entries) {
    if (e.account !== 'member' || !e.member_id) continue;
    balance.set(e.member_id, (balance.get(e.member_id) ?? 0) + e.amount_paise);
    if (!e.gig_id || reversed.has(e.id)) continue;
    if (e.txn_type === 'payout') {
      const k = `${e.gig_id}|${e.member_id}`;
      paid.set(k, (paid.get(k) ?? 0) - e.amount_paise);
    } else if (e.txn_type === 'gig_credit' && e.amount_paise > 0) {
      const list = credits.get(e.member_id);
      if (list) list.push(e);
      else credits.set(e.member_id, [e]);
      const item: SettleItem = { memberId: e.member_id, earnedPaise: e.amount_paise, paidForGigPaise: 0, balancePaise: 0, duePaise: 0 };
      itemOf.set(e.id, item);
      const plan = out.get(e.gig_id);
      if (plan) plan.push(item);
      else out.set(e.gig_id, [item]);
    }
  }

  const when = (e: LedgerEntry) => `${e.occurred_on}|${e.created_at}|${e.id}`;
  for (const [memberId, list] of credits) {
    const net = balance.get(memberId) ?? 0;
    let unpaidTotal = 0;
    for (const c of list) {
      const item = itemOf.get(c.id)!;
      item.balancePaise = net;
      item.paidForGigPaise = paid.get(`${c.gig_id}|${memberId}`) ?? 0;
      item.duePaise = Math.max(0, item.earnedPaise - item.paidForGigPaise);
      unpaidTotal += item.duePaise;
    }
    let covered = Math.max(0, unpaidTotal - Math.max(0, net)); // already given in another way
    if (!covered) continue;
    for (const c of [...list].sort((a, b) => (when(a) < when(b) ? -1 : 1))) {
      const item = itemOf.get(c.id)!;
      const take = Math.min(item.duePaise, covered);
      item.duePaise -= take;
      covered -= take;
      if (!covered) break;
    }
  }
  return out;
}

/** "Settle all" for one finalized order. */
export function planGigSettlement(entries: readonly LedgerEntry[], gigId: string): SettleItem[] {
  return planAllSettlements(entries).get(gigId) ?? [];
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
