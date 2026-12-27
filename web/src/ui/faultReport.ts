import { notOurs, stackLines } from '../../shared/faultText.mjs';
import { ofTheNetwork } from '../tellFault';

/**
 * The game tells of its own faults (Yoshi, 19 Dec 2026: a player's game froze after a car crash and nothing was left
 * to find it by): an error nobody caught, a promise nobody handled, the page standing still for seconds, the page not
 * answering at all (ui/faultWatch.ts, a worker) and a lost graphics context. What is caught on purpose, so that the rest
 * goes on, comes here through tellFault.ts. Each goes to the server as a report
 * among the players' own (server/feedback.mjs fault): what happened, where in our code, and the game's state as a
 * report has it. No name, no picture, nothing typed. A few per page at most, each message once.
 */
declare const __BRIEL_BUILD__: string;
type Kind = 'error' | 'promise' | 'freeze' | 'hang' | 'context';
const MOST: Record<Kind, number> = { error: 3, promise: 2, freeze: 2, hang: 1, context: 1 };
const WARM_MS = 20_000; // the first moments of a game load a lot: not counted
const FREEZE_MS = 3000; // the page stood still this long, and came back
const HANG_MS = 8000; // past this the worker has told of it already
const SLEEP_MS = 60_000; // longer than this the device slept

export function watchFaults(o: { state: () => Record<string, unknown>; active: () => boolean; canvas: HTMLCanvasElement }): void {
  const sent: Record<Kind, number> = { error: 0, promise: 0, freeze: 0, hang: 0, context: 0 };
  const seen = new Set<string>();
  const state = (): Record<string, unknown> => {
    try {
      return { ...o.state(), build: __BRIEL_BUILD__ };
    } catch {
      return { build: __BRIEL_BUILD__ };
    }
  };
  const send = (kind: Kind, more: { msg?: string; stack?: string[]; ms?: number } = {}): void => {
    const key = `${kind}:${more.msg ?? ''}`;
    if (sent[kind] >= MOST[kind] || seen.has(key)) return;
    seen.add(key);
    sent[kind]++;
    void fetch('/api/feedback/fault', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ...more, state: state() }) }).catch(() => {});
  };
  const text = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);

  addEventListener('error', (e) => {
    const stack = e.error instanceof Error ? e.error.stack ?? '' : '';
    if (notOurs(e.message, e.filename, stack)) return;
    const at = stackLines(stack);
    send('error', { msg: text(e.message), stack: at.length ? at : stackLines(`at (${e.filename}:${e.lineno}:${e.colno})`) });
  });
  addEventListener('unhandledrejection', (e) => {
    const r: unknown = e.reason;
    const stack = r instanceof Error ? r.stack ?? '' : '';
    const msg = r instanceof Error ? `${r.name}: ${r.message}` : r;
    // A fetch that failed or was stopped is the network's, not a fault of the game.
    if (notOurs(msg, '', stack) || ofTheNetwork(r)) return;
    send('promise', { msg: text(msg), stack: stackLines(stack) });
  });
  o.canvas.addEventListener('webglcontextlost', () => send('context'));

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./faultWatch.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => (worker = null);
  } catch {
    worker = null;
  }
  let since = 0; // when the game began to play in view (0: it doesn't)
  let last = performance.now();
  const idle = (): void => {
    since = 0;
    worker?.postMessage({ t: 'idle' });
  };
  addEventListener('visibilitychange', () => document.hidden && idle());
  addEventListener('pagehide', idle);
  // A timer, not the frames: a window behind another draws no frames and is no fault; a timer of a page in view runs on.
  setInterval(() => {
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (document.hidden || !o.active()) return idle();
    if (!since) since = now;
    const warm = now - since > WARM_MS + gap;
    if (warm && gap > FREEZE_MS && gap < HANG_MS) send('freeze', { ms: Math.round(gap) });
    if (gap > SLEEP_MS) since = now;
    if (now - since > WARM_MS) {
      let s = '{}';
      try {
        s = JSON.stringify(state());
      } catch {
        // a beat without the state
      }
      worker?.postMessage({ t: 'beat', state: s });
    }
  }, 1000);
}
