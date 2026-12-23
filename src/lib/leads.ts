/** Leads from the public website: a visitor opened WhatsApp or the phone from the page. */
import type { Period } from './season';

export type LeadKind = 'form' | 'whatsapp' | 'call';
export interface LeadStats {
  form: number;
  whatsapp: number;
  call: number;
  /** Programs picked in the booking form, by Marathi label, most first. */
  programs: { mr: string; n: number }[];
}

/** Demo mode has no server: the page leaves its leads here. */
export const DEMO_LEADS_KEY = 'koli-band-page-leads';
export interface LocalLead {
  kind: LeadKind;
  programs: string[];
  on: string; // YYYY-MM-DD
}

export function countLeads(leads: readonly LocalLead[], period: Period | null): LeadStats {
  const out: LeadStats = { form: 0, whatsapp: 0, call: 0, programs: [] };
  const by = new Map<string, number>();
  for (const l of leads) {
    if (period && (l.on < period.from || l.on >= period.to)) continue;
    out[l.kind]++;
    for (const p of l.programs) by.set(p, (by.get(p) ?? 0) + 1);
  }
  out.programs = [...by].map(([mr, n]) => ({ mr, n })).sort((a, b) => b.n - a.n || a.mr.localeCompare(b.mr));
  return out;
}
