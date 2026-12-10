/**
 * The language a person picked stays until THEY change it:
 *  - on this device (localStorage, survives reloads, sign-out and app updates), and
 *  - on their account (Supabase user metadata), so a new phone, a cleared browser or the
 *    iPhone home-screen app (separate storage from Safari) opens in the same language.
 * When the two disagree, the newest deliberate choice wins.
 */
export type Lang = 'mr' | 'en';

export const isLang = (v: unknown): v is Lang => v === 'mr' || v === 'en';

export interface LangChoice {
  lang: Lang;
  /** ms since epoch of the last deliberate choice; 0 = never chosen (default Marathi). */
  at: number;
  /**
   * Whose choice this is: the signed-in email when it was made, or '' when it was made on the
   * sign-in screen (then it belongs to whoever signs in next). Stops one admin's choice on a
   * shared phone being saved onto another admin's account.
   */
  by: string;
}

/** What the person's account remembers. */
export interface AccountLang {
  lang: Lang;
  at: number;
}

export type SyncAction =
  | { kind: 'none' }
  /** Show the account's language on this device. */
  | { kind: 'adopt'; choice: LangChoice }
  /** Save this device's choice to the account (and mark it as this person's). */
  | { kind: 'push'; choice: LangChoice };

export const DEFAULT_CHOICE: LangChoice = { lang: 'mr', at: 0, by: '' };

export function readAccountLang(meta: unknown): AccountLang | null {
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;
  if (!isLang(m.lang)) return null;
  return { lang: m.lang, at: typeof m.lang_at === 'number' && Number.isFinite(m.lang_at) ? m.lang_at : 0 };
}

export function reconcile(local: LangChoice, account: AccountLang | null, email: string): SyncAction {
  const mine = local.at > 0 && (local.by === '' || local.by === email);
  if (mine && (!account || local.at > account.at)) {
    return { kind: 'push', choice: { ...local, by: email } };
  }
  if (account && (account.lang !== local.lang || local.by !== email || account.at !== local.at)) {
    return { kind: 'adopt', choice: { lang: account.lang, at: account.at, by: email } };
  }
  return { kind: 'none' };
}
