import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import { CONFIG_MISSING, IS_DEMO } from '@/data/config';
import { db, setMeta } from '@/data/db';
import { setSyncEngine } from '@/data/finalize';
import { createLocalBand } from '@/data/repo';
import { AppError, onLocalWrite, setSessionCtx } from '@/data/session';
import { getSupabase, setRememberMe } from '@/data/supabase';
import { SyncEngine } from '@/data/sync';
import { uuidv7 } from '@/lib/ids';

/**
 * One role: every account on the band's allowlist is an admin.
 * Sign-in: email + password. New accounts and password resets are confirmed with a 6-digit
 * code typed into the app (no email links, so iOS Home Screen apps never lose the session).
 * Three locks keep it private: the Auth hook refuses unlisted sign-ups, RLS hides every row
 * from non-admins, and this provider re-checks the allowlist and signs out anyone removed.
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'signed_out' }
  /** Signed in by a reset code but the new password didn't save yet: choose it again. */
  | { status: 'recovery'; email: string }
  /** Not on the allowlist. `wiped`: access was revoked, so this device's copy of the data was cleared. */
  | { status: 'not_authorised'; email: string; wiped?: boolean }
  /** Production build without Supabase keys: never fall back to demo silently. */
  | { status: 'config_error' }
  | { status: 'ready'; email: string; bandId: string; isDemo: boolean };

/** signed_in: the project doesn't require email confirmation. verify_code: a 6-digit code was emailed. */
export type SignUpResult = 'signed_in' | 'verify_code';

interface AuthApi {
  state: AuthState;
  isDemo: boolean;
  /** remember: keep the session after the app closes (localStorage) or only for this visit (sessionStorage). */
  signInWithPassword: (email: string, password: string, remember: boolean) => Promise<void>;
  /** First time on this band: create a password for an email an admin already added; a code is emailed. */
  signUpWithPassword: (email: string, password: string, remember: boolean) => Promise<SignUpResult>;
  /** Confirms the sign-up code and signs in. */
  verifySignupCode: (email: string, code: string) => Promise<void>;
  resendSignupCode: (email: string) => Promise<void>;
  /** Emails a 6-digit reset code (silently does nothing for unknown emails). */
  sendPasswordReset: (email: string) => Promise<void>;
  /** Reset code + new password in one step, then signs in. */
  resetPasswordWithCode: (email: string, code: string, password: string, remember: boolean) => Promise<void>;
  /** Sets a new password: after a reset whose save failed, or from Settings. */
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Demo builds only: open the sample band on this device. */
  startDemo: () => Promise<void>;
}

const Ctx = createContext<AuthApi | null>(null);

export const DEMO_EMAIL = 'owner@demo.local';
const DEMO_BAND_KEY = 'koli-demo-band';
const DEMO_USER_KEY = 'koli-demo-user';
const LEGACY_DEMO_STARTED_KEY = 'koli-demo-started';
export const MIN_PASSWORD = 8;

async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) {
      const persisted = (await navigator.storage.persisted?.()) || (await navigator.storage.persist());
      await setMeta('persisted', persisted);
    }
  } catch {
    /* not supported */
  }
}

export function authError(err: { message: string; status?: number; code?: string }): AppError {
  const message = err.message ?? '';
  if (/invalid login credentials/i.test(message)) return new AppError('BAD_LOGIN', message);
  if (/email not confirmed/i.test(message) || err.code === 'email_not_confirmed') return new AppError('EMAIL_NOT_CONFIRMED', message);
  // The Before-User-Created hook answers 403 "Access restricted…" for any email not on the allowlist.
  if (/access restricted|allowlist|band'?s list|not on the band|not authori[sz]ed/i.test(message) || err.status === 403) {
    return new AppError('NOT_ON_LIST', message);
  }
  if (/already registered|already exists/i.test(message) || err.code === 'user_already_exists') return new AppError('ALREADY_REGISTERED', message);
  if (/token has expired|invalid.*(token|otp)|otp.*(expired|invalid)/i.test(message) || err.code === 'otp_expired') return new AppError('BAD_CODE', message);
  if (/rate limit|too many|security purposes|only request this after/i.test(message) || err.status === 429) return new AppError('RATE_LIMITED', message);
  if (/email logins? (are )?disabled|email provider|provider is not enabled/i.test(message) || err.code === 'email_provider_disabled') return new AppError('EMAIL_PROVIDER_OFF', message);
  if (/signups? not allowed|signups? (are )?disabled/i.test(message)) return new AppError('SIGNUPS_OFF', message);
  if (/password/i.test(message) && /(short|weak|characters)/i.test(message)) return new AppError('WEAK_PASSWORD', message);
  return new AppError('AUTH_FAILED', message);
}

const norm = (email: string) => email.trim().toLowerCase();

/** Clears every table of this device's copy (members, money, outbox…). */
async function wipeLocalData() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}

/** How often a signed-in admin's access is re-checked while the app is open. */
const ACCESS_CHECK_MS = 3 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const engineRef = useRef<SyncEngine | null>(null);
  /** True while a reset code is being exchanged: the new password is saved before the app opens. */
  const resettingRef = useRef(false);

  const stopEngine = () => {
    engineRef.current?.stop();
    engineRef.current = null;
    setSyncEngine(null);
    onLocalWrite(null);
  };

  const becomeReady = useCallback((email: string, bandId: string, isDemo: boolean) => {
    setSessionCtx({ email, bandId, isDemo });
    if (!isDemo && !engineRef.current) {
      const engine = new SyncEngine(getSupabase()!);
      engineRef.current = engine;
      setSyncEngine(engine);
      onLocalWrite(() => engine.request());
      void engine.start();
    }
    setState({ status: 'ready', email, bandId, isDemo });
    void requestPersistentStorage();
  }, []);

  // ─── Demo mode: same screens, accounts live on this device only ──────────
  const demoSignIn = useCallback(
    async (emailRaw: string) => {
      const email = norm(emailRaw);
      let bandId = localStorage.getItem(DEMO_BAND_KEY);
      if (!bandId) {
        // First sign-in creates the demo band with this email as its first admin.
        bandId = uuidv7();
        localStorage.setItem(DEMO_BAND_KEY, bandId);
        await createLocalBand(bandId, email);
      }
      const admins = await db.allowed_operators.where('band_id').equals(bandId).toArray();
      if (!admins.some((o) => o.email === email && !o.revoked_at)) {
        setState({ status: 'not_authorised', email });
        return;
      }
      localStorage.setItem(DEMO_USER_KEY, email);
      becomeReady(email, bandId, true);
    },
    [becomeReady],
  );

  // ─── Live mode: resolve the admin row for a signed-in email ──────────────
  const resolveOperator = useCallback(
    async (emailRaw: string) => {
      const sb = getSupabase()!;
      const email = norm(emailRaw);
      let bandId: string | null = null;
      let serverSaysNo = false;
      const cached = async () => (await db.allowed_operators.where('email').equals(email).toArray()).find((o) => !o.revoked_at)?.band_id ?? null;
      if (navigator.onLine) {
        const { data, error } = await sb.from('allowed_operators').select('*').eq('email', email).is('revoked_at', null).limit(1).maybeSingle();
        if (!error) {
          if (data) {
            await db.allowed_operators.put(data);
            bandId = data.band_id;
          } else serverSaysNo = true;
        } else bandId = await cached();
      } else bandId = await cached();
      if (!bandId) {
        if (serverSaysNo) {
          // Not (or no longer) on the list: end the session and clear this device's copy.
          await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
          await wipeLocalData().catch(() => undefined);
          setState({ status: 'not_authorised', email, wiped: true });
        } else setState({ status: 'not_authorised', email });
        return;
      }
      becomeReady(email, bandId, false);
    },
    [becomeReady],
  );

  useEffect(() => {
    if (CONFIG_MISSING) {
      setState({ status: 'config_error' });
      return;
    }
    if (IS_DEMO) {
      const user = localStorage.getItem(DEMO_USER_KEY) ?? (localStorage.getItem(LEGACY_DEMO_STARTED_KEY) ? DEMO_EMAIL : null);
      localStorage.removeItem(LEGACY_DEMO_STARTED_KEY);
      if (user) void demoSignIn(user);
      else setState({ status: 'signed_out' });
      return;
    }
    const sb = getSupabase()!;
    let cancelled = false;
    void sb.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const email = data.session?.user.email;
      if (email) void resolveOperator(email);
      else setState({ status: 'signed_out' });
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        stopEngine();
        setSessionCtx(null);
        setState({ status: 'signed_out' });
      } else if ((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session?.user.email && !resettingRef.current) {
        // While a reset code is exchanged, resetPasswordWithCode saves the new password first and opens the app itself.
        void resolveOperator(session.user.email);
      }
      // TOKEN_REFRESHED etc. keep the current state; access is re-checked below.
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      stopEngine();
    };
  }, [demoSignIn, resolveOperator]);

  // ─── Instant revocation: re-check the allowlist while the app is open ────
  const liveEmail = state.status === 'ready' && !state.isDemo ? state.email : null;
  useEffect(() => {
    if (!liveEmail) return;
    const sb = getSupabase();
    if (!sb) return;
    let busy = false;
    let gone = false;
    const check = async () => {
      if (busy || gone || !navigator.onLine) return;
      busy = true;
      try {
        const { data, error } = await sb.from('allowed_operators').select('id').eq('email', liveEmail).is('revoked_at', null).limit(1).maybeSingle();
        // An error (network, server) proves nothing: only a clean "no row" revokes.
        if (!error && !data && !gone) {
          gone = true;
          stopEngine();
          setSessionCtx(null);
          await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
          await wipeLocalData().catch(() => undefined);
          setState({ status: 'not_authorised', email: liveEmail, wiped: true });
        }
      } finally {
        busy = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    // A realtime change to our own allowlist row (e.g. revoked on another phone) triggers a check at once.
    const sub = liveQuery(() => db.allowed_operators.where('email').equals(liveEmail).toArray()).subscribe({
      next: (rows) => {
        if (rows.length > 0 && rows.every((o) => o.revoked_at)) void check();
      },
    });
    const timer = window.setInterval(() => void check(), ACCESS_CHECK_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      sub.unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [liveEmail]);

  const api = useMemo<AuthApi>(() => {
    const sb = () => {
      const c = getSupabase();
      if (!c) throw new AppError('AUTH_FAILED', 'Supabase is not configured');
      return c;
    };
    const checkPassword = (password: string) => {
      if (password.length < MIN_PASSWORD) throw new AppError('WEAK_PASSWORD');
    };
    return {
      state,
      isDemo: IS_DEMO,
      signInWithPassword: async (email, password, remember) => {
        if (IS_DEMO) return demoSignIn(email);
        setRememberMe(remember);
        const { error } = await sb().auth.signInWithPassword({ email: norm(email), password });
        if (error) throw authError(error);
      },
      signUpWithPassword: async (email, password, remember) => {
        checkPassword(password);
        if (IS_DEMO) return 'verify_code';
        setRememberMe(remember);
        const { data, error } = await sb().auth.signUp({ email: norm(email), password });
        if (error) throw authError(error);
        if (data.session) return 'signed_in';
        // Email already has a confirmed account: Supabase returns a user with no identities and sends nothing.
        if (data.user && (data.user.identities?.length ?? 0) === 0) throw new AppError('ALREADY_REGISTERED');
        return 'verify_code';
      },
      verifySignupCode: async (email, code) => {
        if (IS_DEMO) return demoSignIn(email);
        const { error } = await sb().auth.verifyOtp({ email: norm(email), token: code.trim(), type: 'signup' });
        if (error) throw authError(error);
      },
      resendSignupCode: async (email) => {
        if (IS_DEMO) return;
        const { error } = await sb().auth.resend({ type: 'signup', email: norm(email) });
        if (error) throw authError(error);
      },
      sendPasswordReset: async (email) => {
        if (IS_DEMO) return;
        const { error } = await sb().auth.resetPasswordForEmail(norm(email));
        if (error) throw authError(error);
      },
      resetPasswordWithCode: async (email, code, password, remember) => {
        checkPassword(password);
        if (IS_DEMO) return demoSignIn(email);
        setRememberMe(remember);
        const client = sb();
        // Hold the app closed until the new password is saved, so nobody lands inside with the old one.
        resettingRef.current = true;
        try {
          const { data, error } = await client.auth.verifyOtp({ email: norm(email), token: code.trim(), type: 'recovery' });
          if (error) throw authError(error);
          const signedIn = data.session?.user.email ?? email;
          const { error: pwError } = await client.auth.updateUser({ password });
          if (pwError) {
            // The code worked, so a session exists: let them choose the password again on the next screen.
            setState({ status: 'recovery', email: norm(signedIn) });
            throw authError(pwError);
          }
          await resolveOperator(signedIn);
        } finally {
          resettingRef.current = false;
        }
      },
      updatePassword: async (password) => {
        checkPassword(password);
        if (!IS_DEMO) {
          const { error } = await sb().auth.updateUser({ password });
          if (error) throw authError(error);
        }
        if (state.status === 'recovery') {
          if (IS_DEMO) await demoSignIn(state.email);
          else await resolveOperator(state.email);
        }
      },
      signOut: async () => {
        if (IS_DEMO) {
          localStorage.removeItem(DEMO_USER_KEY);
          setSessionCtx(null);
          setState({ status: 'signed_out' });
          return;
        }
        // Unsynced changes would be lost; only an admin who still has access can push them.
        if (state.status === 'ready') {
          const pending = await db.outbox.count();
          if (pending > 0) throw new AppError('PENDING_CHANGES', String(pending));
        }
        await getSupabase()?.auth.signOut({ scope: 'local' });
        stopEngine();
        setSessionCtx(null);
        // Nothing is waiting to upload (checked above), so the server has it all: clear this device's copy.
        // The next sign-in downloads a fresh one (also what makes supabase/reset_test_data.sql take effect).
        await wipeLocalData().catch(() => undefined);
        setState({ status: 'signed_out' });
      },
      startDemo: async () => {
        if (IS_DEMO) await demoSignIn(DEMO_EMAIL);
      },
    };
  }, [state, demoSignIn, resolveOperator]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside <AuthProvider>');
  return c;
}

export function useSession() {
  const { state } = useAuth();
  if (state.status !== 'ready') throw new Error('useSession requires a signed-in admin');
  return state;
}
