/** The band's public website: what admins type (bands.promo) and what visitors receive. Pure, no app imports. */
export interface PromoSettings {
  published?: boolean;
  show_members?: boolean;
  tagline_mr?: string | null;
  tagline_en?: string | null;
  about_mr?: string | null;
  about_en?: string | null;
  since?: string | null;
  area_mr?: string | null;
  area_en?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  youtube?: string | null;
  facebook?: string | null;
}

export type Bilingual = { mr: string; en: string | null };

/** Same shape as public.public_band_page() (migration 13). */
export interface BandPageData {
  name_mr: string;
  name_en: string | null;
  promo: Omit<PromoSettings, 'published'>;
  programs: Bilingual[];
  member_count: number;
  instruments: (Bilingual & { members: Bilingual[] })[];
}

/** The page's address. Always the band's live site when the build knows it, so a printed code never points elsewhere. */
export const bandPageUrl = () => `${__SITE_URL__ || window.location.origin}/band`;

/** Where the app leaves the page as it would look now, for "Preview" (and for demo mode, which has no server). */
export const PREVIEW_KEY = 'koli-band-page-preview';

/** Digits with country code: 98765 43210, 098765 43210 and +91 98765 43210 are the same Indian number. */
export function phoneDigits(raw: string | null | undefined): string | null {
  let d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

export function displayPhone(raw: string | null | undefined): string {
  const d = phoneDigits(raw);
  if (!d) return '';
  return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : `+${d}`;
}

/** '@name', 'instagram.com/name' or a full link → an https link on that site; '' if it is not one. */
export function socialLink(site: 'instagram' | 'youtube' | 'facebook', raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  if (/^@?[\w.-]+$/.test(v) && !/\.(com|be|me)$/i.test(v)) {
    const name = v.replace(/^@/, '');
    return `https://www.${site}.com/${site === 'youtube' ? '@' : ''}${name}`;
  }
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    u.protocol = 'https:';
    const ok = { instagram: /(^|\.)instagram\.com$/i, youtube: /(^|\.)(youtube\.com|youtu\.be)$/i, facebook: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i }[site];
    return ok.test(u.hostname) ? u.toString() : '';
  } catch {
    return '';
  }
}

export interface EnquiryWords {
  msgTitle: string;
  msgHello: string;
  msgAsk: string;
  msgAskNoDate: string;
  fProgram: string;
  fDate: string;
  fPlace: string;
  msgName: string;
}

/** What a visitor typed, on one line and without the marks WhatsApp reads as bold, italic, strike or code. */
const plain = (v: string) => v.replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();

/** The booking message, in WhatsApp's own formatting (*bold*, • list). Empty fields leave no line behind. */
export function enquiryText(L: EnquiryWords, lang: 'mr' | 'en', o: { band: string; programs: string[]; date: string; place: string; name: string }): string {
  const place = plain(o.place);
  const name = plain(o.name);
  let day = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(o.date)) {
    const weekday = new Date(`${o.date}T12:00:00Z`).toLocaleDateString(lang === 'mr' ? 'mr-IN' : 'en-IN', { weekday: 'long', timeZone: 'UTC' });
    day = `${o.date.split('-').reverse().join('/')} (${weekday})`;
  }
  const programs = o.programs.map(plain).filter(Boolean);
  const details = [
    programs.length === 1 ? `*${L.fProgram}:* ${programs[0]}` : programs.length ? `*${L.fProgram}:*\n${programs.map((p) => `• ${p}`).join('\n')}` : '',
    day && `*${L.fDate}:* ${day}`,
    place && `*${L.fPlace}:* ${place}`,
    name && `*${L.msgName}:* ${name}`,
  ].filter(Boolean);
  return [`🎺 *${L.msgTitle}*`, L.msgHello.replace('{band}', plain(o.band)), details.join('\n'), day ? L.msgAsk : L.msgAskNoDate].filter(Boolean).join('\n\n');
}

export const whatsappLink = (digits: string, text: string) => `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
