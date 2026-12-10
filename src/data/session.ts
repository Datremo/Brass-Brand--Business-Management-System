import { Hlc } from '@/lib/hlc';
import { deviceId } from '@/lib/ids';

export interface SessionCtx {
  bandId: string;
  email: string;
  isDemo: boolean;
}

export const DEVICE_ID = deviceId();
export const hlc = new Hlc(DEVICE_ID);

let ctx: SessionCtx | null = null;
let writeListener: (() => void) | null = null;

export function setSessionCtx(next: SessionCtx | null): void {
  ctx = next;
}

export function getCtx(): SessionCtx {
  if (!ctx) throw new Error('NO_SESSION: sign in first');
  return ctx;
}

export function maybeCtx(): SessionCtx | null {
  return ctx;
}

export function onLocalWrite(fn: (() => void) | null): void {
  writeListener = fn;
}

export function notifyWrite(): void {
  writeListener?.();
}

export class AppError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

/** Every signed-in account is an admin; the server's RLS still checks the allowlist. */
export function requireAdmin(): SessionCtx {
  return getCtx();
}
