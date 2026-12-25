/**
 * A smooth start (Yoshi, 14 Nov 2026: "take a bit longer to load but have a smooth start instead"). What used to come
 * in during the first seconds of play (the village from the house, the villagers, the leaf cards' pictures, the shot
 * index, the map's village, the gardens' and the countryside's life) is in before the start screen goes, and then a few
 * frames are drawn behind it from where play begins: the shader programs' first use and the textures' uploads are paid
 * there, unseen. main.ts says what to wait for and which views to draw; this module waits, paces and counts.
 */
import type * as THREE from 'three';

/** Before play a job works this long between pauses (the bar and the start screen go on in the pauses). */
const FLAT_MS = 50;
/** After play: this much a frame, and nothing in a frame that follows one longer than LONG_MS (see `long`). */
const SLICE_MS = 2;
const LONG_MS = 18;
/**
 * A warm-up view is done once nothing new comes and two frames in a row take under QUICK_MS; at most MAX_FRAMES. A
 * frame's time runs until the chip is seen to be done (chipDone), one or two of a 60 Hz screen's frames later: 20 to 50 ms
 * with nothing wrong. At 20 ms no view was ever done, and each start drew all 12 frames of all 8 views: 3 s for nothing.
 */
const QUICK_MS = 70;
const MAX_FRAMES = 12;
/** Calm (StartWarm.calm): this long without a frame over FROZEN_MS, CALM_MAX at most; each view for CALM_VIEW frames. */
const CALM_MS = 1500;
const FROZEN_MS = 150;
const CALM_MAX = 6000;
const CALM_VIEW = 8;

let begun = false;
/** The pause between two slices before play: a zero timer, or the one main.ts gives (`restWith`). */
let rest: () => Promise<unknown> = () => new Promise((r) => setTimeout(r, 0));
/** Another pause before play: src/pause.ts's, which goes on in a hidden tab (a timer there goes off once a second). */
export function restWith(pause: () => Promise<unknown>): void {
  rest = pause;
}
/** The last frame's length (ms) and the usual one, from the page's own frames; kept once play has begun and a job asks */
let gap = 0;
let usual = 1000 / 60;
let lastFrame = 0;
let ticking = false;
function tick(t: number): void {
  gap = lastFrame ? t - lastFrame : 0;
  lastFrame = t;
  if (gap > 0 && gap < 250) usual += (gap - usual) * 0.05;
  requestAnimationFrame(tick);
}
/** A long frame: over LONG_MS, or where every frame is longer (a slow phone), well over the usual one. */
const long = () => gap <= 0 || gap > (usual < LONG_MS ? LONG_MS : usual * 1.3);

/** Play has begun: from now on the jobs that are left work a little a frame (pace). */
export function playBegins(): void {
  begun = true;
}

/** The frame (its start, from `tick`) whose SLICE_MS a job has had: one slice a frame for all the jobs together */
let sliceFrame = -1;

/**
 * Waits for the next slice of a job and says how long it may work (ms). Before play: at once, FLAT_MS. After play:
 * after a frame is drawn, SLICE_MS, shared: one job a frame (the others wait for the frames after), and never just
 * after a long frame. The jobs that take it: the shot index (world/shotRaycast.ts), the leaf cards' pictures
 * (world/leafCards.ts), the map's village (ui/bigmap.ts).
 */
export async function pace(): Promise<number> {
  if (!begun) {
    await rest();
    return FLAT_MS;
  }
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(tick);
  }
  for (;;) {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    if (long() || sliceFrame === lastFrame) continue;
    sliceFrame = lastFrame;
    return SLICE_MS;
  }
}

/**
 * The pause between two pieces of work on rooms that come in (world/cafeRooms.ts, churchRooms.ts, cafeLook.ts). Before
 * play the loading's own, at once; in play as soon as the browser has time over, and at the latest after `most` ms. A
 * page whose frames take all its time never has any, so each pause lasts to its limit: at half a second, 36 of them in
 * a row, the café by the church stood bare for 23 s after play began.
 */
export function idle(most = 100): Promise<void> {
  if (!begun) return rest().then(() => undefined);
  return new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: most }) : setTimeout(r, 30)));
}

/**
 * Waits for every job (a job that fails counts as done; its own code says so), or until `until` (the page's clock, ms):
 * then play begins and the jobs left go on. `show` gets the share done (0 to 1), which creeps on between jobs so the
 * bar never stands still.
 */
export async function gather(jobs: (Promise<unknown> | null | undefined)[], until: number, show: (share: number) => void): Promise<void> {
  const all = jobs.filter((j): j is Promise<unknown> => !!j);
  let done = 0;
  let shown = 0;
  const step = () => {
    // Towards the next job's share, never past it.
    const next = Math.min(1, (done + 0.9) / Math.max(1, all.length));
    shown = Math.max(shown, done / Math.max(1, all.length));
    shown += (next - shown) * 0.06;
    show(shown);
  };
  const creep = setInterval(step, 100);
  try {
    await Promise.race([
      Promise.all(all.map((j) => j.catch(() => undefined).then(() => {
        done++;
        step();
      }))),
      new Promise((r) => setTimeout(r, Math.max(0, until - performance.now()))),
    ]);
  } finally {
    clearInterval(creep);
  }
}

/** What `chipDone` needs of a WebGL 2 context (a WebGL 1 context has no fences: `fenceSync` is missing there). */
export interface ChipQueue {
  fenceSync?(condition: number, flags: number): unknown;
  getSyncParameter?(sync: never, name: number): unknown;
  deleteSync?(sync: never): void;
  flush(): void;
  readPixels(x: number, y: number, w: number, h: number, format: number, type: number, into: ArrayBufferView): void;
  readonly RGBA: number;
  readonly UNSIGNED_BYTE: number;
}
const SYNC_GPU_COMMANDS_COMPLETE = 0x9117;
const SYNC_STATUS = 0x9114;
const SIGNALED = 0x9119;
/** At most this long for the chip (ms): then the wait is over all the same (a lost context never signals). */
const CHIP_MAX = 15000;
const onePixel = new Uint8Array(4);

/**
 * Resolves once the graphics chip has done all that was asked of it so far, the page going on meanwhile: a fence in the
 * chip's queue, looked at between the page's other work (`pause`). Reading a pixel back, as before, waits for the
 * same moment but stops the page until then: 2 to 5 s at a time while the chip builds shaders for what was just drawn
 * (Yoshi, 20 Dec 2026: "this freezes, I can't click"). Without fences (WebGL 1) the pixel is read as before.
 */
export async function chipDone(gl: ChipQueue, pause: () => Promise<unknown> = rest): Promise<void> {
  const sync = gl.fenceSync?.(SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
  if (!sync || !gl.getSyncParameter) return void gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePixel);
  gl.flush(); // or the fence may wait in the page's own queue
  const end = performance.now() + CHIP_MAX;
  try {
    // A fence changes only between two of the page's tasks: a pause before each look.
    do await pause();
    while (gl.getSyncParameter(sync as never, SYNC_STATUS) !== SIGNALED && performance.now() < end);
  } finally {
    gl.deleteSync?.(sync as never);
  }
}

/**
 * The warm-up frames behind the start screen. The frame loop (main.ts) asks `place` for the camera each frame on the
 * start screen and, while a view is being warmed, has `draw` draw it; `frames` goes through the views.
 */
export class StartWarm {
  /** Puts the player and the camera where the view being warmed looks from; null when none */
  private view: (() => void) | null = null;
  private began = 0;
  private drawn: ((ms: number) => void) | null = null;
  /** A frame was drawn and the chip is still at it: none drawn meanwhile */
  private waiting = false;

  /** Being drawn now, or held until play (hold): the villagers and the like come out for it (main.ts). */
  get on(): boolean {
    return this.view !== null;
  }

  /**
   * After the warm-up, until play begins: the camera where play begins (`view`), drawn when `drawn` (after `calm`: a
   * pause in the drawing let the freezes come back). Back at the start screen's
   * view for those last frames, everything placed round the eye (the tiles, the grass, what is shown near) went back
   * to the house and was placed again in the first frame of play, and things near the house went into its shadow.
   */
  hold(view: (() => void) | null, drawn = false): void {
    this.view = view;
    this.drawn = drawn ? () => undefined : null;
  }

  /** The frame loop on the start screen: the camera for this frame, the view being warmed or else `still` (the start screen's). */
  place(still: () => void): void {
    this.began = performance.now();
    (this.view ?? still)();
  }

  /**
   * The frame loop on the start screen, after everything is placed: draws the view being warmed, then waits for the
   * chip with the page going on (chipDone): no frame is drawn until the chip is done with this one, and the frame's
   * time runs until then, as it did.
   */
  draw(render: () => void, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    if (!this.view || !this.drawn || this.waiting) return;
    const began = this.began;
    render();
    this.waiting = true;
    void chipDone(gl as unknown as ChipQueue).catch(() => undefined).then(() => {
      this.waiting = false;
      this.drawn?.(performance.now() - began);
    });
  }

  /**
   * Draws each view until no new shader program or texture comes, two frames in a row take under QUICK_MS and `busy`
   * (the glass's probe in the middle of its views) is over; MAX_FRAMES at most. Stops at `until` (the page's clock).
   * `step` is told how many views are done. `cancel` stops it after the frame being drawn.
   */
  async frames(views: (() => void)[], info: THREE.WebGLInfo, busy: () => boolean, until: number, step: (done: number) => void): Promise<void> {
    this.cancelled = false;
    // No frame drawn by then (a hidden page draws none): play begins all the same.
    let timer = 0;
    const late = new Promise<null>((r) => (timer = window.setTimeout(() => r(null), Math.max(0, until - performance.now()))));
    try {
      for (let i = 0; i < views.length && performance.now() < until && !this.cancelled; i++) {
        this.view = views[i];
        let programs = -1;
        let textures = -1;
        let quick = 0;
        for (let n = 0; n < MAX_FRAMES; n++) {
          const ms = await Promise.race([new Promise<number>((r) => (this.drawn = r)), late]);
          if (ms === null || this.cancelled) return;
          const p = info.programs?.length ?? 0;
          const grew = p !== programs || info.memory.textures !== textures;
          programs = p;
          textures = info.memory.textures;
          quick = ms < QUICK_MS ? quick + 1 : 0;
          if (!grew && quick >= 2 && !busy()) break;
          if (performance.now() >= until) break;
        }
        step(i + 1);
      }
    } finally {
      clearTimeout(timer);
      this.view = null;
      this.drawn = null;
    }
  }

  /**
   * Goes on drawing the views in turn until the frames have been calm for CALM_MS. A graphics driver (NVIDIA's, on
   * Windows) makes faster versions of the shaders once they have been drawn a while, and every drawing waits for it:
   * freezes of 0.2 to 2.8 s with nothing new on the page, until now in the first seconds of play. Here they pass unseen.
   */
  async calm(views: (() => void)[], until: number): Promise<void> {
    const end = Math.min(until, performance.now() + CALM_MAX);
    let timer = 0;
    const late = new Promise<null>((r) => (timer = window.setTimeout(() => r(null), Math.max(0, end - performance.now()))));
    try {
      let last = performance.now();
      let since = last;
      for (let n = 0; views.length && last < end && last - since < CALM_MS && !this.cancelled; n++) {
        this.view = views[Math.floor(n / CALM_VIEW) % views.length];
        if ((await Promise.race([new Promise<number>((r) => (this.drawn = r)), late])) === null) return;
        const now = performance.now();
        if (now - last > FROZEN_MS) since = now;
        last = now;
      }
    } finally {
      clearTimeout(timer);
      this.view = null;
      this.drawn = null;
    }
  }

  private cancelled = false;

  /** Stop the warm-up after the frame being drawn (main.ts: something else placed the player meanwhile). */
  cancel(): void {
    this.cancelled = true;
  }
}
