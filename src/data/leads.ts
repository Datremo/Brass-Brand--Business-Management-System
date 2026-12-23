import { DEMO_LEADS_KEY, countLeads, type LeadStats, type LocalLead } from '@/lib/leads';
import type { Period } from '@/lib/season';
import { IS_DEMO } from './config';
import { getSupabase } from './supabase';

/** Counted on the server (not mirrored to the phone). Throws when offline or before migration 14 is run. */
export async function loadLeadStats(period: Period | null): Promise<LeadStats> {
  if (IS_DEMO) return countLeads(JSON.parse(localStorage.getItem(DEMO_LEADS_KEY) ?? '[]') as LocalLead[], period);
  const sb = getSupabase();
  if (!sb) throw new Error('OFFLINE');
  const { data, error } = await sb.rpc('band_lead_stats', { p_from: period?.from ?? null, p_to: period?.to ?? null });
  if (error) throw error;
  return data as LeadStats;
}
