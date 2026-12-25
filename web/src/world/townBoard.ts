import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ARENAS } from '../../shared/arenas.mjs';
import { cleanTime, formatTime } from '../../shared/goals.mjs';
import { lang, onLang, t, type PlainKey } from '../i18n';
import { api, type ZombieRun } from '../net/client';
import type { World } from './collision';
import type { Prism } from './houseData';
import { mood } from './mood';
import { powerLeft } from './power';
import { ROUTE_LIST } from './routes';
import { menu } from '../start';

/**
 * The village notice board on the church square (Yoshi, 8 Nov 2026: "an in-game highscore board properly embedded
 * on the church square like a town board"): our own model (tools/town_board.py, public/models/town_board.glb), a
 * Flemish village board on two posts with a small roof, and behind its glass the best Zombies runs, the same list as
 * the pause menu's board (src/ui/leaderboard.ts, GET /api/scores: each account's best anywhere).
 *
 * It stands on the square's east side, at the corner of the corner house, by the bench and the planters: on the
 * paving where people walk, clear of the cars' way through the square, the parking bays, the shop's doors and its
 * open porch, turned to the square and the church's portal.
 *
 * Since 15 Nov 2026 (Yoshi: "klassement moet alles tonen, ook de races enzo") it pages through the boards in turn, a
 * page every PAGE_MS while someone is within NEAR m: Zombies, the best times of each timed route, the gnomes found, the
 * party games won (GET /api/boards); a board with no rows yet is left out, Zombies never. From afar it rests on Zombies.
 * The title band names the page and says which of how many it is. The fights' totals stay off it (together only).
 *
 * The page is drawn on a canvas (1024 x 768, mipmaps, anisotropy) only when it turns, its list or the language
 * changes: one upload to the graphics chip then, never each frame. The lists are fetched together when you come
 * within NEAR m, at most once every REFRESH_MS, never from afar; the server keeps them 15 s itself. Offline or on a
 * failed fetch it keeps the last lists, or says there is nothing yet. Everything from the server is checked before use:
 * player names are untrusted and drawn as text on the canvas (never HTML), without control or direction characters,
 * cut to the name length and to the column; times are times the game keeps, counts whole numbers in range, route ids
 * those of the page's own list (never drawn as they came).
 *
 * Draw calls: two (the board, one material with its baked shade in the vertex colours as the square's furniture
 * has; the glass with the list). No real-time shadow, as the town's models. At dusk and at night a small lamp under the
 * roof lights the list from above: brightest at the title, less towards the foot and the sides, and never as bright as the
 * street's lamps. Blocks for walking, driving and shots, as the square's other furniture.
 */

/** Where it stands: its middle at ground level, and the way its glass faces (a unit vector on the plan). */
export const BOARD_AT = { x: 549.0, z: -761.0, face: [-0.8, -0.6] as [number, number] };
/** Fetch the list within this many metres, at most once a REFRESH_MS. */
const NEAR = 40;
const REFRESH_MS = 60_000;
/** A page stays this long (ms) while someone is within NEAR m. */
const PAGE_MS = 12_000;
/** Beyond this the board isn't drawn (the village's own small things go at about this distance). */
const DRAW = 260;
/** Use is offered within this many metres of the glass, looking roughly at it. */
const REACH = 2.6;
/** The canvas. */
const W = 1024;
const H = 768;
const ROWS = 10;
/** How brightly the list shines by itself: by day, so that the paper reads white in the board's shade, and by night. */
const GLOW = [0.12, 0.2] as const;
/** The longest name the server allows (server/auth.mjs NAME_RE). */
const NAME_MAX = 20;

/** A name as it may be drawn: no control, zero-width or direction characters, at most NAME_MAX characters. */
export function drawableName(name: unknown): string {
  return Array.from(String(name ?? ''))
    .filter((ch) => !hidden(ch.codePointAt(0) ?? 0))
    .slice(0, NAME_MAX)
    .join('')
    .trim();
}

/** Control characters, the soft hyphen, zero-width and direction marks and overrides, invisible operators, specials. */
function hidden(c: number): boolean {
  return c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0xad || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e)
    || (c >= 0x2060 && c <= 0x206f) || c === 0xfeff || (c >= 0xfff0 && c <= 0xffff);
}

/** A count from the server as a whole number of at most four digits (anything else: 0). */
function count(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : 0;
}

const PLACES: string[] = ARENAS.map((a) => a.id);
const placeName = (id: string) => (PLACES.includes(id) ? t(`portal.${id}` as PlainKey) : '');
const routeName = (id: string) => (id === 'bike' ? t('route.bike') : id === 'car' ? t('route.car') : t('route.foot'));
/** A day as the server writes it (YYYY-MM-DD), else ''. */
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const listOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, ROWS).map(rec) : []);

/** The boards of GET /api/boards as the board draws them: checked, each row a name and its numbers. */
interface Lists {
  races: Map<string, { name: string; ms: number; at: string }[]>;
  gnomes: { name: string; n: number; at: string }[];
  games: { name: string; wins: number }[];
  total: number;
}

/** GET /api/boards checked: only the page's own routes, only rows with a drawable name and numbers in range. */
function readLists(raw: unknown): Lists {
  const o = rec(raw);
  const byRoute = rec(o.races);
  const races = new Map<string, { name: string; ms: number; at: string }[]>();
  for (const r of ROUTE_LIST) {
    const list = Object.hasOwn(byRoute, r.id) ? listOf(byRoute[r.id]) : [];
    races.set(r.id, list.flatMap((v) => {
      const name = drawableName(typeof v.username === 'string' ? v.username : '');
      const ms = cleanTime(v.ms);
      return name && ms !== null ? [{ name, ms, at: day(v.at) }] : [];
    }));
  }
  const total = Math.min(count(o.gnomeTotal), 200);
  const gnomes = listOf(o.gnomes).flatMap((v) => {
    const name = drawableName(typeof v.username === 'string' ? v.username : '');
    const n = count(v.n);
    return name && n > 0 && (!total || n <= total) ? [{ name, n, at: day(v.at) }] : [];
  });
  const games = listOf(o.games).flatMap((v) => {
    const name = drawableName(typeof v.username === 'string' ? v.username : '');
    const wins = count(v.wins);
    return name && wins > 0 ? [{ name, wins }] : [];
  });
  return { races, gnomes, games, total };
}

/** A column of a page: where, how aligned, its head, and the font and colour of its cells. */
interface Col {
  x: number;
  align: CanvasTextAlign;
  head: string;
  font: string;
  color: string;
}

/** A page of the board: Zombies, a route's times (by its id in the page's own list), the gnomes, the party games. */
type Page = 'zombies' | 'gnomes' | 'games' | `race:${string}`;

const FONT = '"Alegreya Sans", system-ui, sans-serif';
/** The brand's heading face (src/brand.css) for the title and the column heads. */
const TITLE_FONT = 'Fredoka, "Alegreya Sans", system-ui, sans-serif';
const INK = '#1d2326';
const PAPER = '#f3f0e6';
const BAND = '#141d3a'; // the brand's evening blue, with a stripe of Zombies lime under it
const STRIPE = '#a6e83a';
const CHALK = '#fbf6ea';
const RULE = '#d8d2c2';
const MEDALS = ['#c9a032', '#9aa3a8', '#b0703f'];

export class TownBoard {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly display: THREE.MeshStandardMaterial;
  private rows: ZombieRun[] | null = null;
  /** The other boards (GET /api/boards), checked; null before the first answer */
  private lists: Lists | null = null;
  private failed = false;
  private fetchedAt = -Infinity;
  private boardsAt = -Infinity;
  private fetching = false;
  private updated = '';
  private dirty = true;
  /** The page shown, and since when (performance.now) while someone is near */
  private page: Page = 'zombies';
  private pageSince = 0;
  /** The pages drawn and redrawn, for the check (tools/dev): how often the canvas went to the graphics chip */
  draws = 0;
  private readonly ground: number;
  private readonly yaw: number;

  constructor(world: World, groundAt: (x: number, z: number) => number) {
    const { x, z, face } = BOARD_AT;
    this.yaw = Math.atan2(face[0], face[1]);
    this.ground = groundAt(x, z);
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false; // glTF's UVs: v down the picture
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.display = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.16, metalness: 0, emissive: '#fff1dc', emissiveMap: this.texture, emissiveIntensity: 0 });
    this.display.onBeforeCompile = (shader) => {
      // The lamp's light down the paper (the canvas's v goes down) and out to its sides.
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance *= ( 1.0 - 0.72 * smoothstep( 0.0, 1.0, vEmissiveMapUv.y ) ) * ( 1.0 - 0.5 * pow( abs( 2.0 * vEmissiveMapUv.x - 1.0 ), 3.0 ) );`);
    };
    this.display.customProgramCacheKey = () => 'town-board';
    this.group.position.set(x, this.ground, z);
    this.group.rotation.y = this.yaw;
    this.group.visible = false;
    world.addPrisms(this.blocks(groundAt));
    onLang(() => (this.dirty = true));
    // The page's font comes in with the page; until then the canvas would draw in the fallback.
    void Promise.all([document.fonts?.load(`800 40px ${FONT}`), document.fonts?.load(`500 30px ${FONT}`), document.fonts?.load(`600 60px ${TITLE_FONT}`)])
      .then(() => (this.dirty = true))
      .catch(() => undefined);
  }

  /** Its blocks: the posts with the case between them up to the roof, and the roof; cars, players and shots stop at them. */
  private blocks(groundAt: (x: number, z: number) => number): Prism[] {
    const { x, z, face } = BOARD_AT;
    const [nx, nz] = face;
    const ax = -nz; // along the board
    const az = nx;
    const rect = (half: number, front: number, back: number): [number, number][] => [
      [x + ax * half + nx * front, z + az * half + nz * front],
      [x - ax * half + nx * front, z - az * half + nz * front],
      [x - ax * half - nx * back, z - az * half - nz * back],
      [x + ax * half - nx * back, z + az * half - nz * back],
    ];
    const low = Math.min(...rect(0.9, 0.3, 0.3).map(([px, pz]) => groundAt(px, pz)));
    return [
      { m: 'steel', y0: low - 0.4, y1: this.ground + 2.26, p: [rect(0.88, 0.15, 0.15)], n: 'town board' },
      { m: 'steel', y0: this.ground + 2.26, y1: this.ground + 2.46, p: [rect(0.88, 0.31, 0.27)], n: 'town board' },
    ];
  }

  /** Fetch the model once the village is in; the board shows from then on, its shaders compiled first (`compile`, main.ts). */
  async load(renderer: THREE.WebGLRenderer, compile: (root: THREE.Object3D) => Promise<unknown>): Promise<void> {
    const scene = (await new GLTFLoader().loadAsync('/models/town_board.glb')).scene;
    this.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.name.startsWith('Display')) mesh.material = this.display;
      else mesh.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 });
      old.dispose();
      mesh.castShadow = mesh.receiveShadow = false;
    });
    this.draw();
    await compile(scene);
    this.group.add(scene);
    this.group.visible = true;
  }

  /** Each frame: the list when you are near, the light behind the glass by the dark, hidden from afar. */
  update(eye: THREE.Vector3): void {
    const d = Math.hypot(eye.x - BOARD_AT.x, eye.z - BOARD_AT.z);
    this.group.visible = this.group.children.length > 0 && d < DRAW;
    if (!this.group.visible) return;
    const now = performance.now();
    // The other boards and the turning pages only once play has begun (the start screen's warm-up near the square
    // fetches the Zombies list only, as before).
    const playing = !menu.onStartScreen;
    const scoresDue = now - this.fetchedAt > REFRESH_MS;
    const boardsDue = playing && now - this.boardsAt > REFRESH_MS;
    if (d < NEAR && !this.fetching && (scoresDue || boardsDue)) void this.fetch(scoresDue, boardsDue);
    this.display.emissiveIntensity = (GLOW[0] + (GLOW[1] - GLOW[0]) * Math.min(1, Math.max(0, mood.night))) * powerLeft.value;
    // The pages turn only while someone is near; from afar it rests on Zombies.
    if (d >= NEAR || !playing) {
      this.pageSince = now;
      if (this.page !== 'zombies') this.turnTo('zombies');
    } else if (now - this.pageSince > PAGE_MS) {
      this.pageSince = now;
      const pages = this.pages();
      this.turnTo(pages[(pages.indexOf(this.page) + 1) % pages.length]);
    }
    if (this.dirty) this.draw();
  }

  /** The pages there are now: Zombies always; each other board once it has a row. */
  private pages(): Page[] {
    const out: Page[] = ['zombies'];
    const l = this.lists;
    if (!l) return out;
    for (const r of ROUTE_LIST) if (l.races.get(r.id)?.length) out.push(`race:${r.id}`);
    if (l.gnomes.length) out.push('gnomes');
    if (l.games.length) out.push('games');
    return out;
  }

  private turnTo(page: Page): void {
    if (page === this.page) return;
    this.page = page;
    this.dirty = true;
  }

  /** Close to the glass and in front of it: the use key opens the menu's board (main.ts). */
  near(x: number, z: number, feet: number): boolean {
    if (!this.group.visible || Math.abs(feet - this.ground) > 1.5) return false;
    const dx = x - BOARD_AT.x;
    const dz = z - BOARD_AT.z;
    const front = dx * BOARD_AT.face[0] + dz * BOARD_AT.face[1];
    return front > 0 && front < REACH && Math.abs(dx * -BOARD_AT.face[1] + dz * BOARD_AT.face[0]) < 1.4;
  }

  private async fetch(withScores: boolean, withBoards: boolean): Promise<void> {
    this.fetching = true;
    const now = performance.now();
    if (withScores) this.fetchedAt = now;
    if (withBoards) this.boardsAt = now;
    // Drawn again (and sent to the graphics chip again) only when what it shows changed: the list, or whether it came.
    const shown = () => `${this.failed}|${JSON.stringify(this.rows)}|${JSON.stringify(this.lists && [...this.lists.races, this.lists.gnomes, this.lists.games])}`;
    const was = shown();
    // The lists due, together; each keeps its last answer when its fetch fails.
    const [scores, boards] = await Promise.allSettled([withScores ? api.scores() : null, withBoards ? api.boards() : null]);
    this.fetching = false;
    if (withScores && scores.status === 'fulfilled' && scores.value) {
      const { rows } = scores.value;
      this.rows = Array.isArray(rows) ? rows.slice(0, ROWS) : [];
    }
    if (withBoards && boards.status === 'fulfilled' && boards.value) this.lists = readLists(boards.value);
    if (withScores) this.failed = scores.status === 'rejected';
    if (!this.pages().includes(this.page)) this.turnTo('zombies');
    if (shown() === was) return;
    // The time the list last changed.
    if (!this.failed) this.updated = new Date().toLocaleTimeString(lang() === 'nl' ? 'nl-BE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    this.dirty = true;
  }

  /** A line of text cut with an ellipsis to fit `max` pixels. */
  private fit(text: string, max: number): string {
    const g = this.g;
    if (g.measureText(text).width <= max) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && g.measureText(`${chars.join('')}…`).width > max) chars.pop();
    return `${chars.join('')}…`;
  }

  /**
   * The page as drawn: its title and sub-line, where the names end, its columns and rows (a name and a text per
   * column), and what it says with no rows.
   */
  private sheet(): { title: string; sub: string; nameEnd: number; cols: Col[]; rows: { name: string; cells: string[] }[]; empty: string } {
    const comma = lang() === 'nl';
    const page = this.page;
    const l = this.lists;
    const red = '#9b2d24', grey = '#4f544d';
    if (page.startsWith('race:') && l) {
      const id = page.slice(5);
      return {
        title: t('board.page.race', { route: routeName(id) }), sub: t('board.sub.race'), nameEnd: 600,
        cols: [{ x: 760, align: 'right', head: t('lb.time'), font: `800 40px ${FONT}`, color: red }, { x: 800, align: 'left', head: t('lb.date'), font: `500 30px ${FONT}`, color: grey }],
        rows: (l.races.get(id) ?? []).map((r) => ({ name: r.name, cells: [formatTime(r.ms, comma), r.at] })), empty: '',
      };
    }
    if (page === 'gnomes' && l) {
      return {
        title: t('board.page.gnomes'), sub: t('board.sub.gnomes'), nameEnd: 560,
        cols: [{ x: 760, align: 'right', head: t('lb.found'), font: `800 40px ${FONT}`, color: red }, { x: 800, align: 'left', head: t('lb.date'), font: `500 30px ${FONT}`, color: grey }],
        rows: l.gnomes.map((r) => ({ name: r.name, cells: [l.total ? t('lb.count', { n: r.n, total: l.total }) : String(r.n), r.at] })), empty: '',
      };
    }
    if (page === 'games' && l) {
      return {
        title: t('board.page.games'), sub: t('board.sub.games'), nameEnd: 760,
        cols: [{ x: W - 70, align: 'right', head: t('lb.won'), font: `800 40px ${FONT}`, color: red }],
        rows: l.games.map((r) => ({ name: r.name, cells: [String(r.wins)] })), empty: '',
      };
    }
    // Zombies: the best runs, as before.
    return {
      title: t('board.title'), sub: t('board.sub'), nameEnd: 510,
      cols: [
        { x: 610, align: 'right', head: t('lb.wave'), font: `800 40px ${FONT}`, color: red },
        { x: 762, align: 'right', head: t('lb.beaten'), font: `500 34px ${FONT}`, color: INK },
        { x: 796, align: 'left', head: t('lb.place'), font: `500 30px ${FONT}`, color: grey },
      ],
      rows: (this.rows ?? []).map((r) => ({ name: drawableName(r.username) || '?', cells: [String(count(r.wave)), String(count(r.kills)), placeName(String(r.place))] })),
      empty: this.rows === null ? t(this.failed ? 'board.offline' : 'board.loading') : t('board.empty'),
    };
  }

  /** The poster behind the glass: the page shown. */
  private draw(): void {
    this.dirty = false;
    this.draws++;
    const g = this.g;
    const sheet = this.sheet();
    const pages = this.pages();
    g.save();
    g.textBaseline = 'middle';
    // The paper, with a faint edge.
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#cfc8b6';
    g.lineWidth = 6;
    g.strokeRect(3, 3, W - 6, H - 6);
    // The band with the title, and on the right which page of how many.
    g.fillStyle = BAND;
    g.fillRect(0, 0, W, 100);
    g.fillStyle = STRIPE;
    g.fillRect(0, 96, W, 6);
    let titleMax = W - 96;
    if (pages.length > 1) {
      g.fillStyle = '#c3c9e2';
      g.font = `600 34px ${TITLE_FONT}`;
      g.textAlign = 'right';
      const of = t('board.pageOf', { n: Math.max(1, pages.indexOf(this.page) + 1), total: pages.length });
      g.fillText(of, W - 44, 52);
      titleMax -= g.measureText(of).width + 30;
    }
    g.fillStyle = CHALK;
    g.font = `600 58px ${TITLE_FONT}`;
    g.textAlign = 'left';
    g.fillText(this.fit(sheet.title, titleMax), 44, 52);
    g.fillStyle = '#5b5f58';
    g.font = `500 28px ${FONT}`;
    g.fillText(this.fit(sheet.sub, W - 88), 44, 130);
    // The columns.
    const COL = { rank: 70, name: 116 };
    const top = 186; // the first row's upper edge
    const step = 54;
    g.fillStyle = '#7a7d74';
    g.font = `600 21px ${TITLE_FONT}`;
    g.textAlign = 'left';
    g.fillText(t('lb.player').toUpperCase(), COL.name, top - 20);
    for (const c of sheet.cols) {
      g.textAlign = c.align;
      g.fillText(c.head.toUpperCase(), c.x, top - 20);
    }
    g.fillStyle = INK;
    g.fillRect(40, top - 5, W - 80, 3);
    const rows = sheet.rows;
    const shade = (i: number): void => {
      if (i % 2 === 0) return;
      g.fillStyle = 'rgba(120, 110, 80, 0.08)';
      g.fillRect(40, top + step * i, W - 80, step);
    };
    // The places nobody has yet: a number, and a dotted line to be written on.
    for (let i = rows.length; i < ROWS; i++) {
      const y = top + step * (i + 0.5);
      shade(i);
      g.fillStyle = '#b4af9f';
      g.font = `600 27px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(String(i + 1), COL.rank, y + 1);
      for (let x = COL.name; x < W - 56; x += 13) g.fillRect(x, y + 14, 4, 2.5);
    }
    if (!rows.length) {
      // Nothing yet, or no answer (yet): one friendly line, on a note pinned over the list.
      g.save();
      g.translate(W / 2, top + step * 4.4);
      g.rotate(-0.022);
      g.fillStyle = 'rgba(40, 34, 20, 0.28)';
      g.fillRect(-322, -98, 652, 208);
      g.fillStyle = '#f1e2a4';
      g.fillRect(-330, -106, 652, 208);
      g.fillStyle = '#4a4636';
      g.font = `500 38px ${FONT}`;
      g.textAlign = 'center';
      this.wrap(sheet.empty, -4, 8, 560, 48);
      g.fillStyle = '#b5342b';
      g.beginPath();
      g.arc(-4, -84, 11, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (const [i, r] of rows.entries()) {
      const y = top + step * (i + 0.5);
      shade(i);
      // The rank: a coloured disc for the first three.
      g.textAlign = 'center';
      if (i < 3) {
        g.fillStyle = MEDALS[i];
        g.beginPath();
        g.arc(COL.rank, y, 22, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
      } else g.fillStyle = '#6b6f66';
      g.font = `800 30px ${FONT}`;
      g.fillText(String(i + 1), COL.rank, y + 1);
      g.textAlign = 'left';
      g.fillStyle = INK;
      g.font = `800 40px ${FONT}`;
      g.fillText(this.fit(r.name, sheet.nameEnd - COL.name), COL.name, y);
      sheet.cols.forEach((c, k) => {
        g.textAlign = c.align;
        g.fillStyle = c.color;
        g.font = c.font;
        // A left-aligned column reaches the paper's edge; a right-aligned one starts after the column before it.
        const room = c.align === 'left' ? W - 44 - c.x : c.x - (k ? sheet.cols[k - 1].x + 20 : sheet.nameEnd + 10);
        g.fillText(this.fit(r.cells[k] ?? '', room), c.x, y);
      });
      if (i < rows.length - 1) {
        g.fillStyle = RULE;
        g.fillRect(40, y + step / 2 - 1, W - 80, 2);
      }
    }
    // The foot: who is on it, and when it was last brought up to date.
    g.fillStyle = '#7a7d74';
    g.font = `500 22px ${FONT}`;
    g.textAlign = 'left';
    g.fillText(this.fit(t('lb.accountsOnly'), W - 330), 44, H - 20);
    if (this.updated) {
      g.textAlign = 'right';
      g.fillText(t('board.updated', { time: this.updated }), W - 44, H - 20);
    }
    g.restore();
    this.texture.needsUpdate = true;
  }

  /** Centred text over as many lines as it takes. */
  private wrap(text: string, cx: number, cy: number, max: number, lead: number): void {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && this.g.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    lines.forEach((l, i) => this.g.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * lead));
  }
}
