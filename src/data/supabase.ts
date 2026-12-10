import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { CONFIG_MISSING, IS_DEMO, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

let client: SupabaseClient | null = null;

/* ─── "Remember me on this device" ──────────────────────────────────────────
 * Checked (default): the session lives in localStorage and survives closing the app.
 * Unchecked: it lives in sessionStorage and ends when the app / tab is closed.
 * The choice itself is stored in localStorage so the next sign-in starts with it. */
const REMEMBER_KEY = 'koli-remember';

export function getRememberMe(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setRememberMe(remember: boolean): void {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
  } catch {
    /* private mode: keep the default */
  }
}

/** Reads from either store; writes only to the one the user chose (and clears the other). */
export const sessionStore: SupportedStorage = {
  getItem: (key) => {
    try {
      return sessionStorage.getItem(key) ?? localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    const keep = getRememberMe();
    try {
      (keep ? localStorage : sessionStorage).setItem(key, value);
      (keep ? sessionStorage : localStorage).removeItem(key);
    } catch {
      /* storage full or blocked: the session still works until the tab closes */
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/** Email + password auth; 6-digit codes are verified inside the app (no links leave the PWA). */
export function getSupabase(): SupabaseClient | null {
  if (IS_DEMO || CONFIG_MISSING) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'koli-band-auth',
        storage: sessionStore,
      },
      realtime: { params: { eventsPerSecond: 5 } },
    });
  }
  return client;
}
