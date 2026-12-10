import { useEffect, useRef } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { useI18n } from '@/i18n';
import { readAccountLang, reconcile, type AccountLang } from '@/i18n/lang-choice';
import { getSupabase } from '@/data/supabase';

/**
 * Keeps the signed-in person's language on their account, so it follows them to a new phone,
 * a cleared browser or the home-screen app. Newest deliberate choice wins (lang-choice.ts).
 * Offline or failed saves are retried on the next app start. Demo mode stays on this device only.
 */
export function LanguageSync() {
  const { state } = useAuth();
  const { choice, adoptChoice, setOwner } = useI18n();
  const email = state.status === 'ready' && !state.isDemo ? state.email.trim().toLowerCase() : '';
  /** undefined = not read yet for this sign-in. */
  const accountRef = useRef<AccountLang | null | undefined>(undefined);

  useEffect(() => {
    setOwner(email);
    accountRef.current = undefined;
  }, [email, setOwner]);

  useEffect(() => {
    const sb = email ? getSupabase() : null;
    if (!sb) return;
    let cancelled = false;
    void (async () => {
      if (accountRef.current === undefined) {
        // Fresh copy from the server (another device may have changed it); fall back to the saved session offline.
        const fresh = await sb.auth.getUser().catch(() => null);
        const user = fresh?.data.user ?? (await sb.auth.getSession()).data.session?.user ?? null;
        if (cancelled) return;
        accountRef.current = readAccountLang(user?.user_metadata);
      }
      const action = reconcile(choice, accountRef.current, email);
      if (action.kind === 'adopt') {
        adoptChoice(action.choice);
      } else if (action.kind === 'push') {
        const before = accountRef.current;
        accountRef.current = { lang: action.choice.lang, at: action.choice.at };
        if (action.choice.by !== choice.by) adoptChoice(action.choice);
        const { error } = await sb.auth.updateUser({ data: { lang: action.choice.lang, lang_at: action.choice.at } });
        if (error) accountRef.current = before;
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [email, choice, adoptChoice]);

  return null;
}
