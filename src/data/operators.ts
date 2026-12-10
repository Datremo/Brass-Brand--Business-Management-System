import { addLocalOperator, revokeLocalOperator } from './repo';
import { AppError, getCtx, requireAdmin } from './session';
import { getSupabase } from './supabase';
import { getSyncEngine } from './finalize';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owner-only, online-only in live mode (the allowlist is security-critical, so no offline queue). */
export async function addOperator(emailRaw: string): Promise<void> {
  const c = requireAdmin();
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL.test(email)) throw new AppError('INVALID_EMAIL');
  if (c.isDemo) return addLocalOperator(email);
  if (!navigator.onLine) throw new AppError('OFFLINE');
  const { error } = await getSupabase()!.from('allowed_operators').insert({ band_id: c.bandId, email, role: 'admin' });
  if (error) throw new AppError(/duplicate|unique/i.test(error.message) ? 'ALREADY_ADMIN' : 'SERVER_ERROR', error.message);
  await getSyncEngine()?.syncNow();
}

export async function revokeOperator(id: string): Promise<void> {
  const c = requireAdmin();
  if (c.isDemo) return revokeLocalOperator(id);
  if (!navigator.onLine) throw new AppError('OFFLINE');
  const { error } = await getSupabase()!.from('allowed_operators').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) {
    const code = /SELF_REVOKE/.test(error.message) ? 'SELF_REVOKE' : /LAST_ADMIN/.test(error.message) ? 'LAST_ADMIN' : 'SERVER_ERROR';
    throw new AppError(code, error.message);
  }
  await getSyncEngine()?.syncNow();
}

export function currentEmail(): string {
  return getCtx().email;
}
