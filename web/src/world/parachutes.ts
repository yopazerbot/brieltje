import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { figuresPlain, type Body } from '../net/swat';
import { DROP } from '../../shared/parachute.mjs';
import { Person } from './bodyPose';
import { daylight } from './daylight';
import { asFloats } from './drawAhead';
import { fitting, whole, type Fit, type Work } from './harness';
import { mood } from './mood';
import { OPENS, Skydive, unpacked } from './skydive';

/**
 * Parachutes being flown (shared/parachute.mjs, docs/parachute/README.md): yours, on your own figure while the
 * camera films you from behind (world/dropView.ts), and the other players', on theirs. The model
 * (web/public/models/parachute.glb: the canopy, its lines, risers, hand loops and pilot chute) is fetched once the world is in.
 *
 * The figure moves by itself (world/skydive.ts, on its joints by world/bodyPose.ts), in a harness cut to it
 * (world/harness.ts), and the parachute goes by the figure: the pilot chute out of its hand, the canopy out of the pack on its
 * back, the risers over its shoulders and up from the harness's rings, the loops in its hands. The canopy plays its clips by
 * what the player does: Deploy from the moment it opens, the three glide clips blended by how hard they turn, Flare near the
 * ground, and Land_Collapse once they are on their feet: let go of, it comes down beside them and lies there a moment, as does
 * the harness they shrug off. Every change of clip is a cross-fade eased in and out, so nothing snaps. Only drawn: their hit
 * boxes, and where the server has them, don't change. The cloth's own soft glow (it keeps the canopy bright against the sky by
 * day) dims with the daylight, so it is dark at night.
 */

type Clip = 'Deploy' | 'Glide_Idle' | 'Glide_Left' | 'Glide_Right' | 'Flare' | 'Land_Collapse';
const CLIPS: Clip[] = ['Deploy', 'Glide_Idle', 'Glide_Left', 'Glide_Right', 'Flare', 'Land_Collapse'];
const ONCE: Clip[] = ['Deploy', 'Flare', 'Land_Collapse'];
const GLIDES: Clip[] = ['Glide_Idle', 'Glide_Left', 'Glide_Right'];
/** s after the touchdown: how long the canopy lies there, the last SINKS of them going into the ground */
const LAND = 4.6;
const SINKS = 0.9;
/**
 * On a roof, or at the edge of one, there is nothing for it to lie on: with ground more than `deep` m off their feet's height
 * within `round` m of where it comes down, it slips off after `slips` s, falling past the edge, and is gone after `lies`.
 */
const ROOF = { deep: 0.7, round: 2.5, slips: 0.7, lies: 2.1 };
/** and over which the figure goes over to its own animation, on its feet; and when it is out of its harness */
const STANDS = [0.05, 0.42];
const OFF = 0.46;
/** The canopy let go of comes down to a side (rad from ahead), out of the way of who walks on and of the camera behind them */
const ASIDE = 1.35;
const SLIDES = 1.5; // and slides that way (m)
/** Within this (m) the harness is drawn in full, on Medium and up, and one shrugged off is seen to fall */
const NEAR = 12;
const GLOW = 0.28; // the accent's emissive: the player's colour times this (as the canopy's own)
const CLOTH_NIGHT = 0.75; // by night the canopy's cloth reflects this much less of the light (see sweep)
const GEAR_NIGHT = 0.85; // and the lines and risers this much less: pale thin lines read as glowing threads on the night sky
const WORN_NIGHT = 0.3; // the harness only this much: it is dark by itself, and lies on clothes that keep their own colour
/** Everything the clips reach (docs/parachute/manifest.json): a skinned mesh is culled by it, not by its rest pose. */
const REACH = new THREE.Box3(new THREE.Vector3(-3.8, -0.5, -4.6), new THREE.Vector3(3.8, 7.6, 4.6));
const SPHERE = REACH.getBoundingSphere(new THREE.Sphere());
/** The model's bones that go by the figure (tools/parachute/parachute.py), and where it has the canopy packed (its own axes: x right, y ahead, z up) */
const RISERS = [['RiserFront_L', 'RiserRear_L'], ['RiserFront_R', 'RiserRear_R']] as const;
const HUNG = [...RISERS[0], ...RISERS[1], 'Toggle_L', 'Toggle_R', 'Drogue', 'Canopy'] as const;
const PACKED = new THREE.Vector3(0, -0.22, 1.16);
/** A hand loop stowed on its riser hangs this far (m) under the ring its line runs through */
const UNDER = 0.097;

/** 0..1 eased in and out */
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const from = (a: number, b: number, x: number) => ease((x - a) / (b - a));
/** A turn's matrix: its first axis along `main`, its second along `other` as far as that is square to it. */
const square = (main: THREE.Vector3, other: THREE.Vector3, out: THREE.Matrix4): THREE.Matrix4 => {
  _a.copy(main).normalize();
  _b.copy(other).addScaledVector(_a, -other.dot(_a)).normalize();
  return out.makeBasis(_a, _b, _c.crossVectors(_a, _b));
};

/** What is known of your own drop beyond what the others' shows (main.ts). */
export interface OwnDrop {
  /** Seconds since your canopy began to open, or null */
  open: number | null;
  /** Your keys: ahead (1) or back (-1), to the right (1) or the left (-1), and the dive's */
  ahead: number;
  side: number;
  dive: boolean;
  /** Filmed from outside. From your own eyes only the canopy and its lines show, so the view stays free (Yoshi: "keep the view obstruction by the parachute harness as limited as possible") */
  outside: boolean;
}

/** A bone that goes by the figure: where its clip has it, kept apart, for the clip goes on from there. */
interface Hung {
  bone: THREE.Object3D;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: THREE.Vector3;
  /** Where it is in the model at rest */
  rest: THREE.Vector3;
}
/** The harness on a figure, and one shrugged off: its bones held as they were, falling over backwards. */
interface Worn {
  mesh: THREE.SkinnedMesh;
  fit: Fit;
}
interface Shed {
  mesh: THREE.SkinnedMesh;
  at: THREE.Vector3;
  v: THREE.Vector3;
  yaw: number;
  /** The pack's height now (world), and how fast it falls (m/s); without a ground to ask, the height it falls to; and s since */
  y: number;
  falls: number;
  feet: number;
  t: number;
}

interface Flight {
  key: string;
  /** Yours */
  own: boolean;
  holder: THREE.Object3D;
  body: Body | null;
  colour: string;
  person: Person | null;
  sky: Skydive;
  worn: Worn | null;
  /** Its harness is cut as from near by, or that has been asked for */
  fine: boolean;
  shed: Shed | null;
  /** Round the shoulders it hangs from: the canopy's lean and tip; and the parachute in it, its feet where the figure's are */
  frame: THREE.Group;
  rig: THREE.Object3D;
  /** The bone all its others hang from, and those that go by the figure */
  root: THREE.Object3D;
  hung: Record<(typeof HUNG)[number], Hung>;
  /** Let go of: where the shoulders were (world), which way they faced, and to which side it comes down (1 left, -1 right) */
  base: THREE.Vector3;
  baseYaw: number;
  falls: number;
  /** s after the touchdown until it is taken away: LAND, or ROOF.lies */
  lies: number;
  /** Where the shoulders' joints are at rest, over the feet (m, the holder's space) */
  shoulders: THREE.Vector3;
  mixer: THREE.AnimationMixer;
  act: Record<Clip, THREE.AnimationAction>;
  lods: THREE.Object3D[][];
  lod: number;
  phase: 'pack' | 'open' | 'glide' | 'flare' | 'land';
  /** Seconds in the land phase: since landing */
  t: number;
  /** Seconds since the canopy began to open, or null in the free fall */
  openT: number | null;
  /** Where they were drawn, and how they move (m/s, world): smoothed a little, and more */
  at: THREE.Vector3;
  vel: THREE.Vector3;
  was: THREE.Vector3;
  yaw: number;
  /** What they ask of it, picked up and let go of gently: ahead and back, to the side, diving, turning */
  ahead: number;
  side: number;
  dive: number;
  steer: number;
  /** Each change of clip's progress, 0..1 (eased when used) */
  p: { glide: number; flare: number; land: number };
  /** When `fly` last came for it (ms): a figure skips frames now and then (no fresh state) */
  seen: number;
  /** Stowed after landing: taken away */
  done: boolean;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _at = new THREE.Vector3();
const _row = new THREE.Vector3();
const _up = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _o = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const RAD = Math.PI / 180;

export class Parachutes {
  /** Beyond this (m from the camera) the simpler model: sooner on Low, where thin lines break up. */
  far = 35;
  /**
   * Builds the model's shaders ahead (main.ts precompile, in the background where the browser can): drawn first
   * in a drop, its canopy compiled on the page's thread and stopped the game a moment in the first seconds of play.
   */
  prepare: ((o: THREE.Object3D) => Promise<unknown>) | null = null;
  /** The height of what is under (x, z), no higher than `y`: the ground, a floor, a roof (main.ts) */
  ground: ((x: number, z: number, y: number) => number) | null = null;
  private gltf: GLTF | null = null;
  private loading: Promise<void> | null = null;
  private flights = new Map<string, Flight>();
  private accents = new Map<string, THREE.Material>();
  /** The materials that glow a little by day (the canopy's cloth and every accent) */
  private glowing = new Set<THREE.MeshStandardMaterial>();
  /** The materials that don't glow (the gear: lines, risers, harness, pack), and how much of them the night takes */
  private gear = new Map<THREE.MeshStandardMaterial, number>();
  /** Harnesses still to be cut for others: a whole room can jump at once. One after the other, `pace` ms between two, a picture gives it `sew` ms or a little more (sweep) */
  pace = 120;
  sew = 2;
  private tailor: Work<void>[] = [];
  private sewing = false;
  private sewn = 0;

  /**
   * Each frame, for each player who may be in a drop. `holder`: the group they are drawn in (at their feet,
   * turned their way); `body`: their figure (null: the parachute alone); `dropping`: in a drop now; `open`: their
   * canopy is out; `air`: their feet over the ground; `gaze`: how far up they look (rad); `own`: more of your own drop. Call
   * `sweep` once after everyone.
   */
  fly(key: string, holder: THREE.Object3D, body: Body | null, colour: string, dropping: boolean, open: boolean, air: number, dt: number, eye: THREE.Vector3, gaze: number, own: OwnDrop | null = null): void {
    let f = this.flights.get(key);
    if (f && f.body !== body) {
      this.remove(key, f); // another figure (yours, in other clothes): a fresh parachute for it
      f = undefined;
    }
    // Seen first with the canopy already out (part way down): under it at once.
    const since = open ? own?.open ?? 99 : null;
    if (!f) {
      if (!dropping) return;
      this.load();
      if (!this.gltf) return; // drawn from the frame the model is in
      f = this.make(key, holder, body, colour, since, !!own);
      this.flights.set(key, f);
    }
    f.seen = performance.now();
    if (dropping && f.phase === 'land') this.restart(f, since); // down and up again (a quick respawn)
    if (dropping) f.openT = !open ? null : own?.open ?? (f.openT === null ? 0 : f.openT + dt);
    f.t += dt;
    this.moves(f, dt, own);
    const turned = wrap(holder.rotation.y - f.yaw);
    f.yaw = holder.rotation.y;
    if (!dropping && f.phase !== 'land') this.touchdown(f);
    this.clips(f, dt, air);

    const hanging = f.openT !== null;
    f.sky.step({
      ahead: hanging ? 0 : f.ahead, side: hanging ? 0 : f.side, dive: hanging ? 0 : f.dive, gaze, turned, wind: f.vel.length(), openT: f.openT,
      steer: hanging ? f.steer : 0, brake: hanging ? Math.max(0, -f.ahead) : 0, fast: hanging ? Math.max(0, f.ahead) : 0, air, landed: f.phase === 'land' ? f.t : null,
    }, dt);
    const weight = f.phase === 'land' ? 1 - from(STANDS[0], STANDS[1], f.t) : 1;
    if (f.person && weight > 0) f.sky.lay(f.person, weight);
    // The suit flaps on the wind (net/figureLook.ts): hardest in the free fall, a little under the canopy.
    body?.wind?.(f.phase === 'land' ? 0 : Math.min(1.2, f.vel.length() / DROP.fallDown) * (1 - 0.75 * f.sky.hangs));
    this.rigging(f, own);
    // Simpler from afar.
    const far = holder.getWorldPosition(_v).distanceTo(eye);
    const lod = far > this.far ? 1 : 0;
    if (lod !== f.lod) this.showLod(f, lod);
    if (f.worn) {
      const near = !figuresPlain() && far < NEAR, { packed, open } = f.worn.fit.worn(near);
      if (near && !f.fine) (f.fine = true), this.tailor.push(f.worn.fit.cut(true)); // the stitches once somebody is there to see them
      f.worn.mesh.geometry = f.openT !== null && f.openT > OPENS.empty ? open : packed;
      f.worn.mesh.castShadow = near;
      if (f.phase === 'land' && (f.t > OFF || (own && !own.outside))) this.shrug(f, near);
    }
    if (f.shed) {
      this.drops(f.shed, dt, from(f.lies - SINKS, f.lies, f.t));
      // The camera on its way back into your eyes goes past it: seen once it lies behind you.
      const { mesh, at, yaw, t } = f.shed;
      mesh.visible ||= !own || own.outside || t > 0.6 || (at.x - eye.x) * Math.sin(yaw) + (at.z - eye.z) * Math.cos(yaw) > 0.15;
    }
    if (f.phase === 'land' && f.t >= f.lies) f.done = true; // taken away in sweep
  }

  /** What they ask of the drop: yours from your keys, another's from how they move and pick up speed (their own keys aren't sent). */
  private moves(f: Flight, dt: number, own: OwnDrop | null): void {
    // How they move, from where they are drawn (not where the network had them).
    f.holder.getWorldPosition(_v);
    if (dt > 0 && _w.copy(_v).sub(f.at).length() < 10) {
      f.vel.lerp(_w.divideScalar(dt).clampLength(0, 40), 1 - Math.exp(-dt * 9)); // not a jump (a respawn)
      f.was.lerp(f.vel, 1 - Math.exp(-dt * 4));
    }
    f.at.copy(_v);
    const yaw = f.holder.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const rate = dt > 0 ? wrap(yaw - f.yaw) / dt : 0;
    let ahead: number, side: number, dive: number;
    if (own) {
      ahead = own.dive && f.openT === null ? 0 : clamp1(own.ahead);
      side = own.dive && f.openT === null ? 0 : clamp1(own.side);
      dive = own.dive && f.openT === null ? 1 : 0;
    } else {
      // Where the speed is going: it follows the keys by DROP.fallEase, so it shows them before it is there.
      const k = 0.75 * (4 / DROP.fallEase), x = f.vel.x + (f.vel.x - f.was.x) * k, z = f.vel.z + (f.vel.z - f.was.z) * k;
      const on = -x * sin - z * cos;
      if (f.openT === null) {
        const flat = DROP.fallDown + (DROP.trackDown - DROP.fallDown) * Math.max(0, Math.min(1, on / DROP.track));
        dive = Math.max(0, Math.min(1, (-f.vel.y - flat - 0.25) / 1.5));
        ahead = (on > 0 ? Math.min(1, on / DROP.track) : Math.max(-1, on / DROP.backDrift)) * (1 - dive);
        side = clamp1((x * cos - z * sin) / DROP.slide) * (1 - dive);
      } else {
        const v = -f.vel.x * sin - f.vel.z * cos;
        dive = side = 0;
        ahead = f.openT < DROP.deploy ? 0 : v > DROP.glide ? Math.min(1, (v - DROP.glide) / (DROP.glideFast - DROP.glide)) : Math.max(-1, (v - DROP.glide) / (DROP.glide - DROP.glideSlow));
      }
    }
    const k = 1 - Math.exp(-dt * (own ? 12 : 8));
    f.ahead += (ahead - f.ahead) * k;
    f.side += (side - f.side) * k;
    f.dive += (dive - f.dive) * k;
    f.steer += ((own && f.openT !== null ? clamp1(own.side) : clamp1(-rate / DROP.turn)) - f.steer) * (1 - Math.exp(-dt * (own ? 6 : 4)));
  }

  /** On the ground: the figure goes on by itself, the canopy stays behind where they came down. */
  private touchdown(f: Flight): void {
    f.phase = 'land';
    f.t = 0;
    f.body?.land?.(0.2, 0.75); // the knees take it as they step out of the glide
    f.act.Land_Collapse.reset().play();
    f.holder.updateWorldMatrix(true, true);
    f.holder.parent?.attach(f.frame);
    f.base.copy(f.shoulders).applyMatrix4(f.holder.matrixWorld);
    f.baseYaw = f.holder.rotation.y;
    f.falls = Math.abs(f.steer) > 0.05 ? -Math.sign(f.steer) : f.falls; // the way it was turning
    f.lies = this.flat(f) ? LAND : ROOF.lies;
  }

  /** Whether the canopy has something to lie on where it comes down (ROOF). */
  private flat(f: Flight): boolean {
    if (!this.ground) return true;
    const { x, y, z } = f.holder.getWorldPosition(_v), by = -f.falls * SLIDES;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (y - this.ground(x + Math.cos(f.baseYaw) * by + Math.cos(a) * ROOF.round, z - Math.sin(f.baseYaw) * by + Math.sin(a) * ROOF.round, y + ROOF.deep) > ROOF.deep) return false;
    }
    return true;
  }

  /** Whether `key`'s figure wears a harness: in the drop, and until it has shrugged it off (its own pack stays off as long: net/swat.ts Pose.chute). */
  wears(key: string): boolean {
    return !!this.flights.get(key)?.worn;
  }

  /** The harness on the figure, cut to it. */
  private *dress(f: Flight): Work<void> {
    const { body, person } = f;
    const off = () => this.flights.get(f.key) !== f || f.body !== body || !!f.worn || f.phase === 'land'; // gone, or down, before it was their turn
    if (!body || !person || (!f.own && off())) return;
    let cloth: THREE.SkinnedMesh | null = null;
    body.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.name === 'EverydayFigure' ? mesh.visible : mesh.name === 'SwatFigure' && !cloth) cloth = mesh; // what it is drawn in
    });
    if (!cloth) return;
    const fit = yield* fitting(cloth, person), fine = f.own && !figuresPlain();
    yield* fit.cut(fine);
    if (!f.own && off()) return;
    const mesh = new THREE.SkinnedMesh(fit.worn(fine).packed, [this.fabric!, this.accent(this.dyed!, f.colour)]);
    mesh.name = 'Harness';
    mesh.bind(person.skeleton, new THREE.Matrix4());
    mesh.boundingSphere = mesh.geometry.boundingSphere!.clone();
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.ignoreRay = mesh.userData.noAO = true; // as the figure's own
    (cloth as THREE.SkinnedMesh).parent!.add(mesh);
    f.worn = { mesh, fit };
  }

  /** Out of the harness: it falls over backwards where they were, seen from `near`. */
  private shrug(f: Flight, near: boolean): void {
    const { mesh: worn, fit } = f.worn!, { person, holder } = f;
    f.worn = null;
    worn.removeFromParent();
    if (!near || !person || !holder.parent) return;
    const bones = person.skeleton.bones.map((b) => {
      const still = new THREE.Bone();
      still.matrixWorld.copy(b.matrixWorld);
      return still;
    });
    const mesh = new THREE.SkinnedMesh(worn.geometry, worn.material);
    mesh.name = 'Harness';
    mesh.bindMode = THREE.DetachedBindMode; // its bones are where they were in the world; the mesh's own matrix moves it all
    mesh.bind(new THREE.Skeleton(bones, person.skeleton.boneInverses), new THREE.Matrix4());
    mesh.matrixAutoUpdate = false;
    const at = person.worn(fit.main, new THREE.Vector3());
    mesh.boundingSphere = new THREE.Sphere(at.clone(), 1.2);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.ignoreRay = mesh.userData.noAO = true;
    mesh.visible = false; // (`fly` shows it)
    holder.parent.add(mesh);
    f.shed = { mesh, at, v: f.vel.clone().setY(0).multiplyScalar(0.6), yaw: holder.rotation.y, y: at.y, falls: 0, feet: holder.getWorldPosition(_v).y, t: 0 };
  }

  /** The one shrugged off: down onto its pack, the straps up, flat, on what is under it; into the ground with the canopy (`sinks` 0..1). */
  private drops(s: Shed, dt: number, sinks: number): void {
    s.t += dt;
    s.at.addScaledVector(s.v, dt);
    s.v.multiplyScalar(Math.exp(-dt * (s.t < 0.45 ? 1.5 : 9)));
    const low = (this.ground?.(s.at.x, s.at.z, s.y + 0.3) ?? s.feet) + 0.03, over = ease(s.t / 0.5);
    s.y -= (s.falls + 4.9 * dt) * dt;
    s.falls += 9.8 * dt;
    if (s.y <= low) [s.y, s.falls] = [low, 0];
    const { center } = s.mesh.boundingSphere!; // where the pack was
    // Tipped back round its pack, and pressed flat from front to back.
    _n.compose(_v.copy(s.at).setY(s.y - 0.4 * sinks), _q.setFromAxisAngle(Y, s.yaw).multiply(_r.setFromAxisAngle(X, over * 86 * RAD)), _w.set(1, 1, 1 - 0.55 * over));
    _n.multiply(_o.makeRotationY(-s.yaw)).multiply(_o.makeTranslation(-center.x, -center.y, -center.z));
    s.mesh.matrix.copy(_n);
    s.mesh.matrixWorldNeedsUpdate = true;
  }

  private clips(f: Flight, dt: number, air: number): void {
    const fade = (now: number, over: number) => Math.min(1, now + dt / over);
    switch (f.phase) {
      case 'pack':
        if (f.openT !== null) f.phase = 'open';
        break;
      case 'open':
        // The last part of Deploy is Glide_Idle's first frame: cross over to the glides, eased.
        if ((f.openT ?? 99) >= DROP.deploy - 0.45) {
          if (f.p.glide === 0) for (const c of GLIDES) f.act[c].reset().play();
          f.p.glide = fade(f.p.glide, 0.45);
          if (f.p.glide >= 1) f.phase = 'glide';
        }
        break;
      case 'glide':
        if (air < DROP.flareAt) {
          f.phase = 'flare';
          f.act.Flare.reset().play();
        }
        break;
      case 'flare':
        f.p.flare = fade(f.p.flare, 0.35);
        break;
      case 'land':
        f.p.land = fade(f.p.land, 0.3);
        break;
    }
    if (f.openT !== null) f.act.Deploy.time = Math.min(DROP.deploy, unpacked(f.openT));
    this.weights(f);
    this.play(f, dt);
  }

  /** The clips go on, each bone that goes by the figure from where its clip had it. */
  private play(f: Flight, dt: number): void {
    for (const n of HUNG) {
      const { bone, p, q, s } = f.hung[n];
      bone.position.copy(p);
      bone.quaternion.copy(q);
      bone.scale.copy(s);
    }
    f.mixer.update(dt);
    for (const n of HUNG) this.kept(f.hung[n]);
  }

  private kept({ bone, p, q, s }: Hung): void {
    p.copy(bone.position);
    q.copy(bone.quaternion);
    s.copy(bone.scale);
  }

  /** The parachute by the figure: round the shoulders it hangs from, the risers on the harness, the loops in the hands. */
  private rigging(f: Flight, own: OwnDrop | null): void {
    const { frame, sky, person, hung, root } = f, open = f.openT ?? 0, landed = f.phase === 'land';
    frame.visible = f.openT !== null && open > OPENS.reach[1];
    if (!frame.visible) return;
    // Let go of, it comes round to a side as it falls, and goes into the ground in the end, or down off the roof.
    const gone = landed ? ease(f.t / 1.15) : 0;
    if (landed) {
      const by = -f.falls * SLIDES * from(0.08, 0.95, f.t);
      frame.position.copy(f.base).add(_v.set(Math.cos(f.baseYaw) * by, f.lies === LAND ? -0.5 * from(LAND - SINKS, LAND, f.t) : -4.9 * Math.max(0, f.t - ROOF.slips) ** 2, -Math.sin(f.baseYaw) * by));
    }
    else frame.position.copy(f.shoulders).y -= person?.sunk ?? 0;
    // Out of the pack the way the wind goes: straight up when they fell straight down, and back when they were tracking.
    const sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
    const slant = open < 1.6 && !landed ? Math.atan2(Math.max(0, -f.was.x * sin - f.was.z * cos), Math.max(2, -f.was.y)) * (1 - from(0.5, 1.4, open)) : 0;
    frame.quaternion.setFromAxisAngle(Y, (landed ? f.baseYaw : 0) + sky.yaw.a * RAD * (1 - gone) + f.falls * ASIDE * gone)
      .multiply(_q.setFromAxisAngle(Z, -sky.roll.a * RAD * (1 - gone))).multiply(_q.setFromAxisAngle(X, sky.tip.a * RAD * (1 - gone) + slant));
    if (!person) return;
    // The bones that go by the figure, in the space of the one they hang from.
    root.updateWorldMatrix(true, false);
    _m.copy(root.matrixWorld).invert();
    const fit = f.worn?.fit, on = landed ? 1 - from(0.12, OFF, f.t) : 1;
    const shows = own && !own.outside ? 0.001 : 1; // from your own eyes none of it: the view stays free
    for (const i of [0, 1] as const) {
      const [front, rear] = RISERS[i].map((n) => hung[n]), loop = hung[i ? 'Toggle_R' : 'Toggle_L'];
      _at.copy(rear.p);
      if (fit && on > 0) {
        person.worn(fit.tops[i], _v).lerp(person.worn(fit.rings[i], _w), sky.hangs).applyMatrix4(_m);
        _at.lerp(_v, on);
      }
      _v.copy(_at).sub(rear.p);
      for (const r of [front, rear]) {
        r.bone.position.copy(r.p).add(_v);
        r.bone.scale.copy(r.s).multiplyScalar(shows);
      }
      // The loop: stowed on the riser, or in the hand, its two sides up to the ring its line runs through.
      loop.bone.position.copy(loop.p).add(_v);
      loop.bone.scale.copy(loop.s).multiplyScalar(shows);
      const held = from(0.7, 1, sky.holds[i]);
      if (held > 0) {
        person.grip(i, _v, _row);
        _v.applyMatrix4(_m);
        _row.transformDirection(_m);
        _up.copy(loop.rest).sub(rear.rest);
        _w.copy(_up).multiplyScalar(1 + UNDER / _up.length()).applyQuaternion(rear.q).add(_at).sub(_v); // from the hand to that ring
        square(_up, X, _n);
        if (_row.dot(_up.copy(X).applyQuaternion(loop.q)) < 0) _row.negate();
        square(_w.addScaledVector(_row, -_w.dot(_row)), _row, _o);
        _q.setFromRotationMatrix(_o.multiply(_n.transpose()));
        loop.bone.position.lerp(_v, held);
        loop.bone.quaternion.copy(loop.q).slerp(_q, held);
      }
    }
    // The pilot chute is in the right hand until it is thrown, and the canopy comes out of the pack this figure wears.
    const inHand = 1 - from(OPENS.throws[0] + 0.02, OPENS.throws[1], open);
    if (inHand > 0) {
      person.grip(1, _v, _row);
      hung.Drogue.bone.position.copy(hung.Drogue.p).lerp(_v.applyMatrix4(_m), inHand);
    }
    const inside = 1 - from(OPENS.empty - 0.04, OPENS.tight, open);
    if (fit && inside > 0) hung.Canopy.bone.position.copy(hung.Canopy.p).addScaledVector(person.worn(fit.main, _v).applyMatrix4(_m).sub(PACKED), inside);
  }

  /** After everyone's `fly`: parachutes stowed, or nobody flew for a second (the player left), are taken away. */
  sweep(): void {
    const now = performance.now();
    if (this.tailor.length && (this.sewing || now - this.sewn >= this.pace)) {
      do this.sewing = !this.tailor[0].next().done;
      while (this.sewing && performance.now() - now < this.sew);
      if (!this.sewing) this.tailor.shift(), (this.sewn = now);
    }
    for (const [key, f] of this.flights) if (f.done || now - f.seen >= 1000) this.remove(key, f);
    if (this.flights.size) {
      // By night the glow goes altogether, and the cloth takes less of the moon: high in the open, facing it
      // square on, the white panels were over ten times as bright as the moonlit house walls in the same frame
      // (the houses' light is baked, the canopy's is the moon's full light). Now about twice as bright.
      // Gone at dusk too (the sun low): in the dark scene the bloom made the pack's coloured flap a glowing disc.
      const dusk = (mood.current === 'dusk' ? 1 - mood.blend : 0) + (mood.next === 'dusk' ? mood.blend : 0);
      const light = daylight() * (1 - mood.night) * (1 - dusk);
      const cloth = 1 - CLOTH_NIGHT * mood.night;
      for (const m of this.glowing) {
        m.emissiveIntensity = light;
        m.color.copy((m.userData.day ??= m.color.clone()) as THREE.Color).multiplyScalar(cloth);
      }
      for (const [m, night] of this.gear) m.color.copy((m.userData.day ??= m.color.clone()) as THREE.Color).multiplyScalar(1 - night * mood.night);
    }
  }

  /**
   * A drop cut short by the server moving the player (a respawn, a game's start): their parachute goes at once. Left
   * to `fly`, it would fold up round their new place for a few seconds, its lines over their own eyes.
   */
  stow(key: string): void {
    const f = this.flights.get(key);
    if (f) this.remove(key, f);
  }

  private remove(key: string, f: Flight): void {
    f.mixer.stopAllAction();
    f.mixer.uncacheRoot(f.rig);
    // The clone's own bones (make): their bone texture goes with them, as the officer's (src/net/officer.ts dispose).
    f.rig.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    });
    this.undress(f);
    f.frame.removeFromParent();
    this.flights.delete(key);
  }

  /** Without its harness, worn or on the ground. */
  private undress(f: Flight): void {
    f.worn?.mesh.removeFromParent();
    f.shed?.mesh.removeFromParent();
    f.shed?.mesh.skeleton.dispose();
    f.worn = f.shed = null;
  }

  /** Whether `key` is drawn under a parachute (for the figure's blinking, say), posing `body` when given. */
  has(key: string, body?: Body | null): boolean {
    const f = this.flights.get(key);
    return !!f && (body === undefined || f.body === body);
  }

  /**
   * Fetch the model now, before anyone drops (it is small). The promise ends when it is in and its shaders
   * are built: a start by parachute waits for it behind the start screen, so nothing is fetched, unpacked or
   * compiled while you fall.
   */
  load(): Promise<void> {
    return (this.loading ??= new GLTFLoader().loadAsync('/models/parachute.glb').then(
      async (g) => {
        // A slow start ends before it was ever drawn: no version of its shader made in the frame that shows it (drawAhead.ts).
        g.scene.traverse((o) => (o as THREE.Mesh).isMesh && asFloats((o as THREE.Mesh).geometry));
        await this.prepare?.(g.scene).catch(() => undefined);
        this.gltf = g;
      },
      () => {
        // No model: the drop plays the same, without a parachute to see.
      },
    ));
  }

  private make(key: string, holder: THREE.Object3D, body: Body | null, colour: string, openT: number | null, own: boolean): Flight {
    const gltf = this.gltf!;
    // Each its own bones (SkeletonUtils.clone, as the figures); the geometry and materials are shared,
    // one accent material per colour.
    const rig = SkeletonUtils.clone(gltf.scene);
    const lods: THREE.Object3D[][] = [[], []];
    rig.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name === 'Parachute_Accent') mesh.material = this.accent((this.dyed = mat), colour);
      else if (mat.name === 'Parachute_Gear') this.fabric ??= this.webbing(mat);
      const used = mesh.material as THREE.MeshStandardMaterial;
      if (used.emissive && used.emissive.getHex() !== 0) this.glowing.add(used);
      else if (used.color) this.gear.set(used, GEAR_NIGHT);
      mesh.boundingSphere = SPHERE.clone();
      mesh.boundingBox = REACH.clone();
      const lod = /LOD1/.test(mesh.name) || /LOD1/.test(mesh.parent?.name ?? '') ? 1 : 0;
      mesh.castShadow = lod === 0;
      lods[lod].push(mesh);
    });
    const person = this.personOf(holder, body);
    const sh = person?.restOf('UpperArmL');
    const shoulders = new THREE.Vector3(0, sh?.y ?? 1.4, -(sh?.z ?? 0));
    const frame = new THREE.Group();
    rig.position.copy(shoulders).negate();
    frame.add(rig);
    holder.add(frame);
    const mixer = new THREE.AnimationMixer(rig);
    const act = {} as Record<Clip, THREE.AnimationAction>;
    for (const c of CLIPS) {
      const a = mixer.clipAction(gltf.animations.find((x) => x.name === c) ?? new THREE.AnimationClip(c, 0, []));
      if (ONCE.includes(c)) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      act[c] = a;
    }
    const hung = Object.fromEntries(HUNG.map((n) => {
      const bone = rig.getObjectByName(n)!;
      return [n, { bone, p: bone.position.clone(), q: bone.quaternion.clone(), s: bone.scale.clone(), rest: bone.position.clone() }];
    })) as Flight['hung'];
    const f: Flight = {
      key, own, holder, body, person, colour, sky: new Skydive(), worn: null, fine: own, shed: null, frame, rig, root: hung.Canopy.bone.parent!, hung, base: new THREE.Vector3(), baseYaw: 0, lies: LAND, falls: Math.random() < 0.5 ? 1 : -1,
      shoulders, mixer, act, lods, lod: -1, phase: 'pack', t: 0, openT,
      at: holder.getWorldPosition(new THREE.Vector3()), vel: new THREE.Vector3(), was: new THREE.Vector3(), yaw: holder.rotation.y, ahead: 0, side: 0, dive: 0, steer: 0,
      p: { glide: 0, flare: 0, land: 0 }, seen: performance.now(), done: false,
    };
    this.restart(f, openT);
    return f;
  }

  /** The harness's material: the gear's, darkened less by night; and the one in the player's colour before it is dyed. */
  private fabric: THREE.Material | null = null;
  private dyed: THREE.MeshStandardMaterial | null = null;
  private webbing(gear: THREE.MeshStandardMaterial): THREE.Material {
    const m = gear.clone();
    m.color.copy((gear.userData.day as THREE.Color | undefined) ?? gear.color);
    m.userData = {};
    this.gear.set(m, WORN_NIGHT);
    return m;
  }

  /** `body` to pose by its joints, or null (no figure, or a block figure without bones). */
  private personOf(holder: THREE.Object3D, body: Body | null): Person | null {
    if (!body) return null;
    try {
      return new Person(body.root, holder);
    } catch {
      return null; // the block figures (no bones): the parachute without posing them
    }
  }

  /** From the start of a drop: in the free fall (`openT` null), or `openT` seconds after the canopy began to open. */
  private restart(f: Flight, openT: number | null): void {
    this.undress(f);
    // Your own at once (behind the start screen, main.ts); another's when it is its turn.
    f.fine = f.own;
    if (f.own) whole(this.dress(f));
    else this.tailor.push(this.dress(f));
    f.mixer.stopAllAction(); // every bone where the model has it
    for (const n of HUNG) this.kept(f.hung[n]);
    f.p = { glide: 0, flare: 0, land: 0 };
    f.t = 0;
    f.done = false;
    f.openT = openT;
    f.sky.restart(openT === null, openT);
    if (f.frame.parent !== f.holder) f.holder.add(f.frame);
    f.frame.scale.setScalar(1);
    const open = openT ?? -1;
    if (open >= DROP.deploy) {
      // Already gliding (first seen low down, or your own model came in late): straight to it.
      f.phase = 'glide';
      f.p.glide = 1;
      for (const c of GLIDES) f.act[c].reset().play();
    } else {
      f.phase = open >= 0 ? 'open' : 'pack';
      f.act.Deploy.reset().play().paused = true; // its time is set by how long the canopy is out (clips); first, everything in the pack
    }
    this.weights(f);
  }

  /** Each clip's weight from the eased cross-fades: Deploy into the glides, into Flare, into Land_Collapse. */
  private weights(f: Flight): void {
    const s = f.steer;
    const land = ease(f.p.land);
    const flare = ease(f.p.flare) * (1 - land);
    const glide = ease(f.p.glide) * (1 - flare - land);
    const deploy = Math.max(0, 1 - glide - flare - land);
    f.act.Deploy.setEffectiveWeight(deploy);
    f.act.Glide_Idle.setEffectiveWeight(glide * (1 - Math.abs(s)));
    f.act.Glide_Left.setEffectiveWeight(glide * Math.max(0, -s));
    f.act.Glide_Right.setEffectiveWeight(glide * Math.max(0, s));
    f.act.Flare.setEffectiveWeight(flare);
    f.act.Land_Collapse.setEffectiveWeight(land);
  }

  private showLod(f: Flight, lod: number): void {
    f.lod = lod;
    for (const m of f.lods[0]) m.visible = lod === 0;
    for (const m of f.lods[1]) m.visible = lod === 1;
  }

  /** The player's colour on the canopy's coloured cells, the toggles and the pack's flap. */
  private accent(src: THREE.MeshStandardMaterial, colour: string): THREE.Material {
    let m = this.accents.get(colour);
    if (!m) {
      const c = src.clone();
      c.color.set(colour);
      c.emissive.set(colour).multiplyScalar(GLOW);
      this.accents.set(colour, (m = c));
    }
    return m;
  }
}
