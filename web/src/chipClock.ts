/**
 * The graphics chip's own clock: how long it was busy with a picture (EXT_disjoint_timer_query_webgl2). Chrome and Edge
 * have it on a computer; Firefox and Safari don't, and src/sharpness.ts does without.
 *
 * One picture in EVERY is timed. Its time comes in a few pictures later, once the chip is done with it: nothing waits for
 * that. The clock runs on while the chip waits for the page's next orders, so it shows never less than the chip's work.
 */

interface Timer {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

const EVERY = 4;
/** At most so many times on their way: a chip further behind than that has said enough. */
const MOST = 4;

export class ChipClock {
  private gl: WebGL2RenderingContext;
  private timer: Timer | null;
  private free: WebGLQuery[] = [];
  /** The pictures timed whose times are still to come; `old`: they don't count any more. */
  private due: { query: WebGLQuery; old: boolean }[] = [];
  private drawn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null;
  }

  /** Round the drawing of a whole picture. */
  time(draw: () => void): void {
    const { gl, timer } = this;
    const query = timer && ++this.drawn % EVERY === 0 && this.due.length < MOST ? this.free.pop() ?? gl.createQuery() : null;
    if (!timer || !query) return draw();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    try {
      draw();
    } finally {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      this.due.push({ query, old: false });
    }
  }

  /** The newest time that came in since the last call (ms); null when none did. */
  read(): number | null {
    const { gl, timer, due } = this;
    if (!timer || !due.length) return null;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) this.forget(); // its clock was stopped or changed pace (the chip slept): what it says of these is nothing
    let ms: number | null = null;
    while (due.length && gl.getQueryParameter(due[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query, old } = due.shift()!;
      const ns = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
      this.free.push(query);
      if (!old && ns > 0) ms = ns / 1e6;
    }
    return ms;
  }

  /** What is on its way was drawn another way (another size, another preset): it doesn't count any more. */
  forget(): void {
    for (const d of this.due) d.old = true;
  }
}
