/**
 * The pauses the loading takes between two pieces of work (Yoshi, 20 Dec 2026: "this freezes": the bar stood at 53%
 * and the start took two minutes, the game's tab behind another window for most of them). A browser draws no frames
 * for a tab that is hidden or covered, and lets a row of its timers go off only once a second. The loading paused on
 * a zero timer after every ground tile of the village and on the next frame between its steps, so out of view it
 * built one tile a second and stood still at the steps; measured, the village was in 43 s later than in view, and
 * the rest came on its time limits.
 *
 * These pauses go on in a hidden tab, by a message on a channel, which a browser never slows:
 * - `soon`: after the work that is waiting now. In view a zero timer, as it was.
 * - `nextFrame`: after the next frame is drawn and done with. Hidden, where no frame comes: soon; and a wait begun
 *   in view ends as the tab is hidden.
 * In view nothing changes.
 *
 * What times frames waits for the tab instead (`inView`): the graphics test draws frames and reads a pixel back to
 * time them, and for a hidden tab the browser serves that last (measured: one test stopped the page for 8 s, the next
 * for 52 s, and a click on the page waited as long). And the limit on a load that hangs counts time in view only
 * (`inViewTimer`): play does not begin in a tab nobody is looking at.
 */
export interface PauseEnv {
  hidden(): boolean;
  /** `fn` after a zero timer */
  timer(fn: () => void): void;
  /** `fn` as the next frame is drawn */
  frame(fn: () => void): void;
  /** `fn` after the waiting work, never slowed */
  post(fn: () => void): void;
  /** `fn` each time the tab is hidden or shown */
  onChange(fn: () => void): void;
}

export function makePauses(env: PauseEnv): { soon(): Promise<void>; nextFrame(): Promise<void>; inView(): Promise<void> } {
  /** The waits for a frame begun in view: each ends once, by its frame or as the tab is hidden */
  const frames = new Set<() => void>();
  /** The waits for the tab to be shown */
  const shown = new Set<() => void>();
  let watching = false;
  const watch = () => {
    if (watching) return;
    watching = true;
    env.onChange(() => {
      const all = [...(env.hidden() ? frames : shown)];
      (env.hidden() ? frames : shown).clear();
      for (const end of all) env.post(end);
    });
  };
  const soon = (): Promise<void> => new Promise((r) => (env.hidden() ? env.post(r) : env.timer(r)));
  const nextFrame = (): Promise<void> =>
    new Promise((resolve) => {
      if (env.hidden()) return env.post(resolve);
      watch();
      let over = false;
      const end = () => {
        if (over) return;
        over = true;
        frames.delete(end);
        resolve();
      };
      frames.add(end);
      env.frame(() => env.timer(end));
    });
  const inView = async (): Promise<void> => {
    // Shown, and a frame drawn and done with since: the tab is being drawn again (hidden again meanwhile: once more).
    while (env.hidden()) {
      watch();
      await new Promise<void>((r) => shown.add(r));
      await nextFrame();
    }
  };
  return { soon, nextFrame, inView };
}

export interface ViewClock {
  hidden(): boolean;
  now(): number;
  /** `fn` after `ms`; the function returned calls it off */
  wait(fn: () => void, ms: number): () => void;
  onChange(fn: () => void): void;
}

/** `fn` once the tab has been in view for `ms` in all: the time it is hidden does not count. */
export function inViewTimer(env: ViewClock, ms: number, fn: () => void): void {
  let left = ms;
  let since = 0;
  let off: (() => void) | null = null;
  let over = false;
  const start = () => {
    since = env.now();
    off = env.wait(() => {
      over = true;
      off = null;
      fn();
    }, left);
  };
  env.onChange(() => {
    if (over) return;
    if (!env.hidden()) return void (off ?? start());
    if (!off) return;
    off();
    off = null;
    left = Math.max(0, left - (env.now() - since));
  });
  if (!env.hidden()) start();
}

/** The page's own: made at the first pause (this file is read by the tests too, where there is no page). */
let page: ReturnType<typeof makePauses> | null = null;
function pauses(): ReturnType<typeof makePauses> {
  if (page) return page;
  const queue: (() => void)[] = [];
  let port: MessagePort | null = null;
  if (typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => queue.shift()?.();
    port = channel.port2;
  }
  return (page = makePauses({
    hidden: () => document.visibilityState === 'hidden',
    timer: (fn) => void setTimeout(fn, 0),
    frame: (fn) => void requestAnimationFrame(fn),
    post: (fn) => {
      if (!port) return void setTimeout(fn, 0);
      queue.push(fn);
      port.postMessage(0);
    },
    onChange: (fn) => document.addEventListener('visibilitychange', fn),
  }));
}

/** After the work that is waiting now: a pause between two pieces of work, in a hidden tab too. */
export const soon = (): Promise<void> => pauses().soon();
/** The next frame drawn and done with; in a hidden tab, where none is drawn, soon. */
export const nextFrame = (): Promise<void> => pauses().nextFrame();
/** At once in view; in a hidden tab once it is shown and drawn again. Before work that times frames. */
export const inView = (): Promise<void> => pauses().inView();
/** `fn` once the tab has been in view for `ms` in all. */
export function afterInView(ms: number, fn: () => void): void {
  inViewTimer({
    hidden: () => document.visibilityState === 'hidden',
    now: () => performance.now(),
    wait: (f, t) => {
      const id = setTimeout(f, t);
      return () => clearTimeout(id);
    },
    onChange: (f) => document.addEventListener('visibilitychange', f),
  }, ms, fn);
}
