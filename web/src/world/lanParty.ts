import * as THREE from 'three';
import PLACES from '../data/lan_hall_places.json';
import { GAME_NIGHT } from '../../shared/gameNight.mjs';
import type { LanHall } from '../../shared/lanHall.mjs';
import { lang, t } from '../i18n';
import type { CafeRooms } from './cafeRooms';
import type { FrameInput } from '../controls/input';
import type { Film } from '../toys/play';
import { LanCrowd } from './lanCrowd';
import { LanGame } from './lanGame';
import { LanScreens, plain, squares, type Words } from './lanScreens';
import { LanSounds } from './lanSounds';
import { powerLeft } from './power';
import { dayNow } from './season';
import type { Villagers } from './villagers';

/**
 * The LAN party in the hall beside the school (Yoshi, 26 Dec 2026: "can we make a lanparty happen there?"): what moves in the rooms
 * of world/lanHall.ts. The screens and the big one on the stage (world/lanScreens.ts), who sits there (world/lanCrowd.ts, on Medium
 * and up), what it sounds like (world/lanSounds.ts), and the light of it all on their faces. It looks like the real evening it
 * counts down to: the game night. When and where that is comes from the server's own answer for the sign-up page (GET
 * /api/gamenight, which the admin can change), and from the start screen's text for the place. Afterwards the big screen has the
 * game's name, and who is playing now.
 *
 * Fetched when you come near the hall (world/lanNear.ts); nothing of it is on the server but the doors.
 */
export interface LanDeps {
  hall: LanHall;
  rooms: CafeRooms;
  scene: THREE.Scene;
  villagers: Villagers;
  /** The ground's height at the hall's origin */
  origin: THREE.Vector3;
  low: boolean;
  /** Compiles what hangs in a group of its own, beside the game */
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** Who plays now, together; none alone */
  names: () => readonly string[];
  /** Whether a door stands open */
  open: (id: string) => boolean;
  /** Two real lights for this frame (world/keet.ts lend) */
  lamps: (at: readonly THREE.Vector3[], colours: readonly THREE.Color[], cd: readonly number[], reach: readonly number[]) => void;
}

/** m from the hall's walls: its people are there for whoever looks in from so near */
const LOOKS_IN = 12;
/** The screens' light on faces and hands, and the big one's over the front rows: how strong (cd) and how far (m) */
const FACES = 0.75, FACES_M = 3.4, STAGE = 3, STAGE_M = 13;
const COLD = new THREE.Color('#a9c0ff');

const [_v, _w] = [new THREE.Vector3(), new THREE.Vector3()];

export class LanParty {
  private crowd: LanCrowd | null = null;
  private readonly sounds = new LanSounds();
  private readonly middle = new THREE.Vector3();
  private readonly doors: { id: string; at: THREE.Vector3 }[];
  private readonly stage: THREE.Vector3;
  private readonly before: THREE.Vector3;
  /** The posters, out of doors and in: a corner of each, and which way it looks */
  private readonly sheets: { at: THREE.Vector3; off: THREE.Vector3 }[];
  private clock = 0;
  private words = 0;
  private date = GAME_NIGHT;
  private ready = false;
  /** The computer you sit at (its number in lan_hall_places.json; -1: none), and what is on it */
  private at = -1;
  private readonly game = new LanGame();
  private readonly own: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Your view of that screen while you play (world/footCam.ts) */
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 40, w: 0 };
  private told = 0;

  private constructor(private readonly d: LanDeps, readonly screens: LanScreens) {
    screens.group.position.copy(d.origin);
    screens.group.visible = false;
    d.scene.add(screens.group);
    const ring = d.hall.outlines[0];
    for (const [x, z] of ring) this.middle.add(_v.set(x / ring.length, 0, z / ring.length));
    this.doors = d.hall.doors.filter((q) => d.hall.outer.includes(q.id)).map((q) => ({ id: q.id, at: new THREE.Vector3((q.panels[0].a[0] + q.panels[0].b[0]) / 2, q.y0 + 1.5, (q.panels[0].a[1] + q.panels[0].b[1]) / 2) }));
    const spot = (p: readonly number[]) => new THREE.Vector3(...(p as [number, number, number])).add(d.origin);
    const [a, , c] = PLACES.flats.big.map(spot);
    this.stage = a.add(c).multiplyScalar(0.5);
    this.before = this.stage.clone().addScaledVector(_v.set(PLACES.into[0], 0, PLACES.into[1]), -1.6);
    this.sheets = [PLACES.flats.poster, PLACES.flats.poster_in].map((sheet) => {
      const [p, q, r] = sheet.map(spot);
      return { at: p, off: q.clone().sub(p).cross(r.clone().sub(q)) };
    });
    this.own = new THREE.Mesh(squares([PLACES.flats.poster]), plain(this.game.texture, 0.95));
    this.own.visible = false;
    this.own.userData.ignoreRay = true;
    this.own.name = 'lan game';
    screens.group.add(this.own);
    void this.ask();
  }

  static async make(d: LanDeps): Promise<LanParty> {
    const party = new LanParty(d, await LanScreens.make(d.low));
    party.say();
    await d.prepare(party.screens.group);
    party.ready = true;
    return party;
  }

  /** When the evening is, as the server has it now; without an answer the day it was planned for. */
  private async ask(): Promise<void> {
    try {
      const got = (await (await fetch('/api/gamenight')).json()) as { date?: unknown };
      if (typeof got.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(got.date) && Number.isFinite(Date.parse(`${got.date}T12:00:00Z`))) this.date = got.date;
    } catch {
      /* alone, without a server */
    }
    this.say();
  }

  /** Days until the evening; less than 0: it is over. */
  get days(): number {
    const { y, m, d } = dayNow();
    return Math.round((Date.parse(`${this.date}T00:00:00Z`) - Date.UTC(y, m - 1, d)) / 86_400_000);
  }

  private say(): void {
    const { days } = this, over = days < 0;
    const day = new Intl.DateTimeFormat(lang() === 'nl' ? 'nl-BE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${this.date}T12:00:00Z`)).replace(',', '');
    const names = over ? this.d.names().slice(0, 12) : [];
    const words: Words = {
      title: over ? 'Brieltje' : t('lan.title'),
      date: over ? '' : day.charAt(0).toUpperCase() + day.slice(1),
      place: over ? '' : (t('start.inviteHouse').split(' · ')[1] ?? ''),
      count: over ? '' : days === 0 ? t('lan.today') : days === 1 ? t('lan.tomorrow') : String(days),
      unit: days > 1 ? t('lan.days') : '',
      playing: t('lan.playing'),
      names,
      link: over ? 'brieltje.be' : 'brieltje.be/inschrijven',
    };
    this.screens.say(words);
  }

  /**
   * Each frame, after the hall's rooms and before the villagers are drawn: `eye` where the picture is seen from, `me` your own eyes
   * on foot, `shut`: a game is on that the hall is closed in.
   */
  update(dt: number, eye: THREE.Vector3, me: THREE.Vector3 | null, night: number, fine: boolean, shut: boolean): void {
    const { rooms, hall } = this.d;
    this.clock += dt;
    if ((this.words -= dt) < 0) {
      this.words = 5;
      this.say();
    }
    const { inside } = rooms, floor = hall.floor;
    const shown = this.ready && rooms.shown;
    let off = Infinity, open = false;
    for (const q of this.doors) {
      const m = q.at.distanceTo(eye);
      if (m < off) (off = m), (open = this.d.open(q.id));
    }
    this.screens.group.visible = shown;
    const near = shown && (inside || this.gap(eye) < LOOKS_IN);
    const hallSeen = rooms.sight('hall');
    if (shown) this.screens.update(dt, this.clock, near, { tables: hallSeen !== 'none', far: hallSeen === 'street', wall: rooms.sight('stage') !== 'none', in: rooms.sight('entrance') !== 'none' && this.reads(1, eye), out: this.reads(0, eye) });
    if (fine && near && !this.crowd) {
      this.crowd = LanCrowd.of(this.d.villagers, this.d.origin);
      if (this.crowd) {
        this.d.scene.add(this.crowd.group);
        this.crowd.onCheer = (at) => this.sounds.cheer(at, this.d.rooms.inside);
      }
    }
    const there = near && fine && !shut && powerLeft.value > 0.4;
    this.crowd?.step(dt, there, me, eye, hallSeen);
    if (this.crowd) this.crowd.group.visible = there;
    const along = Math.max(0, Math.min(1, _v.subVectors(this.stage, eye).setY(0).length() / 24));
    this.sounds.update(inside && eye.y < floor + 3.6, off, open, !shut, along);
    if (inside && fine && this.crowd && there) {
      // The two lights there are: over the row you are at from its screens, and before the stage from the big one.
      const at = this.crowd.lit(eye, _w);
      at.y += 0.16;
      this.d.lamps([at, this.before], [COLD, this.screens.light], [FACES * (0.75 + 0.25 * night), STAGE], [FACES_M, STAGE_M]);
    }
  }

  /**
   * The keys at a computer, before the player's own step: `seat` where you sit, settled; null: not on a chair. A click, a tap or the
   * trigger starts the little game; while it goes on the walking keys are its own, so they don't get you up.
   */
  keys(dt: number, f: FrameInput, seat: { x: number; z: number } | null): void {
    const { origin } = this.d, { game } = this;
    const at = !seat ? -1 : PLACES.places.findIndex((p) => p.who === 0 && 'screen' in p && Math.hypot(origin.x + p.seat[0] - seat.x, origin.z + p.seat[2] - seat.z) < 0.4);
    if (at !== this.at) this.sit(at);
    const go = game.playing;
    if (at >= 0) {
      this.told += dt;
      if (f.clickPressed && !go) game.start(), (this.told = 0);
      f.clickPressed = f.fireHeld = false;
      game.step(dt, go ? f.moveX : 0, go ? f.moveY : 0);
      if (go) f.moveX = f.moveY = f.throttle = f.brake = f.steer = 0;
      if (go) f.jumpPressed = f.jumpHeld = f.downHeld = f.aimHeld = false;
      if (go && !game.playing) this.told = 0;
    }
    this.film.w = Math.max(0, Math.min(1, this.film.w + (at >= 0 && game.playing ? dt / 0.55 : -dt / 0.45)));
  }

  get seated(): boolean {
    return this.at >= 0;
  }

  /** What the keys do at the computer you sit at, or null when you know. */
  get hint(): 'play' | 'run' | null {
    return this.at < 0 ? null : this.game.playing ? (this.told < 5 ? 'run' : null) : this.told < 14 ? 'play' : null;
  }

  /** Stops the little game; false: it wasn't on (the key gets you up then). */
  stop(): boolean {
    const on = this.game.playing;
    if (on) this.game.stop(), (this.told = 0);
    return on;
  }

  private sit(at: number): void {
    this.at = at;
    this.told = 0;
    this.game.stop();
    this.screens.hold(at);
    this.own.visible = at >= 0;
    if (at < 0) return;
    const quad = (PLACES.places[at] as { screen: number[][] }).screen;
    const pos = this.own.geometry.getAttribute('position') as THREE.BufferAttribute;
    quad.forEach((c, i) => pos.setXYZ(i, c[0], c[1], c[2]));
    pos.needsUpdate = true;
    this.own.geometry.computeBoundingSphere();
    // The view while you play: straight before it, as far off as shows it whole with its edges, a little from above.
    const [a, b, c] = quad.map((p) => new THREE.Vector3(...(p as [number, number, number])).add(this.d.origin));
    const middle = a.clone().add(c).multiplyScalar(0.5), out = b.clone().sub(a).cross(c.clone().sub(b)).normalize(), high = b.distanceTo(c);
    this.film.p.copy(middle).addScaledVector(out, high / (0.66 * 2 * Math.tan(THREE.MathUtils.degToRad(this.film.fov / 2)))).add(_v.set(0, 0.03, 0));
    this.film.q.setFromRotationMatrix(new THREE.Matrix4().lookAt(this.film.p, middle.setY(middle.y - 0.01), new THREE.Vector3(0, 1, 0)));
  }

  /** Whether poster `i` has its front to `eye`. */
  private reads(i: number, eye: THREE.Vector3): boolean {
    return _v.subVectors(eye, this.sheets[i].at).dot(this.sheets[i].off) > 0;
  }

  /** After the villagers. */
  end(): void {
    this.crowd?.end();
  }

  /** m from the hall's outline, on the plan. */
  private gap(eye: THREE.Vector3): number {
    const ring = this.d.hall.outlines[0];
    if (this.d.hall.contains(eye.x, eye.z)) return 0;
    let best = Infinity;
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az;
      const k = Math.max(0, Math.min(1, ((eye.x - ax) * dx + (eye.z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(ax + dx * k - eye.x, az + dz * k - eye.z));
    });
    return best;
  }
}
