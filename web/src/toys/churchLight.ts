import * as THREE from 'three';
import { BAR_MS, CHURCH_AT, DROP_MS, toMap, toPlan } from '../../shared/churchParty.mjs';
import { nothing, type Show } from './churchShow';
import { BALL, CHURCH_FIRST, CHURCH_LAMPS, CHURCH_PARTY, CHURCH_PLACES, CHURCH_PLACES_LOW, CONES, JESUS, LAMPS, MOVING, PIN, PRIEST } from './churchShade';
import { PartyShade } from './partyShade';
import type { PlayDeps } from './play';
import { plainOf, type Uniforms } from './roomMade';
import { RoomVersions } from './roomVersions';

/**
 * The church's light during its hidden party (toys/churchParty.ts): its rooms drawn with the party in them
 * (toys/churchShade.ts) while there is any of it to see, and with their own materials before and after. Where its lamps turn
 * to is worked out here from how long the music has been on, so everybody sees the same. The coloured windows are lit from
 * inside, on the square as well; the people stand in the same colours, by the two real lights the café across the road has no
 * use for then (world/keet.ts lend): not one light more in the scene.
 */

/** cd: a lamp that turns, the one on Jesus, the priest's, the white one on the ball */
const MOVES = 230;
const FOLLOWS = 230;
const DJ = 150;
const PINS = 260;
const WARM = new THREE.Color(1, 0.86, 0.68);
const AMBER = new THREE.Color(1, 0.62, 0.3);
const WHITE = new THREE.Color(0.86, 0.93, 1);
/** Bars the lamps keep to one way of moving */
const WAY = 8;
/** On the people: how strong (cd) and how far (m), and how much there is round them of the colours */
const FIGURES = 15;
const REACH = 6.5;
const FILL = 1.35;
/** What is left on them of the light that comes in from outside: in the dark, and how much more of it at the party */
const DARK = 0.12;
const LIVELY = 0.4;
/** Of the people's own light, with only the candles left */
const CANDLES = new THREE.Color(0.075, 0.052, 0.034);
/** The windows, inside and from the square (there as bright as on any evening: at 5 the glass burnt out to white at night) */
const PANES = 1.5;
const OUTSIDE = 0.4;
/** m from the church within which its rooms are drawn so */
const NEAR = 90;

const named = /^church (things|shell|cut|glass)$/;

/** One of its materials with the party in it. */
function lit(own: THREE.Material, u: Uniforms): THREE.Material {
  const m = own.clone();
  const low = !!(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
  const places = (low ? CHURCH_PLACES_LOW : CHURCH_PLACES).filter(([, to]) => !own.userData.ours || !to.includes('cpAway')); // (the decks stand where the altar is cleared)
  m.onBeforeCompile = (s, r) => {
    own.onBeforeCompile(s, r);
    Object.assign(s.uniforms, u);
    let f = s.fragmentShader;
    for (const [there, ours] of places) f = f.replace(there, () => ours);
    s.fragmentShader = f.replace('#include <common>', () => `#include <common>\n${CHURCH_FIRST}`).replace('void main() {', () => `${CHURCH_PARTY}${low ? '' : CHURCH_LAMPS}\nvoid main() {`);
  };
  m.customProgramCacheKey = () => `${own.customProgramCacheKey()} party${own.userData.ours ? ' ours' : ''}`;
  return m;
}

/** Where the two are who lead the dancing, in the world; null: not there. */
export interface Lit {
  jesus: THREE.Vector3 | null;
  priest: THREE.Vector3 | null;
}

export class ChurchLight {
  readonly shade = new PartyShade();
  private readonly up = { value: LAMPS.map(() => new THREE.Vector3()) };
  readonly to = { value: LAMPS.map((p, i) => aimed(p, i === PIN ? BALL : [p[0] + 2, 0.3, 0], new THREE.Vector3())) };
  private readonly body = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  private readonly keep = { value: new THREE.Vector4(1, 1, 0, 1) };
  private readonly wave = { value: new THREE.Vector4() };
  private readonly uniforms: Uniforms = { ...this.shade.uniforms, cpUp: this.up, cpTo: this.to, cpBody: this.body, cpKeep: this.keep, cpWave: this.wave };
  /** What its beams in the air are drawn with (toys/churchThings.ts) */
  readonly air = { cpUp: this.up, cpTo: this.to, cpCan: { value: LAMPS.map((p, i) => new THREE.Vector4(...p, Math.tan(THREE.MathUtils.degToRad(CONES[i][1])))) } };
  private readonly church = new RoomVersions((m) => named.test((m.material as THREE.Material).name) && !!m.geometry.attributes.more, (own) => lit(own, this.uniforms));
  private inner: THREE.ShaderMaterial | null = null;
  private outer: THREE.MeshStandardMaterial | null = null;
  private sunny: THREE.ShaderMaterial | null = null;
  private looked = -9;
  show: Show = nothing();

  /** The church's meshes as they are drawn now, ours among them. */
  get meshes(): readonly THREE.Mesh[] {
    return this.church.meshes;
  }
  /** The church's own material for its things; null: its rooms aren't there. Another one: they were made anew. */
  get own(): THREE.Material | null {
    const m = this.church.meshes.find((m) => (m.material as THREE.Material).name === 'church things' && !m.userData.ours);
    return m ? plainOf(m.material as THREE.Material) : null;
  }
  again(): void {
    this.looked = -9;
  }

  /** Once a frame: `t` s since the lever, `night` 0 to 1. */
  step(now: number, dt: number, t: number, show: Show, eye: THREE.Vector3, at: Lit, night: number, calm: boolean, deps: PlayDeps): void {
    this.show = show;
    const scene = deps.scene();
    if (scene && now - this.looked > 1.5) {
      this.looked = now;
      this.church.find(scene, deps.compile);
      this.windows(scene);
    }
    const { shade } = this;
    // (its own way of coming and going is the hall's: here the running order says)
    shade.step(t, dt);
    shade.uniforms.hlParty.value = shade.k = show.party;
    if (calm) shade.uniforms.hlTurn.value.x = shade.turn = 0.4;
    const far = Math.hypot(eye.x - CHURCH_AT.x, eye.z - CHURCH_AT.z);
    this.church.use(show.any && far < NEAR);
    if (!show.any) return;
    const gain = 0.92 - 0.3 * night; // the eye opens up at night (world/cafeRoomsLook.ts day)
    this.keep.value.set(show.doors, show.altar, show.edge, gain);
    const bars = Math.max(0, t * 1000 - DROP_MS) / BAR_MS;
    this.wave.value.set(bars * 2, calm ? 0 : 0.3 * show.party, show.mist, show.decks ? 1 : 0);
    this.lamps(t, bars, show, gain, at, dt, calm);
    this.glass(show, bars, calm, night);
    this.people(eye, at, show, gain, deps);
  }

  /** Where each lamp turns to, and how strong it is. */
  private lamps(t: number, bars: number, show: Show, gain: number, at: Lit, dt: number, calm: boolean): void {
    const way = calm ? 0 : Math.floor(bars / WAY) % 3, a = calm ? 0 : (bars / 4) * 2 * Math.PI;
    for (let i = 0; i < MOVING; i++) {
      const [u, , n] = LAMPS[i], side = Math.sign(n), one = a + (i * Math.PI) / 3;
      // Round over the floor; all together from side to side; up over the vault.
      if (way === 0) _t.set(-8.6 + i * 2.7 + 1.9 * Math.cos(one), 0.3, 2.3 * Math.sin(one));
      else if (way === 1) _t.set(u + (i > 3 ? 3.2 : 2.4), 0.3, 4 * Math.sin(a / 2 + (i >> 1) * 0.7));
      else _t.set(u + 2.6 * Math.sin(a / 2 + (i >> 1) * 0.9), 9.2, -side * (1.4 + 1.6 * Math.cos(a / 2)));
      aimed(LAMPS[i], [_t.x, _t.y, _t.z], _v);
      const to = this.to.value[i];
      if (show.spots < 0.01) to.copy(_v);
      else to.lerp(_v, 1 - Math.exp(-dt * 2.6)).normalize();
      const c = shadeInk(this.shade, i);
      this.up.value[i].set(c.r, c.g, c.b).multiplyScalar(MOVES * gain * show.spots);
    }
    this.follow(JESUS, at.jesus, 0, show.spots * show.people, FOLLOWS * gain, WARM, dt);
    this.follow(PRIEST, at.priest, 1, show.priest * show.people, DJ * gain, t < 6 ? AMBER : WARM, dt);
    this.up.value[PIN].set(WHITE.r, WHITE.g, WHITE.b).multiplyScalar(PINS * gain * show.pin);
  }

  private follow(i: number, who: THREE.Vector3 | null, body: number, much: number, cd: number, c: THREE.Color, dt: number): void {
    const b = this.body.value[body];
    b.w = who ? much && 1 : 0;
    this.up.value[i].set(c.r, c.g, c.b).multiplyScalar(who ? cd * much : 0);
    if (!who) return;
    const [u, n] = toPlan(who.x, who.z), y = who.y - CHURCH_AT.ground;
    b.set(u, y + 1.8, n, b.w);
    aimed(LAMPS[i], [u, y + 1, n], _v);
    this.to.value[i].lerp(_v, much < 0.02 ? 1 : 1 - Math.exp(-dt * 5)).normalize();
  }

  /** The windows' glass: found beside its rooms, and lit from in here. */
  private windows(scene: THREE.Object3D): void {
    this.inner = this.outer = this.sunny = null;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.name === 'church glass inside') this.inner = m as THREE.ShaderMaterial;
      else if (m?.name === 'church glass outside') this.outer = m as THREE.MeshStandardMaterial;
      else if (m?.name === 'church beams') this.sunny = m as THREE.ShaderMaterial;
    });
  }

  /** (The church says each frame what its windows are: this comes after it.) */
  private glass(show: Show, bars: number, calm: boolean, night: number): void {
    const left = Math.min(1, (show.doors + show.altar) / 2), swell = calm ? 0.8 : 0.72 + 0.28 * Math.cos(bars * 2 * Math.PI);
    // Colours of their own is what they have: only a tinge of ours.
    const c = _c.copy(this.shade.inks[1]).lerp(this.shade.inks[3], 0.5 + 0.5 * Math.sin(bars * 0.4)).multiplyScalar(2).lerp(WHITE, 0.55);
    const sky = this.inner?.uniforms.uSky?.value as THREE.Color | undefined;
    if (sky) {
      sky.multiplyScalar(Math.max(left, 0.05));
      const k = PANES * show.panes * swell * (0.92 - 0.3 * night);
      sky.r += c.r * k, sky.g += c.g * k, sky.b += c.b * k;
    }
    if (this.outer) {
      this.outer.emissive.multiplyScalar(left + (1 - left) * 0.1);
      const k = OUTSIDE * show.panes * swell * (0.25 + 0.75 * night);
      this.outer.emissive.r += c.r * k, this.outer.emissive.g += c.g * k, this.outer.emissive.b += c.b * k;
    }
    if (this.sunny) this.sunny.uniforms.uAir.value *= left;
  }

  /** The people: one light where Jesus dances, one where most of the others are, and the colours round them. */
  private people(eye: THREE.Vector3, at: Lit, show: Show, gain: number, deps: PlayDeps): void {
    const [u, n] = toPlan(eye.x, eye.z), y = eye.y - CHURCH_AT.ground;
    if (u < -14 || u > 14 || Math.abs(n) > 8 || y < 0 || y > 10) return;
    const kept = u < show.edge ? show.doors : show.altar;
    const j = at.jesus;
    if (j) _at[0].set(j.x, j.y + 3.1, j.z);
    else _at[0].copy(eye);
    // By the decks, in the crossing or down the aisle: the nearest of them that isn't his.
    let least = Infinity;
    for (const [pu, pn, py] of [[8.6, 0.2, 3.3], [4.8, 0.4, 3.1], [-6.4, 0, 2.9]]) {
      const [x, z] = toMap(pu, pn), far = Math.hypot(x - eye.x, z - eye.z) + (j && Math.hypot(x - j.x, z - j.z) < 2.4 ? 6 : 0);
      if (far < least) (least = far), _at[1].set(x, CHURCH_AT.ground + py, z), _c.copy(this.shade.skin(pu, 1.4, pn, _c));
    }
    _colour[0].copy(WARM);
    _colour[1].copy(_c);
    _cd[0] = (j ? FIGURES : 0) * show.spots * gain;
    _cd[1] = FIGURES * 1.2 * Math.max(show.party, 0.25 * show.priest) * gain;
    deps.lamps?.(_at, _colour, _cd, _reach);
    this.shade.skin(u, 1.4, n, _c).multiplyScalar(FILL * show.party);
    _c.r += kept + CANDLES.r, _c.g += kept + CANDLES.g, _c.b += kept + CANDLES.b;
    deps.dye?.(_c, 1, kept + (1 - kept) * (DARK + LIVELY * show.party));
  }

  /** Nobody is near any more, or it is over: all as it was. */
  out(): void {
    this.church.use(false);
    this.show = nothing();
  }

  dispose(): void {
    this.church.forget();
  }
}

/** The colour of lamp `i`: no two beside each other the same. */
export const shadeInk = (s: PartyShade, i: number): THREE.Color => s.inks[(i * 2 + (i >> 1)) % 5];

/** From lamp `p` to `at`, both on the church's plan. */
function aimed(p: readonly number[], at: readonly number[], out: THREE.Vector3): THREE.Vector3 {
  return out.set(at[0] - p[0], at[1] - p[1], at[2] - p[2]).normalize();
}

const [_t, _v] = [new THREE.Vector3(), new THREE.Vector3()];
const _c = new THREE.Color();
const _at = [new THREE.Vector3(), new THREE.Vector3()];
const _colour = [new THREE.Color(), new THREE.Color()];
const _cd = [0, 0];
const _reach = [REACH, REACH];
