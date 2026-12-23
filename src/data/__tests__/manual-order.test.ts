/** Manual amounts through the real storage, finalize, ledger and Settle all code (demo mode, in-memory IndexedDB). */
import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { planGigSettlement } from '@/lib/settle';
import { computePayroll } from '@/lib/payroll';
import { computeStats } from '@/features/stats/stats';
import { db } from '../db';
import { finalizeGig, loadGigBundle, reopenGig } from '../finalize';
import { toPayrollInput } from '../gig-model';
import { clearTypedAmounts, createGig, createLocalBand, setBandAmounts, setFinancials, setPercents, setSeatAmount, settleGig, updateGig } from '../repo';
import { setSessionCtx } from '../session';
import type { Member } from '../types';

const T = '2026-12-10T10:00:00.000Z';
const R = (n: number) => n * 100;
let gigId = '';
let seats: string[] = [];
const payroll = async () => computePayroll(toPayrollInput(await loadGigBundle(gigId)));

beforeAll(async () => {
  setSessionCtx({ bandId: 'band', email: 'a@b.c', isDemo: true });
  await createLocalBand('band', 'a@b.c');
  const m = (id: string, sr: number): Member => ({
    id, band_id: 'band', member_type: 'core', display_name_mr: id, display_name_en: null, nickname: null, instrument_id: 'i1', phone: null,
    register_sr_no: sr, share_weight: 1, default_flat_fee_paise: null, archived_at: null, created_at: T,
  });
  await db.members.bulkPut([m('m1', 1), m('m2', 2)]);
  gigId = await createGig({ gig_date: '2026-12-20', title: '', route_from: '', route_to: '', ceremony_type_ids: [], memberIds: ['m1', 'm2'] });
  await setFinancials(gigId, { total_call_paise: R(10_000) });
  seats = (await loadGigBundle(gigId)).seats.map((s) => s.id);
  await setPercents(gigId, seats.map((seatId) => ({ seatId, bp: 10_000 })));
});

describe('manual order, end to end', () => {
  it('blocks more than the income, whatever the caller confirms', async () => {
    await updateGig(gigId, { manual_amounts: true });
    await setSeatAmount(gigId, seats[0]!, R(4_000)); // 1,500 too much
    expect((await payroll()).differencePaise).toBe(R(1_500));
    await expect(finalizeGig(gigId)).rejects.toThrow('NOT_READY');
    await expect(finalizeGig(gigId, { differencePaise: R(1_500) })).rejects.toThrow('NOT_READY');
    expect(await db.ledger_transactions.count()).toBe(0);
  });

  it('money left over needs the confirmation, for exactly the difference that was shown', async () => {
    await setSeatAmount(gigId, seats[0]!, R(2_000)); // 500 left
    await expect(finalizeGig(gigId)).rejects.toThrow('NOT_READY');
    await expect(finalizeGig(gigId, { differencePaise: -R(400) })).rejects.toThrow('AMOUNTS_CHANGED');
    await finalizeGig(gigId, { differencePaise: -R(500) });
    const b = await loadGigBundle(gigId);
    expect(b.settlements[0]).toMatchObject({ manual_amounts: true, mismatch_paise: -R(500), locked_paise: R(2_000) });
    const ledger = await db.ledger_transactions.toArray();
    expect(ledger.reduce((a, e) => a + e.amount_paise, 0)).toBe(R(9_500));
    await expect(setSeatAmount(gigId, seats[0]!, 0)).rejects.toThrow('GIG_LOCKED');
  });

  it('stats count what musicians were really credited', async () => {
    const b = await loadGigBundle(gigId);
    const s = computeStats({ gigs: [b.gig], financials: new Map([[gigId, b.financials!]]), latestSettlement: new Map([[gigId, b.settlements[0]!]]), ledger: await db.ledger_transactions.toArray(), period: null });
    expect(s.crewSharePaise).toBe(R(4_500));
    expect(s.bandFundPaise).toBe(R(5_000));
  });

  it('Settle all with a smaller typed amount leaves the rest due', async () => {
    await settleGig(gigId, [{ memberId: 'm1', amountPaise: R(500) }], 'cash', '2026-12-21', 'part');
    const plan = planGigSettlement(await db.ledger_transactions.toArray(), gigId);
    expect(plan.find((p) => p.memberId === 'm1')!.duePaise).toBe(R(1_500));
  });

  it('reopen, let बँड फंड take the difference, finalize normally', async () => {
    await reopenGig(gigId, 'fix amounts');
    await setBandAmounts(gigId, { manual_fund_paise: R(500) });
    await finalizeGig(gigId);
    expect((await loadGigBundle(gigId)).settlements[0]).toMatchObject({ revision: 2, mismatch_paise: 0 });
    const credits = (await db.ledger_transactions.toArray()).filter((e) => e.txn_type !== 'payout');
    expect(credits.reduce((a, e) => a + e.amount_paise, 0)).toBe(R(10_000));
  });

  it('clearing typed amounts brings every calculated amount back', async () => {
    await reopenGig(gigId, 'start over');
    await clearTypedAmounts(gigId);
    const p = await payroll();
    expect(p.lines.map((l) => l.amountPaise)).toEqual([R(2_500), R(2_500)]);
    expect(p).toMatchObject({ differencePaise: 0, canFinalize: true });
  });
});
