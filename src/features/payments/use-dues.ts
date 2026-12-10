import { useMemo } from 'react';
import { useGigList, useLedger, type GigListItem } from '@/data/hooks';
import { gigPayStatus, planGigSettlement, type PayStatus, type SettleItem } from '@/lib/settle';

export interface GigDues {
  item: GigListItem;
  status: PayStatus;
  plan: SettleItem[];
  /** Musicians still owed for this gig. */
  owed: SettleItem[];
  duePaise: number;
  paidPaise: number;
}

export interface MemberDues {
  memberId: string;
  duePaise: number;
  gigs: { gig: GigListItem; duePaise: number }[];
}

export interface Dues {
  /** Every finalized gig, newest first. */
  gigs: GigDues[];
  byGig: Map<string, GigDues>;
  members: MemberDues[];
  totalDuePaise: number;
  pendingGigs: number;
}

/** Payment state of every finalized gig and who is still owed what, from the ledger. */
export function useDues(): Dues | undefined {
  const list = useGigList();
  const ledger = useLedger();
  return useMemo(() => {
    if (!list || !ledger) return undefined;
    const gigs: GigDues[] = list
      .filter((i) => i.gig.status === 'finalized')
      .map((item) => {
        const plan = planGigSettlement(ledger, item.gig.id);
        const owed = plan.filter((p) => p.duePaise > 0);
        return {
          item,
          status: gigPayStatus(plan),
          plan,
          owed,
          duePaise: owed.reduce((a, p) => a + p.duePaise, 0),
          paidPaise: plan.reduce((a, p) => a + p.paidForGigPaise, 0),
        };
      })
      .sort((a, b) => b.item.gig.gig_date.localeCompare(a.item.gig.gig_date));
    const byMember = new Map<string, MemberDues>();
    for (const g of gigs) {
      for (const o of g.owed) {
        const m = byMember.get(o.memberId) ?? { memberId: o.memberId, duePaise: 0, gigs: [] };
        m.duePaise += o.duePaise;
        m.gigs.push({ gig: g.item, duePaise: o.duePaise });
        byMember.set(o.memberId, m);
      }
    }
    return {
      gigs,
      byGig: new Map(gigs.map((g) => [g.item.gig.id, g])),
      members: [...byMember.values()].sort((a, b) => b.duePaise - a.duePaise),
      totalDuePaise: gigs.reduce((a, g) => a + g.duePaise, 0),
      pendingGigs: gigs.filter((g) => g.duePaise > 0).length,
    };
  }, [list, ledger]);
}
