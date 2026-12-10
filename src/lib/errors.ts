import { AppError } from '@/data/session';
import type { StringKey } from '@/i18n';
import { en } from '@/i18n/strings';

/** Every code that has an `err.<CODE>` message in the dictionary. */
const KNOWN = new Set(Object.keys(en).filter((k) => k.startsWith('err.')).map((k) => k.slice(4)));

/** Map any thrown error to a translated, actionable message. */
export function errorKey(e: unknown): StringKey {
  const code = e instanceof AppError ? e.code : e instanceof Error ? (/^([A-Z_]+)/.exec(e.message)?.[1] ?? '') : '';
  return (KNOWN.has(code) ? `err.${code}` : 'err.UNKNOWN') as StringKey;
}
