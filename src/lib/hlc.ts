/**
 * Hybrid Logical Clock. Strings sort lexicographically in causal order across devices:
 *   "<15-digit ms>:<4-char base36 counter>:<device id>"
 * It only moves forward, so a phone with a wrong clock can't make older edits win.
 */
export interface HlcState {
  ms: number;
  counter: number;
}

export function formatHlc(ms: number, counter: number, device: string): string {
  return `${String(ms).padStart(15, '0')}:${counter.toString(36).padStart(4, '0')}:${device}`;
}

export function parseHlc(s: string): HlcState | null {
  const m = /^(\d{15}):([0-9a-z]{4}):/.exec(s);
  if (!m) return null;
  return { ms: Number(m[1]), counter: parseInt(m[2]!, 36) };
}

export function tickHlc(state: HlcState, wallMs: number): HlcState {
  if (wallMs > state.ms) return { ms: wallMs, counter: 0 };
  return { ms: state.ms, counter: state.counter + 1 };
}

export function receiveHlc(state: HlcState, remote: string, wallMs: number): HlcState {
  const r = parseHlc(remote);
  if (!r) return state;
  const ms = Math.max(state.ms, r.ms, wallMs);
  if (ms === state.ms && ms === r.ms) return { ms, counter: Math.max(state.counter, r.counter) + 1 };
  if (ms === state.ms) return { ms, counter: state.counter + 1 };
  if (ms === r.ms) return { ms, counter: r.counter + 1 };
  return { ms, counter: 0 };
}

const KEY = 'koli-hlc';

export class Hlc {
  private state: HlcState;
  constructor(private readonly device: string, private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    const saved = this.storage?.getItem(KEY);
    this.state = (saved && parseHlc(`${saved}:x`)) || { ms: 0, counter: 0 };
  }
  now(): string {
    this.state = tickHlc(this.state, Date.now());
    this.persist();
    return formatHlc(this.state.ms, this.state.counter, this.device);
  }
  receive(remote: string | null | undefined): void {
    if (!remote) return;
    this.state = receiveHlc(this.state, remote, Date.now());
    this.persist();
  }
  private persist() {
    try {
      this.storage?.setItem(KEY, `${String(this.state.ms).padStart(15, '0')}:${this.state.counter.toString(36).padStart(4, '0')}`);
    } catch {
      /* storage full or blocked — the in-memory clock still moves forward */
    }
  }
}
