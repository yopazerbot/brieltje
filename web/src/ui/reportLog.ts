/**
 * What a report (ui/report.ts, Yoshi, 17 Dec 2026) needs from before it opens, kept here because the panel itself loads
 * only when it is first opened: the frame times of the last 10 seconds, the last errors' messages, and the frame as it
 * was when F1 or the menu's button was pressed. Small and always on: one number a frame, and nothing at all until an
 * error happens. Nothing here leaves the page unless the player sends a report.
 */

const SPAN_MS = 10_000;
const SLOTS = 2400; // 10 s at 240 frames a second

/** The time between frames over the last 10 seconds: its average and its worst (ms). */
export class FrameLog {
  private dt = new Float32Array(SLOTS);
  private at = new Float64Array(SLOTS);
  private next = 0;
  private last = -1;

  /** Once a frame, with the loop's clock (performance.now()). */
  tick(now: number): void {
    if (this.last >= 0) {
      this.dt[this.next] = now - this.last;
      this.at[this.next] = now;
      this.next = (this.next + 1) % SLOTS;
    }
    this.last = now;
  }

  /** Average and worst of the last 10 s, or null before there were any frames. */
  stats(now = performance.now()): { avg: number; max: number } | null {
    let sum = 0;
    let max = 0;
    let n = 0;
    for (let i = 0; i < SLOTS; i++) {
      if (this.at[i] === 0 || now - this.at[i] > SPAN_MS) continue;
      sum += this.dt[i];
      max = Math.max(max, this.dt[i]);
      n++;
    }
    return n ? { avg: sum / n, max } : null;
  }
}

/** The last five errors' messages (no stack, no file names), at most 300 characters each. */
export const errorLog: string[] = [];
function note(msg: unknown): void {
  const s = String(msg ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!s) return;
  errorLog.push(s);
  if (errorLog.length > 5) errorLog.shift();
}

/** Starts noting errors: uncaught ones, rejected promises nobody handled, and console.error's first argument. */
export function watchErrors(): void {
  window.addEventListener('error', (e) => note(e.message));
  window.addEventListener('unhandledrejection', (e) => note(e.reason instanceof Error ? e.reason.message : e.reason));
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    original(...args);
    try {
      note(args[0] instanceof Error ? args[0].message : args[0]);
    } catch {
      // a value that can't become text: left out
    }
  };
}

/**
 * The frame as it is now: drawn by `render`, then copied in the same task (the canvas's drawing buffer is cleared
 * once the page has shown it), at most 1600 pixels wide. Null when the canvas can't be read.
 */
export function grabFrame(canvas: HTMLCanvasElement, render: () => void): HTMLCanvasElement | null {
  try {
    render();
    const k = Math.min(1, 1600 / canvas.width, 2400 / canvas.height);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(canvas.width * k));
    out.height = Math.max(1, Math.round(canvas.height * k));
    const g = out.getContext('2d');
    if (!g) return null;
    g.drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  } catch {
    return null;
  }
}
