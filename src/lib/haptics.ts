/** Light tactile tick. Android Chrome vibrates; iOS Safari has no Vibration API, so it is a silent no-op
 *  and the UI relies on the identical Motion spring for feedback. */
export function tick(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* some browsers throw when vibration is blocked by policy */
  }
}
