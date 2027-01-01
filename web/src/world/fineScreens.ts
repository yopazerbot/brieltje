import * as THREE from 'three';

/**
 * What the finer furniture shows, on Medium and up (world/fineFurniture.ts): the work on the desk's wide screen and the print on the wall
 * (tools/fine_screens.mjs), and on the bike's screen a ride filmed in this very village (tools/dev/film), its numbers drawn over it here. Low
 * keeps the pictures drawn in code (world/screens.ts), and so does a browser that can't read the film.
 *
 * The film is bare VP9 pictures one after another in an IVF file, read by the browser's own decoder (WebCodecs), each drawn on a canvas: no
 * video element, so nothing that wants to play by itself, asks for ranges of a file or shows up among the computer's media keys.
 */
const FILM = '/models/ride.ivf';
const W = 960;
const H = 540;

/** An IVF file's pictures: how many a second, and each one's bytes. Throws on anything else. */
export function readIvf(file: ArrayBuffer): { fps: number; codec: string; frames: Uint8Array[] } {
  const view = new DataView(file), word = (at: number) => String.fromCharCode(...new Uint8Array(file, at, 4));
  if (file.byteLength < 44 || word(0) !== 'DKIF') throw new Error('not an IVF file');
  const fps = view.getUint32(16, true) / view.getUint32(20, true), frames: Uint8Array[] = [];
  for (let at = view.getUint16(6, true); at + 12 <= file.byteLength; ) {
    const size = view.getUint32(at, true);
    if (!size || at + 12 + size > file.byteLength) throw new Error('an IVF file cut short');
    frames.push(new Uint8Array(file, at + 12, size));
    at += 12 + size;
  }
  if (!(fps >= 1 && fps <= 60)) throw new Error('an IVF file without a pace');
  return { fps, codec: word(8), frames };
}

const CONFIG = { codec: 'vp09.00.31.08', codedWidth: W, codedHeight: H, optimizeForLatency: true };
/** So many decoders lost one after another, without a picture from them: it stands still from there */
const LOST = 3;

/** The ride on the bike's screen: the film goes round and round, its first picture follows on its last. */
class Ride {
  private decoder: VideoDecoder | null = null;
  private film: ReturnType<typeof readIvf> | null = null;
  private shown: VideoFrame | null = null;
  private fed = 0;
  private due = 0;
  private lost = 0;
  private gone = false;
  private readonly g: CanvasRenderingContext2D;
  /** The numbers lie over the film on a glass of their own: written once a second, not for every picture */
  private readonly glass: CanvasRenderingContext2D;
  private second = -1;
  readonly texture: THREE.CanvasTexture;

  constructor() {
    const sheet = (alpha: boolean) => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [W, H];
      return c.getContext('2d', { alpha })!;
    };
    this.g = sheet(false);
    this.glass = sheet(true);
    this.texture = new THREE.CanvasTexture(this.g.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  async open(): Promise<void> {
    if (!('VideoDecoder' in window) || !(await VideoDecoder.isConfigSupported(CONFIG)).supported) throw new Error('no decoder for it');
    const got = await fetch(FILM);
    if (!got.ok) throw new Error(`${FILM}: ${got.status}`);
    this.film = readIvf(await got.arrayBuffer());
    if (!this.gone) this.begin();
  }

  /**
   * A decoder, on from the film's first picture (nothing but that one can be read by itself). A browser takes a decoder back that hasn't been
   * used for a while, as when the page was in the background: then this again.
   */
  private begin(): void {
    const round = this.film!.frames.length;
    this.fed = Math.ceil(this.fed / round) * round;
    this.decoder = new VideoDecoder({
      output: (frame) => {
        if (this.gone) return frame.close();
        this.lost = 0;
        this.shown?.close();
        this.shown = frame;
      },
      error: (e) => {
        if (++this.lost >= LOST) console.warn('the ride', e);
      },
    });
    this.decoder.configure(CONFIG);
  }

  /** `dt` seconds on, `t` in all: whether there is a new picture. */
  step(dt: number, t: number): boolean {
    const { film } = this;
    if (!film || !this.decoder) return false;
    if (this.decoder.state === 'closed' && this.lost < LOST) this.begin();
    const { decoder } = this, round = film.frames.length;
    if (decoder.state !== 'configured') return false;
    this.due = Math.min(this.due + dt * film.fps, 4); // after a pause it goes on from where it was
    for (; this.due >= 1 && decoder.decodeQueueSize < 4; this.due--, this.fed++) {
      const i = this.fed % round;
      decoder.decode(new EncodedVideoChunk({ type: i ? 'delta' : 'key', timestamp: Math.round((this.fed * 1e6) / film.fps), data: film.frames[i] }));
    }
    if (!this.shown) return false;
    const { g } = this;
    g.drawImage(this.shown, 0, 0, W, H);
    // Under the plates as through frosted glass: leaves and roofs going by would pull at the numbers.
    g.save();
    plates(g);
    g.clip();
    g.filter = 'blur(10px)';
    g.drawImage(this.shown, 0, 0, W, H);
    g.restore();
    this.shown.close();
    this.shown = null;
    if (this.second !== Math.floor(t)) numbers(this.glass, (this.second = Math.floor(t)), (this.fed % round) / round);
    g.drawImage(this.glass.canvas, 0, 0);
    this.texture.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.gone = true;
    this.shown?.close();
    this.shown = null;
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.texture.dispose();
  }
}

/** White, soft grey and sage once the game's own tone mapping is over them, which lifts the middle tones: here they are darker than they look. */
const INK = '#f6f8f6', SOFT = '#abb5af', SAGE = '#8db09d', FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
/** The plates in the two upper corners: how far from the edges, how wide, how high. */
const EDGE = 30;
const WIDE = 236;
const HIGH = 140;
const LEFTS = [EDGE, W - EDGE - WIDE];
function plates(g: CanvasRenderingContext2D): void {
  g.beginPath();
  for (const x of LEFTS) g.roundRect(x, EDGE, WIDE, HIGH, 12);
}
/** The ride had been going for so long when the page opened, and begins anew after so long (s). */
const GOING = 2301;
const RIDE = 5400;
/** m/s on the whole, and at `round` of the film (0 to 1), as it was filmed (tools/dev/film/ride.json): it swells and sinks once. */
const PACE = 9.267;
const paceAt = (round: number): number => PACE + 0.3 * Math.cos(2 * Math.PI * (round - 0.87));

/**
 * The ride's numbers on their glass, few and calm, the big ones to be read from across the room. At the left how hard it goes, and a line for
 * how much of what the rider has; at the right how fast, and a line for how much of the ride is done. `t` seconds; `round` of the film, whose
 * own pace the speed and the legs follow.
 */
function numbers(g: CanvasRenderingContext2D, t: number, round: number): void {
  const secs = (GOING + t) % RIDE, v = paceAt(round), swell = (s: number) => Math.sin((2 * Math.PI * t) / s);
  const watts = 236 + 14 * Math.cos(2 * Math.PI * (round - 0.35)) + 4 * swell(7.3) + 3 * swell(19); // the first half of the film climbs
  const time = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(14, 20, 18, 0.66)';
  plates(g);
  g.fill();

  /** A number with its unit smaller and softer beside it, from `x` on or up to it. Each digit has the same room, so nothing shifts as one changes. */
  const figure = (n: string, unit: string, x: number, y: number, size: number, small: number, upTo = false) => {
    const soft = `400 ${small}px ${FONT}`, gap = 3 + size * 0.08, room = (c: string) => g.measureText(c >= '0' && c <= '9' ? '0' : c).width;
    g.font = soft;
    const after = unit ? g.measureText(unit).width + gap : 0;
    g.font = `600 ${size}px ${FONT}`;
    let at = upTo ? [...n].reduce((left, c) => left - room(c), x - after) : x;
    g.fillStyle = INK;
    g.textAlign = 'center';
    for (const c of n) {
      g.fillText(c, at + room(c) / 2, y);
      at += room(c);
    }
    g.textAlign = 'left';
    g.font = soft;
    g.fillStyle = SOFT;
    g.fillText(unit, at + gap, y);
  };
  const shown: { big: [string, string]; part: number; left: [string, string]; right: [string, string] }[] = [
    { big: [watts.toFixed(0), 'W'], part: watts / 400, left: [(88.4 + 4.6 * (v - PACE)).toFixed(0), 'rpm'], right: [(143 + 2.5 * swell(190) + swell(61)).toFixed(0), 'bpm'] },
    { big: [(v * 3.6).toFixed(0), 'km/h'], part: secs / RIDE, left: [((PACE * secs) / 1000).toFixed(1), 'km'], right: [time, ''] },
  ];
  shown.forEach(({ big, part, left, right }, i) => {
    const x = LEFTS[i] + 20, wide = WIDE - 40;
    figure(...big, x, EDGE + 70, 74, 29);
    g.fillStyle = 'rgba(141, 176, 157, 0.35)';
    g.fillRect(x, EDGE + 86, wide, 3);
    g.fillStyle = SAGE;
    g.fillRect(x, EDGE + 86, wide * part, 3);
    figure(...left, x, EDGE + 122, 28, 20);
    figure(...right, x + wide, EDGE + 122, 28, 20, true);
  });
}

export class FineScreens {
  readonly ride = new Ride();
  private asked = false;
  /** The film is there and runs */
  rides = false;

  private constructor(readonly desktop: THREE.Texture, readonly print: THREE.Texture) {}

  static async load(renderer: THREE.WebGLRenderer): Promise<FineScreens> {
    const [desktop, print] = await Promise.all(['/models/desk_screen.webp', '/models/print.webp'].map(async (url) => {
      const t = await new THREE.TextureLoader().loadAsync(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      renderer.initTexture(t);
      return t;
    }));
    return new FineScreens(desktop, print);
  }

  /** Someone stands near the bike: its film comes in, and goes on by `dt` seconds (`t` in all). */
  step(dt: number, t: number): void {
    if (!this.asked) {
      this.asked = true;
      this.ride.open().catch((e) => console.info('the ride stays drawn:', String(e)));
    }
    if (this.ride.step(dt, t)) this.rides = true;
  }

  dispose(): void {
    this.desktop.dispose();
    this.print.dispose();
    this.ride.dispose();
  }
}
