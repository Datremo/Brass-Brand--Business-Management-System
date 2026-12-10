/**
 * Append-only ledger logic. Sign convention everywhere:
 *   + amount → the band owes the member
 *   − amount → the member owes the band
 * Gig credits are reversed-and-reposted on every re-finalization; payouts and advances
 * are cash events and are never touched by a gig edit.
 */

export type LedgerAccount = 'member' | 'band_fund';
export type LedgerTxnType =
  | 'gig_credit'
  | 'gig_credit_reversal'
  | 'payout'
  | 'advance'
  | 'repayment'
  | 'band_fund_credit'
  | 'band_fund_reversal'
  | 'opening_balance'
  | 'adjustment';
export type PaymentMethod = 'cash' | 'upi' | 'bank' | 'other';

export interface LedgerEntry {
  id: string;
  band_id: string;
  account: LedgerAccount;
  member_id: string | null;
  txn_type: LedgerTxnType;
  amount_paise: number;
  gig_id: string | null;
  settlement_id: string | null;
  reverses_txn_id: string | null;
  method: PaymentMethod | null;
  occurred_on: string; // YYYY-MM-DD
  note: string | null;
  device_id: string | null;
  created_at: string;
  created_by_email: string | null;
}

const CREDIT_TYPES: ReadonlySet<LedgerTxnType> = new Set(['gig_credit', 'band_fund_credit']);

/** Credits of a gig that have not been reversed yet. */
export function liveGigCredits(entries: readonly LedgerEntry[], gigId: string): LedgerEntry[] {
  const reversed = new Set(entries.filter((e) => e.reverses_txn_id).map((e) => e.reverses_txn_id));
  return entries.filter((e) => e.gig_id === gigId && CREDIT_TYPES.has(e.txn_type) && !reversed.has(e.id));
}

export interface SettlementLineForPosting {
  memberId: string | null; // null → band fund
  amountPaise: number;
}

/**
 * Ledger rows produced when a gig is finalized (revision n). Mirrors public.finalize_gig() exactly:
 * 1) reverse every live credit of this gig, 2) post a fresh credit for each line with amount > 0.
 */
export function planFinalizePostings(args: {
  bandId: string;
  gigId: string;
  gigDate: string;
  settlementId: string;
  revision: number;
  lines: readonly SettlementLineForPosting[];
  existing: readonly LedgerEntry[];
  newId: () => string;
  today: string;
  nowIso: string;
  actorEmail: string | null;
  deviceId: string | null;
}): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  for (const c of liveGigCredits(args.existing, args.gigId)) {
    out.push({
      id: args.newId(),
      band_id: args.bandId,
      account: c.account,
      member_id: c.member_id,
      txn_type: c.txn_type === 'gig_credit' ? 'gig_credit_reversal' : 'band_fund_reversal',
      amount_paise: -c.amount_paise,
      gig_id: args.gigId,
      settlement_id: args.settlementId,
      reverses_txn_id: c.id,
      method: null,
      occurred_on: args.today,
      note: `Revision ${args.revision} replaces revision ${args.revision - 1}`,
      device_id: args.deviceId,
      created_at: args.nowIso,
      created_by_email: args.actorEmail,
    });
  }
  for (const l of args.lines) {
    if (!Number.isSafeInteger(l.amountPaise) || l.amountPaise < 0) throw new RangeError('line amounts must be non-negative paise');
    if (l.amountPaise === 0) continue;
    out.push({
      id: args.newId(),
      band_id: args.bandId,
      account: l.memberId ? 'member' : 'band_fund',
      member_id: l.memberId,
      txn_type: l.memberId ? 'gig_credit' : 'band_fund_credit',
      amount_paise: l.amountPaise,
      gig_id: args.gigId,
      settlement_id: args.settlementId,
      reverses_txn_id: null,
      method: null,
      occurred_on: args.gigDate,
      note: `Revision ${args.revision}`,
      device_id: args.deviceId,
      created_at: args.nowIso,
      created_by_email: args.actorEmail,
    });
  }
  return out;
}

/** Reversals posted when a gig that was finalized is cancelled. */
export function planCancelPostings(args: {
  bandId: string;
  gigId: string;
  existing: readonly LedgerEntry[];
  newId: () => string;
  today: string;
  nowIso: string;
  actorEmail: string | null;
  deviceId: string | null;
}): LedgerEntry[] {
  return liveGigCredits(args.existing, args.gigId).map((c) => ({
    id: args.newId(),
    band_id: args.bandId,
    account: c.account,
    member_id: c.member_id,
    txn_type: c.txn_type === 'gig_credit' ? ('gig_credit_reversal' as const) : ('band_fund_reversal' as const),
    amount_paise: -c.amount_paise,
    gig_id: args.gigId,
    settlement_id: null,
    reverses_txn_id: c.id,
    method: null,
    occurred_on: args.today,
    note: 'Order cancelled',
    device_id: args.deviceId,
    created_at: args.nowIso,
    created_by_email: args.actorEmail,
  }));
}

export type CashKind = 'payout' | 'advance' | 'repayment';

/** A cash event typed as a positive rupee amount by the operator → correctly signed ledger row. */
export function signedCashAmount(kind: CashKind, positivePaise: number): number {
  if (!Number.isSafeInteger(positivePaise) || positivePaise <= 0) throw new RangeError('amount must be a positive integer of paise');
  return kind === 'repayment' ? positivePaise : -positivePaise;
}

export interface Balance {
  earnedPaise: number; // gig credits net of reversals
  paidPaise: number; // payouts (positive number)
  advancesPaise: number; // advances given (positive number)
  repaymentsPaise: number; // advances repaid by the member (positive number)
  otherPaise: number; // opening balances + adjustments (signed)
  netPaise: number; // > 0 band owes member · < 0 member owes band
}

export type BalanceState = 'band_owes' | 'owes_band' | 'settled';

export function emptyBalance(): Balance {
  return { earnedPaise: 0, paidPaise: 0, advancesPaise: 0, repaymentsPaise: 0, otherPaise: 0, netPaise: 0 };
}

export function applyEntry(b: Balance, e: Pick<LedgerEntry, 'txn_type' | 'amount_paise'>): Balance {
  const n = { ...b, netPaise: b.netPaise + e.amount_paise };
  switch (e.txn_type) {
    case 'gig_credit':
    case 'gig_credit_reversal':
      n.earnedPaise += e.amount_paise;
      break;
    case 'payout':
      n.paidPaise -= e.amount_paise;
      break;
    case 'advance':
      n.advancesPaise -= e.amount_paise;
      break;
    case 'repayment':
      n.repaymentsPaise += e.amount_paise;
      break;
    default:
      n.otherPaise += e.amount_paise;
  }
  return n;
}

export function balanceOf(entries: readonly LedgerEntry[]): Balance {
  return entries.reduce(applyEntry, emptyBalance());
}

/** Member balances keyed by member id (band-fund rows excluded). */
export function balancesByMember(entries: readonly LedgerEntry[]): Map<string, Balance> {
  const out = new Map<string, Balance>();
  for (const e of entries) {
    if (e.account !== 'member' || !e.member_id) continue;
    out.set(e.member_id, applyEntry(out.get(e.member_id) ?? emptyBalance(), e));
  }
  return out;
}

export function bandFundBalance(entries: readonly LedgerEntry[]): number {
  return entries.filter((e) => e.account === 'band_fund').reduce((a, e) => a + e.amount_paise, 0);
}

export function balanceState(netPaise: number): BalanceState {
  if (netPaise > 0) return 'band_owes';
  if (netPaise < 0) return 'owes_band';
  return 'settled';
}

export type TimelineItem =
  | { kind: 'entry'; entry: LedgerEntry }
  | { kind: 'gig_edit'; gigId: string; settlementId: string; deltaPaise: number; occurredOn: string; createdAt: string; entries: LedgerEntry[] };

/**
 * Member timeline, newest first. A re-finalization's reversal + new credit for the same gig are
 * collapsed into one "Gig edited: −₹40" row; a first-time credit stays a normal row.
 */
export function memberTimeline(entries: readonly LedgerEntry[]): TimelineItem[] {
  const groups = new Map<string, LedgerEntry[]>();
  const singles: LedgerEntry[] = [];
  for (const e of entries) {
    const isGigRow = e.txn_type === 'gig_credit' || e.txn_type === 'gig_credit_reversal';
    if (isGigRow && e.settlement_id && e.gig_id) {
      const k = `${e.gig_id}|${e.settlement_id}`;
      groups.set(k, [...(groups.get(k) ?? []), e]);
    } else singles.push(e);
  }
  const items: TimelineItem[] = singles.map((entry) => ({ kind: 'entry' as const, entry }));
  for (const [k, list] of groups) {
    const hasReversal = list.some((e) => e.txn_type === 'gig_credit_reversal');
    if (!hasReversal) {
      for (const entry of list) items.push({ kind: 'entry', entry });
      continue;
    }
    const [gigId, settlementId] = k.split('|') as [string, string];
    const latest = list.reduce((a, b) => (a.created_at > b.created_at ? a : b));
    items.push({
      kind: 'gig_edit',
      gigId,
      settlementId,
      deltaPaise: list.reduce((a, e) => a + e.amount_paise, 0),
      occurredOn: latest.occurred_on,
      createdAt: latest.created_at,
      entries: list,
    });
  }
  const when = (i: TimelineItem) => (i.kind === 'entry' ? `${i.entry.occurred_on}|${i.entry.created_at}` : `${i.occurredOn}|${i.createdAt}`);
  return items.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

/** Two phones logged the same cash payout offline? Flag (never auto-merge). */
export function possibleDuplicatePayouts(entries: readonly LedgerEntry[], windowMs = 15 * 60_000): [LedgerEntry, LedgerEntry][] {
  const cash = entries
    .filter((e) => e.txn_type === 'payout' || e.txn_type === 'advance')
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const reversed = new Set(entries.map((e) => e.reverses_txn_id).filter(Boolean));
  const out: [LedgerEntry, LedgerEntry][] = [];
  for (let i = 0; i < cash.length; i++) {
    for (let j = i + 1; j < cash.length; j++) {
      const a = cash[i]!;
      const b = cash[j]!;
      if (Date.parse(b.created_at) - Date.parse(a.created_at) > windowMs) break;
      if (
        a.member_id === b.member_id &&
        a.txn_type === b.txn_type &&
        a.amount_paise === b.amount_paise &&
        a.device_id !== b.device_id &&
        !reversed.has(a.id) &&
        !reversed.has(b.id)
      ) {
        out.push([a, b]);
      }
    }
  }
  return out;
}
