import { BarChart3, CalendarDays, CircleHelp, ClipboardCheck, HandCoins, QrCode, Settings2, Users, type LucideIcon } from 'lucide-react';
import type { StringKey } from '@/i18n';

/** Every main screen, once. dock: in the phone tab bar; the rest are in the phone's ☰ menu. The sidebar shows all. */
export const NAV: { to: string; key: StringKey; Icon: LucideIcon; end: boolean; dock: boolean }[] = [
  { to: '/', key: 'nav.gigs', Icon: CalendarDays, end: true, dock: true },
  { to: '/attendance', key: 'nav.attendance', Icon: ClipboardCheck, end: false, dock: true },
  { to: '/payments', key: 'nav.payments', Icon: HandCoins, end: false, dock: true },
  { to: '/team', key: 'nav.people', Icon: Users, end: false, dock: true },
  { to: '/website', key: 'nav.website', Icon: QrCode, end: false, dock: false },
  { to: '/stats', key: 'nav.stats', Icon: BarChart3, end: false, dock: false },
  { to: '/settings', key: 'nav.settings', Icon: Settings2, end: false, dock: false },
  { to: '/help', key: 'help.title', Icon: CircleHelp, end: false, dock: false },
];
