import { describe, expect, it } from 'vitest';
import { PROMO } from '@/i18n/promo-strings';
import { countLeads } from '../leads';
import { displayPhone, enquiryText, phoneDigits, socialLink, whatsappLink } from '../promo';

describe('band website', () => {
  it('reads every way people type an Indian number, and refuses half a number', () => {
    for (const p of ['98765 43210', '09876543210', '+91 98765-43210', '919876543210']) expect(phoneDigits(p)).toBe('919876543210');
    for (const p of ['', null, '12345', '98765 4321']) expect(phoneDigits(p)).toBeNull();
    expect(displayPhone('9876543210')).toBe('+91 98765 43210');
  });

  it('turns names and links into https links on the right site only', () => {
    expect(socialLink('instagram', '@koliraja')).toBe('https://www.instagram.com/koliraja');
    expect(socialLink('youtube', 'koliraja')).toBe('https://www.youtube.com/@koliraja');
    expect(socialLink('youtube', 'youtu.be/abc')).toBe('https://youtu.be/abc');
    expect(socialLink('facebook', 'http://facebook.com/koliraja')).toBe('https://facebook.com/koliraja');
    for (const bad of ['javascript:alert(1)', 'https://evil.com/instagram.com', 'https://instagram.com.evil.com/x', 'data:text/html,x']) expect(socialLink('instagram', bad)).toBe('');
  });

  it('writes the booking message in WhatsApp formatting, and the link carries it unchanged', () => {
    const text = enquiryText(PROMO.mr, 'mr', { band: 'कोळी राजा ब्रास बँड', programs: ['हळद', 'लग्न व वरात'], date: '2026-12-25', place: ' अलिबाग *बीच* ', name: 'अमित\nपाटील' });
    expect(text).toBe(
      ['🎺 *बुकिंगसाठी विचारणा*', '', 'नमस्कार, मला *कोळी राजा ब्रास बँड* बुक करायचा आहे.', '', '*कार्यक्रम:*', '• हळद', '• लग्न व वरात', '*तारीख:* 25/12/2026 (शुक्रवार)', '*ठिकाण:* अलिबाग बीच', '*नाव:* अमित पाटील', '', 'या तारखेला बँड उपलब्ध आहे का? कृपया कळवा.'].join('\n'),
    );
    const url = new URL(whatsappLink('919876543210', text));
    expect(url.origin + url.pathname).toBe('https://wa.me/919876543210');
    expect(url.searchParams.get('text')).toBe(text);
    const short = enquiryText(PROMO.en, 'en', { band: 'Koli Raja', programs: ['Haldi'], date: '', place: '', name: '' });
    expect(short).toBe('🎺 *Booking enquiry*\n\nHello, I would like to book *Koli Raja*.\n\n*Program:* Haldi\n\nPlease send me the details.');
  });

  it('counts leads inside the period only (its last day is not included)', () => {
    const leads = [
      { kind: 'form' as const, programs: ['हळद', 'लग्न'], on: '2026-12-01' },
      { kind: 'form' as const, programs: ['हळद'], on: '2026-12-31' },
      { kind: 'call' as const, programs: [], on: '2027-01-01' },
    ];
    expect(countLeads(leads, { from: '2026-12-01', to: '2027-01-01' })).toEqual({ form: 2, whatsapp: 0, call: 0, programs: [{ mr: 'हळद', n: 2 }, { mr: 'लग्न', n: 1 }] });
    expect(countLeads(leads, null).call).toBe(1);
  });

  it('has the same words in both languages', () => {
    expect(Object.keys(PROMO.en)).toEqual(Object.keys(PROMO.mr));
  });
});
