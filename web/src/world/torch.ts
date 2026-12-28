import * as THREE from 'three';

/**
 * The torch on your gun: a cone of warm light where you look, on by itself once it is dark and you
 * hold a gun, off again by day. In a drop it sits on your chest strap instead, and finds the ground in the last twenty
 * metres. Filmed from outside it never lights you: it starts ahead of all of you, not at the camera (it burnt a bright disc
 * into your own pack: Yoshi's picture of 28 Dec 2026). One spot light without a shadow, made with the game and kept in
 * the scene for good: a light added or taken away later makes every lit shader compile again (a
 * stutter each dusk), so by day it stays where it is with no strength. Not on phones (main.ts makes
 * none there): every lit surface pays a little for it, and a phone has little to spare.
 *
 * What that costs by day: about 0.15 ms a frame on High and 0.05 on Low (measured with the light in
 * and out of the scene, alternated). Hiding it by day and compiling the shaders with it in the
 * background as dusk begins was tried and dropped: starting those compiles alone froze the game for
 * 0.35 to 0.65 s as night fell, which is worse than the cost it saved.
 *
 * Only your own torch is a real light. Others see your figure as ever.
 *
 * For the twentieth of a second a shot's flame lasts the same light is the flame's: warm, wide, at the muzzle, so a
 * shot lights the walls and the street round you, at night most of all, at no cost to any other frame (its angle,
 * colour and strength are plain numbers to the shaders). Not every shot does: world/shotLight.ts. Quick ones leave the
 * beam on and make it warmer.
 */

/**
 * Strength at full; the beam reaches REACH metres. It falls off with the root of the distance, not its square or near
 * it: the night's exposure is high, and with the steeper fall (180 and 1.7 before 18 Nov 2026) what stood a few metres
 * ahead was lit ten times as much as the street at 20 m, so a light thing close by burnt out to white and glowed in
 * the bloom (Sinterklaas's white horse on the church square, "like a ghost"). With the distance itself (20 and 1, until
 * 25 Dec 2026) that still happened to a white coat two metres ahead. Now it keeps its shading there too, and the street
 * 20 m on has what it had.
 */
const POWER = 4.5;
const DECAY = 0.5;
const REACH = 46;
const BEAM = 0.4;
/** A shot's flame: its strength by day and at night, how it falls off (small and near: with the distance), and its width. */
const FLAME = [4.5, 9];
const FLAME_DECAY = 1;
const FLAME_WIDE = 1.35;
/** How much stronger quick shots make the beam, and how far its colour goes to the flame's. */
const WARMED = [0.2, 0.45];
/** m: a torch carried by a figure seen from outside starts at least this far before its eyes: its hands and its gun are behind that. */
const BEFORE = 0.6;

export class Torch {
  readonly light = new THREE.SpotLight('#fff1d6', 0, REACH, BEAM, 0.6, DECAY);
  private warm = new THREE.Color('#ffb066');
  private white = new THREE.Color('#fff1d6');
  /** How far it is on, 0 to 1 */
  level = 0;
  private ahead = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private at = new THREE.Vector3();
  private held: () => THREE.Vector3 | null;
  private clear: (a: THREE.Vector3, b: THREE.Vector3) => number;

  /**
   * `held`: while you are filmed from outside, where on you it is (the muzzle of your figure's gun, before your chest in a
   * drop), else null; asked only while it burns. `clear`: how much of the way between two points is free of walls (0 to 1).
   */
  constructor(scene: THREE.Scene, held: () => THREE.Vector3 | null = () => null, clear: (a: THREE.Vector3, b: THREE.Vector3) => number = () => 1) {
    this.held = held;
    this.clear = clear;
    this.light.castShadow = false;
    scene.add(this.light, this.light.target);
  }

  /**
   * `on` 0..1: how dark it is, with a gun in your hands (0: by day, or unarmed). Follows the eye (`camera`: yours, or the drop's camera). `flame` 0..1: a
   * shot's flame now, at `muzzle`, `night` 0..1. `warmth` 0..1: how warm quick shots have made the beam.
   */
  update(camera: THREE.Camera, on: number, dt: number, flame = 0, muzzle?: THREE.Vector3, night = 0, warmth = 0): void {
    this.level += (on - this.level) * (1 - Math.exp(-dt * 3));
    const lit = flame > 0 && muzzle;
    this.light.intensity = lit ? (FLAME[0] + (FLAME[1] - FLAME[0]) * night) * flame : this.level < 0.01 ? 0 : POWER * this.level * (1 + WARMED[0] * warmth);
    if (lit) this.light.color.copy(this.warm);
    else this.light.color.copy(this.white).lerp(this.warm, WARMED[1] * warmth);
    this.light.angle = lit ? FLAME_WIDE : BEAM;
    this.light.decay = lit ? FLAME_DECAY : DECAY;
    if (this.light.intensity === 0) return;
    const { position } = this.light, held = lit ? null : this.held();
    camera.getWorldPosition(position);
    camera.getWorldDirection(this.ahead);
    if (held) {
      // Out before the figure that carries it; on foot (`camera` in its eyes, not far behind it) not through a wall it stands at.
      this.eye.copy(position);
      const before = this.at.copy(held).sub(position).dot(this.ahead);
      this.at.copy(held).addScaledVector(this.ahead, Math.max(0, BEFORE - before));
      position.lerp(this.at, before < 2 ? this.clear(this.eye, this.at) : 1);
    } else position.addScaledVector(this.ahead, 0.25).y -= 0.12; // a little ahead of and under the eye, where the gun is held, so the beam's edge shows on what is close
    if (lit) position.copy(muzzle);
    this.light.target.position.copy(this.light.position).addScaledVector(this.ahead, 12);
    this.light.target.updateMatrixWorld();
  }
}
