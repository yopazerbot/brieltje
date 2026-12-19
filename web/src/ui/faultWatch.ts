/**
 * The watch on a page that stops answering (ui/faultReport.ts), in a worker, because a page caught in a loop can't
 * tell of it itself. The page sends a beat a second while the game plays in view, with the game's state as it would
 * report it; when the beats stop for HANG_MS, the worker sends one report with the last state. A device that slept
 * (the worker's own clock stood still too) is no fault. One report per page at most.
 */
const HANG_MS = 8000;
let last = 0; // the last beat (0: the page is hidden or not playing)
let state = '{}';
let mine = performance.now();
let sent = false;
self.onmessage = (e: MessageEvent<{ t: 'beat' | 'idle'; state?: string }>) => {
  if (e.data.t === 'beat') {
    last = performance.now();
    state = e.data.state ?? state;
  } else last = 0;
};
setInterval(() => {
  const now = performance.now();
  const slept = now - mine > 2500;
  mine = now;
  if (slept) {
    if (last) last = now;
    return;
  }
  if (!last || sent || now - last < HANG_MS) return;
  sent = true;
  let s: unknown = {};
  try {
    s = JSON.parse(state);
  } catch {
    // no state then
  }
  void fetch('/api/feedback/fault', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'hang', ms: Math.round(now - last), state: s }) }).catch(() => {});
}, 1000);
