import * as THREE from 'three';
import PLACES from '../data/lan_hall_places.json';

/**
 * What lights up at the LAN party in the hall beside the school (world/lanParty.ts): the screens on the tables with our own game on
 * them, the big one on the stage, the little lamps of the switches, and the two posters by the door.
 *
 * The screens are one mesh with one picture for all (tools/lan_hall_screens.py): each shows a part of one of the game's stills that
 * moves about in it as a view does while somebody plays, with a small map and a bar over it, and goes on to the next now and then.
 * Only their places in the picture change, a few hundred numbers. All of it is drawn with the plainest material there is, which the
 * game has already: no new shader. Low and phones get the same with a picture a quarter as big.
 */

const COLS = 4, ROWS = 4;
/** The atlas' last place: what lies over a game's picture */
const OVER = 15;
/** How much of a picture a screen shows, across and down: the rest is room to move about in */
const SHOWS = 0.8;
/** How bright they are: in a dim room, by a dark street's eyes */
const SCREEN = 0.86;
const BIG = 0.7;
/** s a picture stays on the big screen, and s it takes to come over the one before */
const STAYS = 11;
const COMES = 1.6;
/** What the big screen shows in turn: the start screen's own pictures */
const SHOW = ['roofs', 'party', 'parachute', 'market-night', 'heli-church', 'horse', 'town-night', 'sparrenhof-dusk', 'square-dusk', 'street-rain'];
const W = 1280, H = 708;

type P3 = readonly number[];
type Quad = readonly P3[];
const lot = (n: number, k: number): number => {
  const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Squares with a picture on them, no light of their own to work out: corners from below left, round to the left. */
export function squares(quads: readonly Quad[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(quads.flat(2), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(quads.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex(quads.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
  return g;
}
export const plain = (map: THREE.Texture, bright: number, opacity = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity, color: new THREE.Color().setScalar(bright) });

/** A picture from a file, its top at v 1. */
async function load(url: string, crisp = false): Promise<THREE.Texture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const map = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  const t = new THREE.Texture(map);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = crisp ? 4 : 1;
  t.needsUpdate = true;
  t.onUpdate = () => {
    map.close();
    t.onUpdate = null;
  };
  return t;
}

/** What is written on the big screen and on the posters, in the page's language. */
export interface Words {
  title: string;
  /** The day in full and the place, or nothing once the evening is over */
  date: string;
  place: string;
  /** The countdown: the number and what it counts, or one word on the day itself */
  count: string;
  unit: string;
  /** Afterwards: who is playing now, over a line that says so */
  playing: string;
  names: readonly string[];
  /** Where to sign up */
  link: string;
}

export class LanScreens {
  readonly group = new THREE.Group();
  /** The colour of the big screen's light on the faces before it, as its picture goes */
  readonly light = new THREE.Color('#8fa6d8');
  private readonly uv: THREE.BufferAttribute;
  private readonly screens: { at: number; pic: number; next: number; played: boolean }[] = [];
  private readonly big: [THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>];
  private readonly text: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly board = document.createElement('canvas');
  private readonly posters: THREE.Mesh[] = [];
  private readonly sheet = document.createElement('canvas');
  private readonly lamps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private blink = 0;
  private step = 0;
  private shown = -1;
  private on = 0;
  private busy = false;
  /** The party's clock, as `update` had it last */
  private time = 0;
  private said = '';
  private mine = -1;

  /** `low`: Low's and a phone's pictures. */
  constructor(private readonly low: boolean, atlas: THREE.Texture, posterPicture: ImageBitmap) {
    const quads: Quad[] = [];
    PLACES.places.forEach((p, i) => {
      const s = (p as { screen?: number[][] }).screen;
      if (!s) return;
      this.screens.push({ at: i, pic: p.pic % OVER, next: 4 + 16 * lot(i, 1), played: p.who > 0 });
      quads.push(s);
    });
    const glass = squares([...quads, ...quads.filter((_, k) => this.screens[k].played)]);
    this.uv = glass.getAttribute('uv') as THREE.BufferAttribute;
    this.uv.setUsage(THREE.DynamicDrawUsage);
    let o = quads.length;
    for (const s of this.screens) if (s.played) this.place(o++, OVER, 0, 0, 1);
    const screens = new THREE.Mesh(glass, plain(atlas, SCREEN));
    screens.name = 'lan screens';
    this.tables = screens;

    const { big, poster, poster_in } = PLACES.flats;
    const flat = (material: THREE.MeshBasicMaterial, order: number) => {
      const m = new THREE.Mesh(squares([big]), material);
      m.renderOrder = order;
      return m;
    };
    const none = new THREE.DataTexture(new Uint8Array([8, 10, 20, 255]), 1, 1);
    none.needsUpdate = true;
    this.none = none;
    this.big = [flat(plain(none, BIG), 0), flat(plain(none, BIG, 0), 0)];
    this.big.forEach((m) => (m.visible = false));
    [this.board.width, this.board.height] = low ? [W / 2, H / 2] : [W, H];
    const words = new THREE.CanvasTexture(this.board);
    words.colorSpace = THREE.SRGBColorSpace;
    words.anisotropy = low ? 1 : 4;
    this.text = flat(plain(words, BIG), 0);

    // The lamps of the switches: green ones that flicker with what goes through, an amber one here and there.
    const dots = new THREE.DataTexture(new Uint8Array([20, 60, 24, 255, 90, 255, 120, 255, 255, 170, 50, 255, 70, 140, 255, 255]), 4, 1);
    dots.colorSpace = THREE.SRGBColorSpace;
    dots.needsUpdate = true;
    const [dx, dz] = PLACES.right, r = 0.0032;
    this.lamps = new THREE.Mesh(squares(PLACES.lights.map(([x, y, z]) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => [x + dx * a, y + b, z + dz * a]))), plain(dots, 1.3));

    // The posters: the one out of doors is lit as the wall is, the one inside by the hall's own lamps.
    [this.sheet.width, this.sheet.height] = low ? [310, 440] : [620, 880];
    this.picture = posterPicture;
    const paper = new THREE.CanvasTexture(this.sheet);
    paper.colorSpace = THREE.SRGBColorSpace;
    paper.anisotropy = low ? 1 : 4;
    const out = squares([poster]);
    out.computeVertexNormals();
    this.posters.push(new THREE.Mesh(out, new THREE.MeshStandardMaterial({ map: paper, roughness: 0.85 })), new THREE.Mesh(squares([poster_in]), plain(paper, 0.5)));
    this.wall.add(...this.big, this.text);
    this.group.add(screens, this.wall, this.lamps, ...this.posters);
    this.group.traverse((m) => (m.userData.ignoreRay = true));
    this.group.name = 'lan party';
  }
  private readonly picture: ImageBitmap;
  private readonly none: THREE.Texture;
  /** The big screen: its two pictures and its words */
  private readonly wall = new THREE.Group();
  private readonly tables: THREE.Mesh;

  static async make(low: boolean): Promise<LanScreens> {
    const [atlas, poster] = await Promise.all([
      load(`/models/lan_hall_screens${low ? '_low' : ''}.webp`, !low),
      fetch('/things/race.webp').then((r) => r.blob()).then((b) => createImageBitmap(b)),
    ]);
    return new LanScreens(low, atlas, poster);
  }

  /** The place whose screen the little game is on now (world/lanGame.ts), its own see-through under that; -1: none. */
  hold(place: number): void {
    this.mine = this.screens.findIndex((s) => s.at === place);
  }

  /** Square `k` shows picture `pic`, from (x, y) in it, `part` of it. */
  private place(k: number, pic: number, x: number, y: number, part: number): void {
    const u = ((pic % COLS) + x) / COLS, v = 1 - (Math.floor(pic / COLS) + 1 - y) / ROWS, w = part / COLS, h = part / ROWS;
    // Half a dot in from the edge, so the picture beside it doesn't show.
    const e = part === 1 ? 0.0006 : 0;
    this.uv.setXY(k * 4, u + e, v + e);
    this.uv.setXY(k * 4 + 1, u + w - e, v + e);
    this.uv.setXY(k * 4 + 2, u + w - e, v + h - e);
    this.uv.setXY(k * 4 + 3, u + e, v + h - e);
  }

  /**
   * Each frame while the hall is drawn: `t` a clock (s), `near`: the eye is in it or at its door; and what of it is in sight: the
   * `tables` (from `far`, the street, without the switches' lamps), the `wall` with the big screen, the poster `out` of doors and the one `in` the entrance.
   */
  update(dt: number, t: number, near: boolean, { tables, far, wall, out, in: indoors }: { tables: boolean; far: boolean; wall: boolean; out: boolean; in: boolean }): void {
    this.time = t;
    this.tables.visible = tables;
    this.wall.visible = wall;
    [this.posters[0].visible, this.posters[1].visible] = [out, indoors];
    this.lamps.visible = near && tables && !far;
    this.step += dt;
    if (near && this.step > (this.low ? 0.1 : 0.03)) {
      this.screens.forEach((s, k) => {
        if ((s.next -= this.step) < 0) (s.pic = (s.pic + 1 + Math.floor(Math.random() * 6)) % OVER), (s.next = 9 + 17 * Math.random());
        const i = s.at, go = s.played ? 1 : 0.25;
        // The view turns this way and that, stands, and turns again; it bobs a little as they walk.
        const a = Math.sin(t * 0.43 * go + i * 2.1) + 0.6 * Math.sin(t * 1.07 * go + i * 5.3) + 0.25 * Math.sin(t * 2.3 * go + i);
        const b = Math.sin(t * 0.31 * go + i * 3.7) + (s.played ? 0.12 * Math.sin(t * 9 + i) : 0);
        const free = 1 - SHOWS;
        this.place(k, k === this.mine ? OVER : s.pic, k === this.mine ? 0.45 : free * (0.5 + 0.27 * a), k === this.mine ? 0.7 : free * (0.5 + 0.4 * b), k === this.mine ? 0.02 : SHOWS);
      });
      this.uv.needsUpdate = true;
      this.step = 0;
    }
    if (near && (this.blink -= dt) < 0) {
      this.blink = 0.09;
      const uv = this.lamps.geometry.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < PLACES.lights.length; i++) {
        const c = lot(i, 7) < 0.32 ? 0 : lot(i, 8) < 0.12 ? 2 : lot(i, 9) < 0.06 ? 3 : Math.random() < 0.45 ? 0 : 1;
        for (let k = 0; k < 4; k++) uv.setXY(i * 4 + k, (c + 0.5) / 4, 0.5);
      }
      uv.needsUpdate = true;
    }
    this.on += dt;
    if (near && !this.busy && (this.shown < 0 || this.on > STAYS)) void this.next();
    const [below, above] = this.big, fade = above.material;
    if (above.visible) fade.opacity = Math.min(1, fade.opacity + dt / COMES);
    if (above.visible && fade.opacity >= 1) {
      // It is there: from now on it is the one below, and the next comes over it.
      const old = below.material.map;
      below.material.map = fade.map;
      below.visible = true;
      below.userData.from = above.userData.from;
      fade.map = this.none;
      fade.opacity = 0;
      above.visible = false;
      if (old !== this.none) old?.dispose();
    }
    for (const m of this.big) if (m.visible) this.drift(m, t - (m.userData.from as number));
  }

  /** The big screen's picture comes closer, slowly. */
  private drift(m: THREE.Mesh, s: number): void {
    const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute, k = Math.min(0.09, 0.01 + s * 0.0045), low = k + 0.008 * (1 - 2 * k), top = low + 0.984 * (1 - 2 * k);
    uv.setXY(0, k, low), uv.setXY(1, 1 - k, low), uv.setXY(2, 1 - k, top), uv.setXY(3, k, top);
    uv.needsUpdate = true;
  }

  private async next(): Promise<void> {
    this.busy = true;
    try {
      this.shown = (this.shown + 1) % SHOW.length;
      const map = await load(this.low ? `/things/${['roofs', 'heli', 'race', 'ride', 'market'][this.shown % 5]}.webp` : `/start/${SHOW[this.shown]}-1280.webp`);
      const above = this.big[1];
      above.material.map = map;
      above.material.opacity = 0;
      above.userData.from = this.time;
      above.visible = true;
      this.on = 0;
    } catch {
      this.on = STAYS - 5; // again in a while
    }
    this.busy = false;
  }

  /** What the big screen and the posters say; drawn anew only when it is something else. Names come as text on a canvas, never as page. */
  say(w: Words): void {
    const now = JSON.stringify(w);
    if (now === this.said) return;
    this.said = now;
    const draw = () => {
      if (this.said !== now) return;
      this.drawBoard(w);
      this.drawPoster(w);
    };
    draw();
    void Promise.all([document.fonts?.load(`600 100px Fredoka`), document.fonts?.load(`500 40px "Alegreya Sans"`), document.fonts?.load(`800 40px "Alegreya Sans"`)]).then(draw, () => {});
  }

  private drawBoard(w: Words): void {
    const g = this.board.getContext('2d')!;
    g.setTransform(this.board.width / W, 0, 0, this.board.height / H, 0, 0);
    g.clearRect(0, 0, W, H);
    const shade = g.createLinearGradient(0, H * 0.34, 0, H);
    shade.addColorStop(0, 'rgba(16, 22, 50, 0)');
    shade.addColorStop(0.45, 'rgba(16, 22, 50, 0.8)');
    shade.addColorStop(1, 'rgba(16, 22, 50, 0.94)');
    g.fillStyle = shade;
    g.fillRect(0, H * 0.34, W, H * 0.66);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#f2b33d';
    fit(g, w.title, 60, H - (w.date ? 206 : w.names.length ? 176 : 90), 1150, 168, '600', 'Fredoka');
    g.fillStyle = '#fff6e6';
    if (w.date) {
      fit(g, w.date, 66, H - 122, 1150, 74, '800', '"Alegreya Sans"');
      g.fillStyle = '#c9d3f2';
      fit(g, w.place, 66, H - 48, 1150, 62, '500', '"Alegreya Sans"');
    } else if (w.names.length) {
      g.fillStyle = '#c9d3f2';
      fit(g, w.playing, 66, H - 112, 1150, 50, '500', '"Alegreya Sans"');
      g.fillStyle = '#fff6e6';
      fit(g, w.names.join('  ·  '), 66, H - 46, 1150, 64, '800', '"Alegreya Sans"');
    }
    if (w.count) {
      // The countdown, on a sheet of its own at the top, where nothing on the stage stands before it.
      const x = W - 326, y = 44;
      g.fillStyle = 'rgba(242, 179, 61, 0.96)';
      g.beginPath();
      g.roundRect(x, y, 276, 268, 34);
      g.fill();
      g.fillStyle = '#1b2140';
      g.textAlign = 'center';
      const one = !w.unit;
      fit(g, w.count, x + 138, y + (one ? 160 : 168), 236, one ? 84 : 168, '600', 'Fredoka');
      if (w.unit) fit(g, w.unit, x + 138, y + 226, 236, 42, '800', '"Alegreya Sans"');
      g.textAlign = 'left';
    }
    this.text.material.map!.needsUpdate = true;
  }

  private drawPoster(w: Words): void {
    const g = this.sheet.getContext('2d')!, [pw, ph] = [620, 880];
    g.setTransform(this.sheet.width / pw, 0, 0, this.sheet.height / ph, 0, 0);
    g.fillStyle = '#f6efdf';
    g.fillRect(0, 0, pw, ph);
    const p = this.picture, k = Math.max(572 / p.width, 440 / p.height);
    g.drawImage(p, (p.width - 572 / k) / 2, (p.height - 440 / k) / 2, 572 / k, 440 / k, 24, 24, 572, 440);
    g.fillStyle = '#1b2140';
    g.fillRect(24, 464, 572, 392);
    g.textAlign = 'center';
    g.fillStyle = '#f2b33d';
    fit(g, w.title, pw / 2, 566, 520, 92, '600', 'Fredoka');
    g.fillStyle = '#fff6e6';
    if (w.date) {
      fit(g, w.date, pw / 2, 640, 520, 46, '800', '"Alegreya Sans"');
      g.fillStyle = '#c9d3f2';
      fit(g, w.place, pw / 2, 694, 520, 40, '500', '"Alegreya Sans"');
    }
    g.fillStyle = '#f2b33d';
    g.beginPath();
    g.roundRect(64, 744, pw - 128, 76, 38);
    g.fill();
    g.fillStyle = '#1b2140';
    fit(g, w.link, pw / 2, 794, pw - 180, 40, '800', '"Alegreya Sans"');
    g.textAlign = 'left';
    for (const m of this.posters) (m.material as THREE.MeshBasicMaterial).map!.needsUpdate = true;
  }
}

/** A line of text at (x, y), as big as fits in `room` and at most `size`. */
function fit(g: CanvasRenderingContext2D, text: string, x: number, y: number, room: number, size: number, weight: string, font: string): void {
  const set = (s: number) => (g.font = `${weight} ${s}px ${font}, "Alegreya Sans", system-ui, sans-serif`);
  set(size);
  const w = g.measureText(text).width;
  if (w > room) set(Math.max(12, Math.floor((size * room) / w)));
  g.fillText(text, x, y, room);
}
