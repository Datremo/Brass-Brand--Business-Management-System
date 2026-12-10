const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
const forcedDemo = String(import.meta.env.VITE_DEMO_MODE ?? '').toLowerCase() === 'true';
const placeholder = !url || !key || url.includes('YOUR-PROJECT-REF') || key.startsWith('your-');

/**
 * Demo / Local Preview mode: the full app runs on this device only (IndexedDB), no Supabase.
 * Development falls back to it when the keys are missing. A production build never does:
 * it needs VITE_DEMO_MODE=true to run as a demo, otherwise it shows a configuration error.
 */
export const IS_DEMO = forcedDemo || (placeholder && !import.meta.env.PROD);
/** Production build without Supabase keys (and not an explicit demo): refuse to start. */
export const CONFIG_MISSING = !IS_DEMO && placeholder;
export const SUPABASE_URL = url;
export const SUPABASE_ANON_KEY = key;
