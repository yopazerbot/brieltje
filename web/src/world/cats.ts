import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import CATS from '../../shared/cats.json';
import { catWalk, type CatData } from '../../shared/cats.mjs';
import { sound } from '../sound';
import { catCoat, catGeometry, type CatLook, type CatUniforms } from './catCoat';
import { BACK, clipAt, facing, flight, runOn, TURN_V, turned } from './catMoves';
import { hitBoxMaterial } from './hitBox';
import { softCuts } from './softCut';

/**
 * Cats wandering around the garden, the front lawn and the side path (tools/cats.py). Each walks a fixed loop on a
 * shared clock, so every player sees it in the same place without the server sending positions; at the corners it
 * sits down, washes, stretches or looks about. Hit, it yowls, leaps up and runs off; it is back after 15 s. They meow
 * now and then.
 *
 * Every device gets the smooth cat. Near the eye, on Medium and up, it wears its fur (world/catCoat.ts, world/fur.ts):
 * its file and the block of hairs are fetched then, so a phone never asks for them.
 */

const HIT = new THREE.SphereGeometry(0.28, 8, 6);
const hitMaterial = hitBoxMaterial;

/** One of each: a red tabby with white, a brown tabby, a black one, a black and white one. */
const LOOKS: (CatLook & { size: number })[] = [
  { coat: '#a37a56', stripe: '#83573a', pale: '#c6b096', nose: '#9c5a4c', eyes: '#8d7a3a', stripes: 0.85, white: 1, size: 1.08 },
  { coat: '#786955', stripe: '#2e2720', pale: '#a39480', nose: '#7d4a3e', eyes: '#727a42', stripes: 0.85, white: 0, size: 1.04 },
  { coat: '#1c1a19', stripe: '#121110', pale: '#262322', nose: '#171413', eyes: '#b08a1e', stripes: 0.5, white: 0, size: 1.0 },
  { coat: '#201e1d', stripe: '#141312', pale: '#2a2726', nose: '#a86a62', eyes: '#7c8248', stripes: 0.3, white: 1, size: 1.1 },
];
/** m: from here on in it wears its fur, and from there all its shells */
const FUR_M = 14;
const FULL_M = 6;

interface Cat {
  group: THREE.Group;
  smooth: THREE.SkinnedMesh;
  fur: THREE.SkinnedMesh | null;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  current: string;
  look: CatUniforms;
  hit: THREE.Mesh;
  yaw: number;
  /** The way it came, and on which leg of its loop that was */
  came: number;
  leg: number;
  /** Away until this time (s on the shared clock) */
  deadUntil: number;
  meowIn: number;
  /** It stays until then (s on the shared clock), and how far off its walk that has put it since */
  stays: number;
  off: { x: number; z: number };
}

/** A meow made in code: a gliding buzzy tone through a vowel-like filter. */
function meow(at: THREE.Vector3, angry = false): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 0.3, at.z, 2);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const len = angry ? 0.7 : 0.45;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const base = angry ? 320 : 520 + Math.random() * 120;
  o.frequency.setValueAtTime(base, t);
  o.frequency.linearRampToValueAtTime(base * 1.7, t + len * 0.35);
  o.frequency.linearRampToValueAtTime(base * 0.8, t + len);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 3;
  f.frequency.setValueAtTime(900, t);
  f.frequency.linearRampToValueAtTime(1800, t + len * 0.4);
  f.frequency.linearRampToValueAtTime(1000, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(angry ? 0.5 : 0.25, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(dest);
  o.start(t);
  o.stop(t + len + 0.05);
}

export class Cats {
  readonly group = new THREE.Group();
  private cats: Cat[] = [];
  private offset = 0; // shared clock minus local clock, in seconds

  private furJob: Promise<void> | null = null;

  /** `list`: their walks, the garden's unless given; others than those are out of every shot (`safe`), the first of them looks as `first` of LOOKS. */
  constructor(private floorAt: (x: number, z: number) => number, private readonly list: CatData = CATS, private readonly first = 0, private readonly safe = false) {
    void new GLTFLoader().loadAsync('/models/cats.glb').then((gltf) => {
      const src = gltf.scene.getObjectByName('cat_body') as THREE.SkinnedMesh;
      const geo = catGeometry(src.geometry, false);
      const clips = new Map(gltf.animations.map((c) => [c.name, c]));
      this.cats = this.list.cats.map((_, i) => {
        const model = SkeletonUtils.clone(gltf.scene) as THREE.Group;
        const kind = this.kind(i);
        model.scale.setScalar(kind.size);
        const look: CatUniforms = { uPupil: { value: 0 }, uShown: { value: 1 }, uShells: { value: 1 } };
        const smooth = model.getObjectByName('cat_body') as THREE.SkinnedMesh;
        smooth.geometry = geo;
        smooth.material = catCoat(kind, look, null);
        smooth.boundingSphere = geo.boundingSphere!;
        smooth.castShadow = true;
        smooth.receiveShadow = true;
        model.traverse((o) => (o.userData.ignoreRay = true));
        const group = new THREE.Group();
        group.add(model);
        const hit = new THREE.Mesh(HIT, hitMaterial);
        hit.position.y = 0.22;
        hit.userData.cat = i;
        if (!this.safe) group.add(hit);
        this.group.add(group);
        const mixer = new THREE.AnimationMixer(model);
        const actions = new Map([...clips].map(([n, c]) => [n, mixer.clipAction(c)]));
        return { group, smooth, fur: null, mixer, actions, current: '', look, hit, yaw: 0, came: 0, leg: NaN, deadUntil: 0, meowIn: 5 + Math.random() * 20, stays: 0, off: { x: 0, z: 0 } };
      });
    }, () => {});
  }

  private kind(i: number): (typeof LOOKS)[number] {
    return LOOKS[(i + this.first) % LOOKS.length];
  }

  /** The finer cat and the block of hairs, fetched as you first come near one. */
  private async bringFur(): Promise<void> {
    const [shells, gltf] = await Promise.all([import('./fur'), new GLTFLoader().loadAsync('/models/cat_coat.glb')]);
    const coat = { ...shells, hair: await shells.hairs() };
    const src = (gltf.scene.getObjectByName('cat_near') as THREE.Mesh).geometry;
    this.cats.forEach((c, i) => {
      const geo = catGeometry(src, true) as THREE.InstancedBufferGeometry;
      geo.instanceCount = 1;
      const fur = new THREE.SkinnedMesh(geo, catCoat(this.kind(i), c.look, coat));
      fur.boundingSphere = geo.boundingSphere!;
      fur.receiveShadow = true;
      fur.visible = false;
      fur.userData.ignoreRay = true;
      fur.userData.noAO = true;
      fur.name = 'cat-fur';
      c.smooth.parent!.add(fur);
      fur.bind(c.smooth.skeleton, c.smooth.bindMatrix);
      c.fur = fur;
    });
  }

  private get now(): number {
    return performance.now() / 1000 + this.offset;
  }

  /** Line up with the server's clock (ms since 1970), so all players see the cats in the same place. */
  setClock(serverMs: number): void {
    this.offset = serverMs / 1000 - performance.now() / 1000;
  }

  /** Cats that are down when you join: seconds until each is back. */
  setDown(msLeft: number[]): void {
    msLeft.forEach((ms, i) => ms > 0 && this.down(i, ms / 1000));
  }

  /** Your bullet hit cat i: true if it was there (then it runs off). */
  hit(i: number): boolean {
    const c = this.cats[i];
    if (!c || this.now < c.deadUntil) return false;
    this.down(i, this.list.respawnSeconds);
    meow(c.group.position, true);
    return true;
  }

  /** Cat i sits down where it is for `seconds`, stroked, and then catches up with its walk: on your page alone. */
  stay(i: number, seconds: number): void {
    const c = this.cats[i];
    if (c) c.stays = this.now + seconds;
  }

  /** Where cat i is and which way it looks; null while it isn't there. */
  at(i: number): { at: THREE.Vector3; yaw: number } | null {
    const c = this.cats[i];
    return c && this.now >= c.deadUntil ? { at: c.group.position, yaw: c.yaw } : null;
  }

  /** Someone else shot cat i, back in `seconds`. */
  down(i: number, seconds: number): void {
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= this.cats.length) return;
    const c = this.cats[i];
    if (c) c.deadUntil = this.now + seconds;
  }

  /** Into another clip; one with a time given stands at that time (the pauses, by the shared clock). */
  private play(c: Cat, name: string, speed: number, at = -1): void {
    const next = c.actions.get(name);
    if (!next) return;
    if (c.current !== name) {
      const prev = c.actions.get(c.current);
      next.reset().play();
      if (prev) next.crossFadeFrom(prev, 0.3, false);
      c.current = name;
    }
    next.setEffectiveTimeScale(at < 0 ? speed : 0);
    if (at >= 0) next.time = Math.min(at, next.getClip().duration - 1e-3);
  }

  /** Smooth or in its fur, with as many shells as its distance asks. */
  private dress(c: Cat, eye: THREE.Vector3, furry: boolean): void {
    const d = c.group.position.distanceTo(eye);
    const near = furry && d < FUR_M;
    if (near && !this.furJob) this.furJob = this.bringFur().catch(() => {});
    const on = near && !!c.fur;
    if (c.fur) {
      c.fur.visible = on;
      if (on) {
        const shells = softCuts() ? (d < FULL_M ? 14 : 7) : d < FULL_M ? 8 : 5;
        (c.fur.geometry as THREE.InstancedBufferGeometry).instanceCount = c.look.uShells.value = shells;
      }
    }
    // In its fur the smooth one still throws the shadow, and paints nothing.
    const plain = c.smooth.material as THREE.Material;
    plain.colorWrite = plain.depthWrite = !on;
  }

  /** Cats that are up within `radius` of a point (a rocket's blast). */
  near(p: THREE.Vector3, radius: number): number[] {
    const now = this.now;
    return this.cats.flatMap((c, i) => (now >= c.deadUntil && c.group.position.distanceTo(p) < radius ? [i] : []));
  }

  /** Cats that are up, for the minimap. */
  /** Every cat within `r` m of `at`, each the same object from frame to frame: where it goes (world/treaders.ts). */
  treading(at: { x: number; z: number }, r: number, by: (who: object, x: number, y: number, z: number) => void): void {
    for (const c of this.cats) {
      const p = c.group.position;
      if (c.group.visible && Math.abs(p.x - at.x) < r && Math.abs(p.z - at.z) < r) by(c, p.x, p.y, p.z);
    }
  }

  blips(): { x: number; y: number; z: number }[] {
    const now = this.now;
    return this.cats.filter((c) => now >= c.deadUntil).map((c) => ({ x: c.group.position.x, y: c.group.position.y, z: c.group.position.z }));
  }

  /** `furry`: whether they wear their fur near the eye (Medium and up). */
  update(dt: number, eye: THREE.Vector3, night: number, furry: boolean): void {
    const now = this.now;
    this.cats.forEach((c, i) => {
      const dead = now < c.deadUntil;
      const { list } = this;
      const since = list.respawnSeconds - (c.deadUntil - now);
      c.hit.visible = !dead;
      const away = flight(Math.max(0, since));
      c.group.visible = !dead || away.shown > 0;
      if (!c.group.visible) return;
      // Its loop on the shared clock, as the server works it out (shared/cats.mjs); running off, from where it was hit.
      const at = dead ? now - since : now;
      const p = dead ? catWalk(list, i, at) : catWalk(list, i, now);
      if (c.leg !== p.leg) {
        c.came = c.leg === p.leg - 1 ? c.yaw : catWalk(list, i, at - p.since - 0.01).heading;
        if (Number.isNaN(c.leg)) c.yaw = facing(c.came, p, list.pause);
        c.leg = p.leg;
      }
      if (dead) {
        const q = runOn(list.cats[i], p.leg, p.x, p.z, away.far);
        c.group.position.set(q.x, this.floorAt(q.x, q.z) + away.up, q.z);
        c.yaw = turned(c.yaw, q.heading, 11 * dt);
        c.look.uShown.value = away.shown;
        this.play(c, 'Run', 1);
      } else if (now < c.stays) {
        const { x, z } = c.group.position;
        c.off = { x: x - p.x, z: z - p.z };
        this.play(c, 'Sit', 1, Math.min(1.6, list.pause - (c.stays - now)));
      } else {
        const late = Math.hypot(c.off.x, c.off.z);
        const left = late > 0 ? Math.max(0, late - 0.9 * dt) / late : 0;
        c.off = { x: c.off.x * left, z: c.off.z * left };
        const [x, z] = [p.x + c.off.x, p.z + c.off.z];
        c.group.position.set(x, this.floorAt(x, z), z);
        c.yaw = turned(c.yaw, late > 0.05 ? Math.atan2(-c.off.x, -c.off.z) : facing(c.came, p, list.pause), TURN_V * dt);
        c.look.uShown.value = Math.min(1, (now - c.deadUntil) / BACK);
        const clip = late > 0.05 ? 'Walk' : clipAt(i, c.came, p, list.pause);
        if (clip === 'Walk') this.play(c, clip, 1 / this.kind(i).size);
        else this.play(c, clip, 1, p.since);
      }
      c.group.rotation.y = c.yaw;
      c.look.uPupil.value = night;
      c.mixer.update(dt);
      this.dress(c, eye, furry);
      if (dead) return;
      c.meowIn -= dt;
      if (c.meowIn <= 0) {
        c.meowIn = 8 + Math.random() * 25;
        meow(c.group.position);
      }
    });
  }
}
