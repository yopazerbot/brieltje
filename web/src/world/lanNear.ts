import type * as THREE from 'three';
import PLACES from '../data/lan_hall_places.json';
import type { FrameInput } from '../controls/input';
import type { Film } from '../toys/play';
import type { LanDeps, LanParty } from './lanParty';

/**
 * The little of the LAN party (world/lanParty.ts) the page has from the start: it fetches the rest once you are near the hall, knows
 * which chairs are somebody's, and which poster you stand before. The poster's page opens in a tab of its own, only by your own key,
 * at an address fixed here, and gets no hold of the game's (noopener).
 */
const PAGE = '/inschrijven/';
/** m: how near a poster is read, and how near a chair is that chair */
const READS = 1.5, SEAT = 0.45;
/** Radians: how low the picture's lower edge goes while you sit at a computer (lower down is the inside of your own collar), and how fast it comes up */
const LOWEST = -0.92, LIFTS = 12;

export class LanNear {
  party: LanParty | null = null;
  private job = false;
  private playing = false;
  private again = 0;
  private readonly seats: [number, number][];
  private readonly posters: { x: number; y: number; z: number; nx: number; nz: number }[];

  constructor(private readonly d: LanDeps & { after: Promise<unknown> }) {
    void d.after.then(() => (this.playing = true));
    const { x, y, z } = d.origin;
    const [dx, dz] = PLACES.into;
    this.seats = [...PLACES.places.filter((p) => p.who > 0).map((p) => p.seat), ...PLACES.bar].map((s) => [x + s[0] - dx * 0.05, z + s[2] - dz * 0.05]);
    this.posters = [PLACES.flats.poster, PLACES.flats.poster_in].map((q) => {
      const [a, b, c] = q, w = Math.hypot(b[0] - a[0], b[2] - a[2]);
      return { x: x + (a[0] + b[0]) / 2, y: y + (a[1] + c[1]) / 2, z: z + (a[2] + b[2]) / 2, nx: -(b[2] - a[2]) / w, nz: (b[0] - a[0]) / w };
    });
  }

  /** Each frame, after the hall's rooms (LanParty.update). Nothing is fetched before play has begun. */
  update(dt: number, eye: THREE.Vector3, me: THREE.Vector3 | null, night: number, fine: boolean, shut: boolean): void {
    this.party?.update(dt, eye, me, night, fine, shut);
    if (this.party || this.job || !this.playing || !this.d.rooms.shown || performance.now() < this.again) return;
    this.job = true;
    import('./lanParty').then(({ LanParty: P }) => P.make(this.d)).then((p) => (this.party = p), (e) => {
      console.warn('lan party', e);
      this.again = performance.now() + 20_000;
      this.job = false;
    });
  }

  end(): void {
    this.party?.end();
  }

  /** Whether that chair is one of those at the party's. */
  taken(x: number, z: number): boolean {
    return this.seats.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < SEAT);
  }

  /** The keys at a computer (LanParty.keys): `rest` your seat, if you are on one. */
  keys(dt: number, f: FrameInput, rest: { settled: number; place: { x: number; z: number } | null } | undefined): void {
    this.party?.keys(dt, f, rest && rest.settled > 0 ? rest.place : null);
  }

  /** In one of the hall's rooms: there the village's own lines wait (its gnomes, its timed routes). */
  get inside(): boolean {
    return this.d.rooms.inside;
  }

  /** How far down you look (`pitch`), at a computer no further than your hands: `fov` the picture's height in degrees. */
  look(pitch: number, fov: number, dt: number): number {
    const least = this.seated ? Math.min(-0.25, LOWEST + (fov * Math.PI) / 360) : -Infinity;
    return pitch < least ? pitch + (least - pitch) * Math.min(1, dt * LIFTS) : pitch;
  }

  /** At one of its computers */
  get seated(): boolean {
    return !!this.party?.seated;
  }

  get film(): Film | null {
    const film = this.party?.film;
    return film && film.w > 0 ? film : null;
  }

  /** Whether you stand before a poster and look at it: (x, z) and `feet` you, (lx, lz) the way you look. */
  atPoster(x: number, z: number, feet: number, lx: number, lz: number): boolean {
    if (!this.party || this.party.days < 0) return false;
    return this.posters.some((p) => {
      const [dx, dz] = [x - p.x, z - p.z], off = dx * p.nx + dz * p.nz;
      return off > 0.1 && Math.hypot(dx, dz) < READS && Math.abs(feet + 1.6 - p.y) < 1 && -(lx * p.nx + lz * p.nz) > 0.6 * Math.hypot(lx, lz);
    });
  }

  /** Your own key press before a poster. */
  sign(): void {
    window.open(PAGE, '_blank', 'noopener,noreferrer');
  }
}
