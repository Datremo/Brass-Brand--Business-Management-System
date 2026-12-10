/**
 * Tactile feedback that feels native on both phones.
 *
 * Android (Chrome, Samsung, installed app): the Vibration API, with short pulses tuned to feel like a
 * click rather than a buzz.
 * iPhone (iOS 18+): Safari has no Vibration API, but toggling a native `<input type="checkbox" switch>`
 * plays the system's own selection haptic. We keep one invisible switch and tap it. Must run inside a tap,
 * which is where every call site is. Older iOS: silent; the Motion spring on the control still answers.
 * Desktop / reduced data: no-op.
 */

type Pattern = number | number[];

let iosSwitch: HTMLLabelElement | null = null;

const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function isAppleTouch(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && typeof document !== 'undefined' && 'ontouchend' in document);
}

function iosTap(): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (!iosSwitch || !iosSwitch.isConnected) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;z-index:-1';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

function play(android: Pattern, iosTaps = 1): void {
  try {
    if (canVibrate()) {
      navigator.vibrate(android);
      return;
    }
    if (isAppleTouch()) {
      iosTap();
      for (let i = 1; i < iosTaps; i++) setTimeout(iosTap, i * 110);
    }
  } catch {
    /* blocked by browser policy: feedback is a nicety, never an error */
  }
}

/** Light selection tick (toggles, tabs, marking attendance). `ms` tunes the Android pulse. */
export function tick(ms = 10): void {
  play(Math.max(4, Math.min(ms, 30)));
}

export const haptic = {
  /** Selection change: tab, chip, segmented control. */
  light: () => play(6),
  /** A firmer press: confirming a sheet, saving. */
  medium: () => play(16),
  /** Done: finalized, paid, saved. */
  success: () => play([12, 70, 22], 2),
  /** Something needs attention. */
  warning: () => play([22, 90, 22], 2),
  /** Failed. */
  error: () => play([30, 60, 30, 60, 30], 3),
};
